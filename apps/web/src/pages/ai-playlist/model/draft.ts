import {
  AI_PLAYLIST_COUNTS, AI_PLAYLIST_FAMILIARITY, AI_PLAYLIST_LANGUAGES, AI_PLAYLIST_MAX, AI_PLAYLIST_TEXT_LIMIT,
} from '#shared/types/ai-playlist'
import type {
  AiPlaylistLanguage, AiPlaylistProposal, AiPlaylistProposedSong, AiPlaylistRequest, AiPlaylistRevision,
} from '#shared/types/ai-playlist'
import { aiPlaylistInputText, aiPlaylistOutputText, aiPlaylistSongKey } from '#shared/utils/ai-playlist-text'
import { readAiPlaylistTastes } from './tastes'

export type ReviewedLanguage = AiPlaylistLanguage | 'instrumental'
export type Review =
  | { status: 'pending' | 'unsuitable' | 'rejected' }
  | { status: 'verified', language: ReviewedLanguage }

export interface DraftSong {
  song: AiPlaylistProposedSong
  review: Review
  keep?: true
}

export interface Draft {
  title: string
  description: string
  request: AiPlaylistRequest
  rows: DraftSong[]
}

export function aiPlaylistDraftKey(userId: string) {
  return `audio:ai-playlist:draft:v1:${userId}`
}

export function emptyRequest() {
  return { prompt: '', count: 30, familiarity: 'new', onlyArtist: '' } as const
}

export function readRequest(value?: Partial<AiPlaylistRequest> | null) {
  return {
    prompt: aiPlaylistInputText(value?.prompt, AI_PLAYLIST_TEXT_LIMIT.prompt) ?? '',
    onlyArtist: aiPlaylistInputText(value?.onlyArtist, AI_PLAYLIST_TEXT_LIMIT.artist) ?? '',
    count: AI_PLAYLIST_COUNTS.find(count => count === value?.count) ?? 30,
    familiarity: AI_PLAYLIST_FAMILIARITY.find(option => option === value?.familiarity) ?? 'new',
  }
}

export function isReviewedLanguage(value: unknown): value is ReviewedLanguage {
  return typeof value === 'string' && (value === 'instrumental' || Object.hasOwn(AI_PLAYLIST_LANGUAGES, value))
}

export function readDraft(value?: Partial<Draft> | null): Draft | null {
  if (!aiPlaylistOutputText(value?.title, 100) || !aiPlaylistOutputText(value?.description, 240)
    || !value.request || !Array.isArray(value.rows)) return null
  const rows: DraftSong[] = []
  const seen = new Set<string>()
  for (const row of value.rows.slice(0, AI_PLAYLIST_MAX)) {
    const song = row?.song
    if (!aiPlaylistOutputText(song?.title, 120) || !aiPlaylistOutputText(song.artist, 100)
      || typeof song.proof !== 'string' || !/^[\w-]{43}$/.test(song.proof)) continue
    const key = aiPlaylistSongKey(song)
    if (seen.has(key)) continue
    seen.add(key)
    const mark = row.review
    const review: Review = mark?.status === 'verified' && isReviewedLanguage(mark.language)
      ? { status: 'verified', language: mark.language }
      : { status: mark?.status === 'unsuitable' || mark?.status === 'rejected' ? mark.status : 'pending' }
    rows.push({
      song: { title: song.title, artist: song.artist, proof: song.proof,
        ...(song.languageHint && Object.hasOwn(AI_PLAYLIST_LANGUAGES, song.languageHint) && { languageHint: song.languageHint }) },
      review,
      ...(review.status === 'pending' && row.keep === true && { keep: true }),
    })
  }
  return rows.length ? {
    title: value.title, description: value.description, rows,
    request: { ...readRequest(value.request), tastes: readAiPlaylistTastes(JSON.stringify(value.request.tastes)) },
  } : null
}

export function updateDraft(
  current: Draft | null, proposal: AiPlaylistProposal, request: AiPlaylistRequest, revision?: AiPlaylistRevision,
): Draft | null {
  const seen = new Set(revision ? current?.rows.map(row => aiPlaylistSongKey(row.song)) : [])
  const additions: DraftSong[] = []
  for (const song of proposal.suggestions) {
    const key = aiPlaylistSongKey(song)
    if (seen.has(key)) continue
    seen.add(key)
    additions.push({ song, review: { status: 'pending' } })
  }
  if (!additions.length) return null
  if (!revision) return { title: proposal.title, description: proposal.description, request, rows: additions.slice(0, AI_PLAYLIST_MAX) }
  if (!current) return null

  if (revision.kind === 'add') {
    return { ...current, rows: [...current.rows, ...additions.slice(0, 10)].slice(0, AI_PLAYLIST_MAX) }
  }
  if (revision.kind === 'replace') {
    const target = revision.previous[revision.target ?? -1]
    if (!target || !current.rows.some(row => row.song.proof === target.proof && row.review.status !== 'verified' && !row.keep)) return null
    return { ...current, rows: current.rows.map(row => row.song.proof === target.proof ? additions[0]! : row) }
  }

  let next = 0
  const rows = current.rows.map(row => row.review.status === 'pending' && !row.keep ? additions[next++] ?? row : row)
  if (next === 0) return null
  return { ...current, title: proposal.title, description: proposal.description, rows }
}
