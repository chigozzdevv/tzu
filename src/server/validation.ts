import { z } from 'zod'
import { monthStart, months } from '@/engine/clock'
import { maximumDeadline, validCalendar } from '@/engine/schedule'
import { enrollment, plan, policy, shift } from '@/server/portfolio'
import type { Input, Method } from '@/shared/invoke'
import { publicKey } from '@/shared/operations'

export const id = z.string().regex(/^[a-f0-9-]{24,64}$/)
const ref = { review: id }
const run = { ...ref, run: id }
const page = z.string().regex(/^\d{1,32}$/)
const label = z.string().trim().min(1).max(100)
const field = z.string().regex(/^customfield_\d+$/)
const account = z.string().regex(/^[a-zA-Z0-9:_-]{1,128}$/)
const month = z.string().regex(/^20\d\d-(0[1-9]|1[0-2])$/)
const project = z.string().regex(/^[A-Z][A-Z0-9_]{0,30}$/)
const scope = z
  .strictObject({
    project,
    customerField: z.union([z.literal('project'), field]),
    customer: label,
    organization: page.optional(),
    serviceField: z.union([z.literal('requestType'), z.literal('priority'), field]),
    support: z.array(account).max(50),
    bots: z.array(account).max(50),
    from: month,
    through: month,
    zone: label,
  })
  .refine((value) => {
    try {
      if (value.organization && value.customerField === 'project') return false
      months(value.from, value.through)
      return (
        Number.isFinite(monthStart(value.from, value.zone)) &&
        !value.support.some((a) => value.bots.includes(a))
      )
    } catch {
      return false
    }
  })
const ticketKey = z.string().regex(/^[A-Z][A-Z0-9_]{0,30}-\d+$/)
const settings = z
  .strictObject({
    scope,
    resolutionOnly: z.literal(true).optional(),
    effective: id.optional(),
    passage: label,
    assumption: z.string().trim().min(1).max(1200),
    single: ticketKey.optional(),
  })
  .refine(({ scope, resolutionOnly }) =>
    resolutionOnly ? !scope.support.length && !scope.bots.length : scope.support.length > 0,
  )
export const date = z.iso.date()
const amount = z.number().min(0).max(1e10)
export const staffing = z
  .strictObject({
    currency: z.string().regex(/^[A-Z]{3}$/),
    base: amount.optional(),
    hourly: amount,
    hours: amount,
    pool: label.optional(),
    capacity: amount.optional(),
  })
  .refine((s) => s.capacity === undefined || !!s.pool)
export const scenario = z
  .strictObject({
    label,
    metric: z.literal('resolution').optional(),
    calendar: z
      .strictObject({
        start: z.int().min(0).max(1439),
        end: z.int().min(1).max(1440),
        holidays: z.array(date).max(100),
        days: z.array(z.int().min(1).max(7)).min(1).max(7).optional(),
        pause: z.strictObject({ start: z.int(), end: z.int() }).optional(),
      })
      .optional(),
    staffing: staffing.optional(),
    limits: z
      .array(z.strictObject({ service: label, minutes: z.int().min(1).max(525600).nullable() }))
      .min(1),
    target: z.int().min(0).max(10000),
  })
  .refine(
    (t) =>
      (!t.calendar ||
        (t.calendar.start < t.calendar.end &&
          validCalendar(t.calendar) &&
          t.limits.every((l) => !l.minutes || l.minutes <= maximumDeadline(t.calendar)))) &&
      t.limits.some((l) => l.minutes !== null) &&
      new Set(t.limits.map((l) => l.service)).size === t.limits.length,
  )
const roster = z
  .strictObject({
    goal: z.int().min(1).max(100),
    shifts: z.array(shift).min(1).max(12),
    extra: shift.refine((s) => s.people <= 10).optional(),
    closed: z.array(date).max(100),
    handling: z
      .array(
        z.strictObject({
          service: label,
          minutes: z.number().positive().max(43200).optional(),
          backlog: z.int().min(0).max(100000).optional(),
        }),
      )
      .min(1)
      .max(500),
  })
  .refine(
    (p) =>
      p.handling.length === new Set(p.handling.map((h) => h.service)).size &&
      new Set(p.closed).size === p.closed.length,
  )
