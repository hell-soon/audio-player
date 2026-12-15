<script setup lang="ts">
import { CarFront, ChevronDown, Headphones, Layers, ListMusic, Shuffle, Sparkles } from 'lucide-vue-next'
import { AI_PLAYLIST_CONSENT, AI_PLAYLIST_COUNTS, AI_PLAYLIST_LANGUAGES, AI_PLAYLIST_MAX, AI_PLAYLIST_TEXT_LIMIT } from '#shared/types/ai-playlist'
import type { AiPlaylistProposal, AiPlaylistRequest, AiPlaylistRevision } from '#shared/types/ai-playlist'
import { UiButton, UiInput, UiSkeleton, UiTextarea } from '@/shared/ui'
import { aiPlaylistDraftKey, emptyRequest, readDraft, readRequest, updateDraft } from '../model/draft'
import type { Draft, DraftSong, Review } from '../model/draft'
import { aiPlaylistTastesKey, emptyAiPlaylistTastes, readAiPlaylistTastes } from '../model/tastes'
import AiSuggestionRow from './AiSuggestionRow.vue'

const endpoint = '/api/ai-playlist/suggestions'
const ideas = [
  { icon: Headphones, label: 'Ночь в стиле артиста', prompt: 'Музыка для ночной прогулки в стиле ' },
  { icon: CarFront, label: 'Для долгой поездки', prompt: 'Музыка для долгой поездки: плавное начало и больше ритма к середине' },
  { icon: Sparkles, label: 'В любимом жанре', prompt: 'Хочу открыть новые треки в жанре ' },
  { icon: Shuffle, label: 'Удиви меня', prompt: 'Удиви меня: предложи песни с неожиданными сочетаниями жанров' },
]
const changes = [
  { kind: 'darker', label: 'Сделать мрачнее' },
  { kind: 'electronic', label: 'Больше электроники' },
  { kind: 'less-familiar', label: 'Меньше знакомых' },
  { kind: 'add', label: '+10 треков' },
] as const
const groups = [
  { status: 'pending', title: 'Не проверены' },
  { status: 'verified', title: 'Проверены мной' },
  { status: 'unsuitable', title: 'Не подходят' },
  { status: 'rejected', title: 'Отклонены' },
] as const

const { user } = useUserSession()
const form = ref<HTMLFormElement>()
const previewHeading = ref<HTMLHeadingElement>()
const changeConsent = ref<HTMLElement>()
const request = reactive<Omit<AiPlaylistRequest, 'tastes'>>({ ...emptyRequest() })
const tastes = ref(emptyAiPlaylistTastes())
const consent = ref(false)
const access = ref<'checking' | 'available' | 'closed' | 'error'>('checking')
const draft = shallowRef<Draft | null>(null)
const message = ref('')
const draftStatus = ref('')
const savedInBrowser = ref(false)
const generation = shallowRef<AbortController>()
const change = shallowRef<{ kind: AiPlaylistRevision['kind'], label: string, target?: DraftSong }>()
let storageKey: string | undefined
let tastesKey: string | undefined

const busy = computed(() => !!generation.value)
const canGenerate = computed(() => access.value === 'available' && consent.value && !!request.prompt.trim() && !busy.value)
const rows = computed(() => draft.value?.rows ?? [])
const groupedRows = computed(() => groups.map(group => ({ ...group, rows: rows.value.filter(row => row.review.status === group.status) })))
const verifiedCount = computed(() => groupedRows.value.find(group => group.status === 'verified')?.rows.length ?? 0)
const hasAlternatives = computed(() => rows.value.some(row => row.review.status === 'pending' && !row.keep))

function saveDraft(announce = false) {
  if (!storageKey) return
  try {
    localStorage.setItem(storageKey, JSON.stringify({ request: readRequest(request), draft: draft.value }))
    savedInBrowser.value = true
    if (announce) draftStatus.value = 'Черновик сохранён в этом браузере.'
  }
  catch {
    savedInBrowser.value = false
    draftStatus.value = 'Браузер не смог сохранить черновик.'
  }
}

