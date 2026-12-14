import { kvs } from '@forge/kvs'
import { monthStart } from '@/engine/clock'
import { datesFor, todayAt } from '@/monitor/rules'
import { tracking } from '@/monitor/store'
import { access } from '@/server/access'
import { denied, ReviewError } from '@/server/errors'
import type { Input } from '@/shared/invoke'
import { type Journal, recordKey } from '@/shared/portfolio'
import { digest } from '@/storage/digest'
import { claim, keyFor, ttl } from '@/storage/records'

type Revision = Journal & { operation: string }
const prefix = (review: string, watch: string) => keyFor(review, 'actuals:' + watch + ':')
export async function journalFor(
  review: string,
  watch: string,
  revision?: number,
): Promise<Journal> {
  const key = prefix(review, watch)
  let current = await kvs.get<Revision>(key + (revision ?? 'head'))
  if (revision && !current) denied()
  if (!revision) {
    for (;;) {
      const next = await kvs.get<Revision>(key + ((current?.revision ?? 0) + 1))
      if (!next) break
      current = next
    }
  }
  return { revision: current?.revision ?? 0, records: current?.records ?? [] }
}
async function authorize(actor: string, { review, watch }: Input<'actuals'>) {
  await access(review, actor, true)
  const state = await tracking(review)
  if (!state || state.expires <= Date.now() || state.watch.id !== watch) denied()
  return state
}
export async function actuals(actor: string, input: Input<'actuals'>) {
  await authorize(actor, input)
  return journalFor(input.review, input.watch, input.revision)
}
export async function recordActuals(actor: string, input: Input<'recordActuals'>) {
  const { watch, expires } = await authorize(actor, input)
  const { review, revision, records } = input
  const created = Date.now()
  const today = todayAt(created, watch.zone).toString()
  const start = todayAt(watch.started, watch.zone).toString()
  const dates = datesFor(watch)
  const staff = watch.terms?.staffing
  const keys = new Set(records.map(recordKey))
  if (keys.size !== records.length)
    throw new ReviewError('Include only one entry for each month or obligation.')
  for (const record of records) {
    if ('item' in record) {
      if (
        !dates.some((d) => d.item === record.item) ||
        record.completed < start ||
        record.completed > today
      )
        throw new ReviewError('Check the obligation and completion date against the active period.')
    } else {
      if (!staff || staff.currency !== record.currency)
        throw new ReviewError('Use the currency of the active staffing estimate.')
      if (monthStart(record.month, watch.zone) < watch.started || record.month >= today.slice(0, 7))
        throw new ReviewError('Use a full closed month after activation.')
      if (Math.abs(record.cost * 100 - Math.round(record.cost * 100)) > 0.001)
        throw new ReviewError('Use at most two decimal places for costs.')
    }
  }
  const key = prefix(review, watch.id)
  const current = await journalFor(review, watch.id)
  const operation = digest(input)
  const conflict = () =>
    new ReviewError('These results changed. Reopen the contract before editing.', 'changed')
  if (current.revision !== revision) {
    if (
      current.revision === revision + 1 &&
      (await kvs.get<Revision>(key + current.revision))?.operation === operation
    )
      return current
    throw conflict()
  }
  const rows = [
    ...current.records.filter((r) => !keys.has(recordKey(r))),
    ...records.map((r) => ({ ...r, created })),
  ]
  const saved = await claim<Revision>(
    key + (revision + 1),
    { operation, records: rows, revision: revision + 1 },
    expires,
  )
  if (saved.value.operation !== operation) throw conflict()
  await kvs.set(key + 'head', saved.value, { ttl: ttl(expires) })
  return { revision: saved.value.revision, records: saved.value.records }
}
