import { z } from 'zod'
import { enabled, problem, reason, sentence, Unavailable } from '@/agent/model'
import { bindTime, hasConditions, reconcile, withdrawnWording } from '@/clauses/bind'
import { bindWork } from '@/clauses/work'
import { serviceProjects } from '@/integrations/jira/projects'
import { planWork } from '@/investigation/plan'
import { access, installation, verifyTickets } from '@/server/access'
import { denied, ReviewError } from '@/server/errors'
import type { Mapping, PageReading, Project, Reading } from '@/shared/insights'
import { units } from '@/shared/investigation'
import type { Evidence, Input } from '@/shared/invoke'
import type { Passage } from '@/shared/review'
import { getBlob, keyFor } from '@/storage/records'
import { serviceName } from '@/ui/format'

const short = z.string().trim().min(1).max(100)
const obligation = z.strictObject({
  passage: short,
  quote: z.string().trim().min(4).max(500),
  kind: z.enum(['reply', 'resolution', 'lease', 'delivery', 'other']),
  subject: short,
  question: sentence.optional(),
  minutes: z.int().positive().max(525600).optional(),
  target: z.int().min(0).max(10000).optional(),
  working: z.boolean().optional(),
  currency: z
    .string()
    .regex(/^[A-Z]{3}$/)
    .optional(),
  amount: z.number().nonnegative().max(1e10).optional(),
  charge: z.number().nonnegative().max(1e10).optional(),
  due: z.iso.date().optional(),
  months: z.int().positive().max(600).optional(),
  work: z
    .strictObject({
      unit: z.enum(units),
      chart: z.enum(['bars', 'trend', 'cumulative', 'table']).optional(),
      quantity: z.int().positive().max(100000).optional(),
      days: z.int().positive().max(3650).optional(),
      project: z
        .string()
        .regex(/^[A-Z][A-Z0-9_]{0,30}$/)
        .optional(),
      code: z.boolean().optional(),
      planTitle: short.optional(),
    })
    .optional(),
})
const reading = z.strictObject({
  summary: sentence,
  terms: z.array(obligation).max(18),
  customer: short.optional(),
  project: short.optional(),
  projectScope: sentence.optional(),
})
function text(s: string) {
  return s.replace(/\s+/g, ' ').trim().toLowerCase()
}
export function grounded(value: Reading, passages: Passage[], projects: Project[]): Reading {
  const available = passages.filter((p) => !p.blocked && !p.withdrawn && !withdrawnWording(p.text))
  const source = available.map((p) => text(p.text)).join(' ')
  const terms = value.terms
    .map((t) => {
      const p = passages.find((p) => p.id === t.passage)
      if (
        !p ||
        p.blocked ||
        !text(p.text).includes(text(t.quote)) ||
        t.quote === 'Embedded content requires review.'
      )
        throw new Unavailable('An AI citation did not match the document. Check the wording.')
      const quote = text(t.quote).replace(/(\d),(?=\d{3})/g, '$1')
      const nums = Array.from(quote.matchAll(/\d+(?:\.\d+)?/g), (m) => Number(m[0]))
      const verified = { ...t }
      if (verified.question)
        verified.question = verified.question.replace(
          /^p\d+(?= (?:says|states|mentions|defines|requires|specifies|describes)\b)/,
          'The contract',
        )
      for (const key of ['amount', 'charge', 'months'] as const)
        if (t[key] !== undefined && !nums.includes(t[key])) delete verified[key]
      if (t.due && !quote.includes(t.due)) {
        const d = new Date(t.due + 'T12:00:00Z')
        const pattern = (locale: string) =>
          d
            .toLocaleDateString(locale, {
              day: 'numeric',
              month: 'long',
              year: 'numeric',
              timeZone: 'UTC',
            })
            .toLowerCase()
        if (!quote.includes(pattern('en-GB')) && !quote.includes(pattern('en-US')))
          delete verified.due
      }
      if (t.currency && !quote.includes(t.currency.toLowerCase())) delete verified.currency
      if (t.kind === 'lease' || t.kind === 'delivery') {
        const figures = [
          ...quote.matchAll(/(?:usd|gbp|eur|ngn|cad|aud|inr|zar|[$£€₦])\s*([\d.]+)/gi),
        ].map((m) => Number(m[1]))
        if (t.amount !== undefined && (!figures.includes(t.amount) || figures.length !== 1)) {
          delete verified.amount
          verified.question = 'Confirm the amount and any separate charges.'
        }
        if (t.charge !== undefined) {
          const fees = quote.matchAll(
            /\b(?:charge|fee)\b[^0-9]{0,20}(\d+(?:\.\d+)?)(?!\d|[.,]\d|\s*%)/gi,
          )
          if (![...fees].some((match) => Number(match[1]) === t.charge)) delete verified.charge
        }
        if (t.months !== undefined && !new RegExp('\\b' + t.months + '\\s+months?\\b').test(quote))
          delete verified.months
      }
      return bindWork(bindTime(verified, p.text), p.text)
    })
    .filter((t) => available.some((p) => p.id === t.passage))
  // A model suggestion alone cannot establish project access or scope.
  const keys = new Set(available.flatMap((p) => p.text.match(/\b[A-Z][A-Z0-9_]{0,30}\b/g) ?? []))
  const named = projects.filter((p) => keys.has(p.key))
  const project =
    named.length === 1 && (!value.project || named[0]?.key === value.project)
      ? named[0]?.key
      : undefined
  const scope = value.projectScope
  // A project match alone never broadens the customer filter to every request.
  const all =
    scope &&
    project &&
    available.some(
      (p) =>
        text(p.text) === text(scope) &&
        !hasConditions(p.text) &&
        new RegExp(
          '\\b(?:all|every) (?:service )?requests? (?:in|from) (?:the )?(?:jira )?(?:project )?' +
            project +
            '(?:\\s+project)?[.!]?$',
          'i',
        ).test(scope),
    )
  return {
    summary:
      terms.length !== value.terms.length ? 'Withdrawn wording was left out.' : value.summary,
    terms: reconcile(terms),
    ...(value.customer && source.includes(text(value.customer))
      ? { customer: value.customer }
      : {}),
    ...(project && { project }),
    ...(all && { projectScope: scope }),
  }
}

