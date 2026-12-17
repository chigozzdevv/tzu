import { useLayoutEffect, useState } from 'react'
import { createPortal, flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { Features } from '@/site/features'
import { Flow } from '@/site/flow'
import { Rovo } from '@/site/rovo'
import { initialScenario, sandboxUrl } from '@/site/tour'
import '@/site/site.css'
import '@/site/faq.css'
import '@/site/closing.css'

const landingScenario = 'service'

function Landing() {
  const [scenario, onSelect] = useState(() => initialScenario(landingScenario))
  const props = { scenario, onSelect }
  const rovo = document.getElementById('rovo-tools')
  useLayoutEffect(() => {
    for (const link of document.querySelectorAll<HTMLAnchorElement>('a[href^="/demo.html"]')) {
      if (!link.closest('#rovo-tools')) link.href = sandboxUrl(scenario)
    }
    const url = new URL(location.href)
    if (scenario === landingScenario) url.searchParams.delete('scenario')
    else url.searchParams.set('scenario', scenario)
    history.replaceState(history.state, '', url)
  }, [scenario])
  return (
    <>
      <Features {...props} />
      {rovo && createPortal(<Rovo {...props} />, rovo)}
    </>
  )
}
function mountSections() {
  const tour = document.getElementById('tour')
  if (tour) createRoot(tour).render(<Landing />)
  const flow = document.getElementById('flow')
  if (flow) createRoot(flow).render(<Flow />)
}

// On direct links, lay out the sections above the target before native fragment scrolling.
if (location.hash) flushSync(mountSections)
else mountSections()

const bar = document.querySelector('.nav')
const settle = () => bar?.classList.toggle('is-top', window.scrollY < 8)
settle()
window.addEventListener('scroll', settle, { passive: true })
