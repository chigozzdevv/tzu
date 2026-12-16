import { expect, it } from 'vitest'
import { passages } from '@/clauses/parse'
import { sample } from '@/samples/renewal'
import type { Analysis, Configuration, Progress, Source } from '@/shared/review'
import { confirmedProposal } from '@/web/reuse'

const source: Source = {
  id: '42',
  version: 1,
  digest: 'original',
  space: '1',
  title: 'Terms',
  passages: passages(
    '<p>Resolve at least 90% of Severity 2 service requests within 24 hours each month.</p>',
  ),
}
const settings: Configuration = {
  scope: {
    project: 'HELP',
    customer: 'Desk',
    customerField: 'project',
    serviceField: 'priority',
    support: ['agent'],
    bots: [],
    zone: sample.zone,
    from: sample.from,
    through: sample.through,
  },
  passage: 'p1',
  assumption: 'High corresponds to Severity 2.',
}
const tickets = sample.tickets.slice(0, 3).map((t) => ({ ...t, service: '2', serviceName: 'High' }))
const proposal = {
  label: 'Proposed terms',
  target: 9000,
  metric: 'resolution' as const,
  limits: [{ service: '2', minutes: 1440 }],
}
const prior: Analysis = {
  id: 'run',
  review: 'review',
  engine: '1',
  created: 1,
  settings,
  source: {
    id: 'review',
    page: source.id,
    version: source.version,
    digest: source.digest,
    expires: 10,
  },
  snapshot: { ...sample, tickets: tickets.slice(0, 2) },
  scenarios: [
    { ...proposal, label: 'Previous terms', target: 8000 },
    { ...proposal, staffing: { currency: 'USD', hours: 10, hourly: 15 } },
    { ...proposal, label: 'Counteroffer', limits: [{ service: '2', minutes: 4320 }] },
  ],
}
const fresh = { ...sample, id: 'fresh', tickets: tickets.slice(2) }
const progress: Progress = {
  collection: 'new',
  done: 1,
  total: 1,
  gaps: [],
  snapshot: fresh,
  settings: { ...settings, resolutionOnly: true, scope: { ...settings.scope, support: [] } },
}

it('reuses a verified proposal across different requests, without copying costs, baseline or offer', () => {
  expect(confirmedProposal(prior, source, progress)).toEqual(proposal)
})

it('asks again after a change to the clause, customer, clock, grouping or assumptions', () => {
  for (const change of [{ id: 'other' }, { digest: 'new' }, { version: 2 }])
    expect(confirmedProposal(prior, { ...source, ...change }, progress)).toBeUndefined()
  for (const change of [
    { project: 'OPS' },
    { customer: 'New' },
    { customerField: 'org' },
    { serviceField: 'requestType' },
    { zone: 'UTC' },
  ])
    expect(
      confirmedProposal(prior, source, {
        ...progress,
        settings: { ...settings, scope: { ...settings.scope, ...change } },
      }),
    ).toBeUndefined()
  for (const change of [{ assumption: 'Different' }, { passage: 'manual' }, { single: 'HELP-1' }])
    expect(
      confirmedProposal(prior, source, { ...progress, settings: { ...settings, ...change } }),
    ).toBeUndefined()
  for (const change of [
    { target: 9500 },
    { metric: undefined },
    { limits: [{ service: '2', minutes: 60 }] },
  ])
    expect(
      confirmedProposal({ ...prior, scenarios: [{ ...proposal, ...change }] }, source, progress),
    ).toBeUndefined()
})

it('does not infer a match for renamed, missing, additional or uncertain services or incomplete collections', () => {
  for (const change of [
    { serviceName: 'Medium' },
    { service: '3' },
    { service: null },
    { uncertainCustomer: true },
  ]) {
    const changed = fresh.tickets.map((t) => ({ ...t, ...change }))
    for (const rows of [changed, [...fresh.tickets, ...changed]])
      expect(
        confirmedProposal(prior, source, { ...progress, snapshot: { ...fresh, tickets: rows } }),
      ).toBeUndefined()
  }
  expect(
    confirmedProposal(prior, source, {
      ...progress,
      snapshot: { ...fresh, gaps: ['Missing page'] },
    }),
  ).toBeUndefined()
  expect(confirmedProposal(prior, source, { ...progress, snapshot: undefined })).toBeUndefined()
})
