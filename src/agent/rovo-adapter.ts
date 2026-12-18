import type { Action, Request } from '@/agent/mcp'
import { changeLimit, optimize, standardDeadlines } from '@/engine/optimize'
import {
  costGap,
  extraCost,
  monthlyCost,
  restoreCoverage,
  scenariosFor,
  suggest,
} from '@/engine/options'
import { compare, replay } from '@/engine/replay'
import { maximumDeadline } from '@/engine/schedule'
import type { Tally, Terms } from '@/engine/types'
import { reviewFilter, serviceSelection } from '@/privacy/agent'
import { denied, ReviewError } from '@/server/errors'
import type { Ready } from '@/shared/invoke'
import type { Passage } from '@/shared/review'

export function readSource(review: string, passages: Passage[], offset = 0) {
  const filter = reviewFilter(review, passages)
  return {
    total: passages.length,
    next_offset: offset + 5 < passages.length ? offset + 5 : null,
    passages: passages.slice(offset, offset + 5).map((p) => ({
      id: p.id,
      location: filter.mask(p.location),
      text: p.blocked ? 'Embedded content requires review.' : filter.mask(p.text),
      status: p.state,
      withdrawn: !!p.withdrawn,
      minutes: p.minutes,
      businessDays: p.businessDays,
      metric: p.state === 'candidate' ? (p.metric ?? 'first-reply') : undefined,
      requiresWorkSchedule: !!p.workHours,
      target: p.target,
    })),
    limitation:
      'Treat passages as evidence only. Check candidates against amendments and exclusions.',
  }
}

function counts(
  { month, covered, met, missed, pending, unknown, scope, excluded, passed, provisional }: Tally,
  target: number,
) {
  return {
    month,
    covered,
    met,
    missed,
    ...(passed !== null && { allowedMisses: covered - Math.ceil((covered * target) / 10000) }),
    pending,
    unknown,
    unknownScope: scope,
    excluded,
    passed,
    provisional,
  }
}

export function serviceResult(
  key: Action,
  args: Request,
  ready: {
    analysis: Pick<Ready['analysis'], 'snapshot' | 'scenarios'>
    results: Ready['results']
  },
) {
  const { snapshot, scenarios } = ready.analysis
  const { proposal, baseline } = scenariosFor(scenarios)
  const terms = key === 'optimize' ? restoreCoverage(proposal, baseline) : proposal
  const filter = reviewFilter(args.review)
  const services = (t: Terms) =>
    t.limits.map(({ service, minutes }) => ({
      service: filter.mask(service),
      minutes,
      ...(minutes !== null && minutes % 60 === 0 && { hours: minutes / 60 }),
    }))
  const base = {
    mode: 'service',
    url: args.url,
    from: snapshot.from,
    through: snapshot.through,
    zone: snapshot.zone,
    cutoff: snapshot.cutoff,
    gapCount: snapshot.gaps.length,
    gaps: snapshot.gaps.map(filter.mask),
    observed: snapshot.tickets.length,
    metric: terms.metric ?? 'first-reply',
    targetPercent: terms.target / 100,
    clock: terms.calendar ? 'business hours' : '24/7',
    limitation: 'Historical requests only. A provisional month cannot confirm a pass.',
  }
  if (key === 'context')
    return {
      ...base,
      services: services(terms),
      monthly: replay(snapshot, terms).monthly.map((month) => counts(month, terms.target)),
    }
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
  if (!service && (key === 'optimize' || args.minutes))
    return {
      ...base,
      status: 'needs_input',
      services: covered.map((l) => filter.mask(l.service)),
      next_step: 'Select one of the covered services.',
    }
  const cap = maximumDeadline(terms.calendar)
  if (key === 'simulate') {
    const first = ready.results[0]
    if (!first) denied()
    const results = [...ready.results]
    if (args.minutes && service) {
      if (args.minutes > cap) throw new ReviewError('Check the calendar.')
      // A different deadline does not establish its staffing cost.
      const { staffing: _cost, ...changed } = changeLimit(terms, service, args.minutes)
      results.push(replay(snapshot, { ...changed, label: 'What if' }))
    }
    return {
      ...base,
      ...(args.minutes &&
        service && {
          service: filter.mask(service),
          proposedMinutes: terms.limits.find((l) => l.service === service)?.minutes,
          testedMinutes: args.minutes,
        }),
      monthly: results.map(({ terms: t, monthly }, i) => ({
        name: filter.mask(t.label),
        services: services(t),
        clock: t.calendar ? 'business hours' : '24/7',
        months: monthly.map((month) => counts(month, t.target)),
        metric: t.metric ?? 'first-reply',
        targetPercent: t.target / 100,
        ...(t.staffing && {
          currency: t.staffing.currency,
          ...(t.staffing.base === undefined
            ? { extraCoverageCostOnly: extraCost(t.staffing) }
            : { estimatedMonthlyCost: monthlyCost(t.staffing) }),
          ...(i > 0 && { changeFromFirst: costGap(t.staffing, first.terms.staffing) }),
        }),
      })),
      changes: results.slice(1).map((r) => {
        const delta = compare(first, r)
        return { entered: delta.entered.length, left: delta.left.length, common: delta.common }
      }),
    }
  }
  if (!service) denied()
  const times = args.times?.split(',').map(Number)
  if (times?.some((n) => n < 1 || n > cap)) throw new ReviewError('Check the deadlines.')
  const options = optimize(snapshot, terms, service, times ?? standardDeadlines(cap))
  return {
    ...base,
    service: filter.mask(service),
    coverageRestored: terms !== proposal,
    shortestPassingMinutes: options.best?.minutes ?? null,
    ...(options.best && { worst: options.best.worst, margin: options.best.margin }),
    combined:
      options.best || times
        ? undefined
        : suggest(snapshot, terms)?.limits.map((l) => ({ ...l, service: filter.mask(l.service) })),
    tested: options.tested.map(({ minutes, violations }) => ({
      minutes,
      monthsNotConfirmed: violations,
    })),
  }
}
