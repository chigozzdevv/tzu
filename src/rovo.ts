import { kvs } from '@forge/kvs'
import { firstAssessment } from '@/agent/assessment'
import { deliveryResult, financialResult } from '@/agent/comparisons'
import { startReview } from '@/agent/intake'
import { type Action, parseAction, type Request } from '@/agent/mcp'
import { privateReport } from '@/agent/private-report'
import { readSource, serviceResult } from '@/agent/rovo-adapter'
import { checkedInquiry, investigate } from '@/investigation/run'
import { planFor } from '@/monitor/store'
import { requireRun } from '@/results/runs'
import { access, grantsFor } from '@/server/access'
import { denied, ReviewError } from '@/server/errors'
import { transfer } from '@/server/transfer'
import type { DeliveryRecord } from '@/shared/investigation'
import { keyFor } from '@/storage/records'
import { visibleRuns } from '@/storage/reviews'

async function execute(actor: string, key: Action, args: Request) {
  const { review, url, mode } = args
  const { review: record, source } = await access(review, actor, key === 'report')
  const grants = grantsFor(record, actor)
  if (!grants.includes('contract')) denied()
  if (key === 'read')
    return {
      url: args.run ? url + '/runs/' + args.run : mode === 'financial' ? url + '/schedule' : url,
      version: source.version,
      ...readSource(review, source.passages, args.offset),
    }
  if (!grants.includes('evidence')) denied()
  const owner = record.owner === actor
  if (!owner && (mode === 'delivery' || mode === 'financial')) denied()
  const [runs, delivery, financial] = await Promise.all([
    !args.run && (!mode || mode === 'service') ? visibleRuns(review) : [],
    owner && (!mode || mode === 'delivery') ? checkedInquiry(review) : undefined,
    owner && (!mode || mode === 'financial') ? planFor(review) : undefined,
  ])
  const modes = [
    ...(args.run || runs.length ? ['service'] : []),
    ...(delivery ? ['delivery'] : []),
    ...(financial ? ['financial'] : []),
  ]
  if (!modes.length && owner && record.agent)
    return firstAssessment(actor, key, args, record, source)
  if (modes.length !== 1)
    return {
      status: 'needs_input',
      url,
      modes,
      next_step: modes.length
        ? 'Choose the review mode.'
        : 'Open the matching comparison in Tzu first.',
    }
  if (financial) {
    if (!grants.includes('finance')) denied()
    const linked = { ...args, url: url + '/schedule' }
    if (key === 'report')
      return privateReport(actor, linked, { mode: 'financial', plan: financial })
    return financialResult(key, linked, financial)
  }
  if (delivery) {
    const { inquiry, plan } = delivery
    const data = await investigate(actor, { review, inquiry, preview: true })
    if (key === 'report') {
      if (!data.stamp || !data.result)
        return {
          url,
          status: 'needs_input',
          next_step: 'Complete the delivery check in Tzu first.',
        }
      const head = await kvs.get<DeliveryRecord>(keyFor(review, 'delivery-head'))
      return privateReport(actor, args, {
        mode: 'delivery',
        inquiry,
        stamp: data.stamp,
        revision: head?.revision ?? 0,
      })
    }
    return deliveryResult(key, args, plan.work, data)
  }
  const run = args.run ?? (runs.length === 1 && key !== 'report' ? runs[0]?.id : undefined)
  if (!run)
    return {
      status: 'needs_input',
      url,
      next_step: 'Use the selected service result link including /runs/.',
    }
  const linked = { ...args, url: url + '/runs/' + run }
  if (key === 'report') return privateReport(actor, linked, { mode: 'service', run })
  return serviceResult(key, linked, await requireRun(actor, { review, run }))
}

function tool(key: Action) {
  return async (input: unknown, context: { principal?: { accountId?: string } }) => {
    const starting =
      key === 'read' && !(input && typeof input === 'object' && 'result_url' in input)
    try {
      const actor = context?.principal?.accountId
      if (!actor) denied()
      if (starting) return await startReview(actor, input)
      const { cursor, ...args } = parseAction(key, input)
      const result = await transfer(
        actor,
        'tzu_' + key,
        args,
        cursor,
        async (review) => grantsFor((await access(review, actor)).review, actor),
        () => execute(actor, key, args),
      )
      if (result.ok) return result.data
      if (result.code === 'continue')
        return {
          status: 'continue',
          cursor: result.cursor,
          next_step: 'Repeat the same tool and inputs with this cursor to finish checking access.',
        }
      return { status: 'needs_input', next_step: 'Open the full review in Tzu.' }
    } catch (error) {
      const status = error instanceof ReviewError ? error.code : 'invalid'
      if (starting)
        return {
          status,
          next_step:
            status === 'expired' || status === 'changed'
              ? 'Preview the current source again and confirm before saving.'
              : error instanceof ReviewError && status === 'invalid'
                ? error.message
                : 'Check the source, site permissions and confirmation. Use the exact previewed source.',
        }
      return {
        status,
        next_step:
          status === 'changed' || status === 'expired'
            ? 'Reopen the current review. Request a fresh confirmation before saving a report.'
            : 'Check the Tzu link, access and inputs.',
      }
    }
  }
}

export const readContract = tool('read')
export const gatherContext = tool('context')
export const simulate = tool('simulate')
export const optimize = tool('optimize')
export const generateReport = tool('report')
