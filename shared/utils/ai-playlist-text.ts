const linkOrContact = /@|(?:https?:\/\/|www\.|(?:spotify|yandex|mailto):)|\b[\p{L}\d-]+\.(?:com|net|org|ru|io|me|app)\b/iu
const privatePattern = /(?:\+?\d[\s().-]*){7,}|\b[A-Z0-9_-]{20,}\b/i

export function aiPlaylistInputText(value: unknown, limit: number): string | undefined {
  if (typeof value !== 'string' || value.length > limit) return
  const text = value.normalize('NFKC').replace(/\s+/gu, ' ').trim()
  if (text.length > limit || /[\p{Cc}\p{Cf}]/u.test(text) || linkOrContact.test(text) || privatePattern.test(text)) return
  return text
}

export function aiPlaylistOutputText(value: unknown, limit: number): value is string {
  return typeof value === 'string' && value.length <= limit && !!value.trim()
    && !/[\p{Cc}\p{Cf}<>]/u.test(value) && !linkOrContact.test(value) && !privatePattern.test(value)
}

export function aiPlaylistNameKey(text: string) {
  return text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}\p{M}]+/gu, '') || text
}

export function aiPlaylistSongKey(song: { title: string, artist: string }) {
  return JSON.stringify([aiPlaylistNameKey(song.title), aiPlaylistNameKey(song.artist)])
}
