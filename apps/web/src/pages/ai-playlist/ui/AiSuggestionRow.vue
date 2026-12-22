<script setup lang="ts">
import { Search } from 'lucide-vue-next'
import { AI_PLAYLIST_LANGUAGES } from '#shared/types/ai-playlist'
import { UiButton } from '@/shared/ui'
import { isReviewedLanguage } from '../model/draft'
import type { DraftSong, ReviewedLanguage, Review } from '../model/draft'

const props = defineProps<{ item: DraftSong, userId: string, canReplace: boolean }>()
const emit = defineEmits<{ review: [value: Review], replace: [], keep: [] }>()
const language = ref<ReviewedLanguage | ''>('')

const song = computed(() => props.item.song)
const review = computed(() => props.item.review)
const languageLabel = computed(() => {
  if (review.value.status !== 'verified') return 'Язык не подтверждён'
  const code = review.value.language
  return code === 'instrumental' ? 'Без вокала' : AI_PLAYLIST_LANGUAGES[code]
})

function verify() {
  if (isReviewedLanguage(language.value)) emit('review', { status: 'verified', language: language.value })
}
</script>

<template>
  <li class="suggestion">
    <div class="suggestion__song selectable">
      <strong>{{ song.title }}</strong>
      <span>{{ song.artist }}</span>
      <small>{{ languageLabel }}</small>
    </div>
    <div class="suggestion__actions">
      <UiButton
        size="sm"
        :to="{ path: '/search', query: { review: '1' }, state: { audioSuggestion: { userId, query: `${song.artist} — ${song.title}` } } }"
        :aria-label="`Найти «${song.title}» в поиске`"
      >
        <template #icon><Search aria-hidden="true" /></template>
        В поиск
      </UiButton>
      <UiButton
        v-if="review.status !== 'verified'"
        size="sm"
        variant="ghost"
        :disabled="!canReplace || item.keep"
        :aria-label="`Заменить «${song.title}»`"
        @click="emit('replace')"
      >Заменить</UiButton>
    </div>
    <details v-if="review.status === 'pending'" class="suggestion__review">
      <summary>Отметить результат проверки</summary>
      <form class="suggestion__mark" @submit.prevent="verify">
        <UiButton size="sm" :aria-pressed="!!item.keep" @click="emit('keep')">Оставить при уточнении</UiButton>
        <select v-model="language" :aria-label="`Проверенный язык песни «${song.title}»`" required>
          <option value="" disabled>Выберите проверенный язык</option>
          <option v-for="(label, code) in AI_PLAYLIST_LANGUAGES" :key="code" :value="code">{{ label }}</option>
          <option value="instrumental">Без вокала</option>
        </select>
        <UiButton size="sm" type="submit" :disabled="!language">Я проверил песню и язык</UiButton>
        <UiButton size="sm" @click="emit('review', { status: 'unsuitable' })">Не подходит</UiButton>
        <UiButton size="sm" @click="emit('review', { status: 'rejected' })">Отклонить</UiButton>
      </form>
    </details>
    <UiButton v-else class="suggestion__review suggestion__reset" size="sm" variant="ghost" @click="emit('review', { status: 'pending' })">
      Снять отметку
    </UiButton>
  </li>
</template>

<style lang="scss" scoped>
.suggestion {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: start;
  gap: var(--space-2) var(--space-3);
  padding-block: var(--space-2);
  border-bottom: 1px solid var(--c-glass-border);

  &__song {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    overflow-wrap: anywhere;
    line-height: 1.3;

    span, small {
      color: var(--c-text-muted);
      font-size: var(--fs-sm);
    }
  }

  &__actions, &__mark {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }

  &__review {
    grid-column: 1 / -1;

    summary {
      @include focus-ring;
      min-height: 32px;
      color: var(--c-text-muted);
      font-size: var(--fs-sm);
      cursor: pointer;
    }
  }

  &__mark select {
    @include focus-ring;
    max-width: 100%;
    min-height: 32px;
    padding-inline: var(--space-2);
    border: 1px solid var(--c-glass-border);
    border-radius: var(--radius-md);
    background: var(--c-surface);
    color: var(--c-text);
  }

  &__reset {
    justify-self: start;
  }

  @include down(sm) {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
