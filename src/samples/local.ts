import { textPassages } from '@/clauses/parse'
import { dateOf } from '@/engine/delivery'
import { replay } from '@/engine/replay'
import type { Snapshot, Terms } from '@/engine/types'
import { evaluate, scheduleProblem } from '@/monitor/rules'
import { performanceReport } from '@/reports/monthly'
import { counter, current, draft, retained, sample } from '@/samples/renewal'
import { example } from '@/samples/session'
import { deliveryExample, type Showcase } from '@/samples/showcase'
import type { DeliveryProgress } from '@/shared/investigation'
import type { Input, Method, Output } from '@/shared/invoke'
import {
  defaultPolicy,
  type Entry,
  type LiveResult,
  type PlanRecord,
  type Watch,
} from '@/shared/portfolio'
import type { Decision, Report, ReviewData, Source } from '@/shared/review'
import type { Client } from '@/ui/client'
import type { Session } from '@/ui/types'

const uuid = () => crypto.randomUUID()

const defaults = [
  [
    '1041',
    'Northwind renewal',
    'Each month, 95% of Core requests must receive a first public support reply within 2 hours. Integrations are excluded.',
  ],
  [
    '1042',
    'Northwind support addendum',
    'Each month, 95% of requests must receive a first public support reply within 2 hours for Core and 4 hours for Integrations.',
  ],
  [
    '1043',
    'Harbor office lease',
    'For 24 months, rent is $7,400 per month plus a fixed monthly service charge of $600. All amounts are in USD.',
  ],
].map(
  ([id = '', title = '', text = '']): Source => ({
    id,
    title,
    digest: 'example',
    space: 'Agreements',
    version: 1,
    passages: textPassages(text, title),
  }),
)
type Local = {
  entry: Entry
  detail: ReviewData
  runs: Map<string, Session>
  live?: LiveResult
  delivery?: ReturnType<typeof deliveryExample>
  progress?: DeliveryProgress
}
type Param<K extends Method> = Input<K>
function staffing(terms: Terms, hours: number): Terms {
  return { ...terms, staffing: { base: 12000, hourly: 30, hours, currency: 'USD' } }
}
function dateAfter(days: number) {
  return new Date(Date.now() + days * 86400000).toISOString().slice(0, 10)
}

