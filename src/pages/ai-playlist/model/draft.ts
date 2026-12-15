export type TrackCount = 20 | 30 | 50
export type Familiarity = 'new' | 'balanced' | 'familiar'
export type Adjustment = 'darker' | 'electronic' | 'less-familiar' | 'more-tracks'

export interface DraftRequest {
  prompt: string
  count: TrackCount
  familiarity: Familiarity
}

export interface PlaylistDraft {
  title: string
  coverUrl?: string
  tracks: Track[]
}

export type DraftState =
  | { status: 'empty' }
  | { status: 'loading', draft?: PlaylistDraft }
  | { status: 'error', message: string, draft?: PlaylistDraft }
  | { status: 'ready', draft: PlaylistDraft }

export interface DraftRevision {
  draft: PlaylistDraft
  adjustments: Exclude<Adjustment, 'more-tracks'>[]
  extraTracks: number
}
