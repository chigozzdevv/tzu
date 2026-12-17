import { useState } from 'react'
import type { Window } from '@/forecast/allocation'
import { coverageLabel, datesFor, scheduleProblem, todayAt } from '@/monitor/rules'
import { useTabDraft } from '@/review/tab-drafts'
import {
  type Choice,
  dateLabel,
  defaultPolicy,
  type Enrollment,
  type PlanRecord,
  type Watch,
} from '@/shared/portfolio'
import { useActivity } from '@/ui/activity'
import { reviewPath } from '@/ui/client'
import { useDesk } from '@/ui/desk'
import { hour, period } from '@/ui/format'

const choices: Record<Choice, string> = {
  approve: 'Accept proposal',
  revise: 'Counteroffer',
  defer: 'Defer',
}
export type Selection = { choice: Choice; reason: string; notify: boolean }
export function Switch({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean
  onChange: (b: boolean) => void
  label: string
  disabled?: boolean
}) {
  return (
    <label className="switch">
      <input
        type="checkbox"
        role="switch"
        aria-checked={checked}
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
      {label}
    </label>
  )
}
export function Decision({
  version,
  zone,
  review,
  amendment,
  slot,
  initial,
  watch,
  plan,
  editable,
  archived,
  retention,
  description,
  record,
  activate,
  report,
  back,
  provisional: hasGaps,
  noOffer,
  canFollow,
  activationFields,
  throughDate,
}: {
  version: string
  activationFields?: import('react').ReactNode
  throughDate?: string
  review: string
  zone?: string
  amendment?: boolean
  slot?: Window
  initial?: Selection
  watch?: Watch
  plan?: PlanRecord
  editable: boolean
  archived?: boolean
  retention?: { until: number; editableUntil: number }
  description: (choice: Choice) => string
  record: (data: Selection) => Promise<void>
  activate: (config: Enrollment, follow: boolean) => Promise<void>
  report: () => void
  back: () => void
  noOffer?: boolean
  canFollow?: boolean
  provisional?: (choice: Choice) => boolean
}) {
  const { client, reload } = useDesk()
  const defaults: Selection = { choice: noOffer ? 'defer' : 'revise', notify: false, reason: '' }
  const [{ draft, editingDraft }, update] = useTabDraft(
    'decision',
    JSON.stringify([version, !!watch, editable, archived, noOffer]),
    { draft: initial ?? defaults, editingDraft: !initial && !watch },
  )
  const set = (draft: Selection) => update({ draft })
  const edit = (editingDraft: boolean) => update({ editingDraft })
  const editing = editingDraft && !archived
  const [confirm, show] = useState(false)
  const [limit, setLimit] = useState('')
  const [follow, track] = useState(false)
  const { task, error, busy } = useActivity()
  const clock = plan?.plan.zone ?? zone ?? 'UTC'
  const today = todayAt(Date.now(), clock)
  const day = (n: number) => today.add({ days: n }).toString()
  const [renewal, setRenewal] = useState('')
  const [customUntil, retain] = useState<string>()
  const through =
    confirm && plan
      ? datesFor({ plan, zone: clock, started: Date.now(), until: day(1093) }).at(-1)?.date
      : throughDate
  const until = customUntil ?? (through && through > day(365) ? through : day(365))
  const [enabled, enable] = useState(watch?.policy.enabled ?? false)
  const selected = editing ? draft.choice : (initial?.choice ?? draft.choice)
  const defer = selected === 'defer'
  const provisional = !!hasGaps?.(selected)
  const readOnly = !editable || !!watch || (archived && !initial)
  function toggle(checked: boolean) {
    if (watch) {
      task(async () => {
        await client.call('alerts', {
          review,
          watch: watch.id,
          policy: {
            ...watch.policy,
            enabled: checked,
            rules: watch.policy.rules.length ? watch.policy.rules : defaultPolicy().rules,
          },
        })
        enable(checked)
        reload()
      })
    } else if (!editing && initial) {
      task(async () => {
        await record({ ...initial, notify: checked })
        set({ ...initial, notify: checked })
      })
    } else set({ ...draft, notify: checked })
  }
  const dateError = confirm && plan && until ? scheduleProblem(plan, Date.now(), until) : undefined
  const coverage =
    confirm && plan && until && !dateError ? coverageLabel(plan, Date.now(), until) : undefined
  if (confirm)
    return (
      <form
        className="activation"
        onSubmit={(e) => {
          e.preventDefault()
          if (dateError) return
          task(async () => {
            await activate(
              {
                until,
                ...(slot && limit && { allocation: { ...slot, limit: Number(limit) } }),
                policy: {
                  ...defaultPolicy(initial?.notify ?? draft.notify),
                  ...(renewal ? { renewal } : {}),
                },
              },
              follow && !!initial?.notify && !!canFollow,
            )
            reload()
            client.navigate(reviewPath(review) + '/active')
          })
        }}
      >
        <h2>Are these terms in force?</h2>
        <p>
          {amendment
            ? 'Confirming replaces the previous obligation and closes its alerts and reader access. Other obligations stay active.'
            : 'Confirm only after both parties have agreed and the terms have taken effect.'}
        </p>
        <div className="clause">{description(selected)}</div>
        {activationFields}
        <div className="tc-fields">
          <label>
            Renewal date (optional)
            <input
              type="date"
              min={day(0)}
              value={renewal}
              onChange={(e) => {
                const d = e.target.value
                setRenewal(d)
                if (d > until) retain(d)
              }}
            />
          </label>
          <label>
            Keep active terms through
            <input
              type="date"
              min={renewal > day(0) ? renewal : day(1)}
              max={day(1093)}
              required
              aria-invalid={!!dateError}
              value={until}
              onChange={(e) => retain(e.target.value)}
            />
            {dateError && <small role="alert">{dateError}</small>}
          </label>
        </div>
        {plan ? (
          coverage && <small>{coverage}</small>
        ) : (
          <small>
            The approved evidence, decision and saved reports stay with the active terms through
            this date.
          </small>
        )}
        {slot && (
          <label>
            Team size available for overlapping shifts (optional)
            <input
              type="number"
              min={slot.shift.people}
              max={100000}
              step="1"
              value={limit}
              onChange={(e) => setLimit(e.target.value)}
            />
            <small>
              {period(slot.month)} · {slot.shift.people}{' '}
              {slot.shift.people === 1 ? 'person' : 'people'} ·{' '}
              {slot.shift.days
                .map((d) => ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][d - 1])
                .join(', ')}{' '}
              · {hour(slot.shift.start)}–{hour(slot.shift.end)} {slot.zone}. Enter the team total
              before commitments to check other recorded shifts. Leave blank for monthly hours only.
            </small>
          </label>
        )}
        {canFollow && initial?.notify && (
          <div>
            <Switch label="Track forecast accuracy" checked={follow} onChange={track} />
            <small>
              Use the full activation month for demand and keep daily counts through the monitoring
              period. Only requests after activation count toward performance.
            </small>
          </div>
        )}
        <small>
          The source, terms and mapping stay available through{' '}
          {until ? dateLabel(until) : 'the selected date'}.{' '}
          {initial?.notify ? 'Tzu checks them hourly with your access.' : ''}
        </small>
        {error && <p role="alert">{error}</p>}
        <div className="actions">
          <button type="button" className="tc-link" disabled={busy} onClick={() => show(false)}>
            Cancel
          </button>
          <button type="submit" className="tc-primary" disabled={busy || !!dateError}>
            Confirm active terms
          </button>
        </div>
      </form>
    )
  return (
    <section className="decision">
      <h2>
        {watch
          ? 'Confirmed terms'
          : editing
            ? editable
              ? 'Record a decision'
              : 'Decision pending'
            : 'Decision recorded'}
      </h2>
      {editing && editable && (
        <fieldset className="segmented" aria-label="Decision">
          {(Object.keys(choices) as Choice[])
            .filter((c) => !noOffer || c !== 'revise')
            .map((choice) => (
              <button
                type="button"
                className="bare"
                key={choice}
                aria-pressed={draft.choice === choice}
                onClick={() => set({ ...draft, choice })}
              >
                {choices[choice]}
              </button>
            ))}
        </fieldset>
      )}
      {(!editing || editable) && (
        <div className="clause">
          {!editing && (
            <h3>
              {selected === 'approve'
                ? 'Proposal accepted'
                : defer
                  ? 'Decision deferred'
                  : watch
                    ? 'Counteroffer accepted'
                    : 'Counteroffer'}
            </h3>
          )}
          <p>{description(selected)}</p>
          {!editing && initial?.reason && <p>{initial.reason}</p>}
        </div>
      )}
      {editing && editable && (
        <label>
          Reason (optional)
          <textarea
            value={draft.reason}
            maxLength={500}
            placeholder="Add a note for your team"
            onChange={(e) => set({ ...draft, reason: e.target.value })}
          />
        </label>
      )}
      {!defer && editable && (
        <div className="tc-row">
          <Switch
            checked={watch ? enabled : editing ? draft.notify : !!initial?.notify}
            disabled={busy || (!!archived && !watch)}
            label={watch ? 'Alerts' : 'Enable alerts when active'}
            onChange={toggle}
          />
          {watch && enabled && (
            <button
              type="button"
              className="tc-link"
              onClick={() => client.navigate(reviewPath(review) + '/alerts')}
            >
              Manage
            </button>
          )}
        </div>
      )}
      {editing && editable && !defer && retention && (
        <small>
          Evidence and reports stay until{' '}
          {new Date(retention.until).toLocaleDateString('en-GB', { dateStyle: 'medium' })}. Edits
          need fresh Jira data after{' '}
          {new Date(retention.editableUntil).toLocaleDateString('en-GB', { dateStyle: 'medium' })}.
        </small>
      )}
      {provisional && !defer && !watch && (
        <p>Refresh changed evidence and resolve incomplete months before approval or activation.</p>
      )}
      {error && <p role="alert">{error}</p>}
      {editing && editable ? (
        <div className="actions">
          <button
            type="button"
            className="tc-link"
            onClick={() => {
              if (initial) {
                set(initial)
                edit(false)
              } else {
                set(defaults)
                back()
              }
            }}
          >
            Cancel
          </button>
          <button
            type="button"
            className="tc-primary"
            disabled={busy || (provisional && selected === 'approve')}
            onClick={() =>
              task(async () => {
                await record({ ...draft, notify: !defer && draft.notify })
                edit(false)
              })
            }
          >
            {busy ? 'Saving…' : 'Record decision'}
          </button>
        </div>
      ) : (
        <div className="actions">
          {!readOnly && !archived && (
            <button
              type="button"
              className="tc-link"
              onClick={() => {
                set(initial ?? defaults)
                edit(true)
              }}
            >
              Edit decision
            </button>
          )}
          {watch && (
            <button
              type="button"
              className="tc-link"
              onClick={() => client.navigate(reviewPath(review) + '/active')}
            >
              View active terms
            </button>
          )}
          <button
            type="button"
            className={watch || defer ? 'tc-primary' : 'tc-link'}
            onClick={report}
          >
            View report
          </button>
          {!readOnly && !defer && (
            <button
              type="button"
              className="tc-primary"
              disabled={busy || provisional}
              onClick={() => show(true)}
            >
              Mark as active
            </button>
          )}
        </div>
      )}
    </section>
  )
}
