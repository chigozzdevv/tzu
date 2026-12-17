export const historyDays = 182
export const dayMs = 86_400_000
export const dateOf = (time: number) => new Date(time).toISOString().slice(0, 10)
export const utcDay = (time: number) => Math.floor(time / dayMs) * dayMs

export type WorkItem = {
  id?: string
  status?: string
  linked?: boolean
  openPull?: boolean
  key: string
  created: number
  done?: number
  due?: string
  active: boolean
  points?: number
  estimate?: number
  remaining?: number
  sprint?: { id: number; start: number; end: number }
}
export type History = {
  items: WorkItem[]
  omitted: number
  excluded?: { id: string; key: string; status: string; reason: 'cancelled' | 'unverified' }[]
  cancelled: number
  code?: { linked: number; open: number }
}
export type Series = { through: number; counts: number[] }
export type DeliveryResult = {
  periods: { from: string; through: string; completed: number }[]
  reserved: number
  pending: number
  unscheduled: number
  completed: number
  typical?: number
  met: number
  shortfall?: number
  medianDays?: number
  velocity?: { sprints: number; points: number }
  estimatedHours?: number
  remainingHours?: number
  status: 'insufficient' | 'consistent' | 'mixed' | 'short'
}
function median(values: number[]) {
  if (!values.length) return
  const sorted = [...values].sort((a, b) => a - b)
  const i = Math.floor(sorted.length / 2)
  return ((sorted[i] ?? 0) + (sorted[sorted.length - 1 - i] ?? 0)) / 2
}

export function deliveryForecast(
  quantity: number,
  days: number,
  now: number,
  evidence: History | Series,
): DeliveryResult {
  if (![quantity, days].every((n) => Number.isSafeInteger(n) && n > 0))
    throw Error('Invalid delivery terms')
  const jira = 'items' in evidence ? evidence : undefined
  const until = 'through' in evidence ? evidence.through : utcDay(now)
  const observations = 'counts' in evidence ? evidence.counts : undefined
  const start = until - historyDays * dayMs
  if (
    observations &&
    (observations.length !== historyDays ||
      observations.some((x) => !Number.isSafeInteger(x) || x < 0) ||
      until > utcDay(now))
  )
    throw Error('Invalid delivery history')
  const items = jira?.items ?? []
  const open = items.filter((i) => i.done === undefined)
  const deadline = dateOf(utcDay(now) + (days - 1) * dayMs)
  const reserved = open.filter((i) => i.active || (i.due && i.due <= deadline))
  const completed = items.filter((i) => i.done !== undefined && i.done >= start && i.done < until)
  const daysObserved = observations
    ? historyDays
    : Math.min(
        historyDays,
        Math.floor((until - items.reduce((n, i) => Math.min(n, i.created), until)) / dayMs),
      )
  const periods: DeliveryResult['periods'] = []
  for (let n = Math.min(12, Math.floor(daysObserved / days)); n > 0; n--) {
    const begin = until - n * days * dayMs
    const finish = begin + days * dayMs
    const count = observations
      ? observations
          .slice((begin - start) / dayMs, (finish - start) / dayMs)
          .reduce((a, b) => a + b, 0)
      : completed.filter((i) => i.done !== undefined && i.done >= begin && i.done < finish).length
    periods.push({ from: dateOf(begin), through: dateOf(finish - dayMs), completed: count })
  }
  const needed = quantity + reserved.length
  const met = periods.filter((p) => p.completed >= needed).length
  const typical = median(periods.map((p) => p.completed))
  const elapsed = median(completed.map((i) => ((i.done ?? 0) - i.created) / dayMs))
  const estimates = completed.flatMap((i) => (i.estimate === undefined ? [] : [i.estimate]))
  const effort =
    estimates.length === completed.length && estimates.length >= 3 ? median(estimates) : undefined
  const sprints = new Map<number, number>()
  for (const item of completed) {
    const s = item.sprint
    if (
      !s ||
      s.start < start ||
      s.end > until ||
      item.done === undefined ||
      item.done < s.start ||
      item.done > s.end
    )
      continue
    sprints.set(s.id, (sprints.get(s.id) ?? 0) + (item.points ?? Number.NaN))
  }
  const velocity = median([...sprints.values()])
  const enough = periods.length >= 3 && !jira?.omitted && periods.some((p) => p.completed > 0)
  return {
    periods,
    reserved: reserved.length,
    pending: open.length,
    unscheduled: open.filter((i) => !i.due && !i.active).length,
    completed: periods.reduce((sum, p) => sum + p.completed, 0),
    met,
    ...(typical !== undefined && {
      typical,
      ...(enough && { shortfall: Math.max(0, needed - Math.floor(typical)) }),
    }),
    ...(elapsed !== undefined && { medianDays: Math.round(elapsed * 10) / 10 }),
    ...(velocity !== undefined &&
      [...sprints.values()].every(Number.isFinite) &&
      sprints.size >= 2 && { velocity: { sprints: sprints.size, points: velocity } }),
    ...(effort !== undefined && { estimatedHours: Math.ceil((effort * quantity) / 3600) }),
    ...(reserved.length && reserved.every((i) => i.remaining !== undefined)
      ? { remainingHours: Math.ceil(reserved.reduce((s, i) => s + (i.remaining ?? 0), 0) / 3600) }
      : {}),
    status: !enough
      ? 'insufficient'
      : met === periods.length
        ? 'consistent'
        : met === 0
          ? 'short'
          : 'mixed',
  }
}
