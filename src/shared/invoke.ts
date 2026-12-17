import type { Run, Snapshot, Terms } from '@/engine/types'
import type { Schedule } from '@/forecast/roster'
import type { Prediction } from '@/forecast/simulate'
import type { Brief, Finding, Mapping, PageReading, Project } from '@/shared/insights'
import type { Feed } from '@/shared/operations'
import type {
  Actual,
  Choice,
  Enrollment,
  Entry,
  Journal,
  LiveResult,
  Notice,
  Plan,
  PlanRecord,
  Policy,
  Watch,
} from '@/shared/portfolio'
import type {
  Analysis,
  Configuration,
  Decision,
  Discovery,
  Intake,
  Progress,
  ReaderAccess,
  Report,
  ReportSettings,
  ReviewData,
  Source,
  Suggestion,
} from '@/shared/review'
import type { JiraStaffing } from '@/shared/staffing'

export type Ready = {
  analysis: Analysis
  results: Run[]
  expires: number
  published?: { id: string; model: import('@/reports/model').Model }
}
export type Saved = { id: string; ready: boolean }
export type IndexItem = { id: string; page: string; version: number; created: number }
export type Api = {
  investigate: (
    input: import('@/shared/investigation').Question,
  ) => import('@/shared/investigation').Investigation
  recordDelivery: (
    input: import('@/shared/investigation').DeliverySave,
  ) => import('@/shared/investigation').DeliveryFile
  savedDelivery: (input: {
    review: string
    id: string
  }) => import('@/shared/investigation').DeliveryFile
  confirmDelivery: (input: {
    review: string
    id: string
    enrollment: Enrollment
    scope?: import('@/shared/investigation').DeliveryScope
  }) => Watch
  deliveryProgress: (input: { review: string }) => import('@/shared/investigation').DeliveryProgress
  deliveryReport: (input: {
    review: string
    selection?: string
    inquiry: string
    stamp: string
    revision: number
    settings: ReportSettings
    operation: string
    save: boolean
    record?: string
  }) => {
    report: Report
    data: import('@/shared/investigation').Investigation
    term: import('@/shared/insights').Obligation
  }
  linkReview: (input: {
    review: string
    kind: 'obligation' | 'amendment'
    operation: string
    digest: string
    version: number
    text?: string
  }) => { review: string; installation: string }
  capacity: (input: { review: string; pool: string }) => import('@/engine/team').Load
  interpret: (input: { review: string; offset: number }) => PageReading
  match: (input: { review: string; snapshot: string; metric?: 'reply' | 'resolution' }) => {
    mapping?: Mapping
    problem?: string
  }
  forecast: (input: { review: string; run: string; plan: Schedule; offer?: Terms }) => {
    id: string
    output?: Prediction
  }
  projection: (input: { review: string; run: string; id: string }) => {
    id: string
    output?: Prediction
  }
  analyze: (input: { review: string; run: string }) => Finding
  welcome: (input: { cursor?: string }) => {
    next?: string
    jira: boolean
    installation: string
    recent: Entry[]
  }
  alerts: (input: { review: string; watch: string; policy: Policy }) => Watch
  readFeed: (input: { review: string }) => Feed | null
  changeFeed: (input: {
    review: string
    previous: string | null
    connect?: { team: string; publicKey: string }
  }) => Feed | null
  actuals: (input: { review: string; watch: string; revision?: number }) => Journal
  recordActuals: (input: {
    review: string
    watch: string
    revision: number
    records: Actual[]
  }) => Journal
  alertDetails: (input: { review: string }) => Notice[]
  readAlerts: (input: { review: string; ids: string[] }) => Notice[]
  saveStatement: (input: {
    review: string
    month: string
    snapshot: string
    settings: ReportSettings
    operation: string
  }) => Report
  statements: (input: { review: string; month: string }) => Report[]
  statement: (input: {
    review: string
    month: string
    report: string
  }) => import('@/reports/model').Model
  live: (input: { review: string }) => LiveResult | null
  refresh: (input: { review: string }) => { queued: boolean }
  plan: (input: {
    review: string
    plan: Plan
    revision: number
    choice?: Choice
    reason: string
    notify: boolean
  }) => PlanRecord
  confirmPlan: (input: { review: string; id: string; enrollment: Enrollment }) => Watch
  find: (input: { query: string }) => Discovery[]
  projects: (input: { review: string }) => Project[]
  organizations: (input: {
    review: string
    project: string
  }) => { field: string; organizations: { id: string; name: string }[] } | null
  authors: (input: {
    review: string
    project: string
  }) => { id: string; name: string; automated: boolean }[]
  examples: (input: { review: string; project?: string }) => { key: string; created: number }[]
  probe: (input: { review: string; key: string }) => {
    key: string
    service: string
    created: number
    publicReplies: number
    customer: number
    internal: number
    unidentified: number
    authors: string[]
  }
  preview: (input: { page: string }) => Source
  intake: (input: Intake) => { review: string; installation: string }
  create: (input: { page: string; version: number }) => { review: string; installation: string }
  audit: (input: { review: string }) => import('@/shared/review').AuditEvent[]
  updatedPage: (input: { review: string; version: number; digest: string }) => {
    review: string
    installation: string
  }
  open: (input: { review: string; history?: boolean }) => ReviewData
  start: (input: { review: string; settings: Configuration }) => Progress
  resume: (input: { review: string; collection: string }) => Progress
  recover: (input: { review: string; run: string }) => Configuration
  correct: (input: {
    review: string
    run?: string
    snapshot: string
    ticket: string
    event?: string
    reason: string
    reference: string
  }) => Saved
  save: (input: { review: string; snapshot: string; scenarios: Terms[] }) => Saved
  result: (input: { review: string; run: string; report?: string }) =>
    | (Ready & {
        editableUntil?: number
        reports: Report[]
        decisions: Decision[]
        brief?: Brief
        staffing?: JiraStaffing
        roster?: Schedule
      })
    | null
  decide: (input: {
    review: string
    run: string
    selected: number
    reason: string
    status: Decision['status']
    notify?: boolean
    enrollment?: Enrollment
    follow?: { id?: string }
    revision: number
  }) => Decision
  report: (input: {
    review: string
    run: string
    settings: ReportSettings
    decision?: number
    forecast?: string
    operation: string
  }) => Report
  export: (input: { review: string; report: string }) => { report: Report; ready: Ready }
  readers: (input: { review: string }) => { account: string; grants: ReaderAccess[] }[]
  invite: (input: {
    review: string
    account: string
    remove: boolean
    grants?: ReaderAccess[]
  }) => { saved: boolean }
  chat: (input: { review: string; prompt: string; run?: string }) => Suggestion
  remove: (input: { review: string }) => { removed: boolean }
}
export type Method = keyof Api
export type Input<K extends Method> = Parameters<Api[K]>[0]
export type Output<K extends Method> = ReturnType<Api[K]>
export type Envelope<T> =
  | { ok: true; data: T }
  | { ok: false; message: string; code: string; cursor?: string; part?: string }
export type Bridge = { [K in Method]: (input: Input<K>) => Envelope<Output<K>> }
export type Evidence = {
  snapshot: Snapshot
  settings: Configuration
  review: string
  expires: number
}
