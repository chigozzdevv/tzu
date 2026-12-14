import { useEffect, useState } from 'react'
import { availableHours } from '@/engine/options'
import { type Load, teamKey } from '@/engine/team'
import type { CostPlan } from '@/review/estimates'
import type { Client } from '@/ui/client'
export function useCapacity(client: Client, review: string, costs: CostPlan, enabled: boolean) {
  const pool = costs.basis.values.pool
  const [current, save] = useState<{ review: string; team: string; value?: Load }>()
  const team = teamKey(pool)
  useEffect(() => {
    if (!enabled || !pool || !team) return
    let live = true
    const base = { team, review }
    save(undefined)
    const refresh = () => {
      if (!document.hidden)
        void client
          .call('capacity', { review, pool })
          .then((value) => {
            if (live) save({ ...base, value })
          })
          .catch(() => {
            if (live) save(base)
          })
    }
    refresh()
    document.addEventListener('visibilitychange', refresh)
    const timer = window.setInterval(refresh, 120000)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
      live = false
    }
  }, [client, enabled, pool, team, review])
  if (!team || !enabled || !pool) return { ...costs, teamIssue: '' }
  const ready = current?.review === review && current.team === team
  const value = ready ? current.value : undefined
  const limit = costs.basis.values.capacity
  const invalid =
    value?.conflict || (value?.limit !== undefined && limit !== undefined && limit !== value.limit)
  const peers = costs.peers.filter((p) => teamKey(p.staff.pool) !== team)
  if (value)
    peers.push({
      title: 'Active agreements',
      staff: { pool, hours: value.committed, capacity: value.limit },
    })
  const issue = !ready
    ? 'Checking shared capacity…'
    : !value
      ? 'Shared capacity could not be verified.'
      : invalid
        ? 'Team capacity differs across agreements. Confirm the monthly limit.'
        : ''
  const capacities = costs.projected.map(({ terms }) => {
    const staff = terms.staffing
    if (issue) return undefined
    const key =
      terms.label === 'Current'
        ? 'current'
        : terms.label === 'Counteroffer'
          ? 'counteroffer'
          : 'proposal'
    const hours = staff?.hours ?? costs.basis.values[key]
    if (hours === undefined || teamKey(staff?.pool ?? pool) !== team) return undefined
    return availableHours(
      { hours, pool, capacity: staff?.capacity ?? limit ?? value?.limit },
      peers,
    )
  })
  return { ...costs, teamIssue: issue, peers, capacities }
}
