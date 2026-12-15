import { Ellipsis, X } from 'lucide-react'
import { type ReactNode, useCallback, useEffect, useId, useRef, useState } from 'react'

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

export function More({
  children,
  trigger,
  label = trigger ? undefined : 'More actions',
  disabled = false,
}: {
  children: ReactNode
  trigger?: ReactNode
  label?: string
  disabled?: boolean
}) {
  const [open, set] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const focus = useRef<'first' | 'last' | null>(null)
  const id = useId()
  const focusItem = useCallback(() => {
    if (!focus.current) return
    const items = root.current?.querySelectorAll<HTMLButtonElement>('fieldset button:enabled')
    if (items?.length) items[focus.current === 'last' ? items.length - 1 : 0]?.focus()
    focus.current = null
  }, [])
  useEffect(() => {
    if (!open) return
    focusItem()
    function outside(e: Event) {
      if (!root.current?.contains(e.target as Node)) set(false)
    }
    function key(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        set(false)
        button.current?.focus()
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
  }, [open, focusItem])
  return (
    <div className="more" ref={root}>
      <button
        ref={button}
        type="button"
        className="bare tool"
        disabled={disabled}
        aria-label={label}
        title={label}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onKeyDown={(event) => {
          if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
          event.preventDefault()
          focus.current = event.key === 'ArrowDown' ? 'first' : 'last'
          if (open) focusItem()
          else set(true)
        }}
        onClick={() => set(!open)}
      >
        {trigger ?? <Ellipsis size={19} />}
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
              button.current?.focus()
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
