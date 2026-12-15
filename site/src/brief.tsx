import { Download } from 'lucide-react'
import { useState } from 'react'
import type { Run } from '@/engine/types'
import type { Model } from '@/reports/model'
import { count, percent, selectedMonth } from '@/review/summary'
import type { ReportSettings } from '@/shared/review'
import { baseline, proposal, support } from '@/site/support'
import { useActivity } from '@/ui/activity'
import { goal, period, requestCount, wording } from '@/ui/format'

type Audience = ReportSettings['audience']

export function buildBrief(offer: Run, audience: Audience): Model {
  const results = [baseline, proposal, offer]
  const rows = results.map((run) => selectedMonth(run, support.from))
  const score = selectedMonth(offer, support.from)
  const draft = selectedMonth(proposal, support.from)
  const names = results.map((run) => run.terms.label)
  const title = audience + ' brief'
  const target = goal(offer.terms.target)
  const outcome =
    count(score) +
    ' replies met the revised deadline, ' +
    (score.passed ? 'meeting' : 'below') +
    ' the ' +
    target +
    ' target.'
  const summary = {
    Executive: {
      heading: 'Delivery risk',
      lines: [
        count(draft) +
          ' replies met the proposed two-hour deadline. The counteroffer would bring that to ' +
          percent(score.rate) +
          '.',
      ],
    },
    Operations: {
      heading: 'Late replies by service',
      lines: offer.terms.limits.map(({ service }) => {
        const ids = new Set(support.tickets.filter((t) => t.service === service).map((t) => t.id))
        const missed = offer.rows.filter((row) => ids.has(row.id) && row.status === 'missed')
        return service + ' · ' + missed.length + ' of ' + ids.size + ' late'
      }),
    },
    Negotiation: { heading: 'Revised wording', lines: [wording(offer.terms, support)] },
  }[audience]
  return {
    title,
    context:
      'Tzu sandbox · Support renewal · ' +
      period(support.from) +
      ' · ' +
      requestCount(support.tickets.length),
    warning: '',
    insight: outcome,
    sections: [
      summary,
      {
        heading: 'First reply performance',
        lines: rows.map((row, i) => names[i] + ' · ' + count(row) + ' on time'),
        chart: { names, rows },
      },
      ...(audience === 'Negotiation'
        ? []
        : [{ heading: 'Revised wording', lines: [wording(offer.terms, support)] }]),
    ],
  }
}

export function Brief({ offer }: { offer: Run }) {
  const [audience, choose] = useState<Audience>('Executive')
  const { task, busy, error } = useActivity()
  const model = buildBrief(offer, audience)
  const section = model.sections[0]
  const chart = model.sections[1]?.chart
  const download = () =>
    task(async () => {
      const { makePdf } = await import('@/reports/pdf')
      makePdf(model).save('tzu-' + audience.toLowerCase() + '.pdf')
    })

  return (
    <>
      <div className="report-tools">
        <select
          aria-label="Report audience"
          value={audience}
          onChange={(event) => choose(event.target.value as Audience)}
        >
          <option>Executive</option>
          <option>Operations</option>
          <option>Negotiation</option>
        </select>
      </div>
      <div className="tour-brief" aria-live="polite">
        <h3>{section?.heading}</h3>
        {section?.lines.map((line) => (
          <p key={line}>{line}</p>
        ))}
      </div>
      <div className="tour-chart">
        {chart?.rows.map((row, i) => (
          <div key={chart.names[i]}>
            <span>{chart.names[i]}</span>
            <span className="tour-track" aria-hidden="true">
              <i style={{ width: percent(row.rate) }} />
            </span>
            <strong>{percent(row.rate)}</strong>
          </div>
        ))}
      </div>
      <div className="tour-actions">
        {error && <span role="alert">{error}</span>}
        <button type="button" className="tc-primary" onClick={download} disabled={busy}>
          <Download size={16} aria-hidden />
          {busy ? 'Preparing PDF…' : 'Export PDF'}
        </button>
      </div>
    </>
  )
}
