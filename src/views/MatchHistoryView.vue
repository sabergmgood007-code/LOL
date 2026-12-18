<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { storeToRefs } from 'pinia'

import mascotAvatar from '@/assets/images/mascot-akari-avatar.png'
import RadarChart from '@/components/charts/RadarChart.vue'
import TrendChart from '@/components/charts/TrendChart.vue'
import AugmentIcon from '@/components/aram/AugmentIcon.vue'
import AppIcon from '@/components/icons/AppIcon.vue'
import PageHeader from '@/components/layout/PageHeader.vue'
import MatchScoreboard from '@/components/matches/MatchScoreboard.vue'
import PlayerNoteDialog from '@/components/notes/PlayerNoteDialog.vue'
import { useChartColors } from '@/composables/useChartColors'
import {
  championSquareUrl,
  handleImageError,
  itemIconFallbackUrl,
  itemIconUrl,
  profileIconFallbackUrl,
  profileIconUrl,
  rankEmblemFallbackUrl,
  rankEmblemUrl,
  spellIconFallbackUrlById,
  spellIconUrlById,
  spellKeyById,
} from '@/lib/assets'
import { itemName } from '@/lib/demo'
import {
  buildTeamComparison,
  matchResultKind,
  matchResultLabel,
  relativeTimeText,
  type MatchCategory,
  type MatchRecord,
} from '@/lib/matches'
import { formatNoteAlert, noteSentiment } from '@/lib/notes'
import { rankLabel, summonerDisplayName } from '@/lib/phase'
import {
  filterMatches,
  formatDuration,
  formatInteger,
  formatPercent,
  summarizeMatches,
} from '@/lib/stats'
import type { AugmentRecord, RankedQueue } from '@/types/ipc'
import { useAramStore } from '@/stores/aram'
import { useAssetsStore } from '@/stores/assets'
import { useClientStore } from '@/stores/client'
import { useMatchesStore } from '@/stores/matches'
import { useNotesStore } from '@/stores/notes'

const route = useRoute()
const router = useRouter()

const colors = useChartColors()
const compareColors = computed(() => [colors.value.info, colors.value.accent])

const clientStore = useClientStore()
const matchesStore = useMatchesStore()
const assetsStore = useAssetsStore()
const notesStore = useNotesStore()
const aramStore = useAramStore()

const { isConnected, summoner } = storeToRefs(clientStore)
const { championVersion } = storeToRefs(assetsStore)
const {
  matches,
  source,
  loading,
  error: matchesError,
  page,
  hasNextPage,
  summary,
  favoriteChampions,
  trend,
  viewedSummoner,
  viewedRanked,
  isViewingSelf,
  lookupLoading,
  lookupError,
  recentSearches,
  detailsByGameId,
  detailLoading,
  detailErrors,
} = storeToRefs(matchesStore)

const ddragonVersion = computed(() => championVersion.value ?? undefined)
const isLiveSource = computed(() => source.value === 'live')
const sourceBadgeText = computed(() => (isLiveSource.value ? '实时战绩' : '示例数据'))
const sourceLabel = computed(() => (isLiveSource.value ? '实时战绩' : '示例数据'))
const viewedName = computed(() =>
  viewedSummoner.value ? summonerDisplayName(viewedSummoner.value) : '',
)

onMounted(() => {
  void matchesStore.ensureLoaded()
  void notesStore.ensureLoaded()
  void syncRoutePuuid()
})

// —— 海克斯大乱斗：真实战绩携带 augments 时按需加载中文词典并展示图标 ——

function matchAugments(match: MatchRecord): AugmentRecord[] {
  const ids = match.augments ?? []
  if (ids.length === 0) return []
  const records: AugmentRecord[] = []
  for (const id of ids) {
    const augment = aramStore.augmentById.get(id)
    if (augment) records.push(augment)
  }
  return records
}

watch(
  () => matches.value.some((match) => (match.augments?.length ?? 0) > 0),
  (hasAugments) => {
    if (hasAugments) void aramStore.ensureAugmentsLoaded()
  },
  { immediate: true },
)

// 客户端连接 / 切换账号（puuid 变化）时自动刷新；断开则回退示例
watch(
  [isConnected, () => summoner.value?.puuid ?? null],
  ([connected]) => {
    if (connected && summoner.value) {
      if (matchesStore.isViewingSelf) void matchesStore.refreshSelf()
      void syncRoutePuuid()
    } else {
      matchesStore.useDemo()
      resetViewState()
    }
  },
)

// —— 从备注库 / 对局分析跳转：/matches?puuid=... 自动查看该玩家 ——

const routePuuid = computed(() => {
  const value = route.query.puuid
  if (typeof value === 'string') return value.trim()
  if (Array.isArray(value) && typeof value[0] === 'string') return value[0].trim()
  return ''
})

let autoInspectedPuuid: string | null = null

async function syncRoutePuuid() {
  const target = routePuuid.value
  if (!target) {
    autoInspectedPuuid = null
    return
  }
  if (!isConnected.value || lookupLoading.value) return
  if (autoInspectedPuuid === target) return
  if (viewedSummoner.value?.puuid === target && !isViewingSelf.value) {
    autoInspectedPuuid = target
    return
  }
  autoInspectedPuuid = target
  const ok = await matchesStore.inspectSummonerByPuuid(target)
  if (!ok) {
    autoInspectedPuuid = null
    return
  }
  resetViewState()
}

watch(routePuuid, () => {
  void syncRoutePuuid()
})

// —— 当前查看召唤师的本地备注 ——

const noteOpen = ref(false)
const viewedPuuid = computed(() => viewedSummoner.value?.puuid ?? '')
const viewedNote = computed(() =>
  viewedPuuid.value ? notesStore.noteOf(viewedPuuid.value) : null,
)
const viewedNoteTone = computed(() => {
  const note = viewedNote.value
  return note ? noteSentiment(note.tag || note.note) : 'neutral'
})
const viewedNoteTitle = computed(() => {
  const note = viewedNote.value
  if (!note) return '点击添加本地备注（仅保存在本机）'
  return `本地备注：${formatNoteAlert(note)}（点击编辑）`
})
const viewedNoteLabel = computed(() => {
  const note = viewedNote.value
  if (!note) return '添加备注'
  return note.tag.trim() || '已备注'
})

// —— 召唤师查询 ——

const summonerQuery = ref('')

function resetViewState() {
  selectedId.value = ''
  expandedGameId.value = null
}

async function submitSummonerSearch() {
  const ok = await matchesStore.searchSummoner(summonerQuery.value)
  if (ok) {
    summonerQuery.value = ''
    resetViewState()
  }
}

async function searchRecent(label: string) {
  summonerQuery.value = label
  await submitSummonerSearch()
}

function removeRecent(label: string) {
  matchesStore.removeRecentSearch(label)
}

async function backToSelf() {
  await matchesStore.resetToSelf()
  resetViewState()
  // 清掉自动查看参数，避免之后从备注库点同一个 PUUID 时路由不变、不会重新触发
  if (routePuuid.value) {
    autoInspectedPuuid = null
    await router.replace({ name: 'matches', query: {} })
  }
}

async function inspectPlayer(puuid: string | null) {
  const ok = await matchesStore.inspectSummonerByPuuid(puuid ?? '')
  if (ok) resetViewState()
}

// —— 刷新与分页 ——

const refreshing = ref(false)

async function refreshMatches() {
  if (refreshing.value) return
  refreshing.value = true
  try {
    // 同时刷新客户端快照（含段位）与当前查看召唤师的战绩
    await Promise.all([clientStore.refresh(), matchesStore.refresh()])
  } finally {
    refreshing.value = false
  }
}

async function changePage(nextPage: number) {
  if (loading.value) return
  await matchesStore.goToPage(nextPage)
  resetViewState()
}

