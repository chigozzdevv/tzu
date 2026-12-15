export const views = ['Impact', 'Counteroffer', 'Report', 'Active'] as const
export type View = (typeof views)[number]

export function isView(value: unknown): value is View {
  return views.some((view) => view === value)
}
