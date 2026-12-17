import { makeResolver } from '@forge/resolver'
import { analyze, savedBrief } from '@/agent/analysis'
import { plan } from '@/agent/chat'
import { enabled } from '@/agent/provider'
import { interpretSource, matchServices } from '@/agent/read'
import { scenariosFor } from '@/engine/options'
import { collect } from '@/evidence/collect'
import { correct } from '@/evidence/correct'
import { authors, examples, organizations, probe, projects } from '@/evidence/probe'
import { getPage } from '@/integrations/confluence/page'
import { discover } from '@/integrations/confluence/search'
import { changeFeed, readFeed } from '@/integrations/operations/feed'
import {
  confirmDelivery,
  deliveryReport,
  recordDelivery,
  savedDelivery,
} from '@/investigation/records'
import { investigate } from '@/investigation/run'
import { forecast, projection, savedRoster } from '@/jobs/forecast'
import { actuals, recordActuals } from '@/monitor/actuals'
import { saveStatement, statement, statements } from '@/monitor/reports'
import {
  alertDetails,
  confirmPlan,
  deliveryProgress,
  getLive,
  readAlerts,
  savePlan,
  updatePolicy,
} from '@/monitor/store'
import { refresh } from '@/monitor/worker'
import { decide, exportReport, publishedModel, report, revisions } from '@/reports/revisions'
import { loadRun, recover, requireRun, save } from '@/results/runs'
import { access, grantsFor } from '@/server/access'
import { denied, ReviewError } from '@/server/errors'
import { transfer } from '@/server/transfer'
import { schemas } from '@/server/validation'
import type { Bridge, Envelope, Input, Method, Output } from '@/shared/invoke'
import { audit, recordActivity } from '@/storage/audit'
import { capacity } from '@/storage/capacity'
import { serialized } from '@/storage/lock'
import { replayUntil } from '@/storage/records'
import {
  create,
  intake,
  invite,
  linkReview,
  open,
  remove,
  updatedPage,
  welcome,
} from '@/storage/reviews'

