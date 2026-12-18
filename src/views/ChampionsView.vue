<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { storeToRefs } from 'pinia'

import AppIcon from '@/components/icons/AppIcon.vue'
import PageHeader from '@/components/layout/PageHeader.vue'
import { championSquareUrl } from '@/lib/assets'
import { useAssetsStore } from '@/stores/assets'

type SortMode = 'name' | 'alias' | 'id'

const SORT_OPTIONS: ReadonlyArray<{ id: SortMode; label: string }> = [
  { id: 'name', label: '按名称' },
  { id: 'alias', label: '按字母 (A-Z)' },
  { id: 'id', label: '按 ID' },
]

const assetsStore = useAssetsStore()
const {
  champions,
  loading,
  syncing,
  error,
  usingFallback,
  championVersion,
} = storeToRefs(assetsStore)

const query = ref('')
const sortMode = ref<SortMode>('id')
const syncMessage = ref<string | null>(null)

onMounted(() => {
  void assetsStore.loadChampions()
  void assetsStore.loadVersions()
})

const filteredChampions = computed(() => {
  const keyword = query.value.trim().toLowerCase()
  const list = keyword
    ? champions.value.filter(
        (champion) =>
          champion.name.toLowerCase().includes(keyword) ||
          champion.alias.toLowerCase().includes(keyword) ||
          String(champion.id).includes(keyword),
      )
    : [...champions.value]

  return list.sort((a, b) => {
    if (sortMode.value === 'name') return a.name.localeCompare(b.name, 'zh-CN')
    if (sortMode.value === 'alias') {
      return a.alias.localeCompare(b.alias, 'en', { sensitivity: 'base' })
    }
    return a.id - b.id
  })
})

async function handleSync() {
  if (syncing.value) return
  syncMessage.value = null
  const report = await assetsStore.syncChampions()
  if (report) {
    syncMessage.value = report.updated
      ? `已同步到 v${report.toVersion}，当前共 ${report.records} 位英雄。`
      : `已是最新版本 v${report.toVersion}（${report.records} 位英雄）。`
  }
}
</script>

<template>
  <div class="champions">
    <PageHeader
      eyebrow="英雄数据"
      title="英雄数据"
      description="来自本地 SQLite 的 Data Dragon 英雄表，支持搜索、排序与手动同步；点击任意英雄可直接去配置符文。"
    />

    <section class="panel champ-toolbar" aria-label="英雄筛选与同步">
      <label class="champ-search">
        <AppIcon name="search" :size="15" />
        <input
          v-model="query"
          type="search"
          placeholder="搜索英雄名称、英文别名或 ID"
          aria-label="搜索英雄"
        />
      </label>

      <label class="champ-sort">
        <span class="champ-sort-label">排序</span>
        <select v-model="sortMode" aria-label="排序方式">
          <option v-for="option in SORT_OPTIONS" :key="option.id" :value="option.id">
            {{ option.label }}
          </option>
        </select>
        <AppIcon name="chevronDown" :size="14" />
      </label>

      <div class="champ-version">
        <span class="version-badge">
          Data Dragon {{ championVersion ? `v${championVersion}` : '版本未同步' }}
        </span>
        <span class="champ-count">{{ filteredChampions.length }} / {{ champions.length }} 位英雄</span>
      </div>

      <button type="button" class="sync-button" :disabled="syncing" @click="handleSync">
        <AppIcon name="refresh" :size="15" :class="{ 'is-spinning': syncing }" />
        <span>{{ syncing ? '同步中…' : '立即同步' }}</span>
      </button>
    </section>

    <p v-if="usingFallback" class="champ-note" role="status">
      <AppIcon name="info" :size="14" />
      <span>
        未连接后端，当前展示内置常用英雄兜底列表（{{ champions.length }} 位）；连接后端并同步后显示完整英雄表。{{
          error ? `（${error}）` : ''
        }}
      </span>
    </p>
    <p v-else-if="error" class="champ-note is-error" role="alert">
      <AppIcon name="alert" :size="14" />
      <span>最近一次操作失败：{{ error }}</span>
    </p>
    <p v-if="syncMessage" class="champ-note is-ok" role="status">
      <AppIcon name="check" :size="14" />
      <span>{{ syncMessage }}</span>
    </p>

    <p v-if="loading && champions.length === 0" class="panel champ-state" role="status">
      正在读取英雄列表…
    </p>
    <p v-else-if="filteredChampions.length === 0" class="panel champ-state" role="status">
      没有匹配的英雄，换个关键词试试。
    </p>
    <ul v-else class="champ-grid">
      <li v-for="champion in filteredChampions" :key="champion.id">
        <RouterLink
          :to="{ path: '/runes', query: { champion: champion.alias } }"
          class="champ-card panel"
          :title="`去配置 ${champion.name} 的符文`"
        >
          <img
            class="champ-img"
            :src="championSquareUrl(champion.alias)"
            :alt="champion.name"
            width="56"
            height="56"
            loading="lazy"
          />
          <span class="champ-name">{{ champion.name }}</span>
          <span class="champ-meta">#{{ champion.id }} · {{ champion.alias }}</span>
          <span class="champ-cta">
            <span>配置符文</span>
            <AppIcon name="chevronRight" :size="12" />
          </span>
        </RouterLink>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.champions {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.champions > :deep(.page-head) {
  margin-bottom: 2px;
}

.champ-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 10px;
  padding: 10px 12px;
}

