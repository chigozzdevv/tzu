import { movement } from '@/engine/movement'
import { changeLimit } from '@/engine/optimize'
import type { Run, Terms } from '@/engine/types'
import type { Analysis, Suggestion } from '@/shared/review'
import { fraction, pct, period, requestCount } from '@/ui/format'
import type { Filter, Tab } from '@/ui/types'

type Context = {
  before: Run
  after: Run
  month: string
  analysis: Analysis
  passage?: string
  dirty: boolean
  canEdit: boolean
  index: number
  draft: Terms
  go: (tab: Tab) => void
  setTable: (value: boolean) => void
  open: () => void
  choose: (month: string) => void
  inspect: (f: Filter, base?: boolean, key?: string) => void
  edit: (t: Terms) => void
}
export function respond(
  s: Suggestion,
  {
    before,
    after,
    month,
    analysis,
    passage,
    dirty,
    canEdit,
    index,
    draft,
    go,
    setTable,
    open,
    choose,
    inspect,
    edit,
  }: Context,
) {
  const { settings, snapshot } = analysis
  const changed = movement(before, after, month)
  if (s.tool === 'read_contract') return (passage ?? settings.passage) + ' · ' + settings.assumption
  if (s.tool === 'gather_context')
    return (
      settings.scope.customer +
      ' · ' +
      snapshot.from +
      ' to ' +
      snapshot.through +
      ' · ' +
      requestCount(snapshot.tickets.length) +
      '. ' +
      (snapshot.gaps.join(' ') || 'Check the table for unknown or pending rows.')
    )
  if (s.tool === 'generate_report') {
    if (dirty) return 'Run or reset your edits before generating a report.'
    go('Reports')
    return 'Choose an audience and confirm the sections before saving a private brief.'
  }
  if (s.tool === 'optimize') {
    go('Comparison')
    open()
    return 'Review the fastest qualifying deadline below. You can change the tested times or minimum volume.'
  }
  if (s.ticket) {
    const match = snapshot.tickets.find((t) => t.key === s.ticket)
    const row = after.rows.find((r) => r.id === match?.id)
    if (!match || !row) return 'That request is outside this saved run.'
    choose(row.month)
    inspect('all', false, s.ticket)
    return match.key + ' · ' + row.reason
  }
  if (s.minutes) {
    if (!canEdit || (!index && draft.label === before.terms.label))
      return 'Choose or branch a proposal to edit.'
    go('Comparison')
    const choices = draft.limits.filter((l) =>
      s.service ? l.service.toLowerCase() === s.service.toLowerCase() : l.minutes !== null,
    )
    const rule = choices[0]
    if (!rule || choices.length !== 1)
      return 'Name one covered service or use the deadline controls below.'
    if (rule.minutes === null)
      return rule.service + ' is excluded. Enable coverage before changing its deadline.'
    edit(changeLimit(draft, rule.service, s.minutes))
    return (
      rule.service +
      ' is staged at ' +
      s.minutes +
      ' minutes. Confirm the change with Run comparison.'
    )
  }
  go('Comparison')
  if (s.view === 'table' || s.view === 'chart') setTable(s.view === 'table')
  const m = after.monthly.find((r) => r.month === month)
  return [
    after.terms.label,
    period(month),
    m
      ? fraction(m) + ' on time (' + pct(m.rate) + ').' + (m.provisional ? ' Provisional.' : '')
      : '',
    changed.left.length +
      ' left coverage, ' +
      changed.entered.length +
      ' entered and ' +
      changed.misses +
      ' newly missed.',
  ].join(' · ')
}
