import { randomUUID } from 'node:crypto'
import { expect, it } from 'vitest'
import { deputy } from '@/cli/deputy'
import { gusto } from '@/cli/gusto'
import { expense, measures } from '@/review/receipts'
import type { Feed } from '@/shared/operations'

const month = '2026-10'
const env = {
  GUSTO_TOKEN: 'ignored',
  GUSTO_COMPANY: randomUUID(),
  DEPUTY_TOKEN: 'ignored',
  DEPUTY_HOST: 'example.au.deputy.com',
  DEPUTY_UNIT: '10',
}
const payroll = {
  uuid: randomUUID(),
  company_uuid: env.GUSTO_COMPANY,
  check_date: month + '-16',
  off_cycle: false,
  processed: true,
  external: false,
  totals: { gross_pay: '125.32', employer_taxes: '8.70' },
  employee_compensations: [{ name: 'not stored' }],
}
const result = (items: unknown[], page = 1, total = 1) =>
  Response.json(items, {
    headers: {
      'X-Page': String(page),
      'X-Total-Pages': String(total),
      'X-Total-Count': String(total),
      'X-Per-Page': '1',
    },
  })
it('requests processed payrolls by check date and sums cents across pages', async () => {
  let calls = 0
  const totals = await gusto(month, env, async (url, req) => {
    calls++
    expect(req).toMatchObject({ method: 'GET', redirect: 'error' })
    const target = new URL(String(url))
    expect(target.origin).toBe('https://api.gusto.com')
    expect(target.searchParams.get('date_filter_by')).toBe('check_date')
    expect(target.searchParams.get('page')).toBe(String(calls))
    expect(target.searchParams.get('end_date')).toBe('2026-10-31')
    return result([{ ...payroll, uuid: randomUUID() }], calls, 2)
  })
  expect(totals).toEqual({ month, source: 'gusto', gross: 25064, taxes: 1740, count: 2 })
})
it('rejects duplicate, mixed, reversed and partial payrolls without leaking records', async () => {
  let sequence = 0
  await expect(gusto(month, env, async () => result([payroll], ++sequence, 2))).rejects.toThrow(
    'unique',
  )
  for (const patch of [
    { company_uuid: randomUUID() },
    { totals: {} },
    { check_date: '2026-09-30' },
    { processed: false },
    { off_cycle: true },
    { reversals: [{}] },
  ])
    await expect(
      gusto(month, env, async () => result([{ ...payroll, ...patch }])),
    ).rejects.toThrow()
  await expect(gusto(month, env, async () => Response.json([payroll]))).rejects.toThrow('counts')
  await expect(
    gusto(month, env, async () => new Response('private', { status: 429 })),
  ).rejects.toThrow('HTTP 429')
})
const shift = {
  Id: 1,
  Date: '2026-10-01T00:00:00+10:00',
  TotalTime: 7.75,
  OperationalUnit: 10,
  Employee: 29,
  Published: true,
  Open: false,
  Comment: 'not stored',
}
it('keeps only assigned published shifts in one area and follows the last ID', async () => {
  const ids = [0, 3, 4]
  const snapshots = [
    [shift, { ...shift, Id: 2, Published: false }, { ...shift, Id: 3, Open: true }],
    [{ ...shift, Id: 4 }],
    [],
  ]
  const received = await deputy('roster', month, env, async (url, options) => {
    expect(String(url)).toBe('https://example.au.deputy.com/api/v1/resource/Roster/QUERY')
    expect(options).toMatchObject({ method: 'POST', redirect: 'error' })
    expect(JSON.parse(String(options?.body)).search.s4.data).toBe(ids.shift())
    return Response.json(snapshots.shift())
  })
  expect(received).toEqual({ source: 'roster', count: 2, month, hours: 15.5 })
})
it('blocks incomplete timesheets, missing shifts, stale pages and wrong work areas', async () => {
  const approved = {
    ...shift,
    IsLeave: false,
    TimeApproved: true,
    PayRuleApproved: true,
    Discarded: false,
    IsInProgress: false,
  }
  let sent = false
  const received = await deputy('timesheet', month, env, async (url) => {
    expect(String(url)).toContain('Timesheet/QUERY')
    if (sent) return Response.json([])
    sent = true
    return Response.json([
      approved,
      { ...approved, Id: 2, IsLeave: true },
      { ...approved, Id: 3, Discarded: true },
    ])
  })
  expect(received).toEqual({ source: 'timesheet', count: 1, month, hours: 7.75 })
  for (const rows of [
    [],
    [approved, approved],
    [{ ...approved, OperationalUnit: 3 }],
    [{ ...approved, TimeApproved: false }],
    [{ ...approved, PayRuleApproved: false }],
    [{ ...approved, IsInProgress: true }],
    [{ ...approved, Date: '2026-09-15' }],
  ])
    await expect(deputy('timesheet', month, env, async () => Response.json(rows))).rejects.toThrow()
  await expect(
    deputy('roster', month, { ...env, DEPUTY_HOST: 'example.au.deputy.com.invalid' }),
  ).rejects.toThrow('hostname')
})

it('keeps a company’s totals apart from a different team, currency or period', () => {
  const feed: Feed = {
    team: 'Support',
    pairing: 'test',
    connection: 'a',
    receipts: [
      { issued: 1, data: { source: 'gusto', month, count: 1, gross: 12000, taxes: 140 } },
      { issued: 2, data: { source: 'timesheet', month: '2026-09', count: 1, hours: 5 } },
      { issued: 3, data: { source: 'roster', month: '2026-12', count: 2, hours: 25 } },
    ],
  }
  expect(measures(feed, month, 'Accounts')).toBeUndefined()
  expect(expense(feed, month, 'EUR', 'Support')).toBeUndefined()
  expect(expense(feed, month, 'USD', 'Support')).toMatchObject({
    cost: 121.4,
    hours: Number.NaN,
    reference: 'Gusto · 2026-10',
  })
  expect(expense(feed, '2026-09', 'GBP')).toMatchObject({ cost: Number.NaN, hours: 5 })
  expect(measures(feed, month, 'SUPPORT', 'USD')).toMatchObject({ cost: 121.4, capacity: 25 })
  expect(measures(feed, '2026-11')?.capacity).toBeUndefined()
})