function route<K extends Method>(
  name: K,
  handler: (actor: string, input: Input<K>) => Promise<Output<K>>,
) {
  return async ({
    payload,
    context,
  }: {
    payload: unknown
    context: { accountId?: string }
  }): Promise<Envelope<Output<K>>> => {
    try {
      if (!context.accountId) denied()
      const { __cursor, ...rest } = (payload ?? {}) as Record<string, unknown>
      const parsed = schemas[name].safeParse(
        typeof payload === 'object' && payload !== null && !Array.isArray(payload) ? rest : payload,
      )
      if (!parsed.success)
        throw new ReviewError('Check the supplied dates, identifiers and required fields.')
      const actor = context.accountId
      return await transfer(
        actor,
        name,
        parsed.data,
        __cursor,
        async (id) => grantsFor((await access(id, actor)).review, actor),
        async () => {
          const input = parsed.data
          const execute = () => handler(actor, input as Input<K>)
          const result =
            [
              'recordDelivery',
              'deliveryReport',
              'plan',
              'invite',
              'alerts',
              'remove',
              'recordActuals',
              'changeFeed',
            ].includes(name) &&
            'review' in input &&
            typeof input.review === 'string'
              ? await serialized(input.review, execute, actor)
              : await execute()
          await recordActivity(actor, name, input, result)
          return result
        },
      )
    } catch (e) {
      if (e instanceof ReviewError) return { ok: false, code: e.code, message: e.message }
      return {
        ok: false,
        code: 'error',
        message: 'Unable to verify this operation. Check your access and try again.',
      }
    }
  }
}
export const handler = makeResolver<Bridge>({
  recordDelivery: route('recordDelivery', recordDelivery),
  savedDelivery: route('savedDelivery', savedDelivery),
  confirmDelivery: route('confirmDelivery', confirmDelivery),
  deliveryReport: route('deliveryReport', deliveryReport),
  deliveryProgress: route('deliveryProgress', deliveryProgress),
  investigate: route('investigate', investigate),
  interpret: route('interpret', interpretSource),
  match: route('match', matchServices),
  forecast: route('forecast', forecast),
  projection: route('projection', projection),
  analyze: route('analyze', analyze),
  capacity: route('capacity', capacity),
  welcome: route('welcome', welcome),
  alerts: route('alerts', updatePolicy),
  readFeed: route('readFeed', readFeed),
  changeFeed: route('changeFeed', changeFeed),
  actuals: route('actuals', actuals),
  recordActuals: route('recordActuals', recordActuals),
  alertDetails: route('alertDetails', alertDetails),
  readAlerts: route('readAlerts', readAlerts),
  refresh: route('refresh', refresh),
  saveStatement: route('saveStatement', saveStatement),
  statements: route('statements', statements),
  statement: route('statement', statement),
  live: route('live', getLive),
  plan: route('plan', savePlan),
  confirmPlan: route('confirmPlan', confirmPlan),
  find: route('find', (_, p) => discover(p.query)),
  projects: route('projects', projects),
  organizations: route('organizations', organizations),
  authors: route('authors', authors),
  examples: route('examples', examples),
  probe: route('probe', probe),
  preview: route('preview', (_, p) => getPage(p.page)),
  linkReview: route('linkReview', linkReview),
  intake: route('intake', intake),
  create: route('create', (actor, p) => create(actor, p.page, p.version)),
  audit: route('audit', audit),
  updatedPage: route('updatedPage', updatedPage),
  open: route('open', (actor, p) => open(p.review, actor, p.history)),
  start: route('start', (actor, p) => collect(p.review, actor, p)),
  resume: route('resume', (actor, p) => collect(p.review, actor, p)),
  recover: route('recover', recover),
  correct: route('correct', correct),
  save: route('save', save),
  result: route('result', async (actor, p) => {
    const run = await loadRun(actor, p, false, true)
    if (!run) return null
    const [history, brief, roster] = await Promise.all([
      run.grants.includes('decisions')
        ? revisions(actor, p.review, p.run)
        : { reports: [], decisions: [] },
      run.owner && enabled() ? savedBrief(run.ready).catch(() => undefined) : undefined,
      run.owner ? savedRoster(run.ready) : undefined,
    ])
    const selected =
      run.owner && p.report ? history.reports.find((row) => row.id === p.report) : undefined
    const published = await publishedModel(p.review, selected)
    return {
      ...run.ready,
      ...(published && { published }),
      editableUntil: Math.min(run.ready.expires, replayUntil(run.ready.analysis.snapshot.cutoff)),
      ...history,
      ...(roster && { roster }),
      ...(brief && { brief }),
      ...(run.staffing && { staffing: run.staffing }),
    }
  }),
  decide: route('decide', decide),
  report: route('report', report),
  export: route('export', exportReport),
  readers: route('readers', async (actor, p) => {
    const { review } = await access(p.review, actor, true, true)
    return review.viewers.map((account) => ({ account, grants: grantsFor(review, account) }))
  }),
  invite: route('invite', (actor, p) => invite(p.review, actor, p.account, p.remove, p.grants)),
  remove: route('remove', (actor, p) => remove(p.review, actor)),
  chat: route('chat', async (actor, p) => {
    if (!p.run) throw new ReviewError('Open a saved result to ask about it.')
    const ready = await requireRun(actor, { review: p.review, run: p.run })
    const { proposal: terms } = scenariosFor(ready.analysis.scenarios)
    if (
      !terms ||
      (/\b(resolution|resolve)\b/i.test(p.prompt) && !terms.metric) ||
      (/\b(first (reply|response))\b/i.test(p.prompt) && terms.metric)
    )
      throw new ReviewError('Choose a review that measures this obligation.')
    if (
      (/\b(business|working) (hours?|minutes?)\b/i.test(p.prompt) && !terms.calendar) ||
      (/24\/7|elapsed/i.test(p.prompt) && terms.calendar)
    )
      throw new ReviewError('This review uses a different clock. Confirm a new schedule first.')
    return plan(p.prompt, ready.analysis)
  }),
})
