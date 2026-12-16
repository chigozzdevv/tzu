import { invoke, router, view } from '@forge/bridge'
import type { Envelope, Input, Method, Output } from '@/shared/invoke'
import type { Client } from '@/ui/client'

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
    async call<K extends Method>(
      name: K,
      input: Input<K>,
      onResultDenied?: () => void,
    ): Promise<Output<K>> {
      let cursor: string | undefined
      const parts: string[] = []
      for (;;) {
        const response = await invoke<Input<K>, Envelope<Output<K>>>(
          name,
          cursor ? { ...input, __cursor: cursor } : input,
        )
        const result = 'body' in response ? response.body : response
        if (result.ok) return result.data
        if (result.code === 'part' && result.part) {
          parts.push(result.part)
          if (!result.cursor) {
            const { gunzipSync, strFromU8 } = await import('fflate')
            const bytes = Uint8Array.from(atob(parts.join('')), (c) => c.charCodeAt(0))
            return JSON.parse(strFromU8(gunzipSync(bytes))) as Output<K>
          }
        }
        if ((result.code === 'continue' || result.code === 'part') && result.cursor) {
          cursor = result.cursor
          continue
        }
        if (name === 'result' && result.code === 'forbidden' && onResultDenied) onResultDenied()
        else if (
          name !== 'alertDetails' &&
          ['forbidden', 'changed', 'expired'].includes(result.code)
        )
          onLock(result.message)
        throw Error(result.message)
      }
    },
  }
  return { client, history }
}
