import api, { route } from '@forge/api'
import { z } from 'zod'
import { read } from '@/integrations/request'
import type { Discovery } from '@/shared/review'

const search = z.object({
  results: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      version: z.object({ number: z.int(), when: z.string().optional() }),
      space: z.object({ name: z.string() }).optional(),
      status: z.string(),
      subtype: z.string().nullish(),
    }),
  ),
})
export async function discover(query: string): Promise<Discovery[]> {
  const cql = !query
    ? 'type = page ORDER BY lastmodified DESC'
    : `type = page AND title ~ "${query.replaceAll('\\', '\\\\').replaceAll('"', '\\"')}"`
  const data = await read(() =>
    api
      .asUser()
      .requestConfluence(
        route`/wiki/rest/api/content/search?cql=${cql}&limit=25&expand=version,space`,
      ),
  )
  return search
    .parse(data)
    .results.filter((x) => x.status === 'current' && x.subtype !== 'live')
    .map(({ id, title, version, space }) => ({
      id,
      title,
      version: version.number,
      ...(space ? { space: space.name } : {}),
      ...(version.when ? { updated: version.when } : {}),
    }))
}