// —— 筛选条件（模式胶囊 + 本页英雄过滤 + 赛季） ——

type ModeTabId = 'all' | MatchCategory

const MODE_TABS: ReadonlyArray<{ id: ModeTabId; label: string }> = [
  { id: 'all', label: '全部' },
  { id: 'solo', label: '排位单双' },
  { id: 'flex', label: '组队灵活' },
  { id: 'casual', label: '大乱斗/娱乐' },
]

const activeMode = ref<ModeTabId>('all')
const seasonId = ref('all')
const heroQuery = ref('')

const seasonOptions = computed(() => {
  const seasons = Array.from(
    new Set(matches.value.map((match) => match.season).filter((season) => season !== '')),
  )
  const labelOf = (id: string) => {
    if (id === 'S15') return 'S15 当前赛季'
    if (id === 'S14') return 'S14 历史赛季'
    if (/^\d{4}$/.test(id)) return `${id} 赛季`
    return id
  }
  return [
    { id: 'all', label: '赛季：全部赛季' },
    ...seasons.map((id) => ({ id, label: `赛季：${labelOf(id)}` })),
  ]
})

watch(seasonOptions, (options) => {
  if (!options.some((option) => option.id === seasonId.value)) seasonId.value = 'all'
})

const modeFilteredMatches = computed(() =>
  filterMatches(matches.value, {
    query: '',
    mode: activeMode.value === 'all' ? null : activeMode.value,
    season: seasonId.value === 'all' ? null : seasonId.value,
  }),
)

/** 本页英雄过滤只匹配英雄中英文名，与顶部「查召唤师」搜索彻底区分 */
const filteredMatches = computed(() => {
  const keyword = heroQuery.value.trim().toLowerCase()
  if (!keyword) return modeFilteredMatches.value
  return modeFilteredMatches.value.filter(
    (match) =>
      match.championName.toLowerCase().includes(keyword) ||
      match.championAlias.toLowerCase().includes(keyword),
  )
})

const filteredSummary = computed(() => summarizeMatches(filteredMatches.value))

const summaryRateText = computed(() =>
  summary.value.winRate === null ? '--' : `${summary.value.winRate.toFixed(1)}%`,
)
const summaryAvgKdaText = computed(() => summary.value.avgKda?.toFixed(2) ?? '--')
const filteredRateText = computed(() =>
  filteredSummary.value.winRate === null ? '--' : `${filteredSummary.value.winRate.toFixed(1)}%`,
)
const filteredAvgKdaText = computed(() => filteredSummary.value.avgKda?.toFixed(2) ?? '--')

// —— 当前查看召唤师名片（头像 / 段位徽章 / 汇总） ——

const viewedAvatar = computed(() => {
  const current = viewedSummoner.value
  if (!current) return { src: '', fallback: '', placeholder: mascotAvatar }
  return {
    src: profileIconUrl(current, ddragonVersion.value),
    fallback: profileIconFallbackUrl(current),
    placeholder: mascotAvatar,
  }
})

const SOLO_QUEUE = 'RANKED_SOLO_5x5'
const FLEX_QUEUE = 'RANKED_FLEX_SR'

function isPlaced(queue: RankedQueue | null | undefined): queue is RankedQueue {
  return !!queue && queue.tier !== '' && queue.tier !== 'UNRANKED'
}

const soloQueue = computed(
  () => viewedRanked.value?.queueMap.find((queue) => queue.queueType === SOLO_QUEUE) ?? null,
)
const flexQueue = computed(
  () => viewedRanked.value?.queueMap.find((queue) => queue.queueType === FLEX_QUEUE) ?? null,
)
const primaryQueue = computed<RankedQueue | null>(() => {
  if (isPlaced(soloQueue.value)) return soloQueue.value
  if (isPlaced(flexQueue.value)) return flexQueue.value
  return null
})
const primaryTier = computed(() => (primaryQueue.value?.tier ?? '').toLowerCase())
const primaryQueueName = computed(() => {
  const type = primaryQueue.value?.queueType
  if (type === SOLO_QUEUE) return '单双排'
  if (type === FLEX_QUEUE) return '灵活组排'
  return ''
})
const emblemSrc = computed(() => (primaryTier.value ? rankEmblemUrl(primaryTier.value) : ''))
const emblemFallback = computed(() =>
  primaryTier.value ? rankEmblemFallbackUrl(primaryTier.value) : '',
)
const rankEmblemFailed = ref(false)

watch(primaryTier, () => {
  rankEmblemFailed.value = false
})

function handleEmblemError(event: Event) {
  const target = event.target
  if (!(target instanceof HTMLImageElement)) return
  const current = target.getAttribute('src') ?? ''
  const fallback = target.dataset.fallback
  if (fallback && fallback !== current) {
    target.dataset.fallback = ''
    target.src = fallback
    return
  }
  rankEmblemFailed.value = true
}

const primaryRankText = computed(() => {
  const queue = primaryQueue.value
  if (!queue) return '排位未定级'
  const label = rankLabel(queue)
  return label ? `${primaryQueueName.value} · ${label}` : '排位未定级'
})

const flexRankText = computed(() => {
  const queue = flexQueue.value
  if (!isPlaced(queue)) return ''
  const label = rankLabel(queue)
  return label ? `灵活组排 · ${label}` : ''
})

const showFlexBadge = computed(
  () => Boolean(flexRankText.value) && primaryQueue.value?.queueType === SOLO_QUEUE,
)
const showSoloUnrankedNote = computed(
  () => isPlaced(flexQueue.value) && !isPlaced(soloQueue.value),
)

// —— 选中战绩与 10 人详情展开 ——

function initialSelection(): string {
  const fromQuery = route.query.match
  if (typeof fromQuery === 'string' && matches.value.some((match) => match.id === fromQuery)) {
    return fromQuery
  }
  return matches.value[0]?.id ?? ''
}

const selectedId = ref(initialSelection())
const expandedGameId = ref<number | null>(null)

const selectedMatch = computed(() => {
  const visible = filteredMatches.value
  return visible.find((match) => match.id === selectedId.value) ?? visible[0] ?? null
})

const selectedDetail = computed(() => {
  const match = selectedMatch.value
  if (!match || match.gameId == null) return null
  return detailsByGameId.value[match.gameId] ?? null
})

const teamComparison = computed(() => buildTeamComparison(selectedDetail.value))

function isExpanded(match: MatchRecord): boolean {
  return match.gameId != null && expandedGameId.value === match.gameId
}

function selectMatch(matchId: string) {
  selectedId.value = matchId
}

async function toggleDetail(match: MatchRecord) {
  if (match.gameId == null) return
  if (expandedGameId.value === match.gameId) {
    expandedGameId.value = null
    return
  }
  expandedGameId.value = match.gameId
  await matchesStore.loadMatchDetail(match.gameId)
}

async function retryDetail(gameId: number) {
  await matchesStore.loadMatchDetail(gameId)
}

// —— 右侧分析图表 ——

const hasEconomy = computed(() => Boolean(selectedMatch.value?.economy))

const economySeries = computed(() => {
  const economy = selectedMatch.value?.economy
  if (!economy) return []
  return [
    { name: '我方对位经济差', values: economy.ally },
    { name: '对方对位经济差', values: economy.enemy },
  ]
})

const economyLabels = computed(() => selectedMatch.value?.economy?.labels ?? [])

const compareItems = computed(() => {
  const comparison = teamComparison.value
  if (!comparison) return []
  return [
    {
      key: 'damage',
      label: '总伤害',
      pair: comparison.damage,
      blueText: formatInteger(comparison.damage.blue),
      redText: formatInteger(comparison.damage.red),
    },
    {
      key: 'gold',
      label: '总经济',
      pair: comparison.gold,
      blueText: formatInteger(comparison.gold.blue),
      redText: formatInteger(comparison.gold.red),
    },
    {
      key: 'kills',
      label: '总击杀',
      pair: comparison.kills,
      blueText: String(comparison.kills.blue),
      redText: String(comparison.kills.red),
    },
  ]
})

