import { Plus, X } from 'lucide-react'
import { useState } from 'react'
import type { Obligation } from '@/shared/insights'
import type { Plan, PlanRecord, Price } from '@/shared/portfolio'
import type { Source } from '@/shared/review'

export function hasCounteroffer({ offer, proposal }: Plan) {
  return (
    offer.amount !== proposal.amount ||
    offer.charge !== proposal.charge ||
    offer.due !== proposal.due
  )
}
export function PriceFields({
  title,
  price,
  lease,
}: {
  title: string
  price?: Partial<Price>
  lease: boolean
}) {
  return (
    <fieldset>
      <legend>{title}</legend>
      <div className="tc-fields">
        <label>
          {lease ? 'Monthly rent' : 'Delivery cost'}
          <input
            name={title + '-amount'}
            type="number"
            step=".01"
            min={0}
            required
            defaultValue={price?.amount}
          />
        </label>
        <label>
          {lease ? 'Service charge' : 'Other costs'}
          <input
            name={title + '-charge'}
            type="number"
            step=".01"
            min={0}
            required
            defaultValue={price?.charge ?? 0}
          />
        </label>
        <label>
          {lease ? 'First payment' : 'Delivery date'}
          <input name={title + '-due'} type="date" required defaultValue={price?.due} />
        </label>
      </div>
    </fieldset>
  )
}
export function readPrice(f: FormData, title: string): Price {
  return {
    amount: Number(f.get(title + '-amount')),
    charge: Number(f.get(title + '-charge')),
    due: String(f.get(title + '-due')),
  }
}
export function PlanForm({
  source,
  term,
  initial,
  previous,
  save,
  busy,
  cancel,
}: {
  source: Source
  term?: Obligation
  initial?: Plan
  previous?: PlanRecord
  save: (p: Plan) => void
  busy: boolean
  cancel: () => void
}) {
  const [lease, setLease] = useState(
    initial
      ? initial.kind === 'lease'
      : term
        ? term.kind === 'lease'
        : previous
          ? previous.plan.kind === 'lease'
          : /rent|lease/i.test(source.title + ' ' + source.passages[0]?.text),
  )
  const [passage, select] = useState(initial?.passage ?? term?.passage ?? source.passages[0]?.id)
  const kind = lease ? 'lease' : 'delivery'
  const saved = initial?.kind === kind && initial.passage === passage ? initial : undefined
  const selected = term?.kind === kind && term.passage === passage ? term : undefined
  const origin = saved ?? selected
  const [entered, typeCurrency] = useState<string>()
  const currency =
    entered ??
    origin?.currency ??
    (previous?.plan.kind === kind && !selected ? previous.plan.currency : '')
  const changedCurrency = !!origin?.currency && origin.currency !== currency.trim().toUpperCase()
  const prior =
    previous?.plan.kind === kind && previous.plan.currency === currency.trim().toUpperCase()
      ? previous.choice === 'revise'
        ? previous.plan.offer
        : previous.plan.proposal
      : undefined
  const current = saved?.currency === currency.trim().toUpperCase() ? saved.current : prior
  const [manual, compare] = useState<boolean>()
  const baseline = manual ?? !!current
  const [dates, update] = useState(initial?.dates ?? [])
  const [error, warn] = useState('')
  function submit(form: HTMLFormElement) {
    const f = new FormData(form)
    const currency = String(f.get('currency')).trim().toUpperCase()
    if (!Intl.supportedValuesOf('currency').includes(currency)) {
      warn('Enter a three-letter currency code.')
      return
    }
    const proposal = readPrice(f, 'Proposal')
    if (!passage) return
    save({
      zone:
        initial?.zone ?? previous?.plan.zone ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
      passage,
      kind,
      currency,
      months: lease ? Number(f.get('months')) : 1,
      proposal,
      offer:
        saved && saved.currency === currency && hasCounteroffer(saved) ? saved.offer : proposal,
      ...(baseline ? { current: readPrice(f, 'Current') } : {}),
      dates,
    })
  }
  return (
    <form
      className="plan-form"
      onSubmit={(e) => {
        e.preventDefault()
        submit(e.currentTarget)
      }}
    >
      <label>
        Obligation
        <select
          value={lease ? 'lease' : 'delivery'}
          onChange={(e) => {
            setLease(e.target.value === 'lease')
            typeCurrency(undefined)
            compare(undefined)
          }}
        >
          <option value="lease">Lease or recurring payment</option>
          <option value="delivery">Delivery milestone</option>
        </select>
      </label>
      {source.passages.length > 1 && (
        <label>
          Source passage
          <select
            value={passage}
            onChange={(e) => {
              select(e.target.value)
              typeCurrency(undefined)
              compare(undefined)
            }}
          >
            {source.passages.map((p) => (
              <option key={p.id} value={p.id}>
                {p.text.slice(0, 95)}
              </option>
            ))}
          </select>
        </label>
      )}
      <blockquote>{source.passages.find((p) => p.id === passage)?.text}</blockquote>
      <div className="tc-fields">
        <label>
          Currency
          <input
            name="currency"
            placeholder="USD"
            required
            maxLength={3}
            value={currency}
            onChange={(e) => typeCurrency(e.target.value.toUpperCase())}
          />
        </label>
        {lease && (
          <label>
            Term in months
            <input
              type="number"
              min={1}
              max={600}
              name="months"
              key={passage}
              required
              defaultValue={origin?.months}
            />
          </label>
        )}
      </div>
      <PriceFields
        key={kind + passage + changedCurrency}
        title="Proposal"
        price={
          changedCurrency
            ? { due: (saved?.proposal ?? selected)?.due }
            : (saved?.proposal ?? selected)
        }
        lease={lease}
      />
      <label className="tc-check">
        <input type="checkbox" checked={baseline} onChange={(e) => compare(e.target.checked)} />
        Compare with current terms
      </label>
      {baseline && (
        <PriceFields
          key={kind + passage + (current ? 'known' : 'custom')}
          title="Current"
          price={current}
          lease={lease}
        />
      )}
      {dates.map((d, i) => (
        <div className="date-line" key={String(i) + '-due'}>
          <label>
            Obligation
            <input
              value={d.name}
              maxLength={100}
              required
              onChange={(e) =>
                update(dates.map((item, k) => (k === i ? { ...d, name: e.target.value } : item)))
              }
            />
          </label>
          <label>
            Due date
            <input
              type="date"
              value={d.date}
              required
              onChange={(e) =>
                update(dates.map((item, k) => (k === i ? { ...d, date: e.target.value } : item)))
              }
            />
          </label>
          <button
            className="bare"
            type="button"
            aria-label="Remove date"
            onClick={() => update(dates.filter((_, k) => k !== i))}
          >
            <X size={15} />
          </button>
        </div>
      ))}
      {dates.length < 30 && (
        <div>
          <button
            className="tc-link"
            type="button"
            onClick={() => update([...dates, { name: '', date: '' }])}
          >
            <Plus size={15} />
            Add obligation
          </button>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      <div className="actions">
        <button type="button" className="tc-link" onClick={cancel}>
          Cancel
        </button>
        <button type="submit" className="tc-primary" disabled={busy}>
          Review impact
        </button>
      </div>
    </form>
  )
}
