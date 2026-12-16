import type { Run, Snapshot } from '@/engine/types'
import { type Correction, stamp } from '@/evidence/confirm'
import { verifyIssues } from '@/integrations/jira/search'
import { getLive, tracking } from '@/monitor/store'
import { refresh } from '@/monitor/worker'
import { loadRun, storeRun } from '@/results/runs'
import { access } from '@/server/access'
import { expired, ReviewError } from '@/server/errors'
import type { Input } from '@/shared/invoke'
import { digest } from '@/storage/digest'
import { claim, day, keyFor, putBlob, replayUntil } from '@/storage/records'

function resolve(snapshot: Snapshot, results: Run[], input: Input<'correct'>) {
  const ticket = snapshot.tickets.find((t) => t.id === input.ticket)
  if (
    !ticket?.updated ||
    snapshot.id !== input.snapshot ||
    ticket.confirmation ||
    !results.some(
      (r) =>
        !r.terms.metric &&
        r.rows.some(
          (v) =>
            v.id === ticket.id &&
            v.status === 'unknown' &&
            v.deadline !== undefined &&
            v.deadline < snapshot.cutoff,
        ),
    )
  )
    throw new ReviewError('Choose an unresolved first reply after the deadline.')
  const event = ticket.events.find((e) => e.id === input.event)
  if (
    input.event &&
    (event?.kind !== 'unknown' || event.at < ticket.created || event.at > snapshot.cutoff)
  )
    throw new ReviewError('Choose a public reply in the original timeline.')
  const record = {
    at: Date.now(),
    original: input.run ?? snapshot.id,
    reference: input.reference,
    reason: input.reason,
    through: snapshot.cutoff,
    ...(event ? { event: event.id } : {}),
  }
  return { ticket, record }
}
export async function correct(actor: string, input: Input<'correct'>) {
  const { review, run } = input
  const { review: ref } = await access(review, actor, true)
  if (!run) {
    const active = await tracking(review)
    const live = await getLive(actor, { review })
    if (!active?.watch.terms || !active.watch.policy.enabled || !live) expired()
    const { ticket, record } = resolve(live.snapshot, [live.result], input)
    const fresh = await verifyIssues([ticket.id])
    if (fresh.get(ticket.id) !== ticket.updated)
      throw new ReviewError('The request changed. Check again.', 'changed')
    const id = digest({ watch: active.watch.id, stamp: stamp(ticket) })
    const expires = Math.min(active.expires, Date.now() + 7 * day)
    const stored = await claim<Correction>(
      keyFor(review, 'verified:' + id),
      { id, stamp: stamp(ticket), record, watch: active.watch.id, expires },
      expires,
    )
    if (
      !stored.created &&
      (stored.value.record.event !== record.event ||
        stored.value.record.reference !== record.reference ||
        stored.value.record.reason !== record.reason)
    )
      throw new ReviewError('This request was already reviewed. Refresh the page.')
    await refresh(actor, { review })
    return { id, ready: false }
  }
  const loaded = await loadRun(actor, { review, run }, true, false, true)
  if (!loaded) expired()
  const { analysis, results } = loaded.ready
  const expires = Math.min(loaded.ready.expires, replayUntil(analysis.snapshot.cutoff))
  if (expires <= Date.now()) expired()
  const { snapshot, settings, scenarios } = analysis
  const { ticket, record } = resolve(snapshot, results, input)
  const id = digest(input)
  const stored = await claim(keyFor(review, 'confirmation:' + id), record, expires)
  ticket.confirmation = stored.value
  ticket.complete = true
  const evidence = { review, snapshot: { ...snapshot, id }, settings, expires }
  await putBlob(keyFor(review, 'evidence:' + id), evidence, expires)
  return storeRun(ref, evidence, scenarios)
}
