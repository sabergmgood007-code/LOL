<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { storeToRefs } from 'pinia'

import mascotAvatar from '@/assets/images/mascot-akari-avatar.png'
import { championSquareUrl } from '@/lib/assets'
import { useAutomationStore } from '@/stores/automation'

const automationStore = useAutomationStore()
const { mascot, loaded } = storeToRefs(automationStore)

onMounted(() => {
  void automationStore.ensureLoaded()
})

const AVATAR_OPTIONS = [
  { id: 'default', name: 'Akari 默认头像', image: mascotAvatar },
  { id: 'ahri', name: '阿狸 · 九尾妖狐', image: championSquareUrl('Ahri') },
  { id: 'lux', name: '拉克丝 · 光辉女郎', image: championSquareUrl('Lux') },
  { id: 'jinx', name: '金克丝 · 暴走萝莉', image: championSquareUrl('Jinx') },
  { id: 'kaisa', name: '卡莎 · 虚空之女', image: championSquareUrl('KaiSa') },
] as const

const FREQUENCY_LABELS: Record<string, string> = {
  quiet: '安静',
  normal: '适中',
  active: '活跃',
}

const frequencyOptions = computed(() => {
  const current = mascot.value.interactionFrequency
  const known = ['quiet', 'normal', 'active']
  const options = known.map((id) => ({ id, label: FREQUENCY_LABELS[id] ?? id }))
  if (!known.includes(current)) options.push({ id: current, label: current })
  return options
})

function selectAvatar(avatarId: string) {
  if (!loaded.value) return
  void automationStore.updateMascot({ avatarId })
}

function onFrequencyChange(event: Event) {
  if (!loaded.value) return
  const value = (event.target as HTMLSelectElement).value
  void automationStore.updateMascot({ interactionFrequency: value })
}

function onOpacityInput(event: Event) {
  if (!loaded.value) return
  const value = Number((event.target as HTMLInputElement).value)
  void automationStore.updateMascot({ uiOpacity: value })
}

const rangeProgress = computed(() => {
  const value = Math.min(100, Math.max(70, mascot.value.uiOpacity))
  return `${((value - 70) / 30) * 100}%`
})
</script>

<template>
  <div class="mascot-prefs">
    <div class="mascot-field mascot-field-avatar">
      <span class="mascot-field-label">选择表情 / 立绘</span>
      <div class="avatar-options" role="group" aria-label="看板娘头像">
        <button
          v-for="option in AVATAR_OPTIONS"
          :key="option.id"
          type="button"
          class="avatar-option"
          :class="{ 'is-active': mascot.avatarId === option.id }"
          :aria-pressed="mascot.avatarId === option.id"
          :aria-label="option.name"
          :title="option.name"
          @click="selectAvatar(option.id)"
        >
          <img :src="option.image" :alt="option.name" width="36" height="36" loading="lazy" />
        </button>
      </div>
      <span class="mascot-field-hint">当前：{{ AVATAR_OPTIONS.find((item) => item.id === mascot.avatarId)?.name ?? mascot.avatarId }}</span>
    </div>

    <div class="mascot-field">
      <label class="mascot-field-label" for="mascot-frequency">互动频率</label>
      <select
        id="mascot-frequency"
        class="mascot-select"
        :value="mascot.interactionFrequency"
        :disabled="!loaded"
        @change="onFrequencyChange"
      >
        <option v-for="option in frequencyOptions" :key="option.id" :value="option.id">
          {{ option.label }}
        </option>
      </select>
      <span class="mascot-field-hint">仅保存偏好，看板娘语音互动仍在开发中</span>
    </div>

    <div class="mascot-field mascot-field-opacity">
      <div class="mascot-field-head">
        <label class="mascot-field-label" for="mascot-opacity">UI 透明度</label>
        <span class="mascot-opacity-value">{{ mascot.uiOpacity }}%</span>
      </div>
      <input
        id="mascot-opacity"
        class="opacity-range"
        type="range"
        min="70"
        max="100"
        step="1"
        :value="mascot.uiOpacity"
        :disabled="!loaded"
        :style="{ '--range-progress': rangeProgress }"
        aria-label="UI 透明度"
        @input="onOpacityInput"
      />
      <span class="mascot-field-hint">70% ~ 100%，实时作用于所有面板并自动保存</span>
    </div>
  </div>
</template>

<style scoped>
.mascot-prefs {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 14px 18px;
}

.mascot-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.mascot-field-avatar {
  grid-column: 1 / -1;
}

.mascot-field-opacity {
  grid-column: auto;
}

.mascot-field-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}

.mascot-field-label {
  font-size: 12px;
  font-weight: 500;
  color: var(--ink);
}

.mascot-opacity-value {
  font-family: var(--font-num);
  font-size: 12px;
  color: var(--accent-ink);
}

.mascot-field-hint {
  font-size: 11px;
  line-height: 1.5;
  color: var(--muted);
}

.avatar-options {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}

.avatar-option {
  padding: 2px;
  border-radius: 50%;
  border: 2px solid transparent;
  background: transparent;
  line-height: 0;
  cursor: pointer;
  opacity: 0.78;
  transition:
    border-color 150ms ease,
    opacity 150ms ease,
    transform 150ms ease;
}

.avatar-option img {
  display: block;
  width: 34px;
  height: 34px;
  border-radius: 50%;
  background-color: var(--surface-strong);
  object-fit: cover;
}

.avatar-option:hover {
  opacity: 1;
  transform: translateY(-1px);
}

.avatar-option.is-active {
  border-color: var(--accent);
  opacity: 1;
  box-shadow: 0 4px 10px -6px var(--accent);
}

.mascot-select {
  width: 100%;
  padding: 7px 10px;
  border-radius: 9px;
  border: 1px solid var(--line);
  background-color: var(--surface-strong);
  font: inherit;
  font-size: 13px;
  color: var(--ink);
  cursor: pointer;
}

.mascot-select:disabled {
  cursor: not-allowed;
  opacity: 0.6;
}

.opacity-range {
  width: 100%;
  height: 6px;
  margin: 4px 0 2px;
  border-radius: 999px;
  appearance: none;
  background: linear-gradient(
    to right,
    var(--accent) 0 var(--range-progress, 100%),
    color-mix(in srgb, var(--muted) 26%, transparent) var(--range-progress, 100%) 100%
  );
  cursor: pointer;
}

.opacity-range:disabled {
  cursor: not-allowed;
  opacity: 0.6;
}

.opacity-range::-webkit-slider-thumb {
  appearance: none;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background-color: var(--knob);
  border: 2px solid var(--accent-strong);
  box-shadow: 0 2px 6px rgb(var(--shadow-rgb) / 0.25);
}

.opacity-range::-moz-range-thumb {
  width: 14px;
  height: 14px;
  border-radius: 50%;
  background-color: var(--knob);
  border: 2px solid var(--accent-strong);
  box-shadow: 0 2px 6px rgb(var(--shadow-rgb) / 0.25);
}

@media (max-width: 420px) {
  .mascot-prefs {
    grid-template-columns: minmax(0, 1fr);
  }

  .mascot-field-avatar,
  .mascot-field-opacity {
    grid-column: auto;
  }
}
</style>
