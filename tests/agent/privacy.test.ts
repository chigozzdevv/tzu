import { describe, expect, it } from 'vitest'
import { textPassages } from '@/clauses/parse'
import { modelInput, reviewFilter, serviceSelection } from '@/privacy/agent'
import { makePdf } from '@/reports/pdf'
import { shareable } from '@/reports/share'
import { redactor } from '@/shared/redact'

describe('Protecting contract text', () => {
  it('keeps both halves of a split identifier out of separate prompts without changing source offsets', () => {
    const source = textPassages(
      'work '.repeat(999) + 'alice@example.org requires 3 hours.',
      'Contacts',
    )
    expect(source).toHaveLength(2)
    for (const passage of source) {
      const input = modelInput('r', { quote: passage.text }, source)
      expect(input.content).not.toMatch(/alice|example\.org/)
      expect(input.content).toContain('[EMAIL_')
      expect(input.read(JSON.parse(input.content))).toEqual({ quote: passage.text })
    }
    expect(modelInput('r', { quote: source[0]?.text }, source).content).not.toContain('requires')
  })
  it.each([
    ['Chinedu Okafor', 'PERSON'],
    ['May Okafor', 'PERSON'],
    ['Ada Lovelace', 'PERSON'],
    ['Rose O’Connor-Smith', 'PERSON'],
    ['Ayọ̀ Adéyẹmí', 'PERSON'],
    ['Muwa Technologies', 'COMPANY'],
    ['Acme Support Services Ltd', 'COMPANY'],
    ['Maria de la Cruz', 'PERSON'],
    ['chinedu@\u200bexample.org', 'EMAIL'],
    ['user+tag@company.example', 'EMAIL'],
    ['+234 803 123 1234', 'PHONE'],
    ['08031234567', 'PHONE'],
    ['+1 (415) 555-0123', 'PHONE'],
    ['GB82 WEST 1234 5698 7654 32', 'BANK'],
    ['4111 1111 1111 1111', 'BANK'],
    ['123 Example Street, Sample City, CA 90001', 'ADDRESS'],
    ['10 Example Way, Lekki, Lagos', 'ADDRESS'],
    ['557058:2c6c3688-405f-49b6-8525-3911300dc4ea', 'ID'],
    ['123-45-6789', 'ID'],
    ['https://example.com/private?q=not-for-ai', 'SECRET'],
  ])('protects %s', (value, kind) => {
    const { mask, resolve } = redactor()
    const output = mask(value)
    expect(output).toBe('[' + kind + '_A]')
    expect(resolve(output)).toBe(value)
  })
  it('preserves labels, contract amounts and dates with personal identifiers on the same line', () => {
    const { mask, resolve } = redactor()
    const line =
      'Signed by jane doe. Passport A12345678. Bank account no. 0123456789. DOB: 1990-01-01. API key: test-only-key. Due 2026-12-20 for NGN 1500000000.'
    const safe = mask(line)
    expect(safe).toBe(
      'Signed by [PERSON_A]. Passport [ID_B]. Bank account no. [BANK_C]. DOB: [ID_D]. API key: [SECRET_E] Due 2026-12-20 for NGN 1500000000.',
    )
    expect(resolve(safe)).toBe(line)
  })
  it('keeps the same person distinct from a calendar month and preserves the quote', () => {
    const clause =
      'May Okafor (may@example.org), representing Muwa Technologies, shall deliver 15 features by 31 May 2027 for ₦15,000,000.'
    const { mask, resolve } = redactor()
    const safe = mask(clause)
    expect(safe).toBe(
      '[PERSON_A] ([EMAIL_B]), representing [COMPANY_C], shall deliver 15 features by 31 May 2027 for ₦15,000,000.',
    )
    expect(mask('May Okafor will reply by May 31, 2027.')).toBe(
      '[PERSON_A] will reply by May 31, 2027.',
    )
    expect(resolve(safe)).toBe(clause)
    expect(mask(safe)).toBe(safe)
  })
  it.each([
    '95% of Core support requests must receive a first public response within 2 hours each month. Integrations are excluded.',
    'All requests in project HELP. Check HELP-215 by 2027-04-01.',
    '12-03-2027. 2026-11-30T23:59:59Z 02/10/2025',
    'Severity 2 · 24/7 · 1,250 requests · USD 21,394.51',
    'The 95% target for a first response within 2 hours no longer applies.',
    '2 hours on 31 May 2027. 2026-11 · Africa/Lagos',
    'API key must be rotated after 90 days. Password reset required.',
    'Release Phase Two by 31 March 2027. Payment Term: Two Years.',
    'January 2027 forecast · 15,000,000 NGN, 7,000 hours',
  ])('preserves the operational meaning of %s', (clause) =>
    expect(redactor().mask(clause)).toBe(clause),
  )

  it('binds aliases to their review and resolves only validated fields from the current request', () => {
    const service = 'Jane Smith'
    const first = reviewFilter('first')
    const alias = first.mask(service)
    expect(reviewFilter('first').mask(service)).toBe(alias)
    expect(reviewFilter('second').mask(service)).not.toBe(alias)
    expect(serviceSelection(first, [service, 'Core'], alias)).toBe(service)
    expect(serviceSelection(first, [service, alias], alias)).toBeUndefined()
    expect(serviceSelection(first, ['Other'], alias)).toBeUndefined()
    const fields = modelInput('first', { passages: [['p1', service]] })
    expect(fields.content).not.toContain(service)
    expect(fields.read({ quote: alias, service: alias, summary: alias })).toEqual({
      quote: service,
      service,
      summary: alias,
    })
    expect(() => fields.read({ customer: '[PERSON_UNKNOWN]' })).toThrow()
    expect(() => modelInput('first', {}).read({ quote: alias })).toThrow()
    expect(fields.protect({ summary: 'Email jane@example.org' })).not.toEqual({
      summary: 'Email jane@example.org',
    })
  })
})

it('filters draft and saved report content, chart labels and PDF metadata without changing the owner copy', () => {
  const model = {
    title: 'Jane Doe',
    warning: 'Call +234 803 123 4567',
    context: 'Company: Muwa Technologies',
    insight: 'Contact jane@example.org',
    sections: [
      {
        heading: 'Chinedu Okafor',
        lines: ['May Okafor must deliver 15 features by 31 May 2027.'],
        chart: { names: ['Ada Lovelace'], rows: [] },
        table: {
          columns: ['Jane Doe', 'Requests'],
          rows: [['jane@example.org', '95 / 100']],
          notes: ['Chinedu Okafor'],
        },
        changes: { columns: ['Ada Lovelace', 'New misses'], rows: [['May Okafor', '2']] },
      },
    ],
  }
  const sensitive = /Jane Doe|234 803|Muwa|jane@|Okafor|Lovelace/
  const copy = shareable(model)
  expect(JSON.stringify(copy)).not.toMatch(sensitive)
  expect(shareable(copy)).toEqual(copy)
  const pdf = makePdf(model)
  expect(pdf.internal.pages.flat().join('\n')).not.toMatch(sensitive)
  expect(pdf.output()).not.toMatch(sensitive)
  expect(copy.sections[0]?.lines[0]).toContain('15 features by 31 May 2027')
  expect(model.title).toBe('Jane Doe')
})
