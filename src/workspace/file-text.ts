import type { Intake } from '@/shared/review'

async function pdf(data: ArrayBuffer) {
  const [lib, worker] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ])
  lib.GlobalWorkerOptions.workerSrc = worker.default
  const task = lib.getDocument({
    data: new Uint8Array(data),
    useWasm: false,
    useWorkerFetch: false,
    disableFontFace: true,
    stopAtErrors: true,
  })
  try {
    const doc = await task.promise
    if (doc.numPages > 180) throw Error('Choose a shorter PDF of up to 180 pages.')
    const blocks: string[] = []
    for (let page = 1; page <= doc.numPages; page++) {
      const sheet = await doc.getPage(page)
      const { items } = await sheet.getTextContent()
      const text = items
        .flatMap((item) => ('str' in item ? [item.str] : []))
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim()
      if (!text)
        throw Error(
          'This PDF contains a page without readable text. Paste the relevant wording or upload a searchable PDF.',
        )
      blocks.push(text)
      sheet.cleanup()
    }
    return blocks.join('\n')
  } finally {
    await task.destroy()
  }
}
async function word(data: ArrayBuffer) {
  const { Unzip, UnzipInflate } = await import('fflate')
  const chunks: Uint8Array[] = []
  let size = 0,
    done = false
  const reader = new Unzip((file) => {
    if (file.name !== 'word/document.xml') return
    file.ondata = (err, bytes, last) => {
      size += bytes.byteLength
      if (err || size > 8000000) throw Error('Use a smaller Word document.')
      chunks.push(bytes)
      done = last
    }
    file.start()
  })
  reader.register(UnzipInflate)
  const bytes = new Uint8Array(data)
  for (let i = 0; i < bytes.length; i += 4096)
    reader.push(bytes.subarray(i, i + 4096), i + 4096 >= bytes.length)
  if (!done) throw Error('Choose a readable DOCX file.')
  const xml = await new Blob(chunks as BlobPart[]).text()
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw Error('Choose a plain Word document.')
  const doc = new DOMParser().parseFromString(xml, 'application/xml')
  if (doc.querySelector('parsererror')) throw Error('Check the Word document.')
  return Array.from(doc.getElementsByTagNameNS('*', 'p'), (p) =>
    Array.from(p.getElementsByTagNameNS('*', 't'), (n) => n.textContent).join(''),
  ).join('\n')
}
export async function fileText(file: File): Promise<Intake['documents'][number]> {
  if (file.size > 15 * 1024 * 1024) throw Error('Choose a file smaller than 15 MB.')
  const ext = file.name.split('.').at(-1)?.toLowerCase()
  if (!ext || !['pdf', 'txt', 'docx'].includes(ext)) throw Error('Choose a PDF, DOCX or text file.')
  let text: string
  try {
    text = (
      await (ext === 'pdf'
        ? pdf(await file.arrayBuffer())
        : ext === 'docx'
          ? word(await file.arrayBuffer())
          : file.text())
    ).trim()
  } catch (e) {
    throw Error(
      e instanceof Error && /^(Choose|Use|This PDF)/.test(e.message)
        ? e.message
        : 'Could not read ' + file.name + '. Check the file or paste the text.',
    )
  }
  if (!text || text.includes('\u0000')) throw Error('No readable text in ' + file.name + '.')
  return { title: file.name.slice(0, 180), text, kind: 'file' }
}
