<script setup lang="ts">
import { useId } from 'vue'

const model = defineModel<boolean>({ default: false })

const { label, disabled = false } = defineProps<{
  /** 开关旁边显示的文字，同时作为无障碍名称 */
  label: string
  disabled?: boolean
}>()

const id = useId()
</script>

<template>
  <div class="toggle">
    <button
      :id="id"
      type="button"
      role="switch"
      class="toggle-track"
      :class="{ 'is-on': model }"
      :aria-checked="model"
      :aria-label="label"
      :disabled="disabled"
      @click="model = !model"
    >
      <span class="toggle-knob" />
    </button>
    <label class="toggle-label" :for="id">{{ label }}</label>
  </div>
</template>

<style scoped>
.toggle {
  display: inline-flex;
  align-items: center;
  gap: 10px;
}

.toggle-track {
  position: relative;
  width: 40px;
  height: 22px;
  padding: 0;
  border: 0;
  border-radius: 999px;
  background-color: var(--track);
  cursor: pointer;
  transition:
    background-color 150ms cubic-bezier(0.2, 0, 0, 1),
    transform 80ms ease-out;
}

.toggle-track.is-on {
  background-color: var(--accent-strong);
}

.toggle-track:active:not(:disabled) {
  transform: scale(0.96);
}

.toggle-track:disabled {
  cursor: not-allowed;
  opacity: 0.5;
}

.toggle-knob {
  position: absolute;
  top: 3px;
  left: 3px;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background-color: var(--knob);
  box-shadow: 0 1px 3px rgb(0 0 0 / 0.25);
  transition: transform 150ms cubic-bezier(0.2, 0, 0, 1);
}

.is-on .toggle-knob {
  transform: translateX(18px);
}

.toggle-label {
  font-size: 14px;
  font-weight: 500;
  color: var(--ink);
  cursor: pointer;
}
</style>
