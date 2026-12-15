<script setup lang="ts">
import { CarFront, ChevronDown, Headphones, Layers, ListMusic, Play, Repeat2, Shuffle, Sparkles, X } from 'lucide-vue-next'
import { refreshPlaylists } from '@/entities/library'
import { usePlayer } from '@/entities/player'
import { formatDuration, formatTotalDuration, plural } from '@/shared/lib'
import { UiButton, UiCover, UiIconButton, UiSkeleton, UiTextarea } from '@/shared/ui'
import type { Adjustment, DraftRequest, DraftRevision, DraftState } from '../model/draft'

const UNAVAILABLE = 'Подбор ИИ пока не подключён'
const ideas = [
  { icon: Headphones, label: 'Ночь в стиле артиста', prompt: 'Музыка для ночной прогулки в стиле ' },
  { icon: CarFront, label: 'Для долгой поездки', prompt: 'Музыка для долгой поездки: плавное начало и больше ритма к середине' },
  { icon: Sparkles, label: 'В любимом жанре', prompt: 'Хочу открыть новые треки в жанре ' },
  { icon: Shuffle, label: 'Удиви меня', prompt: 'Удиви меня: собери плейлист с неожиданными сочетаниями жанров' },
]
const adjustments: { id: Adjustment, label: string }[] = [
  { id: 'darker', label: 'Сделать мрачнее' },
  { id: 'electronic', label: 'Больше электроники' },
  { id: 'less-familiar', label: 'Меньше знакомых' },
  { id: 'more-tracks', label: '+10 треков' },
]

const request = reactive<DraftRequest>({ prompt: '', count: 30, familiarity: 'new' })
const state = shallowRef<DraftState>({ status: 'empty' })
const revision = shallowRef<DraftRevision>()
const saving = ref(false)
const saveError = ref('')
const savedId = ref('')
const player = usePlayer()
const form = ref<HTMLFormElement>()
let unfinishedId: string | undefined

const draft = computed(() => 'draft' in state.value ? state.value.draft : undefined)
const tracks = computed(() => draft.value?.tracks ?? [])
const duration = computed(() => tracks.value.reduce((sum, track) => sum + track.durationMs, 0))
const cover = computed(() => draft.value?.coverUrl ?? tracks.value.find(track => track.coverUrl)?.coverUrl)
const busy = computed(() => state.value.status === 'loading')
const canSave = computed(() => tracks.value.length > 0 && !saving.value && !savedId.value)

function fillPrompt(prompt: string) {
  request.prompt = prompt
  form.value?.querySelector('textarea')?.focus()
}

function assemble() {
  if (!request.prompt.trim() || busy.value) return
  state.value = { status: 'error', message: UNAVAILABLE, draft: draft.value }
}

function adjust(id: Adjustment) {
  if (!draft.value || busy.value) return
  const pending = revision.value
  revision.value = {
    draft: draft.value,
    adjustments: id === 'more-tracks'
      ? pending?.adjustments ?? []
      : [...new Set([...(pending?.adjustments ?? []), id])],
    extraTracks: (pending?.extraTracks ?? 0) + (id === 'more-tracks' ? 10 : 0),
  }
}

function removeTrack(uid: string) {
  const current = state.value
  if (current.status === 'empty' || !current.draft || saving.value) return
  const edited = { ...current.draft, tracks: current.draft.tracks.filter(track => track.uid !== uid) }
  state.value = { ...current, draft: edited }
  if (revision.value) revision.value = { ...revision.value, draft: edited }
  savedId.value = ''
  saveError.value = ''
}

function listen() {
  if (tracks.value.length) player.playQueue(tracks.value, 0, { shuffle: false })
}

async function clearUnfinishedPlaylist() {
  if (!unfinishedId) return
  await $fetch(`/api/playlists/${unfinishedId}`, { method: 'DELETE' }).catch((error: { statusCode?: number }) => {
    if (error.statusCode !== 404) throw error
  })
  unfinishedId = undefined
  refreshPlaylists()
}

