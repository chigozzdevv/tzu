import { hasConditions } from '@/clauses/bind'
import { number, words } from '@/clauses/duration'
import type { Obligation } from '@/shared/insights'
import type { Work } from '@/shared/investigation'

const quantity = '(?<![\\w.,+\\-])([0-9]+|' + number + ')\\s+'
const durations = new RegExp(quantity + '(?:calendar\\s+)?(day|week)s?\\b', 'gi')
const workUnits: Record<Work['unit'], string> = {
  feature: 'features?',
  story: '(?:user )?stor(?:y|ies)',
  task: 'tasks?',
  bug: '(?:bugs?|defects?)',
  epic: 'epics?',
  issue: '(?:issues?|work items?)',
  'pull request': '(?:pull requests?|prs?)',
  milestone: 'milestones?',
}
function count(m: RegExpMatchArray) {
  const v = m[1]?.toLowerCase().replace(' ', '-') ?? ''
  const prior = m.input?.slice(0, m.index)
  if (prior && /\b(?:hundred|thousand|half|dozen|\d+)\s+(?:and\s+|to\s+|or\s+)?$/i.test(prior))
    return
  return words[v] ?? Number(v)
}
export function bindWork(term: Obligation, passage: string): Obligation {
  if (!term.work) return term
  const { work, ...base } = term
  if (term.kind !== 'delivery') return base
  const quote = term.quote.replace(/\s+/g, ' ').trim()
  const amounts = [
    ...quote.matchAll(
      new RegExp(
        quantity +
          '(?:(?:new|software|product|completed|merged|additional|distinct)\\s+){0,3}' +
          workUnits[work.unit] +
          '\\b',
        'gi',
      ),
    ),
  ]
  const windows = [...quote.matchAll(durations)]
  const amount = amounts[0],
    duration = windows[0]
  const value = duration && count(duration)
  const days = value && duration && value * (duration[2]?.toLowerCase() === 'week' ? 7 : 1)
  const valid: Work = { unit: work.unit }
  if (work.chart) valid.chart = work.chart
  if (work.quantity && amount && amounts.length === 1 && work.quantity === count(amount))
    valid.quantity = work.quantity
  if (
    work.days &&
    windows.length === 1 &&
    work.days === days &&
    !/\b(?:after|following|starting|from (?:the|a)|working|business)\b/i.test(quote)
  )
    valid.days = days
  if (work.project && new RegExp('\\b' + work.project + '\\b').test(passage))
    valid.project = work.project
  if (
    work.planTitle &&
    /\bConfluence\b/i.test(quote) &&
    quote.includes(work.planTitle) &&
    passage.includes(work.planTitle)
  )
    valid.planTitle = work.planTitle
  if (work.code || work.unit === 'pull request') valid.code = true
  if (hasConditions(passage) || (valid.days && base.due)) {
    base.question ??= 'Check the conditions that determine the delivery window.'
    delete valid.days
  }
  return { ...base, work: valid }
}
