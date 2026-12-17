import type { Terms } from '@/engine/types'
import type { Input, Method, Output } from '@/shared/invoke'
import type { Entry } from '@/shared/portfolio'
import type { Actions, Session } from '@/ui/types'

export type Client = {
  call: <K extends Method>(
    name: K,
    payload: Input<K>,
    onResultDenied?: () => void,
  ) => Promise<Output<K>>
  navigate: (path: string) => void
  replace?: (path: string) => void
  open: (path: string) => void
  local?: boolean
  sandbox?: boolean
  origin: string
}
export function reviewPath(review: string, run?: string, report?: string) {
  return (
    '/reviews/' + review + (run ? '/runs/' + run : '') + (run && report ? '/reports/' + report : '')
  )
}
export function entryPath(item: Entry) {
  if (item.changed) return reviewPath(item.id)
  if (item.watch) return reviewPath(item.id) + '/active'
  if (item.plan) return reviewPath(item.id) + '/schedule'
  return reviewPath(item.id, item.latest)
}
export async function collectResult(
  client: Client,
  review: string,
  run: string,
  notified?: () => void,
  onDenied?: () => void,
  report?: string,
) {
  for (let attempt = 0; attempt < 24; attempt++) {
    const result = await client.call('result', { review, run, ...(report && { report }) }, onDenied)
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
  const { review } = initial.analysis
  const { call } = client
  return {
    report: (state, settings, operation, forecast) =>
      call('report', {
        ...(forecast && settings.audience !== 'Negotiation' && { forecast }),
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
    copy: (run, report) =>
      navigator.clipboard.writeText(
        client.origin + '/apps/' + installation + reviewPath(review, run, report),
      ),
  }
}
