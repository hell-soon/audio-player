<script setup lang="ts">
import { ArrowDown, ListMusic, Pause, Play, Radio } from 'lucide-vue-next'
import { WaveSettingsButton } from '@/features/start-wave'
import { useNowPlayingView, usePlayer } from '@/entities/player'
import { formatDuration } from '@/shared/lib'
import { UiButton, UiCover } from '@/shared/ui'

defineProps<{ canStartWave: boolean, canTuneWave: boolean }>()

const player = usePlayer()
const view = useNowPlayingView()
const { current, duration, isPlaying, position, waveStartStatus } = player

// В очереди плеера уже учтено перемешивание. Пульт получает только текущий трек.
const upcoming = computed(() => {
  const start = player.index.value + 1
  return player.queue.value.slice(start, start + 3)
})

function play() {
  if (current.value) player.toggle()
  else player.startWave()
}
</script>

<template>
  <section class="listening" aria-labelledby="listening-title">
    <div class="listening__body">
      <div class="listening__track">
        <div v-if="current" class="listening__art" aria-hidden="true">
          <UiCover :src="current.coverUrl" :size="360" rounded="md" :fade="false" />
        </div>
        <div class="listening__detail">
          <p v-if="current" class="listening__source">
            {{ current.source === 'spotify' ? 'Spotify' : 'Яндекс Музыка' }}
          </p>
          <h1 id="listening-title" class="listening__title">{{ current?.title ?? 'Моя волна' }}</h1>
          <p v-if="current?.artists.length" class="listening__artist">{{ current.artists.join(', ') }}</p>
          <div v-if="current && duration > 0" class="listening__timing">
            <progress aria-label="Позиция воспроизведения" :value="position" :max="duration" />
            <div class="listening__times">
              <span>{{ formatDuration(position) }}</span>
              <span>{{ formatDuration(duration) }}</span>
            </div>
          </div>
          <div class="listening__actions">
            <UiButton variant="primary" :loading="!current && !!waveStartStatus" :disabled="!current && !canStartWave" @click="play">
              <template #icon>
                <Pause v-if="isPlaying" aria-hidden="true" />
                <Play v-else aria-hidden="true" />
              </template>
              {{ current ? (isPlaying ? 'Пауза' : 'Продолжить') : 'Включить Мою волну' }}
            </UiButton>
            <UiButton
              v-if="current && !current.coverUrl && canStartWave"
              :disabled="!!waveStartStatus"
              @click="player.startWave()"
            >
              Включить Мою волну
            </UiButton>
            <WaveSettingsButton v-if="canTuneWave" />
            <UiButton v-else-if="current?.coverUrl && canStartWave" :disabled="!!waveStartStatus" @click="player.startWave()">
              <template #icon><Radio aria-hidden="true" /></template>
              Сменить волну
            </UiButton>
          </div>
          <p v-if="waveStartStatus" class="listening__status" role="status">{{ waveStartStatus }}</p>
        </div>
      </div>

      <section class="listening__queue" aria-labelledby="listening-queue">
        <h2 id="listening-queue">Дальше</h2>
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
    border-radius: var(--radius-md);
    box-shadow: var(--shadow-lg);

    :deep(.ui-cover) {
      max-inline-size: 100%;
      max-block-size: 100%;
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

  &__timing {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-1);
    max-width: 23rem;
    margin-top: var(--space-5);

    progress {
      width: 100%;
      height: 4px;
      border: 0;
      border-radius: var(--radius-full);
      appearance: none;
      overflow: hidden;
      background: var(--c-surface-active);
      color: var(--c-accent);

      &::-webkit-progress-bar {
        background: var(--c-surface-active);
      }

      &::-webkit-progress-value {
        background: var(--c-accent);
      }

      &::-moz-progress-bar {
        background: var(--c-accent);
      }
    }
  }

  &__times {
    display: flex;
    justify-content: space-between;
    color: var(--listening-muted);
    font-size: var(--fs-xs);
    font-variant-numeric: tabular-nums;
  }

  &__actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    margin-top: var(--space-4);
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
    justify-items: start;
    gap: var(--space-3);
    padding: var(--space-4);
    border-radius: var(--radius-lg);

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
      gap: var(--space-2);
      padding: var(--space-3);
    }

    &__timing {
      margin-top: var(--space-3);
    }
  }
}
</style>
