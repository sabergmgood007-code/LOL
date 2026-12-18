<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { storeToRefs } from 'pinia'

import AppIcon from '@/components/icons/AppIcon.vue'
import {
  championSquareUrl,
  handleImageError,
  itemIconFallbackUrl,
  itemIconUrl,
  spellIconUrl,
} from '@/lib/assets'
import { FALLBACK_CHAMPIONS, itemName, spellName } from '@/lib/demo'
import {
  RUNE_BUILDS,
  getRuneBuild,
  type RuneBuildId,
  type RuneOption,
} from '@/lib/runes'
import { useAssetsStore } from '@/stores/assets'
import type { ChampionRecord } from '@/types/ipc'

const championAlias = defineModel<string>('championAlias', { default: 'Ahri' })

const assetsStore = useAssetsStore()
const {
  champions,
  loading: championsLoading,
  usingFallback,
  championVersion,
} = storeToRefs(assetsStore)

onMounted(() => {
  void assetsStore.loadChampions()
})

const DEFAULT_CHAMPION: ChampionRecord = FALLBACK_CHAMPIONS[0] ?? {
  id: 103,
  alias: 'Ahri',
  name: '阿狸',
}

const championOptions = computed<ChampionRecord[]>(() =>
  champions.value.length > 0 ? champions.value : FALLBACK_CHAMPIONS,
)

const selectedChampion = computed<ChampionRecord>(() => {
  const target = championAlias.value.trim().toLowerCase()
  return (
    championOptions.value.find((item) => item.alias.toLowerCase() === target) ??
    championOptions.value.find((item) => item.alias === DEFAULT_CHAMPION.alias) ??
    DEFAULT_CHAMPION
  )
})

// —— 英雄下拉选择器（支持名称 / 别名搜索） ——

const dropdownOpen = ref(false)
const championQuery = ref('')
const dropdownRoot = ref<HTMLElement | null>(null)
const searchInput = ref<HTMLInputElement | null>(null)

const filteredChampions = computed<ChampionRecord[]>(() => {
  const query = championQuery.value.trim().toLowerCase()
  if (!query) return championOptions.value
  return championOptions.value.filter(
    (item) =>
      item.name.toLowerCase().includes(query) || item.alias.toLowerCase().includes(query),
  )
})

function openDropdown() {
  dropdownOpen.value = true
  void nextTick(() => searchInput.value?.focus())
}

function closeDropdown() {
  dropdownOpen.value = false
  championQuery.value = ''
}

function toggleDropdown() {
  if (dropdownOpen.value) closeDropdown()
  else openDropdown()
}

function selectChampion(record: ChampionRecord) {
  championAlias.value = record.alias
  closeDropdown()
}

function onDocumentPointerDown(event: PointerEvent) {
  if (!dropdownOpen.value) return
  const root = dropdownRoot.value
  if (root && event.target instanceof Node && !root.contains(event.target)) {
    closeDropdown()
  }
}

onMounted(() => document.addEventListener('pointerdown', onDocumentPointerDown))

// —— 符文流派与可点击符文树 ——

const buildId = ref<RuneBuildId>('pro')
const build = computed(() => getRuneBuild(buildId.value))

const selectedKeystone = ref('')
const selectedPrimaryRows = ref<string[]>([])
const selectedSecondaryRows = ref<string[]>([])

function resetRuneSelections() {
  const current = build.value
  selectedKeystone.value = current.primary.keystones[0]?.id ?? ''
  selectedPrimaryRows.value = current.primary.rows.map((row) => row[0]?.id ?? '')
  selectedSecondaryRows.value = current.secondary.rows.map((row) => row[0]?.id ?? '')
}

watch(buildId, resetRuneSelections, { immediate: true })

function selectPrimaryRow(rowIndex: number, optionId: string) {
  const next = [...selectedPrimaryRows.value]
  next[rowIndex] = optionId
  selectedPrimaryRows.value = next
}

function selectSecondaryRow(rowIndex: number, optionId: string) {
  const next = [...selectedSecondaryRows.value]
  next[rowIndex] = optionId
  selectedSecondaryRows.value = next
}

