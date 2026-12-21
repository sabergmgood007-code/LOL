<script setup lang="ts">
import { computed, ref } from 'vue'

import AppIcon from '@/components/icons/AppIcon.vue'
import AugmentIcon from '@/components/aram/AugmentIcon.vue'
import { ROLE_OPTIONS, rarityLabel, rarityOf } from '@/lib/aram'
import {
  SYNERGY_SETS,
  filterSynergySets,
  resolveAugmentDescription,
  resolveSynergyMembers,
} from '@/lib/synergies'
import type { AugmentRecord } from '@/types/ipc'

const props = defineProps<{
  catalog: readonly AugmentRecord[]
  usingFallback: boolean
  compareIds: ReadonlySet<number>
}>()

const emit = defineEmits<{
  (e: 'send-to-compare', augment: AugmentRecord): void
}>()

const query = ref('')
const roleFilter = ref('')

const filteredSets = computed(() =>
  filterSynergySets(SYNERGY_SETS, {
    query: query.value,
    role: roleFilter.value || null,
  }),
)

const cards = computed(() =>
  filteredSets.value.map((set) => ({
    set,
    members: resolveSynergyMembers(set, props.catalog).map((member) => ({
      member,
      rarity: rarityOf(member.rarity),
      rarityText: rarityLabel(member.rarity),
      description: resolveAugmentDescription(member),
    })),
  })),
)

const hasFilter = computed(() => query.value.trim().length > 0 || roleFilter.value !== '')

function clearFilters() {
  query.value = ''
  roleFilter.value = ''
}
</script>

