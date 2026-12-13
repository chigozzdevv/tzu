import { createRoot } from 'react-dom/client'
import { Brand } from '@/ui/brand'
import { Sample } from '@/ui/sample'
import { Workspace } from '@/web/workspace'
import '@/ui/base.css'
import '@/ui/review.css'

const root = document.getElementById('root')
if (root)
  createRoot(root).render(
    window.self !== window.top ? (
      <Workspace />
    ) : (
      <div className="tc-app">
        <div className="tc-bar-top">
          <Brand />
          <span className="tc-sub">Local preview · No customer data</span>
        </div>
        <main className="tc-main">
          <Sample />
        </main>
      </div>
    ),
  )
