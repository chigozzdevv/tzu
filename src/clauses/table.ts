type Cell = { text: string; blocked: boolean; head: boolean; until: number; wide: boolean }
function span(raw?: string) {
  const n = Number(raw ?? 1)
  if (!Number.isInteger(n) || n < 1 || n > 500) throw Error('Invalid cell span')
  return n
}
export class Table {
  private cells: Cell[] = []
  private headers: string[] = []
  private row = 0
  private column = 0
  private width = 0
  private data = false
  private next?: { head: boolean; across: number; until: number }
  begin() {
    this.row++
    this.column = 0
  }
  start(head: boolean, attributes: Record<string, string>) {
    this.next = {
      head: head && attributes.scope !== 'row',
      across: span(attributes.colspan),
      until: this.row + span(attributes.rowspan) - 1,
    }
  }
  end(value: { text: string; blocked: boolean }) {
    if (!this.next || !this.row) throw Error('Missing table row')
    const { head, until, across } = this.next
    while ((this.cells[this.column]?.until ?? 0) >= this.row) this.column++
    const cell = { ...value, head, until, wide: across > 1 }
    for (let i = 0; i < across; i++) {
      if (this.column >= 256 || (this.cells[this.column]?.until ?? 0) >= this.row)
        throw Error('Overlapping cells')
      this.cells[this.column++] = cell
    }
    this.next = undefined
  }
  emit(add: (text: string, location: string, hold: boolean) => void) {
    const row = this.cells.filter((c) => c.until >= this.row)
    if (!row.length) return
    this.width ||= row.length
    if (row.length !== this.width) throw Error('Unaligned table')
    if (!this.data && row.every((c) => c.head)) {
      this.headers = row.map((c, i) =>
        [...new Set([this.headers[i], c.text].filter(Boolean))].join(' / '),
      )
      if (row.some((c) => c.blocked)) throw Error('Unclear heading')
      return
    }
    this.data = true
    const text = row
      .map((c, i) => [this.headers[i], c.text].filter(Boolean).join(' · '))
      .join(' | ')
    add(
      text,
      'Row ' + this.row,
      row.some((c) => c.blocked || c.wide),
    )
  }
  finish() {
    if (this.cells.some((c) => c.until > this.row) || (!this.data && this.headers.length))
      throw Error('Incomplete table')
  }
}