<template>
  <section class="synergy-panel" aria-label="海克斯羁绊一图流">
    <p class="synergy-source-note" role="note">
      <AppIcon name="info" :size="14" />
      <span>
        参考海克斯大乱斗流派与经典套装组合（S3 版本套装已拆分为独立符文协同）。 数据源：{{
          usingFallback
            ? '预览示例 · 内置示例词典（非真实客户端数据）'
            : 'CommunityDragon 官方 cherry-augments / augment-lists 中文词典'
        }}（当前词典 {{ catalog.length }} 枚海克斯）
      </span>
      <span class="source-pill" :class="{ 'is-preview': usingFallback }">
        {{ usingFallback ? '预览示例' : '官方词典' }}
      </span>
    </p>

    <div class="synergy-toolbar panel">
      <div class="synergy-toolbar-head">
        <div>
          <p class="eyebrow">海克斯羁绊一图流</p>
          <h2 class="synergy-toolbar-title">8 大海克斯大乱斗核心流派</h2>
        </div>
        <span class="synergy-toolbar-count">{{ cards.length }} / {{ SYNERGY_SETS.length }} 套</span>
      </div>

      <div class="synergy-controls">
        <label class="synergy-search">
          <AppIcon name="search" :size="14" />
          <input
            v-model="query"
            type="search"
            class="synergy-search-input"
            placeholder="搜索羁绊名 / 海克斯名 / 拼音缩写，如 金币雨、大法师、zjsx"
            aria-label="搜索海克斯羁绊或海克斯名称"
          />
        </label>

        <label class="synergy-role-field">
          <AppIcon name="helmet" :size="14" />
          <select v-model="roleFilter" class="synergy-role-select" aria-label="按适配定位筛选">
            <option value="">全部定位</option>
            <option v-for="role in ROLE_OPTIONS" :key="role.id" :value="role.id">
              {{ role.label }}
            </option>
          </select>
          <AppIcon name="chevronDown" :size="12" class="role-chevron" />
        </label>

        <button v-if="hasFilter" type="button" class="synergy-clear-button" @click="clearFilters">
          清空筛选
        </button>
      </div>
    </div>

    <div v-if="cards.length > 0" class="synergy-grid">
      <article
        v-for="card in cards"
        :key="card.set.id"
        class="panel synergy-card"
        :data-synergy-id="card.set.id"
      >
        <header class="synergy-card-head">
          <div class="synergy-title-wrap">
            <p class="eyebrow">{{ card.set.archetype }}</p>
            <h3 class="synergy-name">{{ card.set.name }}</h3>
          </div>
          <span
            class="synergy-member-count"
            :title="`词典匹配到 ${card.members.length} / ${card.set.members.length} 枚套内海克斯`"
          >
            {{ card.members.length }} / {{ card.set.members.length }} 枚
          </span>
        </header>

        <p class="synergy-summary">
          <AppIcon name="sparkles" :size="13" />
          <span>套装看点：{{ card.set.summary }}</span>
        </p>

        <ul class="synergy-combos">
          <li v-for="combo in card.set.combos" :key="combo.count" class="synergy-combo">
            <span class="combo-badge" :class="`is-${combo.count}`">{{ combo.count }} 件</span>
            <span class="combo-text"
              ><strong>{{ combo.label }}：</strong>{{ combo.text }}</span
            >
          </li>
        </ul>

        <div class="synergy-fits">
          <span class="fits-label">适配英雄</span>
          <span v-for="fit in card.set.fits" :key="fit" class="fit-pill">{{ fit }}</span>
        </div>

        <ul
          v-if="card.members.length > 0"
          class="member-list"
          :aria-label="`${card.set.name} 海克斯成员`"
        >
          <li
            v-for="entry in card.members"
            :key="entry.member.id"
            class="member-row"
            :data-augment-id="entry.member.id"
          >
            <AugmentIcon :augment="entry.member" :size="32" />
            <div class="member-body">
              <div class="member-title-row">
                <span class="member-name">{{ entry.member.name }}</span>
                <span class="rarity-pill" :class="`is-${entry.rarity}`">
                  {{ entry.rarityText }}
                </span>
                <span
                  v-if="entry.description.source === 'fallback'"
                  class="summary-source"
                  title="后端未提供官方中文描述，展示 KIWI 经典简述兜底"
                >
                  模式简述
                </span>
              </div>
              <p class="member-desc">{{ entry.description.text }}</p>
            </div>
            <button
              type="button"
              class="send-compare-button"
              :class="{ 'is-active': compareIds.has(entry.member.id) }"
              :aria-pressed="compareIds.has(entry.member.id)"
              :title="`把「${entry.member.name}」送入局内三选一对比器并跳回构筑页查看`"
              @click="emit('send-to-compare', entry.member)"
            >
              {{ compareIds.has(entry.member.id) ? '已入对比 · 查看' : '送入三选一对比' }}
            </button>
          </li>
        </ul>
        <p v-else class="synergy-empty">
          词典尚未加载到该羁绊的海克斯成员，请稍候或同步海克斯词典。
        </p>
      </article>
    </div>

    <p v-else class="panel synergy-no-result" role="status">
      <AppIcon name="search" :size="16" />
      <span
        >没有匹配的羁绊或海克斯，试试更短的关键词（如 金币 / 大法师 / djl），或切换定位筛选。</span
      >
    </p>
  </section>
</template>

<style scoped>
.synergy-panel {
  display: flex;
  flex-direction: column;
  gap: 11px;
  min-width: 0;
}

.synergy-source-note {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  margin: 0;
  padding: 7px 10px;
  border: 1px solid color-mix(in srgb, var(--info) 30%, var(--line));
  border-radius: 10px;
  background-color: color-mix(in srgb, var(--info) 6%, transparent);
  font-size: 11.5px;
  line-height: 1.6;
  color: var(--muted);
}

.synergy-source-note > svg {
  flex: none;
  margin-top: 2px;
}

.source-pill {
  flex: none;
  margin-left: auto;
  padding: 1px 7px;
  border: 1px solid color-mix(in srgb, var(--success) 35%, transparent);
  border-radius: 999px;
  background-color: color-mix(in srgb, var(--success) 10%, transparent);
  font-size: 9.5px;
  font-weight: 600;
  line-height: 1.6;
  color: var(--success);
  white-space: nowrap;
}

