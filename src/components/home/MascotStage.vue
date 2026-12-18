<script setup lang="ts">
import { shallowRef, useId } from 'vue'

import AppIcon from '@/components/icons/AppIcon.vue'
import type { MascotMood } from '@/lib/phase'

import MascotAvatar from './MascotAvatar.vue'

const { mood, message } = defineProps<{
  mood: MascotMood
  message: string
}>()

// 动效是否暂停：只属于这块舞台的本地界面状态
const paused = shallowRef(false)
const messageId = useId()
</script>

<template>
  <section class="stage panel">
    <p :id="messageId" class="stage-bubble">{{ message }}</p>

    <div class="stage-figure" :class="{ 'is-paused': paused }">
      <MascotAvatar :mood="mood" />
    </div>

    <!-- 循环动效超过 5 秒必须提供暂停控件（WCAG 2.2.2） -->
    <button
      type="button"
      class="stage-motion"
      :aria-pressed="paused"
      @click="paused = !paused"
    >
      <AppIcon :name="paused ? 'play' : 'pause'" :size="14" />
      <span>{{ paused ? '恢复动效' : '暂停动效' }}</span>
    </button>
  </section>
</template>

<style scoped>
.stage {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 20px 20px 44px;
  overflow: hidden;
}

/* 角色身后一圈主题色的光斑 */
.stage::before {
  content: '';
  position: absolute;
  top: 34%;
  left: 50%;
  width: 190px;
  height: 190px;
  border-radius: 50%;
  background-color: var(--glow);
  transform: translate(-50%, -50%);
}

.stage-bubble {
  position: relative;
  margin: 0 0 8px;
  padding: 10px 14px;
  max-width: 26em;
  border-radius: 12px;
  background-color: var(--surface-strong);
  border: 1px solid var(--line);
  font-size: 13px;
  line-height: 1.6;
  text-align: center;
  color: var(--ink);
}

.stage-figure {
  position: relative;
  width: 190px;
  margin-top: auto;
  transform-origin: 50% 100%;
  animation: breathe 3.4s ease-in-out infinite alternate;
}

.stage-figure.is-paused {
  animation-play-state: paused;
}

@keyframes breathe {
  from {
    transform: translateY(0);
  }
  to {
    transform: translateY(-4px);
  }
}

.stage-motion {
  position: absolute;
  right: 12px;
  bottom: 12px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 10px;
  border: 0;
  border-radius: 999px;
  background-color: transparent;
  font-size: 12px;
  letter-spacing: 0.01em;
  color: var(--muted);
  cursor: pointer;
  transition:
    background-color 150ms ease,
    color 150ms ease;
}

.stage-motion:hover {
  background-color: var(--surface-strong);
  color: var(--ink);
}
</style>
