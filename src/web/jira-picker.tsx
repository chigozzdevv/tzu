import { useEffect, useState } from 'react'
import type { Output } from '@/shared/invoke'
import type { Client } from '@/ui/client'

type Choice = { id: string; name: string }
const normalize = (name: string) => name.trim().replace(/\s+/g, ' ').toLowerCase()

export function customerMatches(choices: Choice[], customer?: string) {
  return customer ? choices.filter((item) => normalize(item.name) === normalize(customer)) : []
}
export function customerMatch(choices: Choice[], customer?: string) {
  const exact = customerMatches(choices, customer)
  return exact.length === 1 ? exact[0] : undefined
}

export function useOrganizations(client: Client, review: string, project: string) {
  const [result, setResult] = useState<{
    review: string
    project: string
    data: Output<'organizations'>
  }>()
  useEffect(() => {
    if (client.local || !project) {
      setResult(undefined)
      return
    }
    let live = true
    void client
      .call('organizations', { review, project })
      .catch(() => null)
      .then((data) => {
        if (live) setResult({ review, project, data })
      })
    return () => {
      live = false
    }
  }, [client, review, project])
  if (!project || client.local) return null
  return result?.project === project && result.review === review ? result.data : undefined
}

export function JiraPicker({
  title,
  choices,
  selected,
  choose,
  project = false,
}: {
  title: string
  choices: Choice[]
  selected?: Choice
  choose: (id: string) => void
  project?: boolean
}) {
  const [filter, search] = useState('')
  const counts = new Map<string, number>()
  for (const { name } of choices) {
    const key = normalize(name)
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  const label = ({ id, name }: Choice) => (
    <>
      <span>{name}</span>
      {((project && id !== name) || (counts.get(normalize(name)) ?? 0) > 1) && (
        <small>{project ? id : 'ID ' + id}</small>
      )}
    </>
  )
  if (selected)
    return (
      <div className="tc-row jira-selection">
        <span>{title}</span>
        <strong>{label(selected)}</strong>
        {(!project || choices.length !== 1) && (
          <button
            type="button"
            className="tc-link"
            aria-label={'Change ' + title.toLowerCase()}
            onClick={() => choose('')}
          >
            Change
          </button>
        )}
      </div>
    )
  const visible = choices.filter(({ id, name }) =>
    normalize(name + ' ' + id).includes(normalize(filter)),
  )
  return (
    <div className="jira-options">
      {choices.length > 5 && (
        <input
          type="search"
          placeholder={'Find a ' + title.toLowerCase()}
          aria-label={'Search ' + title.toLowerCase()}
          value={filter}
          onChange={(e) => search(e.target.value)}
        />
      )}
      <table aria-label={title}>
        <thead>
          <tr>
            <th scope="col">{title}</th>
          </tr>
        </thead>
        <tbody>
          {visible.map((item) => (
            <tr key={item.id}>
              <td>
                <button
                  type="button"
                  className="bare"
                  onClick={() => {
                    search('')
                    choose(item.id)
                  }}
                >
                  {label(item)}
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {!visible.length && <p role="status">No matches</p>}
    </div>
  )
}
