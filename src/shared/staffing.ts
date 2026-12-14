import { teamKey } from '@/engine/team'
import type { Effort } from '@/forecast/simulate'
import type { Passage } from '@/shared/review'

export const labels = {
  pool: 'Team',
  currency: 'Staffing currency',
  base: 'Base monthly staffing cost',
  hourly: 'Cost per extra hour',
  capacity: 'Extra hours available per month',
  current: 'Current extra hours per month',
  proposal: 'Proposal extra hours per month',
  counteroffer: 'Counteroffer extra hours per month',
} as const

export type Field = keyof typeof labels
export type Figures = Partial<
  { pool: string; currency: string } & Record<Exclude<Field, 'pool' | 'currency'>, number>
>
export type Findings = { values: Figures; conflicts: Field[] }
export type JiraStaffing = Findings & {
  effort?: Effort[]
  changed?: boolean
  logged?: { seconds: number; count: number; total: number }
  unavailable?: boolean
}
export const fields = Object.keys(labels) as Field[]
export { teamKey } from '@/engine/team'

const aliases = new Map<string, Field>([
  ...fields.map((field): [string, Field] => [labels[field].toLowerCase(), field]),
  ['staffing team', 'pool'],
  ['support team', 'pool'],
  ['cost currency', 'currency'],
  ['monthly staffing cost', 'base'],
  ['extra hourly cost', 'hourly'],
  ['hourly overtime cost', 'hourly'],
  ['monthly extra hours available', 'capacity'],
  ['proposed extra hours per month', 'proposal'],
  ['counteroffer monthly extra hours', 'counteroffer'],
])
export function staffingField(label: string) {
  return aliases.get(
    label
      .toLowerCase()
      .trim()
      .replace(/^tzu[\s:.-]+/, '')
      .replace(/\s+/g, ' '),
  )
}
const codes = new Set(Intl.supportedValuesOf('currency'))
export const validCurrency = (code: string) => codes.has(code)

function fieldValue(raw: unknown) {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : undefined
  return obj ? (obj.name ?? obj.value) : raw
}

// Only explicitly labelled monthly figures qualify. A fee, duration or issue
// worklog alone doesn't establish a staffing rate or incremental workload.
function parse(field: Field, raw: unknown): Figures | undefined {
  const item = fieldValue(raw)
  if (typeof item !== 'number' && typeof item !== 'string') return
  const value = String(item).trim()
  if (!value || value.length > 100) return
  if (field === 'pool') {
    if (
      typeof item !== 'string' ||
      /^(?:ari:|[0-9]+$|[0-9a-f-]{32,}$|unknown$|unassigned$|none$|n\/a$)/i.test(value)
    )
      return
    return { pool: value }
  }
  if (field === 'currency') {
    const currency = value.toUpperCase()
    return validCurrency(currency) ? { currency } : undefined
  }
  const money = field === 'base' || field === 'hourly'
  const match =
    /^(?:([a-z]{3})\s*)?(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?(?:\s*([a-z]{3}|hours?|hrs?|h))?$/i.exec(
      value,
    )
  if (!match?.[2] || (match[1] && match[4])) return
  const amount = Number(match[2].replaceAll(',', '') + '.' + (match[3] ?? '0'))
  if (!Number.isFinite(amount) || amount > 1e10) return
  const unit = (match[1] ?? match[4])?.toUpperCase()
  if (!unit) return { [field]: amount }
  if (!money)
    return !match[1] && /^(?:H|HR[S]?|HOURS?)$/.test(unit) ? { [field]: amount } : undefined
  return validCurrency(unit) ? { [field]: amount, currency: unit } : undefined
}

export function collectFigures() {
  const values: Figures = {}
  const conflicts = new Set<Field>()
  const conflict = (key: Field) => {
    conflicts.add(key)
    delete values[key]
  }
  function add(field: Field, raw: unknown) {
    if (raw == null || raw === '') return
    const parsed = parse(field, raw)
    if (!parsed) {
      conflict(field)
      return
    }
    for (const key of Object.keys(parsed) as Field[]) {
      if (conflicts.has(key)) continue
      const before = values[key]
      const after = parsed[key]
      if (before === undefined) Object.assign(values, { [key]: after })
      else if (key === 'pool' ? teamKey(values.pool) !== teamKey(parsed.pool) : before !== after)
        conflict(key)
    }
  }
  function merge(other: Findings) {
    for (const field of other.conflicts) conflict(field)
    for (const field of fields) add(field, other.values[field])
  }
  function result(): Findings {
    if (conflicts.has('pool')) return { values: {}, conflicts: [...conflicts] }
    if (conflicts.has('currency')) {
      for (const field of ['base', 'hourly'] as const)
        if (values[field] !== undefined) conflict(field)
    }
    return { values: { ...values }, conflicts: [...conflicts] }
  }
  return { add, merge, result }
}

export function documentFigures(passages: Passage[]) {
  const collected = collectFigures()
  for (const passage of passages) {
    for (const line of passage.text.split(/[\n;]/)) {
      const pair = /^([^:=]{1,64})[:=]\s*(.+)$/.exec(line.trim())
      if (!pair?.[1] || !pair[2]) continue
      const field = staffingField(pair[1])
      if (!field) continue
      collected.add(field, pair[2].trim().replace(/\.$/, ''))
    }
  }
  return collected.result()
}
