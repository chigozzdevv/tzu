import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { Features } from '@/site/features'
import { Flow } from '@/site/flow'
import { Rovo } from '@/site/rovo'
import '@/site/site.css'
import '@/site/faq.css'
import '@/site/closing.css'

function mountSections() {
  const tour = document.getElementById('tour')
  if (tour) createRoot(tour).render(<Features />)

  const flow = document.getElementById('flow')
  if (flow) createRoot(flow).render(<Flow />)

  const rovo = document.getElementById('rovo-tools')
  if (rovo) createRoot(rovo).render(<Rovo />)
}

// On direct links, lay out the sections above the target before native fragment scrolling.
if (location.hash) flushSync(mountSections)
else mountSections()

const bar = document.querySelector('.nav')
const settle = () => bar?.classList.toggle('is-top', window.scrollY < 8)
settle()
window.addEventListener('scroll', settle, { passive: true })
