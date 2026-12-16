import { scenariosFor } from '@/engine/options'
import type { Snapshot, Terms } from '@/engine/types'
import type { Analysis, Progress, Source } from '@/shared/review'

// Jira labels can change while the field and option IDs stay the same.
function groups(snapshot: Snapshot) {
  const names = new Map<string, string>()
  if (snapshot.gaps.length || !snapshot.tickets.length) return
  for (const { service, serviceName, uncertainCustomer } of snapshot.tickets) {
    if (!service || uncertainCustomer) return
    const name = serviceName ?? service
    if (names.has(service) && names.get(service) !== name) return
    names.set(service, name)
  }
  return names
}

export function confirmedProposal(
  prior: Analysis | undefined,
  source: Source,
  { settings, snapshot }: Progress,
): Terms | undefined {
  if (
    !prior?.scenarios.length ||
    !settings ||
    !snapshot ||
    prior.settings.single ||
    settings.single
  )
    return
  const before = prior.settings.scope
  const after = settings.scope
  if (
    !source.digest ||
    prior.source?.page !== source.id ||
    prior.source.digest !== source.digest ||
    prior.source.version !== source.version ||
    prior.settings.passage !== settings.passage ||
    prior.settings.assumption !== settings.assumption ||
    before.project !== after.project ||
    before.customer !== after.customer ||
    before.customerField !== after.customerField ||
    before.serviceField !== after.serviceField ||
    before.zone !== after.zone
  )
    return

  const clause = source.passages.find((p) => p.id === settings.passage)
  if (clause?.state !== 'candidate' || !clause.minutes || clause.blocked) return
  const { proposal } = scenariosFor(prior.scenarios)
  if (
    proposal.metric !== clause.metric ||
    (settings.resolutionOnly && !proposal.metric) ||
    !!proposal.calendar !== !!clause.workHours ||
    proposal.target !== clause.target ||
    proposal.limits.some((l) => l.minutes !== clause.minutes)
  )
    return
  const old = groups(prior.snapshot)
  const current = groups(snapshot)
  if (!old || !current || old.size !== current.size || current.size !== proposal.limits.length)
    return
  if (
    proposal.limits.some(
      ({ service }) => !old.has(service) || old.get(service) !== current.get(service),
    )
  )
    return

  // Only carry forward the confirmed terms. New evidence and costs belong to the new run.
  const { staffing: _, ...terms } = proposal
  return { ...terms, label: 'Proposed terms' }
}
