<script setup lang="ts">
import { ListStart, X } from 'lucide-vue-next'
import { usePlayer } from '@/entities/player'
import { pinLeaving, stableKeys } from '@/shared/lib'
import { UiCover, UiIconButton } from '@/shared/ui'

const player = usePlayer()
const preview = ref<HTMLElement | null>(null)
const keys = computed(() => stableKeys(player.queue.value))
const upcoming = computed(() => {
  const start = player.index.value + 1
  return player.queue.value.slice(start, start + 3).map((track, offset) => {
    const index = start + offset
    return { track, index, key: keys.value[index]! }
  })
})

type Row = (typeof upcoming.value)[number]

function act(row: Row, action: (index: number) => void) {
  if (player.controlling.value) return
  const entry = upcoming.value.find(item => item.key === row.key && item.track === row.track)
  if (entry) action(entry.index)
}

async function runQueueAction(event: MouseEvent, row: Row, action: (index: number) => void) {
  const trigger = event.currentTarget as HTMLButtonElement
  const hadFocus = document.activeElement === trigger
  act(row, action)
  await nextTick()
  // Перестановка строки в DOM может снять фокус с её кнопки.
  if (hadFocus && trigger.isConnected && !trigger.closest('[inert]') && document.activeElement === document.body) {
    trigger.focus({ preventScroll: true })
  }
}

function leaveRow(el: Element) {
  if (el.contains(document.activeElement)) preview.value?.focus({ preventScroll: true })
  if (el instanceof HTMLElement) el.inert = true
  pinLeaving(el)
}
</script>

<template>
  <div ref="preview" class="upcoming" :class="{ 'upcoming--empty': !upcoming.length }" tabindex="-1">
    <TransitionGroup tag="ol" name="upcoming-row" class="upcoming__list" @before-leave="leaveRow">
      <li
        v-for="row in upcoming"
        :key="row.key"
        class="upcoming__row"
      >
        <UiCover :src="row.track.coverUrl" :size="40" :fade="false" class="upcoming__cover" aria-hidden="true" />
        <component
          :is="player.controlling.value ? 'div' : 'button'"
          :type="player.controlling.value ? undefined : 'button'"
          class="upcoming__play"
          :aria-label="player.controlling.value ? undefined : `Слушать: ${[row.track.title, row.track.artists.join(', ')].filter(Boolean).join(' — ')}`"
          @click="act(row, player.playAt)"
        >
          <span>{{ row.track.title }}</span>
          <span v-if="row.track.artists.length">{{ row.track.artists.join(', ') }}</span>
        </component>
        <UiIconButton
          v-if="!player.controlling.value"
          :label="`Следующим: «${row.track.title}»`"
          size="sm"
          @click="runQueueAction($event, row, player.playNextAt)"
        >
          <ListStart aria-hidden="true" />
        </UiIconButton>
        <UiIconButton
          v-if="!player.controlling.value"
          :label="`Убрать из очереди: «${row.track.title}»`"
          size="sm"
          @click="runQueueAction($event, row, player.removeAt)"
        >
          <X aria-hidden="true" />
        </UiIconButton>
      </li>
    </TransitionGroup>
    <p v-if="!upcoming.length" class="upcoming__empty">
      {{ player.queueAvailable.value ? 'В очереди пока нет следующих треков' : 'Очередь пока недоступна' }}
    </p>
  </div>
</template>

<style lang="scss" scoped>
.upcoming {
  --cover-size: 40px;
  --row-padding-block: calc(var(--space-3) / 2);
  --row-height: calc(var(--cover-size) + 2 * var(--row-padding-block));

  display: grid;
  grid-template-columns: minmax(0, 1fr);
  width: 100%;
  min-block-size: calc(3 * var(--row-height) + 2 * var(--space-2));

  @include down(md) {
    &--empty {
      min-block-size: 0;
    }
  }

  &__list {
    position: relative;
    grid-area: 1 / 1;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    align-content: start;
    gap: var(--space-2);
    list-style: none;
  }

  &__row {
    position: relative;
    display: flex;
    align-items: center;
    gap: var(--space-1);
    min-block-size: var(--row-height);
    padding: var(--row-padding-block) var(--space-2);
    border-radius: var(--radius-md);

    &:focus-within {
      background: var(--c-surface-hover);
    }

    @include hover {
      background: var(--c-surface-hover);
    }
  }

  &__cover {
    position: absolute;
    inset-inline-start: var(--space-2);
    align-self: center;
    pointer-events: none;
  }

  &__play {
    @include reset-button;
    @include focus-ring;

    display: grid;
    grid-template-columns: minmax(0, 1fr);
    align-content: center;
    flex: 1;
    min-width: 0;
    min-block-size: var(--cover-size);
    padding-inline: calc(var(--cover-size) + var(--space-3)) var(--space-1);
    border-radius: var(--radius-sm);
    font-size: var(--fs-sm);
    text-align: start;

    span {
      @include truncate;
    }

    span + span {
      color: var(--listening-muted);
      font-size: var(--fs-xs);
    }
  }

  &__empty {
    grid-area: 1 / 1;
    color: var(--listening-muted);
    font-size: var(--fs-sm);
  }
}

@media (prefers-reduced-motion: no-preference) {
  .upcoming-row-move,
  .upcoming-row-enter-active,
  .upcoming-row-leave-active {
    transition: transform 0.24s var(--ease), opacity 0.2s var(--ease);
  }

  .upcoming-row-enter-from {
    opacity: 0;
    transform: translateY(var(--space-3));
  }

  .upcoming-row-leave-to {
    opacity: 0;
    transform: translateY(calc(-1 * var(--space-2)));
  }
}
</style>
