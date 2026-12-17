import { MessageSquare, Plus } from 'lucide-react'
import { type ComponentType, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Output } from '@/shared/invoke'
import { Brand } from '@/ui/brand'
import type { Client } from '@/ui/client'
import { type Deletion, DeskContext } from '@/ui/desk'
import { Spinner } from '@/ui/spinner'
import { Access } from '@/workspace/access'
import { DeleteReview } from '@/workspace/delete-review'
import { Home } from '@/workspace/home'
import { Inbox } from '@/workspace/inbox'
import { Intake } from '@/workspace/intake'
import { Review, type ScopeProps } from '@/workspace/review'

type Move = (path: string, mode?: 'overlay') => void
export type Connect = (
  move: Move,
  lock: (message: string) => void,
) => Promise<{
  client: Client
  initial?: string
  listen?: (move: Move) => () => void
}>
type Options = { scope?: ComponentType<ScopeProps> }

const dashboard = (path: string) => ['/', '/sample', '/contracts'].includes(path)
function Screen({ path, client, scope }: Options & { path: string; client: Client }) {
  if (path === '/new') return <Intake />
  if (path === '/inbox') return <Inbox />
  const monthly = /^\/reviews\/([a-f0-9-]+)\/statements\/([a-f0-9-]+)\/?$/.exec(path)
  if (monthly?.[1])
    return (
      <Review
        scope={scope}
        client={client}
        review={monthly[1]}
        mode="statement"
        report={monthly[2]}
      />
    )
  const ids =
    /^\/reviews\/([a-f0-9-]+)(?:\/runs\/([a-f0-9-]+)(?:\/reports\/([a-f0-9-]+))?|\/(active|alerts|schedule|source|history))?\/?$/.exec(
      path,
    )
  if (ids?.[1])
    return (
      <Review
        scope={scope}
        client={client}
        review={ids[1]}
        run={ids[2]}
        report={ids[3]}
        mode={ids[4]}
      />
    )
  return <Home />
}
export function Workspace({ connect, scope }: Options & { connect: Connect }) {
  const [client, setClient] = useState<Client>()
  const [path, setPath] = useState('/')
  const [locked, lock] = useState('')
  const [issue, warn] = useState('')
  const [site, load] = useState<Output<'welcome'>>()
  const [deletion, askDelete] = useState<Deletion>()
  const refresh = useRef<() => void>(() => {})
  const reload = useCallback(() => refresh.current(), [])
  const historyStack = useRef<string[]>([])
  const tabs = useRef(new Map<string, string>())
  const pathRef = useRef('/')
  const replacing = useRef('')
  const frame = useRef('/')
  const behind = useRef<string>()
  useEffect(() => {
    let live = true
    let stop: (() => void) | undefined
    function move(next: string, mode?: 'overlay') {
      if (!live) return
      if (next === replacing.current) {
        replacing.current = ''
        pathRef.current = next
        setPath(next)
        return
      }
      replacing.current = ''
      if (pathRef.current !== next) {
        const overlay = next === '/inbox' || mode === 'overlay'
        if (!overlay && behind.current !== next) frame.current = next
        behind.current = overlay ? pathRef.current : undefined
      }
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
      // Writes already request a refresh. Moving between views of the same review does not.
      if (dashboard(next) || next === '/inbox' || next.endsWith('/active')) reload()
      window.scrollTo(0, 0)
    }
    async function start() {
      const { client, initial, listen } = await connect(move, (message) => {
        if (live) {
          lock(message)
          load(undefined)
        }
      })
      if (!live) return
      setClient(client)
      stop = listen?.(move)
      if (!initial) return
      const parent = /^(\/reviews\/[a-f0-9-]+\/runs\/[a-f0-9-]+)\/reports\//.exec(initial)?.[1]
      if (parent) {
        pathRef.current = parent
        tabs.current.set(parent, 'Report')
      }
      move(initial)
    }
    void start().catch(() => {
      if (live) lock('Open the workspace through the Atlassian app switcher.')
    })
    return () => {
      live = false
      stop?.()
    }
  }, [connect, reload])
  useEffect(() => {
    if (!client) return
    let latest = 0
    const check = async () => {
      if (document.hidden) return
      const request = ++latest
      try {
        const data = await client.call('welcome', {})
        let cursor = data.next
        const seen = new Set<string>()
        const rows = new Map(data.recent.map((item) => [item.id, item]))
        while (cursor && request === latest) {
          if (seen.has(cursor)) throw Error('Incomplete contract list.')
          seen.add(cursor)
          const page = await client.call('welcome', { cursor })
          for (const item of page.recent) rows.set(item.id, item)
          cursor = page.next
        }
        if (request === latest) {
          load({
            ...data,
            next: undefined,
            recent: [...rows.values()].sort((a, b) => b.created - a.created),
          })
          warn('')
        }
      } catch {
        if (request === latest) {
          load(undefined)
          warn('Could not load your contracts.')
        }
      }
    }
    let queued = false
    const requestRefresh = () => {
      if (queued) return
      queued = true
      queueMicrotask(() => {
        queued = false
        if (refresh.current === requestRefresh) void check()
      })
    }
    refresh.current = requestRefresh
    void check()
    const timer = window.setInterval(check, 120000)
    document.addEventListener('visibilitychange', check)
    return () => {
      latest++
      refresh.current = () => {}
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
    }
  }, [client])
  const desk = useMemo(
    () =>
      client && {
        access: client.local ? undefined : Access,
        askDelete: client.sandbox ? undefined : askDelete,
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
  const underlying = behind.current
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
            <div className="appear" key={frame.current} hidden={!!underlying}>
              <Screen scope={scope} client={client} path={screen} />
            </div>
            {underlying && <Screen scope={scope} client={client} path={path} />}
            {deletion && (
              <DeleteReview
                review={deletion}
                close={() => askDelete(undefined)}
                deleted={() => {
                  askDelete(undefined)
                  load(
                    (current) =>
                      current && {
                        ...current,
                        recent: current.recent.filter((r) => r.id !== deletion.id),
                      },
                  )
                  if (isHome) reload()
                  else client.navigate('/')
                }}
              />
            )}
          </DeskContext.Provider>
        ) : (
          <Spinner label="Loading contracts" />
        )}
      </main>
    </div>
  )
}
