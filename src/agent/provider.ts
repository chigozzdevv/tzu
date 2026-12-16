import { chat, type Prompt } from '@forge/llm'
import { z } from 'zod'
import { enabled, maxBytes, maxOutput, model, reserve, Unavailable } from '@/agent/budget'
import { modelInput } from '@/privacy/agent'
import type { Passage } from '@/shared/review'
import { digest } from '@/storage/digest'

export { enabled }

export function prepareCall(options: {
  review: string
  tool: string
  instructions: string
  task: string
  facts: unknown
  source?: Passage[]
  schema: z.ZodType
  maxTokens?: number
}) {
  const { review, tool, task, facts, schema, instructions } = options
  const input = modelInput(review, facts, options.source)
  const { $schema: _, ...parameters } = z.toJSONSchema(schema, { target: 'draft-7' })
  const prompt: Prompt = {
    model,
    max_completion_tokens: options.maxTokens ?? maxOutput,
    messages: [
      { role: 'system', content: instructions },
      { role: 'user', content: input.content },
    ],
    tools: [{ type: 'function', function: { name: tool, description: task, parameters } }],
    tool_choice: { type: 'function', function: { name: tool } },
  }
  if (Buffer.byteLength(JSON.stringify(prompt)) > maxBytes)
    throw new Unavailable('This section is too long for AI review.')
  return {
    key: digest({ prompt, source: digest(facts) }),
    read: input.read,
    async send() {
      const result = await callModel(prompt, tool)
      if (result) return input.protect(result)
    },
  }
}

async function requestModel(prompt: Prompt, tool: string) {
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

// Some providers encode tool arguments as a JSON string.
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

async function callModel(prompt: Prompt, tool: string) {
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
