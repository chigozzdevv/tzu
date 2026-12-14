import { route } from '@forge/api'
import { z } from 'zod'
import type { Ticket } from '@/engine/types'
import type { Effort } from '@/forecast/simulate'
import { caller } from '@/integrations/identity'
import { read } from '@/integrations/request'
import { collectFigures, type Field, type JiraStaffing, staffingField } from '@/shared/staffing'

const catalog = z.array(z.object({ id: z.string(), name: z.string() }))
export async function staffingScan(tickets: Ticket[]) {
  const eligible = new Map(
    tickets.filter((t) => !t.uncertainCustomer && t.service).map((t) => [t.id, t]),
  )
  const names = new Map<string, Field>()
  let unavailable = false
  let changed = false
  const stages = new Map<string, 'reply' | 'resolution'>()
  const effort: Effort[] = []
  try {
    const data = await read(() => caller().requestJira(route`/rest/api/3/field`))
    for (const item of catalog.parse(data)) {
      if (!/^customfield_\d+$/.test(item.id)) continue
      const name = item.name
        .toLowerCase()
        .trim()
        .replace(/^tzu[\s:.-]+/, '')
        .replace(/\s+/g, ' ')
      if (name === 'first reply handling minutes') stages.set(item.id, 'reply')
      if (name === 'resolution handling minutes') stages.set(item.id, 'resolution')
      const field = staffingField(item.name)
      if (field) names.set(item.id, field)
    }
  } catch {
    unavailable = true
  }
  const collected = collectFigures()
  let seconds = 0
  let count = 0
  const seen = new Set<string>()
  return {
    fields: ['timespent', ...names.keys(), ...stages.keys()],
    inspect(id: string, fields: Record<string, unknown>) {
      const ticket = eligible.get(id)
      if (!ticket || seen.has(id)) return
      seen.add(id)
      if (ticket.updated && fields.updated !== ticket.updated) {
        unavailable = true
        changed = true
        return
      }
      for (const [key, field] of names) collected.add(field, fields[key])
      // Never treat elapsed time or an issue-wide worklog as first-reply work.
      const row: Effort = { id }
      for (const stage of ['reply', 'resolution'] as const) {
        const matches = Array.from(stages)
          .filter(([, kind]) => kind === stage)
          .map(([key]) => fields[key])
          .filter((v) => v != null)
        const value = matches[0]
        if (
          ticket.updated &&
          typeof value === 'number' &&
          Number.isFinite(value) &&
          value > 0 &&
          value <= 43200 &&
          matches.every((n) => n === value)
        )
          row[stage] = value
      }
      if (row.reply || row.resolution) effort.push(row)
      const logged = fields.timespent
      if (typeof logged === 'number' && Number.isSafeInteger(logged) && logged > 0) {
        seconds += logged
        count++
      }
    },
    result(): JiraStaffing {
      return {
        ...(changed ? { values: {}, conflicts: [], changed } : collected.result()),
        ...(!changed && effort.length ? { effort } : {}),
        ...(!changed && count && { logged: { seconds, count, total: eligible.size } }),
        ...(unavailable && { unavailable }),
      }
    },
  }
}
export type StaffingScan = Awaited<ReturnType<typeof staffingScan>>
