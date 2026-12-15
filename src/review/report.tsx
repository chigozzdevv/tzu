import { ChevronDown, Copy, Download, Link2 } from 'lucide-react'
import { useRef, useState } from 'react'
import type { Run, Snapshot } from '@/engine/types'
import type { Model } from '@/reports/model'
import { Comparison } from '@/review/impact'
import { type NoteStatus, ReviewNote } from '@/review/review-note'
import type { Report, ReportSettings } from '@/shared/review'
import { useActivity } from '@/ui/activity'
import { useDesk } from '@/ui/desk'
import { periodRange, requestCount } from '@/ui/format'
import { More } from '@/ui/overlay'

export function ReportView({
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
}: {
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
}) {
  const { client } = useDesk()
  const [saved, setSaved] = useState<Report>()
  const selected = initial ?? saved
  const [settings, set] = useState<ReportSettings>(
    initial?.settings ?? { audience: 'Executive', charts: false, evidence: false, detailed: false },
  )
  const operation = useRef<string>(crypto.randomUUID())
  const { busy, task, note, setNote, error } = useActivity()
  const model = build(settings, initial)
  const context =
    initial && snapshot
      ? periodRange(snapshot.from, snapshot.through) + ' · ' + requestCount(snapshot.tickets.length)
      : model.context
  const singleMonth = snapshot?.tickets.length && snapshot.from === snapshot.through
  function change(next: ReportSettings) {
    setSaved(undefined)
    set(next)
    setNote('')
    operation.current = crypto.randomUUID()
  }
  async function verified() {
    return selected && open ? open(selected) : draft ? draft(settings) : model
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
              change({ ...settings, audience: e.target.value as ReportSettings['audience'] })
            }
          >
            <option>Executive</option>
            {!monthly && <option>Negotiation</option>}
            <option>Operations</option>
          </select>
        )}
        <small>{context}</small>
      </div>
      <article className="paper">
        {model.warning && <p className="attention">{model.warning}</p>}
        <ReviewNote
          text={model.insight}
          status={!initial && settings.audience !== 'Negotiation' ? status : undefined}
        />
        {model.sections.map(({ kind, heading, lines }, index) => {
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
            <div key={key}>
              <h2>{heading}</h2>
              {text}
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
      {save && !initial && (
        <details className="adjust">
          <summary>Report options</summary>
          <div className="tc-actions">
            {(['charts', 'detailed', 'evidence'] as const)
              .filter((k) => !monthly || k !== 'evidence')
              .map((key) => (
                <label className="tc-check" key={key}>
                  <input
                    type="checkbox"
                    disabled={busy}
                    checked={settings[key]}
                    onChange={(e) => change({ ...settings, [key]: e.target.checked })}
                  />
                  {
                    { charts: 'PDF charts', detailed: 'Rate ranges', evidence: 'Request appendix' }[
                      key
                    ]
                  }
                </label>
              ))}
          </div>
        </details>
      )}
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
                const report = await verified()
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
                  const item = await save(settings, operation.current)
                  operation.current = crypto.randomUUID()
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
