<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { storeToRefs } from 'pinia'

import ChampionBuildPanel from '@/components/aram/ChampionBuildPanel.vue'
import SynergySetsPanel from '@/components/aram/SynergySetsPanel.vue'
import TierBadge from '@/components/aram/TierBadge.vue'
import AppIcon from '@/components/icons/AppIcon.vue'
import PageHeader from '@/components/layout/PageHeader.vue'
import {
  ROLE_LABELS,
  ROLE_OPTIONS,
  balanceToneSummary,
  filterAndSortAramRanks,
  formatRate,
  rankDelta,
  resolveChampionBalance,
  type AramRankSortBy,
  type BalanceToneSummary,
} from '@/lib/aram'
import { championSquareUrl, handleImageError } from '@/lib/assets'
import { championById } from '@/lib/champions'
import { clientCommands } from '@/lib/ipc/commands'
import { toIpcError } from '@/lib/ipc/errors'
import { useAramStore } from '@/stores/aram'
import { useAssetsStore } from '@/stores/assets'
import { useAutomationStore } from '@/stores/automation'
import { useClientStore } from '@/stores/client'
import { useMatchesStore } from '@/stores/matches'
import type { AramBalanceModifier, AramChampionRank, AugmentRecord } from '@/types/ipc'

const TIER_FILTERS: ReadonlyArray<{ id: number; label: string }> = [
  { id: 0, label: '全部' },
  { id: 1, label: 'T1' },
  { id: 2, label: 'T2' },
  { id: 3, label: 'T3' },
  { id: 4, label: 'T4' },
  { id: 5, label: 'T5' },
]

const SORT_OPTIONS: ReadonlyArray<{ id: AramRankSortBy; label: string }> = [
  { id: 'tier', label: '综合梯队' },
  { id: 'winRate', label: '胜率' },
  { id: 'pickRate', label: '登场率' },
  { id: 'kda', label: 'KDA' },
]

const aramStore = useAramStore()
const assetsStore = useAssetsStore()
const automationStore = useAutomationStore()
const clientStore = useClientStore()
const matchesStore = useMatchesStore()

const {
  tierList,
  augments,
  balanceMap,
  compareSlots,
  loadingTier,
  error,
  usingFallback,
  hasTierList,
} = storeToRefs(aramStore)
const { aramBench, loaded: automationLoaded, saveError } = storeToRefs(automationStore)
const { champSelect, phase } = storeToRefs(clientStore)

// —— 顶部视图切换：英雄梯队与构筑 / 海克斯羁绊一图流 ——

type AramViewMode = 'build' | 'synergy'
const viewMode = ref<AramViewMode>('build')

const compareIds = computed(() => {
  const ids = new Set<number>()
  for (const slot of compareSlots.value) {
    if (slot) ids.add(slot.id)
  }
  return ids
})

function sendToCompare(augment: AugmentRecord) {
  aramStore.addToCompare(augment)
  viewMode.value = 'build'
}

// —— 排行榜筛选与排序 ——

const tierFilter = ref(0)
const roleFilter = ref('')
const sortBy = ref<AramRankSortBy>('tier')
const query = ref('')

const totalChampions = computed(() => tierList.value?.champions.length ?? 0)

const filteredRanks = computed(() =>
  filterAndSortAramRanks(tierList.value?.champions ?? [], {
    query: query.value,
    tier: tierFilter.value === 0 ? null : tierFilter.value,
    role: roleFilter.value || null,
    sortBy: sortBy.value,
    championNameOf: (championId) => {
      const found = championById(championId)
      return found ? { name: found.name, alias: found.alias } : null
    },
  }),
)

interface RankRow extends AramChampionRank {
  delta: number | null
  displayName: string
  alias: string
  primaryRole: string
  balance: AramBalanceModifier | null
  balanceTone: BalanceToneSummary
}

const rows = computed<RankRow[]>(() =>
  filteredRanks.value.map((rank) => {
    const found = championById(rank.championId)
    const firstRole = rank.roles[0] ?? ''
    const alias = found?.alias ?? ''
    const balance = resolveChampionBalance(
      rank.championId,
      rank.balance ?? null,
      balanceMap.value,
      alias || null,
    )
    return {
      ...rank,
      delta: rankDelta(rank.rank, rank.rankPrevPatch),
      displayName: found?.name ?? `英雄 #${rank.championId}`,
      alias,
      primaryRole: ROLE_LABELS[firstRole.toUpperCase()] ?? (firstRole || '未知定位'),
      balance,
      balanceTone: balanceToneSummary(balance),
    }
  }),
)

