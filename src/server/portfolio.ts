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
export const shift = z
  .strictObject({
    start: z.int().min(0).max(1439),
    end: z.int().min(1).max(1440),
    days: z.array(z.int().min(1).max(7)).min(1).max(7),
    people: z.int().min(1).max(100),
  })
  .refine((s) => s.start < s.end && s.days.length === new Set(s.days).size)
const allocation = z
  .strictObject({
    month: z.string().regex(/^20\d\d-(0[1-9]|1[0-2])$/),
    zone: z.string().min(1).max(80),
    shift: shift.refine((s) => s.people <= 10),
    closed: z.array(z.iso.date()).max(100),
    limit: z.int().positive().max(100000),
  })
  .refine((a) => a.limit >= a.shift.people && a.closed.length === new Set(a.closed).size)
export const enrollment = z.strictObject({
  policy,
  until: z.iso.date(),
  allocation: allocation.optional(),
})
export const plan = z
  .strictObject({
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
  .refine((value) => value.kind !== 'delivery' || value.months === 1)
