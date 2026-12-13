import { useEffect, useState } from 'react'
import { Brand } from '@/ui/brand'
import { Sample } from '@/ui/sample'
import type { Client } from '@/web/client'
import { Home } from '@/web/home'
import { Review } from '@/web/review'

export function Screen({ path, client }: { path: string; client: Client }) {
  if (path === '/sample') return <Sample back={() => client.navigate('/')} />
  const ids =
    /^\/reviews\/([a-f0-9-]+)(?:\/runs\/([a-f0-9-]+)(?:\/reports\/([a-f0-9-]+))?)?\/?$/.exec(path)
  if (ids?.[1])
    return <Review key={path} client={client} review={ids[1]} run={ids[2]} report={ids[3]} />
  return <Home key={path} client={client} path={path} />
}
export function Workspace() {
  const [client, setClient] = useState<Client>()
  const [path, setPath] = useState('/')
  const [locked, lock] = useState('')
  useEffect(() => {
    let live = true
    let stop: (() => void) | undefined
    import('@/web/bridge')
      .then(({ connect }) =>
        connect((message) => {
          if (live) lock(message)
        }),
      )
      .then(({ client, history }) => {
        if (!live) return
        setClient(client)
        setPath(history.location.pathname)
        stop = history.listen(({ pathname }) => {
          lock('')
          setPath(pathname)
          window.scrollTo(0, 0)
        })
      })
      .catch(() => {
        if (live) lock('Open the workspace through the Atlassian app switcher.')
      })
    return () => {
      live = false
      stop?.()
    }
  }, [])
  return (
    <div className="tc-app">
      <div className="tc-bar-top">
        <Brand />
        <button type="button" className="tc-link" onClick={() => client?.navigate('/')}>
          For you
        </button>
      </div>
      <main className="tc-main">
        {locked ? (
          <div>
            <p role="alert">{locked}</p>
            <button type="button" onClick={() => window.location.reload()}>
              Recheck access
            </button>
          </div>
        ) : client ? (
          <Screen path={path} client={client} />
        ) : (
          <p role="status">Connecting to Atlassian…</p>
        )}
      </main>
    </div>
  )
}