.source-pill.is-preview {
  border-color: color-mix(in srgb, var(--info) 35%, transparent);
  background-color: color-mix(in srgb, var(--info) 10%, transparent);
  color: var(--info);
}

.synergy-toolbar {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 11px 12px;
}

.synergy-toolbar-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 4px 10px;
}

.synergy-toolbar-head .eyebrow {
  margin: 0;
}

.synergy-toolbar-title {
  margin: 1px 0 0;
  font-size: 16px;
  font-weight: 600;
  line-height: 1.35;
  color: var(--ink);
}

.synergy-toolbar-count {
  font-family: var(--font-num);
  font-size: 10.5px;
  color: var(--muted);
  white-space: nowrap;
}

.synergy-controls {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}

.synergy-search {
  display: flex;
  align-items: center;
  gap: 6px;
  flex: 1;
  min-width: 210px;
  height: 31px;
  padding: 0 9px;
  border: 1px solid var(--line);
  border-radius: 9px;
  background-color: color-mix(in srgb, var(--surface-strong) 78%, transparent);
  color: var(--muted);
  transition: border-color 150ms ease;
}

.synergy-search:focus-within {
  border-color: var(--accent);
}

.synergy-search-input {
  flex: 1;
  min-width: 0;
  border: 0;
  outline: none;
  background: transparent;
  font: inherit;
  font-size: 11.5px;
  color: var(--ink);
}

.synergy-search-input::placeholder {
  color: var(--muted);
}

.synergy-role-field {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 31px;
  padding: 0 9px;
  border: 1px solid var(--line);
  border-radius: 9px;
  background-color: color-mix(in srgb, var(--surface-strong) 78%, transparent);
  color: var(--muted);
}

.synergy-role-field:focus-within {
  border-color: var(--accent);
}

.synergy-role-select {
  appearance: none;
  padding-right: 14px;
  border: 0;
  outline: none;
  background: transparent;
  font: inherit;
  font-size: 11.5px;
  color: var(--ink);
  cursor: pointer;
}

.role-chevron {
  position: absolute;
  right: 6px;
  pointer-events: none;
}

.synergy-clear-button {
  height: 31px;
  padding: 0 10px;
  border: 1px solid var(--line);
  border-radius: 9px;
  background-color: color-mix(in srgb, var(--surface-strong) 78%, transparent);
  font: inherit;
  font-size: 11px;
  color: var(--muted);
  cursor: pointer;
  white-space: nowrap;
}

.synergy-clear-button:hover {
  border-color: var(--accent);
  color: var(--accent-ink);
}

.synergy-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(330px, 1fr));
  gap: 11px;
  align-items: start;
}

.synergy-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
  padding: 12px;
}

.synergy-card-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
}

.synergy-title-wrap {
  min-width: 0;
}

.synergy-title-wrap .eyebrow {
  margin: 0;
  font-size: 10px;
}

.synergy-name {
  margin: 1px 0 0;
  font-size: 15px;
  font-weight: 600;
  line-height: 1.35;
  color: var(--ink);
}

.synergy-member-count {
  flex: none;
  padding: 1px 7px;
  border: 1px solid var(--line);
  border-radius: 999px;
  background-color: color-mix(in srgb, var(--surface-strong) 66%, transparent);
  font-family: var(--font-num);
  font-size: 9.5px;
  font-weight: 600;
  line-height: 1.6;
  color: var(--muted);
  white-space: nowrap;
}

.synergy-summary {
  display: flex;
  align-items: flex-start;
  gap: 5px;
  margin: 0;
  padding: 6px 8px;
  border: 1px solid color-mix(in srgb, var(--accent) 30%, var(--line));
  border-radius: 9px;
  background-color: color-mix(in srgb, var(--accent) 8%, transparent);
  font-size: 11.5px;
  font-weight: 600;
  line-height: 1.55;
  color: var(--accent-ink);
}