.champ-search {
  display: flex;
  align-items: center;
  gap: 6px;
  flex: 1 1 170px;
  min-width: 140px;
  max-width: 260px;
  padding: 6px 10px;
  border-radius: 10px;
  border: 1px solid var(--line);
  background-color: color-mix(in srgb, var(--surface-strong) 70%, transparent);
  color: var(--muted);
}

.champ-search input {
  flex: 1;
  min-width: 0;
  border: 0;
  outline: none;
  background: transparent;
  font: inherit;
  font-size: 12px;
  color: var(--ink);
}

.champ-search input::placeholder {
  color: var(--muted);
}

.champ-sort {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: var(--muted);
}

.champ-sort-label {
  font-size: 11px;
}

.champ-sort select {
  appearance: none;
  padding: 5px 26px 5px 9px;
  border-radius: 10px;
  border: 1px solid var(--line);
  background-color: color-mix(in srgb, var(--surface-strong) 70%, transparent);
  font: inherit;
  font-size: 12px;
  color: var(--ink);
  cursor: pointer;
}

.champ-sort > svg {
  position: absolute;
  right: 8px;
  pointer-events: none;
}

.champ-version {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  margin-left: auto;
}

.version-badge {
  padding: 2px 9px;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--accent) 28%, var(--line));
  background-color: color-mix(in srgb, var(--accent) 9%, transparent);
  font-family: var(--font-num);
  font-size: 11px;
  font-weight: 600;
  color: var(--accent-ink);
  white-space: nowrap;
}

.champ-count {
  font-size: 11px;
  color: var(--muted);
  white-space: nowrap;
}

.sync-button {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  flex: none;
  padding: 6px 11px;
  border-radius: 10px;
  border: 1px solid var(--line);
  background-color: var(--surface-strong);
  font-size: 12px;
  font-weight: 500;
  color: var(--ink);
  cursor: pointer;
  transition:
    border-color 150ms ease,
    color 150ms ease;
}

.sync-button:hover:not(:disabled) {
  border-color: var(--accent);
  color: var(--accent-ink);
}

.sync-button:disabled {
  cursor: progress;
  opacity: 0.7;
}

.is-spinning {
  animation: champ-spin 1s linear infinite;
}

@keyframes champ-spin {
  to {
    transform: rotate(360deg);
  }
}

.champ-note {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  margin: 0;
  padding: 8px 12px;
  border-radius: 10px;
  border: 1px solid color-mix(in srgb, var(--info) 26%, transparent);
  background-color: color-mix(in srgb, var(--info) 8%, transparent);
  font-size: 12px;
  line-height: 1.6;
  color: var(--ink);
}

.champ-note > svg {
  flex: none;
  margin-top: 2px;
  color: var(--info);
}

.champ-note.is-error {
  border-color: color-mix(in srgb, var(--danger) 30%, transparent);
  background-color: color-mix(in srgb, var(--danger) 8%, transparent);
}

.champ-note.is-error > svg {
  color: var(--danger);
}

.champ-note.is-ok {
  border-color: color-mix(in srgb, var(--success) 30%, transparent);
  background-color: color-mix(in srgb, var(--success) 9%, transparent);
}

.champ-note.is-ok > svg {
  color: var(--success);
}

.champ-state {
  margin: 0;
  padding: 28px 18px;
  font-size: 13px;
  text-align: center;
  color: var(--muted);
}

.champ-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(112px, 1fr));
  gap: 10px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.champ-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
  padding: 12px 8px 10px;
  color: var(--ink);
  text-align: center;
  text-decoration: none;
  transition:
    border-color 150ms ease,
    transform 150ms ease,
    box-shadow 150ms ease;
}

.champ-card:hover {
  border-color: var(--accent);
  transform: translateY(-2px);
  box-shadow: 0 14px 26px -20px var(--accent);
}

.champ-img {
  width: 54px;
  height: 54px;
  margin-bottom: 3px;
  border-radius: 50%;
  border: 2px solid color-mix(in srgb, var(--accent) 26%, var(--surface-strong));
  background-color: var(--surface-strong);
  object-fit: cover;
  box-shadow: 0 5px 12px -7px rgb(var(--shadow-rgb) / 0.4);
}

.champ-name {
  max-width: 100%;
  font-size: 13px;
  font-weight: 600;
  line-height: 1.4;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.champ-meta {
  max-width: 100%;
  font-family: var(--font-num);
  font-size: 10px;
  color: var(--muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.champ-cta {
  display: inline-flex;
  align-items: center;
  gap: 1px;
  margin-top: 3px;
  font-size: 10px;
  font-weight: 500;
  color: var(--accent-ink);
  opacity: 0;
  transition: opacity 150ms ease;
}

.champ-card:hover .champ-cta,
.champ-card:focus-visible .champ-cta {
  opacity: 1;
}
</style>
