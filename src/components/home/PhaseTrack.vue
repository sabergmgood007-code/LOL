<script setup lang="ts">
import { computed } from 'vue'

import { STAGES, type Stage } from '@/lib/phase'

const { stage, active } = defineProps<{
  stage: Stage
  /** 尚未连上客户端时整条轨道都是"未开始" */
  active: boolean
}>()

const currentIndex = computed(() => STAGES.findIndex((item) => item.id === stage))

function stateOf(index: number): 'is-done' | 'is-current' | 'is-todo' {
  if (!active || index > currentIndex.value) return 'is-todo'
  return index === currentIndex.value ? 'is-current' : 'is-done'
}
</script>

<template>
  <ol class="track" aria-label="对局进度">
    <li
      v-for="(item, index) in STAGES"
      :key="item.id"
      class="track-step"
      :class="stateOf(index)"
      :aria-current="active && index === currentIndex ? 'step' : undefined"
    >
      <span class="track-dot" />
      <span class="track-label">{{ item.label }}</span>
    </li>
  </ol>
</template>

<style scoped>
.track {
  display: flex;
  margin: 0;
  padding: 0;
  list-style: none;
}

.track-step {
  position: relative;
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
}

/* 连接线画在两个圆点之间 */
.track-step:not(:last-child)::after {
  content: '';
  position: absolute;
  top: 6px;
  left: calc(50% + 12px);
  right: calc(-50% + 12px);
  height: 2px;
  background-color: var(--track);
  opacity: 0.35;
}

.track-step.is-done::after {
  background-color: var(--accent-strong);
  opacity: 1;
}

.track-dot {
  width: 14px;
  height: 14px;
  border-radius: 50%;
  border: 2px solid var(--track);
  background-color: var(--bg);
  transition:
    background-color 150ms ease,
    border-color 150ms ease,
    transform 150ms cubic-bezier(0.2, 0, 0, 1);
}

.track-step.is-done .track-dot {
  border-color: var(--accent-strong);
  background-color: var(--accent-strong);
}

/* 当前环节：实心并放大；颜色之外还有大小和字重变化 */
.track-step.is-current .track-dot {
  border-color: var(--accent-strong);
  background-color: var(--accent-strong);
  transform: scale(1.25);
}

.track-label {
  font-size: 12px;
  letter-spacing: 0.01em;
  color: var(--muted);
}

.track-step.is-current .track-label {
  font-weight: 500;
  color: var(--ink);
}
</style>
