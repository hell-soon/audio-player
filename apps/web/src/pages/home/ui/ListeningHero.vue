<script setup lang="ts">
import { ArrowDown, ArrowLeft, ListMusic, Maximize2, Play, SlidersHorizontal } from 'lucide-vue-next'
import { LikeButton } from '@/features/like-track'
import { PlayerControls, PlayerProgress, VolumeControl } from '@/features/player-controls'
import { WaveSettings } from '@/features/start-wave'
import { inlineControlsKey, useNowPlayingView, usePlayer } from '@/entities/player'
import { ArtistLinks, TrackTitleLink } from '@/entities/track'
import { UiButton, UiIconButton } from '@/shared/ui'
import CoverStack from './CoverStack.vue'
import UpcomingQueue from './UpcomingQueue.vue'

defineProps<{ canStartWave: boolean, canTuneWave: boolean }>()

const player = usePlayer()
const view = useNowPlayingView()
const { current, duration, error, waveError, waveStartStatus } = player
const inlineControls = inject(inlineControlsKey)
const controlsEl = inlineControls?.element ?? ref<HTMLElement | null>(null)
const titleContent = ref<HTMLElement | null>(null)
const titleLines = ref(2)

watch(titleContent, (content, _previous, onCleanup) => {
  if (!content) {
    titleLines.value = 2
    return
  }

  // Измеряем текст без анимации, в том числе при смене ширины или шрифта.
  const observer = new ResizeObserver(([entry]) => {
    if (!entry) return
    const lineHeight = Number.parseFloat(getComputedStyle(content).lineHeight)
    titleLines.value = entry.contentRect.height > lineHeight * 1.5 ? 2 : 1
  })
  observer.observe(content)
  onCleanup(() => observer.disconnect())
}, { flush: 'post' })

const waveOpen = ref(false)
const waveToggle = ref<HTMLButtonElement | null>(null)
const coverIsSource = computed(() => !view.open.value && inlineControls?.visible.value === true)
const hasUpcoming = computed(() => player.queue.value.length > player.index.value + 1)

function deactivatePanel(element: Element) {
  if (element instanceof HTMLElement) element.inert = true
}

function closeWave() {
  waveOpen.value = false
  waveToggle.value?.focus({ preventScroll: true })
}
</script>

