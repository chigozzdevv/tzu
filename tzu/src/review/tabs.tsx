import { CalendarDays } from 'lucide-react'
import { type ReactNode, useEffect, useState } from 'react'
import { Heading, useDesk } from '@/web/desk'

const names = ['Impact', 'Evidence', 'Counteroffer', 'Decision', 'Report'] as const
export type Tab = (typeof names)[number]
export function useTabs(initial?: Tab) {
  const { tabs, path } = useDesk()
  const [tab, set] = useState<Tab>(initial ?? (tabs.get(path) as Tab) ?? 'Impact')
  useEffect(() => {
    if (path !== '/inbox') tabs.set(path, tab)
  }, [tabs, path, tab])
  function go(target: Tab) {
    set(target)
    tabs.set(path, target)
  }
  return { tab, go }
}
export function Tabs({
  title,
  subtitle,
  active,
  tab,
  go,
  children,
  onTitle,
}: {
  title: string
  subtitle: string
  active: boolean
  children: ReactNode
  onTitle: () => void
} & ReturnType<typeof useTabs>) {
  return (
    <section className="assessment">
      <Heading title={title} status={active ? 'Original review' : 'In review'} onTitle={onTitle} />
      <div className="rail">
        <div role="tablist" aria-label="Contract review">
          {names.map((name, i) => (
            <button
              key={name}
              id={'tab-' + name}
              type="button"
              className="bare"
              role="tab"
              aria-selected={tab === name}
              aria-controls="review-body"
              tabIndex={tab === name ? 0 : -1}
              onClick={() => go(name)}
              onKeyDown={(e) => {
                const to = { ArrowLeft: (i + 4) % 5, ArrowRight: (i + 1) % 5, Home: 0, End: 4 }[
                  e.key
                ]
                if (to === undefined) return
                e.preventDefault()
                const target = names[to] ?? 'Impact'
                go(target)
                document.getElementById('tab-' + target)?.focus()
              }}
            >
              {name}
            </button>
          ))}
        </div>
        <small>
          <CalendarDays size={14} />
          {subtitle}
        </small>
      </div>
      <div
        role="tabpanel"
        key={tab}
        id="review-body"
        aria-labelledby={'tab-' + tab}
        className="appear"
      >
        {children}
      </div>
    </section>
  )
}
