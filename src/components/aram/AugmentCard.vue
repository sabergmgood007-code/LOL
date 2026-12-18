<script setup lang="ts">
import { computed, ref } from 'vue'

import AppIcon from '@/components/icons/AppIcon.vue'
import AugmentIcon from '@/components/aram/AugmentIcon.vue'
import { formatRate, rarityLabel, rarityOf } from '@/lib/aram'
import type { AugmentRecord } from '@/types/ipc'

const {
  augment,
  winRate = null,
  pickRate = null,
  playCount = 0,
  inAramPool = false,
  recommended = true,
} = defineProps<{
  augment: AugmentRecord
  /** 0..1；词典补充条目可能没有该英雄数据 */
  winRate?: number | null
  /** 0..1 */
  pickRate?: number | null
  playCount?: number
  inAramPool?: boolean
  recommended?: boolean
}>()

const expanded = ref(false)
const rarity = computed(() => rarityOf(augment.rarity))
const rarityText = computed(() => rarityLabel(augment.rarity))
const hasStats = computed(() => winRate !== null && winRate !== undefined)
const tooltip = computed(() =>
  [augment.name, augment.description].filter(Boolean).join('：'),
)
</script>

<template>
  <button
    type="button"
    class="augment-card"
    :class="[`is-${rarity}`, { 'is-expanded': expanded, 'is-catalog': !recommended }]"
    :aria-expanded="expanded"
    :title="tooltip"
    :data-rarity="augment.rarity"
    @click="expanded = !expanded"
  >
    <span class="augment-main">
      <AugmentIcon :augment="augment" :size="38" />

      <span class="augment-body">
        <span class="augment-title-row">
          <span class="augment-name">{{ augment.name }}</span>
          <span class="rarity-pill" :class="`is-${rarity}`">{{ rarityText }}</span>
        </span>

        <span class="augment-tags">
          <span v-if="inAramPool" class="aram-tag">大乱斗可用</span>
          <span v-else class="pool-tag">非大乱斗池</span>
          <span v-if="!recommended" class="catalog-tag">词典速查</span>
          <span v-if="playCount > 0" class="pick-count">{{ playCount }} 场</span>
        </span>

        <span class="augment-stats">
          <span class="augment-stat">
            <strong :class="{ 'is-empty': !hasStats }">{{ hasStats ? formatRate(winRate) : '--' }}</strong>
            <small>胜率</small>
          </span>
          <span class="augment-stat">
            <strong :class="{ 'is-empty': !hasStats }">{{ hasStats ? formatRate(pickRate) : '--' }}</strong>
            <small>选取率</small>
          </span>
          <span class="augment-expand-hint" aria-hidden="true">
            <AppIcon name="chevronDown" :size="12" :class="{ 'is-open': expanded }" />
          </span>
        </span>
      </span>
    </span>

    <span v-if="expanded" class="augment-desc">{{ augment.description || '暂无效果描述' }}</span>
  </button>
</template>

<style scoped>
.augment-card {
  display: flex;
  flex-direction: column;
  gap: 7px;
  width: 100%;
  padding: 9px 10px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background-color: color-mix(in srgb, var(--surface-strong) 72%, transparent);
  color: var(--ink);
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition:
    border-color 150ms ease,
    background-color 150ms ease,
    box-shadow 150ms ease;
}

.augment-card:hover {
  border-color: color-mix(in srgb, var(--accent) 50%, var(--line));
  background-color: color-mix(in srgb, var(--surface-strong) 90%, transparent);
}

.augment-card.is-silver {
  border-color: color-mix(in srgb, var(--muted) 34%, var(--line));
}

.augment-card.is-gold {
  border-color: color-mix(in srgb, var(--warn) 42%, var(--line));
  background-color: color-mix(in srgb, var(--gold-soft) 34%, var(--surface-strong));
}

.augment-card.is-prismatic {
  border-color: color-mix(in srgb, var(--accent) 42%, var(--info));
  background: linear-gradient(
    135deg,
    color-mix(in srgb, var(--accent) 7%, var(--surface-strong)),
    color-mix(in srgb, var(--info) 7%, var(--surface-strong))
  );
}

.augment-card.is-catalog {
  border-style: dashed;
}

.augment-card.is-expanded {
  border-color: var(--accent);
  box-shadow: 0 8px 20px -16px var(--accent);
}

.augment-main {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  min-width: 0;
}

.augment-body {
  display: flex;
  flex-direction: column;
  gap: 4px;
  flex: 1;
  min-width: 0;
}

.augment-title-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px 6px;
  min-width: 0;
}

.augment-name {
  font-size: 12.5px;
  font-weight: 600;
  line-height: 1.3;
  color: var(--ink);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 100%;
}

.rarity-pill {
  flex: none;
  padding: 0 5px;
  border: 1px solid var(--line);
  border-radius: 999px;
  font-size: 9.5px;
  font-weight: 600;
  line-height: 1.55;
  white-space: nowrap;
}

.rarity-pill.is-silver {
  border-color: color-mix(in srgb, var(--muted) 35%, var(--line));
  background-color: color-mix(in srgb, var(--muted) 10%, transparent);
  color: var(--muted);
}

.rarity-pill.is-gold {
  border-color: color-mix(in srgb, var(--warn) 42%, transparent);
  background-color: var(--gold-soft);
  color: var(--warn);
}

.rarity-pill.is-prismatic {
  border-color: color-mix(in srgb, var(--accent) 45%, var(--info));
  background: linear-gradient(
    120deg,
    color-mix(in srgb, var(--accent) 18%, transparent),
    color-mix(in srgb, var(--info) 18%, transparent)
  );
  color: var(--accent-ink);
}

.augment-tags {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 3px 5px;
}

.aram-tag,
.pool-tag,
.catalog-tag {
  padding: 0 5px;
  border-radius: 999px;
  border: 1px solid var(--line);
  font-size: 9px;
  font-weight: 600;
  line-height: 1.55;
  white-space: nowrap;
}

.aram-tag {
  border-color: color-mix(in srgb, var(--success) 35%, transparent);
  background-color: color-mix(in srgb, var(--success) 11%, transparent);
  color: var(--success);
}

.pool-tag {
  background-color: color-mix(in srgb, var(--muted) 8%, transparent);
  color: var(--muted);
}

.catalog-tag {
  border-color: color-mix(in srgb, var(--info) 35%, transparent);
  background-color: color-mix(in srgb, var(--info) 10%, transparent);
  color: var(--info);
}

.pick-count {
  font-family: var(--font-num);
  font-size: 9.5px;
  color: var(--muted);
  white-space: nowrap;
}

.augment-stats {
  display: flex;
  align-items: baseline;
  gap: 8px;
}

.augment-stat {
  display: inline-flex;
  align-items: baseline;
  gap: 3px;
  white-space: nowrap;
}

.augment-stat strong {
  font-family: var(--font-num);
  font-size: 12.5px;
  font-weight: 600;
  color: var(--ink);
}

.augment-stat strong.is-empty {
  color: var(--muted);
}

.augment-stat small {
  font-size: 9.5px;
  color: var(--muted);
}

.augment-expand-hint {
  display: inline-grid;
  place-items: center;
  margin-left: auto;
  color: var(--muted);
  transition: transform 150ms ease;
}

.augment-expand-hint svg.is-open {
  transform: rotate(180deg);
}

.augment-desc {
  padding-top: 6px;
  border-top: 1px dashed var(--line);
  font-size: 11.5px;
  line-height: 1.6;
  color: var(--muted);
}
</style>
