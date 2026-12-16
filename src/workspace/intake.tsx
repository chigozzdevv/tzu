import {
  ArrowRight,
  ChevronDown,
  FileText,
  Monitor,
  PanelsTopLeft,
  Paperclip,
  X,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { Intake as Input, Source } from '@/shared/review'
import { useActivity } from '@/ui/activity'
import { reviewPath } from '@/ui/client'
import { Heading, useDesk } from '@/ui/desk'
import { fileText } from '@/workspace/file-text'
import { Picker } from '@/workspace/picker'

export function Intake() {
  const { client, reload } = useDesk()
  const [picking, setPicker] = useState(false)
  const [menu, toggle] = useState(false)
  const [text, write] = useState('')
  const [page, attach] = useState<Source>()
  const [documents, setDocuments] = useState<Input['documents']>([])
  const [over, setOver] = useState(false)
  const { busy, task, error } = useActivity()
  const trigger = useRef<HTMLButtonElement>(null)
  const popup = useRef<HTMLDivElement>(null)
  const files = useRef<HTMLInputElement>(null)
  const input = useRef<HTMLTextAreaElement>(null)
  const ready = !!(text.trim() || page || documents.length)
  useEffect(() => {
    if (!menu) return
    function dismiss(e: Event) {
      if (e.target instanceof Node && !popup.current?.contains(e.target)) toggle(false)
    }
    function close(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        toggle(false)
        trigger.current?.focus()
      }
    }
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('focusin', dismiss)
    document.addEventListener('keydown', close)
    return () => {
      document.removeEventListener('pointerdown', dismiss)
      document.removeEventListener('focusin', dismiss)
      document.removeEventListener('keydown', close)
    }
  }, [menu])
  function selectFiles(batch: File[]) {
    if (!batch.length) return
    task(async () => {
      if (documents.length + batch.length > 5) throw Error('Attach up to five documents.')
      const next = [...documents]
      for (const file of batch) {
        const result = await fileText(file)
        if (!next.some((d) => d.title === result.title && d.text === result.text)) next.push(result)
      }
      setDocuments(next)
    })
  }
  function submit() {
    task(async () => {
      const docs = [...documents]
      const clause = text.trim()
      if (clause) {
        // Stop at a line or sentence boundary, keeping periods in U.S.A. and §1.06.
        const [heading] = clause.split(/[\r\n]|(?<!\.\p{L})\.(?=\s|$)/u, 1)
        const title = heading?.slice(0, 72).trim() || 'Contract'
        docs.push({ text: clause, title, kind: 'text' })
      }
      if (docs.reduce((sum, d) => sum + d.text.length, 0) > 120000)
        throw Error('Select up to 120,000 characters for this review.')
      const source = page && { id: page.id, version: page.version }
      const saved =
        page && !docs.length
          ? await client.call('create', { page: page.id, version: page.version })
          : await client.call('intake', { documents: docs, ...(source ? { page: source } : {}) })
      reload()
      client.navigate(
        reviewPath(
          saved.review,
          'run' in saved && typeof saved.run === 'string' ? saved.run : undefined,
        ),
      )
    })
  }
  if (picking)
    return (
      <Picker
        cancel={() => setPicker(false)}
        choose={(source) => {
          attach(source)
          setPicker(false)
        }}
      />
    )
  return (
    <div className="intake">
      <Heading title="New review" />
      <fieldset
        aria-label="Contract input"
        className={'editor' + (over ? ' over' : '')}
        onDragOver={(e) => {
          e.preventDefault()
          setOver(true)
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault()
          setOver(false)
          selectFiles(Array.from(e.dataTransfer.files))
        }}
      >
        {(page || documents.length > 0) && (
          <div className="attachments" aria-live="polite">
            {page && (
              <span>
                <PanelsTopLeft size={17} />
                {page.title}
                <button
                  type="button"
                  className="bare"
                  aria-label="Remove page"
                  disabled={busy}
                  onClick={() => attach(undefined)}
                >
                  <X size={15} />
                </button>
              </span>
            )}
            {documents.map((file, i) => (
              <span key={file.title + String(i)}>
                <FileText size={17} />
                {file.title}
                <button
                  type="button"
                  className="bare"
                  aria-label={'Remove ' + file.title}
                  disabled={busy}
                  onClick={() => setDocuments(documents.filter((d) => d !== file))}
                >
                  <X size={15} />
                </button>
              </span>
            ))}
          </div>
        )}
        <textarea
          aria-label="Contract or clause"
          value={text}
          ref={input}
          onChange={(e) => write(e.target.value)}
          placeholder={
            page || documents.length ? 'Add a clause…' : 'Type or paste a contract or clause…'
          }
          disabled={busy}
          maxLength={120000}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && ready) submit()
          }}
        />
        <div className="tc-row">
          <div className="sources" ref={popup}>
            <button
              type="button"
              ref={trigger}
              disabled={busy}
              className={ready ? '' : 'tc-primary'}
              aria-expanded={menu}
              onClick={() => toggle(!menu)}
            >
              <Paperclip size={16} />
              Upload
              <ChevronDown size={14} />
            </button>
            {menu && (
              <div className="source-menu">
                <button
                  type="button"
                  onClick={() => {
                    toggle(false)
                    files.current?.click()
                  }}
                >
                  <Monitor size={16} />
                  Upload from computer
                </button>
                <button
                  type="button"
                  onClick={() => {
                    toggle(false)
                    setPicker(true)
                  }}
                >
                  <PanelsTopLeft size={16} />
                  {page ? 'Change Confluence page' : 'Import from Confluence'}
                </button>
              </div>
            )}
            <input
              type="file"
              ref={files}
              hidden
              multiple
              accept=".txt,.docx,.pdf"
              aria-label="Contract files"
              onChange={(e) => {
                selectFiles(Array.from(e.target.files ?? []))
                e.target.value = ''
              }}
            />
          </div>
          <button className="tc-primary" type="button" disabled={!ready || busy} onClick={submit}>
            {busy ? 'Reading…' : 'Continue'}
            <ArrowRight size={16} />
          </button>
        </div>
      </fieldset>
      {error && <p role="alert">{error}</p>}
    </div>
  )
}
