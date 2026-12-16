import { Queue } from '@forge/events'
import { kvs } from '@forge/kvs'
import { missingServices, servicesIn } from '@/engine/coverage'
import { engineVersion } from '@/engine/replay'
import { remember, searchPage } from '@/integrations/jira/search'
import type { Job } from '@/jobs/replay'
import { calculate, replayStatus } from '@/jobs/replay'
import { access, grantsFor, verifyTickets } from '@/server/access'
import { denied, expired, ReviewError } from '@/server/errors'
import type { Evidence, Input, Ready } from '@/shared/invoke'
import type { Analysis } from '@/shared/review'
import { digest } from '@/storage/digest'
import { verifyRule } from '@/storage/effective'
import { day, getBlob, keyFor, putBlob, replayUntil, ttl } from '@/storage/records'

export async function save(actor: string, { review, snapshot, scenarios }: Input<'save'>) {
  const { review: ref } = await access(review, actor, true)
  const evidence = await getBlob<Evidence>(keyFor(review, `evidence:${snapshot}`))
  if (evidence.review !== review || evidence.snapshot.id !== snapshot) denied()
  await verifyRule(review, evidence.settings, scenarios[0])
  await verifyTickets(evidence.snapshot.tickets)
  return storeRun(ref, evidence, scenarios)
}
export async function storeRun(
  ref: import('@/shared/review').Review,
  evidence: Evidence,
  scenarios: Analysis['scenarios'],
) {
  const review = ref.id
  if (
    (evidence.settings.resolutionOnly || !evidence.settings.scope.support.length) &&
    scenarios.some((terms) => terms.metric !== 'resolution')
  ) {
    throw new ReviewError('Choose responders and preview requests again to measure first replies.')
  }
  const services = servicesIn(evidence.snapshot)
  if (scenarios.some((terms) => missingServices(services, terms).length)) {
    throw new ReviewError(
      'Set a deadline or explicitly exclude each known service in every scenario.',
    )
  }
  const expires = Math.min(evidence.expires, ref.expires, replayUntil(evidence.snapshot.cutoff))
  if (expires <= Date.now()) expired()
  const source = {
    id: ref.id,
    page: ref.page,
    version: ref.version,
    digest: ref.digest,
    expires: ref.expires,
  }
  const base = {
    source,
    review,
    settings: evidence.settings,
    snapshot: evidence.snapshot,
    scenarios,
    engine: engineVersion,
  }
  const id = digest({ ...base, source: { ...source, expires: ref.created + 30 * day } })
  if (await kvs.get(keyFor(review, `run:${id}`))) return { id, ready: true }
  const analysis: Analysis = { id, created: Date.now(), ...base }
  await putBlob(keyFor(review, `task:${id}`), { analysis, expires }, expires)
  const job = { review, id }
  if (evidence.snapshot.tickets.length <= 5) {
    await calculate(job)
    return { id, ready: true }
  }
  await kvs.set(replayStatus(job), { until: Date.now() + 5 * 60000 }, { ttl: ttl(expires) })
  const queue = new Queue<Job>({ key: 'replay' })
  await queue.push({ body: job, concurrency: { key: 'replay', limit: 2 } })
  return { id, ready: false }
}

export async function recover(actor: string, { review, run }: Input<'recover'>) {
  const { review: ref } = await access(review, actor, true)
  const marker = await kvs.get<{ expires: number }>(keyFor(review, 'run:' + run))
  if (!marker || marker.expires <= Date.now()) expired()
  const data = await getBlob<Ready>(keyFor(review, 'ready:' + run))
  const { analysis } = data
  if (
    data.expires <= Date.now() ||
    analysis.review !== review ||
    analysis.id !== run ||
    analysis.source.digest !== ref.digest
  )
    denied()
  const { scope, passage, assumption } = analysis.settings
  return {
    scope,
    passage,
    assumption,
    ...(analysis.settings.resolutionOnly && { resolutionOnly: true as const }),
  }
}
export async function loadRun(
  actor: string,
  { review, run }: Input<'result'>,
  write = false,
  costs = false,
  fresh = false,
) {
  const membership = await access(review, actor, write)
  const grants = grantsFor(membership.review, actor)
  if (!grants.includes('evidence')) denied()
  const marker = await kvs.get<{ expires: number }>(keyFor(review, `run:${run}`))
  if (!marker) {
    if (membership.review.owner === actor) {
      const pending = await kvs.get<{ until?: number; failed?: boolean }>(
        replayStatus({ review, id: run }),
      )
      if (pending && (pending.failed || (pending.until ?? 0) <= Date.now()))
        throw new ReviewError(
          'The replay did not finish. Reopen the contract and run the comparison again.',
          'retry',
        )
    }
    return null
  }
  if (marker.expires <= Date.now()) expired()
  const data = await getBlob<Ready>(keyFor(review, `ready:${run}`))
  if (data.analysis.review !== review || data.analysis.id !== run) denied()
  if (data.expires <= Date.now()) expired()
  const owner = membership.review.owner === actor
  const staffing = await verifyTickets(
    data.analysis.snapshot.tickets,
    data.analysis.settings.scope.serviceField === 'requestType',
    owner && costs && !data.analysis.settings.single,
    fresh,
  )
  if (fresh) {
    const { snapshot, settings } = data.analysis
    const versions = new Map<string, string>(),
      tokens = new Set<string>()
    let cursor: string | undefined
    do {
      const page = await searchPage(settings, snapshot.cutoff, cursor)
      for (const issue of page.issues) {
        if (versions.has(issue.id) && versions.get(issue.id) !== issue.fields.updated)
          throw new ReviewError('Jira changed during the check. Review again.', 'changed')
        versions.set(issue.id, issue.fields.updated)
      }
      cursor = page.next
      remember(tokens, cursor)
    } while (cursor)
    const expected =
      snapshot.population ??
      (settings.scope.customerField === 'project'
        ? digest(Object.fromEntries(snapshot.tickets.map((t) => [t.id, t.updated])))
        : undefined)
    if (digest(Object.fromEntries(versions)) !== expected)
      throw new ReviewError(
        'The Jira request list changed. Review again before committing terms.',
        'changed',
      )
  }
  if (!owner) {
    for (const ticket of data.analysis.snapshot.tickets)
      if (ticket.confirmation) {
        ticket.confirmation.reason = ''
        ticket.confirmation.reference = ''
      }
    data.analysis.settings.scope.support = []
    data.analysis.settings.scope.bots = []
    data.analysis.settings.assumption = 'Owner-confirmed scope'
    if (!grants.includes('finance')) {
      for (const terms of [...data.analysis.scenarios, ...data.results.map((row) => row.terms)])
        delete terms.staffing
    }
  }
  return { ready: data, owner, staffing, grants }
}
export async function requireRun(actor: string, ids: Input<'result'>, write = false) {
  const run = await loadRun(actor, ids, write)
  if (!run) expired()
  return run.ready
}
