import { z } from 'zod'
import { changeLimit, optimize, standardDeadlines } from '@/engine/optimize'
import { restoreCoverage, scenariosFor } from '@/engine/options'
import { replay } from '@/engine/replay'
import { maximumDeadline } from '@/engine/schedule'
import type { Tally } from '@/engine/types'
import { deliveryContext } from '@/investigation/run'
import { reviewFilter, serviceSelection } from '@/privacy/agent'
import { requireRun } from '@/results/runs'
import { access, installation } from '@/server/access'
import { denied, ReviewError } from '@/server/errors'
import { transfer } from '@/server/transfer'
import { id } from '@/server/validation'
import { onlyRun } from '@/storage/reviews'

const common = {
  result_url: z.string().trim().max(2048),
  cursor: z.uuid().optional(),
  // Forge supplies these separately from the trusted invocation principal.
  context: z.unknown().optional(),
  contextToken: z.unknown().optional(),
  orgId: z.unknown().optional(),
}
const service = z.string().trim().min(1).max(100).optional()
const schemas = {
  scope: z.strictObject(common),
  compare: z.strictObject({ ...common, service, minutes: z.int().positive().max(525600) }),
  deadlines: z.strictObject({
    ...common,
    service,
    times: z
      .string()
      .max(180)
      .trim()
      .regex(/^\d{1,6}(?:,\s*\d{1,6}){0,19}$/)
      .optional(),
  }),
}

function selection(link: string) {
  // Parse a reference, never fetch it. Bind it to this installation even for a relative link.
  const [, site, review, run] =
    /^(?:https:\/\/[a-z0-9-]+\.atlassian\.net)?\/apps\/([a-z0-9-]+)\/reviews\/([a-f0-9-]+)(?:\/runs\/([a-f0-9-]+))?\/?(?:[?#].*)?$/.exec(
      link,
    ) ?? []
  if (!site) throw new ReviewError('Use a saved Tzu service result link.')
  if (site !== installation().installation) denied()
  return {
    review: id.parse(review),
    run: id.optional().parse(run),
    url: '/apps/' + site + '/reviews/' + review,
  }
}

function counts({
  month,
  covered,
  met,
  missed,
  pending,
  unknown,
  scope,
  excluded,
  passed,
  provisional,
}: Tally) {
  return {
    month,
    covered,
    met,
    missed,
    pending,
    unknown,
    unknownScope: scope,
    excluded,
    passed,
    provisional,
  }
}

function tool(key: keyof typeof schemas) {
  return async (input: unknown, context: { principal?: { accountId?: string } }) => {
    try {
      const actor = context?.principal?.accountId
      if (!actor) denied()
      const args: z.infer<typeof schemas.scope> & {
        service?: string
        minutes?: number
        times?: string
      } = schemas[key].parse(input)
      const link = selection(args.result_url)
      const { review } = link
      const run = link.run ?? (await onlyRun(review, actor))
      if (!run && key === 'scope' && !args.cursor) {
        const assessment = await deliveryContext(actor, review)
        if (assessment) return { ...assessment, url: link.url }
      }
      if (!run)
        return { status: 'needs_input', next_step: 'Choose a saved result in Tzu.', url: link.url }
      const url = link.url + '/runs/' + run
      const { service: selected, minutes } = args
      const times = args.times?.split(',').map(Number)
      const result = await transfer(
        actor,
        'mcp:' + key,
        { review, run, selected, minutes, times },
        args.cursor,
        async () => (await access(review, actor)).review.owner,
        async () => {
          const { analysis } = await requireRun(actor, { review, run })
          const { snapshot, scenarios } = analysis
          const { proposal, baseline } = scenariosFor(scenarios)
          const terms = key === 'deadlines' ? restoreCoverage(proposal, baseline) : proposal
          const info = {
            url,
            from: snapshot.from,
            through: snapshot.through,
            zone: snapshot.zone,
            cutoff: snapshot.cutoff,
            observed: snapshot.tickets.length,
            gapCount: snapshot.gaps.length,
            metric: terms.metric ?? 'first-reply',
            targetPercent: terms.target / 100,
            clock: terms.calendar ? 'business hours' : '24/7',
            limitation: 'Historical requests only. A provisional month cannot confirm a pass.',
          }
          const covered = terms.limits.filter((l) => l.minutes !== null)
          const filter = reviewFilter(review)
          if (key === 'scope')
            return {
              ...info,
              services: terms.limits.map(({ service, minutes }) => ({
                service: filter.mask(service),
                minutes,
              })),
              monthly: replay(snapshot, terms).monthly.map(counts),
            }
          const requested = serviceSelection(
            filter,
            covered.map((l) => l.service),
            selected,
          )
          const choice = selected
            ? covered.find((l) => l.service === requested)
            : covered.length === 1
              ? covered[0]
              : undefined
          if (!choice)
            return {
              ...info,
              status: 'needs_input',
              services: covered.map((l) => filter.mask(l.service)),
              next_step: 'Select one of the covered services.',
            }
          const cap = maximumDeadline(terms.calendar)
          if (minutes !== undefined) {
            if (minutes > cap) throw new ReviewError('Check the calendar.')
            return {
              ...info,
              service: filter.mask(choice.service),
              proposedMinutes: choice.minutes,
              testedMinutes: minutes,
              proposal: replay(snapshot, terms).monthly.map(counts),
              tested: replay(snapshot, changeLimit(terms, choice.service, minutes)).monthly.map(
                counts,
              ),
            }
          }
          if (times?.some((n) => n < 1 || n > cap)) throw new ReviewError('Check the deadlines.')
          const options = optimize(snapshot, terms, choice.service, times ?? standardDeadlines(cap))
          return {
            ...info,
            service: filter.mask(choice.service),
            coverageRestored: terms !== proposal,
            shortestPassingMinutes: options.best?.minutes ?? null,
            tested: options.tested.map(({ minutes, violations }) => ({
              minutes,
              monthsNotConfirmed: violations,
            })),
          }
        },
      )
      if (result.ok) return result.data
      if (result.code === 'continue')
        return {
          status: 'continue',
          cursor: result.cursor,
          next_step:
            'Repeat this tool with the same inputs and this cursor to finish checking access.',
        }
      return { status: 'needs_input', next_step: 'Open the saved result in Tzu.' }
    } catch (error) {
      return {
        status: error instanceof ReviewError ? error.code : 'invalid',
        next_step: 'Check the saved result link, access and deadline values in Tzu.',
      }
    }
  }
}

export const mcpScope = tool('scope')
export const mcpCompare = tool('compare')
export const mcpDeadlines = tool('deadlines')
