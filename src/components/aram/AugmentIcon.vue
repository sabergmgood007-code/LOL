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
const rarity = computed(() => rarityOf(augment.rarity))
const fallbackIconSize = computed(() => Math.max(11, Math.round(size * 0.52)))
const tooltip = computed(() => title ?? augment.name)

watch(
  () => augment.iconUrl,
  () => {
    failed.value = false
  },
)
</script>

<template>
  <span
    class="augment-icon"
    :class="`is-${rarity}`"
    :style="{ width: `${size}px`, height: `${size}px`, borderRadius: `${Math.max(4, Math.round(size * 0.24))}px` }"
    :title="tooltip"
    :data-augment-id="augment.id"
  >
    <img
      v-if="!failed && augment.iconUrl"
      class="augment-icon-img"
      :src="augment.iconUrl"
      :alt="augment.name"
      :width="size"
      :height="size"
      loading="lazy"
      @error="failed = true"
    />
    <span v-else class="augment-icon-fallback" aria-hidden="true">
      <AppIcon name="sparkles" :size="fallbackIconSize" />
    </span>
  </span>
</template>

<style scoped>
.augment-icon {
  position: relative;
  display: inline-grid;
  place-items: center;
  flex: none;
  border: 1px solid var(--line);
  background-color: var(--surface-strong);
  overflow: hidden;
}

.augment-icon.is-silver {
  border-color: color-mix(in srgb, var(--muted) 45%, var(--line));
}

.augment-icon.is-gold {
  border-color: color-mix(in srgb, var(--warn) 55%, var(--line));
}

.augment-icon.is-prismatic {
  border-color: color-mix(in srgb, var(--accent) 55%, var(--info));
}

.augment-icon-img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.augment-icon-fallback {
  display: grid;
  place-items: center;
  width: 100%;
  height: 100%;
  color: var(--on-accent);
  background: linear-gradient(
    135deg,
    color-mix(in srgb, var(--accent-strong) 78%, var(--info)),
    var(--accent-strong)
  );
}
</style>
