export interface PlaylistResult {
  title: string
  description: string
  trackIds: string[]
}

export function validatePlaylist(
  raw: string,
  eligible: ReadonlyMap<string, { artistId: string }>,
  limit: number,
  requestedArtistId?: string,
): PlaylistResult {
  let data: unknown
  try {
    data = JSON.parse(raw)
  } catch {
    throw new Error('Подборка вернулась в неверном формате')
  }

  if (!data || typeof data !== 'object'
    || !('title' in data) || typeof data.title !== 'string' || !data.title.trim()
    || !('description' in data) || typeof data.description !== 'string' || !data.description.trim()
    || !('trackIds' in data) || !Array.isArray(data.trackIds)) {
    throw new Error('Подборка вернулась в неверном формате')
  }

  const { title, description, trackIds } = data
  if (trackIds.length > limit) throw new Error('Превышено количество треков')

  const ids = new Set<string>()
  const artistCounts = new Map<string, number>()
  for (const id of trackIds) {
    if (typeof id !== 'string') throw new Error('В подборке есть неизвестные треки')
    const track = eligible.get(id)
    if (!track) throw new Error('В подборке есть неизвестные треки')
    if (ids.has(id)) throw new Error('В подборке есть дубли')
    ids.add(id)

    const { artistId } = track
    if (artistId === requestedArtistId) continue

    const count = (artistCounts.get(artistId) ?? 0) + 1
    if (count > 2) throw new Error('В подборке слишком много треков одного исполнителя')
    artistCounts.set(artistId, count)
  }

  return { title, description, trackIds: [...ids] }
}
