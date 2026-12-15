import { Ellipsis, X } from 'lucide-react'
import { type ReactNode, useEffect, useId, useRef, useState } from 'react'

export function Dialog({
  title,
  close,
  children,
}: {
  title: string
  close: () => void
  children: ReactNode
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const id = useId()
  useEffect(() => {
    const el = dialog.current
    el?.showModal()
    return () => el?.close()
  }, [])
  return (
    <dialog
      aria-labelledby={id}
      className="sheet-modal"
      ref={dialog}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
    >
      <div className="tc-row modal-title">
        <h2 id={id}>{title}</h2>
        <button type="button" className="bare" aria-label="Close" onClick={close}>
          <X size={18} />
        </button>
      </div>
      {children}
    </dialog>
  )
}

export function More({ children }: { children: ReactNode }) {
  const [open, set] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const id = useId()
  useEffect(() => {
    if (!open) return
    function outside(e: Event) {
      if (!root.current?.contains(e.target as Node)) set(false)
    }
    function key(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        set(false)
        trigger.current?.focus()
      }
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    document.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
      document.removeEventListener('keydown', key)
    }
  }, [open])
  return (
    <div className="more" ref={root}>
      <button
        ref={trigger}
        type="button"
        className="bare tool"
        aria-label="More actions"
        title="More actions"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => set(!open)}
      >
        <Ellipsis size={19} />
      </button>
      {open && (
        <fieldset
          id={id}
          className="more-list"
          onKeyDown={(e) => {
            if (!['ArrowDown', 'ArrowUp'].includes(e.key)) return
            const buttons = Array.from(e.currentTarget.querySelectorAll('button:not(:disabled)'))
            if (!buttons.length) return
            const index = buttons.indexOf(e.target as Element)
            e.preventDefault()
            const next =
              buttons[(index + (e.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length]
            if (next instanceof HTMLButtonElement) next.focus()
          }}
          onClick={(e) => {
            if ((e.target as Element).closest('button')) {
              trigger.current?.focus()
              set(false)
            }
          }}
        >
          {children}
        </fieldset>
      )}
    </div>
  )
}
