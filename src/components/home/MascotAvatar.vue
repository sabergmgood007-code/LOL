<script setup lang="ts">
import { computed } from 'vue'

import type { MascotMood } from '@/lib/phase'

const { mood = 'idle' } = defineProps<{
  mood?: MascotMood
}>()

// alert 与 idle 都是睁眼，只是 alert 眼睛睁得更大
const eyeSize = computed(() => (mood === 'alert' ? { rx: 9, ry: 14 } : { rx: 8, ry: 12 }))
</script>

<template>
  <svg class="mascot" viewBox="0 0 240 250" role="img" aria-label="看板娘">
    <!-- 后发：垂到两侧 -->
    <path
      class="hair-back"
      d="M120 28c-46 0-76 30-76 78 0 30 5 58 13 78 4 10 14 10 15-2l1-26h94l1 26c1 12 11 12 15 2 8-20 13-48 13-78 0-48-30-78-76-78Z"
    />
    <!-- 脖子与卫衣 -->
    <path class="skin" d="M109 164h22v20a11 11 0 0 1-22 0Z" />
    <path class="cloth" d="M62 250c0-44 24-72 58-72s58 28 58 72Z" />
    <path class="cloth-shade" d="M96 186c6 11 14 17 24 17s18-6 24-17c-6 6-14 9-24 9s-18-3-24-9Z" />
    <!-- 头 -->
    <circle class="skin" cx="120" cy="126" r="62" />
    <circle class="skin" cx="57" cy="134" r="9" />
    <circle class="skin" cx="183" cy="134" r="9" />
    <!-- 刘海：下沿是一缕缕的发尖 -->
    <path
      class="hair"
      d="M120 30C90 30 52 62 52 100L57 128C64 114 70 104 80 100C86 106 92 116 95 124C98 110 104 96 112 92C117 102 123 110 128 116C133 102 139 94 146 90C152 98 159 106 164 110C168 100 174 94 181 90C186 100 188 116 188 128L188 100C188 62 150 30 120 30Z"
    />
    <!-- 呆毛 -->
    <path class="hair" d="M116 32c-4-16 8-30 30-28-14 5-20 15-19 28Z" />
    <!-- 六边形发卡 -->
    <polygon class="pin" points="180,97 176,104 168,104 164,97 168,90 176,90" />

    <!-- 表情：随对局阶段切换 -->
    <Transition name="mood" mode="out-in">
      <g :key="mood">
        <template v-if="mood === 'cheerful'">
          <path class="stroke" d="M87 141c4-9 14-9 18 0" />
          <path class="stroke" d="M135 141c4-9 14-9 18 0" />
          <path class="mouth-open" d="M110 161c3 9 17 9 20 0Z" />
        </template>

        <template v-else-if="mood === 'sleepy'">
          <path class="stroke" d="M87 139c4 7 14 7 18 0" />
          <path class="stroke" d="M135 139c4 7 14 7 18 0" />
          <circle class="mouth" cx="120" cy="164" r="2.5" />
        </template>

        <template v-else-if="mood === 'focused'">
          <path class="eye" d="M86 138h20v2a10 9 0 0 1-20 0Z" />
          <path class="eye" d="M134 138h20v2a10 9 0 0 1-20 0Z" />
          <path class="stroke thin" d="M86 121l20 5" />
          <path class="stroke thin" d="M134 126l20-5" />
          <path class="stroke" d="M115 164h10" />
        </template>

        <template v-else>
          <ellipse class="eye" cx="96" cy="140" :rx="eyeSize.rx" :ry="eyeSize.ry" />
          <ellipse class="eye" cx="144" cy="140" :rx="eyeSize.rx" :ry="eyeSize.ry" />
          <circle class="glint" cx="99" cy="135" r="3" />
          <circle class="glint" cx="147" cy="135" r="3" />
          <path class="stroke thin" d="M87 121c4-3 12-3 16 0" />
          <path class="stroke thin" d="M137 121c4-3 12-3 16 0" />
          <circle v-if="mood === 'alert'" class="mouth" cx="120" cy="164" r="4" />
          <path v-else class="stroke" d="M113 163c3 3 11 3 14 0" />
        </template>
      </g>
    </Transition>

    <ellipse class="blush" cx="84" cy="154" rx="12" ry="5" />
    <ellipse class="blush" cx="156" cy="154" rx="12" ry="5" />
  </svg>
</template>

<style scoped>
.mascot {
  display: block;
  width: 100%;
  height: auto;
  overflow: visible;
}

.skin {
  fill: #ffe8dd;
}

.hair {
  fill: #f2a9c3;
}

.hair-back {
  fill: #df8aa8;
}

.cloth {
  fill: var(--mascot-cloth);
}

.cloth-shade {
  fill: var(--mascot-cloth-shade);
}

.pin {
  fill: #c9a24b;
}

.eye {
  fill: #4a2f38;
}

.glint {
  fill: #ffffff;
}

.stroke {
  fill: none;
  stroke: #4a2f38;
  stroke-width: 3.5;
  stroke-linecap: round;
}

.stroke.thin {
  stroke-width: 2.5;
}

.mouth,
.mouth-open {
  fill: #b4556b;
}

.blush {
  fill: var(--accent);
  opacity: 0.35;
}

/* 表情切换：只做淡入淡出，不做位移 */
.mood-enter-active,
.mood-leave-active {
  transition: opacity 150ms ease;
}

.mood-enter-from,
.mood-leave-to {
  opacity: 0;
}
</style>
