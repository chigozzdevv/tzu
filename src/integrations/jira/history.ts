import { route } from '@forge/api'
import { z } from 'zod'
import type { Change } from '@/evidence/history'
import { caller } from '@/integrations/identity'
import { pages, read } from '@/integrations/request'
import { ReviewError } from '@/server/errors'

const item = z
  .object({
    fieldId: z.string().optional(),
    field: z.string().optional(),
    from: z.string().nullish(),
    fromString: z.string().nullish(),
    to: z.string().nullish(),
  })
  .passthrough()
  .transform((row) => ({
    ...row,
    toText: Object.hasOwn(row, 'toString') ? String(row['toString'] ?? '') || null : null,
  }))
const history = z.object({ id: z.string(), created: z.string(), items: z.array(item) })
const batch = z.object({ startAt: z.int(), isLast: z.boolean(), values: z.array(history) })
export async function changes(id: string): Promise<Change[]> {
  return pages(async (start) => {
    const result = batch.parse(
      await read(() =>
        caller().requestJira(
          route`/rest/api/3/issue/${id}/changelog?startAt=${start}&maxResults=100`,
        ),
      ),
    )
    if (result.startAt !== start) throw new ReviewError('Unexpected history cursor.')
    return { items: result.values, last: result.isLast }
  })
}
