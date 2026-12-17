import { kvs } from '@forge/kvs'
import { dateOf, dayMs, historyDays, utcDay } from '@/engine/delivery'
import { deliveryProjects, projectHistory, workTypes } from '@/integrations/jira/delivery'
import { evidenceFeed } from '@/integrations/operations/feed'
import type { Alert } from '@/monitor/health'
import { installation } from '@/server/access'
import { denied, ReviewError } from '@/server/errors'
import type { DeliveryBinding, DeliveryProgress } from '@/shared/investigation'
import type { Watch } from '@/shared/portfolio'
import { digest } from '@/storage/digest'
import { keyFor, ttl } from '@/storage/records'

function filter(binding: DeliveryBinding) {
  const { scope, project } = binding
  if (!scope) denied()
  const value = scope.value.trim()
  const ids = value.split(/[\s,]+/)
  const key = (s: string) =>
    /^[A-Z][A-Z0-9_]{0,30}-[1-9]\d*$/.test(s) && s.startsWith(project + '-')
  if (scope.kind === 'keys' && ids.length <= 100 && ids.every(key))
    return { clause: ' AND key in (' + ids.join(',') + ')', ids: new Set(ids) }
  if (scope.kind === 'epic' && key(value)) return { clause: ' AND parent = "' + value + '"' }
  if (scope.kind === 'label' && /^[\w.-]{1,100}$/.test(value))
    return { clause: ' AND labels = "' + value + '"' }
  if (scope.kind === 'project' || scope.kind === 'new') return { clause: '' }
  throw new ReviewError(
    'Choose a valid Jira label, parent or up to 100 ticket keys from this project.',
  )
}
async function work(binding: DeliveryBinding, now: number) {
  const { project, type, from } = binding
  if (!installation().jira || !type) denied()
  const current = (await deliveryProjects()).find((p) => p.key === project)
  if (!current || !(await workTypes(current.id)).some((t) => t.id === type)) denied()
  const { clause, ids } = filter(binding)
  const history = await projectHistory(project, type, now, false, { since: from, clause })
  if (history.omitted) throw new ReviewError('Some ticket dates could not be verified.')
  const items = history.items.filter(
    (item) => binding.scope?.kind !== 'new' || item.created >= from,
  )
  if (ids && (items.length !== ids.size || items.some((item) => !ids.has(item.key))))
    throw new ReviewError('Check access, work type and status for each selected ticket.')
  return items
}
export async function checkScope(binding: DeliveryBinding, now: number) {
  const items = await work(binding, now)
  if (binding.scope?.kind === 'keys' && items.length < binding.target)
    throw new ReviewError('The approved quantity exceeds the number of selected tickets.')
  if (binding.scope?.kind === 'epic' && !items.length)
    throw new ReviewError('No matching open work was found under this parent.')
}

type Baseline = {
  members: string[]
  state: DeliveryProgress['status']
  done: number
  checked: number
}
export async function observeDelivery(actor: string, id: string, b: DeliveryBinding, now: number) {
  const { project, target, unit, end, from } = b
  const through = dateOf(end - dayMs)
  const previous = await kvs.get<Baseline>(keyFor(id, 'delivery-observed'))
  let done = 0,
    open = 0,
    blocked = 0,
    overdue = 0
  let items: DeliveryProgress['items']
  let source = project
  let asOf = now
  if (unit === 'pull request') {
    const feed = await evidenceFeed(id, actor)
    const receipt = feed?.repository
    if (
      !receipt ||
      feed?.connection !== b.connection ||
      receipt.data.project !== project ||
      receipt.data.through !== utcDay(now) ||
      now - receipt.issued >= dayMs
    )
      throw new ReviewError('Refresh the signed Bitbucket totals for today.')
    const series = receipt.data
    asOf = series.through
    const start = asOf - historyDays * dayMs
    if (start > from) throw new ReviewError('Complete merge history is no longer available.')
    for (const [i, n] of series.counts.entries()) {
      const day = start + i * dayMs
      if (day >= from && day < end) done += n
    }
    source = 'Bitbucket · ' + project
  } else {
    items = await work(b, now)
    for (const item of items) {
      if (item.done !== undefined) {
        if (item.done >= from && item.done < end) done++
      } else {
        open++
        if (item.due && item.due < dateOf(now)) overdue++
        if (/\bblocked\b/i.test(item.status ?? '')) blocked++
      }
    }
    source = 'Jira · ' + project
  }
  const members = items?.map((i) => digest(i.id ?? i.key)).sort() ?? []
  const current = new Set(members)
  if (previous?.members.some((m) => !current.has(m)))
    throw new ReviewError(
      'Previously visible delivery tickets are missing. Check the scope and permissions.',
    )
  const changed = !!previous && previous.members.length !== members.length
  const pace = Math.floor((target * Math.max(0, asOf - from)) / (end - from))
  const status =
    done >= target
      ? 'achieved'
      : asOf >= end
        ? 'missed'
        : blocked || overdue || done < pace
          ? 'risk'
          : 'tracking'
  const progress: DeliveryProgress = {
    checked: asOf,
    source,
    through,
    target,
    unit,
    done,
    open,
    total: items?.length ?? done,
    blocked,
    overdue,
    status,
    changed,
    ...(items && { items }),
  }
  return {
    progress,
    baseline: { members, done, state: status, checked: now } satisfies Baseline,
    previous,
  }
}
export async function deliveryAlerts(
  id: string,
  watch: Watch,
  observation: Awaited<ReturnType<typeof observeDelivery>>,
  expires: number,
) {
  const { progress: p, baseline, previous } = observation
  const alerts: Alert[] = []
  if (p.status === 'risk' && watch.policy.rules.includes('risk') && previous?.state !== 'risk')
    alerts.push({
      event: 'delivery',
      key: 'pace-' + (previous?.checked ?? 0),
      message: 'Delivery at risk',
      detail: 'Open the agreement to review progress and remaining work.',
    })
  if (p.status === 'missed' && watch.policy.rules.includes('breach'))
    alerts.push({
      event: 'delivery',
      key: 'deadline',
      message: 'Delivery target missed',
      detail: 'Review the evidence for the agreed window.',
    })
  if (p.status === 'achieved' && watch.policy.rules.includes('due'))
    alerts.push({
      event: 'delivery',
      key: 'reached',
      message: 'Delivery target reached',
      detail: 'Verify acceptance against the contract.',
    })
  const daysLeft = (Date.parse(p.through) - utcDay(p.checked)) / dayMs
  if (
    daysLeft >= 0 &&
    daysLeft <= watch.policy.lead &&
    p.status === 'tracking' &&
    watch.policy.rules.includes('due')
  )
    alerts.push({
      event: 'delivery',
      key: 'due',
      message: 'Delivery deadline approaching',
      detail: 'Confirm the remaining work before the agreed deadline.',
    })
  if (p.changed && watch.policy.rules.includes('due'))
    alerts.push({
      event: 'delivery',
      key: 'scope-' + digest(baseline.members),
      message: 'Delivery scope changed',
      detail: 'Review the work now included in this agreement.',
    })
  const commit = () => kvs.set(keyFor(id, 'delivery-observed'), baseline, { ttl: ttl(expires) })
  return { alerts, commit }
}
