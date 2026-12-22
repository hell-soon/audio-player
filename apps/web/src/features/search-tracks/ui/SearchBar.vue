<script setup lang="ts">
import { History, Search } from 'lucide-vue-next'
import { UiButton, UiInput, UiSegmented } from '@/shared/ui'
import { useTrackSearch, type SearchFilter } from '../model/search'

const { query, filter, schedule, run, recent, suggestions, suggest, remember, clearResults } = useTrackSearch()
const { user } = useUserSession()

// Подсказки под строкой поиска: сначала подходящие прошлые запросы, потом подсказки Яндекса
const typed = ref(false)
const input = ref<InstanceType<typeof UiInput> | null>(null)
const hintList = ref<HTMLUListElement | null>(null)
const hints = computed(() => {
  const q = query.value.trim().toLowerCase()
  if (!typed.value || q.length < 2 || filter.value === 'lyrics') return []
  const past = recent.value.filter(r => r.toLowerCase().startsWith(q) && r.toLowerCase() !== q).slice(0, 3).map(text => ({ text, past: true }))
  const fresh = suggestions.value.filter(s => !past.some(p => p.text.toLowerCase() === s.toLowerCase())).slice(0, 6).map(text => ({ text, past: false }))
  return [...past, ...fresh]
})

function pick(text: string) {
  typed.value = false
  query.value = text
  run()
  remember(text)
  input.value?.focus()
}
function onSubmit() {
  typed.value = false
  run()
  remember(query.value)
}
function onInput(text: string) {
  typed.value = true
  query.value = text
  if (filter.value !== 'lyrics') suggest()
}
function closeHints(event: KeyboardEvent) {
  if (!typed.value || event.isComposing) return
  event.preventDefault()
  event.stopPropagation()
  typed.value = false
  if (hintList.value?.contains(document.activeElement)) input.value?.focus()
}
function moveHint(event: KeyboardEvent, step: number) {
  const buttons = hintList.value?.querySelectorAll('button')
  if (!buttons?.length || event.isComposing) return
  event.preventDefault()
  const index = Array.from(buttons).findIndex(button => button === document.activeElement)
  const next = index === -1 && step < 0 ? buttons.length - 1 : index + step
  if (next < 0 || next >= buttons.length) input.value?.focus()
  else buttons[next]?.focus()
}
function onFocusOut(e: FocusEvent) {
  // Клик по подсказке внутри формы — не закрываем раньше времени
  if ((e.currentTarget as HTMLElement).contains(e.relatedTarget as Node)) return
  typed.value = false
}

const filters: { label: string, value: SearchFilter }[] = [
  { label: 'Все', value: 'all' },
  { label: 'Треки', value: 'tracks' },
  { label: 'Альбомы', value: 'albums' },
  { label: 'Исполнители', value: 'artists' },
  { label: 'По тексту', value: 'lyrics' },
]

const route = useRoute()
const review = computed(() => route.query.review === '1')
let mounted = false
let restoring = false
let reviewing = false

// При возврате сохраняем состояние конкретной записи истории, включая правки после /search?q=… .
function saveSearch() {
  if (review.value) return
  history.replaceState({ ...history.state, audioSearch: { query: query.value, filter: filter.value } }, '')
}

function prepareReview() {
  reviewing = true
  restoring = true
  clearResults()
  typed.value = false
  const suggestion = history.state?.audioSuggestion
  query.value = user.value?.id && suggestion?.userId === user.value.id && typeof suggestion.query === 'string'
    ? suggestion.query : ''
  filter.value = 'tracks'
  restoring = false
}

function endReview() {
  reviewing = false
  restoring = true
  clearResults()
  query.value = ''
  filter.value = 'all'
  restoring = false
}

onMounted(() => {
  if (review.value) {
    prepareReview()
    mounted = true
    return
  }
  const saved = history.state?.audioSearch as { query: string, filter: SearchFilter } | undefined
  const linkedQuery = route.query.q
  const restoredQuery = saved?.query ?? (typeof linkedQuery === 'string' ? linkedQuery : query.value)
  const restoredFilter = saved?.filter ?? filter.value
  if (restoredQuery !== query.value || restoredFilter !== filter.value) {
    query.value = restoredQuery
    filter.value = restoredFilter
    run()
  }
  mounted = true
  saveSearch()
})

watch(() => user.value?.id, () => {
  if (reviewing) prepareReview()
}, { flush: 'sync' })
watch(review, (active) => {
  if (!mounted) return
  if (active) prepareReview()
  else endReview()
})
onBeforeUnmount(() => {
  if (reviewing) endReview()
})
watch(query, () => {
  if (!restoring) schedule()
}, { flush: 'sync' })
watch([query, filter], () => {
  if (mounted) saveSearch()
}, { flush: 'sync' })
// Переключились на «По тексту» или обратно — результаты другого типа, ищем сразу
watch(filter, (f, prev) => {
  typed.value = false
  if (mounted && !restoring && (f === 'lyrics' || prev === 'lyrics')) run()
}, { flush: 'sync' })
</script>

<template>
  <form class="search-bar" role="search" @submit.prevent="onSubmit" @focusout="onFocusOut" @keydown.esc="closeHints">
    <UiInput
      ref="input"
      :model-value="query"
      type="search"
      :placeholder="filter === 'lyrics' ? 'Строчка из песни' : 'Треки, альбомы, исполнители'"
      aria-label="Поисковый запрос"
      autofocus
      clearable
      @update:model-value="onInput"
      @keydown.down="moveHint($event, 1)"
      @keydown.up="moveHint($event, -1)"
    >
      <template #icon>
        <Search />
      </template>
    </UiInput>
    <UiButton v-if="review" type="submit" variant="primary" :disabled="!query.trim()">Найти запись</UiButton>
    <UiSegmented v-model="filter" :options="filters" label="Что искать" />
    <ul v-if="hints.length" ref="hintList" class="search-bar__hints" aria-label="Подсказки" @keydown.down="moveHint($event, 1)" @keydown.up="moveHint($event, -1)">
      <li v-for="h in hints" :key="h.text">
        <button type="button" class="search-bar__hint" @mousedown.prevent @click="pick(h.text)">
          <component :is="h.past ? History : Search" class="search-bar__hint-icon" />
          <span>{{ h.text }}</span>
        </button>
      </li>
    </ul>
  </form>
</template>

<style lang="scss" scoped>
.search-bar {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--space-3);
  max-width: 640px;

  &__hints {
    @include glass(true);

    display: grid;
    grid-template-columns: minmax(0, 1fr);
    padding: var(--space-1);
    border-radius: var(--radius-md);
    list-style: none;
  }

  &__hint {
    @include reset-button;
    @include focus-ring;

    display: flex;
    align-items: center;
    gap: var(--space-3);
    width: 100%;
    min-height: 40px;
    padding: 0 var(--space-3);
    border-radius: var(--radius-sm);
    text-align: left;

    @include hover {
      background: var(--c-surface);
    }

    &:focus-visible {
      background: var(--c-surface);
    }

    span {
      @include truncate;
    }
  }

  &__hint-icon {
    flex: none;
    width: 16px;
    height: 16px;
    color: var(--c-text-subtle);
  }
}
</style>
