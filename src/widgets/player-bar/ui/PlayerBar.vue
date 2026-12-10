<script setup lang="ts">
import { Maximize2, PictureInPicture2 } from 'lucide-vue-next'
import { DevicePicker } from '@/features/device-picker'
import { LikeButton } from '@/features/like-track'
import { PlayerControls, PlayerProgress, VolumeControl } from '@/features/player-controls'
import { useNowPlayingView, usePlayer } from '@/entities/player'
import { ArtistLinks, TrackTitleLink } from '@/entities/track'
import { formatDuration, useDocumentPip } from '@/shared/lib'
import { UiCover, UiIconButton, UiSwap } from '@/shared/ui'

const props = defineProps<{ dockHidden?: boolean }>()

const p = usePlayer()
const waveMessage = computed(() => p.waveStartStatus.value || p.waveError.value)
/** Вперёд по очереди — новое название въезжает снизу, назад — сверху */
const trackDir = ref<'next' | 'prev'>('next')
watch(() => p.index.value, (i, old) => {
  if (old >= 0 && i >= 0 && i !== old) trackDir.value = i > old ? 'next' : 'prev'
})
const view = useNowPlayingView()
// Мини-плеер поверх всех окон: кнопка только там, где браузер это умеет (проверяем после гидрации)
const pip = useDocumentPip()
const pipSupported = ref(false)
onMounted(() => (pipSupported.value = pip.supported))

// Свайп по мини-плееру (телефон): влево — следующий трек, вправо — предыдущий.
// Трек «едет» за пальцем; короткое движение возвращается на место. Вызов next/previous — в touchend,
// это жест пользователя: iOS разрешит звук.
const SWIPE_PX = 64
const dragX = ref(0)
const settling = ref(false)
let start: { x: number, y: number } | null = null
let horizontal: boolean | null = null
let swiped = false

function onTouchStart(e: TouchEvent) {
  const t = e.touches[0]!
  start = { x: t.clientX, y: t.clientY }
  horizontal = null
  settling.value = false
}
function onTouchMove(e: TouchEvent) {
  if (!start) return
  const t = e.touches[0]!
  const dx = t.clientX - start.x
  const dy = t.clientY - start.y
  // Направление решаем по первым пикселям: вертикальное движение — это прокрутка страницы
  if (horizontal === null && Math.hypot(dx, dy) > 8) horizontal = Math.abs(dx) > Math.abs(dy)
  if (horizontal) dragX.value = dx
}
function onTouchEnd() {
  if (!start) return
  const dx = dragX.value
  start = null
  settling.value = true
  if (horizontal && Math.abs(dx) >= SWIPE_PX) {
    swiped = true
    if (dx < 0) p.next()
    else p.previous()
  }
  else if (horizontal) {
    swiped = true // короткий горизонтальный сдвиг — не «тап», карточку не открываем
  }
  dragX.value = 0
}

// На телефоне мини-плеер целиком открывает карточку (ссылки там мелкие и мешали бы).
function onTrackAreaClick(e: MouseEvent) {
  if (swiped) {
    swiped = false
    e.preventDefault()
    return
  }
  if (window.matchMedia('(max-width: 767.98px)').matches) {
    e.preventDefault()
    view.show()
  }
}

/**
 * Перемотка прямо в мини-плеере (телефон): палец на полоске внизу и ведём —
 * над пальцем время, отпустили — перемотка. Полоса касания выше самой полоски.
 */
const playerEl = ref<HTMLElement | null>(null)
const scrubPct = ref<number | null>(null)
function scrubAt(e: TouchEvent) {
  const rect = playerEl.value?.getBoundingClientRect()
  const t = e.touches[0] ?? e.changedTouches[0]
  if (!rect || !t) return
  scrubPct.value = Math.min(1, Math.max(0, (t.clientX - rect.left) / rect.width)) * 100
}
function onScrubEnd() {
  if (scrubPct.value !== null && p.duration.value) p.seek((scrubPct.value / 100) * p.duration.value)
  scrubPct.value = null
}
const scrubTime = computed(() => (scrubPct.value === null ? '' : formatDuration((scrubPct.value / 100) * p.duration.value)))

const progress = computed(() => scrubPct.value ?? (p.duration.value ? (p.position.value / p.duration.value) * 100 : 0))
const engineLabel = computed(() => {
  const t = p.current.value
  if (!t || !p.engine.value) return ''
  if (t.source === 'spotify' && p.engine.value === 'yandex') return 'Spotify · через Яндекс'
  return p.engine.value === 'spotify' ? 'Spotify' : 'Яндекс Музыка'
})
</script>

