import { useCallback, useLayoutEffect, useRef, useState } from 'react'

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
    let scrolling = false
    const preview = frame.querySelector('iframe')
    function drive(event: Event) {
      if (
        event instanceof KeyboardEvent &&
        !['PageDown', 'PageUp', 'ArrowDown', 'ArrowUp', ' '].includes(event.key)
      )
        return
      scrolling = true
    }
    function stop() {
      scrolling = false
    }
    function watchPreview() {
      preview?.contentWindow?.addEventListener('wheel', drive, { passive: true })
    }
    const progress = () => offset - section.getBoundingClientRect().top
    function follow() {
      if (!travel) return
      const position = progress()
      if (!scrolling && position > 0) return
      const step = Math.floor((position / travel) * count)
      setIndex(Math.max(0, Math.min(step, count - 1)))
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
      stop()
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
    preview?.addEventListener('load', watchPreview)
    watchPreview()
    window.addEventListener('wheel', drive, { passive: true })
    window.addEventListener('touchmove', drive, { passive: true })
    window.addEventListener('keydown', drive)
    window.addEventListener('scrollend', stop)
    window.addEventListener('resize', resize)
    window.addEventListener('scroll', follow, { passive: true })
    return () => {
      observer.disconnect()
      offerLink?.removeEventListener('click', openOffer)
      wide.removeEventListener('change', resize)
      preview?.removeEventListener('load', watchPreview)
      preview?.contentWindow?.removeEventListener('wheel', drive)
      window.removeEventListener('wheel', drive)
      window.removeEventListener('touchmove', drive)
      window.removeEventListener('keydown', drive)
      window.removeEventListener('scrollend', stop)
      window.removeEventListener('resize', resize)
      window.removeEventListener('scroll', follow)
      section.removeAttribute('data-pinned')
    }
  }, [count])

  const select = useCallback((next: number) => jump.current(next), [])
  return { layout, index, select }
}