function optionName(options: readonly RuneOption[], id: string | undefined): string {
  return options.find((option) => option.id === id)?.name ?? '—'
}

const primaryPickedText = computed(() =>
  [
    optionName(build.value.primary.keystones, selectedKeystone.value),
    ...build.value.primary.rows.map((row, index) =>
      optionName(row, selectedPrimaryRows.value[index]),
    ),
  ].join(' · '),
)

const secondaryPickedText = computed(() =>
  build.value.secondary.rows
    .map((row, index) => optionName(row, selectedSecondaryRows.value[index]))
    .join(' · '),
)

// —— 一键应用（诚实提示：尚未接入 LCU 写入接口） ——

const applyNotice = ref<string | null>(null)
let noticeTimer: ReturnType<typeof setTimeout> | null = null

function applyRunes() {
  applyNotice.value = `已暂存「${selectedChampion.value.name} · ${build.value.label}」方案：当前版本尚未接入 LCU 符文写入接口，不会改动游戏内符文。`
  if (noticeTimer) clearTimeout(noticeTimer)
  noticeTimer = setTimeout(() => {
    applyNotice.value = null
    noticeTimer = null
  }, 5000)
}

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onDocumentPointerDown)
  if (noticeTimer) clearTimeout(noticeTimer)
})
</script>

