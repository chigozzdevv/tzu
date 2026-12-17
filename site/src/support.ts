import { optimize } from '@/engine/optimize'
import { replay } from '@/engine/replay'
import type { Snapshot, Terms } from '@/engine/types'
import type { Brief } from '@/shared/insights'
import incidents from '@/site/data/incidents.json'

export const support: Snapshot = {
  id: 'uci-p2-may-2016',
  from: '2016-05',
  through: '2016-05',
  zone: 'UTC',
  cutoff: Date.UTC(2016, 6, 1),
  tickets: incidents.map(([key, opened, closed]) => {
    if (!key || !opened || !closed) throw Error('Incomplete incident dates.')
    return {
      key,
      id: key,
      service: 'Priority 2',
      created: Date.parse(opened),
      resolved: Date.parse(closed),
      complete: true,
      events: [],
    }
  }),
  gaps: [],
}
export const resolution: Terms = {
  label: 'Proposal',
  metric: 'resolution',
  target: 9000,
  limits: [{ service: 'Priority 2', minutes: 24 * 60 }],
}
export const trial: Terms = {
  ...resolution,
  label: 'Counteroffer',
  limits: [{ service: 'Priority 2', minutes: 72 * 60 }],
}
const days = Array.from({ length: 14 }, (_, i) => (i + 1) * 1440)
const shortest = optimize(support, resolution, 'Priority 2', days).best
if (!shortest) throw Error('No passing whole-day resolution deadline.')
export const offer = { ...shortest.terms, label: 'Counteroffer' }
export const offerDays = shortest.minutes / 1440
export const proposal = replay(support, resolution)
const month = proposal.monthly[0]
if (!month || month.provisional || month.rate === null)
  throw Error('Missing complete service month.')
const needed = Math.ceil((month.covered * resolution.target) / 10000)
export const allowedLate = month.covered - needed
export const brief: Brief = {
  month: support.from,
  focus: 'missed',
  impact: `The target required ${needed} resolutions within 24 hours. The team would have needed ${needed - month.met} more on time.`,
  evidence: `${month.missed} of ${month.covered} incidents took longer than 24 hours. The clock runs from opening to resolution.`,
  negotiation: `The shortest whole-day deadline that met the target in May was ${offerDays} days.`,
  executive: `Only ${month.met} of ${month.covered} priority 2 incidents were resolved within a day.`,
  operations: `Check the ${month.missed} incidents that exceeded 24 hours before committing to a faster resolution.`,
}
