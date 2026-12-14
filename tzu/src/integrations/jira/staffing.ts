import { route } from '@forge/api'
import { z } from 'zod'
import type { Ticket } from '@/engine/types'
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
  try {
    const data = await read(() => caller().requestJira(route`/rest/api/3/field`))
    for (const item of catalog.parse(data)) {
      const field = staffingField(item.name)
      if (field && /^customfield_\d+$/.test(item.id)) names.set(item.id, field)
    }
  } catch {
    unavailable = true
  }
  const collected = collectFigures()
  let seconds = 0
  let count = 0
  const seen = new Set<string>()
  return {
    fields: ['timespent', ...names.keys()],
    inspect(id: string, fields: Record<string, unknown>) {
      const ticket = eligible.get(id)
      if (!ticket || seen.has(id)) return
      seen.add(id)
      if (ticket.updated && fields.updated !== ticket.updated) {
        unavailable = true
        return
      }
      for (const [key, field] of names) collected.add(field, fields[key])
      const logged = fields.timespent
      if (typeof logged === 'number' && Number.isSafeInteger(logged) && logged > 0) {
        seconds += logged
        count++
      }
    },
    result(): JiraStaffing {
      return {
        ...collected.result(),
        ...(count && { logged: { seconds, count, total: eligible.size } }),
        ...(unavailable && { unavailable }),
      }
    },
  }
}
export type StaffingScan = Awaited<ReturnType<typeof staffingScan>>
