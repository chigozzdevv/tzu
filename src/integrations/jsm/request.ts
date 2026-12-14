import { route } from '@forge/api'
import { z } from 'zod'
import { caller } from '@/integrations/identity'
import { pages, read } from '@/integrations/request'
import { denied } from '@/server/errors'

const shape = z.object({
  issueId: z.string(),
  issueKey: z.string(),
  serviceDeskId: z.string(),
  requestTypeId: z.string(),
  requestType: z
    .object({ name: z.string().trim().min(1) })
    .nullish()
    .catch(undefined),
  createdDate: z.object({ epochMillis: z.int() }),
  reporter: z.object({ accountId: z.string().optional() }).optional(),
})
const list = z.object({
  isLastPage: z.boolean(),
  start: z.int(),
  values: z.array(
    z.object({
      id: z.string(),
      public: z.boolean(),
      author: z
        .object({
          accountId: z.string().optional(),
          displayName: z.string().optional(),
          accountType: z.string().optional(),
        })
        .optional(),
      created: z.object({ epochMillis: z.int() }),
    }),
  ),
})

export async function recentRequests() {
  const page = z
    .object({
      values: z.array(
        z.object({ issueKey: z.string(), createdDate: z.object({ epochMillis: z.int() }) }),
      ),
    })
    .parse(await read(() => caller().requestJira(route`/rest/servicedeskapi/request?limit=10`)))
  return page.values
    .slice(0, 10)
    .map((row) => ({ key: row.issueKey, created: row.createdDate.epochMillis }))
}

export async function request(key: string) {
  const item = shape.parse(
    await read(() =>
      caller().requestJira(route`/rest/servicedeskapi/request/${key}?expand=requestType`),
    ),
  )
  if (item.issueId !== key && item.issueKey !== key) denied()
  return item
}
export async function comments(id: string) {
  return pages(async (start) => {
    const result = list.parse(
      await read(() =>
        caller().requestJira(
          route`/rest/servicedeskapi/request/${id}/comment?start=${start}&limit=50`,
        ),
      ),
    )
    if (result.start !== start) denied()
    return { items: result.values, last: result.isLastPage }
  })
}
