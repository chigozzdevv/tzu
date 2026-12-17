import { kvs } from '@forge/kvs'
import { deliveryResult, type Quote, quoteResult } from '@/agent/comparisons'
import type { Action, Request } from '@/agent/mcp'
import { privateReport } from '@/agent/private-report'
import { interpretSource } from '@/agent/read'
import { serviceResult } from '@/agent/rovo-adapter'
import { monthAt, monthStart } from '@/engine/clock'
import { servicesIn } from '@/engine/coverage'
import { replay } from '@/engine/replay'
import { collect } from '@/evidence/collect'
import { investigate } from '@/investigation/run'
import { reviewFilter } from '@/privacy/agent'
import { access, verifyTickets } from '@/server/access'
import { denied, ReviewError } from '@/server/errors'
import { scenario, schemas } from '@/server/validation'
import type { Obligation } from '@/shared/insights'
import type { Evidence } from '@/shared/invoke'
import type { Review, Source } from '@/shared/review'
import { getBlob, keyFor, ttl } from '@/storage/records'

type Term = Omit<Obligation, 'quote' | 'subject' | 'work'> & {
  unit?: NonNullable<Obligation['work']>['unit']
  project?: string
}
type Reading = { offset: number; done: boolean; count: number; term?: Term }

// Retain only the fields used by the engines. No comparison until every amendment has been read.
async function readTerms(actor: string, ref: Review, source: Source) {
  const key = keyFor(ref.id, 'agent-reading')
  const state = (await kvs.get<Reading>(key)) ?? { offset: 0, done: false, count: 0 }
  if (state.done) return state
  const page = await interpretSource(actor, { review: ref.id, offset: state.offset })
  if (!page.reading) return { problem: page.problem ?? 'The contract could not be verified.' }
  const { terms, project, projectScope } = page.reading
  state.count += terms.length
  if (terms.length === 1 && terms[0] && state.count === 1) {
    const { quote, subject: _subject, work, ...term } = terms[0]
    const mask = reviewFilter(ref.id, source.passages).mask
    state.term = {
      ...term,
      ...(term.question && { question: mask(term.question) }),
      ...(work && { unit: work.unit }),
      ...(project &&
        projectScope &&
        !state.offset &&
        !page.next &&
        source.passages.length === 1 &&
        source.passages[0]?.text === projectScope && { project }),
    }
    if (term.kind === 'lease' && !/\b(monthly|per month|a month|each month)\b/i.test(quote))
      delete state.term.months
  } else if (state.count > 1) delete state.term
  state.done = page.next === undefined
  if (page.next) state.offset = page.next
  await kvs.set(key, state, { ttl: ttl(ref.expires) })
  return state
}

function missing(args: Request, message: string) {
  return { status: 'needs_input', url: args.url, next_step: message }
}

