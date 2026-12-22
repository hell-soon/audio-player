import type { InjectionKey, Ref } from 'vue'

export const inlineControlsKey: InjectionKey<{
  element: Ref<HTMLElement | null>
  visible: Readonly<Ref<boolean>>
}> = Symbol('inline-player-controls')
