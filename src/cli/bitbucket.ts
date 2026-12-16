import { z } from 'zod'
import { assert, type Call, credential } from '@/cli/provider'
import { dayMs, historyDays, utcDay } from '@/engine/delivery'
import { repositoryData } from '@/shared/operations'

const collection = z.object({
  values: z.array(
    z.object({
      id: z.int().positive(),
      state: z.enum(['OPEN', 'MERGED']),
      closed_on: z.string().nullish(),
    }),
  ),
  next: z.string().nullish(),
  size: z.int().nonnegative().optional(),
})

export async function bitbucket(
  project: string,
  env: NodeJS.ProcessEnv,
  call: Call = fetch,
  now = Date.now(),
) {
  const repository = credential(env.BITBUCKET_REPOSITORY, 'BITBUCKET_REPOSITORY')
  const token = env.BITBUCKET_TOKEN ? credential(env.BITBUCKET_TOKEN, 'BITBUCKET_TOKEN') : undefined
  assert(
    /^[a-zA-Z0-9_-]+\/[a-zA-Z0-9_-][a-zA-Z0-9_.-]*$/.test(repository),
    'Set BITBUCKET_REPOSITORY to workspace/repository.',
  )
  const through = utcDay(now)
  const start = through - dayMs * historyDays
  const counts = Array<number>(historyDays).fill(0)
  const root = new URL('https://api.bitbucket.org/2.0/repositories/' + repository + '/pullrequests')
  const seen = new Set<number>()
  let open = 0
  for (const state of ['OPEN', 'MERGED']) {
    let url: URL | undefined = new URL(root)
    url.searchParams.set('state', state)
    url.searchParams.set('pagelen', '50')
    url.searchParams.set('fields', 'next,size,values.id,values.state,values.closed_on')
    if (state === 'MERGED')
      url.searchParams.set(
        'q',
        'state = "MERGED" AND closed_on >= ' +
          new Date(start).toISOString() +
          ' AND closed_on < ' +
          new Date(through).toISOString(),
      )
    const visited = new Set<string>()
    let total: number | undefined
    let received = 0
    while (url) {
      assert(
        url.origin === root.origin &&
          url.pathname === root.pathname &&
          !url.username &&
          !url.password &&
          !url.hash &&
          !visited.has(url.href) &&
          visited.size < 200,
        'Incomplete Bitbucket history. No totals sent.',
      )
      visited.add(url.href)
      const response: Response = await call(url, {
        redirect: 'error',
        signal: AbortSignal.timeout(30000),
        headers: { ...(token && { Authorization: 'Bearer ' + token }), Accept: 'application/json' },
      })
      assert(
        response.ok,
        'Check repository read access and Bitbucket availability. No totals sent.',
      )
      const page: z.infer<typeof collection> | undefined = collection.safeParse(
        await response.json(),
      ).data
      assert(page, 'Invalid Bitbucket response. No totals sent.')
      total ??= page.size
      assert(
        page.size === undefined || page.size === total,
        'Bitbucket history changed. Retry the sync.',
      )
      for (const pr of page.values) {
        assert(pr.state === state && !seen.has(pr.id), 'Bitbucket history changed. Retry the sync.')
        seen.add(pr.id)
        received++
        if (state === 'OPEN') {
          open++
          continue
        }
        const merged = Date.parse(pr.closed_on ?? '')
        assert(
          Number.isFinite(merged) && merged <= now,
          'Missing Bitbucket merge date. No totals sent.',
        )
        if (merged < start || merged >= through) continue
        const day = Math.floor((merged - start) / dayMs)
        counts[day] = (counts[day] ?? 0) + 1
      }
      url = page.next ? new URL(page.next) : undefined
    }
    assert(
      total === undefined || total === received,
      'Incomplete Bitbucket history. No totals sent.',
    )
  }
  return repositoryData.parse({ source: 'bitbucket', project, through, counts, open })
}
