import api, { route } from '@forge/api'
import { z } from 'zod'
import { passages } from '@/clauses/parse'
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
})
export async function getPage(id: string, offlineOwner?: string): Promise<Source> {
  const result = page.parse(
    await read(() =>
      (offlineOwner ? api.asUser(offlineOwner) : api.asUser()).requestConfluence(
        route`/wiki/api/v2/pages/${id}?body-format=storage`,
      ),
    ),
  )
  if (result.id !== id) denied()
  if (result.status !== 'current' || result.subtype === 'live')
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
