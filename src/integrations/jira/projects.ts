import { route } from '@forge/api'
import { z } from 'zod'
import { caller } from '@/integrations/identity'
import { pages, read } from '@/integrations/request'

import { denied } from '@/server/errors'

const page = z.object({
  startAt: z.int().optional(),
  total: z.int().optional(),
  isLast: z.boolean().optional(),
  values: z.array(z.object({ key: z.string().regex(/^[A-Z][A-Z0-9_]{0,30}$/), name: z.string() })),
})
export async function verifyProject(project: string) {
  const result = page.parse(
    await read(() =>
      caller().requestJira(
        route`/rest/api/3/project/search?typeKey=service_desk&keys=${project}&maxResults=1`,
      ),
    ),
  )
  if (!result.values.some((value) => value.key === project)) denied()
}
export async function serviceProjects() {
  return pages(async (start) => {
    const response = await read(() =>
      caller().requestJira(
        route`/rest/api/3/project/search?typeKey=service_desk&maxResults=50&orderBy=name&startAt=${start}`,
      ),
    )
    const result = page.parse(response)
    if (result.startAt !== undefined && result.startAt !== start)
      throw Error('Unexpected project page')
    return {
      items: result.values,
      last:
        result.isLast ??
        (result.total !== undefined
          ? start + result.values.length >= result.total
          : result.values.length < 50),
    }
  }, 1000)
}
