import { interpret } from '@/agent/tools'
import { engineVersion, replay } from '@/engine/replay'
import type { Terms } from '@/engine/types'
import { current, draft, sample } from '@/samples/renewal'
import type { Actions, Session } from '@/ui/types'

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
          'One hundred fictional requests. The draft shortens Core replies to two hours and removes Integrations from coverage.',
      },
      scenarios,
      snapshot: sample,
    },
  }
}
export const sandboxActions: Actions = {
  run: async (scenarios) => example(scenarios),
  ask: async (prompt) => interpret(prompt),
  decide: async (state, selected, reason, status) => {
    if (status === 'active') throw Error('Sample terms cannot be activated.')
    return {
      id: crypto.randomUUID(),
      created: Date.now(),
      revision: state.decisions.length + 1,
      run: state.analysis.id,
      selected,
      reason,
      status,
    }
  },
  report: async (state, settings, operation) => ({
    id: operation,
    run: state.analysis.id,
    settings,
    created: Date.now(),
    revision: state.reports.length + 1,
  }),
  export: async (state) => state,
}
