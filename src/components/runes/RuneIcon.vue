<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import AppIcon from '@/components/icons/AppIcon.vue'
import type { IconName } from '@/components/icons/paths'
import {
  runeDescriptionOf,
  runeDisplayNameOf,
  runeIconFallbackUrl,
  runeIconUrl,
  runePathOfPerkId,
  type RunePathId,
} from '@/lib/runes'

type RuneIconVariant = 'path' | 'keystone' | 'rune' | 'shard'

const {
  id,
  size = 32,
  variant = 'rune',
  active = true,
  pathId = undefined,
  title = undefined,
} = defineProps<{
  /** 真实 Riot 系别 / 符文 / 属性碎片 ID */
  id: number
  /** 像素尺寸，正方形 */
  size?: number
  variant?: RuneIconVariant
  /** 是否点亮：未选态降低饱和度与亮度，悬停平滑亮起 */
  active?: boolean
  /** 强制指定所属符文系主题色（默认按 id 自动推断） */
  pathId?: RunePathId
  /** 自定义 hover 提示；默认展示官方中文名与效果描述 */
  title?: string
}>()

/** 0 = Data Dragon 主源，1 = CommunityDragon 备源，2 = 温和回退 AppIcon */
const stage = ref<0 | 1 | 2>(0)

watch(
  () => id,
  () => {
    stage.value = 0
  },
)

const resolvedPathId = computed<RunePathId | 'shard'>(() => {
  if (pathId) return pathId
  if (variant === 'shard') return 'shard'
  return runePathOfPerkId(id)?.path.id ?? 'shard'
})

const currentSrc = computed(() => {
  if (stage.value === 0) {
    const primary = runeIconUrl(id)
    if (primary) return primary
  }
  if (stage.value <= 1) {
    const fallback = runeIconFallbackUrl(id)
    if (fallback) return fallback
  }
  return ''
})

const displayName = computed(() => runeDisplayNameOf(id))
const description = computed(() => runeDescriptionOf(id))

const tooltip = computed(() => {
  if (title) return title
  if (variant === 'path') return `${displayName.value}符文系`
  return description.value
    ? `${displayName.value}：${description.value}`
    : displayName.value
})

const fallbackIcon = computed<IconName>(() => {
  if (variant === 'path') return 'shield'
  if (variant === 'keystone') return 'crown'
  if (variant === 'shard') return 'crosshair'
  return 'sparkles'
})

const paddingPx = computed(() => {
  if (variant === 'shard') return Math.max(2, Math.round(size * 0.13))
  if (variant === 'path') return Math.max(2, Math.round(size * 0.15))
  if (variant === 'keystone') return Math.max(3, Math.round(size * 0.13))
  return Math.max(2, Math.round(size * 0.13))
})

const fallbackIconSize = computed(() => Math.max(10, Math.round(size * 0.48)))

function onImageError() {
  if (stage.value === 0) {
    stage.value = 1
    return
  }
  stage.value = 2
}
</script>

<template>
  <span
    class="rune-icon"
    :class="[
      `is-${variant}`,
      { 'is-active': active, 'is-inactive': !active, 'is-compact': size <= 22 },
    ]"
    :data-path="resolvedPathId"
    :data-rune-id="id"
    :data-variant="variant"
    :style="{
      width: `${size}px`,
      height: `${size}px`,
      padding: `${paddingPx}px`,
    }"
    :title="tooltip"
    aria-hidden="true"
  >
    <img
      v-if="stage < 2 && currentSrc"
      class="rune-icon-img"
      :src="currentSrc"
      alt=""
      :width="size"
      :height="size"
      draggable="false"
      @error="onImageError"
    />
    <span v-else class="rune-icon-fallback">
      <AppIcon :name="fallbackIcon" :size="fallbackIconSize" />
    </span>
  </span>
</template>

<style scoped>
/*
 * 与 AugmentIcon 同一套深黑曜石金属徽章语言：
 * 暗底 radial-gradient + 细金属边框 + 内高光；激活时点亮所属符文系主题色光环与清晰原色，
 * 未选态降低饱和度与亮度（grayscale(0.75) opacity(0.55)），悬停时平滑亮起。
 */
