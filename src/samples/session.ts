import { engineVersion, replay } from '@/engine/replay'
import type { Terms } from '@/engine/types'
import { current, draft, sample } from '@/samples/renewal'
import type { Session } from '@/ui/types'

export function example(scenarios: Terms[] = [current, draft]): Session {
  const results = scenarios.map((t) => replay(sample, t))
  return {
    results,
    decisions: [],
    reports: [],
    expires: 0,
    analysis: {
      id: 'example-' + crypto.randomUUID(),
      review: 'northwind',
      created: Date.now(),
      engine: engineVersion,
      source: {
        id: 'northwind',
        page: 'Example renewal',
        version: 3,
        digest: 'example',
        expires: 0,
      },
      settings: {
        scope: {
          project: 'HELP',
          zone: sample.zone,
          from: sample.from,
          through: sample.through,
          customerField: 'project',
          customer: 'Northwind',
          support: [],
          bots: [],
          serviceField: 'requestType',
        },
        passage: 'Sample clause 4.2',
        assumption:
          'The same 90 Core and 10 Integrations requests are used for every scenario. All events are fictional.',
      },
      scenarios,
      snapshot: sample,
    },
  }
}
