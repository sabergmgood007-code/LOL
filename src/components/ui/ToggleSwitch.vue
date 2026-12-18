<script setup lang="ts">
import { useId } from 'vue'

const model = defineModel<boolean>({ default: false })

const { label, disabled = false, hideLabel = false } = defineProps<{
  /** 开关的无障碍名称；未隐藏时也显示在开关旁边 */
  label: string
  disabled?: boolean
  /** 行内已有标题时只保留开关本体，label 仍作为 aria-label 使用 */
  hideLabel?: boolean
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
    <label v-if="!hideLabel" class="toggle-label" :for="id">{{ label }}</label>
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
  flex: none;
  width: 42px;
  height: 24px;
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
  width: 18px;
  height: 18px;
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
