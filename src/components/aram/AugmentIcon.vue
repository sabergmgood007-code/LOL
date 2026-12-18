<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import AppIcon from '@/components/icons/AppIcon.vue'
import { rarityOf } from '@/lib/aram'
import type { AugmentRecord } from '@/types/ipc'

const {
  augment,
  size = 36,
  title = undefined,
} = defineProps<{
  augment: AugmentRecord
  size?: number
  title?: string
}>()

const failed = ref(false)
const triedLarge = ref(false)
const rarity = computed(() => rarityOf(augment.rarity))
const fallbackIconSize = computed(() => Math.max(11, Math.round(size * 0.52)))
const paddingPx = computed(() => Math.max(2, Math.round(size * 0.12)))
const tooltip = computed(() => title ?? augment.name)
const currentSrc = computed(() => {
  if (!augment.iconUrl) return ''
  if (triedLarge.value && augment.iconUrl.endsWith('_small.png')) {
    return `${augment.iconUrl.slice(0, -'_small.png'.length)}_large.png`
  }
  return augment.iconUrl
})

function onImageError() {
  if (!triedLarge.value && augment.iconUrl.endsWith('_small.png')) {
    triedLarge.value = true
    return
  }
  failed.value = true
}

watch(
  () => augment.iconUrl,
  () => {
    failed.value = false
    triedLarge.value = false
  },
)
</script>

<template>
  <span
    class="augment-icon"
    :class="`is-${rarity}`"
    :style="{
      width: `${size}px`,
      height: `${size}px`,
      padding: `${paddingPx}px`,
      borderRadius: `${Math.max(5, Math.round(size * 0.24))}px`,
    }"
    :title="tooltip"
    :data-augment-id="augment.id"
  >
    <img
      v-if="!failed && currentSrc"
      class="augment-icon-img"
      :src="currentSrc"
      :alt="augment.name"
      :width="size"
      :height="size"
      loading="lazy"
      @error="onImageError"
    />
    <span v-else class="augment-icon-fallback" aria-hidden="true">
      <AppIcon name="sparkles" :size="fallbackIconSize" />
    </span>
  </span>
</template>

<style scoped>
/*
 * Riot 海克斯图标原图是「纯白中心 + 半透明深灰外翼」透明图腾：
 * 必须落在深黑曜石暗底上，灰翼自然融成雕刻阴影；再用细边框、柔和底晕与图腾微调色区分银/金/棱彩。
 */
.augment-icon {
  position: relative;
  display: inline-grid;
  place-items: center;
  flex: none;
  box-sizing: border-box;
  border: 1.5px solid #9aa7b8;
  background: radial-gradient(circle at 50% 24%, #283040 0%, #151923 76%);
  box-shadow:
    inset 0 1px 0 rgb(255 255 255 / 0.14),
    0 3px 8px -5px rgb(0 0 0 / 0.55);
  overflow: hidden;
}

.augment-icon.is-silver {
  border-color: #a6b4c7;
  background: radial-gradient(circle at 50% 22%, #2c3545 0%, #161b25 78%);
}

.augment-icon.is-gold {
  border-color: #dfb153;
  background: radial-gradient(circle at 50% 22%, #3a2e19 0%, #18140d 78%);
  box-shadow:
    inset 0 1px 0 rgb(255 232 170 / 0.22),
    0 3px 10px -5px rgb(196 140 34 / 0.55);
}

.augment-icon.is-prismatic {
  border: 1.5px solid transparent;
  background:
    radial-gradient(circle at 50% 22%, #2b2142 0%, #141726 78%) padding-box,
    linear-gradient(135deg, #6ee7f9 0%, #a78bfa 50%, #f472b6 100%) border-box;
  box-shadow:
    inset 0 1px 0 rgb(224 204 255 / 0.22),
    0 3px 10px -5px rgb(167 139 250 / 0.55);
}

.augment-icon-img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: contain;
  filter: drop-shadow(0 1px 2px rgb(0 0 0 / 0.55));
}

.augment-icon.is-silver .augment-icon-img {
  filter: brightness(1.04) drop-shadow(0 0 3px rgb(203 213 225 / 0.28));
}

.augment-icon.is-gold .augment-icon-img {
  filter: sepia(0.62) saturate(2.3) hue-rotate(-6deg) brightness(1.06)
    drop-shadow(0 0 4px rgb(245 194 84 / 0.35));
}

.augment-icon.is-prismatic .augment-icon-img {
  filter: brightness(1.08) drop-shadow(0 0 5px rgb(196 140 255 / 0.55));
}

.augment-icon-fallback {
  display: grid;
  place-items: center;
  width: 100%;
  height: 100%;
  color: #e2e8f0;
}

.augment-icon.is-gold .augment-icon-fallback {
  color: #f6cf77;
}

.augment-icon.is-prismatic .augment-icon-fallback {
  color: #e0c3fc;
}
</style>
