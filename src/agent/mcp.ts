import { z } from 'zod'
import { installation } from '@/server/access'
import { denied, ReviewError } from '@/server/errors'
import { id } from '@/server/validation'

// Rovo and external clients use the same five actions. Never derive the caller from the payload.
const common = {
  result_url: z.string().trim().max(2048),
  context: z.unknown().optional(),
  contextToken: z.unknown().optional(),
  orgId: z.unknown().optional(),
}
const selected = {
  ...common,
  cursor: z.uuid().optional(),
  mode: z.enum(['service', 'delivery', 'financial']).optional(),
}
const service = z.string().trim().min(1).max(100).optional()
const schemas = {
  read: z.strictObject({ ...common, offset: z.int().min(0).max(499).optional() }),
  context: z.strictObject(selected),
  simulate: z.strictObject({
    ...selected,
    service,
    minutes: z.int().positive().max(525600).optional(),
    days: z.int().positive().max(3650).optional(),
    quantity: z.int().positive().max(100000).optional(),
    amount: z.number().min(0).max(1e10).optional(),
  }),
  optimize: z.strictObject({
    ...selected,
    service,
    times: z
      .string()
      .max(180)
      .trim()
      .regex(/^\d{1,6}(?:,\s*\d{1,6}){0,19}$/)
      .optional(),
  }),
  report: z.strictObject({
    ...selected,
    operation_id: z.uuid().optional(),
    confirmed: z.boolean().optional(),
  }),
}
export type Action = keyof typeof schemas
export type Options = {
  mode?: 'service' | 'delivery' | 'financial'
  service?: string
  minutes?: number
  days?: number
  quantity?: number
  amount?: number
  times?: string
  operation_id?: string
  confirmed?: boolean
  offset?: number
  cursor?: string
}
export function parseAction(key: Action, raw: unknown) {
  const {
    context: _context,
    contextToken: _token,
    orgId: _org,
    result_url,
    ...rest
  } = schemas[key].parse(raw)
  const args: Options = rest
  const [, site, review, run, schedule] =
    /^(?:https:\/\/[a-z0-9-]+\.atlassian\.net)?\/apps\/([a-z0-9-]+)\/reviews\/([a-f0-9-]+)(?:\/runs\/([a-f0-9-]+)(?:\/reports\/[a-f0-9-]{24,64})?|\/(schedule))?\/?(?:[?#].*)?$/.exec(
      result_url,
    ) ?? []
  if (!site) throw new ReviewError('Use a Tzu review or result link.')
  if (site !== installation().installation) denied()
  const modes = new Set([args.mode])
  if (run || args.minutes || args.service || args.times) modes.add('service')
  if (args.days || args.quantity) modes.add('delivery')
  if (schedule || args.amount !== undefined) modes.add('financial')
  modes.delete(undefined)
  if (modes.size > 1 || (key === 'simulate' && args.service && !args.minutes))
    throw new ReviewError('Choose one comparison.')
  return {
    ...args,
    mode: [...modes][0],
    review: id.parse(review),
    run: id.optional().parse(run),
    url: '/apps/' + site + '/reviews/' + review,
  }
}
export type Request = ReturnType<typeof parseAction>
