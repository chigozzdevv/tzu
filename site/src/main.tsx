import { createRoot } from 'react-dom/client'
import { Preview, Requests } from '@/site/preview'
import '@/site/site.css'

const hero = document.getElementById('preview')
const requests = document.getElementById('requests')
if (hero) createRoot(hero).render(<Preview />)
if (requests) createRoot(requests).render(<Requests />)
const url = (import.meta as ImportMeta & { env: Record<string, string> }).env.VITE_TZU_INSTALL_URL
if (url && /^https:\/\/developer\.atlassian\.com\/console\/install\//.test(url)) {
  for (const link of document.querySelectorAll<HTMLAnchorElement>('[data-install]')) link.href = url
  const status = document.getElementById('distribution')
  if (status)
    status.textContent =
      'An Atlassian site administrator can open the installation link above and review the requested permissions.'
}
