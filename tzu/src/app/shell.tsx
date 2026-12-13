import ForgeReconciler, { Frame } from '@forge/react'
import { Global, LinkMenuItem, Main, Sidebar } from '@forge/react/global'

function Shell() {
  return (
    <Global>
      <Sidebar>
        <LinkMenuItem label="Contracts" href="/contracts" />
        <LinkMenuItem label="Sample contract" href="/sample" />
        <LinkMenuItem label="Settings" href="/settings" />
      </Sidebar>
      <Main>
        <Frame resource="workspace" />
      </Main>
    </Global>
  )
}
ForgeReconciler.render(<Shell />)
