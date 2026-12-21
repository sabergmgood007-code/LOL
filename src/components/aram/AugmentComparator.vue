<script setup lang="ts">
import { computed, ref } from 'vue'

import AppIcon from '@/components/icons/AppIcon.vue'
import AugmentIcon from '@/components/aram/AugmentIcon.vue'
import { formatRate, rarityLabel, rarityOf } from '@/lib/aram'
import {
  evaluateCompareSlots,
  searchCompareCandidates,
  type CompareSearchCandidate,
} from '@/lib/synergies'
import type { AramChampionBuild, AugmentRecord } from '@/types/ipc'

const props = defineProps<{
  slots: ReadonlyArray<AugmentRecord | null>
  build: AramChampionBuild | null
  catalog: readonly AugmentRecord[]
}>()

const emit = defineEmits<{
  (e: 'select', index: number, augment: AugmentRecord | null): void
  (e: 'clear'): void
  (e: 'fill-top', augments: AugmentRecord[]): void
}>()

const panelOpen = ref(true)
const openSlot = ref<number | null>(null)
const searchQueries = ref<string[]>(['', '', ''])

function queryFor(index: number): string {
  return searchQueries.value[index] ?? ''
}

function setQuery(index: number, value: string) {
  const next = [...searchQueries.value]
  next[index] = value
  searchQueries.value = next
}

function onQueryInput(index: number, event: Event) {
  const target = event.target as HTMLInputElement | null
  setQuery(index, target?.value ?? '')
}

const evaluation = computed(() => evaluateCompareSlots(props.slots, props.build, props.catalog))

const compareCards = computed(() =>
  evaluation.value.itemsBySlot.flatMap((item, slotIndex) => (item ? [{ item, slotIndex }] : [])),
)

const searchResults = computed<CompareSearchCandidate[]>(() => {
  if (openSlot.value === null) return []
  return searchCompareCandidates(props.build, props.catalog, queryFor(openSlot.value), 10)
})

const topRecommended = computed<AugmentRecord[]>(() => {
  const groups = props.build?.augments
  const stats = [
    ...(groups?.silver ?? []),
    ...(groups?.gold ?? []),
    ...(groups?.prismatic ?? []),
  ].filter((stat) => stat?.augment)
  const sorted = [...stats].sort(
    (a, b) =>
      (b.winRate ?? 0) - (a.winRate ?? 0) ||
      (b.pickRate ?? 0) - (a.pickRate ?? 0) ||
      a.augment.id - b.augment.id,
  )
  const picked: AugmentRecord[] = []
  const seen = new Set<number>()
  for (const stat of sorted) {
    if (seen.has(stat.augment.id)) continue
    seen.add(stat.augment.id)
    picked.push(stat.augment)
    if (picked.length >= 3) break
  }
  if (picked.length < 3) {
    for (const augment of props.catalog) {
      if (!augment || seen.has(augment.id)) continue
      seen.add(augment.id)
      picked.push(augment)
      if (picked.length >= 3) break
    }
  }
  return picked
})

const hasAnyInput = computed(
  () => evaluation.value.filledCount > 0 || searchQueries.value.some((query) => query.trim()),
)

function selectCandidate(index: number, augment: AugmentRecord) {
  emit('select', index, augment)
  setQuery(index, '')
  openSlot.value = null
}

function removeSlot(index: number) {
  emit('select', index, null)
  setQuery(index, '')
  openSlot.value = null
}

function clearAll() {
  emit('clear')
  searchQueries.value = ['', '', '']
  openSlot.value = null
}

function fillTop() {
  if (topRecommended.value.length === 0) return
  emit('fill-top', [...topRecommended.value])
  searchQueries.value = ['', '', '']
  openSlot.value = null
}

function onSlotFocusOut(event: FocusEvent) {
  const current = event.currentTarget as HTMLElement | null
  const next = event.relatedTarget as Node | null
  if (current && next && current.contains(next)) return
  openSlot.value = null
}
</script>

