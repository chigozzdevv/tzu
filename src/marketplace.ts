import { getAppContext } from '@forge/api'
import * as app from '@/index'

// This entry is bundled only for the licensed Marketplace registration.
// Forge provides the entitlement independently of the payload and the bridge.
function licensed() {
  return getAppContext().license?.active === true
}

const message = 'Tzu needs an active subscription or trial. Ask your site admin to check billing.'

export async function handler(...args: Parameters<typeof app.handler>) {
  // Owners can still find and erase their records after cancellation.
  if (!['welcome', 'open', 'remove'].includes(args[0].call.functionKey) && !licensed())
    return { ok: false, code: 'forbidden', message }
  return app.handler(...args)
}

function action<Args extends unknown[], Result>(run: (...args: Args) => Promise<Result>) {
  return async (...args: Args) => {
    if (!licensed()) return { status: 'forbidden', next_step: message }
    return run(...args)
  }
}
export const readContract = action(app.readContract)
export const gatherContext = action(app.gatherContext)
export const simulate = action(app.simulate)
export const optimize = action(app.optimize)
export const generateReport = action(app.generateReport)
export const mcpScope = action(app.mcpScope)
export const mcpCompare = action(app.mcpCompare)
export const mcpDeadlines = action(app.mcpDeadlines)

export async function ingest(...args: Parameters<typeof app.ingest>) {
  if (!licensed()) return { outputKey: 'rejected' }
  return app.ingest(...args)
}

function job<Args extends unknown[], Result>(run: (...args: Args) => Promise<Result>) {
  return async (...args: Args) => {
    if (licensed()) return run(...args)
  }
}
export const schedule = job(app.schedule)
export const monitor = job(app.monitor)
export const processReplay = job(app.processReplay)

// Privacy reporting and expiry must never depend on the subscription.
export const privacy = app.privacy
