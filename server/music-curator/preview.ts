import { createGeminiModel, GeminiError } from './gemini-model.ts'
import { parseSuggestionRequest, parseSuggestions, suggestionSchema } from './suggest.ts'

interface PreviewConfig {
  aiPlaylistPreview: unknown
  aiPlaylistPreviewUserIds: unknown
  geminiApiKey: unknown
}

export function previewKey(config: PreviewConfig, userId: string): string | undefined {
  if (!userId || config.aiPlaylistPreview !== 'enabled'
    || typeof config.aiPlaylistPreviewUserIds !== 'string'
    || !config.aiPlaylistPreviewUserIds.split(',').some(id => id.trim() === userId)
    || typeof config.geminiApiKey !== 'string') return

  return config.geminiApiKey.trim() || undefined
}

export class PreviewError extends Error {
  readonly statusCode: 400 | 429 | 503

  constructor(statusCode: 400 | 429 | 503, message: string) {
    super(message)
    this.statusCode = statusCode
  }
}

export const previewUnavailable = 'Закрытое превью генерации недоступно'
const serviceUnavailable = 'Генерация временно недоступна. Попробуйте позже.'

export async function generateSuggestions(key: string, body: unknown, dependencies: {
  reserve: () => Promise<boolean>
  instructions: () => Promise<string | null>
  fetcher?: typeof fetch
}) {
  const request = parseSuggestionRequest(body)
  if (!request) throw new PreviewError(400, 'Проверьте согласие и музыкальные пожелания. Уберите ссылки, контакты и личные данные.')

  try {
    const instructions = await dependencies.instructions()
    if (!instructions?.trim()) throw new PreviewError(503, serviceUnavailable)
    if (!await dependencies.reserve()) throw new PreviewError(429, 'Лимит генерации исчерпан. Попробуйте позже.')

    const model = createGeminiModel(key, dependencies.fetcher, 15_000, {
      schema: suggestionSchema(request.count),
      maxOutputTokens: 4096,
    })
    return parseSuggestions(await model({ instructions, input: JSON.stringify(request) }), request)
  }
  catch (error) {
    if (error instanceof PreviewError) throw error
    if (error instanceof GeminiError && error.status === 429) throw new PreviewError(429, error.message)
    throw new PreviewError(503, serviceUnavailable)
  }
}
