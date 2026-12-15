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
    label: 'Read the contract',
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
    label: 'Check the evidence',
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
    view: 'Impact',
    icon: Clock3,
    label: 'Test a deadline',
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
    link: 'View proposal',
  },
  {
    view: 'Counteroffer',
    icon: ArrowLeftRight,
    label: 'Find a counteroffer',
    question: 'What should we offer?',
    answer: (
      <>
        <p>
          Offer <strong>3 hours for Core</strong> and <strong>4 hours for Integrations</strong>.
          That would have met the {target} target across both services.
        </p>
        <Comparison alternative={offer} />
      </>
    ),
    link: 'Explore counteroffer',
  },
  {
    view: 'Report',
    icon: FileLock2,
    label: 'Draft a private report',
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
