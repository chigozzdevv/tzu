import { compare, labour, revision, suggestion, summary } from '@/reports/assessment'
import { deliverySummary } from '@/reports/delivery'
import { periodSeries } from '@/reports/series'
import { Chart } from '@/review/chart'
import { RevisedClause } from '@/review/offer'
import { useTabDraft } from '@/review/tab-drafts'
import type { Obligation } from '@/shared/insights'
import type { Alternative, Investigation } from '@/shared/investigation'
import { useActivity } from '@/ui/activity'

export function DeliveryOffer({
  data,
  term,
  locked,
  save,
  next,
}: {
  data: Investigation
  term: Obligation
  locked: boolean
  save: (offer: Alternative) => Promise<void>
  next: () => void
}) {
  const proposed = data.selection?.offer ?? suggestion(data)
  const [{ quantity, days }, change] = useTabDraft(
    'offer',
    JSON.stringify([data.stamp, data.selection?.revision]),
    {
      quantity: String(proposed?.quantity ?? data.quantity ?? ''),
      days: String(proposed?.days ?? data.days ?? ''),
    },
  )
  const { error, task, busy } = useActivity()
  const offer = { quantity: Number(quantity), days: Number(days) }
  const valid =
    Number.isSafeInteger(offer.quantity) &&
    offer.quantity > 0 &&
    offer.quantity <= 100000 &&
    Number.isSafeInteger(offer.days) &&
    offer.days > 0 &&
    offer.days <= 3650
  const same = offer.quantity === data.quantity && offer.days === data.days
  const preview = valid ? compare(data, offer) : undefined
  const chart =
    preview?.result && term.work
      ? periodSeries(term.work, preview.result, offer.quantity, true)
      : undefined
  if (locked && !data.selection?.offer) return <p>The original proposal was accepted.</p>
  return (
    <form
      className="delivery-offer"
      onSubmit={(e) => {
        e.preventDefault()
        if (locked) {
          next()
          return
        }
        if (valid && !same)
          void task(async () => {
            await save(offer)
            next()
          })
      }}
    >
      <h2>{locked ? 'Recorded counteroffer' : 'Compare a counteroffer'}</h2>
      <p className="takeaway">Proposal · {summary(term, data)}</p>
      <div className="tc-fields">
        <label>
          Quantity
          <input
            type="number"
            min={1}
            max={100000}
            step={1}
            required
            disabled={locked}
            value={quantity}
            onChange={(e) => change({ quantity: e.target.value })}
          />
        </label>
        <label>
          Calendar days
          <input
            type="number"
            min={1}
            max={3650}
            step={1}
            required
            disabled={locked}
            value={days}
            onChange={(e) => change({ days: e.target.value })}
          />
        </label>
      </div>
      <div aria-live="polite" className="delivery-preview">
        {same ? (
          <p>Change the quantity or delivery window to compare terms.</p>
        ) : (
          preview &&
          term.work && (
            <>
              <h3>{summary(term, preview)}</h3>
              <p>{deliverySummary(preview, term.work.unit)}</p>
              {labour(preview) && <p>Estimated labour cost · {labour(preview)}</p>}
              {chart && <Chart plot={chart} />}
            </>
          )
        )}
      </div>
      {valid && !same && <RevisedClause text={revision(term, offer)} original={term.quote} />}
      {error && <p role="alert">{error}</p>}
      <div className="actions">
        <button
          type="submit"
          className="tc-primary"
          disabled={busy || (!locked && (!valid || same))}
        >
          {locked ? 'View decision' : 'Save counteroffer'}
        </button>
      </div>
    </form>
  )
}
