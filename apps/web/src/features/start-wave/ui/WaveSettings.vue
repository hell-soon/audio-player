<script setup lang="ts">
import { usePlayer } from '@/entities/player'
import { UiButton, useToast } from '@/shared/ui'
import { DIVERSITY, MOODS, useWaveSettings } from '../model/wave-settings'

const props = defineProps<{ canTune: boolean }>()
const emit = defineEmits<{ started: [] }>()
const player = usePlayer()
const toast = useToast()
const { mood, diversity, apply } = useWaveSettings()
const selectedMood = ref(mood.value)
const selectedDiversity = ref(diversity.value)
const saving = ref(false)

async function start() {
  if (saving.value || player.waveStartStatus.value) return
  if (props.canTune) {
    player.unlock()
    saving.value = true
    try {
      await apply(selectedMood.value, selectedDiversity.value)
    }
    catch {
      toast.error('Не удалось изменить настройки волны')
      return
    }
    finally {
      saving.value = false
    }
  }
  emit('started')
  player.startWave()
}
</script>

<template>
  <form class="tune" @submit.prevent="start">
    <fieldset v-if="canTune" class="tune__group" :disabled="saving">
      <legend>Настроение</legend>
      <div class="tune__chips">
        <label v-for="m in MOODS" :key="m.value" class="tune__choice">
          <input v-model="selectedMood" type="radio" name="wave-mood" :value="m.value">
          <span>{{ m.label }}</span>
        </label>
      </div>
    </fieldset>
    <fieldset v-if="canTune" class="tune__group" :disabled="saving">
      <legend>Характер</legend>
      <div class="tune__chips">
        <label v-for="d in DIVERSITY" :key="d.value" class="tune__choice">
          <input v-model="selectedDiversity" type="radio" name="wave-diversity" :value="d.value">
          <span>{{ d.label }}</span>
        </label>
      </div>
    </fieldset>
    <p v-else class="tune__hint">Выбор настроения и характера доступен с Яндекс Музыкой.</p>
    <UiButton type="submit" variant="primary" :loading="saving" :disabled="!!player.waveStartStatus.value">
      Запустить волну
    </UiButton>
  </form>
</template>

<style lang="scss" scoped>
.tune {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  justify-items: start;
  gap: var(--space-4);

  &__group {
    min-width: 0;
    margin: 0;
    padding: 0;
    border: 0;
  }

  legend,
  &__hint {
    color: var(--c-text-muted);
    font-size: var(--fs-sm);
  }

  legend {
    margin-bottom: var(--space-2);
    font-weight: 600;
  }

  &__chips {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }

  &__choice {
    position: relative;
    cursor: pointer;

    input {
      @include visually-hidden;
    }

    span {
      display: flex;
      align-items: center;
      min-height: 36px;
      padding-inline: var(--space-3);
      border-radius: var(--radius-full);
      background: var(--c-surface);
      font-size: var(--fs-sm);
      font-weight: 500;
    }

    @include hover {
      span {
        background: var(--c-surface-hover);
      }
    }

    input:checked + span {
      background: var(--c-accent);
      color: var(--c-on-accent);
    }

    input:focus-visible + span {
      outline: 2px solid var(--c-accent);
      outline-offset: 2px;
    }
  }
}
</style>