<template>
  <section class="augment-comparator" aria-label="海克斯三选一对比器">
    <header class="comparator-head">
      <div class="comparator-title-wrap">
        <p class="eyebrow">局内三选一对比器</p>
        <h4 class="comparator-title">海克斯横向对比决策</h4>
      </div>
      <div class="comparator-actions">
        <button
          type="button"
          class="cmp-action is-primary"
          :disabled="topRecommended.length === 0"
          @click="fillTop"
        >
          填入前 3 推荐
        </button>
        <button type="button" class="cmp-action" :disabled="!hasAnyInput" @click="clearAll">
          清空
        </button>
        <button
          type="button"
          class="cmp-collapse"
          :aria-expanded="panelOpen"
          @click="panelOpen = !panelOpen"
        >
          <span>{{ panelOpen ? '收起' : `展开 ${evaluation.filledCount}/3` }}</span>
          <AppIcon name="chevronDown" :size="12" :class="{ 'is-open': panelOpen }" />
        </button>
      </div>
    </header>

    <div v-if="panelOpen" class="comparator-body">
      <div class="compare-slots">
        <div
          v-for="(slot, index) in slots"
          :key="index"
          class="compare-slot"
          :class="{
            'is-filled': !!slot,
            'is-top': evaluation.itemsBySlot[index]?.isTopPick === true,
          }"
          @focusout="onSlotFocusOut"
        >
          <div class="slot-head">
            <span class="slot-label">选项 {{ index + 1 }}</span>
            <span v-if="evaluation.itemsBySlot[index]?.isTopPick" class="crown-pill is-compact">
              <AppIcon name="crown" :size="10" />
              <span>首选</span>
            </span>
          </div>

          <template v-if="slot">
            <div class="slot-picked">
              <AugmentIcon :augment="slot" :size="24" />
              <span class="slot-picked-name">{{ slot.name }}</span>
              <button
                type="button"
                class="slot-remove"
                :aria-label="`移除 ${slot.name}`"
                title="移出该槽位"
                @click="removeSlot(index)"
              >
                ×
              </button>
            </div>
          </template>
          <template v-else>
            <label class="slot-search">
              <AppIcon name="search" :size="12" />
              <input
                :value="queryFor(index)"
                type="search"
                class="slot-search-input"
                :placeholder="
                  catalog.length > 0 ? `搜索 ${catalog.length} 枚 / 拼音` : '搜索海克斯'
                "
                :aria-label="`搜索并填入选项 ${index + 1}`"
                @focus="openSlot = index"
                @input="onQueryInput(index, $event)"
                @keydown.esc="openSlot = null"
              />
            </label>
            <div
              v-if="openSlot === index"
              class="slot-results"
              role="listbox"
              :aria-label="`选项 ${index + 1} 候选海克斯`"
            >
              <button
                v-for="candidate in searchResults"
                :key="candidate.augment.id"
                type="button"
                class="slot-result"
                role="option"
                @click="selectCandidate(index, candidate.augment)"
              >
                <AugmentIcon :augment="candidate.augment" :size="20" />
                <span class="slot-result-body">
                  <span class="slot-result-name">{{ candidate.augment.name }}</span>
                  <span class="slot-result-meta">
                    <span>{{ rarityLabel(candidate.augment.rarity) }}</span>
                    <span v-if="candidate.recommended && candidate.winRate != null">
                      {{ formatRate(candidate.winRate) }} 胜率
                    </span>
                    <span v-else>词典速查</span>
                  </span>
                </span>
              </button>
              <p v-if="searchResults.length === 0" class="slot-result-empty">没有匹配的海克斯</p>
            </div>
          </template>
        </div>
      </div>

      <div v-if="evaluation.synergyHints.length > 0" class="synergy-hints">
        <p v-for="hint in evaluation.synergyHints" :key="hint.synergy.id" class="synergy-hint">
          <AppIcon name="sparkles" :size="12" />
          <span>{{ hint.text }}</span>
        </p>
      </div>

      <div v-if="compareCards.length > 0" class="compare-cards">
        <article
          v-for="card in compareCards"
          :key="card.slotIndex"
          class="compare-card"
          :class="{ 'is-top': card.item.isTopPick }"
        >
          <div class="compare-card-head">
            <span class="compare-option-label">选项 {{ card.slotIndex + 1 }}</span>
            <span v-if="card.item.isTopPick" class="crown-pill">
              <AppIcon name="crown" :size="11" />
              <span>推荐首选</span>
            </span>
          </div>

          <div class="compare-card-main">
            <AugmentIcon :augment="card.item.augment" :size="28" />
            <div class="compare-card-title">
              <span class="compare-card-name">{{ card.item.augment.name }}</span>
              <span class="rarity-pill" :class="`is-${rarityOf(card.item.rarity)}`">
                {{ rarityLabel(card.item.rarity) }}
              </span>
            </div>
          </div>

          <div class="compare-metrics">
            <span class="compare-metric">
              <small>胜率</small>
              <strong>{{
                card.item.winRate != null ? formatRate(card.item.winRate) : '--'
              }}</strong>
            </span>
            <span
              class="compare-metric"
              :title="
                card.item.championWinRate != null
                  ? `相对本英雄平均胜率 ${formatRate(card.item.championWinRate)}`
                  : '暂无该英雄平均胜率'
              "
            >
              <small>相对均值</small>
              <strong
                class="compare-delta"
                :class="{
                  'is-pos': (card.item.winRateDelta ?? 0) > 0,
                  'is-neg': (card.item.winRateDelta ?? 0) < 0,
                }"
              >
                {{ card.item.winRateDeltaText }}
              </strong>
            </span>
          </div>

          <div
            v-if="card.item.isTrap"
            class="trap-banner"
            :title="card.item.trapReason ?? '陷阱预警：该海克斯胜率表现偏低'"
          >
            <AppIcon name="alert" :size="12" />
            <span>陷阱预警</span>
          </div>

          <p class="compare-desc">
            <span v-if="card.item.description.source === 'fallback'" class="summary-source">
              模式简述
            </span>
            {{ card.item.description.text }}
          </p>

          <div v-if="card.item.synergies.length > 0" class="compare-synergies">
            <span
              v-for="synergy in card.item.synergies"
              :key="synergy.id"
              class="synergy-pill"
              :title="`${synergy.name}：${synergy.summary}`"
            >
              {{ synergy.shortName }}
            </span>
          </div>
        </article>
      </div>

      <p v-else class="comparator-empty">
        把本局三选一的海克斯分别填入上方 3 个槽位，或直接点下方卡片「+
        对比」，自动计算推荐首选、胜率差与陷阱预警。
      </p>
    </div>
  </section>