<template>
  <section class="rune-config panel" aria-label="符文与装备一键配置">
    <header class="rune-config-head">
      <div>
        <h2 class="rune-config-title">符文 / 装备一键配置</h2>
        <p class="rune-config-sub">示例方案 · 符文仅供预览，当前版本不会写入游戏</p>
      </div>
      <span v-if="usingFallback" class="rune-fallback">内置英雄兜底</span>
    </header>

    <!-- 英雄选择 -->
    <div class="champion-field">
      <img
        class="champion-avatar"
        :src="championSquareUrl(selectedChampion.alias)"
        :alt="selectedChampion.name"
        width="56"
        height="56"
      />
      <div ref="dropdownRoot" class="champion-picker">
        <span class="champion-picker-label">{{ selectedChampion.name }}</span>
        <button
          type="button"
          class="champion-select"
          :aria-expanded="dropdownOpen"
          aria-haspopup="listbox"
          aria-label="选择英雄"
          @click="toggleDropdown"
        >
          <span class="champion-select-value">
            {{ selectedChampion.name }}
            <span class="champion-select-alias">{{ selectedChampion.alias }}</span>
          </span>
          <AppIcon name="chevronDown" :size="16" />
        </button>

        <div v-if="dropdownOpen" class="champion-menu">
          <div class="champion-search">
            <AppIcon name="search" :size="14" />
            <input
              ref="searchInput"
              v-model="championQuery"
              type="search"
              placeholder="搜索英雄名称或英文别名"
              aria-label="搜索英雄"
              @keydown.esc="closeDropdown"
            />
          </div>
          <p v-if="championsLoading" class="champion-hint">正在读取英雄列表…</p>
          <ul class="champion-options" role="listbox" aria-label="英雄列表">
            <li v-for="champion in filteredChampions" :key="champion.id">
              <button
                type="button"
                role="option"
                class="champion-option"
                :class="{ 'is-selected': champion.alias === selectedChampion.alias }"
                :aria-selected="champion.alias === selectedChampion.alias"
                @click="selectChampion(champion)"
              >
                <img
                  :src="championSquareUrl(champion.alias)"
                  :alt="champion.name"
                  width="24"
                  height="24"
                  loading="lazy"
                />
                <span class="champion-option-name">{{ champion.name }}</span>
                <span class="champion-option-alias">{{ champion.alias }}</span>
              </button>
            </li>
            <li v-if="filteredChampions.length === 0" class="champion-hint">没有匹配的英雄</li>
          </ul>
        </div>
      </div>
    </div>

    <!-- 流派切换 -->
    <div class="build-tabs" role="tablist" aria-label="符文流派">
      <button
        v-for="item in RUNE_BUILDS"
        :key="item.id"
        type="button"
        role="tab"
        class="build-tab"
        :class="{ 'is-active': buildId === item.id }"
        :aria-selected="buildId === item.id"
        @click="buildId = item.id"
      >
        {{ item.label }}
      </button>
    </div>
    <p class="build-desc">{{ build.description }}</p>

    <!-- 符文树 -->
    <div class="rune-branches">
      <section class="rune-branch" :data-path="build.primary.path.id">
        <header class="rune-branch-head">
          <span class="rune-path-name">{{ build.primary.path.name }}</span>
          <span class="rune-keystone-name">{{ optionName(build.primary.keystones, selectedKeystone) }}</span>
        </header>
        <div class="rune-tree rune-tree-primary">
          <div
            class="rune-keystone-col"
            role="group"
            :aria-label="`${build.primary.path.name}基石符文`"
          >
            <button
              v-for="keystone in build.primary.keystones"
              :key="keystone.id"
              type="button"
              class="rune-node is-keystone"
              :class="{ 'is-active': selectedKeystone === keystone.id }"
              :aria-pressed="selectedKeystone === keystone.id"
              :title="keystone.name"
              :aria-label="keystone.name"
              @click="selectedKeystone = keystone.id"
            >
              <span class="rune-glyph">{{ keystone.glyph }}</span>
            </button>
          </div>
          <div class="rune-rows">
            <div
              v-for="(row, rowIndex) in build.primary.rows"
              :key="rowIndex"
              class="rune-row"
              role="group"
              :aria-label="`${build.primary.path.name}第 ${rowIndex + 1} 层`"
            >
              <button
                v-for="option in row"
                :key="option.id"
                type="button"
                class="rune-node"
                :class="{ 'is-active': selectedPrimaryRows[rowIndex] === option.id }"
                :aria-pressed="selectedPrimaryRows[rowIndex] === option.id"
                :title="option.name"
                :aria-label="option.name"
                @click="selectPrimaryRow(rowIndex, option.id)"
              >
                <span class="rune-glyph">{{ option.glyph }}</span>
              </button>
            </div>
          </div>
        </div>
        <p class="rune-picked">已选：{{ primaryPickedText }}</p>
      </section>

      <section class="rune-branch" :data-path="build.secondary.path.id">
        <header class="rune-branch-head">
          <span class="rune-path-name">{{ build.secondary.path.name }}</span>
          <span class="rune-keystone-name">副系</span>
        </header>
        <div class="rune-tree rune-tree-secondary">
          <div class="rune-rows">
            <div
              v-for="(row, rowIndex) in build.secondary.rows"
              :key="rowIndex"
              class="rune-row"
              role="group"
              :aria-label="`${build.secondary.path.name}第 ${rowIndex + 1} 层`"
            >
              <button
                v-for="option in row"
                :key="option.id"
                type="button"
                class="rune-node is-small"
                :class="{ 'is-active': selectedSecondaryRows[rowIndex] === option.id }"
                :aria-pressed="selectedSecondaryRows[rowIndex] === option.id"
                :title="option.name"
                :aria-label="option.name"
                @click="selectSecondaryRow(rowIndex, option.id)"
              >
                <span class="rune-glyph">{{ option.glyph }}</span>
              </button>
            </div>
          </div>
        </div>
        <p class="rune-picked">已选：{{ secondaryPickedText }}</p>
      </section>
    </div>

    <!-- 召唤师技能 + 技能加点 -->
    <div class="loadout-grid">
      <div class="loadout-block">
        <h3 class="loadout-title">召唤师技能</h3>
        <div class="spell-pair">
          <span
            v-for="key in build.spells"
            :key="key"
            class="spell-chip"
            :title="spellName(key)"
          >
            <img
              :src="spellIconUrl(key)"
              :alt="spellName(key)"
              width="34"
              height="34"
              loading="lazy"
              @error="handleImageError($event)"
            />
          </span>
        </div>
      </div>

      <div class="loadout-block">
        <h3 class="loadout-title">技能加点顺序</h3>
        <ol class="skill-order" aria-label="技能加点顺序">
          <li
            v-for="(skill, index) in build.skillOrder"
            :key="`${skill}-${index}`"
            class="skill-order-item"
          >
            <span class="skill-step" :title="`${index + 1} 级：${skill}`">
              <span class="skill-key">{{ skill }}</span>
              <span class="skill-level">{{ index + 1 }}</span>
            </span>
            <AppIcon
              v-if="index < build.skillOrder.length - 1"
              name="chevronRight"
              :size="12"
              class="skill-arrow"
            />
          </li>
        </ol>
      </div>
    </div>

    <div class="items-preview">
      <h3 class="loadout-title">推荐出装</h3>
      <ul class="items-row">
        <li
          v-for="itemId in build.items"
          :key="itemId"
          class="item-slot"
          :title="itemName(itemId)"
        >
          <img
            :src="itemIconUrl(itemId, championVersion)"
            :data-fallback="itemIconFallbackUrl(itemId)"
            :alt="itemName(itemId)"
            width="32"
            height="32"
            loading="lazy"
            @error="handleImageError($event)"
          />
        </li>
      </ul>
      <p class="items-note">{{ build.itemNote }}</p>
    </div>

    <button type="button" class="apply-button" @click="applyRunes">
      <AppIcon name="sparkles" :size="17" />
      <span>一键应用到游戏</span>
    </button>

    <Transition name="toast">
      <p v-if="applyNotice" class="rune-toast" role="status">
        <AppIcon name="info" :size="15" />
        <span>{{ applyNotice }}</span>
      </p>
    </Transition>
  </section>
