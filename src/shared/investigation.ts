import type { DeliveryResult } from '@/engine/delivery'
import type { Load } from '@/engine/team'
import type { Project } from '@/shared/insights'

export const units = [
  'feature',
  'story',
  'task',
  'bug',
  'epic',
  'issue',
  'pull request',
  'milestone',
] as const
export type Work = {
  unit: (typeof units)[number]
  quantity?: number
  days?: number
  project?: string
  code?: boolean
  planTitle?: string
  chart?: 'bars' | 'trend' | 'cumulative' | 'table'
}
export type Question = {
  review: string
  inquiry: string
  project?: string
  type?: string
  days?: number
  quantity?: number
  confirmed?: boolean
  preview?: boolean
}
export type Inquiry = {
  passage: string
  work: Work
  due?: string
  condition?: boolean
}
export type Workload = {
  committed?: Load
  team: string
  shifts?: { month: string; hours: number }
  worked?: { month: string; hours: number }
  payroll?: { month: string; cents: number }
}
export type Investigation = {
  history?: import('@/engine/delivery').History
  series?: import('@/engine/delivery').Series
  stamp?: string
  selection?: DeliveryRecord
  checked: number
  quantity?: number
  days?: number
  reference?: { id: string; title: string; version: number }
  projects?: Project[]
  project?: Project
  types?: { id: string; name: string }[]
  type?: { id: string; name: string }
  issue?: string
  clarify?: boolean
  selected?: boolean
  other?: { count: number; hours?: number }
  result?: DeliveryResult
  work?: Workload
  code?: { linked: number; open: number }
  repository?: { through: string; merged: number; open: number; project: string }
  gaps: string[]
  cancelled?: number
  samples?: string[]
}
export type Alternative = { quantity: number; days: number }
export type DeliveryRecord = {
  id: string
  inquiry: string
  revision: number
  created: number
  offer?: Alternative
  choice?: import('@/shared/portfolio').Choice
  reason: string
  notify: boolean
  term: import('@/shared/insights').Obligation
}
export type DeliveryScope = { kind: 'project' | 'new' | 'keys' | 'epic' | 'label'; value: string }
export type DeliveryBinding = {
  project: string
  type?: string
  scope?: DeliveryScope
  target: number
  unit: Work['unit']
  from: number
  end: number
  connection?: string
}
export type DeliveryProgress = {
  checked: number
  target: number
  unit: Work['unit']
  through: string
  done: number
  total: number
  overdue: number
  blocked: number
  open: number
  status: 'achieved' | 'risk' | 'tracking' | 'missed'
  changed: boolean
  source: string
  items?: import('@/engine/delivery').WorkItem[]
}
export type DeliveryFile = { record: DeliveryRecord; data: Investigation }
export type DeliverySave = {
  review: string
  inquiry: string
  stamp: string
  revision: number
  offer?: Alternative
  choice?: import('@/shared/portfolio').Choice
  reason: string
  notify: boolean
}
