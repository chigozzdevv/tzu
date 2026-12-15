import { createRoot } from 'react-dom/client'
import { Evidence } from '@/review/evidence'
import { time } from '@/review/summary'
import { Features } from '@/site/features'
import { proposal, support } from '@/site/support'
import '@/workspace/styles'
import '@/site/process.css'
import '@/site/site.css'

const tour = document.getElementById('tour')
if (tour) createRoot(tour).render(<Features />)

const requests = document.getElementById('requests')
if (requests)
  createRoot(requests).render(
    <Evidence
      run={proposal}
      snapshot={support}
      initial="missed"
      context={'First reply within ' + time(proposal.terms.limits[0]?.minutes)}
    />,
  )
const bar = document.querySelector('.nav')
const settle = () => bar?.classList.toggle('is-top', window.scrollY < 8)
settle()
window.addEventListener('scroll', settle, { passive: true })
const url = (import.meta as ImportMeta & { env: Record<string, string> }).env.VITE_TZU_INSTALL_URL
if (url && /^https:\/\/developer\.atlassian\.com\/console\/install\//.test(url)) {
  for (const link of document.querySelectorAll<HTMLAnchorElement>('[data-install]')) link.href = url
  const status = document.getElementById('distribution')
  if (status)
    status.textContent =
      'An Atlassian site administrator can open the installation link above and review the requested permissions.'
}
