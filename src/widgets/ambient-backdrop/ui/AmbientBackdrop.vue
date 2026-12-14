<script setup lang="ts">
import { usePlayer } from '@/entities/player'
import { coverAccent, coverOfSize, coverPalette } from '@/shared/lib'

const player = usePlayer()
const coverUrl = computed(() => player.current.value?.coverUrl)
interface BackdropLayer {
  id: number
  url?: string
  src?: string
  ready: boolean
  colors?: [string, string]
}

const layers = ref<BackdropLayer[]>([{ id: 0, ready: true }])
let layerId = 0

onMounted(() => {
  watch(coverUrl, async (url) => {
    layers.value = layers.value.filter(layer => layer.ready)
    const visible = layers.value.at(-1)
    if (visible?.url === url) return

    layers.value.push({ id: ++layerId, url, src: coverOfSize(url, 100), ready: !url })

    const layer = layers.value.at(-1)
    if (!url || !layer) return
    const [coverColor, textColor] = await coverPalette(url).catch(() => [])
    // Палитра может прийти после обложки или после смены трека.
    if (coverColor && textColor && layers.value.includes(layer)) {
      layer.colors = [coverColor, textColor]
    }
  }, { immediate: true })
})

async function showCover(layer: BackdropLayer, event: Event) {
  const img = event.target as HTMLImageElement
  // Safari может отклонить decode() уже загруженной картинки.
  await img.decode().catch(() => {})
  if (img.isConnected && img.naturalWidth && layer === layers.value.at(-1)) {
    layer.ready = true
  }
}

function onCoverError(layer: BackdropLayer) {
  if (layer !== layers.value.at(-1)) return
  if (layer.src !== layer.url) {
    layer.src = layer.url
    return
  }

  layer.src = undefined
  layer.ready = true
}

// Прежний фон остаётся под целевым до конца его появления.
function removeCoveredLayers(id: number) {
  layers.value = layers.value.filter(layer => layer.id >= id)
}

/**
 * Оттенок обложки — на фон страницы (<html>) и в theme-color: iPhone красит этим цветом полоску статус-бара,
 * и она сливается с размытым фоном, а не остаётся чёрной. Ничего не играет — обычный фон темы.
 */