async function save() {
  if (!draft.value || !canSave.value) return
  const { title, tracks: list } = draft.value
  saving.value = true
  saveError.value = ''
  try {
    await clearUnfinishedPlaylist()
    const { id } = await $fetch<{ id: string }>('/api/playlists', { method: 'POST', body: { name: title } })
    unfinishedId = id
    const { added } = await $fetch<{ added: number }>(`/api/playlists/${id}/tracks/batch`, { method: 'POST', body: { tracks: list } })
    if (added !== list.length) throw new Error('В плейлист добавлены не все треки')
    unfinishedId = undefined
    savedId.value = id
    refreshPlaylists()
  }
  catch {
    saveError.value = 'Не удалось сохранить плейлист. Попробуйте ещё раз.'
    try {
      await clearUnfinishedPlaylist()
    }
    catch {
      saveError.value = 'Не удалось завершить сохранение. Повторите попытку, чтобы обновить библиотеку.'
    }
  }
  finally {
    saving.value = false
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
            <UiButton class="ai-playlist__primary" variant="primary" size="lg" type="submit" :loading="busy" :disabled="!request.prompt.trim()" block>
              Собрать плейлист
            </UiButton>
            <p v-if="state.status === 'error'" class="ai-playlist__note" role="alert">{{ state.message }}</p>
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
          <div class="ai-playlist__art" aria-hidden="true">
            <UiCover v-if="cover" :src="cover" :size="280" style="width: 100%; height: 100%" />
            <ListMusic v-else />
          </div>
          <div class="ai-playlist__summary">
            <h2 id="ai-preview-title">{{ draft?.title ?? 'Черновик плейлиста' }}</h2>
            <p v-if="draft">{{ tracks.length }} {{ plural(tracks.length, ['трек', 'трека', 'треков']) }} · {{ formatTotalDuration(duration) }}</p>
            <p v-else-if="busy" role="status">Собираем плейлист…</p>
            <p v-else-if="state.status !== 'error'">{{ UNAVAILABLE }}</p>

            <div v-if="draft" class="ai-playlist__adjustments">
              <p>Хочешь изменить подборку?</p>
              <div class="ai-playlist__chips">
                <UiButton
                  v-for="option in adjustments"
                  :key="option.id"
                  size="sm"
                  :disabled="busy || (option.id !== 'more-tracks' && revision?.adjustments.includes(option.id))"
                  @click="adjust(option.id)"
                >
                  {{ option.label }}
                </UiButton>
              </div>
              <p v-if="revision" class="ai-playlist__note" role="status">
                Уточнения добавлены{{ revision.extraTracks ? ` · +${revision.extraTracks} треков` : '' }}. {{ UNAVAILABLE }}.
              </p>
            </div>
          </div>
        </header>

        <ul v-if="tracks.length" class="ai-playlist__tracks" aria-label="Треки черновика">
          <li v-for="track in tracks" :key="track.uid" class="ai-playlist__track">
            <UiCover :src="track.coverUrl" :size="48" />
            <span class="ai-playlist__track-text">
              <strong>{{ track.title }}</strong>
              <span>{{ track.artists.join(', ') }}</span>
            </span>
            <span class="ai-playlist__time">{{ formatDuration(track.durationMs) }}</span>
            <UiIconButton
              size="sm"
              :label="`Заменить «${track.title}» — замена пока недоступна`"
              disabled
            >
              <Repeat2 aria-hidden="true" />
            </UiIconButton>
            <UiIconButton size="sm" :label="`Удалить «${track.title}»`" :disabled="saving" @click="removeTrack(track.uid)">
              <X aria-hidden="true" />
            </UiIconButton>
          </li>
        </ul>
        <div v-else-if="busy" class="ai-playlist__loading" aria-hidden="true">
          <UiSkeleton v-for="row in 6" :key="row" height="48px" />
        </div>
        <p v-else class="ai-playlist__empty">Здесь появятся треки. Их можно будет убрать, прослушать или сохранить в библиотеку.</p>

        <p v-if="saveError" class="ai-playlist__note ai-playlist__save-error" role="alert">{{ saveError }}</p>
        <footer class="ai-playlist__actions">
          <UiButton class="ai-playlist__action" :disabled="!tracks.length" @click="listen">
            <template #icon><Play aria-hidden="true" /></template>
            Послушать
          </UiButton>
          <UiButton v-if="savedId" class="ai-playlist__action" variant="primary" :to="`/playlist/${savedId}`">
            Открыть плейлист
          </UiButton>
          <UiButton v-else class="ai-playlist__action" variant="primary" :disabled="!canSave" :loading="saving" @click="save">
            Сохранить плейлист
          </UiButton>
        </footer>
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

  &__adjustments {
    margin-top: var(--space-4);

    > p:first-child {
      color: var(--c-text);
    }
  }

  &__chips {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    margin-top: var(--space-2);

    .ui-button {
      min-height: 36px;
      border: 1px solid var(--c-glass-border);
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
    grid-template-columns: auto minmax(0, 1fr) auto auto auto;
    align-items: center;
    gap: var(--space-3);
    min-height: 56px;
    padding-inline: var(--space-2);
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
      @include truncate;
    }

    span {
      color: var(--c-text-muted);
      font-size: var(--fs-sm);
    }
  }

  &__time {
    color: var(--c-text-muted);
    font-size: var(--fs-sm);
    font-variant-numeric: tabular-nums;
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

  &__save-error {
    color: var(--c-danger);
  }

  &__actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: var(--space-2);
    margin-top: auto;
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
