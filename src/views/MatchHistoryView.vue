<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { storeToRefs } from 'pinia'

import RadarChart from '@/components/charts/RadarChart.vue'
import TrendChart from '@/components/charts/TrendChart.vue'
import AppIcon from '@/components/icons/AppIcon.vue'
import PageHeader from '@/components/layout/PageHeader.vue'
import { useChartColors } from '@/composables/useChartColors'
import {
  championSquareUrl,
  handleImageError,
  itemIconFallbackUrl,
  itemIconUrl,
  spellIconFallbackUrlById,
  spellIconUrlById,
  spellKeyById,
} from '@/lib/assets'
import { itemName } from '@/lib/demo'
import type { MatchCategory, MatchRecord } from '@/lib/matches'
import {
  filterMatches,
  formatDuration,
  formatPercent,
  summarizeMatches,
} from '@/lib/stats'
import { useAssetsStore } from '@/stores/assets'
import { useClientStore } from '@/stores/client'
import { useMatchesStore } from '@/stores/matches'

const route = useRoute()

const colors = useChartColors()
const economyColors = computed(() => [colors.value.info, colors.value.accent])

const clientStore = useClientStore()
const matchesStore = useMatchesStore()
const assetsStore = useAssetsStore()

const { isConnected, summoner } = storeToRefs(clientStore)
const { championVersion } = storeToRefs(assetsStore)
const {
  matches,
  source,
  error: matchesError,
  favoriteChampions,
  trend,
} = storeToRefs(matchesStore)

const ddragonVersion = computed(() => championVersion.value ?? undefined)
const isLiveSource = computed(() => source.value === 'live')
const sourceBadgeText = computed(() => (isLiveSource.value ? '实时战绩' : '示例数据'))
const sourceLabel = computed(() => (isLiveSource.value ? '实时战绩' : '示例数据'))

onMounted(() => {
  void matchesStore.ensureLoaded()
})

// 客户端连接且召唤师就绪后自动拉取真实战绩；断开或未连接回到示例战绩
watch([isConnected, summoner], ([connected, current]) => {
  if (connected && current) void matchesStore.refresh()
  else matchesStore.useDemo()
})

const refreshing = ref(false)

async function refreshMatches() {
  if (refreshing.value) return
  refreshing.value = true
  try {
    // 同时刷新客户端快照（含段位）与真实战绩
    await Promise.all([clientStore.refresh(), matchesStore.refresh()])
  } finally {
    refreshing.value = false
  }
}

// —— 筛选条件 ——

type ModeTabId = 'all' | MatchCategory

const MODE_TABS: ReadonlyArray<{ id: ModeTabId; label: string }> = [
  { id: 'all', label: '全部' },
  { id: 'solo', label: '排位单双' },
  { id: 'flex', label: '组队灵活' },
  { id: 'casual', label: '大乱斗/娱乐' },
]

const query = ref('')
const activeMode = ref<ModeTabId>('all')
const seasonId = ref('all')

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

const filteredMatches = computed(() =>
  filterMatches(matches.value, {
    query: query.value,
    mode: activeMode.value === 'all' ? null : activeMode.value,
    season: seasonId.value === 'all' ? null : seasonId.value,
  }),
)

const summary = computed(() => summarizeMatches(filteredMatches.value))

const summaryRateText = computed(() =>
  summary.value.winRate === null ? '--' : `${summary.value.winRate.toFixed(1)}%`,
)
const summaryAvgKdaText = computed(() => summary.value.avgKda?.toFixed(2) ?? '--')

// —— 选中战绩联动右侧面板 ——

function initialSelection(): string {
  const fromQuery = route.query.match
  if (typeof fromQuery === 'string' && matches.value.some((match) => match.id === fromQuery)) {
    return fromQuery
  }
  return matches.value[0]?.id ?? ''
}

const selectedId = ref(initialSelection())

const selectedMatch = computed(() => {
  const visible = filteredMatches.value
  return visible.find((match) => match.id === selectedId.value) ?? visible[0] ?? null
})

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

function damageLabel(match: MatchRecord): string {
  return match.damageShare === null ? '英雄伤害' : '团队伤害占比'
}

function damageValue(match: MatchRecord): string {
  if (match.damageShare !== null) return `${(match.damageShare * 100).toFixed(1)}%`
  return `${(match.damageDealt / 1000).toFixed(1)}k`
}

