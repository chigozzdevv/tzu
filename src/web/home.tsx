import { Plus, Search } from 'lucide-react'
import { useState } from 'react'
import { dateLabel, type Entry } from '@/shared/portfolio'
import { entryPath, reviewPath } from '@/ui/client'
import { useDesk } from '@/ui/desk'
import { obligationName } from '@/ui/format'

function update(row: Entry) {
  if (row.unavailable) return 'Source access lost'
  if (row.changed) return 'Source changed'
  if (row.watch?.issue) return 'Check monitoring'
  if (row.watch) {
    const notice = row.notices?.find((n) => !n.read)
    if (notice) return notice.message
    if (!row.watch.policy.enabled) return 'Terms confirmed'
    return row.watch.checked
      ? 'Checked ' +
          new Date(row.watch.checked).toLocaleDateString('en-GB', {
            day: 'numeric',
            month: 'short',
          })
      : 'Awaiting first check'
  }
  if (row.decision)
    return {
      approve: 'Proposal accepted',
      defer: 'Decision deferred',
      revise: 'Counteroffer recorded',
    }[row.decision]
  return row.latest || row.plan ? 'Decision pending' : 'Review started'
}
const attention = (r: Entry) => r.changed || r.watch?.issue || r.notices?.some((n) => !n.read)
const groups = [
  { label: 'All contracts', test: () => true },
  { label: 'Active', test: (r: Entry) => !!(r.watch || r.active) },
  { label: 'In review', test: (r: Entry) => !(r.watch || r.active) },
  { label: 'Needs attention', test: attention },
]

export function Home() {
  const { client, items, tabs } = useDesk()
  const [query, write] = useState(tabs.get('query') ?? '')
  const [stage, filter] = useState(Number(tabs.get('stage') ?? 0))
  const grouped = (rows: Entry[]) => {
    const contracts = new Map<string, Entry[]>()
    for (const r of rows) {
      const key = r.link?.agreement ?? r.id
      const group = contracts.get(key) ?? []
      group.push(r)
      contracts.set(key, group)
    }
    return contracts
  }
  const all = grouped(items)
  const result = items.filter(
    (r) => groups[stage]?.test(r) && r.title.toLowerCase().includes(query.toLowerCase().trim()),
  )
  if (!items.length)
    return (
      <section className="start">
        <div className="papers" aria-hidden="true">
          <div className="sheet">
            <b />
            <span />
            <span />
            <span />
            <span />
          </div>
        </div>
        <h1>No contracts yet</h1>
        <p>Check what your team can deliver before you sign.</p>
        <button type="button" className="tc-primary" onClick={() => client.navigate('/new')}>
          <Plus size={16} />
          New review
        </button>
      </section>
    )
  return (
    <section aria-label="Contract dashboard">
      <div className="library-tools">
        <div className="stages">
          {groups.map(({ label, test }, i) => (
            <button
              type="button"
              className="bare"
              key={label}
              aria-pressed={i === stage}
              onClick={() => {
                tabs.set('stage', String(i))
                filter(i)
              }}
            >
              <strong>{grouped(items.filter(test)).size}</strong>
              {label}
            </button>
          ))}
        </div>
        <div className="search">
          <Search size={16} />
          <input
            type="search"
            placeholder="Find a contract"
            aria-label="Find a contract"
            value={query}
            onChange={(e) => {
              tabs.set('query', e.target.value)
              write(e.target.value)
            }}
          />
        </div>
      </div>
      <table className="contracts">
        <thead>
          <tr>
            {['Contract', 'Status', 'Latest update', 'Renewal', 'Alerts'].map((s) => (
              <th key={s}>{s}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {[...grouped(result).values()].flat().map((row) => (
            <tr key={row.id}>
              <td>
                <button
                  className="bare open-contract"
                  type="button"
                  disabled={row.unavailable}
                  onClick={() => client.navigate(entryPath(row))}
                >
                  {row.title}
                </button>
                <small>
                  {(all.get(row.link?.agreement ?? row.id)?.length ?? 0) > 1 || row.link
                    ? obligationName(row)
                    : 'You'}
                </small>
              </td>
              <td>
                <span className={'stage' + (row.watch || row.active ? ' active' : '')}>
                  {row.watch || row.active ? 'Active' : 'In review'}
                </span>
              </td>
              <td className={attention(row) ? 'attention' : ''}>{update(row)}</td>
              <td>{row.watch?.policy.renewal ? dateLabel(row.watch.policy.renewal) : '—'}</td>
              <td>
                {row.watch ? (
                  <button
                    type="button"
                    className="tc-link"
                    aria-label={
                      (row.watch.policy.enabled ? 'Manage' : 'Set up') + ' alerts for ' + row.title
                    }
                    onClick={() => client.navigate(reviewPath(row.id) + '/alerts')}
                  >
                    {row.watch.policy.enabled ? 'Manage' : 'Set up'}
                    <span className="mobile"> alerts</span>
                  </button>
                ) : (
                  '—'
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {!result.length && (
        <div className="blank">
          <p>No matching contracts.</p>
          <button
            type="button"
            className="tc-link"
            onClick={() => {
              write('')
              filter(0)
              tabs.delete('query')
              tabs.delete('stage')
            }}
          >
            Clear filters
          </button>
        </div>
      )}
    </section>
  )
}
