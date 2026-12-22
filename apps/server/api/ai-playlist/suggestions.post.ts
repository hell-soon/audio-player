import { generateSuggestions, PreviewError, previewUnavailable } from '../../music-curator/preview.ts'
import { hasSuggestionProof, suggestionProof } from '../../music-curator/suggestion-proof.ts'

const bodyLimit = 48 * 1024

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event)
  setHeader(event, 'Cache-Control', 'private, no-store')
  const key = await aiPlaylistPreviewKey(userId)
  if (!key) throw createError({ statusCode: 403, message: previewUnavailable })

  if (getHeader(event, 'content-type')?.split(';')[0]?.trim().toLowerCase() !== 'application/json') {
    throw createError({ statusCode: 415, message: 'Ожидается запрос в формате JSON' })
  }
  const lengthHeader = getHeader(event, 'content-length')
  const length = lengthHeader === undefined ? undefined : Number(lengthHeader)
  const tooLarge = () => createError({ statusCode: 413, message: 'Запрос слишком длинный' })
  if (length !== undefined && length > bodyLimit) throw tooLarge()
  const invalidBody = () => createError({ statusCode: 400, message: 'Не удалось прочитать музыкальные пожелания' })
  if (lengthHeader !== undefined && !/^\d+$/.test(lengthHeader)) throw invalidBody()

  // Node-адаптер Nitro на Vercel передаёт поток. Не обращаемся к req.body:
  // геттер платформы и readRawBody могут прочитать его целиком.
  const chunks: Buffer[] = []
  let bytes = 0
  try {
    for await (const chunk of event.node.req.iterator({ destroyOnReturn: false })) {
      bytes += chunk.length
      if (bytes > bodyLimit) break
      chunks.push(chunk)
    }
  }
  catch { throw invalidBody() }
  if (bytes > bodyLimit) throw tooLarge()
  if (!bytes || (length !== undefined && length !== bytes)) throw invalidBody()

  let body: unknown
  try {
    body = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks, bytes)))
  }
  catch {
    throw invalidBody()
  }

  const secret = useRuntimeConfig(event).session.password
  if (!secret) throw createError({ statusCode: 503, message: previewUnavailable })
  try {
    const result = await generateSuggestions(key, body, {
      reserve: () => reserveAiPlaylistAttempt(userId),
      instructions: () => useStorage('assets:server').getItem<string>('music-curator:suggestions.md'),
      verify: song => hasSuggestionProof(secret, userId, song),
    })
    return {
      ...result,
      suggestions: result.suggestions.map(song => ({ ...song, proof: suggestionProof(secret, userId, song) })),
    }
  }
  catch (error) {
    if (error instanceof PreviewError) throw createError({ statusCode: error.statusCode, message: error.message })
    throw error
  }
})
