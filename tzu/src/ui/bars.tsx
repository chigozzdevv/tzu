import type { Outcome, Tally } from '@/engine/types'
import { statuses } from '@/engine/types'
import { fraction, pct, verdict } from '@/ui/format'

const order = Object.keys(statuses) as Outcome[]
type Props = {
  names: string[]
  rows: Tally[]
  onSelect?: (index: number, status: Outcome | 'all') => void
}
export function Bars({ rows, names, onSelect }: Props) {
  const visible = order.filter((s) => rows.some((r) => r[s] > 0))
  return (
    <div className="tc-bars">
      {rows.map((r, i) => {
        const total = r.covered + r.scope + r.excluded
        return (
          <div className="tc-bar-row" key={names[i]}>
            <div>
              <strong>{names[i]}</strong>
              <span className="tc-sub">{fraction(r)} on time</span>
            </div>
            <fieldset className="tc-track" aria-label={names[i] + ' outcomes'}>
              {visible.map((s) =>
                r[s] > 0 ? (
                  <button
                    type="button"
                    className={'tc-mark ' + s}
                    style={{ width: (r[s] * 100) / total + '%' }}
                    title={r[s] + ' ' + statuses[s]}
                    key={s}
                    disabled={!onSelect}
                    onClick={() => onSelect?.(i, s)}
                    aria-label={names[i] + ', ' + r[s] + ' ' + statuses[s]}
                  >
                    {r[s] / total >= 0.075 ? r[s] : ''}
                  </button>
                ) : null,
              )}
            </fieldset>
            <div className="tc-rate">
              <b>{pct(r.rate)}</b>
              <span className={'tc-sub ' + (r.passed === false ? 'negative' : '')}>
                {verdict(r)}
              </span>
            </div>
          </div>
        )
      })}
      <div className="tc-legend">
        {visible.map((s) => (
          <span key={s}>
            <i className={s} />
            {statuses[s]}
          </span>
        ))}
      </div>
    </div>
  )
}
export function Breakdown({ rows, names, onSelect }: Props) {
  return (
    <div className="tc-scroll">
      <table>
        <thead>
          <tr>
            <th>Terms</th>
            <th>Covered</th>
            {order.map((s) => (
              <th key={s}>{statuses[s]}</th>
            ))}
            <th>Observed</th>
            <th>Possible</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={names[i]}>
              <th>{names[i]}</th>
              <td>{r.covered}</td>
              {order.map((s) => (
                <td key={s}>
                  <button
                    type="button"
                    className="tc-link"
                    disabled={!onSelect}
                    onClick={() => onSelect?.(i, s)}
                  >
                    {r[s]}
                  </button>
                </td>
              ))}
              <td>
                {fraction(r)} · {pct(r.rate)}
              </td>
              <td>{r.lower === null ? 'Unresolved' : pct(r.lower) + ' – ' + pct(r.upper)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
