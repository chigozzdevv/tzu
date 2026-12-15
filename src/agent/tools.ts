import { z } from 'zod'
import type { Suggestion } from '@/shared/review'

export const tools = {
  read_contract: 'Show the pinned contract passage and assumptions.',
  gather_context: 'Inspect the selected customer, period, services and evidence gaps.',
  simulate:
    'Compare the current scenarios or look up a request. Suggest a whole-minute deadline for confirmation.',
  optimize: 'Test allowed response times while preserving all required services.',
  generate_report: 'Open report settings. The user must confirm before a report is saved.',
}
export const action = z.strictObject({
  tool: z.enum(['read_contract', 'gather_context', 'simulate', 'optimize', 'generate_report']),
  view: z.enum(['summary', 'changes', 'chart', 'table', 'timeline']),
  service: z.string().min(1).max(100).optional(),
  minutes: z.int().positive().max(525600).optional(),
  ticket: z
    .string()
    .regex(/^[A-Z][A-Z0-9_]{0,30}-\d+$/)
    .optional(),
})

export function interpret(prompt: string): Suggestion {
  if (/penalt|financial|staffing|forecast/i.test(prompt))
    throw new Error('Use Impact to check operating costs or the staffing forecast.')
  if (/report|brief|pdf/i.test(prompt)) return { tool: 'generate_report', view: 'summary' }
  if (/fastest|optimi[sz]|shortest|counteroffer/i.test(prompt))
    return { tool: 'optimize', view: 'summary' }
  if (/clause|read.*contract|passage|wording/i.test(prompt))
    return { tool: 'read_contract', view: 'summary' }
  if (/scope|context|gaps|history/i.test(prompt)) return { tool: 'gather_context', view: 'summary' }
  const ticket = prompt.match(/\b[A-Z][A-Z0-9_]*-\d+\b/i)?.[0].toUpperCase()
  const commandText = prompt
    .replace(/\b(?:business|working)\s+(hours?|minutes?)\b/gi, '$1')
    .replace(
      /\b(?:first (?:public )?(?:support )?(?:response|reply)|resolution)(?: time)?(?: within| in| of| at| to)?\s+(?=\d)/i,
      '',
    )
    .replace(/\s+(?:for )?(?:resolution|first (?:response|reply))(?=\s+for |[?.!]?\s*$)/i, '')
  const durations = [
    ...commandText.matchAll(/([+-]?\d+(?:[.,]\d+)?)\s*(min(?:ute)?s?|hours?|hrs?|h)\b/gi),
  ]
  const duration = durations[0]
  if (durations.length > 1 || (duration && !/^[1-9]\d*$/.test(duration[1] ?? '')))
    throw Error('Choose one positive, whole number of hours or minutes.')
  const minutes = duration
    ? Number(duration[1]) * (duration[2]?.toLowerCase().startsWith('h') ? 60 : 1)
    : undefined
  if (minutes !== undefined && minutes > 525600)
    throw Error('Choose a deadline of at most 525600 minutes.')
  let service: string | undefined
  if (duration && !ticket) {
    const target = commandText
      .replace(duration[0], '@')
      .trim()
      .replace(/[?.!]$/, '')
      .trim()
    const command = target.replace(/^(?:(?:what if|try|set|test|change|within|in)\s+)+/i, '')
    if (command !== '@') {
      service = (
        command.match(/^@\s+for\s+(.+)$/i)?.[1] ?? command.match(/^(.+?)\s+(?:to|at)\s+@$/i)?.[1]
      )?.trim()
      if (!service || service.includes('@') || service.length > 100)
        throw Error('Name one service using “Try 3 hours for Core” or use the deadline controls.')
    }
  }
  return action.parse({
    tool: 'simulate',
    view: ticket
      ? 'timeline'
      : /table/i.test(prompt)
        ? 'table'
        : /chart|bars?/i.test(prompt)
          ? 'chart'
          : /change|exclu|miss|late/i.test(prompt)
            ? 'changes'
            : 'summary',
    ...(ticket ? { ticket } : {}),
    ...(minutes ? { minutes } : {}),
    ...(service ? { service } : {}),
  })
}
