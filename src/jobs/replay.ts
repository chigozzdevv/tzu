import { kvs } from '@forge/kvs'
import { engineVersion, replay } from '@/engine/replay'
import { activity } from '@/monitor/store'
import { ReviewError } from '@/server/errors'
import type { Ready } from '@/shared/invoke'
import type { Analysis, Review } from '@/shared/review'
import { getBlob, keyFor, putBlob, ttl } from '@/storage/records'

export type Job = { review: string; id: string }
export const replayStatus = ({ review, id }: Job) => keyFor(review, 'replay-status:' + id)
export async function calculate(job: Job) {
  try {
    await complete(job)
  } catch (error) {
    const ref = await kvs.get<Review>(keyFor(job.review, 'info'))
    if (ref && ref.expires > Date.now())
      await kvs.set(
        replayStatus(job),
        { failed: true },
        { ttl: ttl(Math.min(ref.expires, Date.now() + 86400000)) },
      )
    throw error
  }
}
async function complete({ review, id }: Job) {
  const ref = await kvs.get<Review>(keyFor(review, 'info'))
  if (!ref || ref.expires <= Date.now()) return
  if (await kvs.get(keyFor(review, `run:${id}`))) return
  const task = await getBlob<{ analysis: Analysis; expires: number }>(keyFor(review, `task:${id}`))
  const { analysis, expires } = task
  if (
    expires <= Date.now() ||
    analysis.review !== review ||
    analysis.id !== id ||
    analysis.engine !== engineVersion ||
    analysis.source.digest !== ref.digest
  )
    throw new ReviewError('Replay inputs changed. Collect fresh evidence.', 'retry')
  const ready: Ready = {
    analysis,
    expires,
    results: analysis.scenarios.map((t) => replay(analysis.snapshot, t)),
  }
  await putBlob(keyFor(review, `ready:${id}`), ready, expires)
  await activity(review, expires, { latest: id })
  await kvs.set(
    keyFor(review, `run:${id}`),
    { id, created: analysis.created, expires },
    { ttl: ttl(expires) },
  )
  await kvs.delete(replayStatus({ review, id }))
}
