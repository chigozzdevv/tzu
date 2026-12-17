import { kvs } from '@forge/kvs'
import { dateOf, dayMs, utcDay } from '@/engine/delivery'
import { deliveryProjects } from '@/integrations/jira/delivery'
import { verifyIssues } from '@/integrations/jira/search'
import { evidenceFeed } from '@/integrations/operations/feed'
import { inquiryKey, type Plan } from '@/investigation/plan'
import { investigate } from '@/investigation/run'
import { checkScope } from '@/monitor/delivery'
import { activity, enroll, tracking, validateEnrollment } from '@/monitor/store'
import { access, installation } from '@/server/access'
import { denied, ReviewError } from '@/server/errors'
import type {
  DeliveryBinding,
  DeliveryFile,
  DeliveryRecord,
  Investigation,
} from '@/shared/investigation'
import type { Input, Output } from '@/shared/invoke'
import type { Report } from '@/shared/review'
import { digest } from '@/storage/digest'
import { getBlob, keyFor, list, putBlob, ttl } from '@/storage/records'

const head = (review: string) => kvs.get<DeliveryRecord>(keyFor(review, 'delivery-head'))
const file = (review: string, id: string) => keyFor(review, 'delivery-file:' + id)
const changed = () =>
  new ReviewError(
    'Evidence or terms changed. Refresh Impact and review the figures before continuing.',
    'changed',
  )
async function fresh(actor: string, input: { review: string; inquiry: string; stamp: string }) {
  const { review, inquiry, stamp } = input
  const data = await investigate(actor, { review, inquiry, preview: true })
  if (data.stamp !== stamp) throw changed()
  const plan = await kvs.get<Plan>(inquiryKey(review, inquiry))
  if (!plan?.term?.work) throw changed()
  return { data, term: plan.term }
}
async function verify(data: Investigation) {
  if (data.project) {
    if (
      !installation().jira ||
      !(await deliveryProjects()).some((p) => p.key === data.project?.key)
    )
      denied()
    const ids = [...(data.history?.items ?? []), ...(data.history?.excluded ?? [])].map(
      (i) => i.id ?? '',
    )
    if (ids.length) await verifyIssues(ids)
  }
}
export async function savedDelivery(actor: string, { review, id }: Input<'savedDelivery'>) {
  await access(review, actor, true)
  const saved = await getBlob<DeliveryFile>(file(review, id))
  if (saved.record.id !== id) denied()
  await verify(saved.data)
  return saved
}
export async function recordDelivery(actor: string, input: Input<'recordDelivery'>) {
  const { review, inquiry, offer, choice, reason, notify } = input
  const { review: ref } = await access(review, actor, true)
  if (await tracking(review)) throw new ReviewError('Active terms are locked.')
  const previous = await head(review)
  const id = digest(input)
  if (previous?.id === id) return savedDelivery(actor, { review, id })
  if ((previous?.revision ?? 0) !== input.revision) throw changed()
  const { data, term } = await fresh(actor, input)
  if (choice === 'revise' && !offer) throw new ReviewError('Save the counteroffer first.')
  if (
    choice !== 'defer' &&
    (!data.quantity || !data.days || data.clarify || data.issue || !data.result)
  )
    throw new ReviewError('Resolve the missing delivery terms before saving.')
  const record: DeliveryRecord = {
    id,
    inquiry,
    term,
    created: Date.now(),
    revision: input.revision + 1,
    ...(offer && { offer }),
    ...(choice && { choice }),
    reason,
    notify: !!choice && choice !== 'defer' && notify,
  }
  const result = { record, data }
  await putBlob(file(review, id), result, ref.expires)
  await kvs.set(keyFor(review, 'delivery-head'), record, { ttl: ttl(ref.expires) })
  await activity(review, ref.expires, choice ? { decision: choice } : {})
  return result
}