function formatUpdatedAt(timestamp: number): string {
  if (!Number.isFinite(timestamp) || timestamp <= 0) return '--'
  const ms = timestamp < 1e12 ? timestamp * 1000 : timestamp
  const date = new Date(ms)
  if (Number.isNaN(date.getTime())) return '--'
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

const updatedText = computed(() => formatUpdatedAt(tierList.value?.updatedAt ?? 0))
const sourceText = computed(() => tierList.value?.source?.trim() || '未知数据源')

// —— 右侧当前英雄与选人联动 ——

const selectedChampionId = ref(0)
const selectedRank = computed(() =>
  selectedChampionId.value > 0 ? aramStore.rankOf(selectedChampionId.value) : null,
)

function selectChampion(championId: number) {
  if (!Number.isFinite(championId) || championId <= 0) return
  selectedChampionId.value = Math.trunc(championId)
  void aramStore.loadChampionBuild(selectedChampionId.value)
}

// 榜单首次加载后默认选中榜首
watch(
  tierList,
  (list) => {
    if (selectedChampionId.value > 0 || !list || list.champions.length === 0) return
    const first = list.champions[0]
    if (first) selectChampion(first.championId)
  },
  { immediate: true },
)

// —— 心愿单（与自动工具的 aramBench.wishlistChampionIds 实时同步） ——

function isWishlisted(championId: number): boolean {
  return aramBench.value.wishlistChampionIds.includes(championId)
}

async function toggleWishlist(championId: number) {
  if (!automationLoaded.value) await automationStore.ensureLoaded()
  if (isWishlisted(championId)) {
    await automationStore.removePriority('aramBench', championId)
  } else {
    await automationStore.addPriority('aramBench', championId)
  }
}

// —— 顶部选人期间实时梯队横幅 ——

interface LiveChampionCard {
  id: number
  name: string
  alias: string
  tier: number
  winRateText: string
  isLocal: boolean
  balance: AramBalanceModifier | null
  balanceTone: BalanceToneSummary
}

const liveCards = computed<LiveChampionCard[]>(() => {
  const summary = champSelect.value
  if (phase.value !== 'ChampSelect' || !summary) return []
  const localId = summary.localChampionId > 0 ? Math.trunc(summary.localChampionId) : 0
  const benchIds = Array.isArray(summary.benchChampionIds) ? summary.benchChampionIds : []
  if (localId <= 0 && benchIds.length === 0) return []

  const entries: Array<{ id: number; isLocal: boolean }> = []
  const seen = new Set<number>()
  if (localId > 0) {
    entries.push({ id: localId, isLocal: true })
    seen.add(localId)
  }
  for (const rawId of benchIds) {
    const id = Number.isFinite(rawId) ? Math.trunc(rawId) : 0
    if (id <= 0 || seen.has(id)) continue
    seen.add(id)
    entries.push({ id, isLocal: false })
  }

  return entries.map((entry) => {
    const champion = championById(entry.id)
    const rank = aramStore.rankOf(entry.id)
    const alias = champion?.alias ?? ''
    const balance = resolveChampionBalance(
      entry.id,
      rank?.balance ?? null,
      balanceMap.value,
      alias || null,
    )
    return {
      id: entry.id,
      name: champion?.name ?? `英雄 #${entry.id}`,
      alias,
      tier: rank?.tier ?? 0,
      winRateText: formatRate(rank?.winRate),
      isLocal: entry.isLocal,
      balance,
      balanceTone: balanceToneSummary(balance),
    }
  })
})

const showLiveBanner = computed(() => liveCards.value.length > 0)
const localLiveCard = computed(() => liveCards.value.find((card) => card.isLocal) ?? null)
const benchLiveCards = computed(() => liveCards.value.filter((card) => !card.isLocal))
const localChampionLocked = computed(() => champSelect.value?.localChampionLocked === true)

const swappingId = ref<number | null>(null)
const swapFeedback = ref<{ type: 'success' | 'error'; message: string } | null>(null)

async function swapBenchChampion(card: LiveChampionCard) {
  if (swappingId.value !== null) return
  swappingId.value = card.id
  swapFeedback.value = null
  try {
    await clientCommands.swapBenchChampion(card.id)
    swapFeedback.value = {
      type: 'success',
      message: `已向客户端发送备战席秒换请求：${card.name}，等待选人状态刷新。`,
    }
  } catch (cause) {
    swapFeedback.value = {
      type: 'error',
      message: `秒换 ${card.name} 失败：${toIpcError(cause).message}`,
    }
  } finally {
    swappingId.value = null
  }
}

// 进入大乱斗选人 / 本局英雄变化时自动切换到该英雄；同英雄重复事件不打断手动选择
const lastAutoLocalChampionId = ref(0)
watch(
  () => [phase.value, champSelect.value?.localChampionId ?? 0] as const,
  ([currentPhase, localId]) => {
    if (currentPhase !== 'ChampSelect' || localId <= 0) {
      lastAutoLocalChampionId.value = 0
      return
    }
    const normalized = Math.trunc(localId)
    if (lastAutoLocalChampionId.value !== normalized) {
      lastAutoLocalChampionId.value = normalized
      selectChampion(normalized)
    }
  },
  { immediate: true },
)

// —— 首次加载 ——

onMounted(() => {
  void aramStore.ensureTierListLoaded()
  void aramStore.ensureAugmentsLoaded()
  void aramStore.ensureBalanceMapLoaded()
  void automationStore.ensureLoaded()
  void assetsStore.loadVersions()
  if (clientStore.isConnected && clientStore.summoner) {
    void matchesStore.ensureSelfLoaded()
  } else {
    void matchesStore.ensureLoaded()
  }
})

watch(
  () => clientStore.isConnected && !!clientStore.summoner,
  (ready) => {
    if (ready) void matchesStore.ensureSelfLoaded()
  },
)
</script>

<template>
  <div class="aram-view">
    <PageHeader
      eyebrow="大乱斗榜"
      title="大乱斗胜率排行榜"
      description="参考 OP.GG 的大乱斗梯队榜、单英雄最佳海克斯强化符文速查与大乱斗构筑；选人阶段自动联动当前英雄与备战席。"
    />

    <!-- 视图切换：英雄梯队与构筑 / 海克斯羁绊一图流 -->
    <div class="view-switch" role="tablist" aria-label="大乱斗视图切换">
      <button
        type="button"
        role="tab"
        class="view-switch-pill"
        :class="{ 'is-active': viewMode === 'build' }"
        :aria-selected="viewMode === 'build'"
        data-view="build"
        @click="viewMode = 'build'"
      >
        <AppIcon name="trophy" :size="14" />
        <span>英雄梯队与构筑</span>
      </button>
      <button
        type="button"
        role="tab"
        class="view-switch-pill"
        :class="{ 'is-active': viewMode === 'synergy' }"
        :aria-selected="viewMode === 'synergy'"
        data-view="synergy"
        @click="viewMode = 'synergy'"
      >
        <AppIcon name="sparkles" :size="14" />
        <span>海克斯羁绊一图流</span>
      </button>
    </div>

    <!-- 选人期实时梯队横幅 -->
    <section v-if="showLiveBanner" class="panel live-banner" aria-label="选人实时梯队">
      <header class="live-banner-head">
        <span class="live-dot" aria-hidden="true" />
        <span class="live-banner-title">选人实时梯队</span>
        <span v-if="localLiveCard" class="live-banner-current">
          当前持有：{{ localLiveCard.name }}
          <span v-if="localChampionLocked" class="lock-pill">已锁定</span>
        </span>
        <span v-if="benchLiveCards.length > 0" class="live-banner-bench">
          备战席 {{ benchLiveCards.length }} 位可秒换
        </span>
        <span class="live-banner-hint">点击任意英雄即可在右侧查看最佳海克斯</span>
      </header>

      <div class="live-cards">
        <article
          v-for="card in liveCards"
          :key="card.id"
          class="live-champion"
          :class="{
            'is-local': card.isLocal,
            'is-selected': selectedChampionId === card.id,
          }"
          :data-champion-id="card.id"
        >
          <button
            type="button"
            class="live-champion-main"
            :aria-label="`查看 ${card.name} 的大乱斗构筑`"
            @click="selectChampion(card.id)"
          >
            <span class="live-avatar">
              <span class="live-avatar-fallback" aria-hidden="true">
                <AppIcon name="helmet" :size="14" />
              </span>
              <img
                v-if="card.alias"
                class="live-avatar-img"
                :src="championSquareUrl(card.alias)"
                :alt="card.name"
                width="34"
                height="34"
                @error="handleImageError($event)"
              />
            </span>
            <span class="live-champion-info">
              <span class="live-name-row">
                <span class="live-name">{{ card.name }}</span>
                <TierBadge v-if="card.tier > 0" :tier="card.tier" size="sm" />
              </span>
              <span class="live-meta-row">
                <span v-if="card.isLocal" class="local-tag">当前持有</span>
                <span class="live-win">胜率 {{ card.winRateText }}</span>
                <span
                  v-if="card.balanceTone.tone !== 'neutral'"
                  class="balance-pill is-compact"
                  :class="`is-${card.balanceTone.tone}`"
                  :title="card.balanceTone.tooltip"
                >
                  {{ card.balanceTone.shortText }}
                </span>
              </span>
            </span>
          </button>

          <button
            v-if="!card.isLocal"
            type="button"
            class="swap-bench-button"
            :disabled="swappingId === card.id"
            :aria-label="`秒换 ${card.name}`"
            @click="swapBenchChampion(card)"
          >
            {{ swappingId === card.id ? '换…' : '秒换' }}
          </button>
        </article>
      </div>

      <Transition name="aram-fade">
        <p
          v-if="swapFeedback"
          class="swap-feedback"
          :class="`is-${swapFeedback.type}`"
          :role="swapFeedback.type === 'error' ? 'alert' : 'status'"
        >
          <AppIcon :name="swapFeedback.type === 'error' ? 'alert' : 'check'" :size="13" />
          <span>{{ swapFeedback.message }}</span>
        </p>
      </Transition>
    </section>

    <p v-if="usingFallback" class="aram-preview-note" role="status">
      <AppIcon name="info" :size="14" />
      <span>
        预览示例：当前未检测到桌面客户端，展示内置的 173 位英雄示例榜单、海克斯示例词典（含 8
        大羁绊核心成员）与示例平衡修正；在桌面客户端中会自动读取真实后端数据。
      </span>
    </p>

    <p v-if="error && !loadingTier" class="aram-note is-error" role="alert">
      <AppIcon name="alert" :size="14" />
      <span>{{ hasTierList ? `最近一次请求失败：${error}` : `加载大乱斗榜单失败：${error}` }}</span>
      <button
        v-if="!hasTierList"
        type="button"
        class="note-retry"
        @click="aramStore.refreshTierList()"
      >
        重试
      </button>
    </p>
    <p v-if="saveError" class="aram-note is-error" role="alert">
      <AppIcon name="alert" :size="14" />
      <span>同步心愿单失败：{{ saveError }}</span>
    </p>

    <SynergySetsPanel
      v-if="viewMode === 'synergy'"
      :catalog="augments"
      :using-fallback="usingFallback"
      :compare-ids="compareIds"
      @send-to-compare="sendToCompare"
    />

    <div v-else class="aram-grid">
      <!-- 左栏：大乱斗胜率排行榜 -->
      <section class="panel tier-panel" aria-label="大乱斗胜率排行榜">
        <div class="tier-toolbar">
          <div class="tier-pills" role="group" aria-label="梯队筛选">
            <button
              v-for="filter in TIER_FILTERS"
              :key="filter.id"
              type="button"
              class="tier-filter"
              :class="[`is-t${filter.id}`, { 'is-active': tierFilter === filter.id }]"
              :aria-pressed="tierFilter === filter.id"
              :data-tier="filter.id"
              @click="tierFilter = filter.id"
            >
              {{ filter.label }}
            </button>
          </div>

          <div class="toolbar-controls">
            <label class="filter-field role-field">
              <AppIcon name="helmet" :size="14" />
              <select v-model="roleFilter" class="role-select" aria-label="定位筛选">
                <option value="">全部定位</option>
                <option v-for="role in ROLE_OPTIONS" :key="role.id" :value="role.id">
                  {{ role.label }}
                </option>
              </select>
              <AppIcon name="chevronDown" :size="12" class="field-chevron" />
            </label>

            <label class="filter-field search-field">
              <AppIcon name="search" :size="14" />
              <input
                v-model="query"
                type="search"
                class="aram-search-input"
                placeholder="搜索英雄名 / 别名"
                aria-label="搜索大乱斗英雄"
              />
            </label>

            <label class="filter-field sort-field">
              <span class="field-label">排序</span>
              <select v-model="sortBy" class="sort-select" aria-label="排序方式">
                <option v-for="option in SORT_OPTIONS" :key="option.id" :value="option.id">
                  {{ option.label }}
                </option>
              </select>
              <AppIcon name="chevronDown" :size="12" class="field-chevron" />
            </label>

            <button
              type="button"
              class="refresh-tier-button"
              :disabled="loadingTier"
              @click="aramStore.refreshTierList()"
            >
              <AppIcon name="refresh" :size="14" :class="{ 'is-spinning': loadingTier }" />
              <span>{{ loadingTier ? '刷新中…' : '刷新榜单' }}</span>
            </button>
          </div>

          <div class="tier-meta">
            <span class="source-badge" :class="{ 'is-preview': usingFallback }">
              {{ usingFallback ? '预览示例' : '实时数据' }}
            </span>
            <span class="source-text" :title="sourceText">数据源：{{ sourceText }}</span>
            <span class="updated-text">更新于 {{ updatedText }}</span>
            <span class="count-text">{{ rows.length }} / {{ totalChampions }} 位英雄</span>
            <button
              v-if="!usingFallback"
              type="button"
              class="sync-augments-button"
              :disabled="aramStore.syncingAugments"
              title="同步海克斯中文词典与图标"
              @click="aramStore.syncAugments()"
            >
              {{ aramStore.syncingAugments ? '同步词典中…' : '同步海克斯词典' }}
            </button>
          </div>
        </div>

        <div v-if="loadingTier && !hasTierList" class="tier-state" role="status">
          <span class="aram-spinner" aria-hidden="true" />
          <span>正在读取大乱斗榜单…</span>
        </div>

        <p v-else-if="!hasTierList" class="tier-state" role="status">
          <AppIcon name="alert" :size="16" />
          <span>暂时无法获取大乱斗榜单，请检查客户端连接后点击「刷新榜单」重试。</span>
        </p>

        <p v-else-if="rows.length === 0" class="tier-state" role="status">
          <AppIcon name="search" :size="16" />
          <span>没有匹配的英雄，试试切换梯队 / 定位，或清空搜索关键词。</span>
        </p>

        <ul v-else class="rank-list">
          <li v-for="row in rows" :key="row.championId">
            <div
              class="rank-row"
              :class="{
                'is-selected': selectedChampionId === row.championId,
                'is-wishlisted': isWishlisted(row.championId),
              }"
              role="button"
              tabindex="0"
              :aria-pressed="selectedChampionId === row.championId"
              :aria-label="`查看 ${row.displayName} 的大乱斗构筑`"
              :data-champion-id="row.championId"
              @click="selectChampion(row.championId)"
              @keydown.enter.prevent="selectChampion(row.championId)"
              @keydown.space.prevent="selectChampion(row.championId)"
            >
              <span class="rank-index">
                <span class="rank-number">#{{ row.rank }}</span>
                <span
                  v-if="row.delta !== null && row.delta > 0"
                  class="rank-delta is-up"
                  :title="`较上版本上升 ${row.delta} 位`"
                >
                  ▲{{ row.delta }}
                </span>
                <span
                  v-else-if="row.delta !== null && row.delta < 0"
                  class="rank-delta is-down"
                  :title="`较上版本下降 ${Math.abs(row.delta)} 位`"
                >
                  ▼{{ Math.abs(row.delta) }}
                </span>
                <span
                  v-else-if="row.delta === 0"
                  class="rank-delta is-even"
                  title="排名与上版本持平"
                >
                  —
                </span>
                <span v-else class="rank-delta is-unknown" title="上版本暂无排名数据">·</span>
              </span>

              <span class="rank-champion">
                <span class="rank-avatar">
                  <span class="rank-avatar-fallback" aria-hidden="true">
                    <AppIcon name="helmet" :size="17" />
                  </span>
                  <img
                    v-if="row.alias"
                    class="rank-avatar-img"
                    :src="championSquareUrl(row.alias)"
                    :alt="row.displayName"
                    width="34"
                    height="34"
                    loading="lazy"
                    @error="handleImageError($event)"
                  />
                </span>
                <span class="rank-name-group">
                  <span class="rank-name">{{ row.displayName }}</span>
                  <span class="role-pill">{{ row.primaryRole }}</span>
                  <span
                    v-if="row.balanceTone.tone !== 'neutral'"
                    class="balance-pill"
                    :class="`is-${row.balanceTone.tone}`"
                    :title="row.balanceTone.tooltip"
                  >
                    {{ row.balanceTone.shortText }}
                  </span>
                </span>
              </span>

              <TierBadge :tier="row.tier" size="sm" class="rank-tier" />

              <span class="rank-winrate">
                <span class="winrate-head">
                  <strong :class="{ 'is-high': row.winRate >= 0.52 }">
                    {{ formatRate(row.winRate) }}
                  </strong>
                  <small>胜率</small>
                </span>
                <span class="winrate-track" aria-hidden="true">
                  <span
                    class="winrate-fill"
                    :class="{ 'is-high': row.winRate >= 0.52 }"
                    :style="{ width: `${Math.min(100, Math.max(0, row.winRate * 100))}%` }"
                  />
                </span>
              </span>

              <span class="rank-metric is-pickrate">
                <strong>{{ formatRate(row.pickRate) }}</strong>
                <small>登场率</small>
              </span>

              <span class="rank-metric">
                <strong>{{ row.kda.toFixed(2) }}</strong>
                <small>KDA</small>
              </span>

              <button
                type="button"
                class="wish-button"
                :class="{ 'is-wishlisted': isWishlisted(row.championId) }"
                :aria-pressed="isWishlisted(row.championId)"
                :aria-label="
                  isWishlisted(row.championId)
                    ? `将 ${row.displayName} 移出心愿单`
                    : `将 ${row.displayName} 加入心愿单`
                "
                :title="
                  isWishlisted(row.championId)
                    ? '已入大乱斗备战席心愿单，点击移出'
                    : '加入大乱斗备战席心愿单'
                "
                @click.stop="toggleWishlist(row.championId)"
                @keydown.stop
              >
                <span aria-hidden="true">★</span>
                <span>{{ isWishlisted(row.championId) ? '已入心愿单' : '心愿' }}</span>
              </button>
            </div>
          </li>
        </ul>
      </section>

      <!-- 右栏：单英雄构筑与最佳海克斯 -->
      <aside class="aram-side" aria-label="英雄大乱斗构筑">
        <ChampionBuildPanel
          v-if="selectedChampionId > 0"
          :champion-id="selectedChampionId"
          :rank="selectedRank"
        />
        <p v-else class="panel side-placeholder" role="status">
          点击左侧排行榜中的任意英雄，查看最佳海克斯与完整大乱斗构筑。
        </p>
      </aside>
    </div>
  </div>
