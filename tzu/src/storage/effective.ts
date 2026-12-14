import { kvs } from '@forge/kvs'
import type { Terms } from '@/engine/types'
import { ReviewError } from '@/server/errors'
import type { Analysis, Configuration, Decision, Effective } from '@/shared/review'
import { digest } from '@/storage/digest'
import { claim, keyFor, list } from '@/storage/records'

type Entry = Effective & { binding: string; expires: number }
function binding({ scope, passage }: Configuration) {
  const { customer, customerField, project, zone, serviceField } = scope
  return digest({ passage, customer, customerField, project, zone, serviceField })
}
// Effective rule versions survive the snapshot within the review lifetime.
// Only the rule, an opaque mapping digest and the activation reference are kept.
export async function activate(
  analysis: Analysis,
  decision: Decision,
  expires = analysis.source.expires,
) {
  const terms = analysis.scenarios[decision.selected]
  if (decision.status !== 'active' || !terms) return
  const key = keyFor(analysis.review, 'effective:' + decision.id)
  if (await kvs.get(key)) return
  const entry: Entry = {
    id: decision.id,
    terms: { ...terms, label: 'Effective terms' },
    created: decision.created,
    run: analysis.id,
    passage: analysis.settings.passage,
    binding: binding(analysis.settings),
    expires,
  }
  const saved = await claim(key, entry, entry.expires)
  if (digest(saved.value) !== digest(entry))
    throw new ReviewError('The confirmed terms have changed. Reopen this review.', 'changed')
}
export async function activeRules(review: string): Promise<Effective[]> {
  return (await list<Entry>(keyFor(review, 'effective:')))
    .filter((row) => row.expires > Date.now())
    .sort((a, b) => b.created - a.created)
    .map(({ binding: _, expires: __, ...rule }) => rule)
}
export async function verifyRule(review: string, settings: Configuration, baseline?: Terms) {
  if (!settings.effective) return
  const row = await kvs.get<Entry>(keyFor(review, 'effective:' + settings.effective))
  if (!row || row.expires <= Date.now() || settings.single || binding(settings) !== row.binding)
    throw new ReviewError(
      'Use the confirmed project, customer, service field, time zone and passage for this refresh. Leave the single request field empty.',
    )
  if (baseline && digest(row.terms) !== digest(baseline))
    throw new ReviewError(
      'Effective terms must remain the baseline. Branch a proposal to edit them.',
    )
}