const reports = (review: string) => keyFor(review, 'delivery-report:')
export async function deliveryReport(
  actor: string,
  input: Input<'deliveryReport'>,
): Promise<Output<'deliveryReport'>> {
  const { review, operation, settings, inquiry, stamp } = input
  const { review: ref } = await access(review, actor, true)
  if (input.record) {
    const saved = await getBlob<Output<'deliveryReport'>>(
      keyFor(review, 'delivery-pdf:' + input.record),
    )
    if (saved.report.run !== inquiry) denied()
    await verify(saved.data)
    return saved
  }
  const record = await head(review)
  if (input.revision !== (record?.revision ?? 0)) throw changed()
  const pinned =
    record?.inquiry === inquiry && record.id === input.selection
      ? await savedDelivery(actor, { review, id: record.id })
      : undefined
  if (input.selection && (!pinned || pinned.data.stamp !== stamp)) throw changed()
  const payload =
    pinned?.data.stamp === stamp && pinned
      ? { data: { ...pinned.data, selection: pinned.record }, term: pinned.record.term }
      : await fresh(actor, input)
  const report: Report = {
    id: digest({
      review,
      inquiry,
      operation,
      stamp,
      settings,
      revision: input.revision,
      selection: input.selection,
    }),
    run: inquiry,
    settings,
    created: Date.now(),
    revision: 1,
  }
  if (input.save) {
    const key = reports(review) + report.id
    const previous = await kvs.get<Report>(key)
    if (previous) return { ...payload, report: previous }
    report.revision = (await list<Report>(reports(review))).length + 1
    await putBlob(keyFor(review, 'delivery-pdf:' + report.id), { report, ...payload }, ref.expires)
    await kvs.set(key, report, { ttl: ttl(ref.expires) })
  }
  return { report, ...payload }
}
export async function confirmDelivery(actor: string, input: Input<'confirmDelivery'>) {
  const { review, id, enrollment, scope } = input
  const { review: ref } = await access(review, actor, true)
  const record = await head(review)
  if (
    !record ||
    record.id !== id ||
    !record.choice ||
    record.choice === 'defer' ||
    enrollment.allocation
  )
    denied()
  const existing = await tracking(review)
  if (existing?.watch.id === id) return existing.watch
  const saved = await savedDelivery(actor, { review, id })
  const { data } = saved
  const unit = record.term.work?.unit
  const chosen = record.choice === 'revise' ? record.offer : data
  if (!unit || !chosen?.quantity || !chosen.days || !data.result) denied()
  const repo = unit === 'pull request'
  const project = repo ? data.repository?.project : data.project?.key
  if (!project || (!repo && !data.type)) denied()
  const now = Date.now()
  const from = repo ? utcDay(now) + dayMs : now
  const end =
    record.term.due && record.choice === 'approve'
      ? Date.parse(record.term.due) + dayMs
      : utcDay(from) + chosen.days * dayMs
  const through = dateOf(end - dayMs)
  if (end <= from || through > enrollment.until)
    throw new ReviewError('Keep the agreement active through its delivery deadline.')
  const expires = Math.max(ref.expires, validateEnrollment(enrollment, 'UTC'))
  const binding: DeliveryBinding = { project, target: chosen.quantity, unit, from, end }
  if (repo) {
    const feed = await evidenceFeed(review, actor)
    const receipt = feed?.repository
    if (
      !feed ||
      !receipt ||
      receipt.data.project !== project ||
      receipt.data.through !== utcDay(now) ||
      now - receipt.issued >= dayMs
    )
      throw new ReviewError('Refresh the paired repository before activation.')
    if (end - from > 182 * dayMs)
      throw new ReviewError('The repository feed covers up to 182 days.')
    binding.connection = feed.connection
  } else {
    if (!scope || !data.type)
      throw new ReviewError('Choose which Jira work counts toward this commitment.')
    binding.type = data.type.id
    binding.scope = scope
    await checkScope(binding, now)
  }
  await access(review, actor, true)
  const retain = async () => {
    if (
      binding.connection &&
      (await evidenceFeed(review, actor))?.connection !== binding.connection
    )
      throw changed()
    await putBlob(file(review, id), saved, expires)
    const options = { ttl: ttl(expires) }
    await kvs.set(keyFor(review, 'delivery-head'), record, options)
    const connection = await kvs.get(keyFor(review, 'operations'))
    if (connection) await kvs.set(keyFor(review, 'operations'), connection, options)
    for (const report of await list<Report>(reports(review))) {
      const k = keyFor(review, 'delivery-pdf:' + report.id)
      await putBlob(k, await getBlob(k), expires)
      await kvs.set(reports(review) + report.id, report, options)
    }
  }
  return enroll(
    ref,
    {
      ...enrollment,
      id,
      started: now,
      zone: 'UTC',
      delivery: { through, inquiry: record.inquiry },
    },
    undefined,
    undefined,
    undefined,
    binding,
    retain,
  )
}
