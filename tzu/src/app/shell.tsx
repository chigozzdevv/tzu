import ForgeReconciler, { Frame } from '@forge/react'
import { Global, LinkMenuItem, Main, Sidebar } from '@forge/react/global'

function Shell() {
  return (
    <Global>
      <Sidebar>
        <LinkMenuItem label="Dashboard" href="/contracts" />
        <LinkMenuItem label="Inbox" href="/inbox" />
        <LinkMenuItem label="New review" href="/new" />
      </Sidebar>
      <Main>
        <Frame resource="workspace" height="100%" />
      </Main>
    </Global>
  )
}
ForgeReconciler.render(<Shell />)
