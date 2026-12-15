import { Fragment } from 'react'
export function Changes({ before, after }: { before: string; after: string }) {
  if (before === after) return <>{after}</>
  const parts = (s: string) => s.match(/[\p{L}\p{N}]+[ \t]*|[^\p{L}\p{N}][ \t]*/gu) ?? []
  const a = parts(before),
    b = parts(after)
  if (a.length * b.length > 250000)
    return (
      <>
        <del>{before}</del> <ins>{after}</ins>
      </>
    )
  const grid = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1))
  const at = (i: number, j: number) => grid[i]?.[j] ?? 0
  for (let i = a.length - 1; i >= 0; i--) {
    const row = grid[i]
    if (row)
      for (let j = b.length - 1; j >= 0; j--)
        row[j] = a[i] === b[j] ? 1 + at(i + 1, j + 1) : Math.max(at(i + 1, j), at(i, j + 1))
  }
  const spans: { kind: 'same' | 'old' | 'new'; text: string; id: string }[] = []
  let i = 0,
    j = 0
  while (i < a.length || j < b.length) {
    const kind =
      a[i] === b[j]
        ? 'same'
        : j === b.length || (i < a.length && at(i + 1, j) >= at(i, j + 1))
          ? 'old'
          : 'new'
    const id = i + '-' + j
    const text = (kind === 'new' ? b[j] : a[i]) ?? ''
    if (kind !== 'new') i++
    if (kind !== 'old') j++
    const last = spans.at(-1)
    if (last?.kind === kind) last.text += text
    else spans.push({ kind, text, id })
  }
  return (
    <>
      {spans.map(({ text, kind, id }) =>
        kind === 'old' ? (
          <del key={id}>{text}</del>
        ) : kind === 'new' ? (
          <ins key={id}>{text}</ins>
        ) : (
          <Fragment key={id}>{text}</Fragment>
        ),
      )}
    </>
  )
}