</template>

<style scoped>
.aram-view {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.aram-view > :deep(.page-head) {
  margin-bottom: 0;
}

/* —— 顶部视图切换胶囊 —— */

.view-switch {
  display: inline-flex;
  align-items: center;
  align-self: flex-start;
  flex-wrap: wrap;
  gap: 4px;
  padding: 3px;
  border: 1px solid var(--line);
  border-radius: 999px;
  background-color: color-mix(in srgb, var(--surface-strong) 68%, transparent);
}

.view-switch-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 5px 13px;
  border: 1px solid transparent;
  border-radius: 999px;
  background: transparent;
  font: inherit;
  font-size: 12px;
  font-weight: 500;
  line-height: 1.4;
  color: var(--muted);
  cursor: pointer;
  transition:
    background-color 150ms ease,
    color 150ms ease,
    border-color 150ms ease;
}

.view-switch-pill:hover {
  color: var(--ink);
}

.view-switch-pill.is-active {
  border-color: color-mix(in srgb, var(--accent) 45%, var(--line));
  background-color: var(--accent-strong);
  color: var(--on-accent);
  font-weight: 600;
  box-shadow: 0 6px 14px -10px var(--accent-strong);
}

/* —— 平衡修正徽标（榜单行 / 备战席卡片） —— */

