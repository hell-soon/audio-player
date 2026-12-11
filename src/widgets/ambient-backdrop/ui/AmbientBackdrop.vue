<script setup lang="ts">
import { usePlayer } from '@/entities/player'
import { coverAccent, coverOfSize, coverPalette, useLoadedSrc } from '@/shared/lib'

const props = defineProps<{ cover?: string, home?: boolean }>()
const player = usePlayer()
const coverUrl = computed(() => props.cover ?? player.current.value?.coverUrl)
// На внутренних страницах фон по-прежнему рисуется из маленькой размытой обложки.
const src = useLoadedSrc(() => props.home ? undefined : coverOfSize(coverUrl.value, 100))
interface HomeLayer {
  id: number
  url?: string
  src?: string
  ready: boolean
  colors?: [string, string]
}

const homeLayers = ref<HomeLayer[]>([])
let homeLayerId = 0

if (import.meta.client) {
  watch([() => props.home, coverUrl], async ([home, url]) => {
    homeLayers.value = home ? homeLayers.value.filter(layer => layer.ready) : []
    if (!home || homeLayers.value.at(-1)?.url === url) return

    homeLayers.value.push({
      id: ++homeLayerId,
      url,
      src: coverOfSize(url, 100),
      ready: !url,
    })

    const layer = homeLayers.value.at(-1)
    if (!url || !layer) return
    const [coverColor, textColor] = await coverPalette(url).catch(() => [])
    // Палитра не задерживает обложку. Ответ от уже сменившегося трека не меняет фон.
    if (coverColor && textColor && layer === homeLayers.value.at(-1)) {
      layer.colors = [coverColor, textColor]
    }
  }, { immediate: true })
}

async function showHomeCover(layer: HomeLayer, event: Event) {
  const img = event.target as HTMLImageElement
  // Safari может отклонить decode() уже загруженной картинки.
  await img.decode().catch(() => {})
  layer.ready = true
}

function onHomeCoverError(layer: HomeLayer) {
  if (layer.src !== layer.url) {
    layer.src = layer.url
    return
  }

  layer.src = undefined
  layer.ready = true
}

// Нижние слои остаются видимыми, пока новый не накроет их целиком.
function removeCoveredLayers(id: number) {
  homeLayers.value = homeLayers.value.filter(layer => layer.id >= id)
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
  <div class="ambient" :class="{ 'ambient--home': home }" aria-hidden="true">
    <template v-if="home">
      <Transition
        v-for="layer in homeLayers"
        :key="layer.id"
        name="ambient-home"
        appear
        @after-enter="removeCoveredLayers(layer.id)"
      >
        <div v-show="layer.ready" class="ambient__home-layer">
          <img
            v-if="layer.src"
            :src="layer.src"
            class="ambient__image"
            alt=""
            @load="showHomeCover(layer, $event)"
            @error="onHomeCoverError(layer)"
          >
          <Transition name="ambient-home">
            <div
              v-if="layer.src && layer.colors"
              class="ambient__drift"
              :style="{ '--drift-cover': layer.colors[0], '--drift-text': layer.colors[1] }"
            >
              <div class="ambient__spot ambient__spot--cover" />
              <div class="ambient__spot ambient__spot--text" />
            </div>
          </Transition>
          <div v-if="layer.src" class="ambient__veil" />
        </div>
      </Transition>
    </template>
    <template v-else>
      <div class="ambient__blobs" />
      <Transition name="ambient-fade">
        <img v-if="src" :key="src" :src="src" class="ambient__image" alt="">
      </Transition>
      <div class="ambient__veil" />
    </template>
  </div>
</template>

<style lang="scss" scoped>
.ambient {
  position: fixed;
  inset: 0;
  z-index: 0;
  overflow: hidden;
  // Тот же оттенок обложки, что у <html> (за статус-баром) — верх экрана и полоска одного цвета
  background: color-mix(in srgb, var(--c-bg) 74%, var(--ambient-tint, var(--c-bg)));
  transition: background-color 1s var(--ease);
  pointer-events: none;

  &--home {
    background: var(--c-bg);
    transition: none;
  }

  &__home-layer {
    position: absolute;
    inset: 0;
    background: var(--c-bg);

    .ambient__veil {
      background: linear-gradient(to bottom, color-mix(in srgb, var(--c-bg) 42%, transparent), color-mix(in srgb, var(--c-bg) 48%, transparent) 55%, var(--c-bg));
    }
  }

  &__blobs {
    position: absolute;
    inset: -20%;
    background:
      radial-gradient(40% 35% at 20% 15%, var(--c-accent-soft), transparent 70%),
      radial-gradient(35% 30% at 85% 30%, color-mix(in srgb, var(--c-accent) 10%, transparent), transparent 70%),
      radial-gradient(45% 40% at 60% 95%, var(--c-accent-soft), transparent 70%);
  }

  &__drift {
    position: absolute;
    inset: 0;
    overflow: hidden;

    @media (prefers-reduced-motion: reduce) {
      display: none;
    }
  }

  // Мягкие края рисует градиент, в цикле двигается только transform.
  &__spot {
    position: absolute;
    width: clamp(480px, 81%, 1200px);
    height: clamp(360px, 77%, 840px);
    background: radial-gradient(ellipse closest-side, var(--spot-color), transparent);
    will-change: transform;

    &--cover {
      left: 28%;
      top: 31%;
      --spot-color: color-mix(in srgb, var(--drift-cover) 83%, transparent);
      animation: ambient-cover-drift 26s ease-in-out infinite;
    }

    &--text {
      left: 57%;
      top: 37%;
      --spot-color: color-mix(in srgb, color-mix(in srgb, var(--drift-text) 61%, var(--c-bg)) 72%, transparent);
      animation: ambient-text-drift 30s ease-in-out infinite;
    }

    @include down(md) {
      &--cover { left: 42%; top: 23%; }
      &--text { left: 62%; top: 43%; }
    }

    @media (prefers-reduced-motion: reduce) {
      animation: none;
      will-change: auto;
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
  0%, 100% { transform: translate(-59%, -53%); }
  36% { transform: translate(-39%, -62%); }
  72% { transform: translate(-44%, -35%); }
}

@keyframes ambient-text-drift {
  0%, 100% { transform: translate(-42%, -41%); }
  31% { transform: translate(-54%, -61%); }
  69% { transform: translate(-65%, -41%); }
}

.ambient-home-enter-active {
  transition: opacity 500ms var(--ease);

  @media (prefers-reduced-motion: reduce) {
    transition: none;
  }
}

@media (prefers-reduced-motion: no-preference) {
  .ambient-home-enter-from {
    opacity: 0;
  }
}

.ambient-fade-enter-active,
.ambient-fade-leave-active {
  transition: opacity 1.2s var(--ease);
}

.ambient-fade-enter-from,
.ambient-fade-leave-to {
  opacity: 0;
}
</style>
