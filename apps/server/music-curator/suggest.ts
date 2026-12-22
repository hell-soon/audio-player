import {
  AI_PLAYLIST_CHANGES,
  AI_PLAYLIST_CONSENT,
  AI_PLAYLIST_COUNTS,
  AI_PLAYLIST_FAMILIARITY,
  AI_PLAYLIST_INSTRUMENTAL,
  AI_PLAYLIST_LANGUAGES,
  AI_PLAYLIST_MAX,
  AI_PLAYLIST_TEXT_LIMIT,
} from '@audio/contracts/types/ai-playlist.ts'
import type {
  AiPlaylistLanguage,
  AiPlaylistRevision,
  AiPlaylistRequest,
  AiPlaylistSuggestions,
} from '@audio/contracts/types/ai-playlist.ts'
import { aiPlaylistInputText, aiPlaylistNameKey, aiPlaylistOutputText, aiPlaylistSongKey } from '@audio/contracts/utils/ai-playlist-text.ts'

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

export function parseSuggestionRequest(body: unknown): (AiPlaylistRequest & { revision?: AiPlaylistRevision }) | undefined {
  if (!hasFields(body, ['prompt', 'count', 'familiarity', 'onlyArtist', 'tastes', 'consent'], ['revision'])
    || body.consent !== AI_PLAYLIST_CONSENT
    || !isOneOf(AI_PLAYLIST_COUNTS, body.count)
    || !isOneOf(AI_PLAYLIST_FAMILIARITY, body.familiarity)
    || !hasFields(body.tastes, ['genres', 'references', 'languages', 'instrumental'])) return

  const prompt = aiPlaylistInputText(body.prompt, AI_PLAYLIST_TEXT_LIMIT.prompt)
  const onlyArtist = aiPlaylistInputText(body.onlyArtist, AI_PLAYLIST_TEXT_LIMIT.artist)
  const { tastes } = body
  const genres = aiPlaylistInputText(tastes.genres, AI_PLAYLIST_TEXT_LIMIT.tastes)
  const references = aiPlaylistInputText(tastes.references, AI_PLAYLIST_TEXT_LIMIT.tastes)
  if (!prompt || onlyArtist === undefined || genres === undefined || references === undefined
    || !Array.isArray(tastes.languages) || tastes.languages.length > Object.keys(AI_PLAYLIST_LANGUAGES).length
    || !tastes.languages.every(isLanguage) || !isOneOf(AI_PLAYLIST_INSTRUMENTAL, tastes.instrumental)) return

  const revision = Object.hasOwn(body, 'revision') ? parseRevision(body.revision) : undefined
  if (Object.hasOwn(body, 'revision') && !revision) return

  return {
    prompt,
    count: body.count,
    familiarity: body.familiarity,
    onlyArtist,
    tastes: { genres, references, languages: [...new Set(tastes.languages)], instrumental: tastes.instrumental },
    ...(revision && { revision }),
  }
}

function parseRevision(value: unknown): AiPlaylistRevision | undefined {
  if (!hasFields(value, ['kind', 'previous'], ['target']) || !isOneOf(AI_PLAYLIST_CHANGES, value.kind)
    || !Array.isArray(value.previous) || !value.previous.length || value.previous.length > AI_PLAYLIST_MAX) return

  const target = value.target
  if (value.kind === 'replace') {
    if (typeof target !== 'number' || !Number.isInteger(target) || target < 0 || target >= value.previous.length) return
  }
  else if (Object.hasOwn(value, 'target') || (value.kind === 'add' && value.previous.length === AI_PLAYLIST_MAX)) return

  const previous: AiPlaylistRevision['previous'] = []
  const seen = new Set<string>()
  for (const item of value.previous) {
    if (!hasFields(item, ['title', 'artist', 'proof'], ['languageHint']) || !aiPlaylistOutputText(item.title, 120)
      || !aiPlaylistOutputText(item.artist, 100) || typeof item.proof !== 'string' || !/^[\w-]{43}$/.test(item.proof)
      || (Object.hasOwn(item, 'languageHint') && !isLanguage(item.languageHint))) return
    const song = { title: item.title, artist: item.artist, proof: item.proof,
      ...(isLanguage(item.languageHint) && { languageHint: item.languageHint }) }
    const key = aiPlaylistSongKey(song)
    if (seen.has(key)) return
    seen.add(key)
    previous.push(song)
  }
  return { kind: value.kind, previous, ...(typeof target === 'number' && { target }) }
}

export function suggestionSchema(count: number) {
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

function outputText(value: unknown, limit: number): string {
  if (!aiPlaylistOutputText(value, limit)) throw new Error('Недопустимый текст ответа')
  return value.trim()
}

export function parseSuggestions(raw: string, request: Omit<AiPlaylistRequest, 'count'> & { count: number }, excluded: ReadonlySet<string> = new Set()): AiPlaylistSuggestions {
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
  const onlyArtist = request.onlyArtist ? aiPlaylistNameKey(request.onlyArtist) : ''

  for (const item of data.suggestions) {
    if (!hasFields(item, ['title', 'artist'], ['languageHint'])) throw new Error('Недопустимое предложение')
    const title = outputText(item.title, 120)
    const artist = outputText(item.artist, 100)
    const languageHint = item.languageHint
    if (Object.hasOwn(item, 'languageHint') && !isLanguage(languageHint)) throw new Error('Недопустимый язык')
    if (isLanguage(languageHint) && request.tastes.languages.length && !request.tastes.languages.includes(languageHint)) continue

    const artistKey = aiPlaylistNameKey(artist)
    const key = aiPlaylistSongKey({ title, artist })
    const artistCount = byArtist.get(artistKey) ?? 0
    if (excluded.has(key) || seen.has(key) || (onlyArtist ? artistKey !== onlyArtist : artistCount >= 2)) continue
    seen.add(key)
    byArtist.set(artistKey, artistCount + 1)
    result.suggestions.push({ title, artist, ...(isLanguage(languageHint) && { languageHint }) })
  }
  return result
}
