<script setup lang="ts">
import { computed, ref } from 'vue'

import AppIcon from '@/components/icons/AppIcon.vue'
import AugmentIcon from '@/components/aram/AugmentIcon.vue'
import { formatRate, rarityLabel, rarityOf } from '@/lib/aram'
import {
  describeTrapReason,
  isTrapAugment,
  resolveAugmentDescription,
  synergiesForAugment,
} from '@/lib/synergies'
import type { AugmentRecord } from '@/types/ipc'

const {
  augment,
  winRate = null,
  pickRate = null,
  playCount = 0,
  inAramPool = false,
  recommended = true,
  championWinRate = null,
  inCompare = false,
} = defineProps<{
  augment: AugmentRecord
  /** 0..1；词典补充条目可能没有该英雄数据 */
  winRate?: number | null
  /** 0..1 */
  pickRate?: number | null
  playCount?: number
  inAramPool?: boolean
  recommended?: boolean
  /** 当前英雄的大乱斗平均胜率（0..1），用于识别明显低于均值的陷阱海克斯 */
  championWinRate?: number | null
  /** 是否已加入局内三选一对比器 */
  inCompare?: boolean
}>()

const emit = defineEmits<{
  (e: 'toggleCompare', augment: AugmentRecord): void
}>()

const expanded = ref(false)
const rarity = computed(() => rarityOf(augment.rarity))
const rarityText = computed(() => rarityLabel(augment.rarity))
const hasStats = computed(() => winRate !== null && winRate !== undefined)
const description = computed(() => resolveAugmentDescription(augment))
const showTrap = computed(() => recommended && isTrapAugment(winRate, championWinRate))
const trapTip = computed(
  () => describeTrapReason(winRate, championWinRate) ?? '陷阱预警：该海克斯胜率表现偏低',
)
const matchedSynergies = computed(() => synergiesForAugment(augment).slice(0, 2))
const tooltip = computed(() => `${augment.name}：${description.value.text}`)
</script>

<template>
  <article
    class="augment-card"
    :class="[
      `is-${rarity}`,
      { 'is-expanded': expanded, 'is-catalog': !recommended, 'is-compared': inCompare },
    ]"
    :data-rarity="augment.rarity"
    :data-augment-id="augment.id"
  >
    <button
      type="button"
      class="augment-toggle"
      :aria-expanded="expanded"
      :title="tooltip"
      @click="expanded = !expanded"
    >
      <span class="augment-main">
        <AugmentIcon :augment="augment" :size="38" />

        <span class="augment-body">
          <span class="augment-title-row">
            <span class="augment-name">{{ augment.name }}</span>
            <span class="rarity-pill" :class="`is-${rarity}`">{{ rarityText }}</span>
            <span v-if="showTrap" class="trap-badge" :title="trapTip" @click.stop>陷阱预警</span>
          </span>

          <span class="augment-tags">
            <span v-if="inAramPool" class="aram-tag">大乱斗可用</span>
            <span v-else class="pool-tag">非大乱斗池</span>
            <span v-if="!recommended" class="catalog-tag">词典速查</span>
            <span v-if="playCount > 0" class="pick-count">{{ playCount }} 场</span>
          </span>

          <span v-if="matchedSynergies.length > 0" class="augment-synergies">
            <span
              v-for="synergy in matchedSynergies"
              :key="synergy.id"
              class="synergy-pill"
              :title="`${synergy.name}：${synergy.summary}`"
            >
              {{ synergy.shortName }}
            </span>
          </span>

          <span class="augment-stats">
            <span class="augment-stat">
              <strong :class="{ 'is-empty': !hasStats }">
                {{ hasStats ? formatRate(winRate) : '--' }}
              </strong>
              <small>胜率</small>
            </span>
            <span class="augment-stat">
              <strong :class="{ 'is-empty': !hasStats }">
                {{ hasStats ? formatRate(pickRate) : '--' }}
              </strong>
              <small>选取率</small>
            </span>
            <span class="augment-expand-hint" aria-hidden="true">
              <AppIcon name="chevronDown" :size="12" :class="{ 'is-open': expanded }" />
            </span>
          </span>
        </span>
      </span>

      <span class="augment-summary" :class="{ 'is-clamped': !expanded }">
        <span v-if="description.source === 'fallback'" class="summary-source">模式简述</span>
        <span class="summary-text">{{ description.text }}</span>
      </span>
    </button>

    <div class="augment-footer">
      <button
        type="button"
        class="compare-button"
        :class="{ 'is-active': inCompare }"
        :aria-pressed="inCompare"
        :title="inCompare ? '点击移出三选一对比器' : '加入局内三选一对比器'"
        @click.stop="emit('toggleCompare', augment)"
      >
        {{ inCompare ? '已选对比' : '+ 对比' }}
      </button>
    </div>
  </article>
