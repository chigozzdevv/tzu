import { ArrowLeftRight, Clock3, FileLock2, FileText, ListChecks } from 'lucide-react'
import { stats } from '@/site/stats'
import type { Scenario } from '@/site/tour'

const tools = [
  {
    view: 'Contract',
    icon: FileText,
    tool: 'tzu_read',
    label: 'Read contract',
    link: 'View contract',
  },
  {
    view: 'Evidence',
    icon: ListChecks,
    tool: 'tzu_context',
    label: 'Inspect evidence',
    link: 'View evidence',
  },
  {
    view: 'Trial',
    icon: Clock3,
    tool: 'tzu_simulate',
    label: 'Compare terms',
    link: 'Try these terms',
  },
  {
    view: 'Counteroffer',
    icon: ArrowLeftRight,
    tool: 'tzu_optimize',
    label: 'Find a counteroffer',
    link: 'Explore counteroffer',
  },
  {
    view: 'Report',
    icon: FileLock2,
    tool: 'tzu_report',
    label: 'Create private report',
    link: 'Open report editor',
  },
] as const
type Answer = {
  question: string
  text: string
  facts: [string, string | number][]
  rates?: boolean
}
const { delivery: d, service: s, lease: l } = stats
const periods = (x: typeof d.offer) => x.met + ' of ' + x.periods
const replies: Record<Scenario, Answer[]> = {
  delivery: [
    {
      question: 'What have we been asked to deliver?',
      text: `Fix ${d.quantity} additional bugs in ${d.weeks} weeks, alongside the work already in progress.`,
      facts: [
        ['Existing work', d.reserved + ' bugs'],
        ['Total required', d.required + ' fixes'],
      ],
    },
    {
      question: 'What is our team already working on?',
      text: `The Jira snapshot has ${d.reserved} bugs in progress. The team closed at most ${d.best} bugs in any of the ${d.periods} comparable periods.`,
      facts: [
        ['Jira records', d.total ?? 0],
        ['Fixes per period', d.counts.join(' · ')],
      ],
    },
    {
      question: `What if we had ${d.trial.weeks} weeks instead?`,
      text: `Keeping all ${d.quantity} new fixes, the team would still need ${d.required} in total. ${periods(d.trial)} eight-week periods reached that pace.`,
      facts: [
        ['Six weeks', periods(d)],
        ['Eight weeks', periods(d.trial)],
      ],
    },
    {
      question: 'What can we reasonably offer?',
      text: `Try ${d.offer.quantity} additional fixes in ${d.offer.weeks} weeks. That brings the total to ${d.offer.required} fixes, a pace the team reached in ${periods(d.offer)} periods.`,
      facts: [
        ['Proposal', periods(d) + ' periods'],
        ['Counteroffer', periods(d.offer) + ' periods'],
      ],
    },
    {
      question: 'Prepare a negotiation brief.',
      text: 'I’ll include the work in progress, past completions and both deadlines. Confirm before I save the private report.',
      facts: [
        ['Project', 'Jira Data Center'],
        ['History', 'Jun – Dec 2026'],
      ],
    },
  ],
  service: [
    {
      question: 'Which incidents does this cover?',
      text: `The proposal covers priority 2 incidents. The team must resolve ${s.target}% within one day each month.`,
      facts: [
        ['Resolution deadline', s.hours + ' hours'],
        ['Clock', '24/7'],
      ],
    },
    {
      question: 'How many incidents missed the deadline?',
      text: `Of ${s.total} incidents opened in May, ${s.missed} took longer than ${s.hours} hours to resolve.`,
      facts: [
        ['Review period', 'May 2016'],
        ['Resolved on time', s.met + ' of ' + s.total],
      ],
    },
    {
      question: 'Would 72 hours work?',
      text: `${s.trial.met} of ${s.trial.total} incidents would have met a three-day deadline. That still falls short of ${s.target}%.`,
      facts: [
        [s.hours + ' hours', s.rate],
        ['72 hours', s.trial.rate],
      ],
      rates: true,
    },
    {
      question: 'Which deadline from 1 to 14 days met the target?',
      text: `The shortest whole-day deadline was ${s.offerDays} days. It covered ${s.offer.met} of ${s.total} incidents, just above ${s.target}%.`,
      facts: [
        [s.hours + ' hours', s.rate],
        [s.offerDays + ' days', s.offer.rate],
      ],
      rates: true,
    },
    {
      question: 'Draft a service review.',
      text: 'I’ll compare resolution deadlines and flag the late incidents. Confirm before I save the private report.',
      facts: [
        ['Review period', 'May 2016'],
        ['Incidents', s.total],
      ],
    },
  ],
  lease: [
    {
      question: 'When does the rent change?',
      text: `Section 1.06 raises monthly base rent to ${l.monthly} from September 2026. Payment is due on the first of each month.`,
      facts: [
        ['Previous rent', l.previousMonthly],
        ['New rent', l.monthly],
      ],
    },
    {
      question: 'How much more will we pay?',
      text: `The increase in base rent adds ${l.increase} over 12 months. This excludes other lease expenses.`,
      facts: [
        ['Year 4', l.previous],
        ['Year 5', l.annual],
      ],
    },
    {
      question: `What if we negotiate ${l.offer} a month?`,
      text: `Annual rent would fall to ${l.tested}, saving ${l.saving} against the scheduled amount.`,
      facts: [
        ['Scheduled', l.annual],
        ['Tested', l.tested],
      ],
    },
    {
      question: 'Which rent option costs less?',
      text: `The ${l.offer} monthly counteroffer would save ${l.saving} over a year compared with the lease schedule.`,
      facts: [
        ['Scheduled', l.annual],
        ['Counteroffer', l.tested],
      ],
    },
    {
      question: 'Summarize the rent comparison.',
      text: 'Confirm to generate a private summary here. You can export the comparison as a PDF in Tzu.',
      facts: [
        ['Annual increase', l.increase],
        ['Potential savings', l.saving],
      ],
    },
  ],
}
export function answers(scenario: Scenario) {
  return tools.map((tool, i) => {
    const entry = replies[scenario][i]
    if (!entry) throw Error('Missing example answer.')
    const { question, text, facts, rates } = entry
    return {
      ...tool,
      question,
      answer: (
        <>
          <p>{text}</p>
          <dl className={rates ? 'rovo-comparison' : undefined}>
            {facts.map(([name, value]) => (
              <div key={name}>
                <dt>{name}</dt>
                <dd>
                  {rates ? (
                    <>
                      <span aria-hidden>
                        <span style={{ width: value + '%' }} />
                        <i style={{ left: s.target + '%' }} />
                      </span>
                      {value}%
                    </>
                  ) : (
                    value
                  )}
                </dd>
              </div>
            ))}
          </dl>
        </>
      ),
    }
  })
}