<template>
  <section class="listening" aria-labelledby="listening-title">
    <div class="listening__body">
      <div class="listening__track">
        <CoverStack v-if="current" class="listening__art" :cover-is-source="coverIsSource" />
        <div class="listening__detail" :style="{ '--listening-title-lines': titleLines }">
          <p v-if="current" class="listening__source">
            {{ current.source === 'spotify' ? 'Spotify' : 'Яндекс Музыка' }}
          </p>
          <h1 id="listening-title" class="listening__title">
            <span v-if="current" ref="titleContent" class="listening__title-content">
              <TrackTitleLink :track="current" :title="current.title" class="listening__track-title" />
            </span>
            <template v-else>Моя волна</template>
          </h1>
          <p v-if="current?.artists.length" class="listening__artist">
            <ArtistLinks :track="current" />
          </p>
          <div v-if="current" ref="controlsEl" class="listening__playback" :inert="inlineControls?.visible.value === false">
            <PlayerProgress v-if="duration > 0" stacked class="listening__timing" />
            <PlayerControls class="listening__transport" />
            <div class="listening__playback-actions">
              <LikeButton :track="current" shortcut="l" />
              <VolumeControl />
              <UiIconButton label="Развернуть" shortcut="f" size="sm" @click="view.show()">
                <Maximize2 />
              </UiIconButton>
            </div>
          </div>
          <div v-if="canStartWave || !current" class="listening__actions">
            <UiButton
              v-if="!current || (!current.coverUrl && canStartWave)"
              :variant="current ? 'secondary' : 'primary'"
              :loading="!!waveStartStatus"
              :disabled="!canStartWave"
              @click="player.startWave()"
            >
              <template #icon><Play aria-hidden="true" /></template>
              Включить Мою волну
            </UiButton>
            <button
              v-if="canStartWave"
              ref="waveToggle"
              type="button"
              class="listening__tune"
              :aria-expanded="waveOpen"
              aria-controls="listening-panel"
              :disabled="!!waveStartStatus"
              @click="waveOpen = !waveOpen"
            >
              <SlidersHorizontal aria-hidden="true" />
              Сменить волну
            </button>
          </div>
          <p v-if="waveError || error" class="listening__status" role="alert">{{ waveError || error }}</p>
          <p v-else-if="waveStartStatus" class="listening__status" role="status">{{ waveStartStatus }}</p>
        </div>
      </div>

      <section id="listening-panel" class="listening__queue" aria-label="Очередь и настройки волны">
        <Transition name="listening-panel" @before-leave="deactivatePanel">
          <div v-if="waveOpen && canStartWave" key="wave" class="listening__pane">
            <div class="listening__pane-content">
              <UiButton variant="ghost" size="sm" class="listening__back" @click="closeWave">
                <template #icon><ArrowLeft aria-hidden="true" /></template>
                Назад к очереди
              </UiButton>
              <h2>Сменить волну</h2>
              <WaveSettings :can-tune="canTuneWave" @started="closeWave" />
            </div>
          </div>
          <div v-else key="queue" class="listening__pane">
            <div class="listening__pane-content">
              <h2>Дальше</h2>
              <UpcomingQueue />
              <UiButton
                v-if="current"
                class="listening__open-queue"
                :class="{ 'listening__open-queue--empty': !hasUpcoming }"
                variant="ghost"
                size="sm"
                @click="view.showQueue()"
              >
                <template #icon><ListMusic aria-hidden="true" /></template>
                Открыть очередь
              </UiButton>
            </div>
          </div>
        </Transition>
      </section>
    </div>

    <a class="listening__anchor" href="#home-collections">
      Подборки ниже <ArrowDown aria-hidden="true" />
    </a>
  </section>
</template>

<style lang="scss" scoped>
@property --listening-title-lines {
  syntax: '<number>';
  inherits: true;
  initial-value: 2;
}

