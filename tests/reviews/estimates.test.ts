import { expect, it } from 'vitest'
import { passages, textPassages } from '@/clauses/parse'
import { changeLimit } from '@/engine/optimize'
import type { Run, Staffing, Terms } from '@/engine/types'
import { costPlan, estimates } from '@/review/estimates'
import { counter, current, draft } from '@/samples/renewal'
import { collectFigures, documentFigures, staffingField } from '@/shared/staffing'

const run = (t: Terms): Run => ({ terms: t, rows: [], monthly: [] })
const proposal = { ...draft, label: 'Proposal' }
const options = [current, proposal, counter].map(run)
const staff: Staffing = {
  pool: 'Support',
  capacity: 80,
  currency: 'USD',
  base: 10000,
  hourly: 40,
  hours: 10,
}
const peers = [{ title: 'Delivery', staff }]
const document = { values: {}, conflicts: [] }

it('accepts explicit staffing labels and ignores prices, deadlines, unsupported units and general fees', () => {
  const values = documentFigures(
    textPassages(
      [
        'Invoice: USD 9000',
        'After 2 hours the supplier pays USD 400.',
        'Support team: Support',
        'Monthly staffing cost: USD 10,000.50',
        'Cost per extra hour: 40 USD',
        'Current extra hours per month: 0',
        'Proposal extra hours per month: 15.5 hrs',
        'Extra hours available per month: 0',
        'Counteroffer extra hours per month: 40 days',
      ].join('\n'),
      'Schedule',
    ),
  )
  expect(values).toEqual({
    values: {
      pool: 'Support',
      base: 10000.5,
      currency: 'USD',
      hourly: 40,
      current: 0,
      proposal: 15.5,
      capacity: 0,
    },
    conflicts: ['counteroffer'],
  })
  expect(staffingField('Tzu: Cost per extra hour')).toBe('hourly')
  expect(staffingField('Hourly billing rate')).toBeUndefined()
  expect(
    documentFigures(textPassages('The supplier charges USD 500 per month.', 'Fee')).values,
  ).toEqual({})
})

it('never picks the first team, assigns other contracts’ hours or guesses from logged seconds', () => {
  const inputs = {
    document,
    jira: { values: {}, conflicts: [], logged: { seconds: 7200, count: 1, total: 5 } },
  }
  expect(estimates(options, false, inputs, peers).values).toEqual({})
  expect(estimates(options, false, inputs, peers, 'support').values).toEqual({
    pool: 'support',
    capacity: 80,
    currency: 'USD',
    base: 10000,
    hourly: 40,
  })
  expect(estimates(options, false, inputs, peers, 'Sales').values).toEqual({ pool: 'Sales' })
})

it('withholds contradictory and malformed figures, including mismatched currencies', () => {
  const found = collectFigures()
  found.add('hourly', 25)
  found.add('hourly', 26)
  found.add('hourly', 25)
  found.add('base', -1)
  expect(found.result()).toEqual({ values: {}, conflicts: ['hourly', 'base'] })
  const inputs = {
    document,
    jira: { values: { pool: 'support', currency: 'EUR', proposal: 40 }, conflicts: [] },
  }
  const result = estimates(options, false, inputs, peers)
  expect(result.values).toEqual({ pool: 'support', proposal: 40, capacity: 80 })
  expect(result.conflicts.sort()).toEqual(['base', 'currency', 'hourly'])
  const mixed = collectFigures()
  mixed.add('pool', 'Support')
  mixed.add('pool', 'Sales')
  mixed.add('base', 50000)
  expect(mixed.result()).toEqual({ values: {}, conflicts: ['pool'] })
})

it('does not apply a quoted counteroffer workload to a different deadline, generated offer or read-only view', () => {
  const inputs = {
    document,
    jira: { values: { pool: 'Support', proposal: 20, counteroffer: 8, current: 0 }, conflicts: [] },
  }
  const plan = costPlan(options, { ...inputs, savedOffer: counter }, peers, false, false)
  expect(plan.complete).toBe(true)
  expect(plan.projected.map((r) => r.terms.staffing?.hours)).toEqual([0, 20, 8])
  expect(plan.pending).toBe(true)
  expect(options[1]?.terms.staffing).toBeUndefined()
  expect(
    costPlan(options, inputs, peers, false, false).projected.at(-1)?.terms.staffing,
  ).toBeUndefined()
  expect(
    costPlan(
      options,
      { ...inputs, savedOffer: changeLimit(counter, 'Core', 420) },
      peers,
      false,
      false,
    ).complete,
  ).toBe(false)
  expect(costPlan(options, inputs, peers, false, true).projected).toEqual(options)
})

it('retains the effective baseline and refuses conflicting team defaults for a new proposal', () => {
  const fixed = run({ ...current, staffing: staff })
  const pricing = costPlan(
    [fixed, run(proposal)],
    { document, jira: { values: { proposal: 4 }, conflicts: [] } },
    [],
    true,
    false,
  )
  expect(pricing.projected[0]).toBe(fixed)
  expect(pricing.projected[1]?.terms.staffing).toEqual({ ...staff, hours: 4 })
  const conflicts = costPlan(
    [fixed, run(proposal)],
    { document },
    [{ title: 'Other', staff: { ...staff, hourly: 55 } }],
    true,
    false,
  )
  expect(conflicts.basis.values.hourly).toBeUndefined()
  expect(conflicts.basis.conflicts).toContain('hourly')
})

it('uses explicit rates and term hours without requiring payroll or guessing missing hours', () => {
  const inputs = {
    document: { values: { hourly: 25, currency: 'USD', proposal: 4 }, conflicts: [] },
  }
  const plan = costPlan([run(proposal)], inputs, [], false, false)
  expect(plan.complete).toBe(true)
  expect(plan.projected[0]?.terms.staffing).toEqual({ currency: 'USD', hourly: 25, hours: 4 })
  expect(costPlan(options, inputs, [], false, false).complete).toBe(false)
})

it('reads explicit Confluence staffing rows, currency headers and monthly units', () => {
  const rows = passages(
    '<table><tr><th>Staffing team</th><th>Overtime cost per hour (NGN)</th><th>Proposal extra hours per month</th></tr><tr><td>Care</td><td>₦2,500/hr</td><td>12h/month</td></tr></table><table><tr><th>Base monthly staffing cost</th><td>NGN 400,000 per month</td></tr></table>',
  )
  expect(documentFigures(rows)).toEqual({
    values: { pool: 'Care', currency: 'NGN', hourly: 2500, proposal: 12, base: 400000 },
    conflicts: [],
  })
  const blocked = passages('<p>Monthly staffing cost: USD 9000<ac:structured-macro /></p>')
  expect(documentFigures(blocked).values).toEqual({})
  expect(documentFigures(textPassages('Cost per extra hour: $35', 'Cost')).values).toEqual({})
  const mixed = documentFigures(textPassages('Cost per extra hour (GBP): USD 10', 'Cost'))
  expect(mixed.values).toEqual({})
  expect(mixed.conflicts).toContain('currency')
})
