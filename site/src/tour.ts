export const views = ['Impact', 'Counteroffer', 'Report', 'Active'] as const
export type View = (typeof views)[number]
export function isView(value: unknown): value is View {
  return views.some((v) => v === value)
}
export const scenarios = ['delivery', 'service', 'lease'] as const
export type Scenario = (typeof scenarios)[number]
export function isScenario(value: unknown): value is Scenario {
  return scenarios.some((s) => s === value)
}
export function initialScenario(fallback: Scenario = 'delivery') {
  const value = new URLSearchParams(location.search).get('scenario')
  return isScenario(value) ? value : fallback
}
export function sandboxUrl(scenario: Scenario, view?: string) {
  const params = new URLSearchParams()
  if (scenario !== 'delivery' || view) params.set('scenario', scenario)
  if (view) params.set('view', view)
  return '/demo.html' + (params.size ? '?' + params : '')
}
export type PickerProps = { scenario: Scenario; onSelect: (value: Scenario) => void }