</template>

<style scoped>
.rune-config {
  padding: 18px 20px 20px;
  min-width: 0;
}

.rune-config-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 12px;
}

.rune-config-title {
  margin: 0;
  font-size: 16px;
  font-weight: 600;
  color: var(--ink);
}

.rune-config-sub {
  margin: 2px 0 0;
  font-size: 12px;
  color: var(--muted);
}

.rune-fallback {
  flex: none;
  padding: 1px 8px;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--warn) 36%, transparent);
  background-color: color-mix(in srgb, var(--warn) 10%, transparent);
  font-size: 11px;
  color: var(--warn);
}

/* —— 英雄选择 —— */

.champion-field {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 14px;
}

.champion-avatar {
  flex: none;
  width: 56px;
  height: 56px;
  border-radius: 50%;
  border: 2px solid var(--accent);
  background-color: var(--surface-strong);
  object-fit: cover;
  box-shadow: 0 6px 14px -8px var(--accent);
}

.champion-picker {
  position: relative;
  flex: 1;
  min-width: 0;
}

.champion-picker-label {
  display: block;
  margin-bottom: 3px;
  font-size: 12px;
  font-weight: 500;
  color: var(--ink);
}

.champion-select {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  padding: 8px 12px;
  border-radius: 10px;
  border: 1px solid var(--line);
  background-color: var(--surface-strong);
  font-size: 13px;
  color: var(--ink);
  cursor: pointer;
  transition: border-color 150ms ease;
}

.champion-select:hover {
  border-color: var(--accent);
}

