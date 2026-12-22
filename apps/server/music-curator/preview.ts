import { createGeminiRequest, GeminiError } from './gemini-model.ts'
import { parseSuggestionRequest, parseSuggestions, suggestionSchema } from './suggest.ts'
import { AI_PLAYLIST_MAX, type AiPlaylistProposedSong } from '@audio/contracts/types/ai-playlist.ts'
import { aiPlaylistSongKey } from '@audio/contracts/utils/ai-playlist-text.ts'

interface PreviewConfig {
  aiPlaylistPreview: unknown
  geminiApiKey: unknown
}

export function previewKey(config: PreviewConfig): string | undefined {
  if (config.aiPlaylistPreview !== 'enabled' || typeof config.geminiApiKey !== 'string') return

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
  verify?: (song: AiPlaylistProposedSong) => boolean
}) {
  const parsed = parseSuggestionRequest(body)
  if (!parsed) throw new PreviewError(400, 'Проверьте согласие и музыкальные пожелания. Уберите ссылки, контакты и личные данные.')
  const { revision, ...request } = parsed
  const verify = dependencies.verify
  if (revision && (!verify || !revision.previous.every(verify))) {
    throw new PreviewError(400, 'Не удалось прочитать предыдущие предложения')
  }

  const previous = revision?.previous.map(({ title, artist, languageHint }) => ({ title, artist, languageHint })) ?? []
  const count = revision?.kind === 'replace' ? 1
    : revision?.kind === 'add' ? Math.min(10, AI_PLAYLIST_MAX - previous.length) : request.count
  const input = {
    ...request, count,
    ...(revision && { revision: { kind: revision.kind, previous, target: revision.target } }),
  }

  let instructions: string | null
  try {
    instructions = await dependencies.instructions()
  }
  catch {
    throw previewFailure('AI_PLAYLIST_RULES_READ')
  }
  if (typeof instructions !== 'string' || !instructions.trim()) throw previewFailure('AI_PLAYLIST_RULES_MISSING')

  let reserved: boolean
  try {
    reserved = await dependencies.reserve()
  }
  catch {
    throw previewFailure('AI_PLAYLIST_QUOTA_DB')
  }
  if (!reserved) throw new PreviewError(429, 'Лимит генерации исчерпан. Попробуйте позже.')

  const result = await requestSuggestions(key, instructions, dependencies.fetcher, input)
  try {
    return parseSuggestions(result.text, input, new Set(previous.map(aiPlaylistSongKey)))
  }
  catch (error) {
    throw previewFailure(error instanceof SyntaxError ? 'GEMINI_RESULT_JSON' : 'GEMINI_INVALID_RESULT', result)
  }
}

async function requestSuggestions(key: string, instructions: string, fetcher: typeof fetch | undefined, input: { count: number }) {
  try {
    const request = createGeminiRequest(key, fetcher, 15_000, {
      schema: suggestionSchema(input.count),
      maxOutputTokens: 4096,
    })
    return await request({ instructions, input: JSON.stringify(input) })
  }
  catch (error) {
    if (error instanceof GeminiError) {
      throw previewFailure(error.code, error, error.status, error.status === 429 ? error.message : serviceUnavailable)
    }
    throw previewFailure('GEMINI_REQUEST')
  }
}

function previewFailure(
  code: string,
  diagnostics?: Pick<GeminiError, 'upstreamStatus' | 'finishReason' | 'badRequest'>,
  status: 429 | 503 = 503,
  message = serviceUnavailable,
) {
  console.warn('[ai-playlist/suggestions]', {
    code,
    upstreamStatus: diagnostics?.upstreamStatus,
    finishReason: diagnostics?.finishReason,
    ...(diagnostics?.badRequest && {
      googleStatus: diagnostics.badRequest.googleStatus,
      badRequestReason: diagnostics.badRequest.reason,
    }),
  })
  return new PreviewError(status, message)
}
