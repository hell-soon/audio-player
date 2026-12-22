<script setup lang="ts">
import { useNowPlayingView, usePlayer } from '@/entities/player'
import { TrackVideo } from '@/entities/track'
import { coverOfSize, stableKeys, useTilt } from '@/shared/lib'
import { UiCover } from '@/shared/ui'

defineProps<{ coverIsSource: boolean }>()

const { current, queue, index, isPlaying, playedQueueIndexes } = usePlayer()
const view = useNowPlayingView()
const art = ref<HTMLElement | null>(null)
useTilt(art)

type Slot = 'current' | 'next' | 'later' | 'previous' | 'earlier'
const keys = computed(() => stableKeys(queue.value))
const covers = computed(() => {
  const track = current.value
  if (!track) return []

  const at = index.value
  const cards: { track: Track, key: string, slot: Slot }[] = [
    { track, key: keys.value[at] ?? `remote:${track.uid}`, slot: 'current' },
  ]
  if (at < 0) return cards

  function entryAt(i: number, slot: Slot) {
    const entry = queue.value[i]
    const key = keys.value[i]
    if (entry && key) return { track: entry, key, slot }
  }

  const next = entryAt(at + 1, 'next')
  const later = entryAt(at + 2, 'later')
  if (next) cards.push(next)
  if (later) cards.push(later)

  // Сохраняем порядок элементов в DOM при смене слотов, чтобы переходы не прерывались.
  const previousSlots = ['previous', 'earlier'] as const
  let found = 0
  for (let i = at - 1; i >= 0 && found < previousSlots.length; i--) {
    if (!playedQueueIndexes.has(i)) continue
    const entry = entryAt(i, previousSlots[found]!)
    if (entry) {
      cards.unshift(entry)
      found++
    }
  }
  return cards
})

function releaseCoverSource(card: Element) {
  // Уходящая обложка ещё в DOM, но имя View Transition уже принадлежит новой.
  card.querySelector('.np-cover-source')?.classList.remove('np-cover-source')
}
</script>

<template>
  <div ref="art" class="cover-stack" aria-hidden="true">
    <TransitionGroup name="cover-stack" @before-leave="releaseCoverSource">
      <div v-for="card in covers" :key="card.key" class="cover-stack__card" :data-slot="card.slot">
        <div class="cover-stack__tilt">
          <img
            v-if="card.slot === 'current' && card.track.coverUrl"
            :src="coverOfSize(card.track.coverUrl, 100)"
            class="cover-stack__glow"
            alt=""
          >
          <div class="cover-stack__frame" :class="{ 'np-cover-source': card.slot === 'current' && coverIsSource }">
            <UiCover :src="card.track.coverUrl" :size="360" rounded="md" :fade="false" />
            <TrackVideo v-if="card.slot === 'current' && !view.open.value" :track="card.track" :playing="isPlaying" />
            <span v-if="card.slot === 'current' && card.track.coverUrl" class="cover-stack__glare" />
          </div>
        </div>
      </div>
    </TransitionGroup>
  </div>
</template>

<style lang="scss" scoped>
.cover-stack {
  position: relative;
  justify-self: center;
  width: min(100%, 360px, 49cqh);
  aspect-ratio: 1 / 1.76;
  isolation: isolate;
  overflow-anchor: none;

  &__card {
    position: absolute;
    inset: 50% auto auto 50%;
    z-index: 3;
    // Размер области карусели сохраняет положение текста и управления.
    width: min(100%, 39cqh);
    aspect-ratio: 1;
    transform: translate(
      calc(-50% + var(--cover-x, 0%)),
      calc(-50% + var(--cover-y, 0%))
    ) scale(var(--cover-scale, 1));
    opacity: 1;
    perspective: 1100px;
    transition: transform 0.42s var(--ease), opacity 0.42s var(--ease);

    &[data-slot='next'] {
      --cover-x: -17%;
      --cover-y: -74%;
      --cover-scale: 0.33;
      z-index: 2;
    }

    &[data-slot='later'] {
      --cover-x: -24%;
      --cover-y: -98%;
      --cover-scale: 0.25;
      z-index: 1;
    }

    &[data-slot='previous'] {
      --cover-y: 71%;
      --cover-scale: 0.30;
      z-index: 2;
    }

    &[data-slot='earlier'] {
      --cover-y: 102%;
      --cover-scale: 0.23;
      z-index: 1;
    }

    @container (max-height: 620px) or (max-width: 360px) or ((min-width: 768px) and (max-height: 720px)) {
      &[data-slot='later'],
      &[data-slot='earlier'] {
        display: none;
      }
    }
  }

  &__tilt,
  &__frame {
    height: 100%;
  }

  &__frame {
    position: relative;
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
    &__card[data-slot='current'] &__tilt {
      @include cover-tilt;
    }

    &:hover &__card[data-slot='current'] &__tilt {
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
      border-radius: inherit;
    }
  }

  @include down(md) {
    // Выступ за край активной обложки: модуль сдвига + половина масштаба − 0.5.
    --cover-overhang-top: 0;
    --cover-overhang-bottom: 0;
    --cover-height-factor: calc(1 + var(--cover-overhang-top) + var(--cover-overhang-bottom));

    width: min(100%, clamp(168px, 56cqw, 245px), 38cqh);
    aspect-ratio: 1;

    &:has(> [data-slot='next']:not(.cover-stack-leave-active)) {
      --cover-overhang-top: 0.405;
    }

    &:has(> [data-slot='previous']:not(.cover-stack-leave-active)) {
      --cover-overhang-bottom: 0.36;
    }

    @container (width > 400px) and (height > 740px) {
      &:has(> [data-slot='later']:not(.cover-stack-leave-active)) {
        --cover-overhang-top: 0.605;
      }

      &:has(> [data-slot='earlier']:not(.cover-stack-leave-active)) {
        --cover-overhang-bottom: 0.635;
      }
    }

    &__card {
      // Весь набор вписывается в квадрат. При смене слотов управление остаётся на месте.
      inset-block-start: calc(
        50% + 50% * (var(--cover-overhang-top) - var(--cover-overhang-bottom)) / var(--cover-height-factor)
      );
      width: calc(100% / var(--cover-height-factor));
      transition-property: transform, opacity, inset-block-start, width;

      @container (max-width: 400px) or (max-height: 740px) {
        &[data-slot='later'],
        &[data-slot='earlier'] {
          display: none;
        }
      }
    }
  }
}

// Сдвиг задают слоты. TransitionGroup нужен для появления и ухода крайних обложек.
.cover-stack-move {
  transition: none;
}

.cover-stack-enter-from,
.cover-stack-leave-to {
  opacity: 0;
}

@media (prefers-reduced-motion: reduce) {
  .cover-stack__card {
    transition: none;
  }
}
</style>