function restoreDraft(raw: string | null) {
  const key = storageKey
  storageKey = undefined
  try {
    const data = JSON.parse(raw ?? 'null')
    Object.assign(request, readRequest(data?.request))
    draft.value = readDraft(data?.draft)
    savedInBrowser.value = !!raw
  }
  catch {
    Object.assign(request, emptyRequest())
    draft.value = null
    savedInBrowser.value = false
  }
  finally {
    storageKey = key
  }
}

watch(request, () => saveDraft(), { flush: 'sync' })
watch(draft, () => saveDraft(), { flush: 'sync' })
watch([request, tastes], () => { consent.value = false }, { deep: true, flush: 'sync' })
watch(tastes, (value) => {
  if (!tastesKey) return
  try {
    localStorage.setItem(tastesKey, JSON.stringify(readAiPlaylistTastes(JSON.stringify(value))))
  }
  catch {
    // Поля доступны до ухода со страницы.
  }
}, { deep: true, flush: 'sync' })

function cancelGeneration() {
  generation.value?.abort()
  generation.value = undefined
  change.value = undefined
}

function syncDraft(event: StorageEvent) {
  if (!storageKey || (event.key !== storageKey && event.key !== null)) return
  cancelGeneration()
  draftStatus.value = ''
  restoreDraft(event.newValue)
}

