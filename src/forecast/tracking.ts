import { monthAt, monthStart } from '@/engine/clock'
import type { Run, Snapshot, Ticket } from '@/engine/types'
import {
  type Day,
  type Demand,
  dailyCounts,
  prepare,
  project,
  type Range,
  shiftMonth,
  version,
} from '@/forecast/demand'

export type Expected = {
  month: string
  volume: Range
  regular?: Range
  selected?: { hours: number; rate: Range }
}
export type Ledger = {
  version: string
  asOf: string
  history: Day[]
  predictions: Expected[]
  problem?: string
}
export type Progress = {
  next?: Expected
  problem?: string
  previous?: Expected & { actual: number; rate?: number }
}
const expected = (d: Demand): Expected => ({ month: d.month, volume: d.requests })

export function initialize(snapshot: Snapshot, now: number, regular?: Range): Ledger | undefined {
  const data = prepare(snapshot, now)
  if ('problem' in data) return
  return {
    version,
    asOf: monthAt(now, snapshot.zone),
    history: data.history,
    predictions: [{ ...expected(data.demand), ...(regular && { regular }) }],
  }
}

// Publish exactly once per forecast origin. Missing observations break the
// time series. Never turn a disabled month or partial import into zero demand.
export function roll(
  ledger: Ledger,
  asOf: string,
  zone: string,
  closed: Ticket[],
  gaps: string[],
): Ledger {
  if (asOf <= ledger.asOf) return ledger
  const month = shiftMonth(asOf, -1)
  const prior =
    ledger.asOf === month && (ledger.version === version || ledger.version === 'weekly-1')
      ? ledger.history
      : []
  const complete =
    !gaps.length && !closed.some((t) => t.uncertainCustomer || !t.service || !t.complete)
  const limit = shiftMonth(asOf, -24)
  const history = complete
    ? [
        ...prior.filter((d) => d.date.slice(0, 7) >= limit),
        ...dailyCounts(month, month, zone, closed),
      ]
    : []
  const predictions = ledger.predictions.filter((x) => x.month >= month)
  const result = project(history, asOf)
  return 'problem' in result
    ? { version, asOf, history, predictions, problem: result.problem }
    : { version, asOf, history, predictions: [...predictions, expected(result.demand)] }
}

export function compareActual(
  ledger: Ledger,
  snapshot: Snapshot,
  run: Run,
  started: number,
): Progress {
  const now = monthAt(snapshot.cutoff, snapshot.zone)
  const next = ledger.predictions.find((p) => p.month === shiftMonth(now, 1))
  const status: Progress = {
    ...(next && { next }),
    ...(ledger.problem && { problem: ledger.problem }),
  }
  const last = shiftMonth(now, -1)
  const prediction = ledger.predictions.find((p) => p.month === last)
  const tally = run.monthly.find((t) => t.month === last)
  if (
    !prediction ||
    started > monthStart(last, snapshot.zone) ||
    !tally ||
    tally.open ||
    tally.scope ||
    snapshot.gaps.length
  )
    return status
  const actual = tally.covered + tally.excluded
  const rate = !tally.provisional && tally.rate !== null ? tally.rate : undefined
  status.previous = { ...prediction, actual, ...(rate !== undefined && { rate }) }
  return status
}
