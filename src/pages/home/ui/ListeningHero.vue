<script setup lang="ts">
import { ArrowDown, ArrowLeft, ListMusic, Maximize2, Play, SlidersHorizontal } from 'lucide-vue-next'
import { PlayerControls, PlayerProgress } from '@/features/player-controls'
import { WaveSettings } from '@/features/start-wave'
import { inlineControlsKey, useNowPlayingView, usePlayer } from '@/entities/player'
import { coverOfSize, useTilt } from '@/shared/lib'
import { UiButton, UiCover, UiIconButton } from '@/shared/ui'

defineProps<{ canStartWave: boolean, canTuneWave: boolean }>()

const player = usePlayer()
const view = useNowPlayingView()
const { current, duration, error, waveError, waveStartStatus } = player
const inlineControls = inject(inlineControlsKey)
const controlsEl = inlineControls?.element ?? ref<HTMLElement | null>(null)
const art = ref<HTMLElement | null>(null)
useTilt(art)

const waveOpen = ref(false)
const waveToggle = ref<HTMLButtonElement | null>(null)
const coverIsSource = computed(() => !view.open.value && inlineControls?.visible.value === true)

function deactivatePanel(element: Element) {
  if (element instanceof HTMLElement) element.inert = true
}

function closeWave() {
  waveOpen.value = false
  waveToggle.value?.focus({ preventScroll: true })
}

// В очереди плеера уже учтено перемешивание. Пульт получает только текущий трек.
const upcoming = computed(() => {
  const start = player.index.value + 1
  return player.queue.value.slice(start, start + 3)
})
</script>

<template>
  <section class="listening" aria-labelledby="listening-title">
    <div class="listening__body">
      <div class="listening__track">
        <div v-if="current" ref="art" class="listening__art" aria-hidden="true">
          <div class="listening__tilt">
            <img
              v-if="current.coverUrl"
              :src="coverOfSize(current.coverUrl, 100)"
              class="listening__glow"
              alt=""
            >
            <div class="listening__frame" :class="{ 'np-cover-source': coverIsSource }">
              <UiCover :src="current.coverUrl" :size="360" rounded="md" :fade="false" />
              <span v-if="current.coverUrl" class="listening__glare" />
            </div>
          </div>
        </div>
        <div class="listening__detail">
          <p v-if="current" class="listening__source">
            {{ current.source === 'spotify' ? 'Spotify' : 'Яндекс Музыка' }}
          </p>
          <h1 id="listening-title" class="listening__title">{{ current?.title ?? 'Моя волна' }}</h1>
          <p v-if="current?.artists.length" class="listening__artist">{{ current.artists.join(', ') }}</p>
          <div v-if="current" ref="controlsEl" class="listening__playback" :inert="inlineControls?.visible.value === false">
            <PlayerProgress v-if="duration > 0" stacked class="listening__timing" />
            <div class="listening__transport">
              <PlayerControls transport-only />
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
              <ol v-if="upcoming.length">
                <li v-for="(track, i) in upcoming" :key="`${track.uid}:${i}`">
                  <UiCover :src="track.coverUrl" :size="40" aria-hidden="true" />
                  <div class="listening__next">
                    <span>{{ track.title }}</span>
                    <span>{{ track.artists.join(', ') }}</span>
                  </div>
                </li>
              </ol>
              <p v-else class="listening__empty">
                {{ player.controlling.value ? 'Очередь недоступна на этом устройстве' : 'В очереди пока нет следующих треков' }}
              </p>
              <UiButton v-if="current" class="listening__open-queue" variant="ghost" size="sm" @click="view.showQueue()">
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

  &__art {
    display: grid;
    grid-template: minmax(0, 1fr) / minmax(0, 1fr);
    width: min(100%, 360px);
    aspect-ratio: 1;
    perspective: 1100px;
  }

  &__tilt {
    position: relative;
  }

  &__frame {
    position: relative;
    display: grid;
    grid-template: minmax(0, 1fr) / minmax(0, 1fr);
    height: 100%;
    overflow: hidden;
    border-radius: var(--radius-md);
    box-shadow: var(--shadow-lg);

    :deep(.ui-cover) {
      max-inline-size: 100%;
      max-block-size: 100%;
    }
  }

  &__glow,
  &__glare {
    display: none;
  }

  @media (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference) {
    &__tilt {
      @include cover-tilt;
    }

    &__art:hover &__tilt {
      transition-duration: 0.12s;
    }

    &__glow {
      @include cover-glow;

      display: block;
      opacity: 0.75;
      pointer-events: none;
    }

    &__glare {
      @include cover-glare;

      display: block;
    }
  }

  &__detail {
    min-width: 0;
  }

  &__source {
    margin-bottom: var(--space-2);
    color: var(--listening-muted);
    font-size: var(--fs-sm);
    font-weight: 650;
  }

  &__title {
    font-size: clamp(2rem, 4.3cqw, 4rem);
    font-weight: 800;
    letter-spacing: -0.04em;
    line-height: 1.07;
    overflow-wrap: anywhere;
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
    max-width: 23rem;
    margin-top: var(--space-3);
  }

  &__timing :deep(.progress__time) {
    color: var(--listening-muted);
  }

  &__transport {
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

    ol {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--space-2);
      width: 100%;
      list-style: none;
    }

    li {
      display: flex;
      align-items: center;
      gap: var(--space-3);
      min-width: 0;
    }
  }

  &__next {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    min-width: 0;
    font-size: var(--fs-sm);

    span {
      @include truncate;
    }

    span + span {
      color: var(--listening-muted);
      font-size: var(--fs-xs);
    }
  }

  &__open-queue,
  &__empty {
    color: var(--listening-muted);
    font-size: var(--fs-sm);
  }

  &__anchor {
    @include focus-ring;

    display: inline-flex;
    align-items: center;
    justify-self: center;
    gap: var(--space-2);
    min-height: 32px;
    padding-inline: var(--space-2);
    border-radius: var(--radius-sm);
    color: var(--listening-muted);
    font-size: var(--fs-sm);

    @include hover {
      color: var(--c-text);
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
  }

  @include down(md) {
    gap: var(--space-3);

    &__body {
      gap: var(--space-4);
    }

    &__track:has(.listening__art) {
      grid-template-columns: minmax(0, 1fr);
    }

    &__art {
      width: clamp(120px, 43cqw, 210px);
      justify-self: center;
      max-width: 100%;
    }

    &__queue {
      padding: var(--space-3);
    }

    &__pane-content {
      gap: var(--space-2);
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