</template>

<style scoped>
.augment-comparator {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 9px 10px;
  border: 1px solid color-mix(in srgb, var(--accent) 28%, var(--line));
  border-radius: 12px;
  background:
    linear-gradient(135deg, color-mix(in srgb, var(--accent) 7%, transparent), transparent 58%),
    color-mix(in srgb, var(--surface-strong) 66%, transparent);
  min-width: 0;
}

.comparator-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 5px 8px;
}

.comparator-title-wrap {
  min-width: 0;
}

.comparator-title-wrap .eyebrow {
  margin: 0;
  font-size: 10px;
}

.comparator-title {
  margin: 1px 0 0;
  font-size: 12.5px;
  font-weight: 600;
  line-height: 1.35;
  color: var(--ink);
}

.comparator-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px;
}

.cmp-action,
.cmp-collapse {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 2px 7px;
  border: 1px solid var(--line);
  border-radius: 999px;
  background-color: color-mix(in srgb, var(--surface-strong) 72%, transparent);
  font: inherit;
  font-size: 9.5px;
  font-weight: 600;
  line-height: 1.55;
  color: var(--muted);
  white-space: nowrap;
  cursor: pointer;
  transition:
    border-color 150ms ease,
    background-color 150ms ease,
    color 150ms ease;
}

.cmp-action:hover:not(:disabled),
.cmp-collapse:hover {
  border-color: var(--accent);
  color: var(--accent-ink);
}

.cmp-action.is-primary {
  border-color: color-mix(in srgb, var(--accent) 42%, var(--line));
  background-color: color-mix(in srgb, var(--accent) 11%, transparent);
  color: var(--accent-ink);
}

.cmp-action:disabled {
  cursor: not-allowed;
  opacity: 0.5;
}

.cmp-collapse svg {
  transition: transform 150ms ease;
}

.cmp-collapse svg.is-open {
  transform: rotate(180deg);
}

.comparator-body {
  display: flex;
  flex-direction: column;
  gap: 7px;
  min-width: 0;
}

