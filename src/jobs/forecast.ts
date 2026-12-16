import { Queue } from '@forge/events'
import { kvs } from '@forge/kvs'
import { monthAt } from '@/engine/clock'
import { scenariosFor } from '@/engine/options'
import type { Terms } from '@/engine/types'
import { prepare, type Range, version } from '@/forecast/demand'
import type { Schedule } from '@/forecast/roster'
import { type Effort, type Prediction, simulate } from '@/forecast/simulate'
import { initialize } from '@/forecast/tracking'
import { loadRun } from '@/results/runs'
import { access } from '@/server/access'
import { denied, expired, ReviewError } from '@/server/errors'
import type { Input, Ready } from '@/shared/invoke'
import type { Review } from '@/shared/review'
import { digest } from '@/storage/digest'
import { claim, getBlob, keyFor, putBlob, ttl } from '@/storage/records'

export type ForecastJob = { kind: 'forecast'; review: string; id: string }
type Task = {
  owner: string
  run: string
  version: string
  month: string
  plan: Schedule
  offer?: Terms
  effort: Effort[]
  expires: number
}
type Saved = { month: string; plan: Schedule; expires: number }
type Cached = {
  run: string
  owner: string
  version: string
  month: string
  comparison: string
  effort: string
  expires: number
  output: Prediction
}
const resultKey = (review: string, id: string) => keyFor(review, 'forecast:' + id)
const ticketKey = (review: string, id: string) => keyFor(review, 'forecast-job:' + id)
const lockKey = (review: string, id: string) => keyFor(review, 'forecast-lock:' + id)
const rosterKey = (ready: Ready) =>
  keyFor(ready.analysis.review, 'roster:' + ready.analysis.snapshot.id)

export async function savedRoster(ready: Ready) {
  const saved = await kvs.get<Saved>(rosterKey(ready))
  if (
    saved &&
    saved.expires > Date.now() &&
    saved.month === monthAt(Date.now(), ready.analysis.snapshot.zone)
  )
    return saved.plan
}

function options(ready: Ready, offer?: Terms) {
  const { proposal, baseline } = scenariosFor(ready.analysis.scenarios)
  return [
    ...(baseline ? [{ ...baseline, label: 'Current' }] : []),
    { ...proposal, label: 'Proposal' },
    ...(offer ? [{ ...offer, label: 'Counteroffer' }] : []),
  ]
}

async function authorized(actor: string, input: Input<'result'>) {
  const run = await loadRun(actor, input, true, true)
  if (!run) expired()
  const { ready, staffing } = run
  if (!run.owner || ready.analysis.settings.single) denied()
  if (staffing?.changed || ready.analysis.snapshot.tickets.some((t) => !t.updated))
    throw new ReviewError(
      'Jira data changed or could not be verified. Collect fresh evidence.',
      'changed',
    )
  return {
    ready,
    effort: (staffing?.effort ?? []).sort((a, b) => a.id.localeCompare(b.id)),
    month: monthAt(Date.now(), ready.analysis.snapshot.zone),
  }
}
export async function forecast(actor: string, input: Input<'forecast'>) {
  const { review, run, plan, offer } = input
  const { ready, effort, month } = await authorized(actor, input)
  const { expires, analysis } = ready
  const eligible = prepare(analysis.snapshot, Date.now(), analysis.settings.resolutionOnly)
  if ('problem' in eligible) throw new ReviewError(eligible.problem)
  if (eligible.demand.repeat)
    throw new ReviewError('Monthly demand alone cannot establish staffing needs.')
  const { proposal } = scenariosFor(analysis.scenarios)
  if (
    offer &&
    (offer.metric !== proposal.metric ||
      digest(offer.calendar ?? null) !== digest(proposal.calendar ?? null) ||
      offer.limits.length !== proposal.limits.length ||
      offer.limits.some((l) => !proposal.limits.some((p) => p.service === l.service)))
  )
    throw new ReviewError('Only change the target, deadlines or coverage in a counteroffer.')
  const task: Task = {
    owner: actor,
    run,
    version,
    month,
    plan,
    ...(offer && { offer }),
    effort,
    expires,
  }
  const id = digest({ review, task })
  const cached = await kvs.get<Cached>(resultKey(review, id))
  if (!cached) {
    const key = lockKey(review, id)
    const until = Math.min(expires, Date.now() + 180000)
    if ((await claim(key, { until, run }, until)).created) {
      try {
        await putBlob(ticketKey(review, id), task, expires)
        await new Queue<ForecastJob>({ key: 'replay' }).push({
          body: { kind: 'forecast', review, id },
          concurrency: { key: 'simulation-' + review, limit: 1 },
        })
      } catch (error) {
        await kvs.delete(key)
        throw error
      }
    }
  }
  await kvs.set(rosterKey(ready), { month, plan, expires }, { ttl: ttl(expires) })
  return cached ? { id, output: cached.output } : { id }
}

