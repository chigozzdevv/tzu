import { z } from 'zod'
import { optimize } from '@/engine/optimize'
import { monthlyCost, restoreCoverage, scenariosFor, suggest } from '@/engine/options'
import { compare } from '@/engine/replay'
import { report } from '@/reports/revisions'
import { requireRun } from '@/results/runs'
import { access, installation } from '@/server/access'
import { denied, ReviewError } from '@/server/errors'
import { id } from '@/server/validation'
import type { Suggestion } from '@/shared/review'

const payload = z
  .object({
    review_id: id,
    run_id: id.optional(),
    service: z.string().min(1).max(100).optional(),
    operation_id: id.optional(),
    context: z.unknown().optional(),
  })
  .strict()
export function rovo(tool: Suggestion['tool']) {
  return async (raw: unknown, context: { accountId?: string }) => {
    try {
      const actor = context?.accountId
      if (!actor) denied()
      const args = payload.parse(raw)
      const review = args.review_id
      const { source } = await access(review, actor)
      const url = `/apps/${installation().installation}/reviews/${review}`
      if (tool === 'read_contract')
        return {
          version: source.version,
          passages: source.passages.slice(0, 5).map((p) => ({
            id: p.id,
            location: p.location,
            status: p.state,
            minutes: p.minutes,
            metric: p.state === 'candidate' ? (p.metric ?? 'first-reply') : undefined,
            requiresWorkSchedule: !!p.workHours,
            target: p.target,
          })),
          url,
        }
      const run = args.run_id
      if (!run) return { status: 'needs_input', next_step: 'Choose a saved run in Tzu.', url }
      const ready = await requireRun(actor, { review, run })
      const { snapshot, scenarios } = ready.analysis
      const baseline = ready.results[0]
      const { proposal, baseline: current } = scenariosFor(scenarios)
      const terms = restoreCoverage(proposal, current)
      if (!baseline || !terms) denied()
      const link = `${url}/runs/${run}`
      const base = {
        url: link,
        cutoff: snapshot.cutoff,
        gaps: snapshot.gaps,
        observed: snapshot.tickets.length,
        limitation: 'Observed requests only. Historical replay, no future guarantee.',
      }
      if (tool === 'gather_context')
        return {
          ...base,
          from: snapshot.from,
          through: snapshot.through,
          zone: snapshot.zone,
          services: terms.limits.map((x) => x.service),
          metric: terms.metric ?? 'first-reply',
          calendar: terms.calendar ?? '24/7',
          targetPercent: terms.target / 100,
        }
      if (tool === 'simulate')
        return {
          ...base,
          monthly: ready.results.map(({ terms: t, monthly }) => ({
            name: t.label,
            months: monthly,
            metric: t.metric ?? 'first-reply',
            targetPercent: t.target / 100,
            ...(t.staffing
              ? { estimatedMonthlyCost: monthlyCost(t.staffing), currency: t.staffing.currency }
              : {}),
          })),
          changes: ready.results.slice(1).map((r) => {
            const c = compare(baseline, r)
            return { entered: c.entered.length, left: c.left.length, common: c.common }
          }),
        }
      if (tool === 'optimize') {
        if (
          !args.service ||
          !terms.limits.some((l) => l.service === args.service && l.minutes !== null)
        )
          return {
            ...base,
            status: 'needs_input',
            next_step: 'Select a covered service from the review.',
          }
        const cap = terms.calendar ? (terms.calendar.end - terms.calendar.start) * 60 : 525600
        const options = [
          15, 30, 45, 60, 90, 120, 150, 180, 210, 240, 300, 360, 480, 720, 1440, 2880, 4320, 10080,
          20160, 43200,
        ].filter((n) => n <= cap)
        const result = optimize(snapshot, terms, args.service, options)
        return {
          ...base,
          metric: terms.metric ?? 'first-reply',
          coverageRestored: terms !== proposal,
          best: result.best,
          combined: result.best ? undefined : suggest(snapshot, terms)?.limits,
          options: result.tested.map((t) => ({ minutes: t.minutes, failed: t.violations })),
        }
      }
      if (!args.operation_id)
        return {
          ...base,
          status: 'needs_input',
          next_step: 'Confirm a report request and supply its operation ID.',
        }
      const saved = await report(actor, {
        review,
        run,
        operation: args.operation_id,
        settings: { audience: 'Negotiation', charts: true, detailed: false, evidence: false },
      })
      return { id: saved.id, revision: saved.revision, url: `${link}/reports/${saved.id}` }
    } catch (error) {
      return {
        status: error instanceof ReviewError ? error.code : 'invalid',
        next_step: 'Open an authorised Tzu review and check the selection.',
      }
    }
  }
}
