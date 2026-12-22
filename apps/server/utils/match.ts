import type { H3Event } from 'h3'
import { selectRecording } from './recording-match'

/** "Song (feat. X) - Remastered 2011" → "song" */
export function normalize(s: string) {
  return s
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/\s[-–—]\s.*(remaster|version|edit|mix|live|mono|stereo|версия).*$/i, '')
    .replace(/[([{].*?[)\]}]/g, ' ')
    .replace(/\b(feat|ft|featuring)\b.*$/g, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

interface MatchQuery {
  title: string
  artists: string[]
  durationMs: number
  album?: string
}

/** Ищет ту же запись для воспроизведения и действий с треком в Яндекс Музыке. */
export async function findYandexMatch(event: H3Event, query: MatchQuery): Promise<string | null> {
  const { title, artists, durationMs, album } = query
  const key = `u:${await requireUserId(event)}:yandex-match:${JSON.stringify([title, artists, durationMs, album])}`
  return cached(key, 10 * 60_000, async () => {
    const queries = new Set([
      `${artists[0] ?? ''} ${title}`.trim(),
      title.trim(),
      `${title} ${artists.slice(1).join(' ')}`.trim(),
    ])
    const candidates = new Map<string, Track>()
    let best: ReturnType<typeof selectRecording<Track>> = null
    for (const search of queries) {
      const { tracks } = await yandexSearch(event, search)
      for (const track of tracks) candidates.set(track.sourceId, track)
      best = selectRecording(query, [...candidates.values()])
      if (best?.strong) break
    }
    return best?.track.sourceId ?? null
  })
}
