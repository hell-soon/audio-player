import type { MusicModel } from './curate.ts'

const endpoint = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent'

const curatorSchema = {
  type: 'object',
  properties: {
    title: { type: 'string' },
    description: { type: 'string' },
    trackIds: { type: 'array', items: { type: 'string' } },
  },
  required: ['title', 'description', 'trackIds'],
}

const finishReasons = [
  'STOP', 'MAX_TOKENS', 'SAFETY', 'RECITATION', 'LANGUAGE', 'OTHER', 'BLOCKLIST',
  'PROHIBITED_CONTENT', 'SPII', 'MALFORMED_FUNCTION_CALL', 'UNEXPECTED_TOOL_CALL',
  'TOO_MANY_TOOL_CALLS', 'MISSING_THOUGHT_SIGNATURE', 'MALFORMED_RESPONSE', 'ESCALATION',
] as const

type FinishReason = typeof finishReasons[number]
type GeminiCode = `GEMINI_HTTP_${number}` | 'GEMINI_TIMEOUT' | 'GEMINI_NETWORK' | 'GEMINI_RESPONSE_JSON'
  | 'GEMINI_RESPONSE_SCHEMA' | 'GEMINI_RESPONSE_TOO_LARGE' | 'GEMINI_EMPTY' | 'GEMINI_FINISH' | 'GEMINI_PROMPT_BLOCKED'

export class GeminiError extends Error {
  readonly status: 429 | 503
  readonly code: GeminiCode
  readonly upstreamStatus?: number
  readonly finishReason?: FinishReason

  constructor(code: GeminiCode, message: string, upstreamStatus?: number, finishReason?: FinishReason) {
    super(message)
    this.status = upstreamStatus === 429 ? 429 : 503
    this.code = code
    this.upstreamStatus = upstreamStatus
    this.finishReason = finishReason
  }
}

const unavailable = 'Сервис генерации недоступен. Попробуйте позже'
const empty = 'Сервис вернул пустую подборку'
const incomplete = 'Сервис не завершил подборку'

type GeminiOptions = { schema?: object, maxOutputTokens?: number }

export function createGeminiModel(apiKey: string, fetcher = fetch, timeoutMs = 15_000, options: GeminiOptions = {}): MusicModel {
  const request = createGeminiRequest(apiKey, fetcher, timeoutMs, options)
  return async input => (await request(input)).text
}

export function createGeminiRequest(apiKey: string, fetcher = fetch, timeoutMs = 15_000, options: GeminiOptions = {}) {
  if (!apiKey.trim()) throw new Error('Генерация плейлистов отключена')

  return async ({ instructions, input }: Parameters<MusicModel>[0]) => {
    const signal = AbortSignal.timeout(timeoutMs)
    let upstreamStatus: number | undefined
    try {
      const response = await fetcher(endpoint, {
        method: 'POST',
        redirect: 'error',
        signal,
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: instructions }] },
          contents: [{ role: 'user', parts: [{ text: input }] }],
          generationConfig: {
            maxOutputTokens: options.maxOutputTokens ?? 2048,
            thinkingConfig: { thinkingLevel: 'MINIMAL' },
            responseMimeType: 'application/json',
            responseJsonSchema: options.schema ?? curatorSchema,
          },
        }),
      })

      upstreamStatus = response.status
      if (!response.ok) {
        void response.body?.cancel().catch(() => {})
        const message = upstreamStatus === 429 ? 'Лимит генерации исчерпан. Попробуйте позже' : unavailable
        throw new GeminiError(`GEMINI_HTTP_${upstreamStatus}`, message, upstreamStatus)
      }
      const result = await readGeminiJson(response)
      return readCandidate(result, upstreamStatus)
    }
    catch (error) {
      if (error instanceof GeminiError) throw error
      if (signal.aborted) throw new GeminiError('GEMINI_TIMEOUT', 'Превышено время ожидания подборки', upstreamStatus)
      throw new GeminiError('GEMINI_NETWORK', unavailable, upstreamStatus)
    }
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function readCandidate(data: unknown, status: number) {
  if (!isRecord(data) || (data.candidates !== undefined && !Array.isArray(data.candidates))) {
    throw new GeminiError('GEMINI_RESPONSE_SCHEMA', unavailable, status)
  }
  const candidate: unknown = data.candidates?.[0]
  if (candidate === undefined) {
    if (isRecord(data.promptFeedback) && typeof data.promptFeedback.blockReason === 'string') {
      throw new GeminiError('GEMINI_PROMPT_BLOCKED', incomplete, status)
    }
    throw new GeminiError('GEMINI_EMPTY', empty, status)
  }
  if (!isRecord(candidate) || (candidate.finishReason !== undefined && typeof candidate.finishReason !== 'string')) {
    throw new GeminiError('GEMINI_RESPONSE_SCHEMA', unavailable, status)
  }

  const finishReason = finishReasons.find(reason => reason === candidate.finishReason)
  if (finishReason !== 'STOP') throw new GeminiError('GEMINI_FINISH', incomplete, status, finishReason)

  const { content } = candidate
  if (content !== undefined && !isRecord(content)) {
    throw new GeminiError('GEMINI_RESPONSE_SCHEMA', unavailable, status, finishReason)
  }
  const parts: unknown = content?.parts
  if (parts !== undefined && (!Array.isArray(parts) || !parts.every(part =>
    isRecord(part) && (part.thought === undefined || typeof part.thought === 'boolean')
      && (part.text === undefined || typeof part.text === 'string')))) {
    throw new GeminiError('GEMINI_RESPONSE_SCHEMA', unavailable, status, finishReason)
  }
  const text = Array.isArray(parts) ? parts.map(part => part.thought ? '' : part.text ?? '').join('') : ''
  if (!text.trim()) throw new GeminiError('GEMINI_EMPTY', empty, status, finishReason)
  return { text, upstreamStatus: status, finishReason }
}

async function readGeminiJson(response: Response): Promise<unknown> {
  const reader = response.body?.getReader()
  if (!reader) throw new GeminiError('GEMINI_EMPTY', empty, response.status)
  const decoder = new TextDecoder('utf-8', { fatal: true })
  let size = 0
  let text = ''
  try {
    for (;;) {
      const { done, value } = await reader.read()
      size += value?.byteLength ?? 0
      if (size > 128 * 1024) throw new GeminiError('GEMINI_RESPONSE_TOO_LARGE', unavailable, response.status)
      try {
        text += decoder.decode(value, { stream: !done })
        if (done && text.trim()) return JSON.parse(text)
      }
      catch {
        throw new GeminiError('GEMINI_RESPONSE_JSON', unavailable, response.status)
      }
      if (done) throw new GeminiError('GEMINI_EMPTY', empty, response.status)
    }
  }
  catch (error) {
    void reader.cancel().catch(() => {})
    throw error
  }
  finally {
    reader.releaseLock()
  }
}