function goldText(gold: number): string {
  return `${(gold / 1000).toFixed(1)}k`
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

function selectMatch(matchId: string) {
  selectedId.value = matchId
}

const RANKING_BAR_CLASSES = ['is-pink', 'is-green', 'is-blue']
</script>

<template>
  <div class="matches">
    <PageHeader
      eyebrow="战绩查询"
      title="战绩查询"
      description="按模式与赛季筛选对局，点击任意一条战绩，右侧雷达图与趋势图会同步刷新；连接客户端后展示实时战绩。"
    />

    <!-- 顶部筛选栏 -->
    <section class="filter-bar panel" aria-label="战绩筛选">
      <label class="search-box">
        <AppIcon name="search" :size="15" />
        <input
          v-model="query"
          type="search"
          placeholder="搜索召唤师 / 英雄 / 模式"
          aria-label="搜索战绩"
        />
      </label>

      <div class="mode-pills" role="group" aria-label="对局模式">
        <button
          v-for="tab in MODE_TABS"
          :key="tab.id ?? 'all'"
          type="button"
          class="mode-pill"
          :class="{ 'is-active': activeMode === tab.id }"
          :aria-pressed="activeMode === tab.id"
          @click="activeMode = tab.id"
        >
          {{ tab.label }}
        </button>
      </div>

      <label class="season-select">
        <select v-model="seasonId" aria-label="赛季">
          <option v-for="option in seasonOptions" :key="option.id" :value="option.id">
            {{ option.label }}
          </option>
        </select>
        <AppIcon name="chevronDown" :size="14" />
      </label>

      <div class="summary-pill" aria-live="polite">
        <span class="summary-rate">{{ summaryRateText }}</span>
        <span class="summary-text">
          <span class="summary-line">
            {{ summary.wins }} 胜 {{ summary.losses }} 负 · 平均KDA {{ summaryAvgKdaText }}
          </span>
          <span class="summary-meta">
            <span>胜率 · 当前筛选</span>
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
      <span v-if="isLiveSource">刷新战绩失败：{{ matchesError }}（当前显示上一次成功拉取的真实战绩）</span>
      <span v-else>真实战绩暂不可用：{{ matchesError }}（当前展示示例数据）</span>
    </p>

    <!-- 主体左右两栏 -->
    <div class="matches-grid">
      <!-- 左栏：战绩列表 -->
      <section class="match-list" :aria-label="`对局列表（${sourceBadgeText}）`">
        <p v-if="filteredMatches.length === 0" class="panel empty-state" role="status">
          <AppIcon name="info" :size="18" />
          <span v-if="matches.length === 0">最近没有对局记录，打一把后再来看看吧。</span>
          <span v-else>当前筛选条件下没有匹配的对局，试试切换模式、赛季或清空搜索词。</span>
        </p>

        <button
          v-for="match in filteredMatches"
          :key="match.id"
          type="button"
          class="match-row panel"
          :class="[match.outcome === 'win' ? 'is-win' : 'is-loss', { 'is-selected': selectedMatch?.id === match.id }]"
          :aria-pressed="selectedMatch?.id === match.id"
          @click="selectMatch(match.id)"
        >
          <span class="match-result">
            <span class="match-outcome-line">
              <span class="match-outcome">{{ match.outcome === 'win' ? '胜利' : '失败' }}</span>
              <span v-if="match.mvp" class="mvp-pill">MVP</span>
            </span>
            <span class="match-meta">
              {{ formatDuration(match.durationSecs) }} {{ match.modeLabel }}
            </span>
          </span>

          <span class="match-champ">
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
            <span class="match-loadout">
              <span class="match-spells">
                <template v-for="(spellId, index) in match.spells" :key="index">
                  <img
                    v-if="spellSrc(spellId)"
                    :src="spellSrc(spellId)"
                    :data-fallback="spellIconFallbackUrlById(spellId)"
                    :alt="spellTitle(spellId)"
                    :title="spellTitle(spellId)"
                    width="20"
                    height="20"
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
            <span class="match-kda-label">KDA {{ match.kdaRatio.toFixed(2) }}</span>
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
              <strong>{{ damageValue(match) }}</strong>
              <small>{{ damageLabel(match) }}</small>
            </span>
            <span class="mini-stat">
              <strong>{{ match.visionScore }}</strong>
              <small>视野得分</small>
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

          <AppIcon name="chevronRight" :size="15" class="match-chevron" />
        </button>
      </section>

      <!-- 右栏：联动面板 -->
      <aside v-if="selectedMatch" class="panel match-side" aria-label="选中对局分析">
        <section class="side-section">
          <header class="side-head">
            <h2 class="side-title">本场数据雷达图</h2>
            <span class="side-sub">{{ selectedMatch.championName }} · {{ sourceLabel }}</span>
          </header>
          <RadarChart :scores="selectedMatch.radar" :height="220" label="本场表现" />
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
            :series-colors="economyColors"
            :height="168"
            :decimals="0"
            signed
          />
          <TrendChart
            v-else
            :labels="trend.labels"
            :series="trend.series"
            :series-colors="economyColors"
            :height="168"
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
        实时战绩 · 来自本地客户端最近 {{ matches.length }} 场真实对局（当前筛选 {{ filteredMatches.length }} 条）；点击任意一条可查看本场雷达图与近期趋势。
      </span>
      <span v-else>
        当前页面为示例数据（{{ filteredMatches.length }} / {{ matches.length }} 条），连接客户端并登录后会展示你的真实对局记录；筛选与选中联动已可真实使用。
      </span>
    </p>
  </div>
</template>

<style scoped>
.matches {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.matches > :deep(.page-head) {
  margin-bottom: 2px;
}

/* —— 筛选栏 —— */

.filter-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 10px;
  padding: 10px 12px;
}

.search-box {
  display: flex;
  align-items: center;
  gap: 6px;
  flex: 1 1 150px;
  min-width: 130px;
  max-width: 220px;
  padding: 6px 10px;
  border-radius: 10px;
  border: 1px solid var(--line);
  background-color: color-mix(in srgb, var(--surface-strong) 70%, transparent);
  color: var(--muted);
}

.search-box input {
  flex: 1;
  min-width: 0;
  border: 0;
  outline: none;
  background: transparent;
  font: inherit;
  font-size: 12px;
  color: var(--ink);
}

.search-box input::placeholder {
  color: var(--muted);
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

.season-select {
  position: relative;
  display: inline-flex;
  align-items: center;
  color: var(--muted);
}

.season-select select {
  appearance: none;
  padding: 5px 26px 5px 10px;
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
  right: 8px;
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

.is-spinning {
  animation: matches-spin 1s linear infinite;
}

@keyframes matches-spin {
  to {
    transform: rotate(360deg);
  }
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

/* —— 主体 —— */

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
  gap: 10px;
  margin: 0;
  padding: 22px 18px;
  font-size: 13px;
  color: var(--muted);
}

.match-row {
  position: relative;
  display: grid;
  grid-template-columns: 96px 86px minmax(0, 1fr) auto 14px;
  grid-template-rows: auto auto;
  align-items: center;
  column-gap: 9px;
  row-gap: 3px;
  width: 100%;
  padding: 9px 10px 9px 14px;
  border-radius: 13px;
  text-align: left;
  font: inherit;
  color: var(--ink);
  cursor: pointer;
  overflow: hidden;
  transition:
    border-color 150ms ease,
    box-shadow 150ms ease,
    transform 150ms ease;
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
  gap: 2px;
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

.mvp-pill {
  padding: 0 5px;
  border-radius: 999px;
  background-color: var(--gold-soft);
  border: 1px solid color-mix(in srgb, var(--warn) 30%, transparent);
  font-family: var(--font-num);
  font-size: 9px;
  font-weight: 700;
  letter-spacing: 0.03em;
  line-height: 1.6;
  color: var(--warn);
}

.match-meta {
  font-size: 10px;
  line-height: 1.4;
  color: var(--muted);
  white-space: nowrap;
}

.match-champ {
  grid-column: 2;
  grid-row: 1 / 3;
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.match-champ-img {
  flex: none;
  width: 38px;
  height: 38px;
  border-radius: 50%;
  border: 1.5px solid var(--surface-strong);
  background-color: var(--surface-strong);
  object-fit: cover;
  box-shadow: 0 3px 10px -5px rgb(var(--shadow-rgb) / 0.4);
}

.match-champ-placeholder {
  display: grid;
  place-items: center;
  flex: none;
  width: 38px;
  height: 38px;
  border-radius: 50%;
  border: 1.5px solid var(--line);
  background-color: color-mix(in srgb, var(--surface-strong) 80%, transparent);
  color: var(--muted);
}

.match-loadout {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.match-spells,
.match-runes {
  display: flex;
  gap: 2px;
}

.match-spells img,
.spell-empty {
  width: 18px;
  height: 18px;
  border-radius: 4px;
  border: 1px solid var(--line);
  background-color: var(--surface-strong);
  object-fit: cover;
}

.spell-empty {
  display: block;
  border-style: dashed;
  background-color: color-mix(in srgb, var(--bg) 65%, transparent);
}

.rune-badge {
  display: grid;
  place-items: center;
  width: 18px;
  height: 18px;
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
  font-size: 10px;
  color: var(--muted);
  white-space: nowrap;
}

.match-substats {
  grid-column: 3;
  grid-row: 2;
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 2px 9px;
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

.match-chevron {
  grid-column: 5;
  grid-row: 1 / 3;
  color: var(--muted);
}

.match-row.is-selected .match-chevron {
  color: var(--accent-ink);
}

/* —— 右栏 —— */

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

@media (max-width: 560px) {
  .match-row {
    grid-template-columns: 90px 80px minmax(0, 1fr) 14px;
  }

  .match-items {
    display: none;
  }

  .match-chevron {
    grid-column: 4;
  }
}
</style>
