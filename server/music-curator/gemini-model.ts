import type { MusicModel } from './curate.ts'

const endpoint = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent'

interface GeminiResponse {
  candidates?: {
    finishReason?: string
    content?: { parts?: { text?: string; thought?: boolean }[] }
  }[]
}

export function createGeminiModel(apiKey: string, fetcher = fetch, timeoutMs = 15_000): MusicModel {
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
            maxOutputTokens: 2048,
            thinkingConfig: { thinkingLevel: 'minimal' },
            responseMimeType: 'application/json',
            responseJsonSchema: {
              type: 'object',
              properties: {
                title: { type: 'string' },
                description: { type: 'string' },
                trackIds: { type: 'array', items: { type: 'string' } },
              },
              required: ['title', 'description', 'trackIds'],
            },
          },
        }),
      })

      if (response.status === 429) throw new GeminiError('Лимит генерации исчерпан. Попробуйте позже')
      if (!response.ok) throw new GeminiError('Сервис генерации недоступен. Попробуйте позже')
      data = await response.json() as GeminiResponse | null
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

class GeminiError extends Error {}