.listening {
  --listening-muted: color-mix(in srgb, var(--c-text) 88%, var(--c-bg));

  display: grid;
  grid-template-columns: minmax(0, 1fr);
  grid-template-rows: 1fr auto;
  gap: var(--space-5);
  width: min(100%, 1360px);
  min-height: calc(100cqh - var(--content-top) - var(--space-4));
  padding-bottom: var(--bottom-h, 0px);
  margin-inline: auto;

  &__body {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(224px, 27%);
    align-items: center;
    gap: clamp(var(--space-4), 3.5cqw, var(--space-7));
  }

  &__track {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    align-items: center;
    gap: clamp(var(--space-4), 3cqw, var(--space-7));

    &:has(.listening__art) {
      grid-template-columns: minmax(0, min(45%, 360px)) minmax(0, 1fr);
    }
  }

  &__detail {
    --listening-title-size: clamp(2rem, 4.3cqw, 4rem);
    --listening-title-leading: 1.07;

    min-width: 0;

    &:has(.listening__title-content) {
      // Свободное место под управлением удерживает позицию обложки и очереди.
      margin-block-end: calc((2 - var(--listening-title-lines)) * var(--listening-title-size) * var(--listening-title-leading));
      overflow-anchor: none;

      @media (prefers-reduced-motion: no-preference) {
        transition: --listening-title-lines 0.23s var(--ease);
      }
    }
  }

  &__source {
    margin-bottom: var(--space-2);
    color: var(--listening-muted);
    font-size: var(--fs-sm);
    font-weight: 650;
  }

  &__title {
    font-size: var(--listening-title-size);
    font-weight: 800;
    letter-spacing: -0.04em;
    line-height: var(--listening-title-leading);
    overflow-wrap: anywhere;

    &:has(> .listening__title-content) {
      block-size: calc(var(--listening-title-lines) * 1lh);
      overflow: clip;
    }
  }

  &__title-content {
    display: block;
  }

  &__track-title {
    display: -webkit-box;
    overflow: hidden;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
  }

  &__artist {
    margin-top: var(--space-2);
    color: var(--listening-muted);
    font-size: var(--fs-lg);
    overflow-wrap: anywhere;
  }

  &__playback {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-2);
    margin-top: var(--space-3);

    @include up(lg) {
      max-width: 23rem;
    }
  }

  &__timing :deep(.progress__time) {
    color: var(--listening-muted);
  }

  &__transport {
    justify-self: start;
  }

  &__playback-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
  }

  &__actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    margin-top: var(--space-4);
  }

  &__tune {
    @include reset-button;
    @include focus-ring;

    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    min-height: 40px;
    padding-inline: var(--space-4);
    border-radius: var(--radius-full);
    background: var(--c-surface);
    font-size: var(--fs-md);
    font-weight: 600;

    @include hover {
      background: var(--c-surface-hover);
    }

    &[aria-expanded='true'] {
      background: var(--c-surface-active);
    }

    &:disabled {
      opacity: 0.5;
    }

    svg {
      width: 1.15em;
      height: 1.15em;
    }
  }

  &__back {
    margin-inline-start: calc(var(--space-3) * -1);
  }

  &__status {
    margin-top: var(--space-2);
    color: var(--listening-muted);
    font-size: var(--fs-sm);
  }

  &__queue {
    @include glass;

    display: grid;
    grid-template-columns: minmax(0, 1fr);
    padding: var(--space-4);
    border-radius: var(--radius-lg);
  }

  &__pane {
    display: grid;
    grid-template: minmax(0, 1fr) / minmax(0, 1fr);
  }

  &__pane-content {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    justify-items: start;
    min-height: 0;
    gap: var(--space-3);

    h2 {
      font-size: var(--fs-lg);
      font-weight: 700;
    }
  }

  &__open-queue {
    color: var(--listening-muted);
    font-size: var(--fs-sm);
  }

  &__anchor {
    @include focus-ring;

    position: relative;
    display: inline-flex;
    align-items: center;
    justify-self: center;
    gap: var(--space-2);
    min-height: 32px;
    padding-inline: var(--space-2);
    border-radius: var(--radius-sm);
    color: var(--c-text);
    font-size: var(--fs-sm);
    font-weight: 500;

    // Увеличиваем область нажатия до 44 px по высоте без сдвига соседних блоков.
    &::before {
      content: '';
      position: absolute;
      inset: calc(var(--space-3) / -2) calc(-1 * var(--space-2));
    }

    @include hover {
      text-decoration: underline;
    }

    svg {
      width: 1em;
      height: 1em;
    }
  }

  @include down(lg) {
    &__body {
      grid-template-columns: minmax(0, 1fr);
      align-content: center;
    }

    &__playback .listening__transport {
      justify-self: stretch;
      justify-content: space-between;
    }

    &__playback-actions {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr) auto;
      gap: var(--space-4);
      --volume-slider-width: 100%;
    }
  }

  @include down(md) {
    gap: var(--space-3);

    &__body {
      gap: var(--space-4);

      &:has(.listening__art) {
        align-content: start;
      }
    }

    &__track:has(.listening__art) {
      grid-template-columns: minmax(0, 1fr);
    }

    &__queue {
      padding: var(--space-3);
    }

    &__pane-content {
      gap: var(--space-2);
    }

    &__open-queue--empty {
      display: none;
    }
  }
}
.listening-panel-enter-active,
.listening-panel-leave-active {
  overflow: hidden;
  transition: grid-template-rows var(--dur) var(--ease), opacity var(--dur) var(--ease);
}

.listening-panel-enter-from,
.listening-panel-leave-to {
  grid-template-rows: minmax(0, 0fr);
  opacity: 0;
}

@media (prefers-reduced-motion: reduce) {
  .listening-panel-enter-active,
  .listening-panel-leave-active {
    transition-property: none;
  }
}
</style>
