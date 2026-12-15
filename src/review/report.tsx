import { Copy, Download, History } from 'lucide-react'
import { useRef, useState } from 'react'
import type { Run, Snapshot } from '@/engine/types'
import type { Model } from '@/reports/model'
import { Comparison } from '@/review/impact'
import { type NoteStatus, ReviewNote } from '@/review/review-note'
import type { Report, ReportSettings } from '@/shared/review'
import { useActivity } from '@/ui/activity'
import { useDesk } from '@/ui/desk'
import { Dialog } from '@/ui/overlay'

export function ReportView({
  status,
  active = false,
  snapshot,
  build,
  save,
  open,
  initial,
  items = [],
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
  items?: Report[]
  snapshot?: Snapshot
  runs?: Run[]
  month?: string
  share?: (item: Report) => Promise<void>
}) {
  const { client } = useDesk()
  const [history, show] = useState(false)
  const [selected, select] = useState(initial)
  const [copy, setCopy] = useState<Model>()
  const [settings, set] = useState<ReportSettings>(
    initial?.settings ?? { audience: 'Executive', charts: false, evidence: false, detailed: false },
  )
  const [saved, add] = useState(() => items)
  const operation = useRef<string>(crypto.randomUUID())
  const { busy, task, note, setNote, error } = useActivity()
  const model = copy ?? build(settings, selected)
  function change(next: ReportSettings) {
    setCopy(undefined)
    select(undefined)
    set(next)
    setNote('')
    operation.current = crypto.randomUUID()
  }
  async function view(item: Report) {
    if (!open) return
    const result = await open(item)
    setCopy(result)
    select(item)
    set(item.settings)
  }
  async function verified() {
    return selected && open ? open(selected) : draft ? draft(settings) : model
  }
  return (
    <>
      <div className="tc-row report-tools">
        {!selected ? (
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
        ) : (
          <div className="tc-actions">
            <strong>
              Revision {selected.revision} · {selected.settings.audience}
            </strong>
            <button type="button" className="tc-link" onClick={() => change(settings)}>
              Back to latest
            </button>
          </div>
        )}
        <small>{model.context}</small>
      </div>
      <article className="paper">
        {selected && <h2>{model.title}</h2>}
        {model.warning && <p className="attention">{model.warning}</p>}
        <ReviewNote
          text={model.insight}
          status={!selected && settings.audience !== 'Negotiation' ? status : undefined}
        />
        {model.sections.map(({ heading, lines }, index) => (
          <div key={heading + String(index)}>
            <h3>{heading}</h3>
            {lines.map((l, i) => (
              <p key={l + String(i)}>{l}</p>
            ))}
            {index === 0 && runs && month && !selected && (
              <Comparison
                snapshot={snapshot}
                runs={runs}
                month={month}
                hideCosts={settings.audience === 'Negotiation'}
              />
            )}
          </div>
        ))}
      </article>
      {save && !selected && (
        <details className="adjust">
          <summary>Report options</summary>
          <div className="tc-actions">
            {(['charts', 'detailed', 'evidence'] as const)
              .filter((k) => !monthly || k !== 'evidence')
              .map((key) => (
                <label className="tc-check" key={key}>
                  <input
                    type="checkbox"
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
      {history && (
        <Dialog title="Saved reports" close={() => show(false)}>
          {[...saved].reverse().map((item) => (
            <button
              type="button"
              className="bare revision"
              key={item.id}
              onClick={() =>
                task(async () => {
                  await view(item)
                  show(false)
                })
              }
            >
              Revision {item.revision} · {item.settings.audience}
              <small>
                {new Date(item.created).toLocaleDateString('en-GB', { dateStyle: 'medium' })}
              </small>
            </button>
          ))}
          {error && <p role="alert">{error}</p>}
        </Dialog>
      )}
      <div className="actions report-bar">
        <div className="tc-actions">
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
            <button
              type="button"
              className="tc-link"
              disabled={busy}
              onClick={() =>
                task(async () => {
                  if (selected) await share(selected)
                  setNote('Private link copied.')
                })
              }
            >
              Copy link
            </button>
          )}
          {saved.length > 0 && (
            <button type="button" className="tc-link" onClick={() => show(true)}>
              <History size={15} />
              Review history
            </button>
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
                  add((old) => [...old.filter((r) => r.id !== item.id && r.run === item.run), item])
                  await view(item)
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
