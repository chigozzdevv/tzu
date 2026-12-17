import { kvs } from '@forge/kvs'
import { dateOf, dayMs, deliveryForecast, utcDay } from '@/engine/delivery'
import { namedPlan } from '@/integrations/confluence/page'
import {
  deliveryProjects,
  otherWork,
  projectHistory,
  workTypes,
} from '@/integrations/jira/delivery'
import { evidenceFeed } from '@/integrations/operations/feed'
import { inquiryKey, type Plan } from '@/investigation/plan'
import { access, installation } from '@/server/access'
import { denied, ReviewError } from '@/server/errors'
import type { Investigation, Question, Workload } from '@/shared/investigation'
import { capacity } from '@/storage/capacity'
import { digest } from '@/storage/digest'
import { entries, keyFor, ttl } from '@/storage/records'

const choiceKey = (review: string, id: string) => keyFor(review, 'investigated:' + id)
const normalize = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ')
const one = <T>(items: T[]) => (items.length === 1 ? items[0] : undefined)
type Choice = {
  project?: string
  type?: string
  days?: number
  quantity?: number
  confirmed?: boolean
}

async function assess(actor: string, input: Question, persist: boolean) {
  const { review, inquiry } = input
  const { review: record, source } = await access(review, actor, true)
  const plan = await kvs.get<Plan>(inquiryKey(review, inquiry))
  if (!plan || plan.source !== source.digest) denied()
  const passage = source.passages.find((p) => p.id === plan.passage && !p.blocked && !p.withdrawn)
  if (!passage) denied()
  const { work, due } = plan
  const checked = Date.now()
  const saved = await kvs.get<Choice>(choiceKey(review, inquiry))
  const amount =
    (input.preview ? input.quantity : undefined) ??
    work.quantity ??
    input.quantity ??
    saved?.quantity
  const remaining = due ? 1 + (Date.parse(due) - utcDay(checked)) / dayMs : undefined
  const days =
    (input.preview ? input.days : undefined) ?? remaining ?? work.days ?? input.days ?? saved?.days
  const result: Investigation = {
    checked,
    gaps: [],
    quantity: amount,
    days: days && days > 0 ? days : undefined,
  }
  const stop = (issue: string): Investigation => ({ ...result, issue })
  const data = await evidenceFeed(review, actor).catch((error) => {
    if (error instanceof ReviewError && error.code !== 'retry') throw error
    result.gaps.push('Connected totals could not be checked.')
    return undefined
  })
  if (data?.receipts.length) {
    const load: Workload = { team: data.team }
    for (const { data: r } of data.receipts) {
      if (r.source === 'gusto') load.payroll = { month: r.month, cents: r.gross + r.taxes }
      else if (r.source === 'roster') load.shifts = { month: r.month, hours: r.hours }
      else load.worked = { month: r.month, hours: r.hours }
    }
    load.committed = await capacity(actor, { review, pool: data.team }).catch(() => undefined)
    if (!load.committed) result.gaps.push('Other team commitments could not be verified.')
    result.work = load
  }
  const receipt = data?.repository
  const repo = receipt?.data
  const repository =
    receipt && repo && checked - receipt.issued < dayMs && repo.through === utcDay(checked)
      ? repo
      : undefined
  const remember = async (choice: Choice) => {
    if (!persist) return
    await access(review, actor, true)
    await kvs.set(
      choiceKey(review, inquiry),
      {
        ...choice,
        ...(!work.quantity && { quantity: amount }),
        ...(!work.days && !due && { days }),
        ...(plan.condition && { confirmed: true }),
      },
      { ttl: ttl(record.expires) },
    )
  }
  function includeRepository(project?: string) {
    if (!repository || (project && repository.project !== project)) return false
    result.repository = {
      project: repository.project,
      through: dateOf(repository.through - dayMs),
      merged: repository.counts.reduce((a, b) => a + b, 0),
      open: repository.open,
    }
    return true
  }
  if (work.unit === 'pull request' || (work.code && work.project)) includeRepository(work.project)
  if (!days || !amount || days <= 0 || (plan.condition && !input.confirmed && !saved?.confirmed)) {
    result.clarify = !!plan.condition
    if (days !== undefined && days <= 0)
      return stop('The stated date has passed. Update the commitment before approval.')
    return stop(
      plan.condition
        ? 'Check the assumptions before testing this scenario.'
        : 'Complete the missing delivery terms.',
    )
  }

  if (persist && (input.quantity || input.days || input.confirmed || input.project))
    await remember(
      input.project && input.project !== saved?.project ? { project: input.project } : { ...saved },
    )
  if (work.unit === 'pull request') {
    if (!repository || !includeRepository(work.project))
      return stop(
        repo
          ? 'Refresh the matching Bitbucket repository totals for today.'
          : 'Connect the Bitbucket repository to check merge history.',
      )
    result.series = { counts: repository.counts, through: repository.through }
    result.result = deliveryForecast(amount, days, checked, repository)
    await remember({})
    return result
  }
  if (!installation().jira) return stop('Connect Jira on this site to check project delivery.')
  let reason = 'Jira could not be reached. Refresh the evidence to try again.'
  const unavailable = (error: unknown) => {
    if (error instanceof ReviewError) {
      if (error.code !== 'retry') throw error
      reason = error.message
    }
    return undefined
  }
  const outage = () => stop(reason)
  const list = await deliveryProjects().catch(unavailable)
  if (!list) return outage()
  if (!list.length) return stop('No software or business project is visible in Jira.')
  const named = list.filter((p) => new RegExp('\\b' + p.key + '\\b').test(passage.text))
  const matches = list.filter(
    (p) =>
      normalize(p.name).length > 3 &&
      (' ' + normalize(passage.text).replace(/[^\p{L}\p{N} ]/gu, ' ') + ' ').includes(
        ' ' + normalize(p.name) + ' ',
      ),
  )
  let linked: string | undefined
  if (plan.reference && !work.project && !input.project && !saved?.project) {
    const { start, length } = plan.reference
    const doc = await namedPlan(passage.text.slice(start, start + length)).catch(() => undefined)
    if (doc) {
      result.reference = { id: doc.id, title: doc.title, version: doc.version }
      const keys = new Set(
        doc.passages.flatMap((p) =>
          p.blocked || p.withdrawn
            ? []
            : Array.from(
                p.text.matchAll(
                  /\b(?:[Jj]ira\s+)?[Pp]roject(?:\s+key)?\s*[:=-]?\s+([A-Z][A-Z0-9_]{0,30})\b/g,
                ),
                (m) => m[1],
              ),
        ),
      )
      if (keys.size === 1) linked = [...keys][0]
    }
    if (!linked && !saved?.project)
      result.gaps.push('The named Confluence plan did not identify a single accessible project.')
  }
  const expected = input.project ?? saved?.project ?? work.project ?? linked
  const current = expected
    ? list.find((p) => p.key === expected)
    : named.length
      ? one(named)
      : matches.length
        ? one(matches)
        : plan.reference
          ? undefined
          : one(list)
  result.projects = list.map(({ name, key }) => ({ name, key }))
  if (!current)
    return stop(
      expected
        ? 'The previous project is unavailable. Choose another comparison.'
        : 'Which project has comparable work?',
    )
  result.project = { key: current.key, name: current.name }
  const types = await workTypes(current.id).catch(unavailable)
  if (!types) return outage()
  if (!types.length) return stop('No comparable Jira work types are available in this project.')
  result.types = types
  const typeId = input.type ?? (saved?.project === current.key ? saved.type : undefined)
  const type = typeId
    ? types.find((t) => t.id === typeId)
    : one(types.filter((t) => normalize(t.name) === work.unit))
  if (!type) return stop('Which Jira work type counts as one ' + work.unit + '?')
  result.type = type
  if (normalize(type.name) !== work.unit || (work.project && work.project !== current.key))
    result.selected = true
  if (result.repository && result.repository.project !== current.key) delete result.repository
  if (work.code) includeRepository(current.key)
  const [history, other] = await Promise.all([
    projectHistory(current.key, type.id, checked, !!work.code).catch(unavailable),
    otherWork(current.key, type.id, checked, days).catch(() => undefined),
  ])
  if (!other) result.gaps.push('Other work types could not be verified.')
  else result.other = other
  if (!history) return outage()
  if (history.omitted)
    result.gaps.push(history.omitted + ' work items have unresolved dates or statuses.')
  if (work.code) {
    result.code = history.code
    if (!includeRepository(current.key) && !history.code?.linked)
      result.gaps.push(
        'No linked code activity verified. Only Jira completion counts are available.',
      )
    if (repo && !result.repository)
      result.gaps.push('The repository sync is stale or belongs to another project.')
  }
  result.history = history
  result.cancelled = history.cancelled
  result.result = deliveryForecast(amount, days, checked, history)
  const from = Date.parse(result.result.periods[0]?.from ?? '')
  result.samples = history.items
    .filter((i) => i.done !== undefined && i.done >= from && i.done < utcDay(checked))
    .sort((a, b) => (b.done ?? 0) - (a.done ?? 0))
    .slice(0, 6)
    .map((i) => i.key)
  await remember({
    ...((input.project || saved?.project || !plan.reference) && { project: current.key }),
    type: type.id,
  })
  return result
}

