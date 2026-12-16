import { kvs } from '@forge/kvs'
import { getLive, tracking } from '@/monitor/store'
import type { Model } from '@/reports/model'
import { performanceReport } from '@/reports/monthly'
import { shareable } from '@/reports/share'
import { access, type Visibility, verifyVisibility, visibility } from '@/server/access'
import { expired, ReviewError } from '@/server/errors'
import type { Input } from '@/shared/invoke'
import type { Report } from '@/shared/review'
import { digest } from '@/storage/digest'
import { serialized } from '@/storage/lock'
import { claim, getBlob, keyFor, list, putBlob } from '@/storage/records'

type Revision = Report & { expires: number }
function root(review: string, watch: string, month: string) {
  return keyFor(review, 'monthly:' + watch + ':' + month + ':')
}
export async function statements(actor: string, { review, month }: Input<'statements'>) {
  await access(review, actor, true)
  const active = await tracking(review)
  if (!active) expired()
  return (await list<Revision>(root(review, active.watch.id, month)))
    .filter((x) => x.expires > Date.now())
    .sort((a, b) => a.revision - b.revision)
}
export async function statement(actor: string, { review, month, report }: Input<'statement'>) {
  await access(review, actor, true)
  const active = await tracking(review)
  if (!active?.scope) expired()
  const saved = await kvs.get<Revision>(root(review, active.watch.id, month) + report)
  if (!saved || saved.expires <= Date.now()) expired()
  const document = await getBlob<{ model: Model; checks: Visibility[] }>(
    keyFor(review, 'statement:' + report),
  )
  if (!document.checks || !document.model)
    throw new ReviewError(
      'This report predates Jira access checks. Save a new report from monitoring.',
    )
  await verifyVisibility(active.scope.project, document.checks)
  return shareable(document.model)
}
export async function saveStatement(actor: string, input: Input<'saveStatement'>) {
  const { review, month, snapshot, settings, operation } = input
  const { source } = await access(review, actor, true)
  const active = await tracking(review)
  if (!active?.watch.terms || settings.evidence || settings.audience === 'Negotiation')
    throw new ReviewError('Choose an active performance report.')
  const watch = active.watch.id
  const prefix = root(review, watch, month)
  const id = digest({ review, watch, month, operation })
  async function existing() {
    const already = await kvs.get<Revision>(prefix + id)
    if (already && (digest(already.settings) !== digest(settings) || already.run !== watch))
      throw new ReviewError('Report settings changed. Try again.')
    return already
  }
  const saved = await existing()
  if (saved) {
    await statement(actor, { review, month, report: id })
    return saved
  }
  const live = await getLive(actor, { review })
  if (!live || live.snapshot.id !== snapshot || !live.result.monthly.some((m) => m.month === month))
    throw new ReviewError('The check changed. Reopen the current results.', 'changed')
  const ids = new Set(live.result.rows.filter((row) => row.month === month).map((row) => row.id))
  const tickets = live.snapshot.tickets.filter((t) => ids.has(t.id))
  const checks = tickets.map(visibility)
  const model = shareable(
    performanceReport(
      source.title,
      { ...live, snapshot: { ...live.snapshot, tickets } },
      month,
      settings,
    ),
  )
  return serialized(
    review,
    async () => {
      const state = await tracking(review)
      if (!state || state.watch.id !== watch) expired()
      const prior = await existing()
      if (prior) return prior
      const revisions = await list<Revision>(prefix)
      const revision = 1 + revisions.reduce((n, r) => Math.max(n, r.revision), 0)
      const expires = state.expires
      const row = { id, run: watch, revision, created: Date.now(), settings, expires }
      await putBlob(keyFor(review, 'statement:' + id), { model, checks }, expires)
      return (await claim(prefix + id, row, expires)).value
    },
    actor,
  )
}
