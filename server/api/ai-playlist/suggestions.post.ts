import { generateSuggestions, PreviewError, previewUnavailable } from '../../music-curator/preview.ts'

const bodyLimit = 8192

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event)
  setHeader(event, 'Cache-Control', 'private, no-store')
  const key = await aiPlaylistPreviewKey(userId)
  if (!key) throw createError({ statusCode: 403, message: previewUnavailable })

  if (getHeader(event, 'content-type')?.split(';')[0]?.trim().toLowerCase() !== 'application/json') {
    throw createError({ statusCode: 415, message: 'Ожидается запрос в формате JSON' })
  }
  // Длина обязательна: h3 v1 читает тело целиком. Запросы с transfer-encoding не принимаем.
  const length = getHeader(event, 'content-length') ?? ''
  if (!/^\d+$/.test(length) || getHeader(event, 'transfer-encoding')) {
    throw createError({ statusCode: 411, message: 'Укажите размер запроса' })
  }
  if (Number(length) > bodyLimit) throw createError({ statusCode: 413, message: 'Запрос слишком длинный' })

  let body: unknown
  try {
    const raw = await readRawBody(event, false)
    if (!raw || raw.length > bodyLimit || raw.length !== Number(length)) throw new Error()
    body = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(raw))
  }
  catch {
    throw createError({ statusCode: 400, message: 'Не удалось прочитать музыкальные пожелания' })
  }

  try {
    return await generateSuggestions(key, body, {
      reserve: () => reserveAiPlaylistAttempt(userId),
      instructions: () => useStorage('assets:server').getItem<string>('music-curator:suggestions.md'),
    })
  }
  catch (error) {
    if (error instanceof PreviewError) throw createError({ statusCode: error.statusCode, message: error.message })
    throw error
  }
})
