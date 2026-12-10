<script setup lang="ts">
import { HotkeysHelp, useHotkeys } from '@/features/hotkeys'
import { ListenTogetherBar } from '@/features/listen-together'
import { useCoverAccent } from '@/features/switch-theme'
import { useLikes } from '@/entities/library'
import { inlineControlsKey, usePlayer } from '@/entities/player'
import { useMusicServices } from '@/entities/preferences'
import { useSpotifyAccount } from '@/entities/spotify-account'
import { AmbientBackdrop } from '@/widgets/ambient-backdrop'
import { AppSidebar, MobileNav } from '@/widgets/app-navigation'
import { NowPlaying } from '@/widgets/now-playing'
import { OfflineBanner } from '@/widgets/network-status'
import { PipPlayer } from '@/widgets/pip-player'
import { PlayerBar } from '@/widgets/player-bar'
import { SpotlightSearch } from '@/widgets/spotlight'
import { invalidateData } from '@/shared/lib'
import { UiToaster } from '@/shared/ui'

const player = usePlayer()
useHotkeys()

/**
 * Прокрутка и появление страниц. Прокручивается не окно, а .shell__main — роутер сам её не трогает:
 * новая страница — с начала, «назад» — на прежнее место.
 * На телефоне (без View Transition) новая страница мягко проявляется — CSS-анимация, ничего не блокирует.
 */
const route = useRoute()
const mainEl = ref<HTMLElement | null>(null)
const inlineControlsEl = ref<HTMLElement | null>(null)
const inlineControlsVisible = ref(true)
provide(inlineControlsKey, { element: inlineControlsEl, visible: inlineControlsVisible })
const home = computed(() => route.path === '/')

if (import.meta.client) {
  watch([mainEl, inlineControlsEl], ([main, controls], _previous, onCleanup) => {
    if (!main || !controls) {
      inlineControlsVisible.value = true
      return
    }

    // Разные пороги для появления и скрытия: небольшой скролл у края не мигает плеером.
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry) return
      const { intersectionRatio } = entry
      if (intersectionRatio <= 0.05) inlineControlsVisible.value = false
      else if (intersectionRatio >= 0.25) inlineControlsVisible.value = true
    }, { root: main, threshold: [0.05, 0.25] })
    observer.observe(controls)
    onCleanup(() => observer.disconnect())
  }, { flush: 'post' })
}