// —— 展示辅助 ——

function resultKind(match: MatchRecord): 'win' | 'loss' | 'remake' {
  return matchResultKind(match)
}

function resultLabel(match: MatchRecord): string {
  return matchResultLabel(match)
}

function timeText(match: MatchRecord): string {
  if (match.gameCreation > 0) {
    const relative = relativeTimeText(match.gameCreation)
    if (relative) return relative
  }
  return match.playedAtText || '示例对局'
}

function itemSrc(itemId: number): string {
  return itemIconUrl(itemId, ddragonVersion.value)
}

function spellSrc(spellId: number): string {
  return spellIconUrlById(spellId, ddragonVersion.value)
}

function spellTitle(spellId: number): string {
  return spellKeyById(spellId) ?? '召唤师技能'
}

function goldText(gold: number): string {
  return `${(gold / 1000).toFixed(1)}k`
}

function damageStatValue(match: MatchRecord): string {
  if (match.damageDealt > 0) return `${(match.damageDealt / 1000).toFixed(1)}k`
  if (match.damageShare !== null) return `${match.damageShare.toFixed(1)}%`
  return '--'
}

function damageStatLabel(match: MatchRecord): string {
  if (match.damageDealt > 0) return '英雄伤害'
  if (match.damageShare !== null) return '团队伤害占比'
  return '英雄伤害'
}

/** 详情加载后补充展示：伤占 + 参团率（重开局保持中性，不展示额外指标） */
function extraMetrics(match: MatchRecord): string {
  if (match.remake || match.killParticipation === null) return ''
  const parts: string[] = []
  if (match.damageShare !== null) parts.push(`${Math.round(match.damageShare)}% 伤占`)
  parts.push(`${Math.round(match.killParticipation)}% 参团`)
  return parts.join(' · ')
}

const RANKING_BAR_CLASSES = ['is-pink', 'is-green', 'is-blue']
</script>