.rune-icon {
  --rune-color: #c8aa6e;
  position: relative;
  display: inline-grid;
  place-items: center;
  flex: none;
  box-sizing: border-box;
  border-radius: 50%;
  border: 1.5px solid color-mix(in srgb, var(--rune-color) 52%, #6c7789);
  background: radial-gradient(circle at 50% 24%, #283040 0%, #151923 76%);
  box-shadow:
    inset 0 1px 0 rgb(255 255 255 / 0.14),
    0 3px 8px -5px rgb(0 0 0 / 0.55);
  overflow: hidden;
  transition:
    border-color 180ms ease,
    box-shadow 180ms ease,
    transform 180ms ease,
    filter 180ms ease;
}

.rune-icon[data-path='precision'] {
  --rune-color: #c8aa6e;
}

.rune-icon[data-path='domination'] {
  --rune-color: #e05263;
}

.rune-icon[data-path='sorcery'] {
  --rune-color: #7c8cf8;
}

.rune-icon[data-path='resolve'] {
  --rune-color: #4ec97b;
}

.rune-icon[data-path='inspiration'] {
  --rune-color: #49c4d6;
}

.rune-icon.is-path {
  border-width: 1.5px;
  background: radial-gradient(circle at 50% 22%, #2a3242 0%, #12161f 78%);
}

.rune-icon.is-keystone {
  border-width: 2px;
}

.rune-icon.is-shard {
  border-radius: 50%;
  background: radial-gradient(circle at 50% 22%, #2b303b 0%, #131720 78%);
}

.rune-icon.is-active {
  border-color: var(--rune-color);
  box-shadow:
    inset 0 1px 0 rgb(255 255 255 / 0.18),
    0 0 0 2px color-mix(in srgb, var(--rune-color) 28%, transparent),
    0 0 12px -2px color-mix(in srgb, var(--rune-color) 62%, transparent),
    0 4px 10px -5px rgb(0 0 0 / 0.6);
}

.rune-icon.is-keystone.is-active {
  box-shadow:
    inset 0 1px 0 rgb(255 255 255 / 0.2),
    0 0 0 3px color-mix(in srgb, var(--rune-color) 30%, transparent),
    0 0 18px -2px color-mix(in srgb, var(--rune-color) 70%, transparent),
    0 6px 14px -6px rgb(0 0 0 / 0.6);
}

.rune-icon.is-inactive {
  border-color: color-mix(in srgb, #7a8496 60%, #3b4353);
  box-shadow:
    inset 0 1px 0 rgb(255 255 255 / 0.08),
    0 2px 6px -4px rgb(0 0 0 / 0.5);
}

/* 18px~22px 小尺寸胶囊图标大幅收紧光晕，避免浅色卡片上糊成一圈荧光光斑 */
.rune-icon.is-compact {
  border-width: 1px;
}

.rune-icon.is-compact.is-active {
  box-shadow:
    inset 0 1px 0 rgb(255 255 255 / 0.16),
    0 0 0 1px color-mix(in srgb, var(--rune-color) 32%, transparent),
    0 0 5px -2px color-mix(in srgb, var(--rune-color) 45%, transparent);
}

.rune-icon-img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: contain;
  user-select: none;
  filter: drop-shadow(0 1px 2px rgb(0 0 0 / 0.55));
  transition:
    filter 200ms ease,
    opacity 200ms ease,
    transform 200ms ease;
}

.rune-icon.is-active .rune-icon-img {
  filter: brightness(1.04) saturate(1.05) drop-shadow(0 0 3px color-mix(in srgb, var(--rune-color) 38%, transparent));
}

.rune-icon.is-inactive .rune-icon-img {
  filter: grayscale(0.75) brightness(0.82);
  opacity: 0.55;
}

.rune-icon.is-inactive:hover .rune-icon-img {
  filter: grayscale(0) brightness(1.02);
  opacity: 1;
}

.rune-icon.is-inactive:hover {
  border-color: color-mix(in srgb, var(--rune-color) 68%, #6c7789);
  box-shadow:
    inset 0 1px 0 rgb(255 255 255 / 0.16),
    0 0 10px -3px color-mix(in srgb, var(--rune-color) 55%, transparent);
}

.rune-icon.is-shard.is-inactive .rune-icon-img {
  filter: grayscale(0.75) brightness(0.84);
  opacity: 0.55;
}

.rune-icon.is-shard.is-inactive:hover .rune-icon-img {
  filter: grayscale(0) brightness(1.04);
  opacity: 1;
}

.rune-icon-fallback {
  display: grid;
  place-items: center;
  width: 100%;
  height: 100%;
  color: color-mix(in srgb, var(--rune-color) 78%, #ffffff);
}

.rune-icon.is-inactive .rune-icon-fallback {
  opacity: 0.55;
  filter: grayscale(0.6);
}

@media (prefers-reduced-motion: reduce) {
  .rune-icon,
  .rune-icon-img {
    transition: none;
  }
}
</style>
