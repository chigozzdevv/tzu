import { monthlyCost } from '@/engine/options'
import type { Staffing } from '@/engine/types'
import type { Expense } from '@/shared/portfolio'

export const expenseColumns = 'month,currency,hours,cost,reference'
export function readExpenses(text: string): Expense[] {
  const [header, ...lines] = text.trim().split(/\r?\n/)
  if (header?.trim().toLowerCase() !== expenseColumns || !lines.length || lines.length > 36)
    throw Error('Use the five column headers and up to 36 monthly rows.')
  const months = new Set<string>()
  return lines.map((line, i) => {
    const match =
      /^(\d{4}-(?:0[1-9]|1[0-2])),([a-z]{3}),(\d+(?:\.\d+)?),(\d+(?:\.\d{1,2})?),(?:"((?:[^"]|"")*)"|([^",]+))$/i.exec(
        line.trim(),
      )
    const month = match?.[1] ?? ''
    const currency = match?.[2]?.toUpperCase() ?? ''
    const reference = (match?.[5]?.replaceAll('""', '"') ?? match?.[6] ?? '').trim()
    const hours = Number(match?.[3]),
      cost = Number(match?.[4])
    if (
      !match ||
      months.has(month) ||
      hours > 1e10 ||
      cost > 1e10 ||
      !reference ||
      reference.length > 100
    )
      throw Error('Check the date, amounts, reference and duplicate months on row ' + (i + 2) + '.')
    months.add(month)
    return { month, currency, hours, cost, reference }
  })
}
export function variance(staff: Staffing, expense: Expense) {
  if (staff.currency !== expense.currency) return
  const estimate = monthlyCost(staff)
  if (estimate === undefined) return
  return {
    estimate,
    cost: Math.round((expense.cost - estimate) * 100) / 100,
    hours: Number((expense.hours - staff.hours).toFixed(6)),
  }
}
