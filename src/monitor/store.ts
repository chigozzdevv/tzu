import { kvs } from '@forge/kvs'
import type { Ledger } from '@/forecast/tracking'
import { observeDelivery } from '@/monitor/delivery'
import { healthFor, needsJira } from '@/monitor/health'
import { keepUntil, scheduleProblem } from '@/monitor/rules'
import { registerPeople } from '@/privacy/cleanup'
import {
  access,
  checkMember,
  type Visibility,
  verifyTickets,
  verifyVisibility,
} from '@/server/access'
import { denied, ReviewError } from '@/server/errors'
import type { Input } from '@/shared/invoke'
import type { Choice, Enrollment, LiveResult, Notice, PlanRecord, Watch } from '@/shared/portfolio'
import type { Analysis, Decision, Intake, Review, Scope } from '@/shared/review'
import { digest } from '@/storage/digest'
import { serialized } from '@/storage/lock'
import { claim, day, getBlob, keyFor, list, putBlob, ttl } from '@/storage/records'

export type Tracking = {
  delivery?: import('@/shared/investigation').DeliveryBinding
  enabledAt?: number
  seed?: Ledger
  watch: Watch
  scope?: Scope
  expires: number
}
export async function tracking(id: string) {
  const state = await kvs.get<Tracking>(keyFor(id, 'tracking'))
  if (!state || state.expires <= Date.now() || (await kvs.get(keyFor(id, 'successor')))) return
  return state
}
export async function planFor(id: string) {
  const rows = await list<PlanRecord>(keyFor(id, 'plan:'))
  return rows.sort((a, b) => b.revision - a.revision)[0]
}
type StoredNotice = Notice & { expires: number; proof?: string }
function publicNotice(row: StoredNotice, verified = false): Notice {
  const { id, review, created, read, event, message, detail } = row
  const base = { id, review, created, read }
  if (!verified && event === 'delivery')
    return {
      ...base,
      event,
      message: 'Delivery update',
      detail: 'Open monitoring to verify delivery progress.',
    }
  if (!verified && needsJira(event))
    return {
      ...base,
      event: 'service',
      message: 'Service update',
      detail: 'Open monitoring to check Jira access and results.',
    }
  return { ...base, event, message, detail }
}
async function notices(id: string) {
  return (await list<StoredNotice>(keyFor(id, 'notice:')))
    .filter((n) => n.expires > Date.now())
    .sort((a, b) => b.created - a.created)
    .slice(0, 100)
}
// The dashboard and read receipts carry no Jira results. Resolve details only for an open inbox.
export async function alertDetails(actor: string, { review }: Input<'alertDetails'>) {
  await access(review, actor, true)
  const state = await tracking(review)
  if (state?.delivery) {
    const rows = (await notices(review)).filter((n) => n.event === 'delivery')
    if (!rows.length) return []
    await observeDelivery(actor, review, state.delivery, Date.now())
    return rows.map((n) => publicNotice(n, true))
  }
  if (!state?.scope) return []
  const rows = (await notices(review)).filter((n) => needsJira(n.event) && n.proof)
  if (!rows.length) return []
  const checks = new Map<string, Visibility>()
  for (const key of [...new Set(rows.map((n) => n.proof))].sort()) {
    if (!key) continue
    const batch = await getBlob<Visibility[]>(keyFor(review, key))
    for (const check of batch) checks.set(digest(check), check)
  }
  await verifyVisibility(state.scope.project, [...checks.values()])
  return rows.map((n) => publicNotice(n, true))
}
export async function deliveryProgress(actor: string, { review }: { review: string }) {
  await access(review, actor, true)
  const state = await tracking(review)
  if (!state?.delivery) denied()
  return (await observeDelivery(actor, review, state.delivery, Date.now())).progress
}
export async function readAlerts(actor: string, { review, ids }: Input<'readAlerts'>) {
  checkMember(await kvs.get<Review>(keyFor(review, 'info')), actor, true)
  let limited = false
  try {
    await access(review, actor, true)
  } catch {
    limited = true
  }
  const changed = []
  for (const notice of await notices(review)) {
    if (ids.includes(notice.id) && (!limited || notice.event === 'health')) {
      const read = { ...notice, read: true }
      await kvs.set(keyFor(review, 'notice:' + notice.id), read, { ttl: ttl(notice.expires) })
      changed.push(publicNotice(read))
    }
  }
  return changed
}
export async function statusFor(id: string) {
  const [state, activity, updates, health] = await Promise.all([
    tracking(id),
    kvs.get<{ latest?: string; decision?: Choice; plan?: boolean; expires: number }>(
      keyFor(id, 'activity'),
    ),
    notices(id),
    healthFor(id),
  ])
  const late =
    state?.watch.policy.enabled &&
    Date.now() -
      Math.max(
        state.enabledAt ?? state.watch.started,
        health?.scheduled ?? (health?.origin ? 0 : (health?.checked ?? 0)),
      ) >
      3 * 3600000
  const active =
    state && state.expires > Date.now()
      ? {
          ...state.watch,
          checked: health?.checked,
          origin: health?.origin,
          scheduled: health?.scheduled,
          late: !!late,
          ...(health?.missing && { missing: true }),
          issue: !!(state.watch.policy.enabled && (health?.issue || late)),
        }
      : undefined
  const visible = activity && activity.expires > Date.now() ? activity : undefined
  return {
    ...(visible?.latest ? { latest: visible.latest } : {}),
    ...(visible?.decision ? { decision: visible.decision } : {}),
    ...(visible?.plan ? { plan: true } : {}),
    ...(active ? { watch: active } : {}),
    notices: updates.map((n) => publicNotice(n)),
  }
}
export async function activity(
  review: string,
  expires: number,
  data: { latest?: string; decision?: Choice; plan?: boolean },
) {
  await kvs.set(keyFor(review, 'activity'), { ...data, expires }, { ttl: ttl(expires) })
}
export async function savePlan(actor: string, input: Input<'plan'>) {
  const { review, source } = await access(input.review, actor, true)
  if (await tracking(review.id)) throw new ReviewError('Start a new review to change active terms.')
  if (!source.passages.some((p) => p.id === input.plan.passage)) denied()
  const id = digest({ actor, input })
  const record: PlanRecord = {
    id,
    revision: input.revision + 1,
    created: Date.now(),
    plan: input.plan,
    reason: input.reason,
    notify: input.notify,
    ...(input.choice ? { choice: input.choice } : {}),
  }
  if (input.revision && !(await kvs.get(keyFor(review.id, 'plan:' + input.revision)))) denied()
  const saved = await claim(keyFor(review.id, 'plan:' + record.revision), record, review.expires)
  if (saved.value.id !== id) throw new ReviewError('Reopen the latest terms before making changes.')
  await activity(review.id, review.expires, {
    plan: true,
    ...(input.choice ? { decision: input.choice } : {}),
  })
  return saved.value
}

