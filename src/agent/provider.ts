import { getAppContext } from '@forge/api'
import { chat, type Prompt } from '@forge/llm'
import { maxBytes, maxOutput, model, reserve, Unavailable } from '@/agent/budget'

export function enabled() {
  return process.env.TZU_AI === 'development' && getAppContext().environmentType === 'DEVELOPMENT'
}

export async function requestModel(prompt: Prompt, tool: string) {
  if (
    !enabled() ||
    prompt.model !== model ||
    Buffer.byteLength(JSON.stringify(prompt)) > maxBytes ||
    !prompt.max_completion_tokens ||
    prompt.max_completion_tokens > maxOutput
  )
    throw new Unavailable('AI is unavailable for this request.')
  const settle = await reserve()
  const response = await chat(prompt)
  if (response.usage) {
    console.info(
      'Tzu model usage',
      model,
      tool,
      response.usage.input_tokens,
      response.usage.output_tokens,
    )
    try {
      await settle(response.usage)
    } catch {
      console.warn('Tzu model budget reservation retained')
    }
  }
  return response
}

// Accept both a native tool object and the JSON-encoded arguments returned by some adapters.
// Clearing null optional values does not relax required fields or coerce data types.
export function decode(value: unknown) {
  let parsed: unknown = value
  if (typeof value === 'string') {
    try {
      parsed = JSON.parse(value)
    } catch {
      return undefined
    }
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return undefined
  const omitEmpty = (_key: string, data: unknown) =>
    data === null || data === '' ? undefined : data
  return JSON.parse(JSON.stringify(parsed, omitEmpty)) as unknown
}

export async function callModel(prompt: Prompt, tool: string) {
  const response = await requestModel(prompt, tool)
  const choice = response.choices[0]
  const calls = choice?.message.tool_calls
  const fn = calls?.[0]?.function
  if (!fn || calls?.length !== 1 || fn.name !== tool || choice?.finish_reason === 'length') return
  const raw: unknown = fn.arguments
  const decoded = decode(raw)
  console.info('Tzu tool format', tool, typeof raw, decoded ? 'object' : 'unreadable')
  return decoded
}
