import { useEffect, useState } from 'react'
import type { Output } from '@/shared/invoke'
import { type Client, reviewPath } from '@/web/client'
import { Picker } from '@/web/picker'

export function Home({ path, client }: { path: string; client: Client }) {
  const [site, load] = useState<Output<'welcome'>>()
  const [error, warn] = useState('')
  const [query, search] = useState('')
  const [stage, filter] = useState('all')
  const [retry, check] = useState(0)
  useEffect(() => {
    let live = true
    client
      .call('welcome', {})
      .then((value) => {
        if (live) load(value)
      })
      .catch(() => {
        if (live) warn('Unable to verify this installation.')
      })
    return () => {
      live = false
    }
  }, [client, retry])
  const settings = path === '/settings'
  const contracts = path === '/contracts'
  const recent = site?.recent.filter(
    (item) =>
      item.title.toLowerCase().includes(query.toLowerCase()) &&
      (stage === 'all' || item.changed === (stage === 'changed')),
  )
  return (
    <div className="tc-board">
      <div className="tc-row">
        <h1>{settings ? 'Settings' : contracts ? 'Contracts' : 'For you'}</h1>
        <button type="button" onClick={() => client.navigate('/sample')}>
          Try sample contract
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {!site && !error && <p role="status">Checking this site…</p>}
      {site && !site.jira && (
        <p className="tc-warn">
          Jira is disconnected. You can review clauses and try the example. Connect Jira on this
          site for request replay.
        </p>
      )}
      {settings ? (
        <section className="tc-card">
          <h2>Connections and access</h2>
          <p>
            Confluence is required.{' '}
            {site?.jira ? 'Jira is connected.' : 'Check Jira in Manage apps.'} Each page, project
            and service request still requires your own access.
          </p>
          <p>
            Check a published page below. Start a review and enter one request key to test JSM
            visibility, the support roster and the customer mapping.
          </p>
          <p>
            Review metadata is retained for up to 30 days. Evidence, decisions, reports and saved
            mappings expire after at most seven days. Incomplete collections expire after one hour.
            Owners can remove their reviews sooner.
          </p>
          <button
            type="button"
            onClick={() => {
              load(undefined)
              warn('')
              check(retry + 1)
            }}
          >
            Verify connections
          </button>
        </section>
      ) : (
        <section className="tc-card">
          <div className="tc-row">
            <h2>Recent reviews</h2>
            {contracts && (
              <div className="tc-actions">
                <input
                  type="search"
                  aria-label="Filter contracts"
                  value={query}
                  placeholder="Filter by title"
                  onChange={(e) => search(e.target.value)}
                />
                <select
                  aria-label="Source status"
                  value={stage}
                  onChange={(e) => filter(e.target.value)}
                >
                  <option value="all">All sources</option>
                  <option value="current">Current</option>
                  <option value="changed">Source changed</option>
                </select>
              </div>
            )}
          </div>
          {recent && !recent.length && (
            <p>No matching reviews. Choose a page or explore the fictional Northwind renewal.</p>
          )}
          {recent?.map((item) => (
            <div key={item.id} className="tc-record tc-row">
              <button
                type="button"
                className="tc-link"
                onClick={() => client.navigate(reviewPath(item.id))}
              >
                {item.title} · v{item.version}
              </button>
              <span>
                {item.changed ? 'Source changed' : 'Pinned'} ·{' '}
                {new Date(item.created).toLocaleDateString()}
              </span>
            </div>
          ))}
        </section>
      )}
      <Picker client={client} />
    </div>
  )
}
