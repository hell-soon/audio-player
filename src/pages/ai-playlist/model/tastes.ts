import { AI_PLAYLIST_INSTRUMENTAL, AI_PLAYLIST_LANGUAGES, AI_PLAYLIST_TEXT_LIMIT } from '#shared/types/ai-playlist'
import type { AiPlaylistLanguage, AiPlaylistTastes } from '#shared/types/ai-playlist'
import { aiPlaylistInputText } from '#shared/utils/ai-playlist-text'

export function emptyAiPlaylistTastes(): AiPlaylistTastes {
  return { genres: '', references: '', languages: [], instrumental: 'allow' }
}

export function aiPlaylistTastesKey(userId: string) {
  return `audio:ai-playlist:tastes:v1:${userId}`
}

export function readAiPlaylistTastes(raw: string | null): AiPlaylistTastes {
  const defaults = emptyAiPlaylistTastes()
  try {
    const data = JSON.parse(raw ?? 'null') as Partial<AiPlaylistTastes> | null
    if (!data) return defaults
    return {
      genres: aiPlaylistInputText(data.genres, AI_PLAYLIST_TEXT_LIMIT.tastes) ?? '',
      references: aiPlaylistInputText(data.references, AI_PLAYLIST_TEXT_LIMIT.tastes) ?? '',
      languages: Array.isArray(data.languages)
        ? [...new Set(data.languages.filter((lang): lang is AiPlaylistLanguage => typeof lang === 'string' && Object.hasOwn(AI_PLAYLIST_LANGUAGES, lang)))]
        : [],
      instrumental: AI_PLAYLIST_INSTRUMENTAL.find(option => option === data.instrumental) ?? defaults.instrumental,
    }
  }
  catch {
    return defaults
  }
}