.balance-pill {
  flex: none;
  padding: 0 5px;
  border-radius: 999px;
  border: 1px solid var(--line);
  font-size: 9px;
  font-weight: 700;
  line-height: 1.55;
  white-space: nowrap;
  cursor: help;
}

.balance-pill.is-buff {
  border-color: color-mix(in srgb, var(--success) 42%, transparent);
  background-color: color-mix(in srgb, var(--success) 12%, transparent);
  color: var(--success);
}

.balance-pill.is-nerf {
  border-color: color-mix(in srgb, var(--danger) 42%, transparent);
  background-color: color-mix(in srgb, var(--danger) 11%, transparent);
  color: var(--danger);
}

.balance-pill.is-mixed {
  border-color: color-mix(in srgb, var(--warn) 45%, transparent);
  background-color: color-mix(in srgb, var(--gold-soft) 55%, transparent);
  color: var(--warn);
}

.balance-pill.is-compact {
  padding: 0 4px;
  font-size: 8.5px;
  line-height: 1.5;
}

/* —— 选人实时横幅 —— */

.live-banner {
  display: flex;
  flex-direction: column;
  gap: 9px;
  padding: 11px 13px;
  border-color: color-mix(in srgb, var(--accent) 35%, var(--line));
  background:
    linear-gradient(120deg, color-mix(in srgb, var(--accent) 10%, transparent), transparent 55%),
    var(--surface);
}

