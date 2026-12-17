import { ArrowLeftRight, Clock3, FileLock2, FileText, ListChecks } from 'lucide-react'
import { stats } from '@/site/renewal-stats'
import { requestCount } from '@/ui/format'

const { period, target, trial, offer } = stats

function Comparison({ alternative }: { alternative: typeof trial }) {
  return (
    <dl className="rovo-comparison">
      {[stats.proposed, alternative].map(({ label, rate }) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>
            <span aria-hidden>
              <span style={{ width: rate }} />
              <i style={{ left: target }} />
            </span>
            {rate}
          </dd>
        </div>
      ))}
    </dl>
  )
}

export const replies = [
  {
    view: 'Contract',
    icon: FileText,
    tool: 'tzu_read',
    label: 'Read contract',
    question: 'What does the renewal require?',
    answer: (
      <>
        <p>
          Each month, support must reply publicly to at least <strong>{target} of requests</strong>{' '}
          within <strong>2 hours</strong>.
        </p>
        <dl>
          <div>
            <dt>Services</dt>
            <dd>Core and Integrations</dd>
          </div>
          <div>
            <dt>Coverage</dt>
            <dd>{stats.clock}</dd>
          </div>
        </dl>
      </>
    ),
    link: 'View contract',
  },
  {
    view: 'Evidence',
    icon: ListChecks,
    tool: 'tzu_context',
    label: 'Inspect evidence',
    question: 'Which requests did we check?',
    answer: (
      <>
        <p>
          I checked the first public support reply on <strong>{requestCount(stats.total)}</strong>{' '}
          in Jira across Core and Integrations.
        </p>
        <dl>
          <div>
            <dt>Review period</dt>
            <dd>{period}</dd>
          </div>
          <div>
            <dt>Evidence gaps</dt>
            <dd>{stats.gaps || 'None'}</dd>
          </div>
        </dl>
      </>
    ),
    link: 'View evidence',
  },
  {
    view: 'Trial',
    icon: Clock3,
    tool: 'tzu_simulate',
    label: 'Compare terms',
    question: 'What if Core had 3 hours?',
    answer: (
      <>
        <p>
          With Integrations still at 2 hours,{' '}
          <strong>
            {trial.met} of {trial.covered} replies
          </strong>{' '}
          would have been on time, below the {target} target.
        </p>
        <Comparison alternative={trial} />
      </>
    ),
    link: 'Try these terms',
  },
  {
    view: 'Counteroffer',
    icon: ArrowLeftRight,
    tool: 'tzu_optimize',
    label: 'Find a counteroffer',
    question: 'What should we offer?',
    answer: (
      <>
        <p>
          Offer <strong>3 hours for Core</strong> and <strong>4 hours for Integrations</strong>.
          That shortens Core’s deadline by an hour and would have met the {target} target.
        </p>
        <Comparison alternative={offer} />
      </>
    ),
    link: 'Explore counteroffer',
  },
  {
    view: 'Report',
    icon: FileLock2,
    tool: 'tzu_report',
    label: 'Create private report',
    question: 'Draft a negotiation brief.',
    answer: (
      <>
        <p>
          I’ll compare both offers and save the brief privately in Tzu{' '}
          <strong>once you confirm</strong>.
        </p>
        <dl>
          <div>
            <dt>Review</dt>
            <dd>Support renewal</dd>
          </div>
          <div>
            <dt>Period</dt>
            <dd>{period}</dd>
          </div>
        </dl>
      </>
    ),
    link: 'Open report editor',
  },
] as const
