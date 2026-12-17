import { Ellipsis, X } from 'lucide-react'
import {
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'

export function Dialog({
  title,
  close,
  children,
  busy,
  description,
}: {
  title: string
  close: () => void
  children: ReactNode
  busy?: boolean
  description?: string
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const id = useId()
  useLayoutEffect(() => {
    const el = dialog.current
    el?.showModal()
    return () => el?.close()
  }, [])
  return (
    <dialog
      aria-labelledby={id}
      aria-describedby={description}
      className="sheet-modal"
      ref={dialog}
      onCancel={(e) => {
        e.preventDefault()
        if (!busy) close()
      }}
    >
      <div className="tc-row modal-title">
        <h2 id={id}>{title}</h2>
        <button type="button" className="bare" aria-label="Close" disabled={busy} onClick={close}>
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
  useLayoutEffect(() => {
    if (!open) return
    const list = root.current?.querySelector('fieldset')
    const rect = button.current?.getBoundingClientRect()
    if (!list || !rect) return
    if (
      rect.bottom + list.offsetHeight + 8 > window.innerHeight &&
      rect.top >= list.offsetHeight + 8
    ) {
      list.style.top = 'auto'
      list.style.bottom = 'calc(100% + 4px)'
    }
  }, [open])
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
