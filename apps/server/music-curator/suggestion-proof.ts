import { createHmac, timingSafeEqual } from 'node:crypto'
import type { AiPlaylistProposedSong, AiPlaylistSuggestion } from '@audio/contracts/types/ai-playlist.ts'

export function suggestionProof(secret: string, userId: string, song: AiPlaylistSuggestion) {
  return createHmac('sha256', secret)
    .update(JSON.stringify(['ai-playlist-suggestion-v1', userId, song.artist, song.title, song.languageHint]))
    .digest('base64url')
}

export function hasSuggestionProof(secret: string, userId: string, song: AiPlaylistProposedSong) {
  const expected = Buffer.from(suggestionProof(secret, userId, song))
  const proof = Buffer.from(song.proof)
  return expected.length === proof.length && timingSafeEqual(expected, proof)
}