</template>

<style scoped>
.augment-card {
  display: flex;
  flex-direction: column;
  gap: 6px;
  width: 100%;
  min-width: 0;
  padding: 9px 10px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background-color: color-mix(in srgb, var(--surface-strong) 72%, transparent);
  color: var(--ink);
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
  border-color: color-mix(in srgb, var(--muted) 28%, var(--line));
}

.augment-card.is-gold {
  border-color: color-mix(in srgb, var(--warn) 34%, var(--line));
  background-color: color-mix(in srgb, var(--surface-strong) 84%, transparent);
}

.augment-card.is-prismatic {
  border-color: color-mix(in srgb, var(--accent) 30%, var(--line));
  background-color: color-mix(in srgb, var(--surface-strong) 84%, transparent);
}

.augment-card.is-catalog {
  border-style: dashed;
}

.augment-card.is-expanded {
  border-color: var(--accent);
  box-shadow: 0 8px 20px -16px var(--accent);
}

.augment-card.is-compared {
  border-color: color-mix(in srgb, var(--accent) 62%, var(--line));
  box-shadow: 0 0 0 1px color-mix(in srgb, var(--accent) 24%, transparent);
}

.augment-toggle {
  display: flex;
  flex-direction: column;
  gap: 6px;
  width: 100%;
  min-width: 0;
  padding: 0;
  border: 0;
  background: transparent;
  font: inherit;
  color: inherit;
  text-align: left;
  cursor: pointer;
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

.trap-badge {
  flex: none;
  padding: 0 5px;
  border: 1px solid color-mix(in srgb, var(--danger) 55%, transparent);
  border-radius: 999px;
  background-color: color-mix(in srgb, var(--danger) 14%, transparent);
  font-size: 9px;
  font-weight: 700;
  line-height: 1.55;
  color: var(--danger);
  white-space: nowrap;
  cursor: help;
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

.augment-synergies {
  display: flex;
  flex-wrap: wrap;
  gap: 3px 4px;
}

.synergy-pill {
  padding: 0 5px;
  border: 1px solid color-mix(in srgb, var(--accent) 32%, var(--line));
  border-radius: 999px;
  background-color: color-mix(in srgb, var(--accent) 9%, transparent);
  font-size: 9px;
  font-weight: 600;
  line-height: 1.55;
  color: var(--accent-ink);
  white-space: nowrap;
  cursor: help;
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

.augment-summary {
  display: block;
  width: 100%;
  min-width: 0;
  font-size: 11px;
  line-height: 1.55;
  color: var(--muted);
  overflow-wrap: anywhere;
}

.augment-summary.is-clamped {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  overflow: hidden;
}

.summary-source {
  display: inline-block;
  margin-right: 4px;
  padding: 0 4px;
  border: 1px solid color-mix(in srgb, var(--info) 35%, transparent);
  border-radius: 999px;
  background-color: color-mix(in srgb, var(--info) 9%, transparent);
  font-size: 8.5px;
  font-weight: 600;
  line-height: 1.5;
  color: var(--info);
  white-space: nowrap;
  vertical-align: baseline;
}

.augment-footer {
  display: flex;
  align-items: center;
  justify-content: flex-end;
}

.compare-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 2px 8px;
  border: 1px solid color-mix(in srgb, var(--accent) 38%, var(--line));
  border-radius: 999px;
  background-color: color-mix(in srgb, var(--accent) 9%, transparent);
  font: inherit;
  font-size: 10px;
  font-weight: 600;
  line-height: 1.5;
  color: var(--accent-ink);
  white-space: nowrap;
  cursor: pointer;
  transition:
    border-color 150ms ease,
    background-color 150ms ease,
    color 150ms ease;
}

.compare-button:hover {
  border-color: var(--accent);
  background-color: color-mix(in srgb, var(--accent) 16%, transparent);
}

.compare-button.is-active {
  border-color: var(--accent-strong);
  background-color: var(--accent-strong);
  color: var(--on-accent);
}
</style>
