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
            <option value="work">Working hours</option>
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
          <details className="work-week">
            <summary>Working days and breaks</summary>
            <div className="tc-actions">
              {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((day, i) => {
                const days = calendar.days ?? [1, 2, 3, 4, 5]
                return (
                  <label key={day}>
                    <input
                      type="checkbox"
                      checked={days.includes(i + 1)}
                      disabled={days.length === 1 && days.includes(i + 1)}
                      onChange={(e) =>
                        edit({
                          ...terms,
                          calendar: {
                            ...calendar,
                            days: e.target.checked
                              ? [...days, i + 1].sort()
                              : days.filter((d) => d !== i + 1),
                          },
                        })
                      }
                    />
                    {day}
                  </label>
                )
              })}
            </div>
            <label>
              <input
                type="checkbox"
                checked={!!calendar.pause}
                onChange={(e) => {
                  const { pause: _, ...other } = calendar
                  edit({
                    ...terms,
                    calendar: e.target.checked
                      ? {
                          ...other,
                          pause: {
                            start: Math.floor((other.start + other.end) / 2),
                            end: Math.floor((other.start + other.end) / 2) + 1,
                          },
                        }
                      : other,
                  })
                }}
              />
              Exclude a daily break
            </label>
            {calendar.pause &&
              (['start', 'end'] as const).map((k) => (
                <label key={k}>
                  Break {k}
                  <input
                    type="time"
                    required
                    value={hour(calendar.pause?.[k] ?? 0)}
                    min={hour(
                      (k === 'end' ? (calendar.pause?.start ?? calendar.start) : calendar.start) +
                        1,
                    )}
                    max={hour(calendar.end - 1)}
                    onChange={(e) => {
                      if (calendar.pause && e.target.value)
                        edit({
                          ...terms,
                          calendar: {
                            ...calendar,
                            pause: { ...calendar.pause, [k]: minutes(e.target.value) },
                          },
                        })
                    }}
                  />
                </label>
              ))}
          </details>
        </div>
      )}
    </div>
  )
}
