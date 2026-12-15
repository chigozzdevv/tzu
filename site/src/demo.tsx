import type { ContextType } from 'react'
import { createRoot } from 'react-dom/client'
import { type Tab, TabNavigation } from '@/review/tabs'
import { localClient } from '@/samples/local'
import { renewal } from '@/site/support'
import { isView } from '@/site/tour'
import { entryPath, reviewPath } from '@/ui/client'
import { type Connect, Workspace } from '@/workspace/workspace'
import '@/workspace/styles'

const guided = window.parent !== window && location.search === '?tour'
const send = (message: string) => window.parent.postMessage(message, location.origin)

function sandbox() {
  let path = ''
  let renewalPath = ''
  let select: ((tab: Tab) => void) | undefined
  let requested: Tab | undefined

  const navigation: ContextType<typeof TabNavigation> = {
    subscribe(current, choose) {
      if (current !== renewalPath) return () => {}
      select = choose
      if (requested) {
        const target = requested
        requested = undefined
        choose(target)
      }
      return () => {
        select = undefined
      }
    },
    selected(current, tab) {
      if (current === renewalPath && isView(tab)) send(tab)
    },
  }

  const connect: Connect = async (move) => {
    function visit(next: string, mode?: 'overlay') {
      path = next
      move(next, mode)
    }
    const client = localClient(visit, renewal)
    const { recent } = await client.call('welcome', {})
    const review = recent.find((item) => item.page === '1041')
    const agreement = recent.find((item) => item.page === '1042')
    if (!review?.latest || !agreement?.watch) throw Error('Renewal unavailable.')
    renewalPath = entryPath(review)
    path = renewalPath
    if (!guided) return { client, initial: path }

    const activePath = entryPath(agreement)
    const runPrefix = reviewPath(review.id) + '/runs/'
    function show(event: MessageEvent) {
      if (event.source !== window.parent || event.origin !== location.origin) return
      const target = event.data
      if (!isView(target)) return
      window.scrollTo(0, 0)
      if (target === 'Active') {
        requested = undefined
        if (path !== activePath) visit(activePath, path === renewalPath ? 'overlay' : undefined)
      } else if (path === renewalPath && select) {
        select(target)
      } else {
        requested = target
        if (path !== renewalPath) visit(renewalPath)
      }
    }
    client.navigate = (next) => {
      if (next.startsWith(runPrefix) && !next.includes('/reports/')) renewalPath = next
      visit(next)
    }
    return {
      client,
      initial: path,
      listen() {
        window.addEventListener('message', show)
        send('ready')
        return () => window.removeEventListener('message', show)
      },
    }
  }

  return (
    <TabNavigation.Provider value={guided ? navigation : null}>
      <Workspace connect={connect} />
    </TabNavigation.Provider>
  )
}

const root = document.getElementById('root')
if (root) createRoot(root).render(sandbox())
