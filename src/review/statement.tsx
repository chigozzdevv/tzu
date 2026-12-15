import { useEffect, useState } from 'react'
import { performanceReport } from '@/reports/monthly'
import { ReportView } from '@/review/report'
import type { LiveResult } from '@/shared/portfolio'
import type { Report } from '@/shared/review'
import { Heading, useDesk } from '@/ui/desk'
import { Spinner } from '@/ui/spinner'

export function Statement({
  review,
  title,
  live,
  month,
  close,
}: {
  review: string
  title: string
  live: LiveResult
  month: string
  close: () => void
}) {
  const { client } = useDesk()
  const [saved, set] = useState<Report[]>()
  const [error, fail] = useState(false)
  useEffect(() => {
    let active = true
    client
      .call('statements', { review, month })
      .then((items) => {
        if (active) set(items)
      })
      .catch(() => {
        if (active) fail(true)
      })
    return () => {
      active = false
    }
  }, [client, review, month])
  return (
    <>
      <Heading title={title} status="Active" onBack={close} />
      {error ? (
        <p role="alert">Could not verify the report history. Reopen monitoring to retry.</p>
      ) : saved ? (
        <ReportView
          active
          monthly
          build={(options) => performanceReport(title, live, month, options)}
          items={saved}
          draft={async (options) => {
            const current = await client.call('live', { review })
            if (current?.snapshot.id !== live.snapshot.id)
              throw Error('The latest check changed. Reopen monitoring.')
            return performanceReport(title, current, month, options)
          }}
          save={(settings, operation) =>
            client.call('saveStatement', {
              review,
              month,
              snapshot: live.snapshot.id,
              operation,
              settings,
            })
          }
          open={(item) => client.call('statement', { review, month, report: item.id })}
        />
      ) : (
        <Spinner />
      )}
    </>
  )
}
