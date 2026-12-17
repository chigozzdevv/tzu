import { dateOf, dayMs } from '@/engine/delivery'
import type { Snapshot, Terms } from '@/engine/types'
import type { Brief, Obligation } from '@/shared/insights'
import type {
  Alternative,
  DeliveryFile,
  DeliveryProgress,
  Investigation,
} from '@/shared/investigation'
import type { Input, Output } from '@/shared/invoke'
import type { Plan } from '@/shared/portfolio'
import type { Report, Source } from '@/shared/review'

export type Showcase = {
  delivery: { source: Source; term: Obligation; data: Investigation; offer: Alternative }
  lease: { source: Source; plan: Plan; checked: number }
  service: {
    source: Source
    snapshot: Snapshot
    proposal: Terms
    offer: Terms
    brief: Brief
    assumption: string
  }
}

export function deliveryExample({ term, data, offer }: Showcase['delivery']) {
  const reports = new Map<string, Output<'deliveryReport'>>()
  const files = new Map<string, DeliveryFile>()
  const inquiry = term.inquiry
  if (!inquiry || !data.days || !data.quantity || !data.result)
    throw Error('Missing delivery proposal.')
  const initial = {
    id: crypto.randomUUID(),
    created: data.checked,
    revision: 1,
    inquiry,
    term,
    offer,
    reason: '',
    notify: false,
  }
  files.set(initial.id, { data, record: initial })
  const period = data.result.periods.at(-1)
  if (!period) throw Error('Missing delivery period.')
  const target = data.result.reserved + data.quantity
  const progress: DeliveryProgress = {
    unit: 'bug',
    done: period.completed,
    total: period.completed,
    checked: data.checked,
    target,
    through: period.through,
    overdue: 0,
    blocked: 0,
    open: 0,
    changed: false,
    source: 'Historical replay',
    status: period.completed >= target ? 'achieved' : 'missed',
  }
  return {
    initial,
    data,
    progress,
    start: Date.parse(period.from),
    load(id: string) {
      const file = files.get(id)
      if (!file) throw Error('Reopen the saved delivery assessment.')
      return file
    },
    record(input: Input<'recordDelivery'>): DeliveryFile {
      const { revision, reason, notify, choice, offer } = input
      const file = {
        data,
        record: {
          ...initial,
          id: crypto.randomUUID(),
          revision: revision + 1,
          created: Date.now(),
          offer,
          reason,
          notify,
          choice,
        },
      }
      files.set(file.record.id, file)
      return file
    },
    report(input: Input<'deliveryReport'>) {
      const previous = reports.get(input.record ?? input.operation)
      if (previous) return previous
      if (input.record) throw Error('Reopen the saved report.')
      const selection = input.selection ? files.get(input.selection)?.record : undefined
      const report: Report = {
        id: input.operation,
        run: initial.inquiry,
        revision: reports.size + 1,
        settings: input.settings,
        created: Date.now(),
      }
      const result = { report, term, data: { ...data, selection } }
      if (input.save) reports.set(report.id, result)
      return result
    },
    activate(id: string) {
      const saved = files.get(id)?.record
      if (!saved?.choice || saved.choice === 'defer')
        throw Error('Record the delivery decision first.')
      const selected = saved.choice === 'revise' ? saved.offer : data
      if (!selected?.days || !selected.quantity) throw Error('Missing delivery terms.')
      const now = Date.now()
      return {
        ...progress,
        target: selected.quantity,
        through: dateOf(now + (selected.days - 1) * dayMs),
        checked: now,
        done: 0,
        total: 0,
        source: 'Sandbox · no live Jira connection',
        status: 'tracking' as const,
      }
    },
  }
}
