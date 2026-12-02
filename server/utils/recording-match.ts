interface Recording {
  title: string
  artists: string[]
  durationMs?: number
  album?: string
}

const versionLabel = /\b(live|remix|mix|acoustic|edit|version|demo|instrumental|karaoke|remaster(?:ed)?|mono|stereo|cover|sped up|slowed)\b|концерт|ремикс|акустик|версия/iu

export function recordingText(value: string) {
  return value.toLowerCase().replace(/ё/g, 'е').normalize('NFKC')
    .replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ').trim()
}

function recordingTitle(title: string) {
  const versions: string[] = []
  const withoutFeatures = title
    .replace(/\s*[(\[]\s*(?:feat\.?|ft\.?|featuring)\s+[^)\]]*[)\]]/gi, '')
    .replace(/\s+(?:feat\.?|ft\.?|featuring)\s+.*?(?=\s+[-–—]\s+|$)/gi, '')
  // Не удаляем уточнения в скобках, если они являются частью названия песни.
  const base = withoutFeatures.replace(/\s*[(\[]([^()\[\]]+)[)\]]|\s+[-–—]\s+(.+)$/g, (part, bracket, suffix) => {
    const label = recordingText(bracket ?? suffix)
    if (!versionLabel.test(label)) return part
    versions.push(label)
    return ''
  })
  return { base: recordingText(base), version: versions.sort().join('|') }
}

export function selectRecording<T extends Recording>(query: Recording, candidates: T[]) {
  const title = recordingTitle(query.title)
  const artists = new Set(query.artists.map(recordingText).filter(Boolean))
  const album = recordingText(query.album ?? '')
  const primaryArtist = recordingText(query.artists[0] ?? '')
  if (!title.base || !artists.size) return null

  const matches = candidates.flatMap((track) => {
    const candidate = recordingTitle(track.title)
    if (candidate.base !== title.base || candidate.version !== title.version) return []
    const credits = [...new Set(track.artists.map(recordingText).filter(Boolean))]
    const common = credits.filter(artist => artists.has(artist)).length
    if (!common || (common !== artists.size && common !== credits.length)) return []
    // При неполных кредитах сверяем ведущего исполнителя, чтобы не принять чужой трек с тем же гостем.
    const sameCredits = common === artists.size && common === credits.length
    if (!sameCredits && primaryArtist !== credits[0]) return []

    const distance = query.durationMs && track.durationMs ? Math.abs(query.durationMs - track.durationMs) : undefined
    if (distance !== undefined && distance > 5000) return []
    const sameAlbum = Boolean(album && album === recordingText(track.album ?? ''))
    const score = Number(sameCredits) * 8 + Number(distance !== undefined && distance <= 2000) * 4
      + Number(distance !== undefined) * 2 + Number(sameAlbum)
    return [{ track, score, strong: sameCredits && distance !== undefined && distance <= 2000 }]
  }).sort((a, b) => b.score - a.score)

  const best = matches[0]
  if (!best) return null
  const ambiguous = matches.some(({ track, score }) => score === best.score
    && (track.artists.map(recordingText).sort().join('|') !== best.track.artists.map(recordingText).sort().join('|')
      || (track.durationMs && best.track.durationMs && Math.abs(track.durationMs - best.track.durationMs) > 2000)))
  return ambiguous ? null : best
}