.synergy-summary > svg {
  flex: none;
  margin-top: 2px;
}

.synergy-combos {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.synergy-combo {
  display: flex;
  align-items: flex-start;
  gap: 5px;
  font-size: 11px;
  line-height: 1.55;
  color: var(--muted);
}

.combo-badge {
  flex: none;
  margin-top: 1px;
  padding: 0 5px;
  border: 1px solid color-mix(in srgb, var(--info) 36%, transparent);
  border-radius: 999px;
  background-color: color-mix(in srgb, var(--info) 9%, transparent);
  font-size: 9px;
  font-weight: 700;
  line-height: 1.55;
  color: var(--info);
  white-space: nowrap;
}

.combo-badge.is-3 {
  border-color: color-mix(in srgb, var(--warn) 45%, transparent);
  background-color: color-mix(in srgb, var(--gold-soft) 60%, transparent);
  color: var(--warn);
}

.combo-text {
  min-width: 0;
  overflow-wrap: anywhere;
}

.combo-text strong {
  color: var(--ink);
  font-weight: 600;
}

.synergy-fits {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px;
}

.fits-label {
  font-size: 10px;
  font-weight: 600;
  color: var(--muted);
  white-space: nowrap;
}

.fit-pill {
  padding: 0 6px;
  border: 1px solid var(--line);
  border-radius: 999px;
  background-color: color-mix(in srgb, var(--muted) 8%, transparent);
  font-size: 9.5px;
  font-weight: 500;
  line-height: 1.6;
  color: var(--ink);
  white-space: nowrap;
}

.member-list {
  display: flex;
  flex-direction: column;
  gap: 5px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.member-row {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  padding: 6px 7px;
  border: 1px solid var(--line);
  border-radius: 10px;
  background-color: color-mix(in srgb, var(--surface-strong) 60%, transparent);
  min-width: 0;
}

.member-body {
  display: flex;
  flex-direction: column;
  gap: 2px;
  flex: 1;
  min-width: 0;
}

.member-title-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 3px 5px;
}

.member-name {
  font-size: 12px;
  font-weight: 600;
  line-height: 1.3;
  color: var(--ink);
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

.summary-source {
  flex: none;
  padding: 0 4px;
  border: 1px solid color-mix(in srgb, var(--info) 35%, transparent);
  border-radius: 999px;
  background-color: color-mix(in srgb, var(--info) 9%, transparent);
  font-size: 8.5px;
  font-weight: 600;
  line-height: 1.5;
  color: var(--info);
  white-space: nowrap;
}

.member-desc {
  margin: 0;
  font-size: 10.5px;
  line-height: 1.55;
  color: var(--muted);
  overflow-wrap: anywhere;
}

.send-compare-button {
  flex: none;
  align-self: center;
  padding: 3px 7px;
  border: 1px solid color-mix(in srgb, var(--accent) 38%, var(--line));
  border-radius: 8px;
  background-color: color-mix(in srgb, var(--accent) 9%, transparent);
  font: inherit;
  font-size: 9.5px;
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

.send-compare-button:hover {
  border-color: var(--accent);
  background-color: color-mix(in srgb, var(--accent) 16%, transparent);
}

.send-compare-button.is-active {
  border-color: var(--accent-strong);
  background-color: var(--accent-strong);
  color: var(--on-accent);
}

.synergy-empty {
  margin: 0;
  padding: 8px;
  border: 1px dashed var(--line);
  border-radius: 9px;
  font-size: 11px;
  line-height: 1.55;
  color: var(--muted);
}

.synergy-no-result {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  margin: 0;
  padding: 24px 14px;
  font-size: 12px;
  color: var(--muted);
}

@media (max-width: 760px) {
  .synergy-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .member-row {
    flex-wrap: wrap;
  }

  .send-compare-button {
    align-self: flex-end;
  }
}
</style>
