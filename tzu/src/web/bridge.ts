import { invoke, router, view } from '@forge/bridge'
import type { Envelope, Input, Method, Output } from '@/shared/invoke'
import type { Client } from '@/web/client'

export async function connect(onLock: (message: string) => void) {
  const context = await view.getContext()
  const history = await view.createHistory()
  const client: Client = {
    origin: new URL(context.siteUrl).origin,
    navigate: (path) => history.push(path),
    replace: (path) => history.replace(path),
    open: (path) => {
      void router.open(path)
    },
    async call<K extends Method>(name: K, input: Input<K>): Promise<Output<K>> {
      const response = await invoke<Input<K>, Envelope<Output<K>>>(name, input)
      const result = 'body' in response ? response.body : response
      if (!result.ok) {
        if (['forbidden', 'changed', 'expired'].includes(result.code)) onLock(result.message)
        throw Error(result.message)
      }
      return result.data
    },
  }
  return { client, history }
}
