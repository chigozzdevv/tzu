import { useEffect, useState } from 'react'
import { unitsOf } from '@/reports/delivery'
import type { DeliveryProgress } from '@/shared/investigation'
import { dateLabel } from '@/shared/portfolio'
import { useDesk } from '@/ui/desk'
import { timestamp } from '@/ui/format'

const titles = {
  tracking: 'Delivery in progress',
  achieved: 'Delivery target reached',
  risk: 'Delivery at risk',
  missed: 'Delivery target missed',
}
export function DeliveryStatus({ review }: { review: string }) {
  const { client } = useDesk()
  const [result, show] = useState<DeliveryProgress>()
  const [problem, warn] = useState('')
  useEffect(() => {
    let live = true
    let attempt = 0
    function update() {
      const n = ++attempt
      show(undefined)
      warn('')
      void client
        .call('deliveryProgress', { review })
        .then((data) => {
          if (live && n === attempt) show(data)
        })
        .catch((e) => {
          if (live && n === attempt)
            warn(e instanceof Error ? e.message : 'Could not verify delivery progress.')
        })
    }
    function resume() {
      if (!document.hidden) update()
    }
    update()
    document.addEventListener('visibilitychange', resume)
    return () => {
      live = false
      document.removeEventListener('visibilitychange', resume)
    }
  }, [client, review])
  if (problem) return <p role="alert">{problem}</p>
  if (!result) return <p role="status">Checking delivery…</p>
  const { done, target, unit, through, source, items } = result
  const outstanding = items?.filter((item) => item.done === undefined)
  return (
    <section className="delivery-status">
      <h2>{titles[result.status]}</h2>
      <p>
        {done} of {unitsOf(unit, target)} completed by {dateLabel(through)} · {source}
      </p>
      <progress aria-label="Delivery progress" max={target} value={Math.min(target, done)} />
      <div className="tc-row">
        <strong>{Math.max(0, target - done)} remaining</strong>
        <small>Checked {timestamp(result.checked, 'UTC')}</small>
      </div>
      {result.changed && <p>The set of matching Jira tickets changed.</p>}
      {!!outstanding?.length && (
        <>
          <h3>
            {result.open} open · {result.blocked} blocked · {result.overdue} overdue
          </h3>
          {outstanding.slice(0, 8).map((item) => (
            <div className="obligation" key={item.key}>
              <button
                className="tc-link"
                type="button"
                onClick={() => client.open('/browse/' + item.key)}
              >
                {item.key}
              </button>
              <span>
                {item.status}
                {item.due ? ' · ' + dateLabel(item.due) : ''}
              </span>
            </div>
          ))}
        </>
      )}
    </section>
  )
}
