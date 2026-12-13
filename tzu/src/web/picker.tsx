import { Search } from 'lucide-react'
import { useState } from 'react'
import type { Discovery, Source } from '@/shared/review'
import { useActivity } from '@/ui/activity'
import { type Client, reviewPath } from '@/web/client'

export function Picker({ client }: { client: Client }) {
  const [query, write] = useState('')
  const [page, preview] = useState<Source>()
  const [matches, setMatches] = useState<Discovery[]>()
  const { task, error, busy } = useActivity()
  const select = (id: string) =>
    task(async () => {
      preview(undefined)
      preview(await client.call('preview', { page: id }))
    })
  function search() {
    preview(undefined)
    setMatches(undefined)
    if (/^\d+$/.test(query.trim())) select(query.trim())
    else task(async () => setMatches(await client.call('find', { query: query.trim() })))
  }
  function start() {
    if (!page) return
    task(async () => {
      const saved = await client.call('create', { page: page.id, version: page.version })
      client.navigate(reviewPath(saved.review))
    })
  }
  return (
    <section className="tc-card">
      <h2>Choose Confluence page</h2>
      <p>Search published page titles or enter a page ID. Only pages you can read are available.</p>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          search()
        }}
      >
        <div className="tc-search">
          <input
            type="search"
            aria-label="Page title or ID"
            placeholder="Page title or ID"
            value={query}
            onChange={(e) => {
              write(e.target.value)
              preview(undefined)
              setMatches(undefined)
            }}
            required
            maxLength={100}
          />
          <button type="submit" disabled={busy || !query.trim()}>
            <Search size={16} />
            Search
          </button>
        </div>
      </form>
      {matches?.map((m) => (
        <div key={m.id} className="tc-record">
          <button type="button" className="tc-link" disabled={busy} onClick={() => select(m.id)}>
            {m.title} · v{m.version} · {m.id}
          </button>
        </div>
      ))}
      {matches && !matches.length && <p>No readable pages matched. Try the numeric page ID.</p>}
      {page && (
        <div className="tc-record">
          <h3>{page.title}</h3>
          <p>
            Published version {page.version} · {page.passages.length} passages ·{' '}
            {page.passages.filter((p) => p.state === 'candidate').length} possible response clauses
          </p>
          <button type="button" className="tc-primary" disabled={busy} onClick={start}>
            Start private review
          </button>
        </div>
      )}
      {busy && <p role="status">Checking Confluence…</p>}
      {error && <p role="alert">{error}</p>}
    </section>
  )
}
