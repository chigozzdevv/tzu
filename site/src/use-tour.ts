import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import { isView, type View, views } from '@/site/tour'

const boundaryBuffer = 0.12

export function useTour() {
  const [index, setIndex] = useState(0)
  const layout = useRef<HTMLDivElement>(null)
  const choose = useRef<(index: number) => void>(setIndex)

  useLayoutEffect(() => {
    const frame = layout.current
    const pin = frame?.parentElement
    const section = pin?.parentElement
    const preview = frame?.querySelector('iframe')
    if (!frame || !pin || !section || !preview) return
    const wide = matchMedia(
      '(min-width: 1024px) and (min-height: 720px) and (prefers-reduced-motion: no-preference)',
    )
    const descriptions = frame.querySelectorAll<HTMLElement>('.tour-step p')
    const offerLink = document.querySelector<HTMLAnchorElement>('[data-counteroffer]')
    let active = 0
    let slot = 0
    let travel = 0
    let offset = 0
    let pending = 0
    let manual = false

    const send = (view?: View) => {
      preview.contentWindow?.postMessage({ view, follow: travel > 0 && !manual }, location.origin)
    }
    const update = (next: number, selected: boolean) => {
      manual = selected
      active = next
      frame.setAttribute('data-moving', '')
      setIndex(next)
    }
    function display(next: number, selected: boolean) {
      update(next, selected)
      send(views[next])
    }
    choose.current = (next) => display(next, true)

    function receive(event: MessageEvent) {
      if (event.origin !== location.origin || event.source !== preview?.contentWindow) return
      if (event.data === 'ready') send(views[active])
      if (isView(event.data)) update(views.indexOf(event.data), true)
    }

    const position = () => (offset - section.getBoundingClientRect().top) / travel
    const clamp = (step: number) => Math.max(0, Math.min(step, views.length - 1))
    function follow() {
      pending = 0
      if (!travel) return
      const step = position() * views.length
      if (step >= slot - boundaryBuffer && step < slot + 1 + boundaryBuffer) return
      const next = clamp(Math.floor(step))
      if (next === slot) return
      const forward = next > slot
      slot = next
      if (manual && (forward ? next <= active : next >= active)) return
      display(next, false)
    }
    function schedule() {
      if (!pending && travel) pending = requestAnimationFrame(follow)
    }

    function resize() {
      if (!frame || !pin || !section) return
      const tallest = Math.max(...Array.from(descriptions, (item) => item.offsetHeight))
      frame.removeAttribute('data-moving')
      frame.style.setProperty('--detail-height', `${tallest}px`)
      section.toggleAttribute('data-pinned', wide.matches)
      offset = parseFloat(getComputedStyle(section).scrollMarginTop)
      const distance = wide.matches ? section.offsetHeight - pin.offsetHeight : 0
      if (distance !== travel) {
        travel = distance
        slot = travel ? clamp(Math.floor(position() * views.length)) : 0
        send()
      }
    }
    function openOffer(event: MouseEvent) {
      if (!section || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
      event.preventDefault()
      section.scrollIntoView({ block: 'start' })
      slot = 0
      display(1, true)
      document.getElementById('feature-1')?.focus({ preventScroll: true })
    }
    const observer = new ResizeObserver(resize)
    for (const description of descriptions) observer.observe(description)
    observer.observe(pin)
    resize()
    window.addEventListener('message', receive)
    offerLink?.addEventListener('click', openOffer)
    wide.addEventListener('change', resize)
    window.addEventListener('scroll', schedule, { passive: true })
    return () => {
      cancelAnimationFrame(pending)
      observer.disconnect()
      window.removeEventListener('message', receive)
      offerLink?.removeEventListener('click', openOffer)
      wide.removeEventListener('change', resize)
      window.removeEventListener('scroll', schedule)
      section.removeAttribute('data-pinned')
    }
  }, [])

  const select = useCallback((next: number) => choose.current(next), [])
  return { layout, index, select }
}