.compare-slots {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 5px;
  align-items: start;
}

.compare-slot {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
  padding: 5px 5px 6px;
  border: 1px dashed var(--line);
  border-radius: 9px;
  background-color: color-mix(in srgb, var(--surface-strong) 58%, transparent);
}

.compare-slot.is-filled {
  border-style: solid;
  border-color: color-mix(in srgb, var(--accent) 32%, var(--line));
}

.compare-slot.is-top {
  border-color: color-mix(in srgb, var(--warn) 62%, var(--line));
  box-shadow: 0 0 0 1px color-mix(in srgb, var(--warn) 26%, transparent);
}

.slot-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 3px;
  min-width: 0;
}

.slot-label {
  font-size: 9px;
  font-weight: 600;
  letter-spacing: 0.02em;
  color: var(--muted);
  white-space: nowrap;
}

.slot-picked {
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
}

.slot-picked-name {
  flex: 1;
  min-width: 0;
  font-size: 10.5px;
  font-weight: 600;
  line-height: 1.35;
  color: var(--ink);
  overflow-wrap: anywhere;
}

.slot-remove {
  flex: none;
  display: inline-grid;
  place-items: center;
  width: 16px;
  height: 16px;
  padding: 0;
  border: 1px solid var(--line);
  border-radius: 50%;
  background: transparent;
  font: inherit;
  font-size: 11px;
  line-height: 1;
  color: var(--muted);
  cursor: pointer;
}

.slot-remove:hover {
  border-color: var(--danger);
  color: var(--danger);
}

.slot-search {
  display: flex;
  align-items: center;
  gap: 3px;
  padding: 3px 5px;
  border: 1px solid var(--line);
  border-radius: 7px;
  background-color: color-mix(in srgb, var(--surface-strong) 82%, transparent);
  color: var(--muted);
  transition: border-color 150ms ease;
}

.slot-search:focus-within {
  border-color: var(--accent);
}

.slot-search > svg {
  flex: none;
}

.slot-search-input {
  flex: 1;
  min-width: 0;
  border: 0;
  outline: none;
  background: transparent;
  font: inherit;
  font-size: 10px;
  color: var(--ink);
}

.slot-search-input::placeholder {
  color: var(--muted);
}

.slot-results {
  position: absolute;
  top: calc(100% + 2px);
  z-index: 30;
  display: flex;
  flex-direction: column;
  gap: 2px;
  width: 214px;
  max-height: 220px;
  padding: 4px;
  border: 1px solid color-mix(in srgb, var(--accent) 40%, var(--line));
  border-radius: 10px;
  background-color: var(--surface-strong);
  box-shadow: 0 14px 30px -18px rgb(var(--shadow-rgb) / 0.55);
  overflow-y: auto;
}

.compare-slot:nth-child(1) .slot-results {
  left: 0;
}

.compare-slot:nth-child(2) .slot-results {
  left: 50%;
  transform: translateX(-50%);
}

.compare-slot:nth-child(3) .slot-results {
  right: 0;
}

.slot-result {
  display: flex;
  align-items: center;
  gap: 5px;
  width: 100%;
  padding: 4px;
  border: 1px solid transparent;
  border-radius: 7px;
  background: transparent;
  font: inherit;
  color: var(--ink);
  text-align: left;
  cursor: pointer;
}

.slot-result:hover,
.slot-result:focus-visible {
  border-color: color-mix(in srgb, var(--accent) 38%, var(--line));
  background-color: color-mix(in srgb, var(--accent) 9%, transparent);
}

.slot-result-body {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.slot-result-name {
  font-size: 11px;
  font-weight: 600;
  line-height: 1.3;
  color: var(--ink);
  overflow-wrap: anywhere;
}

.slot-result-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 5px;
  font-size: 9px;
  line-height: 1.3;
  color: var(--muted);
}

.slot-result-empty {
  margin: 0;
  padding: 8px 6px;
  font-size: 10.5px;
  text-align: center;
  color: var(--muted);
}

