import { FileText, Search } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { Discovery, Source } from '@/shared/review'
import { useActivity } from '@/ui/activity'
import { Heading, useDesk } from '@/web/desk'

function pageId(value: string, origin: string) {
  if (/^\d+$/.test(value)) return value
  if (!/^https?:/i.test(value)) return
  const url = new URL(value)
  if (url.origin !== origin) throw Error('Use a page from this Confluence site.')
  const id = url.searchParams.get('pageId') ?? url.pathname.match(/\/pages\/(\d+)(?:\/|$)/)?.[1]
  if (!id || !/^\d+$/.test(id)) throw Error('Use the published page URL or search by title.')
  return id
}
export function Picker({ cancel, choose }: { cancel: () => void; choose: (s: Source) => void }) {
  const { client } = useDesk()
  const [query, write] = useState('')
  const [matches, setMatches] = useState<Discovery[]>()
  const [warning, warn] = useState('')
  const { busy, task, error } = useActivity()
  useEffect(() => {
    let live = true
    setMatches(undefined)
    warn('')
    const timer = setTimeout(async () => {
      try {
        const value = query.trim()
        const id = pageId(value, client.origin)
        const result = id
          ? [await client.call('preview', { page: id })]
          : await client.call('find', { query: value })
        if (live) setMatches(result)
      } catch (e) {
        if (live) warn(e instanceof Error ? e.message : 'Unable to search pages.')
      }
    }, 200)
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [query, client])
  const select = (page: string) => task(async () => choose(await client.call('preview', { page })))
  return (
    <div className="picker">
      <Heading title="Choose a Confluence page" onBack={cancel} />
      <div className="search">
        <Search size={16} />
        <input
          aria-label="Page title or link"
          placeholder="Page title or link"
          type="search"
          value={query}
          onChange={(e) => write(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') cancel()
            if (e.key === 'Enter' && matches?.[0]) select(matches[0].id)
          }}
        />
      </div>
      {(error || warning) && <p role="alert">{error || warning}</p>}
      <p aria-live="polite">
        {!matches
          ? warning
            ? ''
            : 'Searching…'
          : matches.length
            ? query
              ? 'Results'
              : 'Recently updated'
            : 'No matching pages.'}
      </p>
      {matches?.map((row) => (
        <button
          type="button"
          className="bare page-option"
          disabled={busy}
          key={row.id}
          onClick={() => select(row.id)}
        >
          <FileText size={18} />
          <span>
            {row.title}
            <small>
              {[
                row.space,
                row.updated
                  ? 'Updated ' +
                    new Date(row.updated).toLocaleDateString('en-GB', {
                      day: 'numeric',
                      month: 'short',
                    })
                  : '',
              ]
                .filter(Boolean)
                .join(' · ')}
            </small>
          </span>
        </button>
      ))}
    </div>
  )
}
