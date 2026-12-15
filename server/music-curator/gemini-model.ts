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

interface GeminiResponse {
  candidates?: {
    finishReason?: string
    content?: { parts?: { text?: string; thought?: boolean }[] }
  }[]
}

export function createGeminiModel(apiKey: string, fetcher = fetch, timeoutMs = 15_000, options: { schema?: object, maxOutputTokens?: number } = {}): MusicModel {
  if (!apiKey.trim()) throw new Error('Генерация плейлистов отключена')

  return async ({ instructions, input }) => {
    const signal = AbortSignal.timeout(timeoutMs)
    let data: GeminiResponse | null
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
            thinkingConfig: { thinkingLevel: 'minimal' },
            responseMimeType: 'application/json',
            responseJsonSchema: options.schema ?? curatorSchema,
          },
        }),
      })

      if (response.status === 429) throw new GeminiError(429, 'Лимит генерации исчерпан. Попробуйте позже')
      if (!response.ok) throw new GeminiError(503, 'Сервис генерации недоступен. Попробуйте позже')
      data = await readGeminiJson(response)
    } catch (error) {
      if (signal.aborted) throw new Error('Превышено время ожидания подборки')
      if (error instanceof GeminiError) throw error
      throw new Error('Сервис генерации недоступен. Попробуйте позже')
    }

    const candidate = data?.candidates?.[0]
    if (candidate?.finishReason !== 'STOP') throw new Error('Сервис не завершил подборку')

    const parts = candidate.content?.parts
    const text = Array.isArray(parts)
      ? parts.filter(part => !part?.thought && typeof part?.text === 'string').map(part => part.text).join('')
      : ''
    if (!text.trim()) throw new Error('Сервис вернул пустую подборку')

    return text
  }
}

export class GeminiError extends Error {
  readonly status: 429 | 503

  constructor(status: 429 | 503, message: string) {
    super(message)
    this.status = status
  }
}

async function readGeminiJson(response: Response): Promise<GeminiResponse | null> {
  const reader = response.body?.getReader()
  if (!reader) throw new Error('Пустой ответ Gemini')
  const decoder = new TextDecoder('utf-8', { fatal: true })
  let size = 0
  let text = ''
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) return JSON.parse(text + decoder.decode()) as GeminiResponse | null
      size += value.byteLength
      if (size > 128 * 1024) throw new Error('Слишком большой ответ Gemini')
      text += decoder.decode(value, { stream: true })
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
