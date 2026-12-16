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
