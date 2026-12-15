import { createRoot } from 'react-dom/client'
import { Workspace } from '@/web/workspace'
import '@/ui/base.css'
import '@/ui/review.css'
import '@/ui/workspace.css'
import '@/review/tabs.css'
import '@/web/home.css'
import '@/web/intake.css'
import '@/review/terms.css'
import '@/review/forecast.css'
import '@/review/offer.css'
import '@/review/decision.css'
import '@/review/records.css'
import '@/review/evidence.css'
import '@/ui/controls.css'

const root = document.getElementById('root')
if (root) createRoot(root).render(<Workspace />)
