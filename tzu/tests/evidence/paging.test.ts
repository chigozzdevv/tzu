import { expect, it } from 'vitest'
import { pages } from '@/integrations/request'
import { digest } from '@/storage/digest'

it('stops repeated and incomplete pages', async () => {
  expect(await pages(async (offset) => ({ items: [offset], last: offset === 2 }))).toEqual([
    0, 1, 2,
  ])
  await expect(pages(async () => ({ items: [1], last: false }))).rejects.toThrow('Incomplete')
  await expect(pages(async () => ({ items: [], last: false }))).rejects.toThrow('Incomplete')
})
it('fingerprints canonical object keys and preserves scenario ordering', () => {
  expect(digest({ a: 1, b: 2 })).toBe(digest({ b: 2, a: 1 }))
  expect(digest([1, 2])).not.toBe(digest([2, 1]))
})
