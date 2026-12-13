export type Role = 'support' | 'internal' | 'automation' | 'customer' | 'unknown'
export type Reply = { id: string; at: number; kind: Role }
export type Ticket = {
  id: string
  key: string
  created: number
  updated?: string
  service: string | null
  events: Reply[]
  complete: boolean
  uncertainCustomer?: boolean
}
export type Snapshot = {
  id: string
  zone: string
  from: string
  through: string
  cutoff: number
  tickets: Ticket[]
  gaps: string[]
}
export type Limit = { service: string; minutes: number | null }
export type Terms = { label: string; limits: Limit[]; target: number }
export type Outcome = 'met' | 'missed' | 'pending' | 'unknown' | 'excluded' | 'scope'
export type Verdict = {
  id: string
  month: string
  status: Outcome
  reason: string
  deadline?: number
  reply?: Reply
  elapsed?: number
}
export type Tally = Record<Outcome, number> & {
  month: string
  covered: number
  rate: number | null
  lower: number | null
  upper: number | null
  passed: boolean | null
  open: boolean
  provisional: boolean
}
export type Run = { terms: Terms; rows: Verdict[]; monthly: Tally[] }
export type Comparison = {
  entered: string[]
  left: string[]
  changed: string[]
  unresolved: string[]
  common: { count: number; before: number; after: number }
}
export const statuses: Record<Outcome, string> = {
  met: 'Met',
  missed: 'Missed',
  pending: 'Pending',
  unknown: 'Unknown',
  excluded: 'Excluded',
  scope: 'Unknown scope',
}
export const roles: Record<Role, string> = {
  support: 'Public support reply',
  internal: 'Internal note',
  automation: 'Automation',
  customer: 'Customer comment',
  unknown: 'Unverified author',
}
