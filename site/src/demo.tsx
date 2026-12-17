import { type ContextType, useMemo, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { type Tab, TabNavigation } from '@/review/tabs'
import { localClient } from '@/samples/local'
import { Picker } from '@/site/picker'
import { examples } from '@/site/scenarios'
import {
  initialScenario,
  isScenario,
  isView,
  type Scenario,
  sandboxUrl,
  type View,
} from '@/site/tour'
import { entryPath, reviewPath } from '@/ui/client'
import { type Connect, Workspace } from '@/workspace/workspace'
import '@/workspace/styles'
import '@/site/preview.css'

const params = new URLSearchParams(location.search)
const guided = window.parent !== window && params.has('tour')
const view = params.get('view')
const start = initialScenario()
const send = (message: string | { height: number }) =>
  window.parent.postMessage(message, location.origin)

function sandbox(onChange: (next: Scenario) => void) {
  let path = ''
  let review = ''
  let select: ((tab: Tab) => void) | undefined
  let requested: Tab | undefined
  let switchTo: ((next: Scenario, view: View) => void) | undefined
  const navigation: ContextType<typeof TabNavigation> = {
    subscribe(current, choose) {
      if (current !== review) return () => {}
      select = choose
      if (requested) {
        const next = requested
        requested = undefined
        choose(next)
      }
      return () => {
        select = undefined
      }
    },
    selected(current, tab) {
      if (guided && current === review && isView(tab)) send(tab)
    },
  }
  const connect: Connect = async (move) => {
    const client = localClient(move, examples(!guided && view === 'Trial' ? start : undefined))
    const { recent } = await client.call('welcome', {})
    const destinations = new Map<string, string>(recent.map((item) => [item.page, entryPath(item)]))
    function route(key: string) {
      const to = destinations.get(key)
      if (!to) throw Error('Missing sandbox example.')
      return to
    }
    function visit(next: string, mode?: 'overlay') {
      const entry = recent.find((item) => next.startsWith(reviewPath(item.id)))
      const page = entry?.page.replace(/-monitor$/, '')
      if (isScenario(page)) {
        onChange(page)
        if (!guided && initialScenario() !== page) history.replaceState(null, '', sandboxUrl(page))
        if (/^\/reviews\/[a-f0-9-]+\/runs\/[a-f0-9-]+$/.test(next)) destinations.set(page, next)
        review = route(page)
      }
      path = next
      move(next, mode)
    }
    client.navigate = visit
    switchTo = (scenario, target) => {
      onChange(scenario)
      review = route(scenario)
      window.scrollTo(0, 0)
      if (target === 'Active') {
        requested = undefined
        visit(route(scenario + '-monitor'), path === review ? 'overlay' : undefined)
      } else if (path === review && select) select(target)
      else {
        requested = target
        visit(review)
      }
    }
    path = review = route(start)
    if (!guided) {
      if (view === 'Contract') {
        const entry = recent.find((item) => item.page === start)
        if (entry) path = reviewPath(entry.id) + '/source'
      }
      if (view === 'Trial' || view === 'Counteroffer') requested = 'Counteroffer'
      if (view === 'Evidence' || view === 'Report') requested = view
      return { client, initial: path }
    }
    function show(event: MessageEvent) {
      if (event.origin !== location.origin || event.source !== window.parent) return
      const message = event.data
      if (isScenario(message?.scenario) && isView(message?.view))
        switchTo?.(message.scenario, message.view)
    }
    return {
      client,
      initial: path,
      listen() {
        document.documentElement.setAttribute('data-tour', '')
        const observer = new ResizeObserver(([entry]) => {
          if (entry) send({ height: entry.contentRect.height })
        })
        observer.observe(document.body)
        window.addEventListener('message', show)
        send('ready')
        return () => {
          observer.disconnect()
          window.removeEventListener('message', show)
          document.documentElement.removeAttribute('data-tour')
        }
      },
    }
  }
  return { connect, navigation, choose: (next: Scenario) => switchTo?.(next, 'Impact') }
}

function Sandbox() {
  const [scenario, setScenario] = useState(start)
  const { connect, navigation, choose } = useMemo(() => sandbox(setScenario), [])
  return (
    <TabNavigation.Provider value={navigation}>
      {!guided && (
        <div className="demo-bar">
          <a href="/" aria-label="Back to Tzu">
            ← Tzu sandbox
          </a>
          <Picker
            scenario={scenario}
            onSelect={(next) => {
              history.replaceState(null, '', sandboxUrl(next))
              choose(next)
            }}
          />
          <a href="/setup/#sources" target="_blank" rel="noreferrer">
            Data sources ↗
          </a>
        </div>
      )}
      <Workspace connect={connect} />
    </TabNavigation.Provider>
  )
}
const root = document.getElementById('root')
if (root) createRoot(root).render(<Sandbox />)