export const reportSettings = z.strictObject({
  audience: z.enum(['Negotiation', 'Executive', 'Operations']),
  charts: z.boolean(),
  evidence: z.boolean(),
  detailed: z.boolean(),
})
export const schemas = {
  investigate: z.strictObject({
    ...ref,
    inquiry: id,
    confirmed: z.boolean().optional(),
    preview: z.boolean().optional(),
    project: project.optional(),
    type: page.optional(),
    days: z.int().positive().max(3650).optional(),
    quantity: z.int().positive().max(100000).optional(),
  }),
  recordDelivery: z.strictObject({
    ...ref,
    inquiry: id,
    stamp: id,
    revision: z.int().nonnegative(),
    offer: z
      .strictObject({
        quantity: z.int().positive().max(100000),
        days: z.int().positive().max(3650),
      })
      .optional(),
    choice: z.enum(['approve', 'revise', 'defer']).optional(),
    reason: z.string().trim().max(1200),
    notify: z.boolean(),
  }),
  savedDelivery: z.strictObject({ ...ref, id }),
  confirmDelivery: z.strictObject({
    ...ref,
    id,
    enrollment,
    scope: z
      .strictObject({
        kind: z.enum(['project', 'new', 'keys', 'label', 'epic']),
        value: z.string().trim().max(2400),
      })
      .optional(),
  }),
  deliveryProgress: z.strictObject(ref),
  deliveryReport: z.strictObject({
    ...ref,
    selection: id.optional(),
    inquiry: id,
    stamp: id,
    revision: z.int().nonnegative(),
    settings: reportSettings,
    operation: id,
    save: z.boolean(),
    record: id.optional(),
  }),
  interpret: z.strictObject({ ...ref, offset: z.int().min(0).max(1000) }),
  match: z.strictObject({
    ...ref,
    snapshot: id,
    metric: z.enum(['reply', 'resolution']).optional(),
  }),
  forecast: z.strictObject({ ...run, plan: roster, offer: scenario.optional() }),
  projection: z.strictObject({ ...run, id }),
  analyze: z.strictObject(run),
  linkReview: z.strictObject({
    ...ref,
    kind: z.enum(['obligation', 'amendment']),
    operation: id,
    digest: id,
    version: z.int().positive(),
    text: z.string().trim().min(1).max(120000).optional(),
  }),
  capacity: z.strictObject({ ...ref, pool: label }),
  welcome: z.strictObject({ cursor: z.string().min(1).max(4096).optional() }),
  alerts: z.strictObject({ ...ref, watch: id, policy }),
  readFeed: z.strictObject(ref),
  changeFeed: z.strictObject({
    ...ref,
    previous: z.uuid().nullable(),
    connect: z.strictObject({ team: z.string().trim().min(1).max(100), publicKey }).optional(),
  }),
  actuals: z.strictObject({ ...ref, watch: id, revision: z.int().positive().optional() }),
  recordActuals: z.strictObject({
    ...ref,
    watch: id,
    revision: z.int().nonnegative(),
    records: z
      .array(
        z.union([
          z.strictObject({ item: label, completed: date, reference: label }),
          z.strictObject({
            month,
            currency: z.string().regex(/^[A-Z]{3}$/),
            hours: amount,
            cost: amount,
            reference: label,
          }),
        ]),
      )
      .min(1)
      .max(36),
  }),
  alertDetails: z.strictObject(ref),
  readAlerts: z.strictObject({ ...ref, ids: z.array(id).min(1).max(100) }),
  saveStatement: z.strictObject({
    ...ref,
    month,
    snapshot: id,
    settings: reportSettings,
    operation: id,
  }),
  statements: z.strictObject({ ...ref, month }),
  statement: z.strictObject({ ...ref, month, report: id }),
  live: z.strictObject(ref),
  refresh: z.strictObject(ref),
  plan: z.strictObject({
    ...ref,
    plan,
    revision: z.int().nonnegative(),
    choice: z.enum(['approve', 'defer', 'revise']).optional(),
    reason: z.string().trim().max(500),
    notify: z.boolean(),
  }),
  confirmPlan: z.strictObject({ ...ref, id, enrollment }),
  find: z.strictObject({ query: z.string().trim().max(120) }),
  intake: z
    .strictObject({
      documents: z
        .array(
          z.strictObject({
            title: z.string().trim().min(1).max(180),
            text: z.string().trim().min(1).max(120000),
            kind: z.enum(['file', 'text']),
          }),
        )
        .min(1)
        .max(6),
      page: z.strictObject({ id: page, version: z.int().positive() }).optional(),
    })
    .refine((d) => d.documents.reduce((n, entry) => n + entry.text.length, 0) <= 120000),
  projects: z.strictObject(ref),
  organizations: z.strictObject({ ...ref, project }),
  authors: z.strictObject({ ...ref, project }),
  examples: z.strictObject({ ...ref, project: project.optional() }),
  probe: z.strictObject({ ...ref, key: ticketKey }),
  preview: z.strictObject({ page }),
  create: z.strictObject({ page, version: z.int().positive() }),
  audit: z.strictObject(ref),
  updatedPage: z.strictObject({ ...ref, version: z.int().positive(), digest: id }),
  open: z.strictObject({ ...ref, history: z.boolean().optional() }),
  start: z.strictObject({ ...ref, settings }),
  resume: z.strictObject({ ...ref, collection: id }),
  recover: z.strictObject(run),
  correct: z.strictObject({
    ...ref,
    run: id.optional(),
    snapshot: id,
    ticket: z.string().regex(/^\d+$/),
    event: z.string().min(1).max(128).optional(),
    reason: z.string().trim().min(4).max(400),
    reference: z.string().trim().min(2).max(140),
  }),
  save: z.strictObject({
    ...ref,
    snapshot: id,
    scenarios: z
      .array(scenario)
      .min(1)
      .max(5)
      .refine((rows) => new Set(rows.map((t) => t.label)).size === rows.length),
  }),
  result: z.strictObject({ ...run, report: id.optional() }),
  decide: z.strictObject({
    ...run,
    selected: z.int().min(0).max(4),
    reason: z.string().trim().max(500),
    notify: z.boolean().optional(),
    enrollment: enrollment.optional(),
    follow: z.strictObject({ id: id.optional() }).optional(),
    status: z.enum(['revise', 'defer', 'approve', 'active']),
    revision: z.int().nonnegative(),
  }),
  report: z.strictObject({
    ...run,
    settings: reportSettings,
    decision: z.int().nonnegative().optional(),
    forecast: id.optional(),
    operation: id,
  }),
  export: z.strictObject({ ...ref, report: id }),
  readers: z.strictObject(ref),
  invite: z.strictObject({
    ...ref,
    account,
    remove: z.boolean(),
    grants: z
      .array(z.enum(['contract', 'evidence', 'finance', 'decisions']))
      .min(1)
      .max(4)
      .optional(),
  }),
  chat: z.strictObject({ ...ref, prompt: z.string().trim().min(1).max(500), run: id.optional() }),
  remove: z.strictObject(ref),
} satisfies { [K in Method]: z.ZodType<Input<K>> }
