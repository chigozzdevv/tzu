import type { ContextType } from 'react'
import { createRoot } from 'react-dom/client'
import { type Tab, TabNavigation } from '@/review/tabs'
import { localClient } from '@/samples/local'
import { renewal } from '@/site/support'
import { isView } from '@/site/tour'
import { entryPath, reviewPath } from '@/ui/client'
import { type Connect, Workspace } from '@/workspace/workspace'
import '@/workspace/styles'
import '@/site/preview.css'

const guided = window.parent !== window && location.search === '?tour'
const view = new URLSearchParams(location.search).get('view')
const send = (message: string) => window.parent.postMessage(message, location.origin)

function sandbox() {
  let path = ''
  let renewalPath = ''
  let select: ((tab: Tab) => void) | undefined
  let requested: Tab | undefined
  let applying = false

  function apply(tab: Tab) {
    applying = true
    try {
      select?.(tab)
    } finally {
      applying = false
    }
  }

  const navigation: ContextType<typeof TabNavigation> = {
    subscribe(current, choose) {
      if (current !== renewalPath) return () => {}
      select = choose
      if (requested) {
        const target = requested
        requested = undefined
        apply(target)
      }
      return () => {
        select = undefined
      }
    },
    selected(current, tab) {
      if (guided && !applying && current === renewalPath && isView(tab)) send(tab)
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
    if (!guided) {
      if (view === 'Contract') path = reviewPath(review.id) + '/source'
      if (view === 'Evidence' || view === 'Counteroffer' || view === 'Report') requested = view
      return { client, initial: path }
    }

    const activePath = entryPath(agreement)
    const runPrefix = reviewPath(review.id) + '/runs/'
    const root = document.documentElement
    function engage() {
      root.removeAttribute('data-follow')
    }
    function show(event: MessageEvent) {
      if (event.source !== window.parent || event.origin !== location.origin) return
      if (typeof event.data?.follow !== 'boolean') return
      root.toggleAttribute('data-follow', event.data.follow)
      const target = event.data.view
      if (!isView(target)) return
      window.scrollTo(0, 0)
      if (target === 'Active') {
        requested = undefined
        if (path !== activePath) visit(activePath, path === renewalPath ? 'overlay' : undefined)
      } else if (path === renewalPath && select) {
        apply(target)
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
        root.setAttribute('data-tour', '')
        window.addEventListener('pointerdown', engage, true)
        window.addEventListener('focusin', engage)
        window.addEventListener('message', show)
        send('ready')
        return () => {
          window.removeEventListener('pointerdown', engage, true)
          window.removeEventListener('focusin', engage)
          window.removeEventListener('message', show)
          root.removeAttribute('data-tour')
          engage()
        }
      },
    }
  }

  return (
    <TabNavigation.Provider value={guided || view ? navigation : null}>
      <Workspace connect={connect} />
    </TabNavigation.Provider>
  )
}

const root = document.getElementById('root')
if (root) createRoot(root).render(sandbox())