.live-banner-head {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 5px 9px;
}

.live-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background-color: var(--accent-strong);
  box-shadow: 0 0 0 4px color-mix(in srgb, var(--accent) 18%, transparent);
}

.live-banner-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--ink);
}

.live-banner-current {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 11.5px;
  color: var(--muted);
}

.lock-pill {
  padding: 0 6px;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--success) 38%, transparent);
  background-color: color-mix(in srgb, var(--success) 11%, transparent);
  font-size: 9.5px;
  font-weight: 600;
  line-height: 1.6;
  color: var(--success);
}

.live-banner-bench {
  padding: 0 7px;
  border-radius: 999px;
  background-color: color-mix(in srgb, var(--accent) 12%, transparent);
  font-size: 10.5px;
  font-weight: 500;
  line-height: 1.7;
  color: var(--accent-ink);
}

.live-banner-hint {
  margin-left: auto;
  font-size: 10.5px;
  color: var(--muted);
}

.live-cards {
  display: flex;
  flex-wrap: wrap;
  gap: 7px;
}

.live-champion {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 4px 5px 4px 4px;
  border-radius: 12px;
  border: 1px solid var(--line);
  background-color: color-mix(in srgb, var(--surface-strong) 76%, transparent);
  transition:
    border-color 150ms ease,
    box-shadow 150ms ease;
}

