import { AsyncLocalStorage } from 'node:async_hooks'
import api from '@forge/api'

// Only the scheduled worker supplies an identity. Resolvers always use their own caller.
const identity = new AsyncLocalStorage<string>()
export function asOwner<T>(account: string, run: () => Promise<T>) {
  if (!account) throw Error('Missing monitoring owner')
  return identity.run(account, run)
}
export function caller() {
  const owner = identity.getStore()
  return owner ? api.asUser(owner) : api.asUser()
}
