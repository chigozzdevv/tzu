import { CalendarDays } from 'lucide-react'
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import { TabDrafts } from '@/review/tab-drafts'
import type { ReviewData } from '@/shared/review'
import { ContractLinks } from '@/ui/contract-links'
import { Heading, useDesk } from '@/ui/desk'

const names = ['Impact', 'Evidence', 'Counteroffer', 'Decision', 'Report'] as const
export type Tab = (typeof names)[number]
export const TabNavigation = createContext<{
  subscribe: (path: string, select: (tab: Tab) => void) => () => void
  selected: (path: string, tab: Tab) => void
} | null>(null)

export function useTabs(initial?: Tab) {
  const navigation = useContext(TabNavigation)
  const { tabs, path } = useDesk()
  const [tab, set] = useState<Tab>(initial ?? (tabs.get(path) as Tab) ?? 'Impact')
  useEffect(() => {
    if (path !== '/inbox') tabs.set(path, tab)
  }, [tabs, path, tab])
  function go(target: Tab) {
    set(target)
    tabs.set(path, target)
    navigation?.selected(path, target)
  }
  return { tab, go }
}
type FrameProps = {
  data: ReviewData
  refresh?: () => void
  tools?: ReactNode
  active: boolean
  children: ReactNode
}

export function ReviewFrame({ data, active, tools, refresh, children }: FrameProps) {
  return (
    <section className="assessment">
      <Heading title={data.source.title} status={active ? 'Original review' : 'In review'}>
        <ContractLinks data={data} refresh={refresh}>
          {tools}
        </ContractLinks>
      </Heading>
      {children}
    </section>
  )
}

export function Tabs({
  subtitle,
  preserve,
  tab,
  go,
  children,
  ...frame
}: FrameProps & { subtitle: string; preserve?: boolean } & ReturnType<typeof useTabs>) {
  const navigation = useContext(TabNavigation)
  const { path } = useDesk()
  const rail = useRef<HTMLDivElement>(null)
  const previous = useRef(tab)
  useLayoutEffect(() => {
    const changed = previous.current !== tab
    previous.current = tab
    const row = rail.current
    if (!changed || !row || navigation) return
    if (row.getBoundingClientRect().top < 0) {
      row.parentElement?.scrollIntoView({ block: 'start', behavior: 'instant' })
    }
    const selected = row.querySelector<HTMLButtonElement>('[aria-selected="true"]')
    selected?.focus({ preventScroll: true })
    if (selected?.parentElement) {
      const list = selected.parentElement
      const bounds = list.getBoundingClientRect()
      const target = selected.getBoundingClientRect()
      if (target.left < bounds.left) list.scrollLeft += target.left - bounds.left
      else if (target.right > bounds.right) list.scrollLeft += target.right - bounds.right
    }
  }, [navigation, tab])
  useEffect(() => navigation?.subscribe(path, go), [navigation, path, go])
  return (
    <ReviewFrame {...frame}>
      <div className="rail" ref={rail}>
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
        {tab !== 'Decision' && tab !== 'Report' && (
          <small>
            <CalendarDays size={14} />
            {subtitle}
          </small>
        )}
      </div>
      <TabDrafts key={frame.data.review.id}>
        <div
          role="tabpanel"
          key={preserve ? 'review' : tab}
          id="review-body"
          aria-labelledby={'tab-' + tab}
          className="appear"
        >
          {children}
        </div>
      </TabDrafts>
    </ReviewFrame>
  )
}
