import { z } from 'zod'
import { changeLimit, optimize, standardDeadlines } from '@/engine/optimize'
import { extraCost, monthlyCost, restoreCoverage, scenariosFor, suggest } from '@/engine/options'
import { compare, replay } from '@/engine/replay'
import { maximumDeadline } from '@/engine/schedule'
import { deliveryContext } from '@/investigation/run'
import { reviewFilter, serviceSelection } from '@/privacy/agent'
import { report } from '@/reports/revisions'
import { requireRun } from '@/results/runs'
import { access, installation } from '@/server/access'
import { denied, ReviewError } from '@/server/errors'
import { transfer } from '@/server/transfer'
import { id } from '@/server/validation'
import type { Suggestion } from '@/shared/review'
import { recordActivity } from '@/storage/audit'
import { onlyRun } from '@/storage/reviews'

const payload = z
  .object({
    review_id: id,
    run_id: id.optional(),
    service: z.string().min(1).max(100).optional(),
    operation_id: id.optional(),
    minutes: z.int().min(1).max(525600).optional(),
    times: z
      .string()
      .trim()
      .regex(/^\d{1,6}(?:,\s*\d{1,6}){0,19}$/)
      .max(180)
      .optional(),
    offset: z.int().min(0).max(499).optional(),
    cursor: z.string().uuid().optional(),
    context: z.unknown().optional(),
    contextToken: z.unknown().optional(),
    orgId: z.unknown().optional(),
  })
  .strict()
