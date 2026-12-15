<script setup lang="ts">
import { CarFront, ChevronDown, Copy, Headphones, Layers, ListMusic, Shuffle, Sparkles, X } from 'lucide-vue-next'
import { AI_PLAYLIST_CONSENT, AI_PLAYLIST_LANGUAGES, AI_PLAYLIST_TEXT_LIMIT } from '#shared/types/ai-playlist'
import type { AiPlaylistRequest, AiPlaylistSuggestion, AiPlaylistSuggestions } from '#shared/types/ai-playlist'
import { UiButton, UiIconButton, UiInput, UiSkeleton, UiTextarea } from '@/shared/ui'
import { aiPlaylistTastesKey, emptyAiPlaylistTastes, readAiPlaylistTastes } from '../model/tastes'

const endpoint = '/api/ai-playlist/suggestions'
const unavailable = 'Подбор ИИ доступен участникам закрытого превью.'
const ideas = [
  { icon: Headphones, label: 'Ночь в стиле артиста', prompt: 'Музыка для ночной прогулки в стиле ' },
  { icon: CarFront, label: 'Для долгой поездки', prompt: 'Музыка для долгой поездки: плавное начало и больше ритма к середине' },
  { icon: Sparkles, label: 'В любимом жанре', prompt: 'Хочу открыть новые треки в жанре ' },
  { icon: Shuffle, label: 'Удиви меня', prompt: 'Удиви меня: собери плейлист с неожиданными сочетаниями жанров' },
]

type PreviewState =
  | { status: 'empty' | 'loading' }
  | { status: 'error', message: string }
  | { status: 'ready', result: AiPlaylistSuggestions }

const { user } = useUserSession()
const form = ref<HTMLFormElement>()
const previewHeading = ref<HTMLHeadingElement>()
const request = reactive<Omit<AiPlaylistRequest, 'tastes'>>({ prompt: '', count: 30, familiarity: 'new', onlyArtist: '' })
const tastes = ref(emptyAiPlaylistTastes())
const consent = ref(false)
const access = ref<'checking' | 'available' | 'closed' | 'error'>('checking')
const state = shallowRef<PreviewState>({ status: 'empty' })
const copyStatus = ref('')
let storageKey: string | undefined
let generation: AbortController | undefined

const busy = computed(() => state.value.status === 'loading')
const result = computed(() => state.value.status === 'ready' ? state.value.result : undefined)
const canGenerate = computed(() => access.value === 'available' && consent.value && Boolean(request.prompt.trim()) && !busy.value)

watch([request, tastes], () => { consent.value = false }, { deep: true, flush: 'sync' })
watch(tastes, (value) => {
  if (!storageKey) return
  try {
    localStorage.setItem(storageKey, JSON.stringify(value))
  }
  catch {
    // Поля остаются доступны на странице, даже если браузер запретил хранилище.
  }
}, { deep: true, flush: 'sync' })

onMounted(() => {
  watch(() => user.value?.id, async (id, _previous, onCleanup) => {
    generation?.abort()
    generation = undefined
    consent.value = false
    state.value = { status: 'empty' }
    copyStatus.value = ''
    Object.assign(request, { prompt: '', count: 30, familiarity: 'new', onlyArtist: '' })

    storageKey = undefined
    const key = id ? aiPlaylistTastesKey(id) : undefined
    try {
      tastes.value = readAiPlaylistTastes(key ? localStorage.getItem(key) : null)
      storageKey = key
    }
    catch {
      tastes.value = emptyAiPlaylistTastes()
    }

    access.value = id ? 'checking' : 'closed'
    if (!id) return
    const controller = new AbortController()
    onCleanup(() => controller.abort())
    try {
      const { available } = await $fetch<{ available: boolean }>(endpoint, { signal: controller.signal })
      if (!controller.signal.aborted) access.value = available ? 'available' : 'closed'
    }
    catch {
      if (!controller.signal.aborted) access.value = 'error'
    }
  }, { immediate: true, flush: 'sync' })
})

onBeforeUnmount(() => generation?.abort())

function fillPrompt(prompt: string) {
  request.prompt = prompt
  form.value?.querySelector('textarea')?.focus()
}

