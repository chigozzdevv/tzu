import { route } from '@forge/api'
import { z } from 'zod'
import { passages } from '@/clauses/parse'
import { caller } from '@/integrations/identity'
import { read } from '@/integrations/request'
import { denied, ReviewError } from '@/server/errors'
import type { Source } from '@/shared/review'
import { digest } from '@/storage/digest'

const page = z.object({
  id: z.string(),
  spaceId: z.string(),
  version: z.object({ number: z.int() }),
  status: z.string(),
  subtype: z.string().nullish(),
  title: z.string(),
  body: z.object({ storage: z.object({ value: z.string() }) }),
  _links: z.object({ base: z.string().optional() }).optional(),
})
export async function getPage(id: string, version?: number, origin?: string): Promise<Source> {
  const result = page.parse(
    await read(() =>
      caller().requestConfluence(
        version === undefined
          ? route`/wiki/api/v2/pages/${id}?body-format=storage`
          : route`/wiki/api/v2/pages/${id}?body-format=storage&version=${version}`,
      ),
    ),
  )
  if (result.id !== id) denied()
  if (origin && (!result._links?.base || new URL(result._links.base).origin !== origin)) denied()
  if (version !== undefined && result.version.number !== version) denied()
  if (
    (result.status !== 'current' && !(version !== undefined && result.status === 'historical')) ||
    result.subtype === 'live'
  )
    throw new ReviewError(
      'Select a published Confluence page. Live docs and drafts cannot be pinned.',
    )
  const xml = result.body.storage.value
  let parsed: Source['passages']
  try {
    parsed = passages(xml)
  } catch {
    throw new ReviewError('Choose a smaller, readable published page without embedded content.')
  }
  return {
    id,
    title: result.title,
    version: result.version.number,
    space: result.spaceId,
    digest: digest(xml),
    passages: parsed,
  }
}
const matches = z.object({
  results: z.array(z.object({ id: z.string().regex(/^\d{1,32}$/), title: z.string() })),
  _links: z.object({ next: z.string().optional() }).optional(),
})
export async function namedPlan(title: string) {
  const data = matches.parse(
    await read(() =>
      caller().requestConfluence(route`/wiki/api/v2/pages?title=${title}&status=current&limit=2`),
    ),
  )
  const [candidate] = data.results
  if (data._links?.next || data.results.length !== 1 || !candidate || candidate.title !== title)
    return
  const plan = await getPage(candidate.id)
  if (plan.title === title) return plan
}
