import type { Snapshot, Terms, Ticket } from '@/engine/types'

const start = Date.UTC(2026, 10, 1, 9)
function ticket(i: number): Ticket {
  const created = start + i * 6 * 3600000
  const minutes = i < 88 ? 90 : i < 90 ? 180 : i < 95 ? 225 : 300
  return {
    id: String(i + 1),
    key: `HELP-${i + 1}`,
    created,
    service: i < 90 ? 'Core' : 'Integrations',
    complete: true,
    events: [
      { id: '1', at: created + 60000, kind: 'automation' },
      { id: '2', at: created + 120000, kind: 'customer' },
      { id: '3', at: created + 240000, kind: 'internal' },
      { id: '4', at: created + minutes * 60000, kind: 'support' },
    ],
  }
}
export const sample: Snapshot = {
  id: 'northwind-2026-11',
  zone: 'Africa/Lagos',
  from: '2026-11',
  through: '2026-11',
  cutoff: Date.UTC(2026, 11, 2),
  tickets: Array.from({ length: 100 }, (_, i) => ticket(i)),
  gaps: [],
}
export function terms(label: string, core: number, integration: number | null): Terms {
  return {
    label,
    target: 9500,
    limits: [
      { service: 'Core', minutes: core },
      { service: 'Integrations', minutes: integration },
    ],
  }
}
export const current = terms('Current', 240, 240)
export const draft = terms('Draft', 120, null)
export const retained = terms('Keep integrations', 120, 240)
export const counter = terms('Counteroffer', 180, 240)