async function assemble() {
  if (!canGenerate.value) return
  const body = { ...request, tastes: { ...tastes.value, languages: [...tastes.value.languages] }, consent: AI_PLAYLIST_CONSENT }
  const controller = new AbortController()
  generation = controller
  consent.value = false
  copyStatus.value = ''
  state.value = { status: 'loading' }
  try {
    const response = await $fetch<AiPlaylistSuggestions>(endpoint, { method: 'POST', body, signal: controller.signal, retry: 0 })
    if (controller.signal.aborted) return
    state.value = { status: 'ready', result: response }
    await nextTick()
    const heading = previewHeading.value
    if (!controller.signal.aborted && heading && heading.getBoundingClientRect().top >= window.innerHeight) {
      heading.scrollIntoView({ block: 'center' })
    }
  }
  catch (error) {
    if (controller.signal.aborted) return
    const status = (error as { statusCode?: number }).statusCode
    const message = status === 429
      ? 'Лимит генерации исчерпан. Попробуйте позже.'
      : status === 400
        ? 'Проверьте музыкальные пожелания. Уберите ссылки, контакты и личные данные.'
        : 'Не удалось получить предложения. Попробуйте позже.'
    if (status === 403 || status === 401) access.value = 'closed'
    state.value = { status: 'error', message }
  }
  finally {
    if (generation === controller) generation = undefined
  }
}

function removeSuggestion(suggestion: AiPlaylistSuggestion) {
  if (!result.value) return
  state.value = { status: 'ready', result: { ...result.value, suggestions: result.value.suggestions.filter(item => item !== suggestion) } }
  copyStatus.value = ''
}

async function copySuggestions(items: AiPlaylistSuggestion[]) {
  const id = user.value?.id
  const current = result.value
  try {
    await navigator.clipboard.writeText(items.map(item => `${item.artist} — ${item.title}`).join('\n'))
    if (id === user.value?.id && result.value === current) copyStatus.value = items.length === 1 ? 'Поисковый запрос скопирован' : 'Список скопирован'
  }
  catch {
    if (id === user.value?.id && result.value === current) copyStatus.value = 'Не удалось скопировать. Выделите название и исполнителя вручную.'
  }
}
</script>

