import { z } from 'zod'
import { dayMs, historyDays } from '@/engine/delivery'

const key = z.string().regex(/^[a-f0-9-]{24,64}$/)
const count = z.int().positive().max(1000000)
const cents = z.int().min(0).max(1000000000000)
const month = z.string().regex(/^20\d\d-(0[1-9]|1[0-2])$/)
export const sourceData = z.discriminatedUnion('source', [
  z.strictObject({ source: z.literal('gusto'), month, count, gross: cents, taxes: cents }),
  z.strictObject({
    source: z.enum(['roster', 'timesheet']),
    month,
    count,
    hours: z.number().positive().max(1e8).multipleOf(0.01),
  }),
])
export const repositoryData = z.strictObject({
  source: z.literal('bitbucket'),
  project: z.string().regex(/^[A-Z][A-Z0-9_]{0,30}$/),
  through: z.int().positive().multipleOf(dayMs),
  counts: z.array(z.int().min(0).max(100000)).length(historyDays),
  open: z.int().min(0).max(100000),
})
export type RepositoryData = z.infer<typeof repositoryData>
export type RepositoryReceipt = { issued: number; data: RepositoryData }
export const delivery = z.strictObject({
  review: key,
  connection: z.uuid(),
  issued: z.int().positive(),
  data: z.union([sourceData, repositoryData]),
})
export const envelope = z.strictObject({
  payload: z.string().max(2048),
  signature: z.string().regex(/^[A-Za-z0-9_-]{86}$/),
})
export const publicKey = z.string().regex(/^[A-Za-z0-9_-]{43}$/)
export const pairing = z.strictObject({
  review: key,
  connection: z.uuid(),
  endpoint: z
    .string()
    .regex(/^https:\/\/[a-f0-9-]{36}\.webtrigger\.atlassian\.app\/public\/[A-Za-z0-9_~-]+$/),
  publicKey,
})
export type SourceData = z.infer<typeof sourceData>
export type Delivery = z.infer<typeof delivery>
export type Pairing = z.infer<typeof pairing>
export type Receipt = { issued: number; data: SourceData }
export type Feed = {
  connection: string
  team: string
  pairing: string
  receipts: Receipt[]
  repository?: RepositoryReceipt
}
