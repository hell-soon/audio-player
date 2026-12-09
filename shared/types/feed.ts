/** Типы персональных подборок (общие для сервера и клиента). */

export interface StationInfo {
  /** "genre:rock", "mood:calm", "activity:workout" … */
  id: string
  name: string
  color?: string
  iconUrl?: string
}

/** Группа станций для каталога «Жанры и настроения» */
export interface StationGroup {
  /** genre | mood | activity | epoch */
  type: string
  title: string
  stations: StationInfo[]
}

/** Каталог станций: «Жанры дня» (на главной) и все группы */
export interface GenreCatalog {
  daily: StationInfo[]
  groups: StationGroup[]
}

export interface PlaylistInfo {
  /** "yandex:UID:KIND" */
  id: string
  title: string
  description?: string
  coverUrl?: string
  /** daily / neverHeard / missedLikes / recentTracks */
  kind?: string
}

export interface SpotifyArtistInfo {
  id: string
  name: string
  imageUrl?: string
}

export interface SpotifyPlaylistInfo {
  /** "spotify:ID" */
  id: string
  title: string
  coverUrl?: string
  count?: number
  owned: boolean
}

export interface HomeFeed {
  connections: { yandex: boolean, spotify: boolean }
  /** «Микс дня» и «Открытия недели» (собираются при первом открытии) */
  mixes: MixInfo[]
  personal: PlaylistInfo[]
  stations: StationInfo[]
  chart: Track[]
  recent: Track[]
  spotifyTop: Track[]
  spotifyArtists: SpotifyArtistInfo[]
  spotifyPlaylists: SpotifyPlaylistInfo[]
  /** Spotify подключён без прав на топ/недавнее — нужно переподключить */
  spotifyNeedsReconnect: boolean
}

export interface AlbumInfo {
  /** "yandex:ID" | "spotify:ID" */
  id: string
  title: string
  artists: string[]
  year?: number
  coverUrl?: string
  /** "album" | "single" | "compilation" — для фильтра дискографии */
  type?: 'album' | 'single' | 'compilation'
}

export interface ArtistInfo {
  /** "yandex:ID" | "spotify:ID" */
  id: string
  name: string
  imageUrl?: string
}

export type SearchTop =
  | { kind: 'artist', artist: ArtistInfo }
  | { kind: 'album', album: AlbumInfo }
  | { kind: 'track', track: Track }

export interface SearchResult {
  top: SearchTop | null
  tracks: Track[]
  albums: AlbumInfo[]
  artists: ArtistInfo[]
}

export interface ArtistPage {
  artist: ArtistInfo
  tracks: Track[]
  albums: AlbumInfo[]
  similar: ArtistInfo[]
  /** Описание исполнителя (если есть) */
  bio?: string
  genres?: string[]
  /** Слушателей за последний месяц */
  listeners?: number
  likes?: number
  /** Сколько раз вы сами слушали исполнителя (по истории сайта) */
  yourPlays?: number
}

export interface LyricsLine {
  /** Время начала строки, мс */
  t: number
  text: string
  /** Время слов (расширенный LRC) — точная заливка; нет — заливка по слогам */
  words?: { t: number, text: string }[]
}

export interface Lyrics {
  /** Синхронизированный текст (подсвечивается по ходу трека) */
  synced: LyricsLine[] | null
  /** Обычный текст без таймингов */
  plain: string | null
  source: string
}

export type StatsRange = 'month' | 'year' | 'all'

export interface StatsBucket {
  label: string
  /** Подпись для подсказки (полная дата/период) */
  full: string
  value: number
}

export interface ListeningStats {
  range: StatsRange
  plays: number
  minutes: number
  uniqueTracks: number
  uniqueArtists: number
  topTracks: { track: Track, plays: number }[]
  topArtists: { name: string, artistId?: string, source: TrackSource, coverUrl?: string, plays: number }[]
  /** Прослушивания по месяцам (год / всё время) или по дням (месяц) */
  timeline: StatsBucket[]
  byHour: StatsBucket[]
  firstPlayedAt: number | null
}

/** Плейлист в Spotify/Яндексе, который можно импортировать в библиотеку сайта. */
export interface ExternalPlaylist {
  /** "spotify:ID" | "yandex:UID:KIND" */
  id: string
  source: TrackSource
  title: string
  count?: number
  coverUrl?: string
}

export interface ImportPlaylistsResult {
  imported: { id: string, name: string, count: number }[]
  errors: string[]
}

export interface ExportPlaylistResult {
  /** "spotify:ID" | "yandex:UID:KIND" — открывается на /collection/:id */
  id: string
  added: number
  /** Треки, которых не нашлось в целевом сервисе */
  missing: { title: string, artists: string[] }[]
}

/** Собранные сайтом подборки: «Микс дня», «Открытия недели». */
export type MixKind = 'daily' | 'discover'

export interface MixInfo {
  kind: MixKind
  title: string
  description: string
  covers: string[]
  count: number
}

/** Найдено по строчке из текста песни. */
export interface LyricsSearchHit {
  track: Track
  /** Строка текста, в которой нашлось совпадение (если источник её отдал) */
  line?: string
}

/** Итог сверки лайков сайта с сервисами */
export interface LikesSyncResult {
  /** Появились на сайте (лайкнули в приложении сервиса) */
  added: number
  /** Сняты на сайте (сняли лайк в приложении сервиса) */
  removed: number
  /** Досланы в сервис */
  pushed: number
  errors: string[]
}

