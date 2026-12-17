import { randomUUID } from 'node:crypto'
import { route } from '@forge/api'
import { kvs } from '@forge/kvs'
import { z } from 'zod'
import { newSource } from '@/agent/mcp'
import { readSource } from '@/agent/rovo-adapter'
import { getPage } from '@/integrations/confluence/page'
import { caller } from '@/integrations/identity'
import { reviewFilter } from '@/privacy/agent'
import { access, installation } from '@/server/access'
import { denied, expired, ReviewError } from '@/server/errors'
import { schemas } from '@/server/validation'
import { clauseDocument, type Intake, type Source } from '@/shared/review'
import { recordActivity } from '@/storage/audit'
import { digest } from '@/storage/digest'
import { serialized } from '@/storage/lock'
import { ttl } from '@/storage/records'
import { storeReview } from '@/storage/reviews'
import { composeSource } from '@/storage/source'

type Pending = { binding: string; expires: number; review: string; saved?: true }
type Input = z.infer<typeof newSource>
const tenant = /^https:\/\/[a-z0-9-]+\.atlassian\.net$/

async function siteOrigin() {
  try {
    const response = await caller().requestConfluence(route`/wiki/api/v2/pages?limit=1`)
    if (response.ok) {
      const data = z.object({ _links: z.object({ base: z.string() }) }).parse(await response.json())
      const origin = new URL(data._links.base).origin
      if (tenant.test(origin)) return origin
    }
  } catch {
    // The installation-relative review URL still works for all five tools.
  }
  return ''
}

async function readInput(input: Input): Promise<{
  source: Source
  documents?: Intake['documents']
  origin?: string
}> {
  if ('confluence_url' in input) {
    const link = new URL(input.confluence_url)
    const path = /^\/wiki\/(?:spaces\/[^/]+\/)?pages\/(\d{1,32})(?:\/|$)/.exec(link.pathname)?.[1]
    const query = link.searchParams.getAll('pageId')
    const id = link.pathname === '/wiki/pages/viewpage.action' ? query[0] : path
    if (
      !tenant.test(link.origin) ||
      link.username ||
      link.password ||
      !id ||
      !/^\d{1,32}$/.test(id) ||
      query.length > 1 ||
      (query.length && query[0] !== id)
    )
      throw new ReviewError('Use the full link to a published Confluence page on this site.')
    return { source: await getPage(id, undefined, link.origin), origin: link.origin }
  }
  const { contract_text: text, file_name: title } = input
  if (/^(?:https?:\/\/\S+$|data:|%PDF-|JVBERi0|UEsDB)/i.test(text))
    throw new ReviewError('Pass readable contract text or use confluence_url for a published page.')
  const { documents } = schemas.intake.parse({
    documents: [title ? { text, title, kind: 'file' } : clauseDocument(text)],
  })
  return { documents, source: composeSource(documents) }
}

export async function startReview(actor: string, raw: unknown) {
  const result = newSource.safeParse(raw)
  if (!result.success)
    return {
      status: 'invalid',
      next_step:
        'Send one source. Use contract_text for up to 120,000 characters of exact wording, confluence_url for a published page, or result_url for an existing review.',
    }
  const input = result.data
  const { operation_id: operation, confirmed } = input
  if (!!confirmed !== !!operation) denied()
  const site = installation().installation
  const { source, documents, origin } = await readInput(input)
  if (!source.passages.some((p) => !p.blocked && p.text.trim()))
    throw new ReviewError('No readable contract text. Provide the relevant passage.')
  const binding = digest({
    actor,
    site,
    page: source.id,
    version: source.version,
    digest: source.digest,
  })
  const key = (token: string) => 'agent-intake:' + token
  if (!operation) {
    const token = randomUUID()
    const review = randomUUID()
    const expires = Date.now() + 600000
    await kvs.set(key(token), { binding, review, expires }, { ttl: ttl(expires) })
    const first = source.passages.find((p) => !p.blocked)
    const filter = reviewFilter(review, source.passages)
    return {
      status: 'confirmation_required',
      operation_id: token,
      expires,
      source: documents ? source.kind : 'confluence',
      version: source.version,
      total: source.passages.length,
      preview: filter.mask(first?.text ?? '').slice(0, 280),
      next_step:
        'Ask once before saving this private review in Tzu. After explicit approval repeat tzu_read with the exact source, this operation_id and confirmed=true. Never ask the user to resend the source.',
    }
  }
  const pending = await kvs.get<Pending>(key(operation))
  if (!pending || pending.expires <= Date.now()) expired()
  if (pending.binding !== binding) denied()
  const { review } = pending
  await serialized(review, async () => {
    const current = await kvs.get<Pending>(key(operation))
    if (!current || current.expires <= Date.now()) expired()
    if (current.binding !== binding || current.review !== review) denied()
    if (current.saved) {
      await access(review, actor, true)
      return
    }
    const saved = await storeReview(actor, source, source.id, documents, {
      id: review,
      agent: true,
    })
    await recordActivity(actor, documents ? 'intake' : 'create', { operation }, saved)
    await kvs.set(key(operation), { ...current, saved: true }, { ttl: ttl(current.expires) })
  })
  const url = (origin ?? (await siteOrigin())) + '/apps/' + site + '/reviews/' + review
  return {
    status: 'saved',
    url,
    version: source.version,
    ...readSource(review, source.passages),
    next_step:
      'Pass this url to tzu_context as result_url to check available evidence. Reuse it for the rest of this review.',
  }
}
