import { randomUUID } from 'node:crypto'
import { kvs } from '@forge/kvs'
import { financialResult, type Quote, quoteResult } from '@/agent/comparisons'
import type { Request } from '@/agent/mcp'
import { deliveryReport } from '@/investigation/records'
import { report } from '@/reports/revisions'
import { requireRun } from '@/results/runs'
import { denied, expired, ReviewError } from '@/server/errors'
import type { PlanRecord } from '@/shared/portfolio'
import { recordActivity } from '@/storage/audit'
import { digest } from '@/storage/digest'
import { serialized } from '@/storage/lock'
import { keyFor, ttl } from '@/storage/records'

type Target =
  | { mode: 'service'; run: string }
  | { mode: 'delivery'; inquiry: string; stamp: string; revision: number }
  | { mode: 'financial'; plan: PlanRecord }
  | { mode: 'financial'; quote: Quote }
type Pending = { expires: number; binding: string }

export async function privateReport(actor: string, args: Request, target: Target) {
  const { review, url, operation_id: operation, confirmed } = args
  const settings = {
    audience: 'Negotiation' as const,
    charts: true,
    detailed: false,
    evidence: false,
  }
  const binding = digest({ actor, review, target, settings })
  const key = (id: string) => keyFor(review, 'agent-report:' + id)
  if (!confirmed) {
    if (operation) throw new ReviewError('Confirm the selected report.')
    if (target.mode === 'service') await requireRun(actor, { review, run: target.run }, true)
    const id = randomUUID()
    const expires = Date.now() + 10 * 60000
    await kvs.set(key(id), { binding, expires }, { ttl: ttl(expires) })
    return {
      status: 'confirmation_required',
      mode: target.mode,
      url,
      operation_id: id,
      expires,
      next_step:
        target.mode === 'financial'
          ? 'Ask the owner to confirm generating a private financial summary here. Repeat with this operation_id and confirmed=true only after approval.'
          : 'Ask the owner to confirm saving a private negotiation report for this result. Repeat with this operation_id and confirmed=true only after approval.',
    }
  }
  if (!operation) denied()
  const pending = await kvs.get<Pending>(key(operation))
  if (!pending || pending.expires <= Date.now()) expired()
  if (pending.binding !== binding) throw new ReviewError('The report selection changed.', 'changed')
  if (target.mode === 'financial' && 'quote' in target)
    return { status: 'generated', report: quoteResult(args, target.quote), url }
  if (target.mode === 'financial')
    return {
      status: 'generated',
      report: financialResult('report', args, target.plan),
      url,
      next_step: 'Open Report in Tzu to export the current schedule as a PDF.',
    }
  if (target.mode === 'delivery') {
    const { inquiry, stamp, revision } = target
    const input = { review, inquiry, stamp, revision, settings, operation, save: true }
    const { report: saved } = await serialized(review, () => deliveryReport(actor, input), actor)
    await recordActivity(actor, 'report', input, saved)
    return {
      status: 'saved',
      id: saved.id,
      revision: saved.revision,
      url,
      next_step: 'Open Report in this review and choose the saved revision.',
    }
  }
  const input = { review, run: target.run, operation, settings }
  const saved = await report(actor, input)
  await recordActivity(actor, 'report', input, saved)
  return {
    status: 'saved',
    id: saved.id,
    revision: saved.revision,
    url: url + '/reports/' + saved.id,
  }
}