<template>
  <div class="matches">
    <PageHeader
      eyebrow="战绩查询"
      title="战绩查询"
      description="输入召唤师名#标签查询任意同大区玩家；点击战绩查看分析，展开「详情」查看 10 人蓝红对局面板。"
    />

    <!-- 召唤师搜索 -->
    <section class="panel lookup-panel" aria-label="召唤师查询">
      <form class="lookup-form" @submit.prevent="submitSummonerSearch">
        <span class="lookup-icon" aria-hidden="true">
          <AppIcon name="search" :size="16" />
        </span>
        <input
          v-model="summonerQuery"
          class="lookup-input"
          type="search"
          placeholder="输入召唤师名#标签 查询战绩，例如 中华子弹头#18274"
          aria-label="输入召唤师名和标签查询战绩"
        />
        <button type="submit" class="lookup-button" :disabled="lookupLoading">
          <AppIcon name="search" :size="14" :class="{ 'is-spinning': lookupLoading }" />
          <span>{{ lookupLoading ? '查询中…' : '查询' }}</span>
        </button>
        <button
          v-if="!isViewingSelf && viewedSummoner"
          type="button"
          class="back-self-button"
          :disabled="lookupLoading"
          @click="backToSelf"
        >
          <AppIcon name="refresh" :size="14" />
          <span>返回我的战绩</span>
        </button>
      </form>

      <div v-if="recentSearches.length > 0" class="recent-row">
        <span class="recent-title">最近查询</span>
        <span v-for="label in recentSearches" :key="label" class="recent-chip">
          <button
            type="button"
            class="recent-chip-main"
            :title="`查询 ${label}`"
            @click="searchRecent(label)"
          >
            {{ label }}
          </button>
          <button
            type="button"
            class="recent-chip-remove"
            :aria-label="`删除最近查询 ${label}`"
            @click="removeRecent(label)"
          >
            ×
          </button>
        </span>
      </div>

      <p v-if="lookupError" class="lookup-error" role="alert">
        <AppIcon name="alert" :size="14" />
        <span>{{ lookupError }}</span>
      </p>
    </section>

    <!-- 当前查看的召唤师名片条（真实连接 / 查他人时展示） -->
    <section v-if="viewedSummoner" class="panel summoner-banner" aria-label="当前查看的召唤师">
      <div class="summoner-identity">
        <img
          class="summoner-avatar"
          :src="viewedAvatar.src"
          :data-fallback="viewedAvatar.fallback"
          alt=""
          width="56"
          height="56"
          @error="handleImageError($event, viewedAvatar.placeholder)"
        />
        <div class="summoner-text">
          <span class="summoner-name">{{ viewedName }}</span>
          <span class="summoner-sub">
            等级 {{ viewedSummoner.summonerLevel }}
            <span v-if="!isViewingSelf" class="viewing-tag is-other">正在查看他人</span>
            <span v-else class="viewing-tag">我的战绩</span>
          </span>
        </div>
      </div>

      <div class="summoner-rank">
        <img
          v-if="emblemSrc && !rankEmblemFailed"
          class="rank-emblem"
          :src="emblemSrc"
          :data-fallback="emblemFallback"
          alt=""
          @error="handleEmblemError"
        />
        <span v-else class="rank-emblem-fallback" aria-hidden="true">
          <AppIcon name="shield" :size="22" />
        </span>
        <div class="rank-text">
          <span class="rank-main">{{ primaryRankText }}</span>
          <span class="rank-badges">
            <span v-if="showFlexBadge" class="rank-pill is-flex">{{ flexRankText }}</span>
            <span v-if="showSoloUnrankedNote" class="rank-pill">单双排 · 未定级</span>
            <span v-if="summary.remakes > 0" class="rank-pill">本页重开 {{ summary.remakes }} 场</span>
          </span>
        </div>
      </div>

      <div class="summoner-summary" aria-label="当前页汇总">
        <span class="summoner-summary-rate">{{ summaryRateText }}</span>
        <span class="summoner-summary-text">
          胜率 · {{ summary.wins }}胜 {{ summary.losses }}负 · 平均KDA {{ summaryAvgKdaText }}
        </span>
      </div>

      <button
        v-if="viewedPuuid"
        type="button"
        class="summoner-note-button"
        :class="[`is-${viewedNoteTone}`, { 'is-marked': !!viewedNote }]"
        :title="viewedNoteTitle"
        :aria-label="`${viewedNote ? '编辑' : '添加'} ${viewedName || '当前召唤师'} 的本地备注`"
        @click="noteOpen = true"
      >
        <AppIcon :name="viewedNote ? 'alert' : 'edit'" :size="12" />
        <span>{{ viewedNoteLabel }}</span>
      </button>
    </section>

    <!-- 本页筛选栏 -->
    <section class="filter-bar panel" aria-label="战绩筛选">
      <div class="mode-pills" role="group" aria-label="对局模式">
        <button
          v-for="tab in MODE_TABS"
          :key="tab.id"
          type="button"
          class="mode-pill"
          :class="{ 'is-active': activeMode === tab.id }"
          :aria-pressed="activeMode === tab.id"
          @click="activeMode = tab.id"
        >
          {{ tab.label }}
        </button>
      </div>

      <label class="hero-filter">
        <AppIcon name="search" :size="13" />
        <input
          v-model="heroQuery"
          type="search"
          placeholder="本页筛选英雄（如 阿狸 / Ahri）"
          aria-label="本页英雄过滤"
        />
      </label>

      <label class="season-select">
        <select v-model="seasonId" aria-label="赛季">
          <option v-for="option in seasonOptions" :key="option.id" :value="option.id">
            {{ option.label }}
          </option>
        </select>
        <AppIcon name="chevronDown" :size="14" />
      </label>

      <div class="summary-pill" aria-live="polite">
        <span class="summary-rate">{{ filteredRateText }}</span>
        <span class="summary-text">
          <span class="summary-line">
            {{ filteredSummary.wins }} 胜 {{ filteredSummary.losses }} 负 · 平均KDA
            {{ filteredAvgKdaText }}
          </span>
          <span class="summary-meta">
            <span>本页筛选</span>
            <span class="source-badge" :class="isLiveSource ? 'is-live' : 'is-demo'">
              {{ sourceBadgeText }}
            </span>
          </span>
        </span>
      </div>

      <button
        type="button"
        class="refresh-button"
        :disabled="refreshing"
        aria-label="刷新客户端状态与战绩"
        @click="refreshMatches"
      >
        <AppIcon name="refresh" :size="13" :class="{ 'is-spinning': refreshing }" />
        <span>{{ refreshing ? '刷新中…' : '刷新' }}</span>
      </button>
    </section>

    <p v-if="matchesError" class="matches-error" role="status">
      <AppIcon name="info" :size="14" />
      <span v-if="isLiveSource">获取战绩失败：{{ matchesError }}</span>
      <span v-else>真实战绩暂不可用：{{ matchesError }}（当前展示示例数据）</span>
    </p>

    <!-- 主体左右两栏 -->
    <div class="matches-grid">
      <!-- 左栏：战绩列表 + 分页 -->
      <section class="match-list" :aria-label="`对局列表（${sourceLabel}）`">
        <p v-if="loading && matches.length === 0" class="panel empty-state" role="status">
          <span class="sb-spinner" aria-hidden="true" />
          <span>正在读取战绩列表…</span>
        </p>

        <p v-else-if="filteredMatches.length === 0" class="panel empty-state" role="status">
          <AppIcon name="info" :size="18" />
          <span v-if="matches.length === 0">
            {{
              isViewingSelf
                ? '最近没有对局记录，打一把后再来看看吧。'
                : '该召唤师最近没有可展示的对局记录。'
            }}
          </span>
          <span v-else>当前筛选条件下没有匹配的对局，试试切换模式、赛季或清空英雄过滤。</span>
        </p>

        <template v-else>
          <div v-for="match in filteredMatches" :key="match.id" class="match-item">
            <div
              class="match-row panel"
              :class="[
                `is-${resultKind(match)}`,
                { 'is-selected': selectedMatch?.id === match.id },
              ]"
              role="button"
              tabindex="0"
              :aria-pressed="selectedMatch?.id === match.id"
              @click="selectMatch(match.id)"
              @keydown.enter.prevent="selectMatch(match.id)"
              @keydown.space.prevent="selectMatch(match.id)"
            >
              <span class="match-result">
                <span class="match-outcome-line">
                  <span class="match-outcome">{{ resultLabel(match) }}</span>
                  <span v-if="match.mvp" class="mvp-pill">MVP</span>
                  <span v-else-if="match.svp" class="svp-pill">SVP</span>
                </span>
                <span class="match-queue">{{ match.modeLabel }}</span>
                <span class="match-meta">
                  {{ timeText(match) }} · {{ formatDuration(match.durationSecs) }}
                </span>
              </span>

              <span class="match-champ">
                <span class="match-champ-avatar">
                  <img
                    v-if="match.championAlias"
                    class="match-champ-img"
                    :src="championSquareUrl(match.championAlias)"
                    :alt="match.championName"
                    width="40"
                    height="40"
                    loading="lazy"
                    @error="handleImageError($event)"
                  />
                  <span v-else class="match-champ-placeholder" aria-hidden="true">
                    <AppIcon name="helmet" :size="17" />
                  </span>
                  <span v-if="match.champLevel > 0" class="champ-level">
                    {{ match.champLevel }}
                  </span>
                </span>
                <span class="match-loadout">
                  <span class="match-spells">
                    <template v-for="(spellId, index) in match.spells" :key="index">
                      <img
                        v-if="spellSrc(spellId)"
                        :src="spellSrc(spellId)"
                        :data-fallback="spellIconFallbackUrlById(spellId)"
                        :alt="spellTitle(spellId)"
                        :title="spellTitle(spellId)"
                        width="18"
                        height="18"
                        loading="lazy"
                        @error="handleImageError($event)"
                      />
                      <span v-else class="spell-empty" />
                    </template>
                  </span>
                  <span class="match-runes">
                    <span
                      v-for="(rune, index) in match.runes"
                      :key="index"
                      class="rune-badge"
                      :title="rune"
                    >
                      {{ rune.slice(0, 1) }}
                    </span>
                  </span>
                </span>
              </span>

              <span class="match-kda">
                <span class="match-kda-value">
                  {{ match.kda.kills }} / {{ match.kda.deaths }} / {{ match.kda.assists }}
                </span>
                <span class="match-kda-label">{{ match.kdaRatio.toFixed(2) }} KDA</span>
                <span
                  v-if="matchAugments(match).length > 0"
                  class="match-augments"
                  aria-label="本局海克斯强化符文"
                >
                  <AugmentIcon
                    v-for="augment in matchAugments(match)"
                    :key="augment.id"
                    :augment="augment"
                    :size="15"
                    :title="`海克斯 · ${augment.name}`"
                  />
                </span>
              </span>

              <span class="match-substats">
                <span class="mini-stat">
                  <strong>{{ match.cs }}</strong>
                  <small>补刀 · {{ match.csPerMin.toFixed(1) }}/m</small>
                </span>
                <span class="mini-stat">
                  <strong>{{ goldText(match.gold) }}</strong>
                  <small>金币</small>
                </span>
                <span class="mini-stat">
                  <strong>{{ damageStatValue(match) }}</strong>
                  <small>{{ damageStatLabel(match) }}</small>
                </span>
                <span class="mini-stat">
                  <strong>{{ match.visionScore }}</strong>
                  <small>视野得分</small>
                </span>
                <span v-if="extraMetrics(match)" class="match-extra">
                  {{ extraMetrics(match) }}
                </span>
              </span>

              <span class="match-items" aria-label="装备与饰品">
                <span
                  v-for="(itemId, index) in match.items"
                  :key="index"
                  class="item-slot"
                  :class="{ 'is-trinket': index === 6, 'is-empty': !itemId }"
                  :title="itemId ? itemName(itemId) : '空装备格'"
                >
                  <img
                    v-if="itemId"
                    :src="itemSrc(itemId)"
                    :data-fallback="itemIconFallbackUrl(itemId)"
                    :alt="itemName(itemId)"
                    width="22"
                    height="22"
                    loading="lazy"
                    @error="handleImageError($event)"
                  />
                </span>
              </span>

              <button
                v-if="match.gameId != null"
                type="button"
                class="detail-toggle"
                :class="{ 'is-open': isExpanded(match) }"
                :aria-expanded="isExpanded(match)"
                :aria-label="isExpanded(match) ? '收起对局详情' : '展开十人对局详情'"
                @click.stop="toggleDetail(match)"
              >
                <span>{{ isExpanded(match) ? '收起' : '详情' }}</span>
                <span class="detail-arrow" aria-hidden="true">{{ isExpanded(match) ? '▴' : '▾' }}</span>
              </button>
              <span v-else class="detail-disabled" title="示例战绩没有 10 人详情">示例</span>
            </div>

            <Transition name="sb-expand">
              <div v-if="isExpanded(match) && match.gameId != null" class="scoreboard-wrap">
                <MatchScoreboard
                  :detail="detailsByGameId[match.gameId]"
                  :loading="!!detailLoading[match.gameId]"
                  :error="detailErrors[match.gameId] ?? null"
                  :viewed-puuid="viewedSummoner?.puuid ?? null"
                  :viewed-name="viewedName"
                  :viewed-team-id="match.teamId"
                  :viewed-champion-id="match.championId"
                  :ddragon-version="ddragonVersion"
                  @retry="retryDetail(match.gameId)"
                  @inspect="inspectPlayer"
                />
              </div>
            </Transition>
          </div>
        </template>

        <!-- 分页器：仅真实数据时显示 -->
        <nav v-if="isLiveSource" class="pager panel" aria-label="战绩分页">
          <button
            type="button"
            class="pager-button"
            :disabled="page <= 1 || loading"
            @click="changePage(page - 1)"
          >
            上一页
          </button>
          <span class="pager-info" aria-live="polite">
            {{ loading ? '加载中…' : `第 ${page} 页` }}
          </span>
          <button
            type="button"
            class="pager-button"
            :disabled="!hasNextPage || loading"
            @click="changePage(page + 1)"
          >
            下一页
          </button>
        </nav>
      </section>

      <!-- 右栏：分析面板 -->
      <aside v-if="selectedMatch" class="panel match-side" aria-label="选中对局分析">
        <section class="side-section">
          <header class="side-head">
            <h2 class="side-title">本场数据雷达图</h2>
            <span class="side-sub">{{ selectedMatch.championName }} · {{ sourceLabel }}</span>
          </header>
          <RadarChart :scores="selectedMatch.radar" :height="216" label="本场表现" />
        </section>

        <!-- 已加载 10 人详情时：蓝红双方总伤害 / 总经济 / 总击杀对比 -->
        <section v-if="compareItems.length > 0" class="side-section">
          <header class="side-head">
            <h2 class="side-title">蓝红双方对比</h2>
            <span class="side-sub">10 人详情 · 实时汇总</span>
          </header>
          <div class="compare-list">
            <div v-for="item in compareItems" :key="item.key" class="compare-row">
              <div class="compare-head">
                <span class="compare-label">{{ item.label }}</span>
                <span class="compare-values">
                  <b class="is-blue">{{ item.blueText }}</b>
                  <span>vs</span>
                  <b class="is-red">{{ item.redText }}</b>
                </span>
              </div>
              <div class="compare-bar" aria-hidden="true">
                <span
                  class="compare-fill is-blue"
                  :style="{ width: `${item.pair.bluePct}%` }"
                >
                  {{ item.pair.bluePct }}%
                </span>
                <span class="compare-fill is-red" :style="{ width: `${item.pair.redPct}%` }">
                  {{ item.pair.redPct }}%
                </span>
              </div>
            </div>
          </div>
        </section>

        <section class="side-section">
          <header class="side-head">
            <h2 class="side-title">
              {{ hasEconomy ? '对位经济差距趋势图' : '近期表现趋势' }}
            </h2>
            <span class="side-sub">
              {{ hasEconomy ? `我方 / 对方 · ${sourceLabel}` : `KDA / 分均补刀 · ${sourceLabel}` }}
            </span>
          </header>
          <TrendChart
            v-if="hasEconomy"
            :labels="economyLabels"
            :series="economySeries"
            :series-colors="compareColors"
            :height="164"
            :decimals="0"
            signed
          />
          <TrendChart
            v-else
            :labels="trend.labels"
            :series="trend.series"
            :series-colors="compareColors"
            :height="164"
            :decimals="trend.decimals"
            :suffix="trend.suffix"
          />
        </section>

        <section class="side-section">
          <header class="side-head">
            <h2 class="side-title">常用英雄胜率与KDA排行</h2>
            <span class="side-sub">{{ sourceLabel }}</span>
          </header>
          <ul v-if="favoriteChampions.length > 0" class="ranking-list">
            <li
              v-for="(hero, index) in favoriteChampions"
              :key="hero.alias || hero.name"
              class="ranking-row"
            >
              <img
                v-if="hero.alias"
                class="ranking-avatar"
                :src="championSquareUrl(hero.alias)"
                :alt="hero.name"
                width="26"
                height="26"
                loading="lazy"
                @error="handleImageError($event)"
              />
              <span v-else class="ranking-avatar ranking-avatar-placeholder" aria-hidden="true">
                <AppIcon name="helmet" :size="13" />
              </span>
              <span class="ranking-name">{{ hero.name }}</span>
              <span class="ranking-bar" aria-hidden="true">
                <span
                  class="ranking-bar-fill"
                  :class="RANKING_BAR_CLASSES[index % RANKING_BAR_CLASSES.length]"
                  :style="{ width: `${Math.min(100, hero.winRate)}%` }"
                />
              </span>
              <span class="ranking-value">
                {{ formatPercent(hero.winRate) }} · KDA {{ hero.kda.toFixed(1) }}
              </span>
            </li>
          </ul>
          <p v-else class="ranking-empty">最近的对局还不够生成常用英雄排行。</p>
        </section>
      </aside>

      <aside v-else class="panel side-empty" role="status">
        <AppIcon name="info" :size="18" />
        <span>选择一条战绩或调整筛选条件后，这里会展示雷达图与趋势。</span>
      </aside>
    </div>

    <p class="footer-note">
      <AppIcon :name="isLiveSource ? 'check' : 'info'" :size="13" />
      <span v-if="isLiveSource">
        实时战绩 · 当前第 {{ page }} 页展示 {{ matches.length }} 场（筛选后 {{ filteredMatches.length }} 条）；点击卡片联动右侧分析，点「详情」展开 10 人蓝红面板。
      </span>
      <span v-else>
        当前页面为示例数据（{{ filteredMatches.length }} / {{ matches.length }} 条），连接客户端并登录后会展示你的真实对局记录与 10 人详情。
      </span>
    </p>

    <PlayerNoteDialog
      :open="noteOpen"
      :puuid="viewedPuuid"
      :player-name="viewedName"
      :initial-note="viewedNote"
      @close="noteOpen = false"
    />
  </div>
