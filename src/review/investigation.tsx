import { useEffect, useRef, useState } from 'react'
import { deliveryReport, deliverySummary, unitsOf } from '@/reports/delivery'
import { PayrollSettings, usePayroll } from '@/review/operations'
import type { Obligation } from '@/shared/insights'
import type { Investigation, Question } from '@/shared/investigation'
import { useActivity } from '@/ui/activity'
import { useDesk } from '@/ui/desk'

function Terms({ data, all = false }: { data: Investigation; all?: boolean }) {
  return (
    <div className="tc-fields">
      {(!data.quantity || all) && (
        <label>
          Quantity
          <input
            name="quantity"
            type="number"
            min="1"
            max="100000"
            required
            defaultValue={data.quantity}
          />
        </label>
      )}
      {(!data.days || all) && (
        <label>
          Calendar days
          <input name="days" type="number" min="1" max="3650" required defaultValue={data.days} />
        </label>
      )}
    </div>
  )
}
function formTerms(form: HTMLFormElement) {
  const values = new FormData(form)
  return {
    ...(values.has('quantity') && { quantity: Number(values.get('quantity')) }),
    ...(values.has('days') && { days: Number(values.get('days')) }),
  }
}
function Connections({ review, project }: { review: string; project?: string }) {
  const state = usePayroll(review)
  return <PayrollSettings review={review} zone="UTC" delivery team={project} state={state} />
}
export function InvestigationPanel({
  review,
  inquiry,
  term,
}: {
  review: string
  inquiry: string
  term: Obligation
}) {
  const { client } = useDesk()
  const [query, set] = useState<Question>({ review, inquiry })
  const [data, show] = useState<Investigation>()
  const [error, fail] = useState('')
  const [tune, change] = useState(false)
  const download = useActivity()
  const generation = useRef(0)
  useEffect(() => {
    async function check() {
      const n = ++generation.current
      show(undefined)
      fail('')
      try {
        const next = await client.call('investigate', query)
        if (generation.current === n) show(next)
      } catch (e) {
        if (generation.current === n)
          fail(e instanceof Error ? e.message : 'Could not verify project history.')
      }
    }
    function recheck() {
      if (!document.hidden) void check()
    }
    void check()
    document.addEventListener('visibilitychange', recheck)
    return () => {
      generation.current++
      document.removeEventListener('visibilitychange', recheck)
    }
  }, [client, query])
  const retry = (
    <button type="button" className="tc-link" onClick={() => set({ ...query })}>
      Refresh evidence
    </button>
  )
  if (error)
    return (
      <p role="alert">
        {error} {retry}
      </p>
    )
  if (!term.work) return null
  if (!data) return <p role="status">Checking delivery history…</p>
  const r = data.result
  const { project, type, projects, types } = data
  const choice = !!data.issue && (!data.days || !data.quantity || data.clarify)
  const report = r ? deliveryReport(term, data, query.preview) : undefined
  const sources = (
    <>
      {projects && (!project || projects.length > 1) && (
        <label>
          Jira project
          <select
            value={project?.key ?? ''}
            onChange={(e) => set({ ...query, project: e.target.value, type: undefined })}
          >
            <option value="" disabled>
              Choose a project
            </option>
            {projects.map((p) => (
              <option value={p.key} key={p.key}>
                {p.name} · {p.key}
              </option>
            ))}
          </select>
        </label>
      )}
      {types && types.length > 0 && (!type || types.length > 1) && (
        <label>
          Comparable work
          <select
            value={type?.id ?? ''}
            onChange={(e) => set({ ...query, project: project?.key, type: e.target.value })}
          >
            <option value="" disabled>
              Choose a work type
            </option>
            {types.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </label>
      )}
    </>
  )
  return (
    <div className="investigation">
      {data.issue && (
        <>
          <p role="status">{data.issue}</p>
          {choice ? (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                set({ ...query, ...formTerms(e.currentTarget), confirmed: true })
              }}
            >
              {(!data.days || !data.quantity) && <Terms data={data} />}
              <button type="submit">Test these terms</button>
            </form>
          ) : (
            sources
          )}
          {!choice && !projects && retry}
          {term.work?.unit === 'pull request' && (
            <Connections review={review} project={term.work.project} />
          )}
        </>
      )}
      {r && report && (
        <>
          <strong>
            {query.preview ? 'Alternative · ' : ''}
            {data.quantity && unitsOf(term.work.unit, data.quantity)} in {data.days}{' '}
            {data.days === 1 ? 'day' : 'days'}
            {project
              ? ' · ' + project.key + (data.selected ? ' · ' + type?.name : '')
              : ' · Bitbucket'}
          </strong>
          <p role="status">{deliverySummary(data, term.work.unit)}</p>
          {data.gaps.map((g) => (
            <small key={g}>{g}</small>
          ))}
          <div className="tc-actions">
            <button className="tc-link" type="button" onClick={() => change(!tune)}>
              {tune ? 'Cancel' : 'Try a counteroffer'}
            </button>
            {query.preview && (
              <button className="tc-link" type="button" onClick={() => set({ review, inquiry })}>
                Original terms
              </button>
            )}
          </div>
          {tune && (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                change(false)
                set({ ...query, ...formTerms(e.currentTarget), preview: true })
              }}
            >
              <Terms
                data={
                  r.shortfall && data.quantity && data.quantity > r.shortfall
                    ? { ...data, quantity: data.quantity - r.shortfall }
                    : data
                }
                all
              />
              <button type="submit">Test alternative</button>
            </form>
          )}
          <details className="adjust">
            <summary>Review evidence</summary>
            {data.reference && (
              <button
                type="button"
                className="tc-link"
                onClick={() =>
                  client.open('/wiki/pages/viewpage.action?pageId=' + data.reference?.id)
                }
              >
                Open Confluence plan
              </button>
            )}
            {report.sections
              .slice(2)
              .filter((s) => s.heading !== 'Evidence gaps')
              .map((s, i) => (
                <div key={String(i) + s.heading}>
                  <strong>{s.heading}</strong>
                  {s.lines.map((line) => (
                    <p key={line}>{line}</p>
                  ))}
                </div>
              ))}
            {!!data.samples?.length && (
              <div className="tc-actions">
                {data.samples.map((key) => (
                  <button
                    type="button"
                    className="tc-link"
                    onClick={() => client.open('/browse/' + key)}
                    key={key}
                  >
                    {key}
                  </button>
                ))}
              </div>
            )}
            <small>{report.warning}</small>
            {sources}
            <Connections review={review} project={project?.key ?? term.work?.project} />
            {data.work?.payroll && <small>The PDF includes the payroll total shown above.</small>}
            <div className="tc-actions">
              {retry}
              <button
                type="button"
                disabled={download.busy}
                onClick={() =>
                  download.task(async () => {
                    const n = generation.current
                    const { makePdf } = await import('@/reports/pdf')
                    if (n !== generation.current) return
                    let fresh: Investigation
                    try {
                      fresh = await client.call('investigate', query)
                    } catch (error) {
                      if (n === generation.current) {
                        show(undefined)
                        fail(error instanceof Error ? error.message : 'Could not verify access.')
                      }
                      return
                    }
                    if (n !== generation.current) return
                    show(fresh)
                    if (
                      !fresh.result ||
                      JSON.stringify(deliveryReport(term, fresh, query.preview)) !==
                        JSON.stringify(report)
                    )
                      throw Error('Evidence changed. Check the new result before exporting.')
                    makePdf(report).save('tzu-delivery.pdf')
                  })
                }
              >
                Export PDF
              </button>
            </div>
            {download.error && <p role="alert">{download.error}</p>}
          </details>
        </>
      )}
    </div>
  )
}