export async function investigate(actor: string, input: Question) {
  try {
    const result = await assess(actor, input, !input.preview)
    await access(input.review, actor, true)
    const { checked, projects: _projects, types: _types, ...facts } = result
    result.stamp = digest({ inquiry: input.inquiry, day: utcDay(checked), facts })
    return result
  } catch (error) {
    if (error instanceof ReviewError) throw error
    throw new ReviewError('Tzu could not verify the full project history. Try again.', 'retry')
  }
}

async function checkedInquiry(review: string) {
  const prefix = keyFor(review, 'inquiry:')
  const plans = await entries<Plan>(prefix)
  let clause: string | undefined
  let selected: { inquiry: string; choice: Choice; plan: Plan } | undefined
  for (const [key, plan] of plans) {
    if (plans.size > 1) {
      // A repeated reading can change the chart or request code evidence for the same clause.
      if (!plan.term?.quote) return
      const { chart: _chart, code: _code, ...work } = plan.work
      const term = { ...plan.term, work: undefined, inquiry: undefined }
      const signature = digest({ ...plan, work, term })
      if (clause && clause !== signature) return
      clause = signature
    }
    const inquiry = key.slice(prefix.length)
    const choice = await kvs.get<Choice>(choiceKey(review, inquiry))
    if (!choice) continue
    if (selected && digest(selected.choice) !== digest(choice)) return
    if (!selected || plan.work.code) selected = { inquiry, choice, plan }
  }
  return selected
}

export async function deliveryContext(actor: string, review: string) {
  const { review: record } = await access(review, actor)
  if (record.owner !== actor) return
  const checked = await checkedInquiry(review)
  if (!checked) return
  const { inquiry, plan } = checked
  const assessment = await assess(actor, { review, inquiry }, false)
  if (!assessment.result) return
  return {
    mode: 'delivery',
    unit: plan.work.unit,
    quantity: assessment.quantity,
    days: assessment.days,
    result: assessment.result,
    checked: assessment.checked,
    gaps: assessment.gaps,
    linkedDevelopment: assessment.code,
    otherWork: assessment.other,
    ...(assessment.repository && {
      bitbucket: {
        merged: assessment.repository.merged,
        open: assessment.repository.open,
        through: assessment.repository.through,
      },
    }),
    limitation:
      'Historical comparisons assume similar work and staffing. Code activity alone cannot establish feature delivery.',
  }
}
