import { useLayoutEffect, useRef, useState } from 'react'

export function useTour(count: number) {
  const [index, setIndex] = useState(0)
  const layout = useRef<HTMLDivElement>(null)
  const jump = useRef<(index: number) => void>(setIndex)

  useLayoutEffect(() => {
    const frame = layout.current
    const pin = frame?.parentElement
    const section = pin?.parentElement
    if (!frame || !pin || !section) return
    const wide = matchMedia('(min-width: 1024px) and (prefers-reduced-motion: no-preference)')
    let offset = 0
    let travel = 0
    let pending = 0
    const progress = () => offset - section.getBoundingClientRect().top
    function follow() {
      pending = 0
      if (!travel) return
      const step = Math.floor((progress() / travel) * count)
      setIndex(Math.max(0, Math.min(step, count - 1)))
    }
    function scroll() {
      if (travel && !pending) pending = requestAnimationFrame(follow)
    }
    function resize() {
      if (!pin || !section || !frame) return
      offset = parseFloat(getComputedStyle(section).scrollMarginTop)
      const fits = frame.offsetHeight + 64 <= window.innerHeight - offset
      section.toggleAttribute('data-pinned', wide.matches && fits)
      travel = wide.matches && fits ? section.offsetHeight - pin.offsetHeight : 0
      follow()
    }
    jump.current = (next) => {
      setIndex(next)
      if (travel) {
        const target = ((next + 0.5) / count) * travel
        window.scrollBy({ top: target - progress(), behavior: 'instant' })
      }
    }
    const offerLink = document.querySelector<HTMLAnchorElement>('[data-counteroffer]')
    function openOffer(event: MouseEvent) {
      if (!section || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
      event.preventDefault()
      jump.current(1)
      if (!travel) section.scrollIntoView({ block: 'start' })
      document.getElementById('feature-1')?.focus({ preventScroll: true })
    }
    const observer = new ResizeObserver(resize)
    observer.observe(frame)
    resize()
    offerLink?.addEventListener('click', openOffer)
    wide.addEventListener('change', resize)
    window.addEventListener('resize', resize)
    window.addEventListener('scroll', scroll, { passive: true })
    return () => {
      cancelAnimationFrame(pending)
      observer.disconnect()
      offerLink?.removeEventListener('click', openOffer)
      wide.removeEventListener('change', resize)
      window.removeEventListener('resize', resize)
      window.removeEventListener('scroll', scroll)
      section.removeAttribute('data-pinned')
    }
  }, [count])

  return { layout, index, select: (next: number) => jump.current(next) }
}
