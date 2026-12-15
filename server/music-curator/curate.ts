import { validatePlaylist } from './validate.ts'

export interface IndependentCandidate {
  // Источник подтверждает серверный поставщик каталога до вызова куратора.
  source: 'independent'
  // Канонический ID записи в независимом каталоге.
  id: string
  title: string
  artist: string
  artistId: string
  // Код подтверждённого языка вокала, instrumental или unknown.
  language: string
  mood?: string
  tempo?: string
  genre?: string
}

export interface CuratorInput {
  prompt: string
  candidates: readonly IndependentCandidate[]
  languages: readonly string[]
  limit?: number
  blockedArtistIds?: readonly string[]
  // Заполняется только для исполнителя, явно запрошенного пользователем.
  requestedArtistId?: string
  previousTrackIds?: readonly string[]
}

export interface ModelRequest {
  instructions: string
  input: string
}

export type MusicModel = (request: ModelRequest) => Promise<string>

export async function curatePlaylist(model: MusicModel, instructions: string, input: CuratorInput) {
  const { prompt, candidates, languages, requestedArtistId, limit = 30 } = input
  if (!Number.isSafeInteger(limit) || limit < 1) {
    throw new Error('Некорректный лимит треков')
  }

  const allowedLanguages = new Set(languages)
  const blockedArtists = new Set(input.blockedArtistIds)
  const eligible = new Map<string, Omit<IndependentCandidate, 'source'>>()

  for (const candidate of candidates) {
    if (candidate.source !== 'independent') {
      throw new Error('Источник кандидатов для подборки не разрешён')
    }

    const { id, title, artist, artistId, language, mood, tempo, genre } = candidate
    if (blockedArtists.has(artistId) || eligible.has(id)) continue
    if (language !== 'instrumental' && (language === 'unknown' || !allowedLanguages.has(language))) continue

    // Передаём только разрешённые поля, даже если у объекта есть дополнительные данные.
    eligible.set(id, { id, title, artist, artistId, language, mood, tempo, genre })
  }

  if (!eligible.size) {
    return { title: 'Нет подходящих треков', description: 'В каталоге нет записей с подходящим языком и исполнителем', trackIds: [] }
  }

  const raw = await model({
    instructions,
    input: JSON.stringify({
      responseFormat: 'json',
      prompt,
      limit,
      languages,
      requestedArtistId: [...eligible.values()].some(track => track.artistId === requestedArtistId)
        ? requestedArtistId
        : undefined,
      previousTrackIds: [...new Set(input.previousTrackIds)].filter(id => eligible.has(id)),
      candidates: [...eligible.values()],
    }),
  })

  return validatePlaylist(raw, eligible, limit, requestedArtistId)
}
