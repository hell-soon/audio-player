<script setup lang="ts">
import { Ellipsis } from 'lucide-vue-next'
import { usePlayer } from '@/entities/player'
import { pinLeaving, stableKeys } from '@/shared/lib'
import { UiCover, UiIconButton } from '@/shared/ui'

const player = usePlayer()
const preview = ref<HTMLElement | null>(null)
const openMenu = ref<string | null>(null)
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
  // Между открытием меню и нажатием плеер мог уже перейти к следующему треку.
  const entry = upcoming.value.find(item => item.key === row.key && item.track === row.track)
  if (entry) action(entry.index)
}

function toggleMenu(event: MouseEvent, key: string) {
  if (event.currentTarget instanceof HTMLElement) event.currentTarget.focus({ preventScroll: true })
  openMenu.value = openMenu.value === key ? null : key
}

function closeMenu(row: Element | null) {
  openMenu.value = null
  const trigger = row?.querySelector<HTMLButtonElement>('[aria-expanded]')
  trigger?.focus({ preventScroll: true })
  return trigger
}

function leaveMenu(event: FocusEvent, key: string) {
  if (openMenu.value !== key) return
  if (event.currentTarget instanceof Element && !event.currentTarget.contains(event.relatedTarget as Node | null)) {
    openMenu.value = null
  }
}

function escapeMenu(event: KeyboardEvent, key: string) {
  if (openMenu.value !== key) return
  event.stopPropagation()
  closeMenu(event.currentTarget as Element)
}

async function runMenuAction(event: MouseEvent, row: Row, action: (index: number) => void) {
  const trigger = closeMenu((event.currentTarget as Element).closest('li'))
  act(row, action)
  await nextTick()
  // Перестановка строки в DOM может снять фокус с её кнопки.
  if (trigger?.isConnected && !trigger.closest('[inert]') && document.activeElement === document.body) {
    trigger.focus({ preventScroll: true })
  }
}

function leaveRow(el: Element) {
  if (el.contains(document.activeElement)) preview.value?.focus({ preventScroll: true })
  if (el instanceof HTMLElement) el.inert = true
  pinLeaving(el)
}

watch(upcoming, (rows, previous) => {
  if (!openMenu.value) return
  const openTrack = previous.find(row => row.key === openMenu.value)?.track
  if (!rows.some(row => row.key === openMenu.value && row.track === openTrack)) openMenu.value = null
})
</script>

<template>
  <div ref="preview" class="upcoming" :class="{ 'upcoming--empty': !upcoming.length }" tabindex="-1">
    <TransitionGroup tag="ol" name="upcoming-row" class="upcoming__list" @before-leave="leaveRow">
      <li
        v-for="row in upcoming"
        :key="row.key"
        class="upcoming__row"
        @focusout="leaveMenu($event, row.key)"
        @keydown.esc="escapeMenu($event, row.key)"
      >
        <UiCover :src="row.track.coverUrl" :size="40" :fade="false" class="upcoming__cover" aria-hidden="true" />
        <button
          type="button"
          class="upcoming__play"
          :aria-label="`Слушать: ${[row.track.title, row.track.artists.join(', ')].filter(Boolean).join(' — ')}`"
          @click="act(row, player.playAt)"
        >
          <span>{{ row.track.title }}</span>
          <span v-if="row.track.artists.length">{{ row.track.artists.join(', ') }}</span>
        </button>
        <UiIconButton
          :label="`Действия с треком «${row.track.title}»`"
          :aria-expanded="openMenu === row.key"
          size="sm"
          @click="toggleMenu($event, row.key)"
        >
          <Ellipsis aria-hidden="true" />
        </UiIconButton>
        <div v-if="openMenu === row.key" class="upcoming__menu">
          <button
            type="button"
            :disabled="row.index === player.index.value + 1"
            @click="runMenuAction($event, row, player.playNextAt)"
          >
            Следующим
          </button>
          <button type="button" @click="runMenuAction($event, row, player.removeAt)">
            Убрать из очереди
          </button>
        </div>
      </li>
    </TransitionGroup>
    <p v-if="!upcoming.length" class="upcoming__empty">
      {{ player.controlling.value ? 'Очередь недоступна на этом устройстве' : 'В очереди пока нет следующих треков' }}
    </p>
  </div>
</template>

<style lang="scss" scoped>
.upcoming {
  --row-height: 40px;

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
  }

  &__cover {
    position: absolute;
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
    min-block-size: var(--row-height);
    padding-inline: calc(var(--row-height) + var(--space-3)) var(--space-1);
    border-radius: var(--radius-sm);
    font-size: var(--fs-sm);
    text-align: start;

    @include hover {
      background: var(--c-surface-hover);
    }

    span {
      @include truncate;
    }

    span + span {
      color: var(--listening-muted);
      font-size: var(--fs-xs);
    }
  }

  &__menu {
    @include glass(true);

    position: absolute;
    z-index: 1;
    inset-block-end: 100%;
    inset-inline-end: 0;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    padding: var(--space-1);
    border-radius: var(--radius-md);
    box-shadow: var(--shadow-lg);

    button {
      @include reset-button;
      @include focus-ring;

      min-height: 36px;
      padding-inline: var(--space-3);
      border-radius: var(--radius-sm);
      font-size: var(--fs-sm);
      text-align: start;

      @include hover {
        &:not(:disabled) {
          background: var(--c-surface-hover);
        }
      }

      &:disabled {
        color: var(--c-text-muted);
        cursor: default;
      }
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
