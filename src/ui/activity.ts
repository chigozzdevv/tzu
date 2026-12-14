import { useRef, useState } from 'react'

export function useActivity() {
  const lock = useRef(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [note, setNote] = useState('')
  async function task(action: () => Promise<unknown>) {
    if (lock.current) return
    lock.current = true
    setBusy(true)
    setError('')
    setNote('')
    try {
      await action()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Try again.')
    } finally {
      lock.current = false
      setBusy(false)
    }
  }
  return { busy, error, note, setNote, task }
}