/** Свежий релиз любимого исполнителя («Вышло новое») */
export interface ReleaseInfo extends AlbumInfo {
  version?: string
  genre?: string
  /** ISO-дата релиза */
  releaseDate: string
  /** «Сингл» / «EP» / «Альбом» — подпись на карточке */
  kindLabel: string
}

/** Друг: профиль и что он слушает прямо сейчас */
export interface FriendInfo {
  id: string
  name: string
  avatarUrl?: string
  /** Сейчас играет (null — ничего или друг скрыл) */
  nowPlaying: FriendNowPlaying | null
  /** Когда последний раз был на сайте (unix ms) */
  lastSeen: number | null
  /** Подробности для карточки на странице «Друзья» (в списке; в профиле — свои поля) */
  card?: FriendCardInfo
}

export interface FriendCardInfo {
  bio?: string
  /** Последний прослушанный трек (нет — история скрыта или пуста) */
  lastTrack?: Track
  likedCount: number
  playlistCount: number
  /** Совпадение вкусов; null — мало данных */
  match: { percent: number, commonArtists: string[] } | null
}

export interface FriendNowPlaying {
  track: Track
  isPlaying: boolean
  positionMs: number
  /** Время снимка (часы сервера) — для досчёта позиции */
  at: number
  /** Серверное «сейчас» на момент ответа — чтобы досчитать позицию без расхождения часов */
  serverNow: number
}

export interface FriendProfile extends FriendInfo {
  /** «О себе» */
  bio?: string
  /** История скрыта настройкой приватности */
  historyHidden: boolean
  recent: Track[]
  topArtists: { name: string, plays: number, artistId?: string, source: TrackSource, coverUrl?: string }[]
  playlists: { id: string, name: string, count: number, covers: string[] }[]
  likedCount: number
  /** Обложки последних любимых — коллаж «Любимые треки» */
  likedCovers: string[]
}

/** Свой профиль: как видят друзья + настройки приватности и статистика месяца */
export interface MyProfile extends FriendProfile {
  hideNowPlaying: boolean
  month: { plays: number, minutes: number }
  /** Когда зарегистрировался (unix ms) */
  memberSince: number
}

/** Трек, присланный другом */
export interface ShareInfo {
  id: number
  from: { id: string, name: string, avatarUrl?: string }
  track: Track
  note?: string
  createdAt: number
  seen: boolean
}

/** «Вы отправили»: трек, отправленный другу */
export interface SentShareInfo {
  id: number
  to: { id: string, name: string, avatarUrl?: string }
  track: Track
  note?: string
  createdAt: number
  /** Друг уже открыл «Вам прислали» */
  seen: boolean
}

/** Умный плейлист (собирается по правилу из истории и лайков) */
export interface SmartPlaylistInfo {
  kind: string
  title: string
  description: string
  count: number
  covers: string[]
}

/** Запись истории прослушиваний */
export interface HistoryEntry {
  track: Track
  playedAt: number
}

/** Совпадение вкусов с другом */
export interface TasteMatch {
  /** 0–100 */
  percent: number
  /** Общие исполнители — самые любимые у обоих сначала */
  commonArtists: string[]
  commonTrackCount: number
  /** Мало данных (новый пользователь) — процент неинформативен */
  enoughData: boolean
}

/** «Сведения о треке» */
export interface TrackDetails {
  year?: number
  genre?: string
  label?: string
  /** «AAC · 256 кбит/с» — качество потока (Яндекс) */
  quality?: string
  /** Сколько раз вы слушали на сайте */
  plays: number
  firstPlayedAt?: number
  likedAt?: number
  /** Есть и в другом подключённом сервисе */
  alsoIn?: TrackSource
  /** Дата выхода релиза (ISO, Яндекс) — точнее, чем год */
  releaseDate?: string
  /** Тип релиза: сингл, сборник… (нет — обычный альбом) */
  albumType?: string
  /** Место в альбоме: «трек 3 из 12», «диск 2» */
  position?: { index: number, total?: number, volume?: number }
  /** Авторы музыки и слов */
  writers?: string[]
  /** Коротко об исполнителе (первом из списка) — из Яндекса */
  artist?: TrackArtistAbout
}

/** Вид другой версии песни */
export type TrackVersionKind = 'original' | 'remix' | 'live' | 'acoustic' | 'cover' | 'slowed' | 'sped' | 'instrumental' | 'remaster' | 'other'

export interface TrackVersion {
  kind: TrackVersionKind
  track: Track
}

export interface TrackVersions {
  versions: TrackVersion[]
  /** Песни с тем же названием, про которые не подтвердилось, что это та же песня (другие авторы / текст) */
  namesakes?: Track[]
  /** Авторы песни (музыка и слова), если Яндекс их знает */
  writers?: string[]
  /** Играет запись самого автора */
  isOriginal?: boolean
}

export interface TrackArtistAbout {
  /** "yandex:ID" — для ссылки на страницу исполнителя */
  id: string
  name: string
  imageUrl?: string
  bio?: string
  genres?: string[]
  listeners?: number
  likes?: number
}

/** Поиск по своей медиатеке (умный поиск ⌘K): любимые, треки в плейлистах, история */
export interface LibrarySearchResult {
  liked: Track[]
  inPlaylists: { track: Track, playlistId: string, playlistName: string }[]
  history: Track[]
}
