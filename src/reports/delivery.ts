import { dateOf, historyDays } from '@/engine/delivery'
import type { Model, Section } from '@/reports/model'
import type { Obligation } from '@/shared/insights'
import type { Investigation, Work } from '@/shared/investigation'
import { period } from '@/ui/format'

export function unitsOf(unit: Work['unit'], count: number) {
  return count + ' ' + (count === 1 ? unit : unit === 'story' ? 'stories' : unit + 's')
}
export function deliverySummary(data: Investigation, unit: Work['unit']) {
  const { result: r, quantity, days } = data
  if (!r || !quantity || !days) return ''
  if (r.status === 'insufficient') {
    if (r.periods.length < 3)
      return 'Too little history to compare three complete ' + days + '-day periods.'
    if (r.completed === 0)
      return 'No completions in the comparison periods. There is too little evidence to judge this deadline.'
    return 'The work history has gaps. Check the evidence before relying on this estimate.'
  }
  const target = quantity + r.reserved
  const demand = r.reserved
    ? 'With ' +
      r.reserved +
      ' already committed, the team would need to complete ' +
      unitsOf(unit, target) +
      '. '
    : ''
  const pace = r.reserved
    ? 'The team reached that pace'
    : 'The team completed at least ' + unitsOf(unit, target)
  const comparison =
    pace + ' in ' + r.met + ' of ' + r.periods.length + ' comparable ' + days + '-day periods.'
  const gap =
    r.shortfall && r.typical !== undefined
      ? ' The median was ' + r.typical + ', leaving a gap of ' + r.shortfall + '.'
      : ''
  return demand + comparison + gap
}
export function periodSection(
  periods: NonNullable<Investigation['result']>['periods'],
  heading = 'Completed per period · UTC',
): Section {
  return {
    kind: 'periods',
    heading,
    table: {
      columns: ['From', 'Through', 'Completed'],
      left: [0, 1],
      rows: periods.map((p) => [p.from, p.through, String(p.completed)]),
    },
    lines: periods.map((p) => p.from + ' to ' + p.through + ' · ' + p.completed),
  }
}
export function deliveryReport(term: Obligation, data: Investigation, alternative = false): Model {
  const { result: r, project, type, repository, code, days, quantity } = data
  if (!r || !term.work || !quantity || !days) throw Error('Check the delivery evidence first.')
  const lines: string[] = []
  if (data.reference)
    lines.push('Confluence · ' + data.reference.title + ' · Version ' + data.reference.version)
  if (project && type) {
    lines.push(
      project.name +
        ' (' +
        project.key +
        ') · ' +
        type.name +
        ' · One work item per ' +
        term.work.unit +
        '.',
    )
    lines.push(
      r.pending +
        ' open, including ' +
        r.reserved +
        ' in progress or due within the window.' +
        (r.unscheduled ? ' ' + r.unscheduled + ' have no date and have not started.' : ''),
    )
    if (data.other?.count)
      lines.push(
        data.other.count +
          ' items of other types are also in progress or due' +
          (data.other.hours !== undefined
            ? ' with ' + data.other.hours + ' estimated hours remaining'
            : '') +
          '. These are separate from the completion count.',
      )
    if (data.cancelled) lines.push(data.cancelled + ' cancelled or rejected items excluded.')
    if (r.medianDays !== undefined)
      lines.push('Median creation to completion time of ' + r.medianDays + ' days.')
    if (r.velocity)
      lines.push(
        r.velocity.points +
          ' median story points for this work type across ' +
          r.velocity.sprints +
          ' closed sprints with recorded completions.',
      )
    if (r.estimatedHours !== undefined)
      lines.push(
        'About ' +
          r.estimatedHours +
          ' hours for the proposal based on original Jira estimates.' +
          (r.remainingHours !== undefined
            ? ' Existing work has ' + r.remainingHours + ' hours remaining.'
            : ''),
      )
  }
  if (code)
    lines.push(
      code.linked +
        ' Jira items have linked pull requests. ' +
        code.open +
        ' have open pull requests.',
    )
  if (repository)
    lines.push(
      'Bitbucket · ' +
        repository.project +
        ' · ' +
        repository.merged +
        ' merged in ' +
        historyDays +
        ' days through ' +
        repository.through +
        ' UTC. ' +
        repository.open +
        ' remain open.' +
        (project ? ' Merges are supporting evidence only.' : ''),
    )
  const sections: Section[] = [
    { heading: 'Contract', lines: [term.quote] },
    {
      heading: alternative ? 'Alternative' : 'Delivery assessment',
      lines: [
        unitsOf(term.work.unit, quantity) + ' in ' + days + (days === 1 ? ' day.' : ' days.'),
        deliverySummary(data, term.work.unit),
      ],
    },
  ]
  if (lines.length) sections.push({ kind: 'evidence', heading: 'Evidence', lines })
  const staffing = staffingSection(data)
  if (staffing) sections.push(staffing)
  if (r.periods.length) sections.push(periodSection(r.periods))
  if (data.gaps.length)
    sections.push({ kind: 'evidence', heading: 'Evidence gaps', lines: data.gaps })
  return {
    title: 'Delivery assessment',
    context: 'Checked ' + dateOf(data.checked) + ' · ' + term.passage,
    warning:
      'Past throughput assumes comparable work and staffing. Unscheduled work and changes in team availability may affect delivery.',
    sections,
  }
}

export function staffingSection({ work, result: r }: Investigation) {
  if (work) {
    const facts: string[] = []
    const rows: string[][] = []
    if (work.shifts) {
      rows.push(['Scheduled hours · Deputy', period(work.shifts.month), String(work.shifts.hours)])
      facts.push(
        work.shifts.hours + ' hours scheduled in Deputy for ' + period(work.shifts.month) + '.',
      )
    }
    if (work.worked) {
      rows.push(['Approved hours · Deputy', period(work.worked.month), String(work.worked.hours)])
      facts.push(
        work.worked.hours + ' approved hours in Deputy for ' + period(work.worked.month) + '.',
      )
    }
    if (work.payroll) {
      rows.push([
        'Payroll including taxes · Gusto',
        period(work.payroll.month),
        'USD ' + (work.payroll.cents / 100).toFixed(2),
      ])
      facts.push(
        'Gusto payroll including taxes of USD ' +
          (work.payroll.cents / 100).toFixed(2) +
          ' for ' +
          period(work.payroll.month) +
          '.',
      )
    }
    const sources = facts.length
    if (
      work.payroll &&
      work.worked &&
      work.payroll.month === work.worked.month &&
      r?.estimatedHours !== undefined &&
      work.worked.hours > 0
    ) {
      const cost = (r.estimatedHours * work.payroll.cents) / work.worked.hours / 100
      facts.push(
        'Estimated labour cost of USD ' +
          cost.toFixed(2) +
          ' at the team’s average payroll cost per approved hour for ' +
          period(work.worked.month) +
          '.',
      )
    }
    if (work.committed)
      facts.push(
        work.committed.committed +
          ' extra hours per month reserved for other contracts.' +
          (work.committed.conflict ? ' Capacity limits conflict.' : ''),
      )
    if (facts.length)
      return {
        heading: work.team,
        lines: facts,
        ...(rows.length > 1 && {
          table: {
            columns: ['Staffing', 'Month', 'Value'],
            rows,
            left: [0, 1],
            widths: [1.8, 1.1, 1],
            notes: facts.slice(sources),
          },
        }),
      }
  }
}
