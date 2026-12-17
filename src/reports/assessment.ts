import { dateOf, dayMs, deliveryForecast, utcDay } from '@/engine/delivery'
import { deliveryReport, deliverySummary, staffingSection, unitsOf } from '@/reports/delivery'
import type { Model, Section } from '@/reports/model'
import { series } from '@/reports/series'
import type { Obligation } from '@/shared/insights'
import type { Alternative, Investigation } from '@/shared/investigation'
import { money } from '@/shared/portfolio'
import type { ReportSettings } from '@/shared/review'

export function compare(data: Investigation, offer: Alternative): Investigation {
  const evidence = data.history ?? data.series
  const result = evidence
    ? deliveryForecast(offer.quantity, offer.days, data.checked, evidence)
    : undefined
  return { ...data, ...offer, result, ...(offer.days !== data.days && { other: undefined }) }
}
export function suggestion(data: Investigation) {
  const { quantity, days, result } = data
  if (
    !quantity ||
    !days ||
    !result ||
    result.status === 'insufficient' ||
    result.status === 'consistent'
  )
    return
  let best: Alternative | undefined
  for (let length = days; length <= 60; length += 7) {
    const forecast: Investigation['result'] = compare(data, { days: length, quantity }).result
    if (!forecast || forecast.status === 'insufficient') continue
    const available: number =
      Math.min(...forecast.periods.map((p) => p.completed)) - forecast.reserved
    if (available > 0 && available > (best?.quantity ?? 0))
      best = { quantity: Math.min(quantity, available), days: length }
    if (best?.quantity === quantity) break
  }
  return best
}
export function labour(data: Investigation) {
  const { payroll, worked } = data.work ?? {}
  const hours = data.result?.estimatedHours
  if (
    !payroll ||
    !worked ||
    payroll.month !== worked.month ||
    worked.hours <= 0 ||
    hours === undefined
  )
    return
  return money((hours * payroll.cents) / worked.hours / 100, 'USD')
}
export function summary(term: Obligation, data: Investigation) {
  const { quantity, days, result } = data
  if (!term.work || !quantity || !days) return term.quote
  return (
    unitsOf(term.work.unit, quantity) +
    ' in ' +
    days +
    (days === 1 ? ' day' : ' days') +
    (result && data.project ? ' · ' + data.project.key : '')
  )
}
export function revision(term: Obligation, offer: Alternative) {
  const unit = term.work?.unit
  if (!unit) return ''
  const action = unit === 'bug' ? 'Fix' : unit === 'pull request' ? 'Merge' : 'Deliver'
  const quantity = unitsOf(unit, offer.quantity)
  const work = term.quote.toLowerCase().includes('additional')
    ? quantity.replace(' ', ' additional ')
    : quantity
  const project = term.work?.project ? ' in project ' + term.work.project : ''
  return (
    action +
    ' ' +
    work +
    project +
    ' within ' +
    offer.days +
    (offer.days === 1 ? ' calendar day.' : ' calendar days.')
  )
}
export function assessment(term: Obligation, data: Investigation, settings: ReportSettings): Model {
  const { selection: s, quantity, days, result: r } = data
  const extra = s?.offer && compare(data, s.offer)
  const negotiation = settings.audience === 'Negotiation'
  const full = r && quantity && days && term.work ? deliveryReport(term, data) : undefined
  const sections: Section[] = [{ heading: 'Contract', lines: [term.quote] }]
  for (const [label, d] of [
    ['Proposal', data],
    ['Counteroffer', extra],
  ] as const) {
    if (!d) continue
    const lines = [d === extra && s?.offer ? revision(term, s.offer) : summary(term, d)]
    if (!negotiation) {
      if (d.result && term.work) lines.push(deliverySummary(d, term.work.unit))
      else if (d.issue) lines.push(d.issue)
      if (d === extra && labour(d)) lines.push('Estimated labour cost · ' + labour(d))
    }
    sections.push({
      heading: label,
      lines,
      plot:
        !negotiation && settings.charts && d.result && d.quantity && term.work
          ? series(term.work, d.result, d.quantity, !!extra && d === extra)
          : undefined,
    })
  }
  if (!negotiation) {
    if (s?.choice)
      sections.push({
        heading: 'Decision',
        lines: [
          s.choice === 'defer'
            ? 'Deferred'
            : s.choice === 'approve'
              ? 'Proposal accepted'
              : 'Counteroffer selected',
          ...(s.reason ? [s.reason] : []),
        ],
      })
    if (full)
      sections.push(
        ...full.sections
          .slice(2)
          .filter(
            (part) =>
              term.work?.chart === 'table' ||
              settings.audience === 'Operations' ||
              part.heading !== 'Completed per period · UTC',
          ),
      )
    else {
      const staffing = staffingSection(data)
      if (staffing) sections.push(staffing)
      if (data.gaps.length) sections.push({ heading: 'Evidence gaps', lines: data.gaps })
    }
  }
  return {
    title: 'Delivery review',
    context: settings.audience + ' · ' + dateOf(data.checked),
    sections,
    warning: negotiation
      ? ''
      : (full?.warning ?? 'The comparison is incomplete. Only available terms are shown.'),
  }
}
export function deliveryEnd(term: Obligation, data: Investigation, alternative: boolean) {
  const days = alternative ? data.selection?.offer?.days : data.days
  return !alternative && term.due
    ? term.due
    : days
      ? dateOf(utcDay(Date.now()) + (days - (term.work?.unit === 'pull request' ? 0 : 1)) * dayMs)
      : undefined
}
