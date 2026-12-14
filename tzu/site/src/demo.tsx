import { useEffect, useMemo, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Active, Alerts } from '@/review/monitor'
import { Service } from '@/review/service'
import { localClient } from '@/samples/local'
import type { Entry } from '@/shared/portfolio'
import type { ReviewData } from '@/shared/review'
import { Brand } from '@/ui/brand'
import { collectResult, reviewPath } from '@/ui/client'
import { DeskContext, Heading } from '@/ui/desk'
import type { Session } from '@/ui/types'
import '@/ui/base.css'
import '@/ui/workspace.css'
import '@/review/tabs.css'
import '@/review/terms.css'
import '@/review/offer.css'
import '@/review/decision.css'
import '@/review/records.css'
import '@/review/evidence.css'

type Review = { data: ReviewData; session: Session; entry: Entry }

// The public walkthrough never imports the Forge bridge or the live intake and mapping screens.
function Demo() {
  const [path, move] = useState('/')
  const [review, set] = useState<Review>()
  const [tabs] = useState(() => new Map<string, string>())
  const client = useMemo(() => localClient(move, true), [])
  const [revision, update] = useState(0)
  useEffect(() => {
    let live = true
    async function read() {
      const site = await client.call('welcome', {})
      const entry = site.recent.find((item) => item.page === '1041')
      if (!entry?.latest) return
      const data = await client.call('open', { review: entry.id })
      const session = await collectResult(client, entry.id, entry.latest)
      if (live) set({ entry, data, session })
    }
    void read()
    return () => {
      live = false
    }
  }, [client, revision])
  if (!review) return null
  const { data, session, entry } = review
  const { watch, id, title } = entry
  const run = reviewPath(id, session.analysis.id)
  const back = () => {
    if (path.endsWith('/alerts')) move(reviewPath(id) + '/active')
    else if (path.endsWith('/source') || path.endsWith('/active')) move(run)
    else window.location.assign('/')
  }
  return (
    <div className="tc-app desk">
      <header className="main-bar">
        <a className="brand" href="/">
          <Brand />
        </a>
        <a href="/" className="tc-link">
          Exit
        </a>
      </header>
      <main className="body">
        <DeskContext.Provider
          value={{
            client,
            items: [entry],
            path,
            tabs,
            back,
            saved: move,
            reload: () => update((n) => n + 1),
          }}
        >
          {path.endsWith('/source') ? (
            <>
              <Heading title={title} />
              {data.source.passages.map((p) => (
                <blockquote key={p.id}>{p.text}</blockquote>
              ))}
              <button type="button" className="tc-primary" onClick={back}>
                Return to review
              </button>
            </>
          ) : watch && path.endsWith('/alerts') ? (
            <Alerts title={title} review={id} watch={watch} />
          ) : watch && path.endsWith('/active') ? (
            <Active data={data} watch={watch} />
          ) : (
            <Service data={data} initial={session} />
          )}
        </DeskContext.Provider>
      </main>
    </div>
  )
}
const root = document.getElementById('root')
if (root) createRoot(root).render(<Demo />)
