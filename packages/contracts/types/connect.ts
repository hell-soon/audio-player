/** «Подключение устройств»: состояние плеера на устройстве и команды между устройствами. */

export type DeviceKind = 'computer' | 'phone' | 'tablet' | 'speaker' | 'tv'

export interface DeviceState {
  track: Track | null
  isPlaying: boolean
  positionMs: number
  durationMs: number
  /** Время снимка по часам сервера (ставит сервер) — для досчёта позиции */
  at: number
  volume: number
}

export interface DeviceInfo {
  /** Устройства Spotify Connect — с префиксом "sp:" */
  id: string
  name: string
  kind: DeviceKind
  lastSeen: number
  state: DeviceState | null
  /** Устройство Spotify Connect (колонка, приложение Spotify) — играет только треки Spotify */
  spotify?: boolean
}

export type DeviceRadio =
  | { station: 'wave' }
  | { station: 'id', id: string, name?: string }
  | { station: 'artist', name: string }
  /** «Микс из двух сервисов» (BLEND_PRESETS) */
  | { station: 'blend', id: string, name?: string }

export type DeviceCommand =
  /** Начать играть очередь (перенос воспроизведения сюда или запуск с пульта) */
  | { type: 'play-queue', queue: Track[], index: number, positionMs: number, play: boolean, radio?: DeviceRadio | null }
  /** Передать своё воспроизведение устройству `to` и остановиться */
  | { type: 'handoff', to: string }
  /** Устройство `by` начало играть: если играем мы — ставим паузу и становимся его пультом (играет одно устройство) */
  | { type: 'yield', by: string }
  | { type: 'enqueue', tracks: Track[], next: boolean }
  | { type: 'pause' }
  | { type: 'resume' }
  | { type: 'next' }
  | { type: 'previous' }
  | { type: 'seek', ms: number }
  | { type: 'volume', value: number }
  /** Договориться о прямом канале (WebRTC) — идёт только через сервер, см. docs/adr/0001 */
  | { type: 'signal', from: string, data: SignalData }

/** Сигнал установки прямого канала: SDP уже со всеми ICE-кандидатами (без trickle) */
export type SignalData = { kind: 'offer', sdp: string } | { kind: 'answer', sdp: string }

/** Снимок очереди устройства (для «продолжить с того же места») */
export interface DeviceQueue {
  queue: Track[]
  index: number
  radio: DeviceRadio | null
}

/** Что играло последним (на любом устройстве пользователя) */
export interface ResumeState {
  track: Track
  positionMs: number
  queue: DeviceQueue | null
  deviceName: string
  at: number
}

export interface DeviceSyncResponse {
  devices: DeviceInfo[]
  commands: DeviceCommand[]
  serverTime: number
  queue?: DeviceQueue | null
}
