import { teamKey } from '@/engine/team'
import { shiftMonth } from '@/forecast/demand'
import type { Feed } from '@/shared/operations'
import type { Expense } from '@/shared/portfolio'

export function measures(feed: Feed, month: string, team?: string, currency?: string) {
  const receipts = feed.receipts
  const payroll = receipts.find((r) => r.data.source === 'gusto' && r.data.month === month)
  const shifts = receipts.find(
    (r) => r.data.source === 'roster' && r.data.month === shiftMonth(month, 2),
  )
  const worked = receipts.find((r) => r.data.source === 'timesheet' && r.data.month === month)
  if (teamKey(team) && teamKey(team) !== teamKey(feed.team)) return
  const cost =
    payroll?.data.source === 'gusto' && (!currency || currency === 'USD')
      ? (payroll.data.gross + payroll.data.taxes) / 100
      : undefined
  const capacity = shifts?.data.source === 'roster' ? shifts.data.hours : undefined
  const hours = worked?.data.source === 'timesheet' ? worked.data.hours : undefined
  return { team: feed.team, cost, capacity, hours }
}
export function expense(
  feed: Feed,
  month: string,
  currency: string,
  team?: string,
): Expense | undefined {
  const values = measures(feed, month, team, currency)
  if (!values || (values.cost === undefined && values.hours === undefined)) return
  const sources = [
    values.cost !== undefined ? 'Gusto' : '',
    values.hours !== undefined ? 'Deputy' : '',
  ].filter(Boolean)
  return {
    month,
    currency,
    cost: values.cost ?? Number.NaN,
    hours: values.hours ?? Number.NaN,
    reference: sources.join(' + ') + ' · ' + month,
  }
}
