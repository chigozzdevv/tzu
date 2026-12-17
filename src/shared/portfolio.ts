import type { Run, Snapshot, Terms } from '@/engine/types'
import type { Progress } from '@/forecast/tracking'
import type { IndexItem } from '@/shared/invoke'

export type Price = { amount: number; charge: number; due: string }
export type Plan = {
  kind: 'lease' | 'delivery'
  passage: string
  currency: string
  months: number
  zone: string
  current?: Price
  proposal: Price
  offer: Price
  dates: { name: string; date: string }[]
}
export type Choice = 'approve' | 'revise' | 'defer'
export type PlanRecord = {
  id: string
  revision: number
  created: number
  plan: Plan
  choice?: Choice
  reason: string
  notify: boolean
}
export const events = ['renewal', 'risk', 'miss', 'breach', 'due', 'payment', 'forecast'] as const
export type EventKind = (typeof events)[number]
export type Policy = { enabled: boolean; rules: EventKind[]; lead: number; renewal?: string }
export type Enrollment = {
  policy: Policy
  until: string
  allocation?: import('@/forecast/allocation').Allocation
}
export type Notice = {
  id: string
  review: string
  event: EventKind | 'health' | 'overdue' | 'service' | 'delivery'
  created: number
  read: boolean
  message: string
  detail: string
}
export type Watch = Enrollment & {
  id: string
  started: number
  zone: string
  delivery?: { inquiry: string; through: string }
  run?: string
  terms?: Terms
  plan?: PlanRecord
  checked?: number
  origin?: 'manual' | 'scheduled'
  scheduled?: number
  late?: boolean
  issue?: boolean
  missing?: boolean
  summary?: string
}
export type LiveResult = {
  forecast?: Progress
  investigation?: string
  result: Run
  snapshot: Snapshot
}
export type Entry = IndexItem & {
  link?: import('@/shared/review').Link
  title: string
  changed: boolean
  unavailable?: boolean
  active?: boolean
  watch?: Watch
  notices?: Notice[]
  latest?: string
  decision?: Choice
  plan?: boolean
}
export const defaultPolicy = (enabled = false): Policy => ({
  enabled,
  rules: ['renewal', 'risk', 'miss', 'breach', 'due', 'payment', 'forecast'],
  lead: 30,
})
export function planTotal(plan: Pick<Plan, 'months'>, price: Pick<Price, 'amount' | 'charge'>) {
  return Math.round((price.amount + price.charge) * plan.months * 100) / 100
}
export const poolMembers = (items: Entry[], review: string) =>
  items.flatMap((item) =>
    item.id !== review && item.watch?.terms?.staffing
      ? [{ title: item.title, staff: item.watch.terms.staffing }]
      : [],
  )
export const money = (n: number, currency: string) =>
  new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(n)
export const dateLabel = (date: string) =>
  new Date(date + 'T12:00Z').toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  })
export type Completion = { item: string; completed: string; reference: string }
export type Expense = {
  month: string
  currency: string
  hours: number
  cost: number
  reference: string
}
export type Actual = Completion | Expense
export type Journal = { revision: number; records: (Actual & { created: number })[] }
export const recordKey = (a: Actual) => ('item' in a ? a.item : a.month)

export function hasCounteroffer({ offer, proposal }: Plan) {
  return (
    offer.amount !== proposal.amount ||
    offer.charge !== proposal.charge ||
    offer.due !== proposal.due
  )
}
