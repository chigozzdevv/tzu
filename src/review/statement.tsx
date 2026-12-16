import { useEffect, useState } from 'react'
import type { Model } from '@/reports/model'
import { performanceReport } from '@/reports/monthly'
import { ReportView } from '@/review/report'
import type { LiveResult } from '@/shared/portfolio'
import type { ReportEntry, ReviewData } from '@/shared/review'
import { ContractLinks } from '@/ui/contract-links'
import { Heading, useDesk } from '@/ui/desk'
import { Spinner } from '@/ui/spinner'

export function Statement({
  data,
  live,
  month,
  close,
}: {
  data: ReviewData
  live: LiveResult
  month: string
  close: () => void
}) {
  const { client } = useDesk()
  const {
    review: { id: review },
    source: { title },
  } = data
  return (
    <>
      <Heading title={title} status="Active" backLabel="Back to monitoring" onBack={close}>
        <ContractLinks data={data} />
      </Heading>
      <ReportView
        active
        monthly
        build={(options) => performanceReport(title, live, month, options)}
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
    </>
  )
}

export function SavedStatement({ data, item }: { data: ReviewData; item?: ReportEntry }) {
  const { client } = useDesk()
  const [model, show] = useState<Model>()
  const [error, fail] = useState('')
  const review = data.review.id
  const month = item?.month
  useEffect(() => {
    if (!item?.month) return
    const { month, id: report } = item
    let active = true
    show(undefined)
    fail('')
    client
      .call('statement', { review, month, report })
      .then((result) => {
        if (active) show(result)
      })
      .catch((e: unknown) => {
        if (active) fail(e instanceof Error ? e.message : 'This report is unavailable.')
      })
    return () => {
      active = false
    }
  }, [client, review, item])
  return (
    <>
      <Heading title={data.source.title} />
      {error || !month || !item ? (
        <p role="alert">{error || 'This report is unavailable.'}</p>
      ) : model ? (
        <ReportView
          monthly
          initial={item}
          build={() => model}
          open={() => client.call('statement', { review, month, report: item.id })}
        />
      ) : (
        <Spinner />
      )}
    </>
  )
}