<template>
  <div class="ai-playlist">
    <nav class="ai-playlist__breadcrumb" aria-label="Хлебные крошки">
      <NuxtLink to="/library">Библиотека</NuxtLink>
      <span aria-hidden="true">/</span>
      <span aria-current="page">ИИ-плейлист</span>
    </nav>

    <div class="ai-playlist__columns">
      <div class="ai-playlist__request">
        <h1><Sparkles aria-hidden="true" /> Собрать с ИИ</h1>
        <section class="ai-playlist__panel ai-playlist__form-panel">
          <form ref="form" class="ai-playlist__form" @submit.prevent="assemble">
            <h2>Какую музыку хочется?</h2>
            <UiTextarea
              v-model="request.prompt"
              aria-label="Какую музыку хочется?"
              :maxlength="AI_PLAYLIST_TEXT_LIMIT.prompt"
              placeholder="Например, спокойная электроника для ночной прогулки"
              :rows="3"
            />
            <div class="ai-playlist__options">
              <label class="ai-playlist__select">
                <Layers aria-hidden="true" />
                <select v-model="request.count" aria-label="Количество треков">
                  <option :value="20">20 треков</option>
                  <option :value="30">30 треков</option>
                  <option :value="50">50 треков</option>
                </select>
                <ChevronDown aria-hidden="true" />
              </label>
              <label class="ai-playlist__select ai-playlist__select--accent">
                <Sparkles aria-hidden="true" />
                <select v-model="request.familiarity" aria-label="Соотношение нового и знакомого">
                  <option value="new">Больше нового</option>
                  <option value="balanced">Баланс</option>
                  <option value="familiar">Больше знакомого</option>
                </select>
                <ChevronDown aria-hidden="true" />
              </label>
            </div>
            <details class="ai-playlist__tastes">
              <summary>Музыкальные предпочтения</summary>
              <div class="ai-playlist__preferences">
                <p class="ai-playlist__note">Введённые здесь вкусы сохраняются в этом браузере для вашего аккаунта.</p>
                <UiInput v-model="tastes.genres" aria-label="Любимые жанры" placeholder="Любимые жанры" :maxlength="AI_PLAYLIST_TEXT_LIMIT.tastes" />
                <UiInput v-model="tastes.references" aria-label="Любимые исполнители и референсы" placeholder="Исполнители и референсы" :maxlength="AI_PLAYLIST_TEXT_LIMIT.tastes" />
                <fieldset class="ai-playlist__languages">
                  <legend>Разрешённые языки вокала</legend>
                  <p class="ai-playlist__note">Без отметок подойдут любые языки.</p>
                  <div class="ai-playlist__language-options">
                    <label v-for="(label, code) in AI_PLAYLIST_LANGUAGES" :key="code" class="ai-playlist__check">
                      <input v-model="tastes.languages" type="checkbox" :value="code"> {{ label }}
                    </label>
                  </div>
                </fieldset>
                <label class="ai-playlist__select">
                  <ListMusic aria-hidden="true" />
                  <select v-model="tastes.instrumental" aria-label="Инструментальная музыка">
                    <option value="allow">Инструментальная допустима</option>
                    <option value="only">Только инструментальная</option>
                    <option value="exclude">Только с вокалом</option>
                  </select>
                  <ChevronDown aria-hidden="true" />
                </label>
                <UiInput v-model="request.onlyArtist" aria-label="Только этот исполнитель" placeholder="Только этот исполнитель (необязательно)" :maxlength="AI_PLAYLIST_TEXT_LIMIT.artist" />
              </div>
            </details>
            <template v-if="access === 'available'">
              <p id="ai-consent-details" class="ai-playlist__note">
                Google Gemini получит запрос, размер списка, режим новизны и вкусы из этой формы.
                На бесплатном тарифе Google может использовать запросы для улучшения продукта.
                Вводите только музыкальные пожелания. Не добавляйте личные данные, секреты и данные из музыкальных сервисов.
              </p>
              <label class="ai-playlist__check">
                <input v-model="consent" type="checkbox" aria-describedby="ai-consent-details" :disabled="busy">
                Согласен отправить эти пожелания Google Gemini
              </label>
            </template>
            <UiButton class="ai-playlist__primary" variant="primary" size="lg" type="submit" :loading="busy" :disabled="!canGenerate" block>
              Собрать плейлист
            </UiButton>
            <p v-if="access === 'closed'" class="ai-playlist__note">{{ unavailable }}</p>
            <p v-if="access === 'error'" class="ai-playlist__note" role="alert">Не удалось проверить доступ к превью. Обновите страницу.</p>
            <p v-if="state.status === 'error'" class="ai-playlist__note ai-playlist__error" role="alert">{{ state.message }}</p>
          </form>

          <div class="ai-playlist__ideas">
            <h2>Попробуй идею</h2>
            <div class="ai-playlist__ideas-grid">
              <UiButton v-for="idea in ideas" :key="idea.label" size="sm" @click="fillPrompt(idea.prompt)">
                <template #icon><component :is="idea.icon" aria-hidden="true" /></template>
                {{ idea.label }}
              </UiButton>
            </div>
          </div>
        </section>
      </div>

      <section class="ai-playlist__panel ai-playlist__preview" aria-labelledby="ai-preview-title" :aria-busy="busy">
        <header class="ai-playlist__preview-head">
          <div class="ai-playlist__art" aria-hidden="true"><ListMusic /></div>
          <div class="ai-playlist__summary">
            <h2 id="ai-preview-title" ref="previewHeading">{{ result?.title ?? 'Черновик плейлиста' }}</h2>
            <p>Предложения ИИ · требуют проверки</p>
            <p v-if="result">{{ result.description }}</p>
            <p v-if="busy" role="status">Собираем предложения…</p>
          </div>
        </header>

        <ul v-if="result?.suggestions.length" class="ai-playlist__tracks" aria-label="Предложения ИИ">
          <li v-for="item in result.suggestions" :key="JSON.stringify([item.artist, item.title])" class="ai-playlist__track">
            <span class="ai-playlist__track-text selectable">
              <strong>{{ item.title }}</strong>
              <span>{{ item.artist }}</span>
              <small>Язык не подтверждён</small>
            </span>
            <UiIconButton size="sm" :label="`Скопировать запрос «${item.title}»`" @click="copySuggestions([item])">
              <Copy aria-hidden="true" />
            </UiIconButton>
            <UiIconButton size="sm" :label="`Убрать «${item.title}»`" @click="removeSuggestion(item)">
              <X aria-hidden="true" />
            </UiIconButton>
          </li>
        </ul>
        <div v-else-if="busy" class="ai-playlist__loading" aria-hidden="true">
          <UiSkeleton v-for="row in 6" :key="row" height="48px" />
        </div>
        <p v-else class="ai-playlist__empty">
          {{ result ? 'В списке нет предложений. Можно уточнить пожелания и попробовать ещё раз.' : 'Здесь появятся названия песен и исполнители для ручной проверки.' }}
        </p>

        <template v-if="result?.suggestions.length">
          <p class="ai-playlist__note">Скопируйте запрос и вручную найдите запись в обычном поиске. Проверьте язык и наличие вокала.</p>
          <p v-if="copyStatus" class="ai-playlist__note" role="status">{{ copyStatus }}</p>
          <footer class="ai-playlist__actions">
            <UiButton class="ai-playlist__action" @click="copySuggestions(result.suggestions)">Скопировать список</UiButton>
            <UiButton class="ai-playlist__action" variant="primary" to="/search">Открыть поиск</UiButton>
          </footer>
        </template>
      </section>
    </div>
  </div>