</template>

<style scoped>
.matches {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.matches > :deep(.page-head) {
  margin-bottom: 0;
}

/* —— 召唤师搜索 —— */

.lookup-panel {
  padding: 12px 14px;
}

.lookup-form {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.lookup-icon {
  display: grid;
  place-items: center;
  flex: none;
  width: 30px;
  height: 30px;
  border-radius: 9px;
  background-color: color-mix(in srgb, var(--accent) 12%, transparent);
  color: var(--accent-ink);
}

.lookup-input {
  flex: 1 1 260px;
  min-width: 180px;
  padding: 8px 12px;
  border-radius: 10px;
  border: 1px solid var(--line);
  background-color: color-mix(in srgb, var(--surface-strong) 76%, transparent);
  font: inherit;
  font-size: 13px;
  color: var(--ink);
  outline: none;
  transition:
    border-color 150ms ease,
    box-shadow 150ms ease;
}

.lookup-input::placeholder {
  color: var(--muted);
}

.lookup-input:focus {
  border-color: var(--accent);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 16%, transparent);
}

.lookup-button,
.back-self-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  flex: none;
  padding: 8px 14px;
  border-radius: 10px;
  border: 1px solid transparent;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  transition:
    filter 120ms ease,
    border-color 150ms ease,
    color 150ms ease;
}

.lookup-button {
  background-color: var(--accent-strong);
  color: var(--on-accent);
  box-shadow: 0 8px 18px -12px var(--accent-strong);
}

.lookup-button:hover:not(:disabled) {
  filter: brightness(1.05);
}

.lookup-button:disabled {
  cursor: progress;
  opacity: 0.75;
}

.back-self-button {
  border-color: color-mix(in srgb, var(--accent) 45%, var(--line));
  background-color: color-mix(in srgb, var(--accent) 10%, transparent);
  color: var(--accent-ink);
}

.back-self-button:hover:not(:disabled) {
  border-color: var(--accent);
  background-color: color-mix(in srgb, var(--accent) 16%, transparent);
}

.recent-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin-top: 9px;
  padding-top: 9px;
  border-top: 1px solid var(--line);
}

