import { createRoot } from 'react-dom/client'
import { ScopeForm } from '@/web/scope'
import { type Connect, Workspace } from '@/workspace/workspace'
import '@/workspace/styles'

const connect: Connect = async (move, lock) => {
  if (window.self === window.top) {
    const { localClient } = await import('@/samples/local')
    return { client: localClient(move, window.location.pathname === '/sample') }
  }
  const bridge = await import('@/web/bridge')
  const { client, history } = await bridge.connect(lock)
  return {
    client,
    initial: history.location.pathname,
    listen: (visit) => history.listen(({ pathname }) => visit(pathname)),
  }
}

const root = document.getElementById('root')
if (root) createRoot(root).render(<Workspace connect={connect} scope={ScopeForm} />)
