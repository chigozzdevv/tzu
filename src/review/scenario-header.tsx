import { ink } from '@/reports/series'

export function ScenarioHeader({ label }: { label: string }) {
  const color =
    label === 'Proposal' ? ink.proposal : label === 'Counteroffer' ? ink.counteroffer : ink.current
  return (
    <th scope="col">
      <span className="scenario-mark" aria-hidden="true" style={{ backgroundColor: color }} />
      {label}
    </th>
  )
}
