import { MessageSquare, Plus } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Output } from '@/shared/invoke'
import { Brand } from '@/ui/brand'
import type { Client } from '@/ui/client'
import { DeskContext } from '@/ui/desk'
import { Spinner } from '@/ui/spinner'
import { Access } from '@/web/access'
import { Home } from '@/web/home'
import { Inbox } from '@/web/inbox'
import { Intake } from '@/web/intake'
import { Review } from '@/web/review'

const dashboard = (path: string) => ['/', '/sample', '/contracts'].includes(path)
export function Screen({ path, client }: { path: string; client: Client }) {
  if (path === '/new') return <Intake />
  if (path === '/inbox') return <Inbox />
  const monthly = /^\/reviews\/([a-f0-9-]+)\/statements\/([a-f0-9-]+)\/?$/.exec(path)
  if (monthly?.[1])
    return <Review client={client} review={monthly[1]} mode="statement" report={monthly[2]} />
  const ids =
    /^\/reviews\/([a-f0-9-]+)(?:\/runs\/([a-f0-9-]+)(?:\/reports\/([a-f0-9-]+))?|\/(active|alerts|schedule|source|history))?\/?$/.exec(
      path,
    )
  if (ids?.[1])
    return <Review client={client} review={ids[1]} run={ids[2]} report={ids[3]} mode={ids[4]} />
  return <Home />
}
export function Workspace({ preview = false }: { preview?: boolean }) {
  const [client, setClient] = useState<Client>()
  const [path, setPath] = useState('/')
  const [locked, lock] = useState('')
  const [issue, warn] = useState('')
  const [site, load] = useState<Output<'welcome'>>()
  const [version, update] = useState(0)
  const reload = useCallback(() => update((n) => n + 1), [])
  const historyStack = useRef<string[]>([])
  const tabs = useRef(new Map<string, string>())
  const pathRef = useRef('/')
  const replacing = useRef('')
  const frame = useRef('/')
  useEffect(() => {
    let live = true
    let stop: (() => void) | undefined
    function move(next: string) {
      if (!live) return
      if (next === replacing.current) {
        replacing.current = ''
        pathRef.current = next
        setPath(next)
        return
      }
      replacing.current = ''
      if (
        next !== '/inbox' &&
        !(pathRef.current === '/inbox' && historyStack.current.at(-1) === next)
      )
        frame.current = next
      if (dashboard(next)) historyStack.current = []
      else if (historyStack.current.at(-1) === next) historyStack.current.pop()
      else if (
        next !== pathRef.current &&
        !(pathRef.current === '/new' && next.startsWith('/reviews/'))
      )
        historyStack.current.push(pathRef.current)
      pathRef.current = next
      setPath(next)
      lock('')
      reload()
      window.scrollTo(0, 0)
    }
    async function connect() {
      if (preview || window.self === window.top) {
        const { localClient } = await import('@/samples/local')
        if (live) setClient(localClient(move, preview || window.location.pathname === '/sample'))
        return
      }
      const { connect } = await import('@/web/bridge')
      const { history, client } = await connect((message) => {
        if (live) {
          lock(message)
          load(undefined)
        }
      })
      if (!live) return
      setClient(client)
      const initial = history.location.pathname
      const parent = /^(\/reviews\/[a-f0-9-]+\/runs\/[a-f0-9-]+)\/reports\//.exec(initial)?.[1]
      if (parent) {
        pathRef.current = parent
        tabs.current.set(parent, 'Report')
      }
      move(initial)
      stop = history.listen(({ pathname }) => move(pathname))
    }
    void connect().catch(() => {
      if (live) lock('Open the workspace through the Atlassian app switcher.')
    })
    return () => {
      live = false
      stop?.()
    }
  }, [preview, reload])
  useEffect(() => {
    if (!client) return
    let live = true,
      reading = false
    const check = async () => {
      if (!live || reading || document.hidden) return
      reading = true
      try {
        const data = await client.call('welcome', {})
        if (live) {
          load(data)
          warn('')
        }
      } catch {
        if (live) {
          load(undefined)
          warn('Could not load your contracts.')
        }
      } finally {
        reading = false
      }
    }
    const visible = () => {
      if (!document.hidden) void check()
    }
    void check()
    const timer = window.setInterval(check, 120000)
    document.addEventListener('visibilitychange', visible)
    return () => {
      live = false
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', visible)
    }
  }, [client, version])
  const desk = useMemo(
    () =>
      client && {
        access: Access,
        client,
        items: site?.recent ?? [],
        tabs: tabs.current,
        back: () => client.navigate(historyStack.current.at(-1) ?? '/'),
        saved: (next: string) => {
          if (next === path || pathRef.current !== path) return
          tabs.current.set(next, tabs.current.get(path) ?? 'Impact')
          replacing.current = next
          const apply = client.replace ?? client.navigate
          apply(next)
        },
        reload,
        path,
      },
    [client, site, reload, path],
  )
  const unread =
    site?.recent.reduce((n, r) => n + (r.notices ?? []).filter((s) => !s.read).length, 0) ?? 0
  const isHome = dashboard(path)
  const underlying = path === '/inbox' ? historyStack.current.at(-1) : undefined
  const screen = underlying ?? path
  return (
    <div className="tc-app desk">
      <header className="main-bar">
        <button
          type="button"
          className="bare brand"
          aria-label="Tzu home"
          onClick={() => {
            tabs.current.delete('stage')
            tabs.current.delete('query')
            client?.navigate('/')
          }}
        >
          <Brand />
        </button>
        {desk && !locked && (
          <>
            <button
              type="button"
              className="inbox"
              aria-label={unread ? 'Inbox, ' + unread + ' unread' : 'Inbox'}
              aria-pressed={path === '/inbox'}
              onClick={() => (path === '/inbox' ? desk.back() : client?.navigate('/inbox'))}
            >
              <MessageSquare size={22} />
              <span>Inbox</span>
              {unread > 0 && <span className="badge">{unread}</span>}
            </button>
            {path !== '/new' && (!isHome || !!site?.recent.length) && (
              <button type="button" className="tc-primary" onClick={() => client?.navigate('/new')}>
                <Plus size={16} />
                New review
              </button>
            )}
          </>
        )}
      </header>
      <main className="body">
        {locked ? (
          <div>
            <p role="alert">{locked}</p>
            <button type="button" onClick={() => window.location.reload()}>
              Recheck access
            </button>
          </div>
        ) : issue ? (
          <div>
            <p role="alert">{issue}</p>
            <button type="button" onClick={reload}>
              Try again
            </button>
          </div>
        ) : client && site && desk ? (
          <DeskContext.Provider value={desk}>
            <div
              className="appear"
              key={underlying || path !== '/inbox' ? frame.current : screen}
              hidden={!!underlying}
            >
              <Screen client={client} path={screen} />
            </div>
            {underlying && <Inbox />}
          </DeskContext.Provider>
        ) : (
          <Spinner label="Loading contracts" />
        )}
      </main>
    </div>
  )
}
