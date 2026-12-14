import { monthStart, months } from '@/engine/clock'
import { firstReply } from '@/engine/first-reply'
import type { Comparison, Run, Snapshot, Tally, Terms, Verdict } from '@/engine/types'

export const engineVersion = '2.0'
function checkTerms({ target, limits, label }: Terms) {
  if (!label.trim() || !Number.isInteger(target) || target < 0 || target > 10000)
    throw new Error('Provide a label and a target between 0 and 100%.')
  if (
    !limits.some((t) => t.minutes !== null) ||
    new Set(limits.map((t) => t.service.trim())).size !== limits.length
  )
    throw new Error('Include at least one service and define each service once.')
  for (const { service, minutes } of limits) {
    if (
      !service.trim() ||
      (minutes !== null && (!Number.isSafeInteger(minutes) || minutes <= 0 || minutes > 525600))
    )
      throw new Error('Use whole minutes between 1 and 525600.')
  }
}

export function score(
  rows: Verdict[],
  month: string,
  target: number,
  open: boolean,
  incomplete: boolean,
): Tally {
  const counts = { met: 0, missed: 0, unknown: 0, pending: 0, scope: 0, excluded: 0 }
  for (const row of rows) counts[row.status]++
  const { met, missed, unknown, pending, scope } = counts
  const covered = met + missed + unknown + pending
  const provisional = incomplete || open || scope > 0 || unknown > 0 || pending > 0
  return {
    month,
    ...counts,
    covered,
    open,
    provisional,
    rate: met + missed ? met / (met + missed) : null,
    lower: covered && !scope ? met / covered : null,
    upper: covered && !scope ? (covered - missed) / covered : null,
    passed: provisional || !covered ? null : met * 10000 >= target * covered,
  }
}

export function replay(snapshot: Snapshot, terms: Terms, maximum = 24): Run {
  checkTerms(terms)
  const { from, through, cutoff, zone, tickets, gaps } = snapshot
  const window = months(from, through, maximum)
  const rows = tickets
    .slice()
    .sort((a, b) => a.created - b.created || a.id.localeCompare(b.id))
    .map((ticket) => firstReply(ticket, terms, cutoff, zone))
  if (
    new Set(rows.map((r) => r.id)).size !== rows.length ||
    rows.some((r) => !window.includes(r.month)) ||
    tickets.some((t) => t.created > cutoff)
  )
    throw new Error('Duplicate or out-of-window request.')
  const groups = new Map<string, Verdict[]>()
  for (const row of rows) {
    let bucket = groups.get(row.month)
    if (!bucket) {
      bucket = []
      groups.set(row.month, bucket)
    }
    bucket.push(row)
  }
  const monthly = window.map((month) =>
    score(
      groups.get(month) ?? [],
      month,
      terms.target,
      cutoff < monthStart(month, zone, 1),
      gaps.length > 0,
    ),
  )
  return { terms, rows, monthly }
}

export function compare(before: Run, after: Run): Comparison {
  if (before.rows.length !== after.rows.length)
    throw new Error('Use the same evidence for both scenarios.')
  const out: Comparison = {
    entered: [],
    left: [],
    changed: [],
    unresolved: [],
    common: { count: 0, before: 0, after: 0 },
  }
  for (const [index, a] of before.rows.entries()) {
    const b = after.rows[index]
    if (!b || a.id !== b.id || a.month !== b.month)
      throw new Error('Request identities do not match.')
    if (a.status !== b.status) out.changed.push(a.id)
    if (a.status === 'scope' || b.status === 'scope') {
      out.unresolved.push(a.id)
      continue
    }
    if (a.status === 'excluded') {
      if (b.status !== 'excluded') out.entered.push(a.id)
      continue
    }
    if (b.status === 'excluded') {
      out.left.push(a.id)
      continue
    }
    out.common.count++
    if (a.status === 'met') out.common.before++
    if (b.status === 'met') out.common.after++
  }
  return out
}
