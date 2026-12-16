import { useEffect, useMemo, useState } from 'react'
import type { Terms } from '@/engine/types'
import { prepare } from '@/forecast/demand'
import type { Schedule } from '@/forecast/roster'
import type { Prediction } from '@/forecast/simulate'
import type { Client } from '@/ui/client'
import type { Session } from '@/ui/types'

type Result = { key: string; id?: string; output?: Prediction; error?: string }
export function useForecast(
  client: Client,
  session: Session,
  offer: Terms | undefined,
  enabled: boolean,
) {
  const { review, id: run, snapshot, settings } = session.analysis
  const [plan, setPlan] = useState(session.roster)
  const [editing, edit] = useState(false)
  const [iteration, retry] = useState(0)
  const [response, show] = useState<Result>()
  const input = useMemo(() => {
    if (!enabled || settings.single) return
    const prepared = prepare(snapshot, Date.now(), settings.resolutionOnly)
    if ('problem' in prepared) return prepared
    if (session.staffing?.changed || snapshot.tickets.some((t) => !t.updated))
      return { problem: 'Collect fresh Jira evidence to verify the forecast.' }
    return prepared
  }, [enabled, settings, snapshot, session.staffing])
  const active = plan && input && !('problem' in input) && !input.demand.repeat
  const key = active
    ? JSON.stringify({
        review,
        run,
        plan,
        iteration,
        offer: offer && { ...offer, staffing: undefined },
      })
    : ''
  useEffect(() => {
    if (!key) return
    let stopped = false
    let timer: number
    const { iteration: _, ...args } = JSON.parse(key)
    async function load() {
      try {
        const first = await client.call('forecast', args)
        if (stopped) return
        if (first.output) return show({ key, id: first.id, output: first.output })
        const poll = async (attempt: number) => {
          try {
            const reading = await client.call('projection', { review, run, id: first.id })
            if (stopped) return
            if (reading.output) return show({ key, id: first.id, output: reading.output })
            if (attempt >= 55) throw Error('Still processing. Check again in a moment.')
            timer = window.setTimeout(() => poll(attempt + 1), Math.min(4000, 750 + attempt * 500))
          } catch (error) {
            fail(error)
          }
        }
        timer = window.setTimeout(() => poll(1), 800)
      } catch (error) {
        fail(error)
      }
    }
    function fail(error: unknown) {
      if (!stopped)
        show({ key, error: error instanceof Error ? error.message : 'Could not verify staffing.' })
    }
    timer = window.setTimeout(load, 450)
    return () => {
      stopped = true
      window.clearTimeout(timer)
    }
  }, [client, key, review, run])
  const current = response?.key === key ? response : undefined
  const output = current?.output
  return {
    input,
    editing,
    edit,
    canTest: !!input && !('problem' in input) && !input.demand.repeat,
    id: current?.id,
    plan,
    setPlan: (next: Schedule) => {
      setPlan(next)
      retry((n) => n + 1)
    },
    retry: () => retry((n) => n + 1),
    pending: !!key && !current,
    result: output && 'result' in output ? output.result : undefined,
    problem: current?.error ?? (output && 'problem' in output ? output.problem : undefined),
  }
}
export type ForecastState = ReturnType<typeof useForecast>
