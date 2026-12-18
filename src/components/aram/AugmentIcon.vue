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
/* Riot 官方海克斯图标为纯白色透明底图腾，必须落在深色稀有度金属底框上才能清晰显示 */
.augment-icon {
  position: relative;
  display: inline-grid;
  place-items: center;
  flex: none;
  box-sizing: border-box;
  border: 1.5px solid #94a3b8;
  background: linear-gradient(145deg, #475569, #1e293b);
  box-shadow:
    inset 0 1px 0 rgb(255 255 255 / 0.24),
    0 3px 8px -4px rgb(0 0 0 / 0.45);
  overflow: hidden;
}

.augment-icon.is-silver {
  border-color: #cbd5e1;
  background: linear-gradient(145deg, #526071, #1f2937);
}

.augment-icon.is-gold {
  border-color: #fbbf24;
  background: linear-gradient(145deg, #c27803, #6b3406);
}

.augment-icon.is-prismatic {
  border-color: #f472b6;
  background: linear-gradient(135deg, #7c3aed, #db2777 54%, #0284c7);
}

.augment-icon-img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: contain;
  filter: drop-shadow(0 1px 2px rgb(0 0 0 / 0.45));
}

.augment-icon-fallback {
  display: grid;
  place-items: center;
  width: 100%;
  height: 100%;
  color: #ffffff;
}
</style>
