import type { Snapshot, Terms } from '@/engine/types'
import type { PlanRecord, Watch } from '@/shared/portfolio'

export type Passage = {
  id: string
  text: string
  location: string
  state: 'candidate' | 'clarify' | 'unsupported'
  minutes?: number
  target?: number
  metric?: 'resolution'
  workHours?: boolean
  businessDays?: number
  blocked?: boolean
  withdrawn?: boolean
}
export type Intake = {
  documents: { title: string; text: string; kind: 'text' | 'file' }[]
  page?: { id: string; version: number }
}
export function clauseDocument(text: string): Intake['documents'][number] {
  const [heading] = text.split(/[\r\n]|(?<!\.\p{L})\.(?=\s|$)/u, 1)
  return { text, title: heading?.slice(0, 72).trim() || 'Contract', kind: 'text' }
}
export type Source = {
  kind?: 'text' | 'file' | 'combined'
  id: string
  title: string
  version: number
  space: string
  digest: string
  passages: Passage[]
}
export type Scope = {
  project: string
  customerField: string
  customer: string
  organization?: string
  serviceField: string
  support: string[]
  bots: string[]
  from: string
  through: string
  zone: string
}
export type RecordRef = {
  id: string
  page: string
  version: number
  digest: string
  expires: number
}
export type ReaderAccess = 'contract' | 'evidence' | 'finance' | 'decisions'
export type Link = {
  agreement: string
  parent: string
  kind: 'obligation' | 'amendment'
  watch: string
}
export type Review = RecordRef & {
  agent?: true
  link?: Link
  permissions?: { account: string; grants: ReaderAccess[] }[]
  direct?: boolean
  owner: string
  created: number
  viewers: string[]
}
export type Effective = { id: string; terms: Terms; created: number; run: string; passage: string }
export type Configuration = {
  scope: Scope
  /** Collect Jira resolution dates without reading or classifying public replies. */
  resolutionOnly?: true
  passage: string
  assumption: string
  single?: string
  effective?: string
}
export type Analysis = {
  id: string
  created: number
  review: string
  source: RecordRef
  settings: Configuration
  snapshot: Snapshot
  scenarios: Terms[]
  engine: string
}
export type Decision = {
  notify?: boolean
  id: string
  run: string
  selected: number
  reason: string
  status: 'revise' | 'defer' | 'approve' | 'active'
  created: number
  revision: number
}
export type ReportSettings = {
  audience: 'Negotiation' | 'Executive' | 'Operations'
  charts: boolean
  evidence: boolean
  detailed: boolean
}
export type ReportTable = {
  columns: string[]
  rows: string[][]
  widths?: number[]
  left?: number[]
  notes?: string[]
}
export type Report = {
  modelVersion?: 1
  outlook?: { id: string; heading: string; lines: string[]; table?: ReportTable }
  insight?: string
  decision?: Decision
  id: string
  run: string
  settings: ReportSettings
  created: number
  revision: number
}
export type ReportEntry = Pick<Report, 'id' | 'run' | 'created' | 'settings' | 'revision'> & {
  month?: string
}

export type AuditEvent = {
  id: string
  action: string
  at: number
  actor: string
  record?: string
  revision?: number
}
export type ReviewData = {
  deliveryReports?: Report[]
  delivery?: import('@/shared/investigation').DeliveryRecord
  activeScope?: Scope
  amendment?: { scope?: Scope; terms?: Terms; plan?: PlanRecord }
  previous?: Source
  link?: Link
  replacedBy?: string
  activeSource?: boolean
  grants?: ReaderAccess[]
  ai?: boolean
  watch?: Watch
  plan?: PlanRecord
  source: Source
  review: RecordRef
  canEdit: boolean
  jira: boolean
  installation: string
  changed: boolean
  rules: Effective[]
  runs: string[]
  runDates?: Record<string, number>
  archivedRuns?: string[]
  reports: ReportEntry[]
  decisions: Decision[]
}
export type Progress = {
  collection: string
  done: number
  total: number
  gaps: string[]
  snapshot?: Snapshot
  settings?: Configuration
}
export type Discovery = {
  id: string
  title: string
  version: number
  space?: string
  updated?: string
}
export type Suggestion = {
  tool: 'read_contract' | 'gather_context' | 'simulate' | 'optimize' | 'generate_report'
  view: 'summary' | 'changes' | 'table' | 'chart' | 'timeline' | 'impact'
  ticket?: string
  changes?: { service: string; minutes: number }[]
  group?: 'excluded' | 'missed'
}
