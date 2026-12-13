import { Download, FileText } from 'lucide-react'
import { useRef, useState } from 'react'
import { buildModel, type Model } from '@/reports/model'
import type { Report, ReportSettings } from '@/shared/review'
import { useActivity } from '@/ui/activity'
import { Bars } from '@/ui/bars'
import { timestamp } from '@/ui/format'
import type { Actions, Session } from '@/ui/types'

export function Reports({
  state,
  update,
  actions,
  canEdit,
  initial,
}: {
  state: Session
  update: (s: Session) => void
  actions: Actions
  canEdit: boolean
  initial?: string
}) {
  const [settings, setSettings] = useState<ReportSettings>({
    audience: 'Negotiation',
    charts: true,
    detailed: false,
    evidence: false,
  })
  const operation = useRef<string>(crypto.randomUUID())
  const [view, setView] = useState<{ item: Report; model: Model } | null>(() => {
    const item = state.reports.find((r) => r.id === initial)
    return item ? { item, model: buildModel(state, item) } : null
  })
  const { busy, error, task, note, setNote } = useActivity()
  const open = async (item: Report, download = false) => {
    setView(null)
    const data = await actions.export(state, item)
    const model = buildModel(data, item)
    setView({ item, model })
    if (download) {
      const { makePdf } = await import('@/reports/pdf')
      makePdf(model).save('tzu-brief-' + item.revision + '.pdf')
    }
  }
  return (
    <div className="tc-reports">
      <aside className="tc-card">
        <h2>Private reports</h2>
        {canEdit ? (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              task(async () => {
                const item = await actions.report(state, settings, operation.current)
                operation.current = crypto.randomUUID()
                update({
                  ...state,
                  reports: [...state.reports.filter((r) => r.id !== item.id), item],
                })
                await open(item)
              })
            }}
          >
            <label>
              Audience
              <select
                value={settings.audience}
                onChange={(e) => {
                  operation.current = crypto.randomUUID()
                  setSettings({
                    ...settings,
                    audience: e.target.value as ReportSettings['audience'],
                  })
                }}
              >
                {['Negotiation', 'Executive', 'Operations'].map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
            {(
              [
                ['charts', 'Monthly charts'],
                ['detailed', 'Possible rates'],
                ['evidence', 'Request appendix'],
              ] as const
            ).map(([field, label]) => (
              <label key={field} className="tc-check">
                <input
                  type="checkbox"
                  checked={settings[field]}
                  onChange={(e) => {
                    operation.current = crypto.randomUUID()
                    setSettings({ ...settings, [field]: e.target.checked })
                  }}
                />
                {label}
              </label>
            ))}
            <p>Includes the full saved run. The appendix adds request keys and event times.</p>
            <button type="submit" className="tc-primary" disabled={busy}>
              <FileText size={16} /> Generate report
            </button>
          </form>
        ) : (
          <p>Only the owner can generate and access reports.</p>
        )}
        {error && <p role="alert">{error}</p>}
        {state.reports
          .slice()
          .sort((a, b) => b.created - a.created)
          .map((r) => (
            <div key={r.id} className="tc-record">
              <button
                type="button"
                className="tc-link"
                disabled={busy}
                onClick={() => task(() => open(r))}
              >
                {r.settings.audience} · revision {r.revision}
              </button>
              <small>{timestamp(r.created, state.analysis.snapshot.zone)}</small>
            </div>
          ))}
      </aside>
      {view ? (
        <article className="tc-card tc-document">
          <div className="tc-row">
            <h2>{view.model.title}</h2>
            <button type="button" disabled={busy} onClick={() => task(() => open(view.item, true))}>
              <Download size={15} />
              Export PDF
            </button>
          </div>
          {actions.copy && (
            <button
              type="button"
              className="tc-link"
              onClick={() =>
                task(async () => {
                  await actions.copy?.(state.analysis.id, view.item.id)
                  setNote('Private link copied. Only the owner can open this report.')
                })
              }
            >
              Copy private report link
            </button>
          )}
          {note && <p role="status">{note}</p>}
          <p>A downloaded copy cannot be revoked.</p>
          <strong>{view.model.context}</strong>
          {view.model.warning && <p className="tc-warn">{view.model.warning}</p>}
          {view.model.sections.map((s) => (
            <section key={s.heading}>
              <h3>{s.heading}</h3>
              {s.lines.map((l, i) => (
                <p key={s.heading + String(i)}>{l}</p>
              ))}
              {s.chart && <Bars {...s.chart} />}
            </section>
          ))}
        </article>
      ) : (
        <section className="tc-card">
          <h2>Report preview</h2>
          <p>
            {busy
              ? 'Checking access…'
              : initial
                ? 'This revision is unavailable.'
                : 'Create a brief or open a saved revision to review it here.'}
          </p>
        </section>
      )}
    </div>
  )
}