async function servicePreview(actor: string, key: Action, args: Request, term: Term, ref: Review) {
  const { minutes, target, project, passage } = term
  const facts = {
    mode: 'service',
    metric: term.kind,
    minutes,
    targetPercent: target === undefined ? undefined : target / 100,
  }
  if (
    key === 'report' ||
    !minutes ||
    target === undefined ||
    !project ||
    term.working ||
    term.kind !== 'resolution'
  ) {
    const step =
      key === 'report'
        ? 'Save a service comparison before requesting its report.'
        : term.kind === 'reply'
          ? 'Choose which Jira replies count as support in this review.'
          : term.working
            ? 'Confirm the working calendar in this review.'
            : 'Confirm the service scope and target in this review before testing Jira history.'
    return { ...facts, ...missing(args, step) }
  }
  const { review } = args
  const pointer = keyFor(review, 'agent-evidence')
  const month = monthAt(monthStart(monthAt(ref.created, 'UTC'), 'UTC', -1), 'UTC')
  const state = await kvs.get<{ collection: string; ready: boolean }>(pointer)
  let evidence: Evidence
  if (state?.ready) {
    evidence = await getBlob<Evidence>(keyFor(review, 'evidence:' + state.collection))
    if (evidence.review !== review || evidence.snapshot.id !== state.collection) denied()
  } else {
    const settings = schemas.start.parse({
      review,
      settings: {
        passage,
        resolutionOnly: true,
        assumption:
          'All project requests. Previous complete UTC month, from Jira creation to recorded resolution.',
        scope: {
          project,
          customer: project,
          customerField: 'project',
          serviceField: 'requestType',
          from: month,
          through: month,
          zone: 'UTC',
          support: [],
          bots: [],
        },
      },
    }).settings
    const progress = await collect(
      review,
      actor,
      state ? { collection: state.collection } : { settings },
    )
    await kvs.set(
      pointer,
      { collection: progress.collection, ready: !!progress.snapshot },
      { ttl: ttl(Math.min(ref.expires, Date.now() + 3600000)) },
    )
    if (!progress.snapshot)
      return {
        status: 'continue',
        url: args.url,
        checked: progress.done,
        total: progress.total,
        next_step: 'Repeat this tool with the same inputs to finish the Jira check.',
      }
    evidence = await getBlob<Evidence>(keyFor(review, 'evidence:' + progress.collection))
  }
  const { snapshot } = evidence
  await verifyTickets(snapshot.tickets, false, false, true)
  const limits = servicesIn(snapshot).map((service) => ({ service, minutes }))
  if (!limits.length) return missing(args, 'Check the request types in this review.')
  const proposal = scenario.parse({ metric: 'resolution', label: 'Proposal', target, limits })
  return {
    ...serviceResult(key, args, {
      analysis: { snapshot, scenarios: [proposal] },
      results: [replay(snapshot, proposal)],
    }),
    preview: true,
    assumption: evidence.settings.assumption,
  }
}

export async function firstAssessment(
  actor: string,
  key: Action,
  args: Request,
  ref: Review,
  source: Source,
) {
  if (ref.owner !== actor || !ref.agent) denied()
  const state = await readTerms(actor, ref, source)
  if ('problem' in state) return missing(args, state.problem)
  if (!state.done)
    return {
      status: 'continue',
      url: args.url,
      next_step: 'Repeat the same tool and inputs to read the remaining passages before comparing.',
    }
  const term = state.term
  if (!term)
    return missing(
      args,
      state.count
        ? 'Several commitments apply. Select the one to compare in this review.'
        : 'No current measurable commitment could be verified. Check the wording in this review.',
    )
  const mode = term.inquiry
    ? 'delivery'
    : term.kind === 'lease' || term.kind === 'delivery'
      ? 'financial'
      : term.kind === 'other'
        ? undefined
        : 'service'
  if (!mode || (args.mode && args.mode !== mode))
    return missing(args, 'Check the selected obligation and comparison in this review.')
  if (term.question) return missing(args, term.question)
  if (mode === 'service') {
    try {
      return await servicePreview(actor, key, args, term, ref)
    } catch (error) {
      if (error instanceof ReviewError && error.code === 'invalid')
        return missing(args, error.message)
      throw error
    }
  }
  if (term.inquiry && term.unit) {
    const data = await investigate(actor, { review: ref.id, inquiry: term.inquiry })
    if (key === 'report') {
      if (!data.result || !data.stamp)
        return missing(args, 'Complete the delivery check before preparing a report.')
      return privateReport(actor, args, {
        mode: 'delivery',
        inquiry: term.inquiry,
        stamp: data.stamp,
        revision: 0,
      })
    }
    return deliveryResult(key, args, { unit: term.unit }, data)
  }
  const { kind, currency, amount, charge } = term
  const months = kind === 'delivery' ? 1 : term.months
  if ((kind !== 'delivery' && kind !== 'lease') || !months || !currency || amount === undefined)
    return missing(args, 'Confirm the amount, currency and payment period in this review.')
  const quote: Quote = { kind, months, currency, amount, ...(charge !== undefined && { charge }) }
  await access(ref.id, actor, true)
  if (key === 'report') return privateReport(actor, args, { mode: 'financial', quote })
  return quoteResult(args, quote)
}
