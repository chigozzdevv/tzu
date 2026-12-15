export type Change = {
  id: string
  created: string
  items: {
    fieldId?: string
    field?: string
    from?: string | null
    fromString?: string | null
    to?: string | null
    toText?: string | null
  }[]
}
export function fieldValue(field: unknown): string | null {
  if (typeof field === 'string' || typeof field === 'number') return String(field)
  if (Array.isArray(field)) return field.length === 1 ? fieldValue(field[0]) : null
  if (field && typeof field === 'object') {
    const value = field as Record<string, unknown>
    return fieldValue(value.id ?? value.accountId ?? value.value)
  }
  return null
}
export function changedField(history: Change[], names: string[]) {
  const ids = new Set(names.map((s) => s.toLowerCase()))
  return history.some((h) =>
    h.items.some((item) => [item.fieldId, item.field].some((v) => v && ids.has(v.toLowerCase()))),
  )
}
export function atCreation(field: string, current: unknown, changes: Change[]): string | null {
  let value = fieldValue(current)
  for (const change of [...changes].reverse()) {
    for (const item of [...change.items].reverse()) {
      if (
        item.fieldId !== field &&
        !(field === 'priority' && item.field?.toLowerCase() === 'priority')
      )
        continue
      const next = item.to ?? item.toText
      if ((next ?? null) !== value) return null
      value = fieldValue(item.from ?? item.fromString)
    }
  }
  return value
}
