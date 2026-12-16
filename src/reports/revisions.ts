import { kvs } from '@forge/kvs'
import { reportNote } from '@/agent/analysis'
import { monthStart } from '@/engine/clock'
import { evaluateMonths } from '@/engine/evaluation'
import { scheduledHours } from '@/forecast/allocation'
import { baseline, reportForecast } from '@/jobs/forecast'
import { activity, enrollRun, tracking, validateEnrollment } from '@/monitor/store'
import { buildModel, forecastSection, type Model } from '@/reports/model'
import { reserveRevision } from '@/reports/sequence'
import { shareable } from '@/reports/share'
import { loadRun, requireRun } from '@/results/runs'
import { denied, expired, ReviewError } from '@/server/errors'
import type { Input } from '@/shared/invoke'
import type { Decision, Report } from '@/shared/review'
import { reserveTeam } from '@/storage/capacity'
import { digest } from '@/storage/digest'
import { activate } from '@/storage/effective'
import { serialized } from '@/storage/lock'
import { preserve } from '@/storage/preserve'
import { claim, getBlob, keyFor, list, putBlob, replayUntil } from '@/storage/records'

type Stored<T> = T & { expires: number; actor: string }

export async function decide(actor: string, input: Input<'decide'>) {
  const { review, run, revision, selected, reason, status } = input
  if (input.follow && (!input.enrollment?.policy.enabled || status !== 'active')) denied()
  const session = await loadRun(actor, input, true, !!input.follow, status !== 'defer')
  if (!session) expired()
  const { ready: data, staffing } = session
  if (input.follow && (staffing?.changed || data.analysis.snapshot.tickets.some((t) => !t.updated)))
    throw new ReviewError('Refresh Jira evidence before tracking the forecast.')
  const chosen = data.results[selected]
  if (!chosen) denied()
  if (input.enrollment) {
    if (status !== 'active' || data.analysis.settings.single) denied()
    const zone = data.analysis.snapshot.zone
    const expires = validateEnrollment(input.enrollment, zone)
    const slot = input.enrollment.allocation
    if (
      slot &&
      (!chosen.terms.staffing?.pool ||
        slot.zone !== zone ||
        monthStart(slot.month, zone, 1) > expires ||
        scheduledHours(slot) !== chosen.terms.staffing.hours ||
        !chosen.terms.staffing.hours)
    )
      throw new ReviewError(
        'The shift must match the approved team hours, calendar and active period.',
      )
  }
  if ((status === 'active' || status === 'approve') && evaluateMonths(chosen.monthly).unresolved)
    throw new ReviewError('Resolve open months and evidence gaps before approval.')
  const earlier = revision
    ? await kvs.get<Stored<Decision>>(keyFor(review, `decision:${run}:${revision}`))
    : undefined
  if (revision && (!earlier || earlier.expires <= Date.now())) expired()
  if (
    status === 'active' &&
    (!earlier ||
      !['approve', 'revise'].includes(earlier.status) ||
      earlier.run !== run ||
      earlier.selected !== selected)
  )
    throw new ReviewError('Approve this proposal before confirming effective terms.')
  const id = digest({ input, actor })
  if (input.enrollment) {
    const enrolled = await tracking(review)
    if (enrolled && enrolled.watch.id !== id)
      throw new ReviewError('Active terms already exist for this review.')
  }
  const seed = input.follow
    ? await baseline(data, actor, staffing?.effort ?? [], selected, input.follow.id)
    : undefined
  async function finish(row: Stored<Decision>, signing = false) {
    if (input.enrollment) {
      const expires = validateEnrollment(input.enrollment, data.analysis.snapshot.zone)
      await reserveTeam(review, data.analysis.scenarios[row.selected]?.staffing, {
        id: row.id,
        expires,
        allocation: input.enrollment.allocation,
      })
      await enrollRun(
        actor,
        data.analysis,
        row,
        input.enrollment,
        seed,
        signing ? { key, value: row } : undefined,
      )
    }
    const expires = input.enrollment ? (await tracking(review))?.expires : undefined
    const until = expires ?? data.analysis.source.expires
    if (row.status !== 'defer' && until > data.expires) await preserve(data, row, until)
    await activate(data.analysis, row, expires)
    await activity(review, row.status === 'defer' ? data.expires : Math.max(data.expires, until), {
      latest: run,
      ...(row.status === 'active' ? {} : { decision: row.status }),
    })
    return strip(row)
  }
  const key = keyFor(review, `decision:${run}:${revision + 1}`)
  const existing = await kvs.get<Stored<Decision>>(key)
  if (existing?.id === id) {
    return finish(existing)
  }
  if (existing) throw new ReviewError('This revision already exists. Reopen the review.', 'changed')
  if (status !== 'active' && replayUntil(data.analysis.snapshot.cutoff) <= Date.now())
    throw new ReviewError('Refresh the Jira results before changing the decision.')
  const slot = input.enrollment?.allocation
  if (slot && monthStart(slot.month, slot.zone) < Date.now())
    throw new ReviewError('Refresh the shift forecast for a future month.')
  if (status === 'approve' || (status === 'active' && !input.enrollment))
    await reserveTeam(review, chosen.terms.staffing)
  const next: Stored<Decision> = {
    id,
    run,
    revision: revision + 1,
    reason,
    ...(input.notify === undefined ? {} : { notify: input.notify }),
    selected,
    status,
    created: Date.now(),
    expires: data.expires,
    actor,
  }
  if (input.enrollment) return finish(next, true)
  const saved = await serialized(review, async () => {
    if (await kvs.get(keyFor(review, 'successor')))
      throw new ReviewError('This obligation has been replaced.', 'changed')
    return claim(key, next, data.expires)
  })
  if (saved.value.id !== id)
    throw new ReviewError('This revision already exists. Reopen the review.', 'changed')
  return finish(saved.value)
}
function strip<T extends { actor: string; expires: number }>(row: T) {
  const { actor: _, expires: __, ...result } = row
  return result
}
export async function report(actor: string, input: Input<'report'>): Promise<Report> {
  const { review, run, settings, operation } = input
  const forecast = settings.audience === 'Negotiation' ? undefined : input.forecast
  const session = await loadRun(actor, input, true, !!forecast)
  if (!session) expired()
  const { ready, staffing } = session
  const id = digest({ review, operation, actor })
  const key = keyFor(review, `report:${id}`)
  function check(existing: Stored<Report>) {
    if (existing.actor !== actor || existing.id !== id) denied()
    if (
      existing.run !== run ||
      (settings.audience !== 'Negotiation' &&
        (existing.decision?.revision ?? 0) !== (input.decision ?? 0)) ||
      existing.outlook?.id !== forecast ||
      digest(existing.settings) !== digest(settings)
    )
      throw new ReviewError('Report settings changed. Start a new revision.')
    if (existing.expires <= Date.now()) expired()
    return strip(existing)
  }
  const existing = await kvs.get<Stored<Report>>(key)
  if (existing) return check(existing)
  const number = input.decision
  const recorded = number
    ? await kvs.get<Stored<Decision>>(keyFor(review, `decision:${run}:${number}`))
    : undefined
  if (
    number &&
    (!recorded ||
      recorded.run !== run ||
      recorded.revision !== number ||
      recorded.expires <= Date.now())
  )
    expired()
  if (number !== undefined && (await kvs.get(keyFor(review, `decision:${run}:${number + 1}`))))
    throw new ReviewError(
      'The decision changed. Reopen this review before saving a report.',
      'changed',
    )
  if (forecast && staffing?.changed)
    throw new ReviewError('Collect fresh evidence before reporting forecast results.')
  const outlook = forecast
    ? {
        id: forecast,
        ...forecastSection(await reportForecast(ready, actor, staffing?.effort ?? [], forecast)),
      }
    : undefined
  const insight = await reportNote(ready, settings.audience)
  const revision = await reserveRevision(
    review,
    id,
    Math.max(ready.analysis.source.expires, ready.expires),
  )
  const record: Stored<Report> = {
    modelVersion: 1,
    ...(outlook && { outlook }),
    ...(insight ? { insight } : {}),
    id,
    run,
    settings,
    ...(recorded && settings.audience !== 'Negotiation' ? { decision: strip(recorded) } : {}),
    actor,
    expires: ready.expires,
    created: Date.now(),
    revision,
  }
  const model = shareable(buildModel(ready, record))
  return serialized(
    review,
    async () => {
      const concurrent = await kvs.get<Stored<Report>>(key)
      if (concurrent) return check(concurrent)
      if (
        number !== undefined &&
        (await kvs.get(keyFor(review, 'decision:' + run + ':' + (number + 1))))
      )
        throw new ReviewError(
          'The decision changed. Reopen this review before saving a report.',
          'changed',
        )
      await putBlob(keyFor(review, 'report-model:' + id), model, record.expires)
      return check((await claim(key, record, record.expires)).value)
    },
    actor,
  )
}

// Only the author can load this model, after the source and run have been reauthorized.
export async function publishedModel(review: string, report?: Report) {
  if (!report?.modelVersion) return
  const model = await getBlob<Model>(keyFor(review, 'report-model:' + report.id))
  return { id: report.id, model: shareable(model) }
}

export async function exportReport(actor: string, input: Input<'export'>) {
  const row = await kvs.get<Stored<Report>>(keyFor(input.review, `report:${input.report}`))
  if (!row || row.actor !== actor) denied()
  const ready = await requireRun(actor, { review: input.review, run: row.run })
  if (row.expires <= Date.now()) expired()
  const published = await publishedModel(input.review, row)
  return { report: strip(row), ready: published ? { ...ready, published } : ready }
}

export async function revisions(actor: string, review: string, run: string) {
  const reports = (await list<Stored<Report>>(keyFor(review, 'report:')))
    .filter((r) => r.run === run && r.actor === actor && r.expires > Date.now())
    .map(strip)
  const decisions = (await list<Stored<Decision>>(keyFor(review, `decision:${run}:`)))
    .filter((r) => r.run === run && r.expires > Date.now())
    .sort((a, b) => a.revision - b.revision)
    .map(strip)
  return { reports, decisions }
}