// Высота «парящих» плеера и меню на телефоне — отступ снизу у содержимого (меняется: плеер появился, «Слушаете вместе»)
const bottomEl = ref<HTMLElement | null>(null)
const shellEl = ref<HTMLElement | null>(null)
let bottomRo: ResizeObserver | undefined
onMounted(() => {
  bottomRo = new ResizeObserver(() => shellEl.value?.style.setProperty('--bottom-h', `${bottomEl.value?.offsetHeight ?? 0}px`))
  if (bottomEl.value) bottomRo.observe(bottomEl.value)
})
onBeforeUnmount(() => bottomRo?.disconnect())
const contentEl = ref<HTMLElement | null>(null)
const scrollByPath = new Map<string, number>()
let goingBack = false
let lastPath = route.fullPath
if (import.meta.client) {
  window.addEventListener('popstate', () => (goingBack = true))
  useRouter().beforeEach((_to, from) => {
    if (mainEl.value) scrollByPath.set(from.fullPath, mainEl.value.scrollTop)
  })
}
watch(() => route.fullPath, (path) => {
  const main = mainEl.value
  // Смена только ?query/#hash на той же странице (поиск, вкладки) — прокрутку не трогаем
  const samePage = path.split(/[?#]/)[0] === lastPath.split(/[?#]/)[0]
  lastPath = path
  if (!main || samePage) {
    goingBack = false
    return
  }
  const saved = goingBack ? scrollByPath.get(path) : undefined
  goingBack = false
  main.scrollTop = saved ?? 0
  // Данные страницы грузятся лениво — дотягиваем прокрутку, когда список появился
  if (saved) setTimeout(() => main.scrollTop < saved && (main.scrollTop = saved), 350)
  const el = contentEl.value
  if (el && !window.matchMedia('(pointer: fine)').matches) {
    el.classList.remove('is-entering')
    void el.offsetWidth // перезапуск анимации
    el.classList.add('is-entering')
  }
}, { flush: 'post' })
// Акцент «Из обложки» (стили на <html> — только в браузере)
if (import.meta.client) useCoverAccent()
const likes = useLikes()
const { data: spotify } = useSpotifyAccount()
const music = useMusicServices()

onMounted(() => {
  likes.load().then(() => likes.syncInBackground())
  // Лайки с других устройств и из приложений Яндекса/Spotify подтягиваем, когда возвращаемся на вкладку.
  let hiddenAt = 0
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) hiddenAt = Date.now()
    else if (hiddenAt && Date.now() - hiddenAt > 30_000) likes.load(true).then(() => likes.syncInBackground())
  })

  // «Только Яндекс» — всё играет через Яндекс, браузерный плеер Spotify не нужен.
  watch(music.services, s => player.setMusicServices(s), { immediate: true })

  // Как только Spotify подключён, есть Premium и человек им пользуется — поднимаем браузерный плеер Spotify.
  watch(
    () => spotify.value.connected && spotify.value.premium && music.hasSpotify.value,
    (ok) => {
      if (ok) player.connectSpotifyEngine()
    },
    { immediate: true },
  )

  // История прослушивания: пишем трек, когда он реально заиграл.
  let lastLogged = ''
  watch(
    () => [player.current.value?.uid, player.isPlaying.value] as const,
    ([uid, playing]) => {
      const t = player.current.value
      // Пишет только устройство, которое реально играет (не пульт).
      if (!uid || !playing || !t || uid === lastLogged || player.controlling.value) return
      lastLogged = uid
      $fetch('/api/history', { method: 'POST', body: { track: t } })
        .then(() => invalidateData('library:recent'))
        .catch(() => {})
      // Last.fm: «сейчас играет» (сервер молча пропустит, если Last.fm не подключён)
      scrobble = { uid, track: t, startedAt: Date.now(), sent: false }
      $fetch('/api/lastfm/scrobble', { method: 'POST', body: { type: 'now', track: t } }).catch(() => {})
    },
  )

  // Скроббл по правилам Last.fm: трек длиннее 30 с, прослушан наполовину или 4 минуты.
  let scrobble: { uid: string, track: Track, startedAt: number, sent: boolean } | null = null
  watch(player.position, (pos) => {
    const s = scrobble
    if (!s || s.sent || player.controlling.value || player.current.value?.uid !== s.uid) return
    const dur = player.duration.value
    if (dur < 30_000) return
    if (pos >= Math.min(dur / 2, 240_000)) {
      s.sent = true
      $fetch('/api/lastfm/scrobble', { method: 'POST', body: { type: 'scrobble', track: s.track, startedAt: s.startedAt } }).catch(() => {})
    }
  })
})
</script>

<template>
  <div ref="shellEl" class="shell" :class="{ 'shell--home': home }">
    <AmbientBackdrop :home="home" />
    <AppSidebar class="shell__rail" />
    <main ref="mainEl" class="shell__main">
      <div ref="contentEl" class="shell__content" @animationend.self="contentEl?.classList.remove('is-entering')">
        <slot />
      </div>
    </main>
    <div ref="bottomEl" class="shell__bottom">
      <ListenTogetherBar class="shell__together" />
      <PlayerBar :dock-hidden="home && inlineControlsVisible" />
      <MobileNav class="shell__mobile-nav" />
    </div>
    <NowPlaying />
    <ClientOnly>
      <PipPlayer />
      <SpotlightSearch />
    </ClientOnly>
    <OfflineBanner />
    <UiToaster />
    <HotkeysHelp />
  </div>
</template>

