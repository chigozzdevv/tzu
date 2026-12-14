import type { Output, Ready } from '@/shared/invoke'
import type { Report, ReportSettings } from '@/shared/review'

export type Session = NonNullable<Output<'result'>>
export type Actions = {
  report: (
    state: Session,
    settings: ReportSettings,
    operation: string,
    forecast?: string,
  ) => Promise<Report>
  export: (state: Session, report: Report) => Promise<Ready>
  copy: (run: string, report?: string) => Promise<void>
}