.champion-select-value {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.champion-select-alias {
  margin-left: 4px;
  font-size: 11px;
  color: var(--muted);
}

.champion-menu {
  position: absolute;
  top: calc(100% + 6px);
  left: 0;
  right: 0;
  z-index: 30;
  padding: 8px;
  border-radius: 12px;
  border: 1px solid var(--line);
  background-color: var(--surface-strong);
  box-shadow: 0 18px 40px -18px rgb(var(--shadow-rgb) / 0.45);
}

.champion-search {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 10px;
  margin-bottom: 6px;
  border-radius: 8px;
  border: 1px solid var(--line);
  background-color: var(--bg);
  color: var(--muted);
}

.champion-search input {
  flex: 1;
  min-width: 0;
  border: 0;
  outline: none;
  background: transparent;
  font: inherit;
  font-size: 13px;
  color: var(--ink);
}

.champion-search input::placeholder {
  color: var(--muted);
}

.champion-options {
  max-height: 220px;
  margin: 0;
  padding: 0;
  overflow-y: auto;
  list-style: none;
}

.champion-option {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 6px 8px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  font-size: 13px;
  text-align: left;
  color: var(--ink);
  cursor: pointer;
}

.champion-option:hover,
.champion-option.is-selected {
  background-color: color-mix(in srgb, var(--accent) 12%, transparent);
}

.champion-option img {
  border-radius: 50%;
  background-color: var(--surface-strong);
}

.champion-option-name {
  font-weight: 500;
}

.champion-option-alias {
  margin-left: auto;
  font-family: var(--font-num);
  font-size: 11px;
  color: var(--muted);
}

.champion-hint {
  margin: 8px 4px;
  font-size: 12px;
  color: var(--muted);
}

/* —— 流派切换 —— */

.build-tabs {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 4px;
  padding: 4px;
  border-radius: 12px;
  background-color: color-mix(in srgb, var(--muted) 10%, transparent);
}

.build-tab {
  padding: 8px 6px;
  border: 0;
  border-radius: 9px;
  background: transparent;
  font-size: 13px;
  font-weight: 500;
  color: var(--muted);
  cursor: pointer;
  transition:
    background-color 150ms ease,
    color 150ms ease;
}

.build-tab:hover {
  color: var(--ink);
}

.build-tab.is-active {
  background-color: var(--surface-strong);
  color: var(--accent-ink);
  box-shadow: 0 2px 8px -4px rgb(var(--shadow-rgb) / 0.3);
}

.build-desc {
  margin: 8px 2px 12px;
  font-size: 12px;
  color: var(--muted);
}

/* —— 符文树 —— */

.rune-branches {
  display: grid;
  grid-template-columns: minmax(0, 1.15fr) minmax(0, 0.85fr);
  gap: 16px;
  padding: 14px 12px 12px;
  border-radius: 12px;
  border: 1px solid var(--line);
  background-color: color-mix(in srgb, var(--bg) 55%, transparent);
}

.rune-branch {
  min-width: 0;
  --rune-color: var(--accent);
}

.rune-branch[data-path='inspiration'] {
  --rune-color: var(--info);
}

.rune-branch[data-path='sorcery'] {
  --rune-color: var(--chart-2);
}

.rune-branch[data-path='resolve'] {
  --rune-color: var(--success);
}

.rune-branch[data-path='precision'] {
  --rune-color: var(--warn);
}

.rune-branch + .rune-branch {
  padding-left: 16px;
  border-left: 1px solid var(--line);
}

.rune-branch-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 10px;
}

.rune-path-name {
  font-size: 13px;
  font-weight: 600;
  color: var(--ink);
}

.rune-keystone-name {
  font-size: 11px;
  color: var(--muted);
}

.rune-tree {
  display: flex;
  align-items: center;
  gap: 14px;
}

.rune-keystone-col {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 10px;
  flex: none;
}

.rune-keystone-col::before {
  content: '';
  position: absolute;
  top: 18px;
  bottom: 18px;
  left: 50%;
  width: 2px;
  background-color: var(--line);
  transform: translateX(-50%);
}

.rune-rows {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
}

.rune-row {
  position: relative;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  justify-items: center;
  gap: 6px;
}

.rune-row::before {
  content: '';
  position: absolute;
  top: 50%;
  left: 12%;
  right: 12%;
  height: 2px;
  background-color: var(--line);
  transform: translateY(-50%);
}

.rune-node {
  position: relative;
  z-index: 1;
  display: grid;
  place-items: center;
  width: 38px;
  height: 38px;
  padding: 0;
  border-radius: 50%;
  border: 1.5px solid var(--line);
  background-color: var(--surface-strong);
  color: var(--muted);
  cursor: pointer;
  transition:
    border-color 150ms ease,
    background-color 150ms ease,
    box-shadow 150ms ease,
    transform 150ms ease;
}

.rune-node.is-keystone {
  width: 42px;
  height: 42px;
}

