import type { Terms } from '@/engine/types'
import { hour } from '@/ui/format'

const minutes = (value: string) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3))
export function ClockFields({
  terms,
  edit,
  disabled,
}: {
  terms: Terms
  edit: (t: Terms) => void
  disabled?: boolean
}) {
  if (disabled) return null
  const { metric, calendar, staffing: _, ...base } = terms
  function change(key: 'start' | 'end', value: string) {
    if (calendar && value) edit({ ...terms, calendar: { ...calendar, [key]: minutes(value) } })
  }
  return (
    <div>
      <div className="tc-fields">
        <label>
          {terms.label} · measure
          <select
            value={metric ?? 'reply'}
            onChange={(e) =>
              edit({
                ...base,
                ...(calendar ? { calendar } : {}),
                ...(e.target.value === 'resolution' ? { metric: 'resolution' } : {}),
              })
            }
          >
            <option value="reply">First public reply</option>
            <option value="resolution">Jira resolution</option>
          </select>
        </label>
        <label>
          Clock
          <select
            value={calendar ? 'work' : 'all'}
            onChange={(e) =>
              edit({
                ...base,
                ...(metric ? { metric } : {}),
                ...(e.target.value === 'work'
                  ? { calendar: { start: 540, end: 1020, holidays: [] } }
                  : {}),
              })
            }
          >
            <option value="all">24/7</option>
            <option value="work">Monday to Friday</option>
          </select>
        </label>
      </div>
      {calendar && (
        <div className="tc-fields">
          <label>
            Start
            <input
              type="time"
              required
              value={hour(calendar.start)}
              onChange={(e) => change('start', e.target.value)}
            />
          </label>
          <label>
            End
            <input
              type="time"
              required
              min={hour(calendar.start + 1)}
              value={hour(calendar.end)}
              onChange={(e) => change('end', e.target.value)}
            />
          </label>
          <label>
            Holidays
            <input
              placeholder="YYYY-MM-DD, …"
              defaultValue={calendar.holidays.join(', ')}
              onBlur={(e) =>
                edit({
                  ...terms,
                  calendar: {
                    ...calendar,
                    holidays: e.target.value.split(/[ ,]+/).filter(Boolean),
                  },
                })
              }
            />
          </label>
        </div>
      )}
    </div>
  )
}
