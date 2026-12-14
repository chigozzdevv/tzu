import type { Terms } from '@/engine/types'
import type { Input, Method, Output } from '@/shared/invoke'
import type { Actions, Session } from '@/ui/types'

export type Client = {
  call: <K extends Method>(name: K, payload: Input<K>) => Promise<Output<K>>
  navigate: (path: string) => void
  replace?: (path: string) => void
  open: (path: string) => void
  local?: boolean
  origin: string
}
export function reviewPath(review: string, run?: string, report?: string) {
  return (
    '/reviews/' + review + (run ? '/runs/' + run : '') + (run && report ? '/reports/' + report : '')
  )
}
export async function collectResult(
  client: Client,
  review: string,
  run: string,
  notified?: () => void,
) {
  for (let attempt = 0; attempt < 24; attempt++) {
    const result = await client.call('result', { review, run })
    if (result) return result
    notified?.()
    await new Promise((resolve) => setTimeout(resolve, 2500))
  }
  throw Error(
    'This run is still processing. Reopen it from the review or retry with the same terms.',
  )
}
export async function saveRun(
  client: Client,
  review: string,
  snapshot: string,
  scenarios: Terms[],
) {
  if (scenarios.some((s) => !s.limits.some((l) => l.minutes !== null)))
    throw Error('Include a covered service in each scenario.')
  const saved = await client.call('save', { review, snapshot, scenarios })
  client.navigate(reviewPath(review, saved.id))
  return saved.id
}
export function actionsFor(client: Client, initial: Session, installation: string): Actions {
  const { review, snapshot } = initial.analysis
  const { call } = client
  return {
    run: async (scenarios) => {
      await saveRun(client, review, snapshot.id, scenarios)
      // Navigation loads and authorises the new result. Never mutate the prior run.
      return undefined
    },
    ask: (prompt, run) => call('chat', { review, prompt, run }),
    decide: (state, selected, reason, status) =>
      call('decide', {
        review,
        run: state.analysis.id,
        revision: state.decisions.at(-1)?.revision ?? 0,
        selected,
        reason,
        status,
      }),
    report: (state, settings, operation) =>
      call('report', {
        review,
        run: state.analysis.id,
        settings,
        operation,
        decision: state.decisions.at(-1)?.revision ?? 0,
      }),
    export: async (state, item) => {
      const { report, ready } = await call('export', { review, report: item.id })
      if (
        report.run !== state.analysis.id ||
        ready.analysis.id !== report.run ||
        report.id !== item.id
      )
        throw Error('Reopen the saved revision.')
      return ready
    },
    issue: (key) => client.open('/browse/' + encodeURIComponent(key)),
    copy: (run, report) =>
      navigator.clipboard.writeText(
        client.origin + '/apps/' + installation + reviewPath(review, run, report),
      ),
  }
}
