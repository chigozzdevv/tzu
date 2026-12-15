import { RotateCcw } from 'lucide-react'
import { changeLimit } from '@/engine/optimize'
import { maximumDeadline } from '@/engine/schedule'
import type { Snapshot, Terms } from '@/engine/types'
import { clockName, duration, goal, serviceName } from '@/ui/format'

type Props = {
  value: Terms
  snapshot?: Snapshot
  onEdit?: (terms: Terms) => void
  reset?: () => void
}
export function TermCard({ value, onEdit, reset, snapshot }: Props) {
  const uniform = value.limits.every((l) => l.minutes === value.limits[0]?.minutes)
  return (
    <div className="tc-rule">
      {onEdit && value.limits.length > 2 && (
        <label>
          Set all deadlines (minutes)
          <input
            type="number"
            min="1"
            max="525600"
            placeholder={uniform ? String(value.limits[0]?.minutes || '') : 'Mixed'}
            onChange={(e) => {
              const n = e.target.valueAsNumber
              if (Number.isSafeInteger(n) && n > 0 && n <= 525600)
                onEdit({ ...value, limits: value.limits.map((l) => ({ ...l, minutes: n })) })
            }}
          />
        </label>
      )}
      <div className="tc-row">
        <h3>{value.label}</h3>
        {reset ? (
          <button type="button" className="tc-link" onClick={reset}>
            <RotateCcw size={14} /> Reset
          </button>
        ) : (
          <span className="tc-sub">{clockName(value)}</span>
        )}
      </div>
      {value.limits.map((l) => (
        <div key={l.service} className="tc-line">
          <span>{serviceName(l.service, snapshot)}</span>
          {onEdit ? (
            <div className="tc-inputs">
              {l.minutes !== null ? (
                <>
                  <input
                    aria-label={
                      serviceName(l.service, snapshot) +
                      (value.metric ? ' resolution minutes' : ' response minutes')
                    }
                    type="number"
                    min="1"
                    max={maximumDeadline(value.calendar)}
                    required
                    value={l.minutes || ''}
                    onChange={(e) => onEdit(changeLimit(value, l.service, Number(e.target.value)))}
                  />
                  <span>min</span>
                </>
              ) : (
                <span>Excluded</span>
              )}
              <label className="tc-toggle">
                <input
                  type="checkbox"
                  checked={l.minutes !== null}
                  onChange={(e) =>
                    onEdit(changeLimit(value, l.service, e.target.checked ? 0 : null))
                  }
                  aria-label={'Cover ' + serviceName(l.service, snapshot)}
                />
                <span />
              </label>
            </div>
          ) : (
            <strong>{duration(l.minutes)}</strong>
          )}
        </div>
      ))}
      <div className="tc-line">
        <span>Monthly target</span>
        {onEdit ? (
          <div className="tc-inputs">
            <input
              aria-label="Monthly target percent"
              type="number"
              step="0.01"
              required
              min="0"
              max="100"
              value={value.target < 0 ? '' : value.target / 100}
              onChange={(e) =>
                onEdit({
                  ...value,
                  target: e.target.value === '' ? -1 : Math.round(e.target.valueAsNumber * 100),
                })
              }
            />
            %
          </div>
        ) : (
          <strong>{goal(value.target)}</strong>
        )}
      </div>
    </div>
  )
}
