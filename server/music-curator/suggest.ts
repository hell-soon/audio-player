import {
  AI_PLAYLIST_CONSENT,
  AI_PLAYLIST_COUNTS,
  AI_PLAYLIST_FAMILIARITY,
  AI_PLAYLIST_INSTRUMENTAL,
  AI_PLAYLIST_LANGUAGES,
  AI_PLAYLIST_TEXT_LIMIT,
} from '../../shared/types/ai-playlist.ts'
import type {
  AiPlaylistLanguage,
  AiPlaylistRequest,
  AiPlaylistSuggestions,
} from '../../shared/types/ai-playlist.ts'

function hasFields(value: unknown, required: string[], optional: string[] = []): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    && required.every(key => Object.hasOwn(value, key))
    && Object.keys(value).every(key => required.includes(key) || optional.includes(key))
}

function isOneOf<T extends string | number>(options: readonly T[], value: unknown): value is T {
  return options.some(option => option === value)
}

function isLanguage(value: unknown): value is AiPlaylistLanguage {
  return typeof value === 'string' && Object.hasOwn(AI_PLAYLIST_LANGUAGES, value)
}

const linkOrContact = /@|(?:https?:\/\/|www\.|(?:spotify|yandex|mailto):)|\b[\p{L}\d-]+\.(?:com|net|org|ru|io|me|app)\b/iu
const privatePattern = /(?:\+?\d[\s().-]*){7,}|\b[A-Z0-9_-]{20,}\b/i

function inputText(value: unknown, limit: number): string | undefined {
  if (typeof value !== 'string' || value.length > limit) return
  const text = value.normalize('NFKC').replace(/\s+/gu, ' ').trim()
  if (text.length > limit || /[\p{Cc}\p{Cf}]/u.test(text) || linkOrContact.test(text) || privatePattern.test(text)) return
  return text
}

export function parseSuggestionRequest(body: unknown): AiPlaylistRequest | undefined {
  if (!hasFields(body, ['prompt', 'count', 'familiarity', 'onlyArtist', 'tastes', 'consent'])
    || body.consent !== AI_PLAYLIST_CONSENT
    || !isOneOf(AI_PLAYLIST_COUNTS, body.count)
    || !isOneOf(AI_PLAYLIST_FAMILIARITY, body.familiarity)
    || !hasFields(body.tastes, ['genres', 'references', 'languages', 'instrumental'])) return

  const prompt = inputText(body.prompt, AI_PLAYLIST_TEXT_LIMIT.prompt)
  const onlyArtist = inputText(body.onlyArtist, AI_PLAYLIST_TEXT_LIMIT.artist)
  const { tastes } = body
  const genres = inputText(tastes.genres, AI_PLAYLIST_TEXT_LIMIT.tastes)
  const references = inputText(tastes.references, AI_PLAYLIST_TEXT_LIMIT.tastes)
  if (!prompt || onlyArtist === undefined || genres === undefined || references === undefined
    || !Array.isArray(tastes.languages) || tastes.languages.length > Object.keys(AI_PLAYLIST_LANGUAGES).length
    || !tastes.languages.every(isLanguage) || !isOneOf(AI_PLAYLIST_INSTRUMENTAL, tastes.instrumental)) return

  return {
    prompt,
    count: body.count,
    familiarity: body.familiarity,
    onlyArtist,
    tastes: { genres, references, languages: [...new Set(tastes.languages)], instrumental: tastes.instrumental },
  }
}

export function suggestionSchema(count: AiPlaylistRequest['count']) {
  return {
    type: 'object',
    additionalProperties: false,
    properties: {
      title: { type: 'string' },
      description: { type: 'string' },
      suggestions: {
        type: 'array',
        maxItems: count,
        items: {
          type: 'object',
          additionalProperties: false,
          properties: {
            title: { type: 'string' },
            artist: { type: 'string' },
            languageHint: { type: 'string', enum: Object.keys(AI_PLAYLIST_LANGUAGES) },
          },
          required: ['title', 'artist'],
        },
      },
    },
    required: ['title', 'description', 'suggestions'],
  }
}

function nameKey(text: string) {
  return text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}\p{M}]+/gu, '') || text
}

function outputText(value: unknown, limit: number): string {
  if (typeof value !== 'string' || value.length > limit || /[\p{Cc}\p{Cf}<>]/u.test(value) || linkOrContact.test(value)) {
    throw new Error('Недопустимый текст ответа')
  }
  const text = value.trim()
  if (!text) throw new Error('Пустой текст ответа')
  return text
}

export function parseSuggestions(raw: string, request: AiPlaylistRequest): AiPlaylistSuggestions {
  const data: unknown = JSON.parse(raw)
  if (!hasFields(data, ['title', 'description', 'suggestions'])
    || !Array.isArray(data.suggestions) || data.suggestions.length > request.count) {
    throw new Error('Недопустимый ответ Gemini')
  }

  const result: AiPlaylistSuggestions = {
    title: outputText(data.title, 100),
    description: outputText(data.description, 240),
    suggestions: [],
  }
  const seen = new Set<string>()
  const byArtist = new Map<string, number>()
  const onlyArtist = request.onlyArtist ? nameKey(request.onlyArtist) : ''

  for (const item of data.suggestions) {
    if (!hasFields(item, ['title', 'artist'], ['languageHint'])) throw new Error('Недопустимое предложение')
    const title = outputText(item.title, 120)
    const artist = outputText(item.artist, 100)
    const languageHint = item.languageHint
    if (Object.hasOwn(item, 'languageHint') && !isLanguage(languageHint)) throw new Error('Недопустимый язык')
    if (isLanguage(languageHint) && request.tastes.languages.length && !request.tastes.languages.includes(languageHint)) continue

    const artistKey = nameKey(artist)
    const key = JSON.stringify([nameKey(title), artistKey])
    const artistCount = byArtist.get(artistKey) ?? 0
    if (seen.has(key) || (onlyArtist ? artistKey !== onlyArtist : artistCount >= 2)) continue
    seen.add(key)
    byArtist.set(artistKey, artistCount + 1)
    result.suggestions.push({ title, artist, ...(isLanguage(languageHint) && { languageHint }) })
  }
  return result
}