.synergy-hints {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.synergy-hint {
  display: flex;
  align-items: flex-start;
  gap: 5px;
  margin: 0;
  padding: 5px 7px;
  border: 1px solid color-mix(in srgb, var(--warn) 45%, transparent);
  border-radius: 8px;
  background-color: color-mix(in srgb, var(--gold-soft) 55%, transparent);
  font-size: 10.5px;
  font-weight: 600;
  line-height: 1.5;
  color: var(--warn);
}

.synergy-hint > svg {
  flex: none;
  margin-top: 1px;
}

.compare-cards {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 5px;
  align-items: stretch;
}

.compare-card {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
  padding: 6px;
  border: 1px solid var(--line);
  border-radius: 9px;
  background-color: color-mix(in srgb, var(--surface-strong) 66%, transparent);
}

.compare-card.is-top {
  border-color: var(--accent-strong);
  background-color: color-mix(in srgb, var(--accent) 8%, var(--surface-strong));
  box-shadow: 0 0 0 1px color-mix(in srgb, var(--accent) 32%, transparent);
}

.compare-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 3px;
  min-width: 0;
}

.compare-option-label {
  font-size: 9px;
  font-weight: 600;
  color: var(--muted);
  white-space: nowrap;
}

.crown-pill {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 0 5px;
  border: 1px solid color-mix(in srgb, var(--warn) 55%, transparent);
  border-radius: 999px;
  background-color: var(--gold-soft);
  font-size: 9px;
  font-weight: 700;
  line-height: 1.6;
  color: var(--warn);
  white-space: nowrap;
}

.crown-pill.is-compact {
  padding: 0 4px;
  font-size: 8.5px;
}

.compare-card-main {
  display: flex;
  align-items: flex-start;
  gap: 5px;
  min-width: 0;
}

.compare-card-title {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  min-width: 0;
}

.compare-card-name {
  font-size: 11.5px;
  font-weight: 600;
  line-height: 1.3;
  color: var(--ink);
  overflow-wrap: anywhere;
}

.rarity-pill {
  flex: none;
  padding: 0 5px;
  border: 1px solid var(--line);
  border-radius: 999px;
  font-size: 8.5px;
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

.compare-metrics {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.compare-metric {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 4px;
  min-width: 0;
}

.compare-metric small {
  font-size: 8.5px;
  color: var(--muted);
  white-space: nowrap;
}

.compare-metric strong {
  font-family: var(--font-num);
  font-size: 10.5px;
  font-weight: 600;
  color: var(--ink);
  white-space: nowrap;
}

.compare-delta.is-pos {
  color: var(--success);
}

.compare-delta.is-neg {
  color: var(--danger);
}

.trap-banner {
  display: flex;
  align-items: center;
  gap: 3px;
  padding: 2px 5px;
  border: 1px solid color-mix(in srgb, var(--danger) 55%, transparent);
  border-radius: 6px;
  background-color: color-mix(in srgb, var(--danger) 13%, transparent);
  font-size: 9.5px;
  font-weight: 700;
  line-height: 1.45;
  color: var(--danger);
  cursor: help;
}

.trap-banner > svg {
  flex: none;
}

.compare-desc {
  margin: 0;
  font-size: 10px;
  line-height: 1.55;
  color: var(--muted);
  overflow-wrap: anywhere;
}

.summary-source {
  display: inline-block;
  margin-right: 3px;
  padding: 0 3px;
  border: 1px solid color-mix(in srgb, var(--info) 35%, transparent);
  border-radius: 999px;
  background-color: color-mix(in srgb, var(--info) 9%, transparent);
  font-size: 8px;
  font-weight: 600;
  line-height: 1.45;
  color: var(--info);
  white-space: nowrap;
}

.compare-synergies {
  display: flex;
  flex-wrap: wrap;
  gap: 3px;
}

.synergy-pill {
  padding: 0 4px;
  border: 1px solid color-mix(in srgb, var(--accent) 32%, var(--line));
  border-radius: 999px;
  background-color: color-mix(in srgb, var(--accent) 9%, transparent);
  font-size: 8.5px;
  font-weight: 600;
  line-height: 1.55;
  color: var(--accent-ink);
  white-space: nowrap;
  cursor: help;
}

.comparator-empty {
  margin: 0;
  padding: 7px 8px;
  border: 1px dashed var(--line);
  border-radius: 8px;
  font-size: 10.5px;
  line-height: 1.55;
  color: var(--muted);
}
</style>