.recent-title {
  font-size: 11px;
  color: var(--muted);
  margin-right: 2px;
}

.recent-chip {
  display: inline-flex;
  align-items: center;
  max-width: 220px;
  border-radius: 999px;
  border: 1px solid var(--line);
  background-color: color-mix(in srgb, var(--surface-strong) 68%, transparent);
  overflow: hidden;
}

.recent-chip-main {
  min-width: 0;
  padding: 2px 4px 2px 10px;
  border: 0;
  background: transparent;
  font: inherit;
  font-size: 11px;
  color: var(--ink);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  cursor: pointer;
}

.recent-chip-main:hover {
  color: var(--accent-ink);
}

.recent-chip-remove {
  flex: none;
  padding: 2px 8px 2px 4px;
  border: 0;
  background: transparent;
  font-size: 13px;
  line-height: 1;
  color: var(--muted);
  cursor: pointer;
}

.recent-chip-remove:hover {
  color: var(--danger);
}

.lookup-error {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  margin: 9px 0 0;
  padding: 8px 10px;
  border-radius: 9px;
  border: 1px solid color-mix(in srgb, var(--danger) 30%, transparent);
  background-color: color-mix(in srgb, var(--danger) 8%, transparent);
  font-size: 12px;
  line-height: 1.55;
  color: var(--ink);
  overflow-wrap: anywhere;
}

.lookup-error > svg {
  flex: none;
  margin-top: 2px;
  color: var(--danger);
}

.is-spinning {
  animation: match-spin 1s linear infinite;
}

@keyframes match-spin {
  to {
    transform: rotate(360deg);
  }
}

/* —— 当前查看的召唤师名片条 —— */

.summoner-banner {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px 20px;
  padding: 12px 16px;
}

.summoner-identity {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.summoner-avatar {
  flex: none;
  width: 52px;
  height: 52px;
  border-radius: 50%;
  border: 2px solid var(--accent);
  background-color: var(--surface-strong);
  object-fit: cover;
  box-shadow: 0 6px 14px -8px var(--accent);
}

.summoner-text {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.summoner-name {
  font-size: 15px;
  font-weight: 700;
  line-height: 1.4;
  color: var(--ink);
  overflow-wrap: anywhere;
}

.summoner-sub {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 7px;
  font-size: 11px;
  color: var(--muted);
}

.viewing-tag {
  padding: 0 7px;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--success) 34%, transparent);
  background-color: color-mix(in srgb, var(--success) 11%, transparent);
  font-size: 10px;
  font-weight: 500;
  line-height: 1.65;
  color: var(--success);
}

.viewing-tag.is-other {
  border-color: color-mix(in srgb, var(--accent) 36%, transparent);
  background-color: color-mix(in srgb, var(--accent) 12%, transparent);
  color: var(--accent-ink);
}