.live-champion.is-local {
  border-color: color-mix(in srgb, var(--accent) 42%, var(--line));
  background-color: color-mix(in srgb, var(--accent) 8%, var(--surface-strong));
}

.live-champion.is-selected {
  border-color: var(--accent);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--accent) 20%, transparent);
}

.live-champion-main {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 0;
  border: 0;
  background: transparent;
  font: inherit;
  color: inherit;
  text-align: left;
  cursor: pointer;
}

.live-avatar {
  position: relative;
  flex: none;
  width: 34px;
  height: 34px;
  border-radius: 50%;
  border: 1.5px solid var(--surface-strong);
  background-color: var(--surface-strong);
  overflow: hidden;
}

.live-avatar-fallback {
  display: grid;
  place-items: center;
  width: 100%;
  height: 100%;
  color: var(--muted);
}

.live-avatar-img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.live-champion-info {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.live-name-row {
  display: flex;
  align-items: center;
  gap: 4px;
}

.live-name {
  font-size: 12px;
  font-weight: 600;
  line-height: 1.3;
  color: var(--ink);
  white-space: nowrap;
}

.live-meta-row {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 10px;
  line-height: 1.35;
  color: var(--muted);
  white-space: nowrap;
}

.local-tag {
  padding: 0 4px;
  border-radius: 999px;
  background-color: color-mix(in srgb, var(--accent) 16%, transparent);
  font-size: 9px;
  font-weight: 600;
  color: var(--accent-ink);
}

.live-win {
  font-family: var(--font-num);
}

.swap-bench-button {
  flex: none;
  padding: 4px 8px;
  border-radius: 8px;
  border: 1px solid color-mix(in srgb, var(--accent) 38%, var(--line));
  background-color: color-mix(in srgb, var(--accent) 10%, transparent);
  font: inherit;
  font-size: 10.5px;
  font-weight: 600;
  color: var(--accent-ink);
  cursor: pointer;
  transition:
    background-color 150ms ease,
    opacity 150ms ease;
}

.swap-bench-button:hover:not(:disabled) {
  background-color: color-mix(in srgb, var(--accent) 18%, transparent);
}

.swap-bench-button:disabled {
  cursor: not-allowed;
  opacity: 0.55;
}

.swap-feedback {
  display: flex;
  align-items: flex-start;
  gap: 5px;
  margin: 0;
  padding: 5px 8px;
  border-radius: 8px;
  border: 1px solid var(--line);
  font-size: 11px;
  line-height: 1.5;
}

.swap-feedback > svg {
  flex: none;
  margin-top: 2px;
}

.swap-feedback.is-success {
  border-color: color-mix(in srgb, var(--success) 35%, transparent);
  background-color: color-mix(in srgb, var(--success) 8%, transparent);
  color: var(--success);
}

.swap-feedback.is-error {
  border-color: color-mix(in srgb, var(--danger) 35%, transparent);
  background-color: color-mix(in srgb, var(--danger) 8%, transparent);
  color: var(--danger);
}

.aram-fade-enter-active,
.aram-fade-leave-active {
  transition: opacity 140ms ease;
}

.aram-fade-enter-from,
.aram-fade-leave-to {
  opacity: 0;
}

/* —— 预览 / 错误提示 —— */

.aram-preview-note,
.aram-note {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  margin: 0;
  padding: 7px 10px;
  border-radius: 10px;
  border: 1px solid var(--line);
  font-size: 11.5px;
  line-height: 1.55;
  color: var(--muted);
}

.aram-preview-note {
  border-color: color-mix(in srgb, var(--info) 30%, var(--line));
  background-color: color-mix(in srgb, var(--info) 6%, transparent);
}

.aram-preview-note > svg,
.aram-note > svg {
  flex: none;
  margin-top: 2px;
}

.aram-note.is-error {
  border-color: color-mix(in srgb, var(--danger) 35%, transparent);
  background-color: color-mix(in srgb, var(--danger) 7%, transparent);
  color: var(--danger);
}

.note-retry {
  margin-left: auto;
  padding: 2px 8px;
  border-radius: 7px;
  border: 1px solid currentColor;
  background: transparent;
  font: inherit;
  font-size: 10.5px;
  color: inherit;
  cursor: pointer;
}

/* —— 主网格 60 / 40 —— */

.aram-grid {
  display: grid;
  grid-template-columns: minmax(0, 60fr) minmax(0, 40fr);
  gap: 14px;
  align-items: start;
}

.tier-panel {
  display: flex;
  flex-direction: column;
  min-width: 0;
  padding: 11px 12px 9px;
}

.tier-toolbar {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-bottom: 9px;
}

.tier-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}