.rune-node.is-small {
  width: 34px;
  height: 34px;
}

.rune-node:hover {
  border-color: color-mix(in srgb, var(--rune-color) 60%, var(--line));
  color: var(--ink);
}

.rune-node.is-active {
  border-color: var(--rune-color);
  background-color: color-mix(in srgb, var(--rune-color) 18%, var(--surface-strong));
  color: var(--ink);
  box-shadow:
    0 0 0 3px color-mix(in srgb, var(--rune-color) 18%, transparent),
    0 6px 14px -8px var(--rune-color);
  transform: translateY(-1px);
}

.rune-glyph {
  font-size: 13px;
  font-weight: 600;
  line-height: 1;
}

.rune-node.is-keystone .rune-glyph {
  font-size: 15px;
}

.rune-picked {
  margin: 10px 0 0;
  font-size: 11px;
  line-height: 1.5;
  color: var(--muted);
}

/* —— 底部：技能 / 加点 / 出装 —— */

.loadout-grid {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: 18px;
  margin-top: 14px;
}

.loadout-title {
  margin: 0 0 8px;
  font-size: 12px;
  font-weight: 500;
  color: var(--muted);
}

.spell-pair {
  display: flex;
  gap: 6px;
}

.spell-chip {
  display: block;
  width: 36px;
  height: 36px;
  border-radius: 9px;
  overflow: hidden;
  border: 1px solid var(--line);
  background-color: var(--surface-strong);
}

.spell-chip img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.skill-order {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.skill-order-item {
  display: inline-flex;
  align-items: center;
  gap: 2px;
}

.skill-step {
  position: relative;
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  border-radius: 9px;
  border: 1px solid color-mix(in srgb, var(--accent) 32%, transparent);
  background-color: color-mix(in srgb, var(--accent) 10%, var(--surface-strong));
  color: var(--ink);
}

.skill-key {
  font-family: var(--font-num);
  font-size: 14px;
  font-weight: 700;
  line-height: 1;
}

.skill-level {
  position: absolute;
  right: 3px;
  bottom: 2px;
  font-family: var(--font-num);
  font-size: 9px;
  line-height: 1;
  color: var(--muted);
}

.skill-arrow {
  flex: none;
  color: var(--muted);
}

.items-preview {
  margin-top: 14px;
}

.items-row {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.item-slot {
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  border-radius: 9px;
  border: 1px solid var(--line);
  background-color: var(--surface-strong);
  overflow: hidden;
}

.item-slot img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.items-note {
  margin: 8px 0 0;
  font-size: 12px;
  color: var(--muted);
}

.apply-button {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  width: 100%;
  margin-top: 16px;
  padding: 11px 16px;
  border: 0;
  border-radius: 12px;
  background-color: var(--accent-strong);
  font-size: 14px;
  font-weight: 600;
  letter-spacing: 0.02em;
  color: var(--on-accent);
  cursor: pointer;
  box-shadow: 0 10px 22px -12px var(--accent-strong);
  transition:
    transform 120ms ease,
    filter 120ms ease;
}

.apply-button:hover {
  filter: brightness(1.05);
}

.apply-button:active {
  transform: translateY(1px);
}

.rune-toast {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin: 12px 0 0;
  padding: 10px 12px;
  border-radius: 10px;
  border: 1px solid color-mix(in srgb, var(--info) 32%, transparent);
  background-color: color-mix(in srgb, var(--info) 10%, transparent);
  font-size: 12px;
  line-height: 1.6;
  color: var(--ink);
}

.rune-toast > svg {
  flex: none;
  margin-top: 2px;
  color: var(--info);
}

.toast-enter-active,
.toast-leave-active {
  transition: opacity 180ms ease;
}

.toast-enter-from,
.toast-leave-to {
  opacity: 0;
}

@media (max-width: 760px) {
  .rune-branches {
    grid-template-columns: minmax(0, 1fr);
  }

  .rune-branch + .rune-branch {
    padding-left: 0;
    padding-top: 14px;
    border-left: 0;
    border-top: 1px solid var(--line);
  }

  .loadout-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