export async function projection(actor: string, input: Input<'projection'>) {
  const { review, run, id } = input
  const cached = await kvs.get<Cached>(resultKey(review, id))
  if (!cached) {
    await access(review, actor, true)
    const pending = await kvs.get<{ until: number; run: string }>(lockKey(review, id))
    if (!pending || pending.run !== run || pending.until <= Date.now())
      throw new ReviewError('The simulation timed out. Try again.', 'retry')
    return { id }
  }
  if (cached.owner !== actor || cached.run !== run) denied()
  if (cached.expires <= Date.now()) expired()
  const { effort, month } = await authorized(actor, input)
  if (cached.month !== month || cached.version !== version || cached.effort !== digest(effort))
    throw new ReviewError('The forecast inputs changed. Refresh this review.', 'changed')
  return { id, output: cached.output }
}

export async function runForecast({ review, id }: ForecastJob) {
  const current = () => kvs.get<Review>(keyFor(review, 'info'))
  const ref = await current()
  if (!ref || ref.expires <= Date.now() || (await kvs.get(resultKey(review, id)))) return
  const task = await getBlob<Task>(ticketKey(review, id))
  const { run, owner, expires, effort, month, plan, offer } = task
  if (
    expires <= Date.now() ||
    task.version !== version ||
    digest({ review, task }) !== id ||
    owner !== ref.owner
  )
    return
  const ready = await getBlob<Ready>(keyFor(review, 'ready:' + run))
  const { analysis } = ready
  if (
    analysis.review !== review ||
    analysis.id !== run ||
    analysis.source.digest !== ref.digest ||
    ready.expires !== expires ||
    analysis.settings.single
  )
    return
  const now = Date.now()
  if (month !== monthAt(now, analysis.snapshot.zone)) return
  const tested = options(ready, offer)
  const comparison = signature(ready, tested)
  const deadline = Date.now() + 85000
  const output = simulate(analysis.snapshot, now, tested, plan, effort, () => Date.now() > deadline)
  const latest = await current()
  if (
    latest?.owner !== owner ||
    latest.digest !== ref.digest ||
    latest.expires <= Date.now() ||
    expires <= Date.now()
  )
    return
  await claim<Cached>(
    resultKey(review, id),
    { run, owner, version, month, comparison, effort: digest(effort), output, expires },
    expires,
  )
}
function signature(ready: Ready, terms: Terms[]) {
  return digest({
    snapshot: ready.analysis.snapshot.id,
    terms: terms.map(({ limits, metric, target, calendar }) => ({
      limits,
      metric,
      target,
      calendar,
    })),
  })
}
export async function reportForecast(ready: Ready, owner: string, effort: Effort[], id: string) {
  const cached = await kvs.get<Cached>(resultKey(ready.analysis.review, id))
  if (
    !cached ||
    cached.owner !== owner ||
    cached.expires <= Date.now() ||
    cached.version !== version ||
    cached.comparison !== signature(ready, ready.analysis.scenarios) ||
    cached.month !== monthAt(Date.now(), ready.analysis.snapshot.zone) ||
    cached.effort !== digest(effort.slice().sort((a, b) => a.id.localeCompare(b.id))) ||
    !('result' in cached.output)
  )
    throw new ReviewError('Run a forecast for the saved terms before adding it to this report.')
  return cached.output.result
}
export async function baseline(
  ready: Ready,
  owner: string,
  effort: Effort[],
  selected: number,
  id?: string,
) {
  const { review, snapshot, scenarios } = ready.analysis
  let selectedPlan: { hours: number; rate: Range } | undefined
  let range: Range | undefined
  if (id) {
    const cached = await kvs.get<Cached>(resultKey(review, id))
    if (
      !cached ||
      cached.run !== ready.analysis.id ||
      cached.owner !== owner ||
      cached.expires <= Date.now() ||
      cached.version !== version ||
      cached.month !== monthAt(Date.now(), snapshot.zone) ||
      cached.effort !== digest(effort.slice().sort((a, b) => a.id.localeCompare(b.id))) ||
      !('result' in cached.output)
    )
      throw new ReviewError('Refresh the staffing forecast before tracking it.')
    const task = await getBlob<Task>(ticketKey(review, id))
    const expected = options(ready, task.offer)[selected]
    const actual = scenarios[selected]
    const rules = (t: Terms) =>
      digest({ target: t.target, calendar: t.calendar, metric: t.metric, limits: t.limits })
    if (!actual || !expected || rules(actual) !== rules(expected))
      throw new ReviewError('Check the saved terms before tracking the forecast.')
    const choices = cached.output.result.rows[selected]?.options ?? []
    range = choices[0]?.rate
    const matches = choices.filter(
      (o) => actual.staffing && Math.abs(o.hours - actual.staffing.hours) < 0.00001,
    )
    const option = matches.length === 1 ? matches[0] : undefined
    if (option) selectedPlan = { hours: option.hours, rate: option.rate }
  }
  const seed = initialize(snapshot, Date.now(), range, ready.analysis.settings.resolutionOnly)
  if (!seed) throw new ReviewError('Refresh the demand forecast before tracking it.')
  if (selectedPlan && seed.predictions[0]) seed.predictions[0].selected = selectedPlan
  return seed
}