.tier-filter {
  padding: 4px 11px;
  border-radius: 999px;
  border: 1px solid var(--line);
  background-color: color-mix(in srgb, var(--surface-strong) 68%, transparent);
  font: inherit;
  font-size: 11.5px;
  font-weight: 500;
  line-height: 1.4;
  color: var(--muted);
  cursor: pointer;
  transition:
    border-color 150ms ease,
    background-color 150ms ease,
    color 150ms ease;
}

.tier-filter:hover {
  border-color: color-mix(in srgb, var(--accent) 45%, var(--line));
  color: var(--ink);
}

.tier-filter.is-active {
  border-color: color-mix(in srgb, var(--accent) 55%, var(--line));
  background-color: color-mix(in srgb, var(--accent) 15%, transparent);
  color: var(--accent-ink);
  font-weight: 600;
}

.tier-filter.is-t1.is-active {
  border-color: color-mix(in srgb, var(--warn) 55%, var(--accent));
  background-color: var(--gold-soft);
  color: var(--warn);
}

.tier-filter.is-t2.is-active {
  border-color: color-mix(in srgb, var(--success) 48%, transparent);
  background-color: color-mix(in srgb, var(--success) 13%, transparent);
  color: var(--success);
}

.tier-filter.is-t3.is-active {
  border-color: color-mix(in srgb, var(--info) 48%, transparent);
  background-color: color-mix(in srgb, var(--info) 13%, transparent);
  color: var(--info);
}

.toolbar-controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.filter-field {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 31px;
  padding: 0 8px;
  border-radius: 9px;
  border: 1px solid var(--line);
  background-color: color-mix(in srgb, var(--surface-strong) 76%, transparent);
  color: var(--muted);
  transition: border-color 150ms ease;
}

.filter-field:focus-within {
  border-color: var(--accent);
}

.filter-field select,
.filter-field input {
  border: 0;
  outline: none;
  background: transparent;
  font: inherit;
  font-size: 11.5px;
  color: var(--ink);
}

.filter-field select {
  appearance: none;
  padding-right: 14px;
  cursor: pointer;
}

.filter-field {
  position: relative;
}

.field-chevron {
  position: absolute;
  right: 6px;
  pointer-events: none;
}

.field-label {
  font-size: 10.5px;
  color: var(--muted);
}

.search-field {
  flex: 1;
  min-width: 150px;
}

.search-field input {
  flex: 1;
  min-width: 0;
}

.search-field input::placeholder {
  color: var(--muted);
}

.refresh-tier-button {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 31px;
  padding: 0 11px;
  border-radius: 9px;
  border: 1px solid color-mix(in srgb, var(--accent) 38%, var(--line));
  background-color: color-mix(in srgb, var(--accent) 10%, transparent);
  font: inherit;
  font-size: 11.5px;
  font-weight: 600;
  color: var(--accent-ink);
  cursor: pointer;
  white-space: nowrap;
  transition:
    background-color 150ms ease,
    opacity 150ms ease;
}

.refresh-tier-button:hover:not(:disabled) {
  background-color: color-mix(in srgb, var(--accent) 17%, transparent);
}

.refresh-tier-button:disabled {
  cursor: not-allowed;
  opacity: 0.58;
}

.tier-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 8px;
  font-size: 10.5px;
  color: var(--muted);
}

.source-badge {
  padding: 1px 7px;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--success) 35%, transparent);
  background-color: color-mix(in srgb, var(--success) 10%, transparent);
  font-size: 9.5px;
  font-weight: 600;
  line-height: 1.6;
  color: var(--success);
  white-space: nowrap;
}

.source-badge.is-preview {
  border-color: color-mix(in srgb, var(--info) 35%, transparent);
  background-color: color-mix(in srgb, var(--info) 10%, transparent);
  color: var(--info);
}

.source-text {
  max-width: 190px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.updated-text,
.count-text {
  font-family: var(--font-num);
  white-space: nowrap;
}

.count-text {
  margin-left: auto;
}

.sync-augments-button {
  padding: 1px 7px;
  border-radius: 999px;
  border: 1px solid var(--line);
  background-color: color-mix(in srgb, var(--surface-strong) 68%, transparent);
  font: inherit;
  font-size: 10px;
  color: var(--muted);
  cursor: pointer;
}

.sync-augments-button:hover:not(:disabled) {
  border-color: var(--accent);
  color: var(--accent-ink);
}

.sync-augments-button:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.tier-state {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  margin: 0;
  padding: 30px 14px;
  font-size: 12.5px;
  color: var(--muted);
}

.aram-spinner {
  width: 14px;
  height: 14px;
  border-radius: 50%;
  border: 2px solid color-mix(in srgb, var(--muted) 28%, transparent);
  border-top-color: var(--accent);
  animation: aram-spin 0.8s linear infinite;
}

@keyframes aram-spin {
  to {
    transform: rotate(360deg);
  }
}

/* —— 排行榜行 —— */

.rank-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin: 0;
  padding: 0;
  list-style: none;
  max-height: 720px;
  overflow-y: auto;
  padding-right: 2px;
}