export async function interpretSource(
  actor: string,
  { review, offset }: Input<'interpret'>,
): Promise<PageReading> {
  const { source, review: ref } = await access(review, actor, true)
  let projects: Project[] = []
  if (!enabled()) return { projects, problem: 'AI is off for this workspace.' }
  const passages: Passage[] = []
  let size = 0
  for (const p of source.passages.slice(offset)) {
    const n = Buffer.byteLength(JSON.stringify(p.text)) + 50
    if (passages.length && size + n > 11900) break
    size += n
    passages.push(p)
  }
  if (!passages.length) throw new ReviewError('No contract passage found.')
  const end = offset + passages.length
  try {
    const context = source.passages.filter(
      (p, i) =>
        !p.blocked &&
        (i < offset || i >= end) &&
        (p.withdrawn ||
          hasConditions(p.text) ||
          /\b(amendment|replace[sd]?|revised|effective date)\b/i.test(p.text)),
    )
    const amendments = context.map((p) => [p.id, p.text])
    if (Buffer.byteLength(JSON.stringify(amendments)) > 6500)
      throw new Unavailable(
        'Review this section together with its applicable amendments and exclusions.',
      )
    const result = await reason({
      review,
      expires: ref.expires,
      tool: 'read_contract',
      source: source.passages,
      task: [
        'Read passages in context. Extract only explicit current or proposed obligations. Apply amendments and exceptions, including those in amendments supplied for context only. Never extract cancelled, superseded, historical, optional, disclaimed, illustrative or negated promises. If none apply, return an empty list.',
        'Quote one measurable obligation at a time from passages. Separate first public reply from resolution, lease, delivery and other commitments. Bind each clock, percentage and service to the same promise. Include qualifications verbatim. Use passage IDs only in the passage field. Minutes are whole minutes. Monthly percentages are basis points. Use working only for business hours.',
        'Plan evidence per obligation. For measurable project work use delivery and include work with its singular unit, explicit quantity, elapsed calendar days (weeks times seven) or absolute due date, and exact Jira project key if stated. Include work even if quantity or time is missing. If the clause names a Confluence delivery plan, copy its exact page title into planTitle. Use code=true for software delivery that warrants repository checks. A merged pull request is a distinct unit, never substitute it for a feature. Use other for unsupported commitments. Omit work on payments, support, and physical deliveries.',
        'For project work choose work.chart for the historical completion counts. Use bars to compare separate periods with a target, trend for changing rates, table if a chart would add nothing. Reserve cumulative for a single running total over time. Do not generate data, markup, styling or colours.',
        'Resolve details supplied anywhere in the text. Never invent amounts, dates, scope or exceptions. Ask one short question only for a material conflict or missing condition that would change the result. Do not request confirmation of facts already stated.',
        'Only suggest a project with a matching uppercase key. Supply projectScope as an exact quote only if ALL requests in that project are explicitly covered. Omit unknown optional fields. Summarize scope in one sentence.',
      ].join(' '),
      facts: {
        passages: passages.filter((p) => !p.blocked).map((p) => [p.id, p.text]),
        amendments,
      },
      schema: reading,
      validate: (value) => {
        grounded(value, passages, [])
        return value
      },
    })
    if (
      installation().jira &&
      result.terms.some((t) => t.kind === 'reply' || t.kind === 'resolution')
    )
      projects = await serviceProjects().catch(() => [])
    const verified = grounded(result, passages, projects)
    await planWork(ref, source, verified)
    return {
      projects,
      automatic: true,
      reading: verified,
      ...(end < source.passages.length ? { next: end } : {}),
    }
  } catch (error) {
    return { projects, problem: problem(error) }
  }
}

