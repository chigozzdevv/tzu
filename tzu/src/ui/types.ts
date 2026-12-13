import type { Terms } from '@/engine/types'
import type { Ready } from '@/shared/invoke'
import type { Decision, Report, ReportSettings, Suggestion } from '@/shared/review'

export type Session = Ready & { reports: Report[]; decisions: Decision[] }
export type Actions = {
  run: (scenarios: Terms[]) => Promise<Session | undefined>
  decide: (
    state: Session,
    selected: number,
    reason: string,
    status: Decision['status'],
  ) => Promise<Decision>
  report: (state: Session, settings: ReportSettings, operation: string) => Promise<Report>
  export: (state: Session, report: Report) => Promise<Ready>
  ask: (prompt: string, run: string) => Promise<Suggestion>
  issue?: (key: string) => void
  copy?: (run: string, report?: string) => Promise<void>
}
export type Tab = 'Comparison' | 'Evidence' | 'Decision' | 'Reports'
export type Filter =
  | 'all'
  | 'changed'
  | 'left'
  | 'entered'
  | 'new-miss'
  | 'excluded'
  | 'missed'
  | 'met'
  | 'unknown'
  | 'scope'
  | 'pending'
