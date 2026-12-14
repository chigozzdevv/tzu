import { monthStart } from '@/engine/clock'
import type { Ticket } from '@/engine/types'

const add = (counts: Map<string, number>, key: string) =>
  counts.set(key, (counts.get(key) ?? 0) + 1)
function profile() {
  return {
    count: 0,
    arrivals: new Map<string, number>(),
    mix: new Map<string, number>(),
    effort: new Map<string, number[]>(),
  }
}
function distance(a: Map<string, number>, b: Map<string, number>, n: number, m: number) {
  let total = 0
  for (const key of new Set([...a.keys(), ...b.keys()]))
    total += Math.abs((a.get(key) ?? 0) / n - (b.get(key) ?? 0) / m)
  return total / 2
}
const median = (values: number[]) =>
  values.sort((a, b) => a - b)[Math.floor(values.length / 2)] as number
export function shiftRisk(
  tickets: Ticket[],
  through: string,
  zone: string,
  records: Map<string, number | undefined>,
) {
  const start = monthStart(through, zone, -3)
  const last = monthStart(through, zone)
  const fmt = new Intl.DateTimeFormat('en-GB', {
    timeZone: zone,
    hourCycle: 'h23',
    hour: '2-digit',
  })
  const prior = profile(),
    recent = profile()
  for (const t of tickets) {
    if (t.created < start || !t.service) continue
    const period = t.created < last ? prior : recent
    period.count++
    const band = String(Math.floor(Number(fmt.format(t.created)) / 3))
    add(period.arrivals, band)
    add(period.mix, t.service)
    const minutes = records.get(t.id)
    if (minutes) {
      const data = period.effort.get(t.service) ?? []
      data.push(minutes)
      period.effort.set(t.service, data)
    }
  }
  if (!recent.count || !prior.count)
    return 'Recent arrival history is missing. Refresh the workload before estimating shifts.'
  const threshold = Math.max(0.35, 1.5 * Math.sqrt(1 / prior.count + 1 / recent.count))
  if (distance(prior.arrivals, recent.arrivals, prior.count, recent.count) > threshold)
    return 'Request times shifted in the latest month. Staffing and savings estimates need more history at the new hours.'
  if (distance(prior.mix, recent.mix, prior.count, recent.count) > threshold)
    return 'The mix of services changed in the latest month. Review the workload before estimating shifts.'
  for (const [service, current] of recent.effort) {
    const past = prior.effort.get(service)
    if (!past || past.length < 20 || current.length < 10) continue
    const ratio = median(current) / median(past)
    if (ratio >= 1.5 || ratio <= 2 / 3)
      return 'Recorded handling time changed materially. Check staffing before relying on projected costs.'
  }
}
