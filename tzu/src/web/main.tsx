import { createRoot } from 'react-dom/client'
import { Workspace } from '@/web/workspace'
import '@/ui/base.css'
import '@/ui/review.css'
import '@/web/workspace.css'
import '@/web/assessment.css'

const root = document.getElementById('root')
if (root) createRoot(root).render(<Workspace />)