.rank-row {
  display: grid;
  grid-template-columns: 44px minmax(126px, 1.55fr) 38px minmax(78px, 0.95fr) 50px 42px auto;
  align-items: center;
  gap: 6px;
  padding: 6px 8px;
  border-radius: 11px;
  border: 1px solid transparent;
  background-color: color-mix(in srgb, var(--surface-strong) 52%, transparent);
  cursor: pointer;
  transition:
    border-color 140ms ease,
    background-color 140ms ease,
    box-shadow 140ms ease;
}

.rank-row:hover {
  border-color: color-mix(in srgb, var(--accent) 38%, var(--line));
  background-color: color-mix(in srgb, var(--surface-strong) 82%, transparent);
}

.rank-row.is-selected {
  border-color: var(--accent);
  background-color: color-mix(in srgb, var(--accent) 8%, var(--surface-strong));
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--accent) 18%, transparent);
}

.rank-index {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 1px;
  min-width: 0;
}

.rank-number {
  font-family: var(--font-num);
  font-size: 13px;
  font-weight: 600;
  line-height: 1.2;
  color: var(--ink);
  font-variant-numeric: tabular-nums;
}

.rank-delta {
  font-family: var(--font-num);
  font-size: 9.5px;
  font-weight: 600;
  line-height: 1.25;
  white-space: nowrap;
}

.rank-delta.is-up {
  color: var(--success);
}

.rank-delta.is-down {
  color: var(--danger);
}

.rank-delta.is-even,
.rank-delta.is-unknown {
  color: var(--muted);
}

.rank-champion {
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
}

.rank-avatar {
  position: relative;
  flex: none;
  width: 34px;
  height: 34px;
  border-radius: 50%;
  border: 1.5px solid var(--surface-strong);
  background-color: var(--surface-strong);
  box-shadow: 0 4px 10px -7px rgb(var(--shadow-rgb) / 0.5);
  overflow: hidden;
}

.rank-avatar-fallback {
  display: grid;
  place-items: center;
  width: 100%;
  height: 100%;
  color: var(--muted);
}

.rank-avatar-img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.rank-name-group {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 3px 5px;
  min-width: 0;
}

.rank-name {
  font-size: 12.5px;
  font-weight: 600;
  line-height: 1.3;
  color: var(--ink);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 100%;
}

.role-pill {
  padding: 0 5px;
  border-radius: 999px;
  border: 1px solid var(--line);
  background-color: color-mix(in srgb, var(--muted) 9%, transparent);
  font-size: 9px;
  font-weight: 500;
  line-height: 1.55;
  color: var(--muted);
  white-space: nowrap;
}

.rank-tier {
  justify-self: center;
}

.rank-winrate {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.winrate-head {
  display: flex;
  align-items: baseline;
  gap: 4px;
  white-space: nowrap;
}

.winrate-head strong {
  font-family: var(--font-num);
  font-size: 12.5px;
  font-weight: 600;
  color: var(--ink);
}

.winrate-head strong.is-high {
  color: var(--success);
}

.winrate-head small {
  font-size: 9.5px;
  color: var(--muted);
}

.winrate-track {
  display: block;
  height: 4px;
  border-radius: 999px;
  background-color: color-mix(in srgb, var(--track) 22%, transparent);
  overflow: hidden;
}

.winrate-fill {
  display: block;
  height: 100%;
  border-radius: inherit;
  background-color: color-mix(in srgb, var(--accent) 72%, var(--track));
}

.winrate-fill.is-high {
  background-color: var(--success);
}

.rank-metric {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.rank-metric strong {
  font-family: var(--font-num);
  font-size: 11.5px;
  font-weight: 600;
  line-height: 1.25;
  color: var(--ink);
  white-space: nowrap;
}

.rank-metric small {
  font-size: 9px;
  line-height: 1.25;
  color: var(--muted);
  white-space: nowrap;
}

.wish-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 2px;
  min-width: 54px;
  padding: 4px 7px;
  border-radius: 8px;
  border: 1px solid var(--line);
  background-color: color-mix(in srgb, var(--surface-strong) 72%, transparent);
  font: inherit;
  font-size: 10px;
  font-weight: 500;
  color: var(--muted);
  white-space: nowrap;
  cursor: pointer;
  transition:
    border-color 140ms ease,
    background-color 140ms ease,
    color 140ms ease;
}

.wish-button:hover {
  border-color: color-mix(in srgb, var(--warn) 48%, var(--line));
  color: var(--warn);
}

.wish-button.is-wishlisted {
  border-color: color-mix(in srgb, var(--warn) 55%, var(--line));
  background-color: var(--gold-soft);
  color: var(--warn);
  font-weight: 600;
}

.aram-side {
  position: sticky;
  top: 0;
  min-width: 0;
}

.side-placeholder {
  margin: 0;
  padding: 26px 16px;
  font-size: 12.5px;
  color: var(--muted);
}

.is-spinning {
  animation: aram-spin 0.9s linear infinite;
}

@media (max-width: 1180px) {
  .rank-row {
    grid-template-columns: 44px minmax(104px, 1.3fr) 38px minmax(76px, 1fr) 48px auto;
  }

  .rank-metric.is-pickrate {
    display: none;
  }
}

@media (max-width: 980px) {
  .aram-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .aram-side {
    position: static;
  }

  .rank-list {
    max-height: none;
  }
}
</style>