export function localClient(move: (path: string) => void, seed: boolean | Showcase): Client {
  const showcase = typeof seed === 'object' ? seed : undefined
  const snapshot = showcase?.service.snapshot ?? sample
  const pages = showcase ? Object.values(showcase).map((s) => s.source) : defaults
  function sourceFor(id: string) {
    const source = pages.find((p) => p.id === id)
    if (!source) throw Error('No matching page.')
    return source
  }
  const reviews = new Map<string, Local>()
  const statements = new Map<string, Report[]>()
  function get(id: string) {
    const found = reviews.get(id)
    if (!found) throw Error('Open the dashboard to start a new local review.')
    return found
  }
  function run(row: Local, id: string) {
    const result = row.runs.get(id)
    if (!result) throw Error('Reopen the review.')
    return result
  }
  function save(row: Local, scenarios: Terms[], evidence: Snapshot = snapshot) {
    const result = example(scenarios, evidence)
    if (showcase) {
      if (row.entry.page === showcase.service.source.id && !row.runs.size)
        result.brief = showcase.service.brief
      const { settings } = result.analysis
      settings.scope.customer = row.entry.title
      settings.scope.project = 'UCI'
      settings.passage = row.detail.source.passages[0]?.id ?? 'Contract'
      settings.assumption = showcase.service.assumption
    }
    const id = uuid()
    result.analysis = {
      ...result.analysis,
      created: Date.now(),
      id,
      source: row.detail.review,
      review: row.entry.id,
    }
    result.expires = row.detail.review.expires
    row.runs.set(id, result)
    row.entry.latest = id
    row.detail.runs.unshift(id)
    return id
  }
  function create(source: Source, preset = false) {
    const id = uuid(),
      created = Date.now()
    const row: Local = {
      entry: {
        id,
        page: source.id,
        title: source.title,
        created,
        version: source.version,
        changed: false,
        notices: [],
      },
      detail: {
        review: {
          id,
          page: source.id,
          digest: source.digest,
          expires: created + 86400000,
          version: source.version,
        },
        jira: false,
        source,
        installation: 'local',
        changed: false,
        canEdit: true,
        rules: [],
        runs: [],
        reports: [],
        decisions: [],
      },
      runs: new Map(),
    }
    reviews.set(id, row)
    if (preset && showcase) {
      const { delivery, lease, service } = showcase
      if (source.id === delivery.source.id) {
        row.delivery = deliveryExample(delivery)
        row.detail.delivery = row.delivery.initial
      } else if (source.id === lease.source.id) {
        row.entry.plan = true
        row.detail.plan = {
          id: uuid(),
          revision: 1,
          created,
          plan: lease.plan,
          reason: '',
          notify: false,
        }
      } else if (source.id === service.source.id) {
        save(row, [service.proposal, service.offer])
      }
    } else if (preset && source.id !== '1043') {
      const proposal = { ...(source.id === '1041' ? draft : retained), label: 'Proposal' }
      save(row, [staffing(current, 0), staffing(proposal, 40), staffing(counter, 0)])
    }
    return row
  }
  function enroll(row: Local, watch: Watch) {
    if (watch.plan) {
      const problem = scheduleProblem(watch.plan, watch.started, watch.until)
      if (problem) throw Error(problem)
    }
    row.entry.watch = watch
    row.detail.watch = watch
    row.entry.notices = evaluate(watch, Date.now()).map((note) => ({
      ...note,
      read: false,
      created: Date.now(),
      id: uuid(),
      review: row.entry.id,
    }))
    return watch
  }
  if (showcase) {
    // Monitoring replays have their own reviews so negotiations never change their terms.
    for (const page of pages) {
      const monitor = create(page, true)
      const { entry, detail, delivery } = monitor
      entry.page = page.id + '-monitor'
      entry.title = page.title + ' · Replay'
      detail.source = { ...page, title: entry.title }
      const policy = defaultPolicy(true)
      let watch: Watch
      if (delivery) {
        const { progress, start, initial } = delivery
        monitor.progress = progress
        watch = {
          id: initial.id,
          zone: 'UTC',
          started: start,
          until: progress.through,
          checked: progress.checked,
          delivery: { inquiry: initial.inquiry, through: progress.through },
          policy,
        }
      } else if (detail.plan) {
        const plan = { ...detail.plan, choice: 'approve' as const }
        const started = Date.parse(plan.plan.proposal.due)
        detail.plan = plan
        watch = {
          id: plan.id,
          plan,
          zone: 'UTC',
          started,
          until: '2027-08-31',
          checked: showcase.lease.checked,
          policy,
        }
      } else {
        const terms = showcase.service.proposal
        monitor.live = { snapshot, result: replay(snapshot, terms) }
        watch = {
          id: uuid(),
          terms,
          run: entry.latest,
          zone: snapshot.zone,
          started: Date.parse(snapshot.from + '-01'),
          until: dateOf(snapshot.cutoff),
          checked: snapshot.cutoff,
          policy,
        }
      }
      detail.watch = entry.watch = watch
    }
    for (const page of pages) create(page, true)
  } else if (seed) {
    const active = create(sourceFor('1042'), true)
    const now = Date.now()
    const watch = {
      started: now - 86400000 * 45,
      zone: snapshot.zone,
      id: uuid(),
      run: active.entry.latest,
      terms: {
        ...retained,
        staffing: {
          base: 12000,
          hourly: 30,
          hours: 40,
          currency: 'USD',
          pool: 'Support',
          capacity: 60,
        },
      },
      policy: { ...defaultPolicy(true), renewal: dateAfter(160) },
      until: dateAfter(365),
      checked: now,
    }
    active.live = { snapshot, result: replay(snapshot, retained) }
    enroll(active, watch)
    active.entry.notices = evaluate(watch, now, active.live).map((note) => ({
      ...note,
      read: false,
      created: now,
      id: uuid(),
      review: active.entry.id,
    }))
    const lease = create(sourceFor('1043'))
    const cost = { amount: 7400, charge: 600, due: dateAfter(18) }
    const record: PlanRecord = {
      id: uuid(),
      revision: 1,
      reason: '',
      choice: 'approve',
      notify: true,
      created: now,
      plan: {
        kind: 'lease',
        currency: 'USD',
        months: 24,
        passage: 'p1',
        zone: 'UTC',
        current: { ...cost, amount: 8000 },
        proposal: cost,
        offer: { ...cost, amount: 7200 },
        dates: [{ name: 'Renewal notice', date: dateAfter(14) }],
      },
    }
    lease.detail.plan = record
    enroll(lease, {
      id: record.id,
      started: now,
      zone: 'UTC',
      plan: record,
      policy: { ...defaultPolicy(true), lead: 14, renewal: dateAfter(100) },
      until: dateAfter(365),
    })
    create(sourceFor('1041'), true)
    const title = 'Meridian rollout',
      text = 'Go-live and client acceptance.'
    const delivery = create({
      ...sourceFor('1043'),
      id: '1044',
      title,
      passages: textPassages(text, title),
    })
    const price = { amount: 0, charge: 0, due: dateAfter(16) }
    const record2: PlanRecord = {
      ...record,
      id: uuid(),
      plan: {
        ...record.plan,
        kind: 'delivery',
        months: 1,
        current: undefined,
        proposal: price,
        offer: price,
        dates: [{ name: 'Client acceptance', date: dateAfter(23) }],
      },
    }
    delivery.detail.plan = record2
    enroll(delivery, {
      id: record2.id,
      started: now,
      zone: 'UTC',
      plan: record2,
      policy: { ...defaultPolicy(true), lead: 7 },
      until: dateAfter(365),
    })
  }
  function respond(method: Method, p: Input<Method>): unknown {
    if (method === 'welcome')
      return {
        jira: false,
        installation: 'local',
        recent: [...reviews.values()].map((row) => row.entry),
      }
    if (method === 'find')
      return pages.filter((s) =>
        s.title.toLowerCase().includes((p as Param<'find'>).query.toLowerCase()),
      )
    if (method === 'preview') return sourceFor((p as Param<'preview'>).page)
    if (method === 'create') {
      const row = create(sourceFor((p as Param<'create'>).page), true)
      return { review: row.entry.id, installation: 'local', run: row.entry.latest }
    }
    if (method === 'intake') {
      const { documents, page } = p as Param<'intake'>
      const source = page ? sourceFor(page.id) : undefined
      const passages = [...(source?.passages ?? [])]
      for (const doc of documents)
        passages.push(...textPassages(doc.text, doc.title, passages.length))
      const row = create({
        id: source?.id ?? 'direct',
        title: source?.title ?? documents[0]?.title ?? 'Contract',
        version: 1,
        digest: 'local',
        kind: source || documents.length > 1 ? 'combined' : documents[0]?.kind,
        space: '',
        passages,
      })
      return { review: row.entry.id, installation: 'local' }
    }
    const { review, run: id } = p as Param<'result'>
    const row = get(review)
    switch (method) {
      case 'open': {
        const reports: ReviewData['reports'] = []
        if ((p as Param<'open'>).history) {
          for (const session of row.runs.values())
            for (const { id, run, created, settings, revision } of session.reports)
              reports.push({ id, run, created, settings, revision })
          for (const [key, saved] of statements)
            if (key.startsWith(review))
              for (const { id, run, created, settings, revision } of saved)
                reports.push({
                  id,
                  run,
                  created,
                  settings,
                  revision,
                  month: key.slice(review.length),
                })
        }
        return {
          ...row.detail,
          reports: reports.sort((a, b) => b.created - a.created),
          runDates: Object.fromEntries(
            [...row.runs].map(([key, result]) => [key, result.analysis.created]),
          ),
        }
      }
      case 'investigate':
      case 'savedDelivery':
      case 'recordDelivery':
      case 'confirmDelivery':
      case 'deliveryProgress':
      case 'deliveryReport': {
        const demo = row.delivery
        if (!demo) throw Error('Open the project example.')
        if (method === 'investigate') return demo.data
        if (method === 'savedDelivery') return demo.load((p as Param<'savedDelivery'>).id)
        if (method === 'deliveryProgress') return row.progress
        if (method === 'confirmDelivery') {
          const { id, enrollment } = p as Param<'confirmDelivery'>
          row.progress = demo.activate(id)
          return enroll(row, {
            ...enrollment,
            id,
            zone: 'UTC',
            started: Date.now(),
            delivery: { inquiry: demo.initial.inquiry, through: row.progress.through },
          })
        }
        if (method === 'deliveryReport') {
          const input = p as Param<'deliveryReport'>
          const saved = demo.report(input)
          row.detail.deliveryReports ??= []
          const reports = row.detail.deliveryReports
          if (input.save && !reports.some((r) => r.id === saved.report.id))
            reports.unshift(saved.report)
          return saved
        }
        const input = p as Param<'recordDelivery'>
        if (input.revision !== row.detail.delivery?.revision || input.stamp !== demo.data.stamp)
          throw Error('Reopen the assessment.')
        const file = demo.record(input)
        row.detail.delivery = file.record
        row.entry.decision = file.record.choice
        return file
      }
      case 'result':
        return run(row, id)
      case 'save': {
        const input = p as Param<'save'>
        const saved = Array.from(row.runs.values()).find(
          (r) => r.analysis.snapshot.id === input.snapshot,
        )
        if (!saved) throw Error('No local evidence.')
        return { id: save(row, input.scenarios, saved.analysis.snapshot), ready: true }
      }
      case 'decide': {
        const { status, reason, revision, selected, notify, enrollment } = p as Param<'decide'>
        const state = run(row, id)
        const decision: Decision = {
          id: uuid(),
          created: Date.now(),
          run: id,
          selected,
          status,
          reason,
          revision: revision + 1,
          notify,
        }
        state.decisions.push(decision)
        if (status === 'active' && enrollment) {
          const terms = state.analysis.scenarios[selected]
          if (showcase && terms)
            row.live = {
              snapshot: state.analysis.snapshot,
              result: replay(state.analysis.snapshot, terms),
            }
          enroll(row, {
            id: decision.id,
            started: decision.created,
            run: id,
            zone: state.analysis.snapshot.zone,
            terms,
            ...enrollment,
          })
        } else if (status !== 'active') row.entry.decision = status
        return decision
      }
      case 'report': {
        const data = run(row, id)
        const input = p as Param<'report'>
        const record: Report = {
          id: input.operation,
          created: Date.now(),
          run: id,
          settings: input.settings,
          decision: input.settings.audience === 'Negotiation' ? undefined : data.decisions.at(-1),
          insight:
            input.settings.audience === 'Negotiation'
              ? undefined
              : input.settings.audience === 'Operations'
                ? data.brief?.operations
                : data.brief?.executive,
          revision: data.reports.length + 1,
        }
        data.reports.push(record)
        return record
      }
      case 'export': {
        const input = p as Param<'export'>
        const ready = Array.from(row.runs.values()).find((r) =>
          r.reports.some((x) => x.id === input.report),
        )
        return { ready, report: ready?.reports.find((r) => r.id === input.report) }
      }
      case 'plan': {
        const { plan, choice, notify, reason, revision } = p as Param<'plan'>
        row.detail.plan = {
          id: uuid(),
          created: Date.now(),
          plan,
          choice,
          notify,
          reason,
          revision: revision + 1,
        }
        row.entry.plan = true
        row.entry.decision = choice
        return row.detail.plan
      }
      case 'confirmPlan':
        return enroll(row, {
          ...(p as Param<'confirmPlan'>).enrollment,
          started: Date.now(),
          plan: row.detail.plan,
          zone: row.detail.plan?.plan.zone ?? 'UTC',
          id: uuid(),
        })
      case 'alerts': {
        const watch = row.entry.watch
        if (!watch) throw Error('Open an active agreement.')
        watch.policy = (p as Param<'alerts'>).policy
        return watch
      }
      case 'alertDetails':
        return row.entry.notices ?? []
      case 'readAlerts': {
        const touched =
          row.entry.notices?.filter((n) => (p as Param<'readAlerts'>).ids.includes(n.id)) ?? []
        for (const item of touched) item.read = true
        return touched
      }
      case 'statements':
        return statements.get(review + (p as Param<'statements'>).month) ?? []
      case 'saveStatement': {
        const input = p as Param<'saveStatement'>
        const key = review + input.month
        const old = statements.get(key) ?? []
        const saved = {
          id: input.operation,
          settings: input.settings,
          run: review,
          revision: old.length + 1,
          created: Date.now(),
        }
        statements.set(key, [...old, saved])
        return saved
      }
      case 'statement': {
        const input = p as Param<'statement'>
        const saved = statements.get(review + input.month)?.find((r) => r.id === input.report)
        if (!row.live || !saved) throw Error('Reopen monitoring.')
        return performanceReport(row.entry.title, row.live, input.month, saved.settings)
      }
      case 'live':
        return row.live ?? null
      case 'remove':
        reviews.delete(review)
        return { removed: true }
      default:
        throw Error('Open Tzu in Atlassian to use this action.')
    }
  }
  return {
    local: true,
    sandbox: !!showcase,
    origin: window.location.origin,
    open: (path) => {
      if (showcase && /^\/browse\/JRASERVER-\d+$/.test(path))
        window.open('https://jira.atlassian.com' + path, '_blank', 'noopener,noreferrer')
    },
    navigate: move,
    async call<K extends Method>(name: K, payload: Input<K>): Promise<Output<K>> {
      return structuredClone(respond(name, payload)) as Output<K>
    },
  }
}