export function validateEnrollment(enrollment: Enrollment, zone: string) {
  const expires = keepUntil(enrollment.until, zone)
  if (
    expires < Date.now() + day ||
    expires > Date.now() + 1094 * day ||
    (enrollment.policy.renewal && enrollment.policy.renewal > enrollment.until)
  )
    throw new ReviewError(
      'Keep active terms through the renewal date. Choose a future date within three years.',
    )
  return expires
}
async function replacing(review: Review, next: Tracking) {
  const link = review.link
  if (link?.kind !== 'amendment') return
  const prior = await tracking(link.parent)
  const old = checkMember(await kvs.get<Review>(keyFor(link.parent, 'info')), review.owner, true)
  if (!prior || prior.watch.id !== link.watch)
    throw new ReviewError(
      'The original terms are no longer active. Review the latest agreement.',
      'changed',
    )
  const same =
    prior.watch.terms && next.watch.terms
      ? prior.watch.terms.metric === next.watch.terms.metric
      : prior.delivery && next.delivery
        ? prior.delivery.unit === next.delivery.unit
        : !!prior.watch.plan && prior.watch.plan.plan.kind === next.watch.plan?.plan.kind
  if (!same)
    throw new ReviewError(
      'An amendment must cover the same type of obligation. Add a separate obligation for a different commitment.',
    )
  return old
}
type Signature = { key: string; value: Decision & { actor: string; expires: number } }
export async function enroll(
  review: Review,
  watch: Watch,
  scope?: Scope,
  seed?: Ledger,
  signature?: Signature,
  delivery?: Tracking['delivery'],
  retainDelivery?: () => Promise<void>,
) {
  const write = () =>
    commitActivation(review, watch, scope, seed, signature, delivery, retainDelivery)
  const link = review.link
  return serialized(review.id, () =>
    link?.kind === 'amendment' ? serialized(link.parent, write) : write(),
  )
}
async function commitActivation(
  review: Review,
  watch: Watch,
  scope?: Scope,
  seed?: Ledger,
  signature?: Signature,
  delivery?: Tracking['delivery'],
  retainDelivery?: () => Promise<void>,
) {
  const id = review.id
  if (delivery && (await kvs.get<{ id: string }>(keyFor(id, 'delivery-head')))?.id !== watch.id)
    throw new ReviewError('Reopen the latest decision before activating.', 'changed')
  if (await kvs.get(keyFor(id, 'successor')))
    throw new ReviewError('The original terms have changed. Reopen the agreement.', 'changed')
  if (watch.plan && (await kvs.get(keyFor(id, 'plan:' + (watch.plan.revision + 1)))))
    throw new ReviewError('Open the latest plan before activating.', 'changed')
  if (signature) {
    const concurrent = await kvs.get<Decision>(signature.key)
    if (concurrent && concurrent.id !== signature.value.id)
      throw new ReviewError('This revision already exists. Reopen the review.', 'changed')
  }
  const expires = validateEnrollment(watch, watch.zone)
  const existing = await tracking(id)
  if (existing?.watch.id === watch.id) {
    await kvs.set('watch:' + id, { id }, { ttl: ttl(existing.expires) })
    return existing.watch
  }
  if (existing)
    throw new ReviewError('These terms are already active. Start a new review for changes.')
  if (watch.plan) {
    const problem = scheduleProblem(watch.plan, watch.started, watch.until)
    if (problem) throw new ReviewError(problem)
  }
  const next = {
    watch,
    expires,
    ...(delivery && { delivery }),
    ...(scope ? { scope } : {}),
    ...(seed && { seed }),
  }
  const old = await replacing(review, next)
  const retain = Math.max(review.expires, expires)
  if (review.direct) {
    const key = keyFor(id, 'source')
    await putBlob(key, await getBlob<Intake['documents']>(key), retain)
  }
  const info = await kvs.get<Review>(keyFor(id, 'info'))
  if (!info || info.owner !== review.owner) denied()
  await registerPeople(id, [info.owner, ...info.viewers], retain)
  if (scope) await registerPeople(id, [...scope.support, ...scope.bots], retain, true)
  await retainDelivery?.()
  const tx = kvs
    .transact()
    .set(keyFor(id, 'info'), { ...info, expires: retain }, undefined, { ttl: ttl(retain) })
    .set(
      'actor:' + digest(review.owner) + ':' + id,
      { id, page: review.page, version: review.version, created: review.created },
      undefined,
      { ttl: ttl(retain) },
    )
    .set(keyFor(id, 'tracking'), next, undefined, { ttl: ttl(expires) })
    .set('watch:' + id, { id }, undefined, { ttl: ttl(expires) })
  if (old)
    tx.set(keyFor(old.id, 'successor'), { id, watch: watch.id }, undefined, {
      ttl: ttl(old.expires),
    }).delete('watch:' + old.id)
  if (signature)
    tx.set(signature.key, { ...signature.value, expires: retain }, undefined, {
      ttl: ttl(retain),
    })
  try {
    await tx.execute()
  } catch {
    const saved = await tracking(id)
    if (saved?.watch.id === watch.id) return saved.watch
    if (old && (await kvs.get(keyFor(old.id, 'successor'))))
      throw new ReviewError('Another amendment took effect. Open the latest agreement.', 'changed')
    if (saved) throw new ReviewError('Another activation is already in place.')
    throw new ReviewError(
      'Activation was not confirmed. Reopen the agreement before retrying.',
      'retry',
    )
  }
  return watch
}
export async function confirmPlan(actor: string, input: Input<'confirmPlan'>) {
  const { review } = await access(input.review, actor, true)
  if (input.enrollment.allocation) denied()
  const plan = await planFor(review.id)
  if (
    !plan ||
    plan.id !== input.id ||
    !plan.choice ||
    plan.choice === 'defer' ||
    (await kvs.get(keyFor(review.id, 'plan:' + (plan.revision + 1))))
  )
    throw new ReviewError('Record the agreed terms before activating.')
  return enroll(review, {
    ...input.enrollment,
    plan,
    id: plan.id,
    started: Date.now(),
    zone: plan.plan.zone,
  })
}
export async function enrollRun(
  actor: string,
  analysis: Analysis,
  decision: Decision,
  enrollment: Enrollment,
  seed?: Ledger,
  signature?: Signature,
) {
  const { review } = await access(analysis.review, actor, true)
  const terms = analysis.scenarios[decision.selected]
  if (!terms || decision.status !== 'active' || analysis.settings.single) denied()
  const { scope } = analysis.settings
  return enroll(
    review,
    {
      ...enrollment,
      id: decision.id,
      started: decision.created,
      terms,
      zone: scope.zone,
      run: analysis.id,
    },
    scope,
    seed,
    signature,
  )
}
export async function updatePolicy(actor: string, { review, watch, policy }: Input<'alerts'>) {
  await access(review, actor, true)
  const state = await tracking(review)
  if (!state || state.watch.id !== watch || state.expires <= Date.now()) denied()
  if (policy.renewal && policy.renewal > state.watch.until)
    throw new ReviewError('Renewal is after the monitoring period.')
  const next = { ...state.watch, policy }
  await kvs.set(
    keyFor(review, 'tracking'),
    {
      ...state,
      watch: next,
      ...(policy.enabled && !state.watch.policy.enabled && { enabledAt: Date.now() }),
    },
    { ttl: ttl(state.expires) },
  )
  return next
}
export async function getLive(actor: string, { review }: Input<'live'>) {
  await access(review, actor, true)
  const state = await tracking(review)
  const marker = await kvs.get<{ watch: string; expires: number }>(keyFor(review, 'observed'))
  if (!state || !marker || marker.watch !== state.watch.id || marker.expires <= Date.now())
    return null
  const data = await getBlob<LiveResult>(keyFor(review, 'live'))
  if (!state.scope) denied()
  if (data.snapshot.tickets.length) await verifyTickets(data.snapshot.tickets)
  else await verifyVisibility(state.scope.project, [])
  return data
}