</template>

<style lang="scss" scoped>
.ai-playlist {
  --panel-padding: var(--space-5);

  &__breadcrumb {
    display: flex;
    gap: var(--space-3);
    margin-bottom: var(--space-5);
    color: var(--c-text-muted);
    font-size: var(--fs-md);

    a {
      @include focus-ring;
      @include hover {
        color: var(--c-text);
        text-decoration: underline;
      }
    }
  }

  &__columns {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-4);

    @include up(lg) {
      grid-template-columns: minmax(0, 0.9fr) minmax(0, 1.7fr);
    }
  }

  &__request {
    display: flex;
    flex-direction: column;
    gap: var(--space-5);

    h1 {
      display: flex;
      align-items: center;
      gap: var(--space-4);
      margin: 0;
      padding-inline: var(--panel-padding);
      font-size: clamp(var(--fs-2xl), 3vw, 2.5rem);
      line-height: 1.15;
    }

    h1 svg {
      width: 1em;
      height: 1em;
      flex: none;
      color: var(--c-accent);
    }
  }

  &__panel {
    @include glass;

    min-width: 0;
    padding: var(--panel-padding);
    border-radius: var(--radius-lg);
  }

  &__form-panel {
    flex: 1;

    h2 {
      margin: 0;
      font-size: var(--fs-xl);
      line-height: 1.2;
    }
  }

  &__form {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-4);

    :deep(textarea) {
      min-height: 128px;
      border-color: var(--c-glass-border);
      font-size: var(--fs-lg);

      &:focus {
        border-color: var(--c-accent);
      }
    }
  }

  &__options {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }

  &__select {
    position: relative;
    display: flex;
    flex: 1 1 auto;
    align-items: center;
    min-width: 0;
    min-height: 44px;
    color: var(--c-text);

    > svg {
      position: absolute;
      inset-inline-start: var(--space-3);
      width: 1em;
      height: 1em;
      pointer-events: none;

      &:last-child {
        inset-inline: auto var(--space-3);
      }
    }

    select {
      @include focus-ring;

      width: 100%;
      height: 100%;
      min-height: inherit;
      padding: var(--space-2) var(--space-6);
      border: 1px solid var(--c-glass-border);
      border-radius: var(--radius-full);
      appearance: none;
      background: var(--c-surface);
      color: inherit;
      font-size: var(--fs-md);
      cursor: pointer;
    }

    &--accent {
      color: var(--c-accent);

      select {
        border-color: var(--c-accent);
        background: var(--c-accent-soft);
      }

      option {
        background: var(--c-bg-elevated);
        color: var(--c-text);
      }
    }
  }

  &__primary {
    border-radius: var(--radius-md);
  }

  &__ideas {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-4);
    margin-top: var(--space-5);
    padding-top: var(--space-5);
    border-top: 1px solid var(--c-glass-border);
  }

  &__ideas-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--space-2);

    .ui-button {
      justify-content: flex-start;
      height: auto;
      min-height: 46px;
      padding-block: var(--space-2);
      border: 1px solid var(--c-glass-border);
      border-radius: var(--radius-md);
      text-align: start;
      white-space: normal;
    }
  }

  &__preview {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }

  &__preview-head {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-5);

    @include up(sm) {
      grid-template-columns: minmax(0, 28%) minmax(0, 1fr);
    }
  }

  &__art {
    display: grid;
    place-items: center;
    align-self: start;
    width: 100%;
    max-width: 280px;
    aspect-ratio: 1;
    overflow: hidden;
    border-radius: var(--radius-md);
    background: linear-gradient(145deg, var(--c-accent-soft), var(--c-surface));
    color: var(--c-accent);

    > svg {
      width: 35%;
      height: 35%;
    }

  }

  &__summary {
    min-width: 0;
    padding-top: var(--space-2);

    h2 {
      margin: 0;
      overflow-wrap: anywhere;
      font-size: clamp(var(--fs-xl), 2.5vw, 2.5rem);
      line-height: 1.15;
    }

    p {
      margin: var(--space-2) 0 0;
      color: var(--c-text-muted);
    }
  }

  &__tastes {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-2);

    summary {
      @include focus-ring;
      cursor: pointer;
    }
  }

  &__preferences {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-2);
    margin-top: var(--space-2);
  }

  &__languages {
    min-width: 0;
    margin: 0;
    padding: var(--space-2);
    border: 1px solid var(--c-glass-border);
    border-radius: var(--radius-md);
  }

  &__language-options {
    display: flex;
    flex-wrap: wrap;
    gap: 0 var(--space-3);
  }

  &__check {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    min-height: 32px;
    cursor: pointer;

    input {
      @include focus-ring;
      margin: 0;
      accent-color: var(--c-accent);
    }
  }

  &__tracks {
    max-height: 336px;
    overflow: auto;
    overscroll-behavior-y: contain;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  &__track {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto auto;
    align-items: center;
    gap: var(--space-3);
    min-height: 56px;
    padding: var(--space-2);
    border-bottom: 1px solid var(--c-glass-border);

    @include hover {
      background: var(--c-surface);
    }
  }

  &__track-text {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    line-height: 1.3;

    > * {
      overflow-wrap: anywhere;
    }

    span, small {
      color: var(--c-text-muted);
      font-size: var(--fs-sm);
    }
  }

  &__loading {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-2);
  }

  &__empty {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    align-content: center;
    flex: 1;
    min-height: 148px;
    margin: 0;
    padding: var(--space-4);
    border: 1px dashed var(--c-glass-border);
    border-radius: var(--radius-md);
    color: var(--c-text-muted);
    text-align: center;
  }

  &__note {
    margin: 0;
    color: var(--c-text-muted);
    font-size: var(--fs-sm);
  }

  &__error {
    color: var(--c-danger);
  }

  &__actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: var(--space-2);
    padding-top: var(--space-3);
  }

  &__action {
    border-radius: var(--radius-md);
  }

  @include down(md) {
    --panel-padding: var(--space-4);

    &__preview-head {
      gap: var(--space-4);
    }

    &__art {
      max-width: 180px;
    }

    &__track {
      gap: var(--space-1);
      padding-inline: 0;
    }

    &__actions .ui-button {
      flex: 1 1 auto;
      min-height: 44px;
    }
  }

  @include down(sm) {
    &__preview-head {
      grid-template-columns: minmax(0, 1fr);
    }

    &__art {
      max-width: 148px;
    }
  }

  @media (pointer: coarse) {
    &__select select {
      font-size: 1rem;
    }
  }
}
</style>
