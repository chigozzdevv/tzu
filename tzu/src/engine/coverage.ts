import type { Snapshot, Terms } from '@/engine/types'

export function servicesIn(snapshot: Snapshot) {
  return [...new Set(snapshot.tickets.flatMap((t) => (t.service ? [t.service] : [])))].sort()
}

export function missingServices(services: string[], terms: Terms) {
  const defined = new Set(terms.limits.map((limit) => limit.service))
  return services.filter((service) => !defined.has(service))
}