<style lang="scss" scoped>
.shell {
  // Приклеен к краям окна. Про iPhone-PWA: статус-бар только непрозрачный (default) — с black-translucent
  // iOS 26 даёт окно короче экрана, и снизу остаётся полоса, которую ничем не закрасить (WebKit bug 301108).
  position: fixed;
  inset: 0;
  display: grid;
  grid-template: 'rail main' 1fr / var(--sidebar-width) 1fr;
  gap: var(--space-3);
  padding: var(--space-3);

  // Плеер (и на телефоне — меню) «парят» поверх страницы: она прокручивается под ними, сквозь стекло видно
  // содержимое — как в iOS. Отступ снизу у содержимого = высота плеера и меню (--bottom-h).
  @include down(md) {
    grid-template: 'main' 1fr / 1fr;
    gap: 0;
    padding: 0;
  }

  // Над эмбиент-фоном (он fixed, z-index 0).
  &__rail,
  &__main,
  &__bottom {
    position: relative;
    z-index: 1;
  }

  &__rail {
    grid-area: rail;

    @include down(md) {
      display: none;
    }
  }

  &__main {
    grid-area: main;
    min-width: 0;
    overflow-y: auto;
    // Страховка: ничто внутри не должно давать «боковой слайдер» всей страницы (особенно в PWA на iPhone)
    overflow-x: hidden;
    overscroll-behavior: contain;
    // При переходе между страницами двигается только эта область (shared/styles/_motion.scss)
    view-transition-name: page;

    // Снизу «парят» плеер и меню — прокрутка к элементу (фокус, «показать строку») учитывает их
    scroll-padding-bottom: var(--bottom-h, 0px);
    border-radius: var(--radius-lg);
    scrollbar-width: thin;
    scrollbar-color: var(--c-surface-active) transparent;
  }

  // Контент тянется на всю ширину (сетки сами добавляют колонки), ограничение — только на очень широких экранах.
  &__content {
    // Телефон: новая страница мягко проявляется (см. watch в script)
    &.is-entering {
      animation: page-enter 0.26s cubic-bezier(0.2, 0, 0, 1);
    }

    max-width: 1800px;
    margin: 0 auto;
    --content-top: var(--space-6);
    padding: var(--content-top) var(--space-5) var(--space-7);
    // Последнее на странице не прячется под плеером
    padding-bottom: calc(var(--bottom-h, 0px) + var(--space-6));

    @include down(md) {
      padding: var(--space-5) var(--space-4) var(--space-6);
      --content-top: calc(var(--space-5) + env(safe-area-inset-top));
      padding-top: var(--content-top);
      // Последнее на странице не прячется под плеером и меню
      padding-bottom: calc(var(--bottom-h, 140px) + var(--space-5));
    }
  }

  // На главной нижняя панель сохраняет своё место, а список прокручивается выше неё.
  &--home &__main {
    container-type: size;
    margin-bottom: var(--bottom-h, 0px);
    scroll-padding-bottom: 0;
  }

  &--home &__content {
    padding-bottom: var(--space-6);
  }

  &__bottom {
    // Компьютер: в той же ячейке сетки, что и страница, прижат к её низу — поверх прокрутки
    grid-area: main;
    align-self: end;
    z-index: var(--z-player);
    display: grid;
    // Сама полоса прозрачна для мыши и касаний — нажимаются только плеер и меню, остальное — страница под ней
    pointer-events: none;

    > * {
      pointer-events: auto;
    }

    @include down(md) {
      // Вне сетки: отсчёт — от краёв всего каркаса
      grid-area: auto;
      position: absolute;
      right: 0;
      bottom: 0;
      left: 0;
      gap: var(--space-2);
      padding-top: var(--space-2);
      // мини-плеер «парит» над нижней навигацией с отступами (не :first-child — сверху бывает плашка «Слушаете вместе»)
      > .player {
        margin: 0 var(--space-2);
      }
    }
  }

  &__together {
    justify-self: center;
    max-width: min(100% - var(--space-4), 460px);
    margin-bottom: var(--space-2);
  }

  &__mobile-nav {
    @include up(md) {
      display: none;
    }
  }
}

@keyframes page-enter {
  from {
    opacity: 0;
    transform: translateY(8px);
  }
}
</style>