const themeColor = useState('ambient:theme-color', () => '')
// Номер запроса: при быстром листании треков цвет старой обложки мог досчитаться позже новой и перекрасить фон
let tintSeq = 0
if (import.meta.client) {
  watch(coverUrl, async (url) => {
    const id = ++tintSeq
    const root = document.documentElement
    const a = url ? await coverAccent(url).catch(() => null) : null
    if (id !== tintSeq) return
    if (!a) {
      root.style.removeProperty('--ambient-tint')
      themeColor.value = ''
      return
    }
    root.style.setProperty('--ambient-tint', a.light)
    // theme-color — готовым цветом (смешивание CSS сюда не годится): тёмная тема — глубокий оттенок, светлая — светлый
    const m = /hsl\((\d+(?:\.\d+)?)\s+(\d+)%/.exec(a.light)
    const dark = root.dataset.theme === 'dark' || (root.dataset.theme !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches)
    if (m) themeColor.value = dark ? `hsl(${m[1]} ${Math.round(+m[2]! * 0.45)}% 13%)` : `hsl(${m[1]} ${Math.round(+m[2]! * 0.5)}% 91%)`
  }, { immediate: true })
}
useHead({ meta: [{ key: 'theme-color', name: 'theme-color', content: () => themeColor.value || '#0e0e12' }] })
</script>

<template>
  <div class="ambient" aria-hidden="true">
    <Transition
      v-for="layer in layers"
      :key="layer.id"
      name="ambient-fade"
      :appear="layer.id > 0"
      @after-enter="removeCoveredLayers(layer.id)"
    >
      <div
        v-show="layer.ready"
        class="ambient__layer"
        :style="layer.colors && { '--drift-cover': layer.colors[0], '--drift-text': layer.colors[1] }"
      >
        <div class="ambient__blobs" />
        <img
          v-if="layer.src"
          :key="layer.src"
          :src="layer.src"
          class="ambient__image"
          alt=""
          @load="showCover(layer, $event)"
          @error="onCoverError(layer)"
        >
        <div class="ambient__veil" />
        <div class="ambient__spot ambient__spot--cover" />
        <div class="ambient__spot ambient__spot--text" />
      </div>
    </Transition>
  </div>
</template>

<style lang="scss" scoped>
.ambient {
  position: fixed;
  inset: 0;
  z-index: 0;
  overflow: hidden;
  pointer-events: none;

  &__layer {
    position: absolute;
    inset: 0;
    isolation: isolate;
    // Оттенок принадлежит слою. Обновление --ambient-tint у html не перекрашивает прежний фон.
    background: color-mix(in srgb, var(--c-bg) 74%, var(--drift-cover, var(--c-bg)));
    transition: background-color 500ms var(--ease);
  }

  &__blobs {
    position: absolute;
    inset: -20%;
    background:
      radial-gradient(40% 35% at 20% 15%, var(--c-accent-soft), transparent 70%),
      radial-gradient(35% 30% at 85% 30%, color-mix(in srgb, var(--c-accent) 10%, transparent), transparent 70%),
      radial-gradient(45% 40% at 60% 95%, var(--c-accent-soft), transparent 70%);
  }

  // В Safari при переходе страниц пятна с mask-image на мгновение исчезают.
  &__spot {
    position: absolute;
    width: 78%;
    height: 82%;
    background: radial-gradient(ellipse closest-side, color-mix(in srgb, currentColor 36%, transparent), transparent);
    transition: color 500ms var(--ease);
    will-change: transform;

    &--cover {
      left: 30%;
      top: 34%;
      color: var(--drift-cover, var(--c-accent));
      animation: ambient-cover-drift 24s ease-in-out infinite;
    }

    &--text {
      left: 72%;
      top: 50%;
      color: var(--drift-text, var(--c-accent));
      animation: ambient-text-drift 29s ease-in-out infinite;
    }

    @include down(md) {
      width: 115%;
      height: 60%;
      &--cover { top: 24%; }
      &--text { top: 65%; }
    }
  }

  @media (prefers-reduced-motion: reduce) {
    &__layer, &__spot { transition: none; }
    &__spot {
      animation: none;
      will-change: auto;
      transform: translate(-50%, -50%);
    }
  }

  // Картинка вчетверо меньше с размытием 22px, растянутая ×4 — выглядит как blur(90px) на весь экран,
  // а считается в разы дешевле (заметно на телефонах при смене трека). Отдельный слой — не тормозит прокрутку.
  &__image {
    position: absolute;
    top: -15%;
    left: -15%;
    width: 32.5%;
    height: 32.5%;
    object-fit: cover;
    opacity: var(--ambient-opacity);
    filter: blur(22px) saturate(1.6);
    transform: scale(4);
    transform-origin: 0 0;
  }

  // Плавный переход к фону снизу — текст списков остаётся читаемым.
  &__veil {
    position: absolute;
    inset: 0;
    background: linear-gradient(to bottom, transparent 0%, color-mix(in srgb, var(--c-bg) 55%, transparent) 55%, var(--c-bg) 100%);
  }
}

@keyframes ambient-cover-drift {
  0%, 100% { transform: translate(-68%, -59%); }
  33% { transform: translate(-31%, -69%); }
  67% { transform: translate(-46%, -25%); }
}

@keyframes ambient-text-drift {
  0%, 100% { transform: translate(-39%, -27%); }
  28% { transform: translate(-35%, -76%); }
  59% { transform: translate(-73%, -59%); }
  81% { transform: translate(-59%, -31%); }
}

.ambient-fade-enter-active {
  transition: opacity 500ms var(--ease);

  @media (prefers-reduced-motion: reduce) {
    transition: none;
  }
}

@media (prefers-reduced-motion: no-preference) {
  .ambient-fade-enter-from {
    opacity: 0;
  }
}
</style>