.summoner-rank {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.rank-emblem {
  flex: none;
  width: 46px;
  height: 46px;
  object-fit: contain;
}

.rank-emblem-fallback {
  display: grid;
  place-items: center;
  flex: none;
  width: 42px;
  height: 42px;
  border-radius: 12px;
  color: #ffffff;
  background: linear-gradient(145deg, color-mix(in srgb, var(--muted) 75%, var(--surface-strong)), var(--muted));
}

.rank-text {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.rank-main {
  font-size: 13px;
  font-weight: 600;
  line-height: 1.4;
  color: var(--ink);
  white-space: nowrap;
}

.rank-badges {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.rank-pill {
  padding: 0 7px;
  border-radius: 999px;
  border: 1px solid var(--line);
  background-color: color-mix(in srgb, var(--surface-strong) 70%, transparent);
  font-size: 10px;
  line-height: 1.65;
  color: var(--muted);
  white-space: nowrap;
}

.rank-pill.is-flex {
  border-color: color-mix(in srgb, var(--accent) 28%, var(--line));
  background-color: color-mix(in srgb, var(--accent) 9%, transparent);
  color: var(--accent-ink);
}

.summoner-note-button {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  flex: none;
  padding: 5px 11px;
  border-radius: 10px;
  border: 1px solid var(--line);
  background-color: var(--surface-strong);
  font: inherit;
  font-size: 11.5px;
  font-weight: 500;
  line-height: 1.5;
  color: var(--ink);
  cursor: pointer;
  white-space: nowrap;
  transition:
    border-color 150ms ease,
    background-color 150ms ease,
    color 150ms ease;
}

.summoner-note-button:hover {
  border-color: var(--accent);
  color: var(--accent-ink);
}

.summoner-note-button.is-marked {
  border-color: color-mix(in srgb, var(--info) 36%, var(--line));
  background-color: color-mix(in srgb, var(--info) 9%, transparent);
  color: var(--info);
}

.summoner-note-button.is-danger {
  border-color: color-mix(in srgb, var(--danger) 38%, var(--line));
  background-color: color-mix(in srgb, var(--danger) 9%, transparent);
  color: var(--danger);
}

.summoner-note-button.is-positive {
  border-color: color-mix(in srgb, var(--success) 38%, var(--line));
  background-color: color-mix(in srgb, var(--success) 9%, transparent);
  color: var(--success);
}

.summoner-summary {
  display: flex;
  align-items: baseline;
  gap: 6px;
  margin-left: auto;
  padding: 5px 11px;
  border-radius: 12px;
  border: 1px solid color-mix(in srgb, var(--accent) 22%, var(--line));
  background-color: color-mix(in srgb, var(--surface-strong) 72%, transparent);
}

.summoner-summary-rate {
  font-family: var(--font-num);
  font-size: 18px;
  font-weight: 700;
  line-height: 1.2;
  color: var(--accent-ink);
}

.summoner-summary-text {
  font-size: 11px;
  font-weight: 500;
  color: var(--ink);
  white-space: nowrap;
}

/* —— 本页筛选栏 —— */

.filter-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 10px;
  padding: 9px 12px;
}

.mode-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.mode-pill {
  padding: 5px 10px;
  border-radius: 999px;
  border: 1px solid var(--line);
  background-color: transparent;
  font-size: 12px;
  font-weight: 500;
  color: var(--muted);
  cursor: pointer;
  white-space: nowrap;
  transition:
    background-color 150ms ease,
    color 150ms ease,
    border-color 150ms ease;
}

.mode-pill:hover {
  color: var(--ink);
  border-color: color-mix(in srgb, var(--accent) 45%, var(--line));
}

.mode-pill.is-active {
  background-color: var(--accent-strong);
  border-color: var(--accent-strong);
  color: var(--on-accent);
}

.hero-filter {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  flex: 1 1 150px;
  min-width: 130px;
  max-width: 210px;
  padding: 5px 9px;
  border-radius: 10px;
  border: 1px solid var(--line);
  background-color: color-mix(in srgb, var(--surface-strong) 70%, transparent);
  color: var(--muted);
}

.hero-filter input {
  flex: 1;
  min-width: 0;
  border: 0;
  outline: none;
  background: transparent;
  font: inherit;
  font-size: 12px;
  color: var(--ink);
}

.hero-filter input::placeholder {
  color: var(--muted);
}

.season-select {
  position: relative;
  display: inline-flex;
  align-items: center;
  color: var(--muted);
}

.season-select select {
  appearance: none;
  padding: 5px 25px 5px 9px;
  border-radius: 10px;
  border: 1px solid var(--line);
  background-color: color-mix(in srgb, var(--surface-strong) 70%, transparent);
  font: inherit;
  font-size: 12px;
  color: var(--ink);
  cursor: pointer;
}

.season-select > svg {
  position: absolute;
  right: 7px;
  pointer-events: none;
}

.summary-pill {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-left: auto;
  padding: 5px 11px;
  border-radius: 12px;
  border: 1px solid color-mix(in srgb, var(--accent) 22%, var(--line));
  background-color: color-mix(in srgb, var(--surface-strong) 74%, transparent);
}

.summary-rate {
  font-family: var(--font-num);
  font-size: 17px;
  font-weight: 700;
  line-height: 1.2;
  color: var(--accent-ink);
}

.summary-text {
  display: flex;
  flex-direction: column;
  line-height: 1.35;
}

.summary-line {
  font-size: 11px;
  font-weight: 500;
  color: var(--ink);
  white-space: nowrap;
}

.summary-meta {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 10px;
  line-height: 1.5;
  color: var(--muted);
  white-space: nowrap;
}

.source-badge {
  display: inline-flex;
  align-items: center;
  padding: 0 6px;
  border-radius: 999px;
  border: 1px solid transparent;
  font-size: 10px;
  font-weight: 500;
  line-height: 1.55;
  white-space: nowrap;
}

.source-badge.is-demo {
  border-color: color-mix(in srgb, var(--warn) 34%, transparent);
  background-color: color-mix(in srgb, var(--warn) 10%, transparent);
  color: var(--warn);
}

.source-badge.is-live {
  border-color: color-mix(in srgb, var(--success) 36%, transparent);
  background-color: color-mix(in srgb, var(--success) 12%, transparent);
  color: var(--success);
}

.refresh-button {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex: none;
  padding: 5px 10px;
  border-radius: 10px;
  border: 1px solid var(--line);
  background-color: color-mix(in srgb, var(--surface-strong) 74%, transparent);
  font-size: 12px;
  font-weight: 500;
  color: var(--ink);
  cursor: pointer;
  transition:
    border-color 150ms ease,
    color 150ms ease;
}

.refresh-button:hover:not(:disabled) {
  border-color: var(--accent);
  color: var(--accent-ink);
}

.refresh-button:disabled {
  cursor: progress;
  opacity: 0.7;
}

.matches-error {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  margin: 0;
  padding: 8px 12px;
  border-radius: 10px;
  border: 1px solid color-mix(in srgb, var(--danger) 30%, transparent);
  background-color: color-mix(in srgb, var(--danger) 8%, transparent);
  font-size: 12px;
  line-height: 1.55;
  color: var(--ink);
  overflow-wrap: anywhere;
}

.matches-error > svg {
  flex: none;
  margin-top: 2px;
  color: var(--danger);
}

/* —— 主体两栏 —— */

.matches-grid {
  display: grid;
  grid-template-columns: minmax(0, 68fr) minmax(0, 32fr);
  gap: 14px;
  align-items: start;
}

.match-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}

.empty-state {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 9px;
  margin: 0;
  padding: 24px 18px;
  font-size: 13px;
  color: var(--muted);
}

.sb-spinner {
  width: 15px;
  height: 15px;
  border-radius: 50%;
  border: 2px solid color-mix(in srgb, var(--muted) 28%, transparent);
  border-top-color: var(--accent);
  animation: match-spin 0.8s linear infinite;
}

.match-item {
  min-width: 0;
}

/* —— League Akari 风格战绩卡片 —— */

.match-row {
  position: relative;
  display: grid;
  grid-template-columns: 96px 76px minmax(0, 1fr) auto auto;
  grid-template-rows: auto auto;
  align-items: center;
  column-gap: 9px;
  row-gap: 2px;
  padding: 9px 10px 9px 14px;
  border-radius: 13px;
  color: var(--ink);
  cursor: pointer;
  overflow: hidden;
  transition:
    border-color 150ms ease,
    box-shadow 150ms ease;
}

.match-row::before {
  content: '';
  position: absolute;
  left: 0;
  top: 10px;
  bottom: 10px;
  width: 4px;
  border-radius: 0 4px 4px 0;
}

.match-row.is-win::before {
  background-color: var(--success);
}

.match-row.is-loss::before {
  background-color: var(--danger);
}

.match-row.is-remake::before {
  background-color: var(--track);
}

.match-row:hover {
  border-color: color-mix(in srgb, var(--accent) 45%, var(--line));
}

.match-row.is-selected {
  border-color: var(--accent);
  box-shadow:
    0 0 0 2px color-mix(in srgb, var(--accent) 22%, transparent),
    0 10px 26px -20px var(--accent);
}

.match-result {
  grid-column: 1;
  grid-row: 1 / 3;
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.match-outcome-line {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
}

.match-outcome {
  font-size: 14px;
  font-weight: 700;
  line-height: 1.3;
}

.is-win .match-outcome {
  color: var(--success);
}

.is-loss .match-outcome {
  color: var(--danger);
}

.is-remake .match-outcome {
  color: var(--muted);
}

.mvp-pill,
.svp-pill {
  padding: 0 5px;
  border-radius: 999px;
  font-family: var(--font-num);
  font-size: 9px;
  font-weight: 700;
  letter-spacing: 0.03em;
  line-height: 1.65;
}

.mvp-pill {
  border: 1px solid color-mix(in srgb, var(--warn) 30%, transparent);
  background-color: var(--gold-soft);
  color: var(--warn);
}

.svp-pill {
  border: 1px solid color-mix(in srgb, var(--info) 34%, transparent);
  background-color: color-mix(in srgb, var(--info) 12%, transparent);
  color: var(--info);
}

.match-queue {
  font-size: 10px;
  line-height: 1.35;
  color: var(--ink);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.match-meta {
  font-family: var(--font-num);
  font-size: 9.5px;
  line-height: 1.35;
  color: var(--muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.match-champ {
  grid-column: 2;
  grid-row: 1 / 3;
  display: flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
}

.match-champ-avatar {
  position: relative;
  flex: none;
  width: 40px;
  height: 40px;
}

.match-champ-img {
  display: block;
  width: 40px;
  height: 40px;
  border-radius: 50%;
  border: 1.5px solid var(--surface-strong);
  background-color: var(--surface-strong);
  object-fit: cover;
  box-shadow: 0 3px 10px -5px rgb(var(--shadow-rgb) / 0.4);
}

.match-champ-placeholder {
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  border-radius: 50%;
  border: 1.5px solid var(--line);
  background-color: color-mix(in srgb, var(--surface-strong) 80%, transparent);
  color: var(--muted);
}

.champ-level {
  position: absolute;
  right: -4px;
  bottom: -3px;
  min-width: 17px;
  height: 15px;
  padding: 0 2px;
  border-radius: 999px;
  border: 1.5px solid var(--surface-strong);
  background-color: var(--ink);
  font-family: var(--font-num);
  font-size: 9px;
  font-weight: 600;
  line-height: 12px;
  text-align: center;
  color: var(--surface-strong);
}

.match-loadout {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.match-spells,
.match-runes {
  display: flex;
  gap: 2px;
}

.match-spells img,
.spell-empty {
  display: block;
  width: 17px;
  height: 17px;
  border-radius: 4px;
  border: 1px solid var(--line);
  background-color: var(--surface-strong);
  object-fit: cover;
}

.spell-empty {
  border-style: dashed;
  background-color: color-mix(in srgb, var(--bg) 65%, transparent);
}

.rune-badge {
  display: grid;
  place-items: center;
  width: 17px;
  height: 17px;
  border-radius: 50%;
  border: 1px solid color-mix(in srgb, var(--accent) 30%, var(--line));
  background-color: color-mix(in srgb, var(--accent) 10%, transparent);
  font-size: 9px;
  font-weight: 600;
  color: var(--accent-ink);
}

.match-kda {
  grid-column: 3;
  grid-row: 1;
  display: flex;
  align-items: baseline;
  gap: 6px;
  min-width: 0;
}

.match-kda-value {
  font-family: var(--font-num);
  font-size: 15px;
  font-weight: 600;
  line-height: 1.2;
  color: var(--ink);
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

.match-kda-label {
  font-family: var(--font-num);
  font-size: 10px;
  color: var(--muted);
  white-space: nowrap;
}

.match-augments {
  display: inline-flex;
  align-items: center;
  align-self: center;
  gap: 2px;
  margin-left: 2px;
}

.match-substats {
  grid-column: 3;
  grid-row: 2;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px 8px;
  min-width: 0;
}

.mini-stat {
  display: inline-flex;
  align-items: baseline;
  gap: 3px;
  white-space: nowrap;
}

.mini-stat strong {
  font-family: var(--font-num);
  font-size: 12px;
  font-weight: 600;
  color: var(--ink);
}

.mini-stat small {
  font-size: 10px;
  color: var(--muted);
}

.match-extra {
  padding: 0 6px;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--info) 32%, transparent);
  background-color: color-mix(in srgb, var(--info) 10%, transparent);
  font-family: var(--font-num);
  font-size: 10px;
  font-weight: 600;
  line-height: 1.65;
  color: var(--info);
  white-space: nowrap;
}

.match-items {
  grid-column: 4;
  grid-row: 1 / 3;
  display: grid;
  grid-template-columns: repeat(4, 22px);
  gap: 2px;
}

.item-slot {
  display: grid;
  place-items: center;
  width: 22px;
  height: 22px;
  border-radius: 5px;
  border: 1px solid var(--line);
  background-color: var(--surface-strong);
  overflow: hidden;
}

.item-slot.is-trinket {
  border-color: color-mix(in srgb, var(--accent) 32%, var(--line));
}

.item-slot.is-empty {
  border-style: dashed;
  background-color: color-mix(in srgb, var(--bg) 65%, transparent);
}

.item-slot img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.detail-toggle {
  grid-column: 5;
  grid-row: 1 / 3;
  display: inline-flex;
  align-items: center;
  gap: 2px;
  flex: none;
  padding: 5px 9px;
  border-radius: 9px;
  border: 1px solid var(--line);
  background-color: color-mix(in srgb, var(--surface-strong) 72%, transparent);
  font-size: 11px;
  font-weight: 500;
  color: var(--ink);
  white-space: nowrap;
  cursor: pointer;
  transition:
    border-color 150ms ease,
    color 150ms ease,
    background-color 150ms ease;
}

.detail-toggle:hover {
  border-color: var(--accent);
  color: var(--accent-ink);
}

.detail-toggle.is-open {
  border-color: color-mix(in srgb, var(--accent) 45%, var(--line));
  background-color: color-mix(in srgb, var(--accent) 12%, transparent);
  color: var(--accent-ink);
}

.detail-arrow {
  font-size: 10px;
  line-height: 1;
}

.detail-disabled {
  grid-column: 5;
  grid-row: 1 / 3;
  align-self: center;
  padding: 3px 7px;
  border-radius: 8px;
  border: 1px dashed var(--line);
  font-size: 10px;
  color: var(--muted);
  white-space: nowrap;
}

.scoreboard-wrap {
  margin-top: 6px;
  padding: 0 2px 2px;
}

.sb-expand-enter-active,
.sb-expand-leave-active {
  transition: opacity 160ms ease;
}

.sb-expand-enter-from,
.sb-expand-leave-to {
  opacity: 0;
}

/* —— 分页器 —— */

.pager {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 14px;
  padding: 8px 12px;
  border-radius: 12px;
}

.pager-button {
  padding: 5px 14px;
  border-radius: 9px;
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

.pager-button:hover:not(:disabled) {
  border-color: var(--accent);
  color: var(--accent-ink);
}

.pager-button:disabled {
  cursor: not-allowed;
  opacity: 0.45;
}

.pager-info {
  min-width: 4.5em;
  font-family: var(--font-num);
  font-size: 12px;
  font-weight: 600;
  text-align: center;
  color: var(--ink);
}

/* —— 右侧分析栏 —— */

.match-side {
  position: sticky;
  top: 0;
  padding: 4px 14px 12px;
  min-width: 0;
}

.side-section {
  padding: 12px 0 6px;
}

.side-section + .side-section {
  border-top: 1px solid var(--line);
}

.side-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 2px;
}

.side-title {
  margin: 0;
  font-size: 13px;
  font-weight: 600;
  color: var(--ink);
}

.side-sub {
  font-size: 10px;
  color: var(--muted);
  white-space: nowrap;
}

.compare-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 9px;
}

.compare-row {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.compare-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  font-size: 11px;
  color: var(--muted);
}

.compare-label {
  font-weight: 500;
  color: var(--ink);
}

.compare-values {
  display: inline-flex;
  align-items: baseline;
  gap: 4px;
  font-family: var(--font-num);
  font-size: 10.5px;
  white-space: nowrap;
}

.compare-values b {
  font-weight: 600;
}

.compare-values b.is-blue {
  color: var(--info);
}

.compare-values b.is-red {
  color: var(--danger);
}

.compare-bar {
  display: flex;
  height: 14px;
  border-radius: 999px;
  background-color: color-mix(in srgb, var(--muted) 16%, transparent);
  overflow: hidden;
}

.compare-fill {
  display: flex;
  align-items: center;
  justify-content: center;
  min-width: 0;
  font-family: var(--font-num);
  font-size: 9px;
  font-weight: 600;
  line-height: 1;
  color: #ffffff;
  white-space: nowrap;
  overflow: hidden;
  transition: width 260ms ease;
}

.compare-fill.is-blue {
  background-color: var(--team-blue);
}

.compare-fill.is-red {
  background-color: var(--team-red);
}

.ranking-list {
  display: flex;
  flex-direction: column;
  gap: 9px;
  margin: 10px 0 2px;
  padding: 0;
  list-style: none;
}

.ranking-row {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.ranking-avatar {
  flex: none;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  background-color: var(--surface-strong);
  object-fit: cover;
}

.ranking-avatar-placeholder {
  display: grid;
  place-items: center;
  border: 1px solid var(--line);
  color: var(--muted);
}

.ranking-empty {
  margin: 8px 0 2px;
  font-size: 11px;
  line-height: 1.6;
  color: var(--muted);
}

.ranking-name {
  flex: none;
  width: 3.4em;
  font-size: 12px;
  font-weight: 500;
  color: var(--ink);
  white-space: nowrap;
}

.ranking-bar {
  flex: 1;
  min-width: 34px;
  height: 7px;
  border-radius: 999px;
  background-color: color-mix(in srgb, var(--muted) 16%, transparent);
  overflow: hidden;
}

.ranking-bar-fill {
  display: block;
  height: 100%;
  border-radius: inherit;
}

.ranking-bar-fill.is-pink {
  background-color: var(--accent);
}

.ranking-bar-fill.is-green {
  background-color: var(--success);
}

.ranking-bar-fill.is-blue {
  background-color: var(--chart-2);
}

.ranking-value {
  flex: none;
  font-family: var(--font-num);
  font-size: 10px;
  color: var(--muted);
  white-space: nowrap;
}

.side-empty {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 18px 16px;
  font-size: 13px;
  line-height: 1.7;
  color: var(--muted);
}

.footer-note {
  display: flex;
  align-items: flex-start;
  gap: 5px;
  margin: 0;
  padding: 0 2px;
  font-size: 11px;
  line-height: 1.6;
  color: var(--muted);
}

.footer-note > svg {
  flex: none;
  margin-top: 2px;
}

@media (max-width: 980px) {
  .matches-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .match-side {
    position: static;
  }
}

@media (max-width: 640px) {
  .match-row {
    grid-template-columns: 88px 72px minmax(0, 1fr) auto;
  }

  .match-items {
    display: none;
  }

  .detail-toggle,
  .detail-disabled {
    grid-column: 4;
  }

  .summoner-summary {
    margin-left: 0;
  }

  .match-augments {
    display: none;
  }
}
</style>