const mapping = z.strictObject({
  matches: z
    .array(
      z.strictObject({
        service: short,
        passage: short,
        minutes: z.int().positive().max(525600),
        reason: sentence,
      }),
    )
    .max(100),
  question: sentence.optional(),
})

export async function matchServices(
  actor: string,
  { review, snapshot, metric }: Input<'match'>,
): Promise<{ mapping?: Mapping; problem?: string }> {
  const { source } = await access(review, actor, true)
  const data = await getBlob<Evidence>(keyFor(review, 'evidence:' + snapshot))
  if (data.review !== review || data.snapshot.id !== snapshot) denied()
  const passage = source.passages.find((p) => p.id === data.settings.passage)
  if (!passage || passage.blocked || passage.withdrawn || withdrawnWording(passage.text)) return {}
  await verifyTickets(data.snapshot.tickets)
  const services = [
    ...new Set(data.snapshot.tickets.flatMap((t) => (t.service ? [t.service] : []))),
  ]
  const kind = metric ?? (passage.metric === 'resolution' ? 'resolution' : 'reply')
  try {
    const response = await reason({
      review,
      expires: data.expires,
      tool: 'match_services',
      source: source.passages,
      schema: mapping,
      task: 'Map only services supported by this clause to their explicit deadlines in minutes. Use each supplied Jira service ID at most once. Explain briefly. Do not guess exclusions. Ask one concise question for ambiguous scope, conflicts or missing exceptions.',
      facts: {
        passage: passage.id,
        text: passage.text,
        metric: kind,
        services: services.map((id) => ({ id, name: serviceName(id, data.snapshot) })),
      },
      validate: (candidate) => {
        const seen = new Set<string>()
        for (const row of candidate.matches) {
          if (
            seen.has(row.service) ||
            !services.includes(row.service) ||
            row.passage !== passage.id
          )
            throw new Unavailable('Check the service mapping against the clause.')
          seen.add(row.service)
          const test = grounded(
            {
              summary: 'Mapping',
              terms: [{ ...row, kind, subject: row.service, quote: passage.text }],
            },
            [passage],
            [],
          )
          if (!test.terms[0]?.minutes)
            throw new Unavailable('Check the suggested deadlines against the clause.')
        }
        return candidate
      },
    })
    return { mapping: response }
  } catch (error) {
    return { problem: problem(error) }
  }
}
