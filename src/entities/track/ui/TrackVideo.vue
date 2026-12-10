<script setup lang="ts">
/**
 * Анимированная обложка трека Яндекса («видеошот»): ложится поверх обычной обложки
 * и проявляется, только когда видео реально пошло. Нет видео / ошибка — остаётся обложка.
 * Без звука, по кругу; пауза вместе с музыкой. Не грузится при «Экономии трафика» и reduced motion.
 */
const props = defineProps<{ track: Track, playing: boolean }>()

const url = ref<string | null>(null)
const ready = ref(false)
const video = ref<HTMLVideoElement | null>(null)
const cache = useState<Record<string, string | null>>('track-video', () => ({}))

const visible = ref(false)
const motionAllowed = ref(false)
const trackId = computed(() => motionAllowed.value && props.track.source === 'yandex' ? props.track.sourceId : null)
const shouldPlay = computed(() => Boolean(trackId.value) && props.playing && visible.value)

let motionPreference: MediaQueryList | undefined

function updateVisibility() {
  visible.value = !document.hidden
}

function updateMotion() {
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection
  motionAllowed.value = !motionPreference?.matches && !connection?.saveData
}

onMounted(() => {
  motionPreference = matchMedia('(prefers-reduced-motion: reduce)')
  motionPreference.addEventListener('change', updateMotion)
  document.addEventListener('visibilitychange', updateVisibility)
  updateMotion()
  updateVisibility()
})

onBeforeUnmount(() => {
  motionPreference?.removeEventListener('change', updateMotion)
  document.removeEventListener('visibilitychange', updateVisibility)
})

watch(trackId, () => {
  url.value = null
  ready.value = false
})

watch([trackId, shouldPlay], async ([id, active], _previous, onCleanup) => {
  if (!id || !active || url.value) return
  if (id in cache.value) {
    url.value = cache.value[id] ?? null
    return
  }

  const controller = new AbortController()
  onCleanup(() => controller.abort())
  try {
    const result = await $fetch<{ url: string | null }>(`/api/yandex/track-video/${encodeURIComponent(id)}`, {
      signal: controller.signal,
    })
    if (controller.signal.aborted) return
    cache.value[id] = result.url
    url.value = result.url
  }
  catch {
    // Обложка уже видна. Сбой запроса не считаем отсутствием видео.
  }
})

watch(video, (element, _previous, onCleanup) => {
  if (!element) return
  onCleanup(() => {
    element.pause()
    element.removeAttribute('src')
    element.load()
  })
}, { flush: 'post' })

watch([video, shouldPlay], ([element, active]) => {
  if (!element) return
  if (active) void element.play().catch(() => {})
  else {
    ready.value = false
    element.pause()
  }
}, { flush: 'post' })

function setReady(event: Event, playing: boolean) {
  if (event.currentTarget === video.value) ready.value = playing && shouldPlay.value
}

function onError(event: Event) {
  if (event.currentTarget !== video.value) return
  ready.value = false
  url.value = null
}
</script>

<template>
  <video
    v-if="url"
    ref="video"
    :key="track.uid"
    class="track-video"
    :class="{ 'is-ready': ready && shouldPlay }"
    :src="url"
    muted
    loop
    playsinline
    preload="none"
    aria-hidden="true"
    disablepictureinpicture
    @playing="setReady($event, true)"
    @waiting="setReady($event, false)"
    @pause="setReady($event, false)"
    @error="onError"
  />
</template>

<style lang="scss" scoped>
.track-video {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  border-radius: inherit;
  object-fit: cover;
  opacity: 0;
  transition: opacity 0.6s var(--ease);
  pointer-events: none;

  &.is-ready {
    opacity: 1;
  }
}
</style>