<template>
  <div
    v-if="p.current.value"
    ref="playerEl"
    class="player"
    :class="{ 'is-remote': p.controlling.value, 'has-wave-message': waveMessage, 'is-dock-hidden': props.dockHidden }"
    :inert="props.dockHidden"
    role="region"
    aria-label="Плеер"
  >
    <div v-if="p.controlling.value" class="player__remote">
      Играет на «{{ p.remoteDevice.value?.name }}»
    </div>
    <div class="player__mobile-progress" :class="{ 'is-scrubbing': scrubPct !== null }" :style="{ transform: `scaleX(${progress / 100})` }" />
    <div
      v-if="p.duration.value"
      class="player__scrub"
      aria-hidden="true"
      @touchstart.prevent="scrubAt"
      @touchmove.prevent="scrubAt"
      @touchend="onScrubEnd"
      @touchcancel="scrubPct = null"
    />
    <span v-if="scrubPct !== null" class="player__scrub-time" :style="{ left: `clamp(28px, ${scrubPct}%, calc(100% - 28px))` }">{{ scrubTime }}</span>

    <div class="player__details">
      <!-- Обложка открывает карточку песни; на телефоне — вся левая часть. Название и исполнители — ссылки (на компьютере). -->
      <div
        class="player__track"
        :class="{ 'is-settling': settling }"
        :style="dragX ? { transform: `translateX(${dragX}px)`, opacity: String(1 - Math.min(Math.abs(dragX) / 240, 0.5)) } : undefined"
        @click="onTrackAreaClick"
        @touchstart.passive="onTouchStart"
        @touchmove.passive="onTouchMove"
        @touchend="onTouchEnd"
        @touchcancel="onTouchEnd"
      >
        <button type="button" class="player__cover-btn" aria-label="Открыть «Сейчас играет»" @click.stop="view.show()">
          <UiCover :src="p.current.value.coverUrl" :size="48" :fade="false" class="player__cover" :style="{ viewTransitionName: view.open.value || props.dockHidden ? 'none' : 'np-cover' }" />
        </button>
        <span class="player__meta">
          <!-- Смена трека: название «перелистывается» в сторону движения по очереди -->
          <UiSwap :swap-key="p.current.value.uid" :dir="trackDir">
            <TrackTitleLink :track="p.current.value" class="player__title" />
            <ArtistLinks :track="p.current.value" class="player__artists" />
          </UiSwap>
          <span v-if="waveMessage" class="player__wave" :class="{ 'is-error': p.waveError.value }" :role="p.waveError.value ? 'alert' : 'status'">{{ waveMessage }}</span>
          <span v-else-if="p.error.value" class="player__error" role="alert">{{ p.error.value }}</span>
        </span>
      </div>
      <LikeButton :track="p.current.value" class="player__like" shortcut="l" />
    </div>

    <div class="player__center">
      <PlayerControls class="player__controls" />
      <PlayerProgress class="player__progress" />
    </div>

    <div class="player__mobile-controls">
      <DevicePicker v-if="p.devices.value.length > 1" />
      <LikeButton :track="p.current.value" />
      <PlayerControls compact />
    </div>

    <div class="player__side">
      <span class="player__engine">{{ engineLabel }}</span>
      <VolumeControl class="player__volume" />
      <DevicePicker />
      <UiIconButton
        v-if="pipSupported"
        :label="pip.isOpen.value ? 'Закрыть мини-плеер' : 'Мини-плеер поверх окон'"
        :active="pip.isOpen.value"
        shortcut="p"
        size="sm"
        @click="pip.toggle().catch(() => {})"
      >
        <PictureInPicture2 />
      </UiIconButton>
      <UiIconButton label="Развернуть" shortcut="f" size="sm" @click="view.show()">
        <Maximize2 />
      </UiIconButton>
    </div>
  </div>
  <div v-else-if="waveMessage" class="player is-empty" :class="{ 'is-dock-hidden': props.dockHidden }" :inert="props.dockHidden" role="region" aria-label="Плеер">
    <span class="player__wave" :class="{ 'is-error': p.waveError.value }" :role="p.waveError.value ? 'alert' : 'status'">{{ waveMessage }}</span>
  </div>
</template>

