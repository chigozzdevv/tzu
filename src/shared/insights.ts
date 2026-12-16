export type Obligation = {
  passage: string
  quote: string
  kind: 'reply' | 'resolution' | 'lease' | 'delivery' | 'other'
  subject: string
  question?: string
  minutes?: number
  target?: number
  working?: boolean
  amount?: number
  charge?: number
  currency?: string
  due?: string
  months?: number
  work?: import('@/shared/investigation').Work
  inquiry?: string
}
export type Project = { key: string; name: string }
export type Reading = {
  summary: string
  terms: Obligation[]
  customer?: string
  project?: string
  projectScope?: string
}
export type PageReading = {
  reading?: Reading
  projects: Project[]
  automatic?: boolean
  next?: number
  problem?: string
}
export type Mapping = {
  matches: { service: string; passage: string; minutes: number; reason: string }[]
  question?: string
}
export type Brief = {
  impact: string
  evidence: string
  negotiation: string
  executive: string
  operations: string
  focus: 'missed' | 'unknown' | 'excluded' | 'all'
  month: string
  alternative?: { service: string; minutes: number }
}
export type Finding = { brief?: Brief; problem?: string }
