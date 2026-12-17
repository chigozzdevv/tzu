import { useLayoutEffect, useRef, useState } from 'react'
import { isView, type Scenario, type View, views } from '@/site/tour'

export function useTour(scenario: Scenario) {
  const preview = useRef<HTMLIFrameElement>(null)
  const active = useRef<View>('Impact')
  const [index, setIndex] = useState(0)

  function select(next: number) {
    const view = views[next]
    if (!view) return
    active.current = view
    setIndex(next)
    preview.current?.contentWindow?.postMessage({ scenario, view }, location.origin)
  }

  useLayoutEffect(() => {
    const frame = preview.current
    if (!frame) return
    function receive({ data, source, origin }: MessageEvent) {
      if (!frame || origin !== location.origin || source !== frame.contentWindow) return
      if (data === 'ready') {
        frame.contentWindow?.postMessage({ scenario, view: active.current }, location.origin)
      } else if (isView(data)) {
        active.current = data
        setIndex(views.indexOf(data))
      } else if (Number.isFinite(data?.height) && data.height > 0) {
        frame.height = String(Math.ceil(data.height))
      }
    }
    window.addEventListener('message', receive)
    active.current = 'Impact'
    setIndex(0)
    frame.contentWindow?.postMessage({ scenario, view: 'Impact' }, location.origin)
    return () => window.removeEventListener('message', receive)
  }, [scenario])

  return { preview, index, select }
}
