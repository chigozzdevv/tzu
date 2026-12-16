import { kvs } from '@forge/kvs'
import { registerPeople } from '@/privacy/cleanup'
import type { Ready } from '@/shared/invoke'
import type { Decision, Report } from '@/shared/review'
import { keyFor, list, putBlob, replayUntil, retainBlob, ttl } from '@/storage/records'

type Saved<T> = T & { actor: string; expires: number }
export async function preserve(ready: Ready, decision: Decision, expires: number) {
  const {
    review,
    id,
    created,
    settings: { scope },
  } = ready.analysis
  const key = (s: string) => keyFor(review, s)
  const retention = { ttl: ttl(expires) }
  const rows = await list<Saved<Report>>(key('report:'))
  const tasks: (() => Promise<unknown>)[] = []
  for (const row of rows) {
    if (row.run !== id || row.expires <= Date.now() || row.expires >= expires) continue
    tasks.push(async () => {
      if (row.modelVersion) await retainBlob(key('report-model:' + row.id), expires)
      await kvs.set(key('report:' + row.id), { ...row, expires }, retention)
    })
  }
  for (let revision = 1; revision <= decision.revision; revision++) {
    const k = key('decision:' + id + ':' + revision)
    tasks.push(async () => {
      const row = await kvs.get<Saved<Decision>>(k)
      if (row && row.expires > Date.now() && row.expires < expires)
        await kvs.set(k, { ...row, expires }, retention)
    })
  }
  await registerPeople(review, [...scope.support, ...scope.bots], expires, true)
  for (let i = 0; i < tasks.length; i += 5)
    await Promise.all(tasks.slice(i, i + 5).map((task) => task()))
  await putBlob(key('ready:' + id), { ...ready, expires }, expires)
  await kvs.set(
    key('run:' + id),
    { id, created, expires, editableUntil: replayUntil(ready.analysis.snapshot.cutoff) },
    retention,
  )
}
