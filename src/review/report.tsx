import { ChevronDown, Copy, Download, Link2 } from 'lucide-react'
import { useRef, useState } from 'react'
import type { Run, Snapshot } from '@/engine/types'
import type { Model } from '@/reports/model'
import { Chart } from '@/review/chart'
import { Comparison } from '@/review/impact'
import { type NoteStatus, ReviewNote } from '@/review/review-note'
import type { Report, ReportSettings } from '@/shared/review'
import { useActivity } from '@/ui/activity'
import { useDesk } from '@/ui/desk'
import { periodRange, requestCount } from '@/ui/format'
import { More } from '@/ui/overlay'

const defaults: ReportSettings = {
  audience: 'Executive',
  charts: true,
  detailed: true,
  evidence: false,
}

export function useReportDraft() {
  const [settings, set] = useState(defaults)
  const operation = useRef(crypto.randomUUID())
  const [saved, setSaved] = useState<Report>()
  const activity = useActivity()
  function change(next = defaults) {
    setSaved(undefined)
    set(next)
    activity.setNote('')
    operation.current = crypto.randomUUID()
  }
  return { settings, change, saved, setSaved, operation, activity }
}

type Props = {
  active?: boolean
  monthly?: boolean
  draft?: (settings: ReportSettings) => Promise<Model>
  status?: NoteStatus
  build: (settings: ReportSettings, saved?: Report) => Model
  save?: (settings: ReportSettings, operation: string) => Promise<Report>
  open?: (report: Report) => Promise<Model>
  initial?: Report
  snapshot?: Snapshot
  runs?: Run[]
  month?: string
  share?: (item: Report) => Promise<void>
}

export function ReportView(props: Props) {
  const editor = useReportDraft()
  return <ReportPanel {...props} editor={editor} />
}

export function ReportPanel({
  status,
  active = false,
  snapshot,
  build,
  save,
  open,
  initial,
  runs,
  month,
  share,
  draft,
  monthly = false,
  editor,
}: Props & { editor: ReturnType<typeof useReportDraft> }) {
  const { client } = useDesk()
  const { saved, setSaved, change, operation, activity } = editor
  const selected = initial ?? saved
  const settings = initial?.settings ?? editor.settings
  const { busy, task, note, setNote, error } = activity
  const model = build(settings, initial)
  const context =
    initial && snapshot
      ? periodRange(snapshot.from, snapshot.through) + ' · ' + requestCount(snapshot.tickets.length)
      : model.context
  const prefix = settings.audience + ' · '
  const detail = context.startsWith(prefix) ? context.slice(prefix.length) : context
  const singleMonth = snapshot?.tickets.length && snapshot.from === snapshot.through
  async function verified() {
    const report = await (selected && open ? open(selected) : draft ? draft(settings) : model)
    if (client.sandbox && !report.context.includes('Tzu sandbox'))
      return { ...report, context: 'Tzu sandbox · ' + report.context }
    return report
  }
  return (
    <>
      <div className="tc-row report-tools">
        {initial ? (
          <strong>
            {initial.settings.audience} · Saved{' '}
            {new Date(initial.created).toLocaleDateString('en-GB', { dateStyle: 'medium' })}
          </strong>
        ) : (
          <select
            aria-label="Audience"
            disabled={busy}
            value={settings.audience}
            onChange={(e) =>
              change({ ...defaults, audience: e.target.value as ReportSettings['audience'] })
            }
          >
            <option>Executive</option>
            {!monthly && <option>Negotiation</option>}
            <option>Operations</option>
          </select>
        )}
        {detail && <small>{detail}</small>}
      </div>
      {!initial && settings.evidence && (
        <div className="tc-actions">
          <small role="status">Jira request details included</small>
          <button
            aria-label="Remove Jira request details"
            className="tc-link"
            type="button"
            disabled={busy}
            onClick={() => change({ ...settings, evidence: false })}
          >
            Remove
          </button>
        </div>
      )}
      <article className="paper">
        {model.warning && <p className="attention">{model.warning}</p>}
        <ReviewNote
          text={model.insight}
          status={!initial && settings.audience !== 'Negotiation' ? status : undefined}
        />
        {model.sections.map(({ kind, heading, lines, plot }, index) => {
          if (kind === 'summary' && singleMonth) return null
          const key = heading + String(index)
          const text = lines.map((line, i) => <p key={line + String(i)}>{line}</p>)
          if (kind === 'references')
            return (
              <details className="report-references" key={key}>
                <summary>{heading}</summary>
                {text}
              </details>
            )
          return (
            <div key={key} className="report-section">
              <h2>{heading}</h2>
              {text}
              {plot && <Chart plot={plot} />}
              {index === 0 && runs && month && !initial && (
                <Comparison
                  snapshot={snapshot}
                  runs={runs}
                  month={month}
                  hideCosts={settings.audience === 'Negotiation'}
                />
              )}
            </div>
          )
        })}
      </article>
      {error && <p role="alert">{error}</p>}
      {note && <p role="status">{note}</p>}
      <div className="actions report-bar">
        <div className="report-copy">
          <button
            type="button"
            className="tc-link"
            disabled={busy}
            onClick={() =>
              task(async () => {
                const source = await verified()
                const { shareable } = await import('@/reports/share')
                const report = shareable(source)
                await navigator.clipboard.writeText(
                  [
                    report.title,
                    report.context,
                    report.warning,
                    report.insight,
                    ...report.sections.map((s) => [s.heading, ...s.lines].join('\n')),
                  ]
                    .filter(Boolean)
                    .join('\n\n'),
                )
                setNote('Report copied.')
              })
            }
          >
            <Copy size={15} />
            Copy report
          </button>
          {selected && share && !client.local && (
            <More
              label="Copy options"
              trigger={<ChevronDown size={16} aria-hidden="true" />}
              disabled={busy}
            >
              <button
                type="button"
                onClick={() =>
                  task(async () => {
                    await share(selected)
                    setNote('Private link copied.')
                  })
                }
              >
                <Link2 />
                Copy link
              </button>
            </More>
          )}
        </div>
        <div className="tc-actions">
          <button
            type="button"
            className={selected || !save || active ? 'tc-primary' : ''}
            disabled={busy}
            onClick={() =>
              task(async () => {
                const verifiedModel = await verified()
                const { makePdf } = await import('@/reports/pdf')
                makePdf(verifiedModel).save('tzu-report.pdf')
              })
            }
          >
            <Download size={15} />
            Export PDF
          </button>
          {save && !selected && (
            <button
              type="button"
              className={active ? '' : 'tc-primary'}
              disabled={busy}
              onClick={() =>
                task(async () => {
                  const id = operation.current
                  const item = await save(settings, id)
                  if (id !== operation.current) return
                  setSaved(item)
                  setNote('Report saved.')
                })
              }
            >
              Save report
            </button>
          )}
        </div>
      </div>
    </>
  )
}