export function rovo(tool: Suggestion['tool']) {
  return async (raw: unknown, context: { principal?: { accountId?: string } }) => {
    try {
      const actor = context?.principal?.accountId
      if (!actor) denied()
      const { context: _, contextToken: _token, orgId: _org, cursor, ...args } = payload.parse(raw)
      if (!args.run_id && tool !== 'read_contract' && tool !== 'generate_report')
        args.run_id = await onlyRun(args.review_id, actor)
      const envelope = await transfer(
        actor,
        'rovo:' + tool,
        { ...args, review: args.review_id },
        cursor,
        async (review) => (await access(review, actor)).review.owner,
        async () => {
          const review = args.review_id
          const { source } = await access(review, actor)
          const filter = reviewFilter(review, source.passages)
          const url = `/apps/${installation().installation}/reviews/${review}`
          if (tool === 'read_contract')
            return {
              version: source.version,
              total: source.passages.length,
              next_offset:
                (args.offset ?? 0) + 5 < source.passages.length ? (args.offset ?? 0) + 5 : null,
              passages: source.passages
                .slice(args.offset ?? 0, (args.offset ?? 0) + 5)
                .map((p) => ({
                  id: p.id,
                  location: filter.mask(p.location),
                  text: p.blocked ? 'Embedded content requires review.' : filter.mask(p.text),
                  status: p.state,
                  minutes: p.minutes,
                  businessDays: p.businessDays,
                  metric: p.state === 'candidate' ? (p.metric ?? 'first-reply') : undefined,
                  requiresWorkSchedule: !!p.workHours,
                  target: p.target,
                })),
              url,
            }
          const run = args.run_id
          if (!run && tool === 'gather_context') {
            const assessment = await deliveryContext(actor, review)
            if (assessment) return { ...assessment, url }
          }
          if (!run) return { status: 'needs_input', next_step: 'Choose a saved run in Tzu.', url }
          const link = `${url}/runs/${run}`
          if (tool === 'generate_report') {
            if (!args.operation_id)
              return {
                url: link,
                status: 'needs_input',
                next_step: 'Confirm the request and supply an operation ID.',
              }
            const input = {
              review,
              run,
              operation: args.operation_id,
              settings: {
                audience: 'Negotiation' as const,
                charts: true,
                detailed: false,
                evidence: false,
              },
            }
            const saved = await report(actor, input)
            await recordActivity(actor, 'report', input, saved)
            return { id: saved.id, revision: saved.revision, url: `${link}/reports/${saved.id}` }
          }
          const ready = await requireRun(actor, { review, run })
          const { snapshot, scenarios } = ready.analysis
          const baseline = ready.results[0]
          const { proposal, baseline: current } = scenariosFor(scenarios)
          const terms = restoreCoverage(proposal, current)
          if (!baseline || !terms) denied()
          const base = {
            url: link,
            cutoff: snapshot.cutoff,
            gaps: snapshot.gaps.map(filter.mask),
            observed: snapshot.tickets.length,
            limitation: 'Observed requests only. Historical replay, no future guarantee.',
          }
          if (tool === 'gather_context')
            return {
              ...base,
              from: snapshot.from,
              through: snapshot.through,
              zone: snapshot.zone,
              services: terms.limits.map((x) => filter.mask(x.service)),
              metric: terms.metric ?? 'first-reply',
              calendar: terms.calendar ?? '24/7',
              targetPercent: terms.target / 100,
            }
          const cap = maximumDeadline(terms.calendar)
          if (tool === 'simulate') {
            const results = [...ready.results]
            const covered = proposal.limits.filter((l) => l.minutes !== null)
            const service = args.service
              ? serviceSelection(
                  filter,
                  proposal.limits.map((l) => l.service),
                  args.service,
                )
              : covered.length === 1
                ? covered[0]?.service
                : undefined
            if (args.minutes !== undefined || args.service) {
              if (
                !args.minutes ||
                args.minutes > cap ||
                !service ||
                !proposal.limits.some((l) => l.service === service)
              )
                return {
                  ...base,
                  status: 'needs_input',
                  services: proposal.limits.map((l) => filter.mask(l.service)),
                  next_step: 'Supply a listed service and a valid deadline in minutes.',
                }
              results.push(
                replay(snapshot, {
                  ...changeLimit(proposal, service, args.minutes),
                  label: 'What if',
                }),
              )
            }
            return {
              ...base,
              tested:
                args.minutes && service
                  ? { service: filter.mask(service), minutes: args.minutes }
                  : undefined,
              monthly: results.map(({ terms: t, monthly }) => ({
                name: filter.mask(t.label),
                months: monthly,
                metric: t.metric ?? 'first-reply',
                targetPercent: t.target / 100,
                ...(t.staffing
                  ? {
                      ...(t.staffing.base === undefined
                        ? { extraCoverageCostOnly: extraCost(t.staffing) }
                        : { estimatedMonthlyCost: monthlyCost(t.staffing) }),
                      currency: t.staffing.currency,
                    }
                  : {}),
              })),
              changes: results.slice(1).map((r) => {
                const c = compare(baseline, r)
                return { entered: c.entered.length, left: c.left.length, common: c.common }
              }),
            }
          }
          if (tool === 'optimize') {
            const covered = terms.limits.filter((l) => l.minutes !== null)
            const service = args.service
              ? serviceSelection(
                  filter,
                  covered.map((l) => l.service),
                  args.service,
                )
              : covered.length === 1
                ? covered[0]?.service
                : undefined
            if (!service || !covered.some((l) => l.service === service))
              return {
                ...base,
                status: 'needs_input',
                services: covered.map((l) => filter.mask(l.service)),
                next_step: 'Select a covered service from the review.',
              }
            const allowed =
              args.times?.split(',').map(Number) ?? (args.minutes ? [args.minutes] : undefined)
            if (allowed?.some((t) => t < 1 || t > cap))
              return {
                ...base,
                status: 'invalid',
                next_step: 'Choose deadlines within the contract calendar.',
              }
            const options = allowed ?? standardDeadlines(cap)
            const result = optimize(snapshot, terms, service, options)
            return {
              ...base,
              service: filter.mask(service),
              metric: terms.metric ?? 'first-reply',
              coverageRestored: terms !== proposal,
              best: result.best && {
                minutes: result.best.minutes,
                worst: result.best.worst,
                margin: result.best.margin,
              },
              combined:
                result.best || allowed
                  ? undefined
                  : suggest(snapshot, terms)?.limits.map((l) => ({
                      ...l,
                      service: filter.mask(l.service),
                    })),
              options: result.tested.map((t) => ({ minutes: t.minutes, failed: t.violations })),
            }
          }
          denied()
        },
      )
      if (envelope.ok) return envelope.data
      if (envelope.code === 'continue')
        return {
          status: 'continue',
          cursor: envelope.cursor,
          next_step:
            'Repeat this action with the same inputs and this cursor to finish checking access.',
        }
      return { status: 'needs_input', next_step: 'Open the full review in Tzu.' }
    } catch (error) {
      return {
        status: error instanceof ReviewError ? error.code : 'invalid',
        next_step: 'Open an authorised Tzu review and check the selection.',
      }
    }
  }
}
