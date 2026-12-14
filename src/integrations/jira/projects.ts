import { route } from '@forge/api'
import { z } from 'zod'
import { caller } from '@/integrations/identity'
import { read } from '@/integrations/request'

const page = z.object({
  values: z.array(z.object({ key: z.string().regex(/^[A-Z][A-Z0-9_]{0,30}$/), name: z.string() })),
})
export async function serviceProjects() {
  const response = await read(() =>
    caller().requestJira(
      route`/rest/api/3/project/search?typeKey=service_desk&maxResults=50&orderBy=name`,
    ),
  )
  return page.parse(response).values
}
