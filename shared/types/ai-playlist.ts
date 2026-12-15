export const AI_PLAYLIST_CONSENT = 'gemini-music-preview-v2'
export const AI_PLAYLIST_COUNTS = [20, 30, 40, 50] as const
export const AI_PLAYLIST_MAX = 50
export const AI_PLAYLIST_CHANGES = ['darker', 'electronic', 'less-familiar', 'add', 'replace'] as const
export const AI_PLAYLIST_FAMILIARITY = ['new', 'balanced', 'familiar'] as const
export const AI_PLAYLIST_LANGUAGES = {
  ru: 'Русский',
  en: 'Английский',
  es: 'Испанский',
  fr: 'Французский',
  de: 'Немецкий',
  it: 'Итальянский',
  pt: 'Португальский',
  uk: 'Украинский',
  ja: 'Японский',
  ko: 'Корейский',
  zh: 'Китайский',
  tr: 'Турецкий',
  ar: 'Арабский',
} as const
export const AI_PLAYLIST_INSTRUMENTAL = ['allow', 'only', 'exclude'] as const
export const AI_PLAYLIST_TEXT_LIMIT = { prompt: 400, tastes: 180, artist: 80 }

export type AiPlaylistLanguage = keyof typeof AI_PLAYLIST_LANGUAGES

export interface AiPlaylistTastes {
  genres: string
  references: string
  languages: AiPlaylistLanguage[]
  instrumental: typeof AI_PLAYLIST_INSTRUMENTAL[number]
}

export interface AiPlaylistRequest {
  prompt: string
  count: typeof AI_PLAYLIST_COUNTS[number]
  familiarity: typeof AI_PLAYLIST_FAMILIARITY[number]
  onlyArtist: string
  tastes: AiPlaylistTastes
}

export interface AiPlaylistSuggestion {
  title: string
  artist: string
  languageHint?: AiPlaylistLanguage
}

export interface AiPlaylistSuggestions {
  title: string
  description: string
  suggestions: AiPlaylistSuggestion[]
}

export interface AiPlaylistProposedSong extends AiPlaylistSuggestion {
  proof: string
}

export interface AiPlaylistProposal extends AiPlaylistSuggestions {
  suggestions: AiPlaylistProposedSong[]
}

export interface AiPlaylistRevision {
  kind: typeof AI_PLAYLIST_CHANGES[number]
  previous: AiPlaylistProposedSong[]
  target?: number
}
