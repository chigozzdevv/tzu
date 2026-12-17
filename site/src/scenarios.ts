import { deliveryForecast, type History } from '@/engine/delivery'
import { suggestion } from '@/reports/assessment'
import type { Showcase } from '@/samples/showcase'
import type { Investigation } from '@/shared/investigation'
import { money, type Plan } from '@/shared/portfolio'
import type { Source } from '@/shared/review'
import issues from '@/site/data/jira.json'
import { brief, offer, resolution, support, trial } from '@/site/support'

const checked = Date.UTC(2026, 11, 17)
const history: History = {
  omitted: 0,
  cancelled: 0,
  items: issues.map(([key, created, done, status]) => {
    if (!key || !created || !status) throw Error('Incomplete Jira history.')
    return {
      key,
      status,
      created: Date.parse(created),
      active: !done,
      ...(done && { done: Date.parse(done) }),
    }
  }),
}
const work = { unit: 'bug', project: 'JRASERVER', quantity: 15, days: 42, chart: 'bars' } as const
export const delivery: Investigation = {
  checked,
  history,
  quantity: work.quantity,
  days: work.days,
  project: { key: work.project, name: 'Jira Data Center' },
  type: { id: 'bug', name: 'Bug' },
  result: deliveryForecast(work.quantity, work.days, checked, history),
  stamp: 'jraserver-2026-12-17',
  gaps: [],
}
const suggested = suggestion(delivery)
if (!suggested) throw Error('No delivery alternative found.')
export const alternative = suggested
export const deliveryTrial = { quantity: work.quantity, days: 56 }
export const lease: Plan = {
  kind: 'lease',
  passage: 'p1',
  zone: 'UTC',
  currency: 'USD',
  months: 12,
  current: { amount: 20771.37, charge: 0, due: '2025-09-01' },
  proposal: { amount: 21394.51, charge: 0, due: '2026-09-01' },
  offer: { amount: 21000, charge: 0, due: '2026-09-01' },
  dates: [],
}
function source(id: string, title: string, location: string, text: string): Source {
  return {
    id,
    title,
    space: 'Public benchmarks',
    version: 1,
    digest: 'sandbox',
    passages: [{ id: 'p1', location, text, state: 'candidate' }],
  }
}
const quote = `The team will fix ${work.quantity} additional bugs within six weeks.`
const serviceText =
  'Resolve at least 90% of priority 2 incidents within 24 hours each month. Measure elapsed time from opening to resolution.'
export function examples(compare?: string): Showcase {
  if (!lease.current) throw Error('Missing prior monthly rent.')
  return {
    delivery: {
      source: source(
        'delivery',
        'Bug fix proposal',
        'Example proposal · Jira Data Center history',
        quote,
      ),
      term: {
        passage: 'p1',
        quote,
        kind: 'delivery',
        subject: 'Additional bug fixes',
        inquiry: 'bug-fixes',
        work,
      },
      data: delivery,
      offer: compare === 'delivery' ? deliveryTrial : alternative,
    },
    service: {
      source: source('service', 'Incident resolution', 'Example proposal · May 2016', serviceText),
      snapshot: support,
      proposal: resolution,
      offer: compare === 'service' ? trial : offer,
      brief,
      assumption:
        'UCI · Amaral, Fantinato & Peres · CC BY 4.0 · doi.org/10.24432/C57S4H. May 2016, initial priority 2. Elapsed time from opening to resolution. Source time zone unknown, displayed in UTC.',
    },
    lease: {
      source: source(
        'lease',
        'Cleburne lease',
        'Section 1.06 · Base rent summary',
        `Monthly base rent is ${money(lease.current.amount, lease.currency)} from September 2025 through August 2026 and ${money(lease.proposal.amount, lease.currency)} from September 2026 through August 2027. Rent is due on the first of each month.`,
      ),
      plan: lease,
      checked,
    },
  }
}
