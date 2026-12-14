import { chat, type Prompt } from '@forge/llm'

export const model = 'claude-haiku-5-5'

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
  const response = await chat(prompt)
  if (response.usage)
    console.info(
      'Tzu model usage',
      prompt.model,
      tool,
      response.usage.input_tokens,
      response.usage.output_tokens,
    )
  const choice = response.choices[0]
  const calls = choice?.message.tool_calls
  const fn = calls?.[0]?.function
  if (!fn || calls?.length !== 1 || fn.name !== tool || choice?.finish_reason === 'length') return
  const raw: unknown = fn.arguments
  const decoded = decode(raw)
  console.info('Tzu tool format', tool, typeof raw, decoded ? 'object' : 'unreadable')
  return decoded
}
