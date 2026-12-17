import { useState } from 'react'
import { assessment } from '@/reports/assessment'
import { ReportPanel, useReportDraft } from '@/review/report'
import type { Obligation } from '@/shared/insights'
import type { Investigation } from '@/shared/investigation'
import type { Output } from '@/shared/invoke'
import type { Report, ReportSettings, ReviewData } from '@/shared/review'
import { useActivity } from '@/ui/activity'
import { useDesk } from '@/ui/desk'

export function DeliveryReport({
  review,
  term,
  data,
  revision,
  history,
  onSave,
}: {
  review: ReviewData
  term: Obligation
  data: Investigation
  revision: number
  history: Report[]
  onSave: (report: Report) => void
}) {
  const { client } = useDesk()
  const editor = useReportDraft()
  const [initial, set] = useState<Output<'deliveryReport'>>()
  const { task, busy, error } = useActivity()
  const records = history
    .filter((row) => row.run === term.inquiry)
    .sort((a, b) => b.created - a.created)
  const load = async (
    settings: ReportSettings,
    operation: string,
    save = false,
    record?: string,
  ) => {
    if (!data.stamp || !term.inquiry) throw new Error('Refresh evidence before exporting.')
    return client.call('deliveryReport', {
      review: review.review.id,
      inquiry: term.inquiry,
      stamp: data.stamp,
      revision,
      settings,
      selection: data.selection?.id,
      operation,
      save,
      record,
    })
  }
  return (
    <>
      {records.length > 0 && (
        <label className="delivery-version">
          Report version
          <select
            disabled={busy}
            value={initial?.report.id ?? ''}
            onChange={(e) => {
              const id = e.target.value
              if (!id) {
                set(undefined)
                editor.change()
                return
              }
              void task(async () =>
                set(await load(editor.settings, editor.operation.current, false, id)),
              )
            }}
          >
            <option value="">Current review</option>
            {records.map((r) => (
              <option value={r.id} key={r.id}>
                {r.settings.audience} · {new Date(r.created).toLocaleString('en-GB')}
              </option>
            ))}
          </select>
        </label>
      )}
      {error && <p role="alert">{error}</p>}
      <ReportPanel
        editor={editor}
        initial={initial?.report}
        build={(settings) => assessment(initial?.term ?? term, initial?.data ?? data, settings)}
        draft={async (settings) => {
          const v = await load(settings, editor.operation.current)
          return assessment(v.term, v.data, v.report.settings)
        }}
        save={async (settings, op) => {
          const v = await load(settings, op, true)
          onSave(v.report)
          return v.report
        }}
        open={async (report) => {
          const v = await load(report.settings, editor.operation.current, false, report.id)
          return assessment(v.term, v.data, v.report.settings)
        }}
      />
    </>
  )
}
