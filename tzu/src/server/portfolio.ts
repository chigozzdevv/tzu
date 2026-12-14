import { z } from 'zod'
import { events } from '@/shared/portfolio'

const amount = z.number().min(0).max(1e10)
const price = z.strictObject({ amount, charge: amount, due: z.iso.date() })
export const policy = z
  .strictObject({
    enabled: z.boolean(),
    rules: z.array(z.enum(events)).max(events.length),
    lead: z.int().min(1).max(180),
    renewal: z.iso.date().optional(),
  })
  .refine((value) => !value.enabled || value.rules.length > 0)
export const enrollment = z.strictObject({ policy, until: z.iso.date() })
export const plan = z.strictObject({
  kind: z.enum(['lease', 'delivery']),
  currency: z.string().regex(/^[A-Z]{3}$/),
  months: z.int().min(1).max(600),
  zone: z
    .string()
    .max(80)
    .refine((zone) => {
      try {
        new Intl.DateTimeFormat('en', { timeZone: zone })
        return !!zone
      } catch {
        return false
      }
    }),
  passage: z.string().min(1).max(100),
  current: price.optional(),
  proposal: price,
  offer: price,
  dates: z
    .array(z.strictObject({ name: z.string().trim().min(1).max(100), date: z.iso.date() }))
    .max(30),
})
