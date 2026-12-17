import { ArrowUpRight, Bell, BellOff, Plus, Search } from 'lucide-react'
import { useState } from 'react'
import { Alerts } from '@/review/monitor'
import { dateLabel, type Entry } from '@/shared/portfolio'
import { entryPath } from '@/ui/client'
import { DeleteAction } from '@/ui/contract-links'
import { useDesk } from '@/ui/desk'
import { obligationName } from '@/ui/format'
import { More } from '@/ui/overlay'

function update(row: Entry) {
  if (row.unavailable) return 'Source access lost'
  if (row.changed) return 'Review updated terms'
  if (row.watch?.issue) return 'Check monitoring'
  if (row.watch) {
    const note = row.notices?.find((n) => !n.read)
    if (note) return note.message
    if (row.watch.delivery) return 'Check delivery'
    if (row.watch.plan)
      return row.watch.plan.plan.kind === 'lease' ? 'Review payments' : 'Check delivery'
    if (!row.watch.policy.enabled) return 'Set up monitoring'
    return row.watch.checked ? 'View performance' : 'Check for requests'
  }
  if (row.decision)
    return {
      approve: 'Confirm effective terms',
      revise: 'Check counteroffer status',
      defer: 'Revisit decision',
    }[row.decision]
  return row.latest || row.plan ? 'Compare terms' : 'Continue review'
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
  const [alerts, show] = useState<Entry>()
  function follow(row: Entry) {
    const dest = entryPath(row)
    if (
      row.watch &&
      !row.watch.policy.enabled &&
      !row.watch.plan &&
      !row.watch.delivery &&
      !row.changed &&
      !row.watch.issue
    ) {
      show(row)
      return
    }
    if (!row.watch && !row.changed) tabs.set(dest, row.decision ? 'Decision' : 'Impact')
    client.navigate(dest)
  }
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
      {alerts?.watch && (
        <Alerts
          title={alerts.title}
          review={alerts.id}
          watch={alerts.watch}
          close={() => show(undefined)}
        />
      )}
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
              {label}
              <strong>{grouped(items.filter(test)).size}</strong>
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
            {['Contract', 'Status', 'Next step', 'Renewal', 'Actions'].map((s) => (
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
                {((all.get(row.link?.agreement ?? row.id)?.length ?? 0) > 1 || row.link) && (
                  <small>{obligationName(row)}</small>
                )}
              </td>
              <td>
                <span className={'stage' + (row.watch || row.active ? ' active' : '')}>
                  {row.watch || row.active ? 'Active' : 'In review'}
                </span>
              </td>
              <td className={attention(row) ? 'attention' : ''}>
                {row.unavailable ? (
                  update(row)
                ) : (
                  <button type="button" className="tc-link next-step" onClick={() => follow(row)}>
                    {update(row)}
                  </button>
                )}
              </td>
              <td>{row.watch?.policy.renewal ? dateLabel(row.watch.policy.renewal) : '—'}</td>
              <td>
                <div className="row-actions">
                  {row.watch && (
                    <button
                      type="button"
                      className="bare tool"
                      aria-label={
                        (row.watch.policy.enabled ? 'Manage' : 'Set up') +
                        ' alerts for ' +
                        row.title
                      }
                      title={row.watch.policy.enabled ? 'Manage alerts' : 'Set up alerts'}
                      onClick={() => show(row)}
                    >
                      {row.watch.policy.enabled ? <Bell size={16} /> : <BellOff size={16} />}
                    </button>
                  )}
                  <More label={'More actions for ' + row.title}>
                    {!row.unavailable && (
                      <button type="button" onClick={() => client.navigate(entryPath(row))}>
                        <ArrowUpRight />
                        Open review
                      </button>
                    )}
                    <DeleteAction
                      id={row.id}
                      title={row.title}
                      active={!!(row.watch || row.active)}
                      detail={
                        row.link || (all.get(row.id)?.length ?? 0) > 1
                          ? obligationName(row)
                          : undefined
                      }
                    />
                  </More>
                </div>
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
