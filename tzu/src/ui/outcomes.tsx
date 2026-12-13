import { ChartNoAxesColumn, Table2 } from 'lucide-react'
import { movement } from '@/engine/movement'
import type { Outcome, Run } from '@/engine/types'
import { Bars, Breakdown } from '@/ui/bars'
import { period } from '@/ui/format'
import type { Filter } from '@/ui/types'

type Props = {
  after: Run
  before: Run
  month: string
  table: boolean
  setTable: (show: boolean) => void
  inspect: (filter: Filter, base?: boolean) => void
}
export function Outcomes({ before, after, month, table, setTable, inspect }: Props) {
  const runs = before === after ? [before] : [before, after]
  const delta = movement(before, after, month)
  const { common } = delta
  const rows = runs.flatMap((r) => r.monthly.filter((m) => m.month === month))
  const names = runs.map((r) => r.terms.label)
  const select = (index: number, status: Outcome | 'all') =>
    inspect(status, index === 0 && runs.length > 1)
  return (
    <section className="tc-card tc-outcomes">
      <div className="tc-row">
        <h2>First reply performance</h2>
        <div className="tc-switch">
          <button type="button" aria-pressed={!table} onClick={() => setTable(false)}>
            <ChartNoAxesColumn size={15} />
            Chart
          </button>
          <button type="button" aria-pressed={table} onClick={() => setTable(true)}>
            <Table2 size={15} />
            Table
          </button>
        </div>
      </div>
      <p>{period(month)} · Select a count to inspect requests. Rates use measured outcomes only.</p>
      {table ? (
        <Breakdown rows={rows} names={names} onSelect={select} />
      ) : (
        <Bars names={names} rows={rows} onSelect={select} />
      )}
      {rows.some((r) => r.provisional) && (
        <p className="tc-warn">
          Provisional results. Check open months, unknown scope and unverified replies before
          recommending terms.
        </p>
      )}
      {runs.length > 1 && (
        <div className="tc-move">
          <div>
            <strong>
              {common.before} → {common.after}
            </strong>
            <span>On time among {common.count} covered by both</span>
          </div>
          <button type="button" onClick={() => inspect('left')}>
            <strong>{delta.left.length}</strong>Left coverage
          </button>
          <button type="button" onClick={() => inspect('entered')}>
            <strong>{delta.entered.length}</strong>Entered coverage
          </button>
          <button type="button" onClick={() => inspect('new-miss')}>
            <strong>{delta.misses}</strong>New misses
          </button>
        </div>
      )}
    </section>
  )
}
