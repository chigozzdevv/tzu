import type { Ready } from '@/shared/invoke'
import type { Decision, Report, ReportSettings } from '@/shared/review'

export type Session = Ready & { reports: Report[]; decisions: Decision[] }
export type Actions = {
  report: (state: Session, settings: ReportSettings, operation: string) => Promise<Report>
  export: (state: Session, report: Report) => Promise<Ready>
  copy: (run: string, report?: string) => Promise<void>
}
