import { randomUUID } from 'node:crypto'
import { kvs } from '@forge/kvs'
import { access } from '@/server/access'
import type { Input, Method } from '@/shared/invoke'
import type { AuditEvent, Review } from '@/shared/review'
import { digest } from '@/storage/digest'
import { claim, keyFor, list } from '@/storage/records'
import { retain } from '@/storage/reviews'

const actions: Partial<Record<Method, string>> = {
  create: 'Imported page',
  intake: 'Created review',
  updatedPage: 'Imported updated page',
  linkReview: 'Linked obligation or amendment',
  save: 'Replayed terms',
  correct: 'Verified a first reply',
  recordDelivery: 'Recorded delivery terms',
  confirmDelivery: 'Activated delivery terms',
  plan: 'Saved schedule',
  confirmPlan: 'Activated schedule',
  decide: 'Recorded decision',
  report: 'Saved report',
  saveStatement: 'Saved performance report',
  invite: 'Updated review access',
  alerts: 'Changed alerts',
  changeFeed: 'Updated evidence connection',
  recordActuals: 'Recorded actuals',
  refresh: 'Requested a check',
}
function object(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {}
}
export async function recordActivity(actor: string, name: Method, input: unknown, result: unknown) {
  const action = actions[name]
  if (!action) return
  const body = object(input),
    output = object(result)
  const review = output.review ?? body.review
  if (typeof review !== 'string') return
  const current = await kvs.get<Review>(keyFor(review, 'info'))
  if (!current || current.expires <= Date.now() || actor !== current.owner) return
  const ref = await retain(review, actor, current)
  const immutable = [
    'report',
    'saveStatement',
    'plan',
    'recordDelivery',
    'confirmDelivery',
    'correct',
    'decide',
    'save',
    'confirmPlan',
    'create',
    'intake',
    'linkReview',
    'updatedPage',
  ].includes(name)
  const id = immutable ? digest({ name, actor, input }) : randomUUID()
  const row: AuditEvent = {
    id,
    actor: digest(actor),
    action: name === 'invite' ? (body.remove ? 'Removed reader' : 'Granted reader access') : action,
    at: Date.now(),
    ...(typeof output.id === 'string' ? { record: output.id } : {}),
    ...(typeof output.revision === 'number' ? { revision: output.revision } : {}),
  }
  await claim(keyFor(review, 'audit:' + id), row, ref.expires)
}
export async function audit(actor: string, { review }: Input<'audit'>) {
  const { review: ref } = await access(review, actor, true, true)
  const rows = await list<AuditEvent>(keyFor(ref.id, 'audit:'))
  return rows.sort((a, b) => b.at - a.at)
}