<style lang="scss" scoped>
.player {
  @include glass(true);

  // Плеер «парит» над страницей: полупрозрачное стекло — список виден сквозь размытие
  // (плотности хватает, чтобы название и время читались поверх обложек в строках)
  background: color-mix(in srgb, var(--c-panel-strong) 72%, transparent);
  backdrop-filter: blur(28px) saturate(180%);

  @include solid-without-blur;
  position: relative;
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(240px, 1.4fr) minmax(0, 1fr);
  width: 100%;
  max-width: 1200px;
  margin-inline: auto;
  align-items: center;
  gap: var(--space-3);
  height: var(--player-height);
  padding: 0 var(--space-3);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-lg);
  overflow: hidden;

  @include down(md) {
    grid-template-columns: minmax(0, 1fr) auto;
    height: var(--mini-player-height);
    padding: 0 var(--space-2);
    border-radius: var(--radius-md);
  }

  transition: opacity var(--dur) var(--ease), transform var(--dur) var(--ease);

  &.is-dock-hidden {
    opacity: 0;
    transform: translateY(var(--space-5));
    pointer-events: none;
  }

  @media (prefers-reduced-motion: reduce) {
    transition: none;

    &.is-dock-hidden {
      transform: none;
    }
  }

  // Управляем другим устройством — акцентная полоска сверху, как в Spotify.
  &.is-remote {
    padding-top: 18px;

    @include down(md) {
      padding-top: 14px;
    }
  }

  &__remote {
    @include truncate;

    position: absolute;
    top: 0;
    right: 0;
    left: 0;
    height: 18px;
    padding: 0 var(--space-4);
    background: var(--c-accent);
    color: var(--c-on-accent);
    font-size: 11px;
    font-weight: 700;
    line-height: 18px;
    text-align: right;

    @include down(md) {
      height: 14px;
      font-size: 10px;
      line-height: 14px;
      text-align: left;
    }
  }

  &__mobile-progress {
    position: absolute;
    bottom: 0;
    left: 0;
    width: 100%;
    height: 4px;
    background: var(--c-accent);
    // transform вместо width: без пересчёта раскладки на каждом кадре (плавно и на слабых телефонах)
    transform-origin: left;
    clip-path: inset(2px 0 0 0);
    transition: transform 0.5s linear, clip-path var(--dur-fast) var(--ease);

    &.is-scrubbing {
      clip-path: inset(0);
      transition: clip-path var(--dur-fast) var(--ease);
    }

    @include up(md) {
      display: none;
    }
  }

  // Невидимая полоса касания над полоской прогресса (выше самой полоски — легко попасть пальцем)
  &__scrub {
    position: absolute;
    right: 0;
    bottom: 0;
    left: 0;
    z-index: 2;
    height: 14px;
    touch-action: none;

    @include up(md) {
      display: none;
    }
  }

  &__scrub-time {
    position: absolute;
    bottom: 10px;
    z-index: 3;
    padding: 2px 8px;
    border-radius: var(--radius-full);
    background: var(--c-text);
    color: var(--c-bg);
    font-size: var(--fs-xs);
    font-variant-numeric: tabular-nums;
    font-weight: 700;
    transform: translateX(-50%);
    pointer-events: none;
  }

  &__details {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    min-width: 0;
  }

  &__track {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    min-width: 0;

    &.is-settling {
      transition: transform 0.25s var(--ease), opacity 0.25s var(--ease);
    }

    @include down(md) {
      cursor: pointer;
      touch-action: pan-y; // горизонтальный жест — наш (свайп треков), вертикальный — прокрутка

      // На телефоне ссылки не перехватывают нажатие — открывается карточка.
      :deep(a) {
        pointer-events: none;
      }
    }
  }

  &__cover-btn {
    @include reset-button;
    @include focus-ring;

    flex: none;
    border-radius: var(--radius-sm);
  }

  &__cover {
    transition: transform var(--dur) var(--ease);

    @include down(md) {
      width: 44px !important;
      height: 44px !important;
    }
  }

  &__cover-btn:hover &__cover {
    transform: scale(1.04);
  }

  &__meta {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    min-width: 0;
  }

  &__title {
    @include truncate;

    font-weight: 600;
  }

  &__artists {
    @include truncate;

    color: var(--c-text-muted);
    font-size: var(--fs-sm);
  }

  &__error {
    @include truncate;

    color: var(--c-danger);
    font-size: var(--fs-xs);

    // В мини-плеере не место для ошибок — их видно в карточке «Сейчас играет».
    @include down(md) {
      display: none;
    }
  }

  &.is-empty {
    grid-template-columns: minmax(0, 1fr);
    text-align: center;
  }

  &__wave {
    color: var(--c-text-muted);
    font-size: var(--fs-xs);
    line-height: 1.2;

    &.is-error {
      color: var(--c-danger);
    }
  }

  &__center {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    justify-items: center;
    gap: 2px;
  }

  &__progress {
    max-width: 560px;
  }

  &__mobile-controls {
    display: flex;
    align-items: center;

    @include up(md) {
      display: none;
    }
  }

  &__side {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: var(--space-2);
    min-width: 0;
  }

  &__volume {
    --volume-slider-width: clamp(40px, 7vw, 100px);
    min-width: 0;
  }

  &__engine {
    @include truncate;

    color: var(--c-text-muted);
    font-size: var(--fs-xs);

    @include down(xl) {
      display: none;
    }
  }

  // Мобильный мини-плеер: только обложка, название, лайк, пауза и «следующий».
  // Правила стоят В КОНЦЕ: иначе display из блоков выше перебьёт скрытие.
  @include down(md) {
    &__like,
    &__center,
    &__side {
      display: none;
    }

    &__track {
      flex: 1;
    }

    &__title {
      font-size: var(--fs-md);
    }

    &.has-wave-message &__artists {
      display: none;
    }

    &__mobile-controls {
      gap: 2px;
      margin-right: -4px;
    }
  }
}
</style>
