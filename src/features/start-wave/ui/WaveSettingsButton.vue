<script setup lang="ts">
import { SlidersHorizontal } from 'lucide-vue-next'
import { usePlayer } from '@/entities/player'
import { UiButton, UiDialog, useToast } from '@/shared/ui'
import { DIVERSITY, MOODS, useWaveSettings, type WaveDiversity, type WaveMood } from '../model/wave-settings'

const p = usePlayer()
const toast = useToast()
const { mood, diversity, apply } = useWaveSettings()
const open = ref(false)
const saving = ref(false)
const selectedMood = ref<WaveMood>('all')
const selectedDiversity = ref<WaveDiversity>('default')

function show() {
  selectedMood.value = mood.value
  selectedDiversity.value = diversity.value
  open.value = true
}

async function start() {
  p.unlock()
  saving.value = true
  try {
    await apply(selectedMood.value, selectedDiversity.value)
    open.value = false
    p.startWave()
  }
  catch {
    toast.error('Не удалось изменить настройки волны')
  }
  finally {
    saving.value = false
  }
}
</script>

<template>
  <UiButton :disabled="!!p.waveStartStatus.value" @click="show">
    <template #icon><SlidersHorizontal aria-hidden="true" /></template>
    Сменить волну
  </UiButton>

  <UiDialog v-model:open="open" title="Сменить волну">
    <div class="tune">
      <section class="tune__group">
        <h3 class="tune__label">
          Настроение
        </h3>
        <div class="tune__chips" role="radiogroup" aria-label="Настроение">
          <button
            v-for="m in MOODS"
            :key="m.value"
            type="button"
            role="radio"
            class="tune__chip"
            :aria-checked="selectedMood === m.value"
            @click="selectedMood = m.value"
          >
            {{ m.label }}
          </button>
        </div>
      </section>
      <section class="tune__group">
        <h3 class="tune__label">
          Характер
        </h3>
        <div class="tune__chips" role="radiogroup" aria-label="Характер">
          <button
            v-for="d in DIVERSITY"
            :key="d.value"
            type="button"
            role="radio"
            class="tune__chip"
            :aria-checked="selectedDiversity === d.value"
            @click="selectedDiversity = d.value"
          >
            {{ d.label }}
          </button>
        </div>
      </section>
      <UiButton variant="primary" :loading="saving" @click="start">Запустить волну</UiButton>
    </div>
  </UiDialog>
</template>

<style lang="scss" scoped>
.tune {
  display: grid;
  gap: var(--space-5);

  &__group {
    display: grid;
    gap: var(--space-2);
  }

  &__label {
    color: var(--c-text-muted);
    font-size: var(--fs-sm);
    font-weight: 600;
  }

  &__chips {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }

  &__chip {
    @include reset-button;
    @include focus-ring;

    height: 36px;
    padding: 0 var(--space-4);
    border-radius: var(--radius-full);
    background: var(--c-surface);
    font-size: var(--fs-sm);
    font-weight: 500;
    transition: background-color var(--dur-fast) var(--ease), color var(--dur-fast);

    @include hover {
      background: var(--c-surface-hover);
    }

    &[aria-checked='true'] {
      background: var(--c-accent);
      color: var(--c-on-accent);
    }
  }

}
</style>
