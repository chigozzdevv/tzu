import { useState } from 'react'
import { compare, deliveryEnd, summary } from '@/reports/assessment'
import { Decision, type Selection } from '@/review/decision'
import type { Obligation } from '@/shared/insights'
import type { DeliveryScope, Investigation } from '@/shared/investigation'
import type { ReviewData } from '@/shared/review'
import { useDesk } from '@/ui/desk'

export function DeliveryDecision({
  data,
  review,
  term,
  save,
  report,
  back,
}: {
  data: Investigation
  review: ReviewData
  term: Obligation
  save: (value: Selection) => Promise<void>
  report: () => void
  back: () => void
}) {
  const { client } = useDesk()
  const s = data.selection
  const choice = s?.choice
  const offer = s?.offer && compare(data, s.offer)
  const id = review.review.id
  const [scope, change] = useState<DeliveryScope>({ kind: 'new', value: '' })
  const project = data.project?.key
  const end = deliveryEnd(term, data, choice === 'revise')
  const target = choice === 'revise' ? offer : data
  const scopeFields = project ? (
    <div className="tc-fields">
      <label>
        Count completed work in {project}
        <select
          value={scope.kind}
          onChange={(e) => change({ kind: e.target.value as DeliveryScope['kind'], value: '' })}
        >
          <option value="new">New {data.type?.name.toLowerCase()} tickets from activation</option>
          <option value="epic">Under a parent or epic</option>
          <option value="label">With a Jira label</option>
          <option value="keys">Specific Jira tickets</option>
          <option value="project">All matching completions in this project</option>
        </select>
      </label>
      {scope.kind !== 'new' && scope.kind !== 'project' && (
        <label>
          {scope.kind === 'keys'
            ? 'Ticket keys, separated by commas'
            : scope.kind === 'label'
              ? 'Jira label'
              : 'Parent key'}
          <input
            value={scope.value}
            required
            maxLength={2400}
            onChange={(e) => change({ ...scope, value: e.target.value })}
          />
        </label>
      )}
    </div>
  ) : (
    <p>Count daily merges in the paired repository from the next full UTC day.</p>
  )
  return (
    <Decision
      version={JSON.stringify([data.stamp, s?.revision])}
      review={id}
      amendment={review.link?.kind === 'amendment'}
      editable={review.canEdit}
      watch={review.watch}
      noOffer={!offer}
      throughDate={end}
      activationFields={
        <>
          {scopeFields}
          <small>
            {target && summary(term, target)} · through {end} UTC
          </small>
        </>
      }
      initial={choice ? { choice, reason: s.reason, notify: s.notify } : undefined}
      description={(c) =>
        c === 'defer'
          ? 'No delivery terms will be activated.'
          : summary(term, c === 'revise' && offer ? offer : data)
      }
      record={save}
      report={report}
      back={back}
      activate={async (enrollment) => {
        if (!s) throw new Error('Record a decision first.')
        await client.call('confirmDelivery', {
          review: id,
          id: s.id,
          enrollment,
          ...(project && { scope }),
        })
      }}
    />
  )
}