onMounted(() => {
  window.addEventListener('storage', syncDraft)
  watch(() => user.value?.id, async (id, _previous, onCleanup) => {
    cancelGeneration()
    consent.value = false
    message.value = ''
    draftStatus.value = ''
    storageKey = undefined
    tastesKey = undefined
    restoreDraft(null)
    tastes.value = emptyAiPlaylistTastes()
    access.value = id ? 'checking' : 'closed'
    if (!id) return

    storageKey = aiPlaylistDraftKey(id)
    tastesKey = aiPlaylistTastesKey(id)
    try {
      restoreDraft(localStorage.getItem(storageKey))
      tastesKey = undefined
      tastes.value = readAiPlaylistTastes(localStorage.getItem(aiPlaylistTastesKey(id)))
    }
    catch {
      draftStatus.value = 'Хранилище браузера недоступно.'
    }
    tastesKey = aiPlaylistTastesKey(id)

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

onBeforeUnmount(() => {
  window.removeEventListener('storage', syncDraft)
  cancelGeneration()
})

function clearDraft() {
  cancelGeneration()
  consent.value = false
  message.value = ''
  draftStatus.value = ''
  restoreDraft(null)
  if (!storageKey) return
  try {
    localStorage.removeItem(storageKey)
  }
  catch {
    draftStatus.value = 'Браузер не смог удалить сохранённый черновик.'
  }
}

function fillPrompt(prompt: string) {
  request.prompt = prompt
  form.value?.querySelector('textarea')?.focus()
}

function askChange(kind: AiPlaylistRevision['kind'], label: string, target?: DraftSong) {
  consent.value = false
  message.value = ''
  change.value = { kind, label, target }
  void nextTick(() => changeConsent.value?.focus())
}

function confirmChange() {
  const action = change.value
  const current = draft.value
  if (!action || !current || busy.value || access.value !== 'available') return
  const target = action.target && current.rows.findIndex(row => row.song.proof === action.target?.song.proof)
  if (target === -1) return
  void generate(current.request, {
    kind: action.kind,
    previous: current.rows.map(row => row.song),
    ...(target !== undefined && { target }),
  })
}

async function generate(input: AiPlaylistRequest, revision?: AiPlaylistRevision) {
  const controller = new AbortController()
  generation.value = controller
  consent.value = false
  change.value = undefined
  message.value = ''
  draftStatus.value = ''
  try {
    const body = { ...input, consent: AI_PLAYLIST_CONSENT, ...(revision && { revision }) }
    const response = await $fetch<AiPlaylistProposal>(endpoint, { method: 'POST', body, signal: controller.signal, retry: 0 })
    if (controller.signal.aborted) return
    const next = updateDraft(draft.value, response, { ...readRequest(input), tastes: input.tastes }, revision)
    if (!next) {
      message.value = 'Новых подходящих предложений не нашлось.'
      return
    }
    draft.value = next
    await nextTick()
    const heading = previewHeading.value
    if (!revision && !controller.signal.aborted && heading && heading.getBoundingClientRect().top >= window.innerHeight) {
      heading.scrollIntoView({ block: 'center' })
    }
  }
  catch (error) {
    if (controller.signal.aborted) return
    const status = (error as { statusCode?: number }).statusCode
    message.value = status === 429
      ? 'Лимит генерации исчерпан. Попробуйте позже.'
      : status === 400
        ? 'Проверьте музыкальные пожелания. Если черновик устарел, запросите новый список.'
        : 'Не удалось получить предложения. Попробуйте позже.'
    if (status === 403 || status === 401) access.value = 'closed'
  }
  finally {
    if (generation.value === controller) generation.value = undefined
  }
}

function assemble() {
  if (!canGenerate.value) return
  void generate({ ...request, tastes: { ...tastes.value, languages: [...tastes.value.languages] } })
}

function markSong(item: DraftSong, review: Review) {
  if (!draft.value) return
  draft.value = { ...draft.value, rows: rows.value.map(row => row === item ? { song: row.song, review } : row) }
}

function toggleKeep(item: DraftSong) {
  if (!draft.value) return
  draft.value = { ...draft.value, rows: rows.value.map(row => row === item ? { ...row, keep: row.keep ? undefined : true } : row) }
}

async function copySuggestions() {
  const current = draft.value
  if (!current) return
  try {
    await navigator.clipboard.writeText(current.rows.map(({ song }) => `${song.artist} — ${song.title}`).join('\n'))
    if (draft.value === current) draftStatus.value = 'Список скопирован.'
  }
  catch {
    if (draft.value === current) draftStatus.value = 'Не удалось скопировать список.'
  }
}
</script>

<template>
  <div class="ai-playlist">
    <nav class="ai-playlist__breadcrumb" aria-label="Хлебные крошки">
      <NuxtLink to="/library">Библиотека</NuxtLink>
      <span aria-hidden="true">/</span>
      <span aria-current="page">Подбор с ИИ</span>
    </nav>

    <div class="ai-playlist__columns">
      <div class="ai-playlist__request">
        <h1><Sparkles aria-hidden="true" /> Подбор музыки с ИИ</h1>
        <section class="ai-playlist__panel ai-playlist__form-panel">
          <form ref="form" class="ai-playlist__form" @submit.prevent="assemble">
            <h2>1. Опишите, что хочется услышать</h2>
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
                  <option v-for="count in AI_PLAYLIST_COUNTS" :key="count" :value="count">{{ count }} треков</option>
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
              {{ draft ? 'Запросить новый список' : 'Получить предложения' }}
            </UiButton>
            <p v-if="access === 'closed'" class="ai-playlist__note">Подбор ИИ доступен участникам закрытого превью.</p>
            <p v-if="access === 'error'" class="ai-playlist__note" role="alert">Не удалось проверить доступ к превью. Обновите страницу.</p>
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

      <section class="ai-playlist__panel ai-playlist__preview" aria-labelledby="ai-preview-title">
        <header class="ai-playlist__preview-head">
          <div class="ai-playlist__art" aria-hidden="true"><ListMusic /></div>
          <div class="ai-playlist__summary">
            <h2 id="ai-preview-title" ref="previewHeading">2. Проверьте предложения</h2>
            <template v-if="draft">
              <h3>{{ draft.title }}</h3>
              <p>{{ draft.description }}</p>
              <p>{{ rows.length }} в списке · {{ verifiedCount }} проверено вами</p>
            </template>
            <p v-if="busy" role="status">Запрашиваем предложения…</p>
            <UiButton v-if="busy" size="sm" @click="cancelGeneration">Отменить запрос</UiButton>
            <p v-if="message" class="ai-playlist__error" role="alert">{{ message }}</p>
          </div>
        </header>

        <template v-if="draft">
          <p class="ai-playlist__note">Найдите запись в поиске, проверьте, что песня существует, и определите язык вокала или отсутствие вокала.</p>
          <div v-if="access === 'available'" class="ai-playlist__actions ai-playlist__changes" role="group" aria-label="Уточнить предложения">
            <UiButton
              v-for="option in changes"
              :key="option.kind"
              size="sm"
              :disabled="busy || (option.kind === 'add' ? rows.length >= AI_PLAYLIST_MAX : !hasAlternatives)"
              @click="askChange(option.kind, option.label)"
            >
              {{ option.label }}
            </UiButton>
          </div>
          <div v-if="change" ref="changeConsent" class="ai-playlist__consent" tabindex="-1">
            <strong>{{ change.label }}</strong>
            <p class="ai-playlist__note">Google Gemini получит исходные пожелания и свои предыдущие предложения.</p>
            <div class="ai-playlist__actions ai-playlist__changes">
              <UiButton size="sm" variant="primary" @click="confirmChange">Согласен, отправить уточнение</UiButton>
              <UiButton size="sm" @click="change = undefined">Отменить уточнение</UiButton>
            </div>
          </div>

          <section v-for="group in groupedRows.filter(group => group.rows.length)" :key="group.status" class="ai-playlist__group">
            <h3>{{ group.title }} · {{ group.rows.length }}</h3>
            <ul class="ai-playlist__tracks">
              <AiSuggestionRow
                v-for="item in group.rows"
                :key="item.song.proof"
                :item="item"
                :user-id="user?.id ?? ''"
                :can-replace="access === 'available' && !busy"
                @review="markSong(item, $event)"
                @keep="toggleKeep(item)"
                @replace="askChange('replace', `Заменить «${item.song.title}»`, item)"
              />
            </ul>
          </section>

          <footer class="ai-playlist__draft">
            <h3>3. Сохраните черновик</h3>
            <p v-if="savedInBrowser" class="ai-playlist__note">Правки сохраняются в этом браузере для вашего аккаунта.</p>
            <div class="ai-playlist__actions">
              <UiButton @click="saveDraft(true)">Сохранить черновик</UiButton>
              <UiButton @click="copySuggestions">Скопировать список</UiButton>
              <UiButton variant="ghost" @click="clearDraft">Очистить черновик</UiButton>
            </div>
          </footer>
        </template>
        <div v-else-if="busy" class="ai-playlist__loading" aria-hidden="true">
          <UiSkeleton v-for="row in 6" :key="row" height="48px" />
        </div>
        <p v-else class="ai-playlist__empty">Здесь появятся названия песен и исполнители для ручной проверки.</p>
        <UiButton v-if="!draft && request.prompt" variant="ghost" @click="clearDraft">Очистить запрос</UiButton>
        <p v-if="draftStatus" class="ai-playlist__note" role="status">{{ draftStatus }}</p>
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
    margin: 0;
    padding: 0;
    list-style: none;
  }

  &__group h3, &__draft h3, &__summary h3 {
    margin: var(--space-2) 0;
    font-size: var(--fs-md);
    overflow-wrap: anywhere;
  }

  &__consent {
    padding: var(--space-3);
    border: 1px solid var(--c-glass-border);
    border-radius: var(--radius-md);
    overflow-wrap: anywhere;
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

    .ui-button {
      max-width: 100%;
      height: auto;
      min-height: 32px;
      padding-block: var(--space-2);
      white-space: normal;
    }
  }

  &__changes {
    justify-content: flex-start;
    padding-top: 0;
  }

  @include down(md) {
    --panel-padding: var(--space-4);

    &__preview-head {
      gap: var(--space-4);
    }

    &__art {
      max-width: 180px;
    }

    &__actions .ui-button {
      flex: 1 1 auto;
      min-height: 44px;
    }
  }

  @include down(sm) {
    &__preview-head {
      grid-template-columns: minmax(0, 64px) minmax(0, 1fr);
    }
  }

  @media (pointer: coarse) {
    &__select select {
      font-size: 1rem;
    }
  }
}
</style>
