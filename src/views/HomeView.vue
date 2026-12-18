<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { storeToRefs } from 'pinia'

import mascotHero from '@/assets/images/mascot-akari-hero.png'
import mascotAvatar from '@/assets/images/mascot-akari-avatar.png'
import TrendChart from '@/components/charts/TrendChart.vue'
import AppIcon from '@/components/icons/AppIcon.vue'
import ToggleSwitch from '@/components/ui/ToggleSwitch.vue'
import {
  championSquareUrl,
  handleImageError,
  itemIconFallbackUrl,
  itemIconUrl,
  profileIconFallbackUrl,
  profileIconUrl,
  rankEmblemFallbackUrl,
  rankEmblemUrl,
} from '@/lib/assets'
import { CURRENT_SUMMONER_DISPLAY, itemName } from '@/lib/demo'
import { matchResultKind, matchResultLabel } from '@/lib/matches'
import { STAGES, rankLabel, summonerDisplayName } from '@/lib/phase'
import { formatDuration, formatPercent, winRatePercent } from '@/lib/stats'
import { useAssetsStore } from '@/stores/assets'
import { useAutomationStore } from '@/stores/automation'
import { useClientStore } from '@/stores/client'
import { useMatchesStore } from '@/stores/matches'

const clientStore = useClientStore()
const automationStore = useAutomationStore()
const assetsStore = useAssetsStore()
const matchesStore = useMatchesStore()

const {
  status,
  phaseText,
  summoner,
  primaryRank,
  primaryRankLabel,
  isConnected,
  stage,
  mascotText,
  error,
} = storeToRefs(clientStore)
const { championVersion } = storeToRefs(assetsStore)
const {
  selfMatches: matchRecords,
  selfSource: matchSource,
  selfError: matchError,
  selfFavoriteChampions: favoriteChampions,
  selfTrend: matchTrend,
} = storeToRefs(matchesStore)
const {
  autoAccept,
  autoRunes,
  voiceBroadcast,
  liveAssistant,
  loaded,
  saving,
  saveError,
  loadError,
  usingFallback,
} = storeToRefs(automationStore)

const ddragonVersion = computed(() => championVersion.value ?? undefined)
const sourceBadgeText = computed(() => (matchSource.value === 'live' ? '实时战绩' : '示例数据'))
const isLiveSource = computed(() => matchSource.value === 'live')

onMounted(() => {
  void automationStore.ensureLoaded()
  // 首页只加载当前登录玩家自己的近期战绩（不受战绩页查看他人影响）
  void matchesStore.ensureSelfLoaded()
})

// 连接状态 / 召唤师就绪后只刷新自己的战绩；断开或未连接回到示例战绩
watch(
  [isConnected, () => summoner.value?.puuid ?? null],
  ([connected]) => {
    if (connected && summoner.value) void matchesStore.refreshSelf()
    else matchesStore.useDemo()
  },
)

// —— Hero 欢迎区 ——

const refreshing = ref(false)

async function refreshClient() {
  if (refreshing.value) return
  refreshing.value = true
  try {
    // 同时刷新客户端快照与自己的真实战绩（不会覆盖战绩页正在查看的他人）
    await Promise.all([clientStore.refresh(), matchesStore.refreshSelf()])
  } finally {
    refreshing.value = false
  }
}

const heroSubtitle = computed(() => {
  if (isConnected.value) return `当前阶段：${phaseText.value} · ${mascotText.value}`
  return mascotText.value
})

const summonerName = computed(() => {
  if (!isConnected.value) return CURRENT_SUMMONER_DISPLAY
  return summoner.value ? summonerDisplayName(summoner.value) : '正在读取召唤师信息…'
})

const summonerAvatar = computed(() => {
  if (!isConnected.value || !summoner.value) {
    return { src: mascotAvatar, fallback: '', placeholder: mascotAvatar }
  }
  return {
    src: profileIconUrl(summoner.value, ddragonVersion.value),
    fallback: profileIconFallbackUrl(summoner.value),
    placeholder: mascotAvatar,
  }
})

const levelText = computed(() => {
  if (!isConnected.value) return '未连接客户端 · 示例展示'
  return summoner.value ? `等级 ${summoner.value.summonerLevel}` : '正在同步等级'
})

const rank = computed(() => {
  if (!isConnected.value) {
    return { title: '未连接客户端', sub: '连接后显示段位', tier: 'unranked', emblem: '', fallback: '' }
  }
  const queue = primaryRank.value
  const label = rankLabel(queue)
  if (!queue || !label) {
    return { title: '本赛季未定级', sub: '完成定级赛后显示段位', tier: 'unranked', emblem: '', fallback: '' }
  }
  const [title] = label.split(' · ')
  const queueText = primaryRankLabel.value ? `${primaryRankLabel.value} · ` : ''
  const tier = queue.tier.toLowerCase()
  return {
    title: title ?? label,
    sub: `${queueText}${queue.leaguePoints} LP`,
    tier,
    emblem: rankEmblemUrl(tier),
    fallback: rankEmblemFallbackUrl(tier),
  }
})

const rankEmblemFailed = ref(false)
watch(
  () => rank.value.tier,
  () => {
    rankEmblemFailed.value = false
  },
)

function handleRankEmblemError(event: Event) {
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

const winRate = computed(() => {
  if (!isConnected.value) return { value: '--', sub: '未连接客户端' }
  const queue = primaryRank.value
  if (!queue) return { value: '--', sub: '暂无排位记录' }
  const rate = winRatePercent(queue.wins, queue.losses)
  return {
    value: formatPercent(rate),
    sub: rate === null ? '暂无排位记录' : `${queue.wins}胜 ${queue.losses}负`,
  }
})

const statusDots = computed(() => {
  const currentIndex = STAGES.findIndex((item) => item.id === stage.value)
  return STAGES.map((item, index) => ({
    id: item.id,
    label: item.label,
    active: isConnected.value && currentIndex >= 0 && index <= currentIndex,
    current: isConnected.value && index === currentIndex,
  }))
})

const statusDotsLabel = computed(() =>
  isConnected.value ? `对局阶段：${phaseText.value}` : `客户端状态：${status.value === 'connecting' ? '正在连接' : status.value === 'disconnected' ? '连接已断开' : '未运行'}`,
)

// —— 下方三栏 ——

const recentMatches = computed(() => matchRecords.value.slice(0, 4))

function itemSrc(itemId: number): string {
  return itemIconUrl(itemId, ddragonVersion.value)
}

function resultKind(match: { outcome: 'win' | 'loss'; remake: boolean }) {
  return matchResultKind(match)
}

function resultLabel(match: { outcome: 'win' | 'loss'; remake: boolean }) {
  return matchResultLabel(match)
}

function handleAutoAccept(enabled: boolean) {
  void automationStore.setAutoAccept(enabled)
}
function handleAutoRunes(enabled: boolean) {
  void automationStore.setAutoRunes(enabled)
}
function handleVoiceBroadcast(enabled: boolean) {
  void automationStore.setVoiceBroadcast(enabled)
}
function handleLiveAssistant(enabled: boolean) {
  void automationStore.setLiveAssistant(enabled)
}
</script>

<template>
  <div class="home">
    <!-- Hero 欢迎卡片 -->
    <section class="hero panel" aria-label="欢迎与召唤师概览">
      <span v-for="n in 6" :key="n" class="hero-petal" :class="`petal-${n}`" aria-hidden="true" />
      <img class="hero-mascot" :src="mascotHero" alt="看板娘 Akari" />

      <button
        type="button"
        class="hero-refresh"
        :disabled="refreshing"
        aria-label="刷新客户端状态"
        @click="refreshClient"
      >
        <AppIcon name="refresh" :size="14" :class="{ 'is-spinning': refreshing }" />
        <span>{{ refreshing ? '刷新中…' : '刷新状态' }}</span>
      </button>

      <div class="hero-content">
        <h1 class="hero-title">欢迎回来，召唤师！</h1>
        <p class="hero-subtitle">{{ heroSubtitle }}</p>

        <div class="hero-info">
          <div class="hero-info-item hero-summoner">
            <img
              class="hero-avatar"
              :src="summonerAvatar.src"
              :data-fallback="summonerAvatar.fallback"
              alt=""
              width="48"
              height="48"
              @error="handleImageError($event, summonerAvatar.placeholder)"
            />
            <div class="hero-info-text">
              <span class="hero-info-value">{{ summonerName }}</span>
              <span class="hero-info-label">{{ levelText }}</span>
            </div>
          </div>

          <div class="hero-info-item">
            <img
              v-if="rank.emblem && !rankEmblemFailed"
              class="rank-emblem"
              :src="rank.emblem"
              :data-fallback="rank.fallback"
              :alt="rank.title"
              width="44"
              height="44"
              @error="handleRankEmblemError"
            />
            <span v-else class="rank-crest" :data-tier="rank.tier" aria-hidden="true">
              <AppIcon name="shield" :size="20" />
            </span>
            <div class="hero-info-text">
              <span class="hero-info-value">{{ rank.title }}</span>
              <span class="hero-info-label">{{ rank.sub }}</span>
            </div>
          </div>

          <div class="hero-info-item hero-winrate">
            <div class="hero-info-text">
              <span class="hero-info-value hero-info-number">{{ winRate.value }}</span>
              <span class="hero-info-label">胜率 · {{ winRate.sub }}</span>
            </div>
          </div>

          <div class="hero-info-item hero-status">
            <div class="hero-info-text">
              <span class="hero-info-label">状态</span>
              <div class="hero-dots" role="img" :aria-label="statusDotsLabel">
                <span
                  v-for="(dot, index) in statusDots"
                  :key="dot.id"
                  class="hero-dot"
                  :class="[`dot-${index}`, { 'is-active': dot.active, 'is-current': dot.current }]"
                  :title="dot.label"
                />
              </div>
            </div>
          </div>
        </div>

        <p v-if="error" class="hero-error" role="alert">{{ error }}</p>
      </div>
    </section>

    <!-- 三栏主网格 -->
    <div class="home-grid">
      <!-- 左栏：近期战绩 -->
      <section class="panel home-card recent-card" aria-label="近期战绩">
        <header class="card-head">
          <h2 class="card-title">近期战绩</h2>
          <span class="sample-badge" :class="{ 'is-live': isLiveSource }">{{ sourceBadgeText }}</span>
          <RouterLink to="/matches" class="card-link">
            <span>查看全部</span>
            <AppIcon name="chevronRight" :size="14" />
          </RouterLink>
        </header>

        <p v-if="matchError && !isLiveSource" class="home-data-note" role="status">
          <AppIcon name="info" :size="13" />
          <span>真实战绩暂不可用（{{ matchError }}），当前展示示例数据。</span>
        </p>

        <p v-if="recentMatches.length === 0" class="recent-empty" role="status">
          最近没有对局记录，打一把再来看看吧。
        </p>

        <ul v-else class="recent-list">
          <li v-for="match in recentMatches" :key="match.id">
            <RouterLink
              :to="{ path: '/matches', query: { match: match.id } }"
              class="recent-row"
              :class="`is-${resultKind(match)}`"
            >
              <span class="recent-result">
                <span class="recent-outcome">{{ resultLabel(match) }}</span>
                <span class="recent-duration">{{ formatDuration(match.durationSecs) }}</span>
              </span>

              <span class="recent-champ">
                <img
                  v-if="match.championAlias"
                  class="recent-champ-img"
                  :src="championSquareUrl(match.championAlias)"
                  :alt="match.championName"
                  width="36"
                  height="36"
                  loading="lazy"
                  @error="handleImageError($event)"
                />
                <span v-else class="recent-champ-placeholder" aria-hidden="true">
                  <AppIcon name="helmet" :size="16" />
                </span>
                <span class="recent-champ-name">{{ match.championName }}</span>
              </span>

              <span class="recent-kda">
                <span class="recent-kda-value">
                  {{ match.kda.kills }} / {{ match.kda.deaths }} / {{ match.kda.assists }}
                </span>
                <span class="recent-kda-sub">CS {{ match.csPerMin.toFixed(1) }}/m</span>
              </span>

              <span class="recent-items" aria-label="装备">
                <span
                  v-for="(itemId, index) in match.items.slice(0, 6)"
                  :key="index"
                  class="recent-item"
                  :class="{ 'is-empty': !itemId }"
                  :title="itemId ? itemName(itemId) : '空装备格'"
                >
                  <img
                    v-if="itemId"
                    :src="itemSrc(itemId)"
                    :data-fallback="itemIconFallbackUrl(itemId)"
                    :alt="itemName(itemId)"
                    width="20"
                    height="20"
                    loading="lazy"
                    @error="handleImageError($event)"
                  />
                </span>
              </span>

              <span v-if="match.mvp" class="mvp-pill">MVP</span>
              <AppIcon name="chevronRight" :size="14" class="recent-chevron" />
            </RouterLink>
          </li>
        </ul>
      </section>

      <!-- 中栏 -->
      <div class="home-middle">
        <section class="panel home-card fav-card" aria-label="常用英雄">
          <header class="card-head">
            <h2 class="card-title">常用英雄</h2>
            <span class="sample-badge" :class="{ 'is-live': isLiveSource }">{{ sourceBadgeText }}</span>
          </header>
          <ul v-if="favoriteChampions.length > 0" class="fav-list">
            <li
              v-for="hero in favoriteChampions"
              :key="hero.alias || hero.name"
              class="fav-item"
            >
              <img
                v-if="hero.alias"
                class="fav-avatar"
                :src="championSquareUrl(hero.alias)"
                :alt="hero.name"
                width="52"
                height="52"
                loading="lazy"
                @error="handleImageError($event)"
              />
              <span v-else class="fav-avatar fav-avatar-placeholder" aria-hidden="true">
                <AppIcon name="helmet" :size="20" />
              </span>
              <span class="fav-name">{{ hero.name }}</span>
              <span class="fav-rate">{{ hero.winRate.toFixed(1) }}%</span>
              <span class="fav-label">胜率</span>
            </li>
          </ul>
          <p v-else class="fav-empty">暂无常用英雄</p>
        </section>

        <section class="panel home-card trend-card" aria-label="近期数据趋势">
          <header class="card-head">
            <h2 class="card-title">近期数据趋势</h2>
            <span class="sample-badge" :class="{ 'is-live': isLiveSource }">{{ sourceBadgeText }}</span>
          </header>
          <TrendChart
            :labels="matchTrend.labels"
            :series="matchTrend.series"
            :height="170"
            :decimals="matchTrend.decimals"
            :suffix="matchTrend.suffix"
          />
        </section>
      </div>

      <!-- 右栏：智能自动化 -->
      <section class="panel home-card auto-card" aria-label="智能自动化">
        <header class="card-head">
          <h2 class="card-title">智能自动化</h2>
        </header>

        <ul class="auto-list">
          <li class="auto-row">
            <span class="auto-icon is-pink">
              <AppIcon name="sparkles" :size="17" />
            </span>
            <span class="auto-text">
              <span class="auto-title">自动符文</span>
              <span class="auto-desc">一键同步推荐符文 · 偏好已保存，功能开发中</span>
            </span>
            <ToggleSwitch
              :model-value="autoRunes"
              label="自动符文"
              hide-label
              :disabled="!loaded || saving"
              @update:model-value="handleAutoRunes"
            />
          </li>

          <li class="auto-row">
            <span class="auto-icon is-green">
              <AppIcon name="check" :size="17" />
            </span>
            <span class="auto-text">
              <span class="auto-title">自动接受</span>
              <span class="auto-desc">匹配成功自动接受 · 真实生效</span>
            </span>
            <ToggleSwitch
              :model-value="autoAccept"
              label="自动接受"
              hide-label
              :disabled="!loaded || saving"
              @update:model-value="handleAutoAccept"
            />
          </li>

          <li class="auto-row">
            <span class="auto-icon is-blue">
              <AppIcon name="volume" :size="17" />
            </span>
            <span class="auto-text">
              <span class="auto-title">语音播报</span>
              <span class="auto-desc">语音提醒对局事件 · 偏好已保存，功能开发中</span>
            </span>
            <ToggleSwitch
              :model-value="voiceBroadcast"
              label="语音播报"
              hide-label
              :disabled="!loaded || saving"
              @update:model-value="handleVoiceBroadcast"
            />
          </li>

          <li class="auto-row">
            <span class="auto-icon is-amber">
              <AppIcon name="bell" :size="17" />
            </span>
            <span class="auto-text">
              <span class="auto-title">对局助手</span>
              <span class="auto-desc">局内实时提示 · 偏好已保存，功能开发中</span>
            </span>
            <ToggleSwitch
              :model-value="liveAssistant"
              label="对局助手"
              hide-label
              :disabled="!loaded || saving"
              @update:model-value="handleLiveAssistant"
            />
          </li>
        </ul>

        <p v-if="saveError" class="auto-note is-error" role="alert">
          <AppIcon name="alert" :size="14" />
          <span>保存失败：{{ saveError }}（已恢复原设置）</span>
        </p>
        <p v-else-if="usingFallback && loadError" class="auto-note" role="status">
          <AppIcon name="info" :size="14" />
          <span>未连接后端，当前使用本地默认设置</span>
        </p>
      </section>
    </div>
  </div>
</template>

<style scoped>
.home {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

/* —— Hero —— */

.hero {
  position: relative;
  overflow: hidden;
  min-height: 214px;
  padding: 20px 24px 16px;
  border-color: color-mix(in srgb, var(--accent) 18%, var(--line));
  background:
    radial-gradient(
      520px 260px at 84% 16%,
      color-mix(in srgb, var(--accent) 24%, transparent),
      transparent 70%
    ),
    linear-gradient(
      118deg,
      color-mix(in srgb, var(--surface-strong) 94%, var(--bg)) 0%,
      color-mix(in srgb, var(--accent) 12%, var(--surface-strong)) 50%,
      color-mix(in srgb, var(--accent) 26%, var(--surface-strong)) 100%
    );
}

.hero-mascot {
  position: absolute;
  right: 0;
  bottom: 0;
  z-index: 1;
  width: auto;
  max-width: 44%;
  height: 108%;
  object-fit: contain;
  object-position: bottom right;
  pointer-events: none;
  user-select: none;
  -webkit-mask-image: linear-gradient(to right, transparent 0%, black 22%);
  mask-image: linear-gradient(to right, transparent 0%, black 22%);
}

:global(:root[data-theme='dark']) .hero-mascot {
  filter: brightness(0.84) saturate(0.92);
}

.hero-petal {
  position: absolute;
  z-index: 0;
  width: 12px;
  height: 12px;
  border-radius: 70% 0 70% 0;
  background-color: color-mix(in srgb, var(--accent) 34%, transparent);
  pointer-events: none;
}

.petal-1 {
  top: 18px;
  right: 36%;
  transform: rotate(24deg);
  opacity: 0.8;
}

.petal-2 {
  top: 64px;
  right: 29%;
  width: 9px;
  height: 9px;
  transform: rotate(-38deg);
  opacity: 0.65;
}

.petal-3 {
  bottom: 58px;
  right: 40%;
  width: 14px;
  height: 14px;
  transform: rotate(62deg);
  opacity: 0.55;
}

.petal-4 {
  top: 30px;
  right: 48%;
  width: 8px;
  height: 8px;
  transform: rotate(105deg);
  opacity: 0.5;
}

.petal-5 {
  bottom: 26px;
  right: 33%;
  width: 10px;
  height: 10px;
  transform: rotate(-18deg);
  opacity: 0.45;
}

.petal-6 {
  top: 12px;
  right: 12px;
  width: 7px;
  height: 7px;
  transform: rotate(45deg);
  opacity: 0.5;
}

.hero-refresh {
  position: absolute;
  top: 14px;
  right: 14px;
  z-index: 4;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 5px 11px;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--line) 80%, transparent);
  background-color: color-mix(in srgb, var(--surface-strong) 78%, transparent);
  backdrop-filter: blur(8px);
  font-size: 12px;
  color: var(--ink);
  cursor: pointer;
  transition:
    border-color 150ms ease,
    color 150ms ease;
}

.hero-refresh:hover:not(:disabled) {
  border-color: var(--accent);
  color: var(--accent-ink);
}

.hero-refresh:disabled {
  cursor: progress;
  opacity: 0.75;
}

.is-spinning {
  animation: spin 1s linear infinite;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

.hero-content {
  position: relative;
  z-index: 2;
  display: flex;
  flex-direction: column;
  gap: 2px;
  max-width: 64%;
  min-height: 182px;
  justify-content: space-between;
}

.hero-title {
  margin: 0;
  font-size: 27px;
  font-weight: 700;
  line-height: 1.3;
  letter-spacing: -0.01em;
  color: var(--ink);
}

.hero-subtitle {
  margin: 4px 0 0;
  font-size: 13px;
  color: var(--muted);
}

.hero-info {
  display: grid;
  grid-template-columns: minmax(0, 1.45fr) minmax(0, 1.2fr) minmax(0, 0.85fr) minmax(0, 0.72fr);
  gap: 8px 10px;
  margin-top: 16px;
  padding-top: 12px;
  border-top: 1px solid color-mix(in srgb, var(--ink) 9%, transparent);
}

.hero-info-item {
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
}

.hero-info-text {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.hero-info-value {
  font-size: 13px;
  font-weight: 600;
  line-height: 1.4;
  color: var(--ink);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.hero-info-number {
  font-family: var(--font-num);
  font-size: 18px;
  line-height: 1.25;
}

.hero-info-label {
  font-size: 11px;
  line-height: 1.4;
  color: var(--muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.rank-emblem {
  flex: none;
  width: 44px;
  height: 44px;
  object-fit: contain;
  filter: drop-shadow(0 4px 8px rgb(var(--shadow-rgb) / 0.2));
}

.hero-avatar {
  flex: none;
  width: 42px;
  height: 42px;
  border-radius: 50%;
  border: 2px solid var(--surface-strong);
  background-color: var(--surface-strong);
  object-fit: cover;
  box-shadow: 0 4px 12px -6px rgb(var(--shadow-rgb) / 0.4);
}

.rank-crest {
  display: grid;
  place-items: center;
  flex: none;
  width: 34px;
  height: 34px;
  border-radius: 10px;
  color: #ffffff;
  background: linear-gradient(145deg, #8b5cf6, #4c1d95);
  box-shadow: 0 6px 12px -8px rgb(var(--shadow-rgb) / 0.5);
}

.rank-crest[data-tier='iron'],
.rank-crest[data-tier='bronze'] {
  background: linear-gradient(145deg, #a1887f, #5d4037);
}

.rank-crest[data-tier='silver'] {
  background: linear-gradient(145deg, #94a3b8, #475569);
}

.rank-crest[data-tier='gold'] {
  background: linear-gradient(145deg, #d9a441, #8a5a00);
}

.rank-crest[data-tier='platinum'] {
  background: linear-gradient(145deg, #2fb3a3, #0f766e);
}

.rank-crest[data-tier='emerald'] {
  background: linear-gradient(145deg, #1aa37a, #0b5d47);
}

.rank-crest[data-tier='diamond'] {
  background: linear-gradient(145deg, #4f8ff7, #1d4ed8);
}

.rank-crest[data-tier='master'],
.rank-crest[data-tier='grandmaster'],
.rank-crest[data-tier='challenger'] {
  background: linear-gradient(145deg, #a855f7, #6d28d9);
}

.rank-crest[data-tier='unranked'] {
  background: linear-gradient(145deg, color-mix(in srgb, var(--muted) 70%, var(--surface-strong)), var(--muted));
}

.hero-status .hero-info-text {
  gap: 2px;
}

.hero-dots {
  display: flex;
  align-items: center;
  gap: 6px;
  height: 20px;
}

.hero-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  opacity: 0.28;
  transition:
    opacity 200ms ease,
    transform 200ms ease;
}

.hero-dot.dot-0 {
  background-color: var(--accent);
}

.hero-dot.dot-1 {
  background-color: var(--info);
}

.hero-dot.dot-2 {
  background-color: var(--warn);
}

.hero-dot.dot-3 {
  background-color: var(--success);
}

.hero-dot.dot-4 {
  background-color: #14b8a6;
}

.hero-dot.is-active {
  opacity: 0.95;
}

.hero-dot.is-current {
  transform: scale(1.3);
  opacity: 1;
}

.hero-error {
  margin: 8px 0 0;
  padding: 5px 10px;
  border-radius: 8px;
  font-size: 12px;
  color: var(--danger);
  background-color: color-mix(in srgb, var(--danger) 10%, transparent);
  overflow-wrap: anywhere;
}

/* —— 三栏主网格 —— */

.home-grid {
  display: grid;
  grid-template-columns: minmax(0, 2fr) minmax(0, 1fr) minmax(0, 1fr);
  gap: 16px;
  align-items: stretch;
}

.home-card {
  padding: 16px 16px 16px;
  min-width: 0;
}

.home-middle {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
}

.card-head {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 12px;
}

.card-title {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
  color: var(--ink);
}

.sample-badge {
  flex: none;
  padding: 1px 7px;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--warn) 34%, transparent);
  background-color: color-mix(in srgb, var(--warn) 10%, transparent);
  font-size: 10px;
  font-weight: 500;
  line-height: 1.6;
  color: var(--warn);
  white-space: nowrap;
}

.sample-badge.is-live {
  border-color: color-mix(in srgb, var(--success) 36%, transparent);
  background-color: color-mix(in srgb, var(--success) 12%, transparent);
  color: var(--success);
}

.home-data-note {
  display: flex;
  align-items: flex-start;
  gap: 5px;
  margin: -4px 0 10px;
  font-size: 11px;
  line-height: 1.5;
  color: var(--muted);
  overflow-wrap: anywhere;
}

.home-data-note > svg {
  flex: none;
  margin-top: 2px;
  color: var(--info);
}

.recent-empty,
.fav-empty {
  margin: 0;
  padding: 22px 8px;
  font-size: 12px;
  line-height: 1.6;
  text-align: center;
  color: var(--muted);
}

.card-link {
  display: inline-flex;
  align-items: center;
  gap: 1px;
  margin-left: auto;
  font-size: 12px;
  font-weight: 500;
  color: var(--accent-ink);
  text-decoration: none;
}

.card-link:hover {
  text-decoration: underline;
}

/* —— 近期战绩 —— */

.recent-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.recent-row {
  position: relative;
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto auto auto auto;
  align-items: center;
  gap: 10px;
  padding: 8px 8px 8px 13px;
  border-radius: 12px;
  border: 1px solid var(--line);
  background-color: color-mix(in srgb, var(--surface-strong) 82%, transparent);
  color: var(--ink);
  text-decoration: none;
  transition:
    border-color 150ms ease,
    transform 150ms ease,
    background-color 150ms ease;
}

.recent-row::before {
  content: '';
  position: absolute;
  left: 0;
  top: 9px;
  bottom: 9px;
  width: 3px;
  border-radius: 0 3px 3px 0;
}

.recent-row.is-win::before {
  background-color: var(--success);
}

.recent-row.is-loss::before {
  background-color: var(--danger);
}

.recent-row.is-remake::before {
  background-color: var(--track);
}

.recent-row:hover {
  border-color: color-mix(in srgb, var(--accent) 50%, var(--line));
  background-color: var(--surface-strong);
  transform: translateX(2px);
}

.recent-result {
  display: flex;
  flex-direction: column;
  min-width: 44px;
}

.recent-outcome {
  font-size: 14px;
  font-weight: 700;
  line-height: 1.35;
}

.is-win .recent-outcome {
  color: var(--success);
}

.is-loss .recent-outcome {
  color: var(--danger);
}

.is-remake .recent-outcome {
  color: var(--muted);
}

.recent-duration {
  font-family: var(--font-num);
  font-size: 11px;
  color: var(--muted);
  font-variant-numeric: tabular-nums;
}

.recent-champ {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.recent-champ-img {
  flex: none;
  width: 34px;
  height: 34px;
  border-radius: 50%;
  border: 1.5px solid var(--surface-strong);
  background-color: var(--surface-strong);
  object-fit: cover;
  box-shadow: 0 2px 8px -4px rgb(var(--shadow-rgb) / 0.35);
}

.recent-champ-placeholder {
  display: grid;
  place-items: center;
  flex: none;
  width: 34px;
  height: 34px;
  border-radius: 50%;
  border: 1.5px solid var(--line);
  background-color: color-mix(in srgb, var(--surface-strong) 80%, transparent);
  color: var(--muted);
}

.recent-champ-name {
  font-size: 13px;
  font-weight: 600;
  color: var(--ink);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.recent-kda {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  white-space: nowrap;
}

.recent-kda-value {
  font-family: var(--font-num);
  font-size: 13px;
  font-weight: 600;
  color: var(--ink);
  font-variant-numeric: tabular-nums;
}

.recent-kda-sub {
  font-family: var(--font-num);
  font-size: 10px;
  color: var(--muted);
}

.recent-items {
  display: grid;
  grid-template-columns: repeat(3, 20px);
  gap: 3px;
}

.recent-item {
  display: grid;
  place-items: center;
  width: 20px;
  height: 20px;
  border-radius: 5px;
  border: 1px solid var(--line);
  background-color: var(--surface-strong);
  overflow: hidden;
}

.recent-item.is-empty {
  border-style: dashed;
  background-color: color-mix(in srgb, var(--bg) 65%, transparent);
}

.recent-item img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.mvp-pill {
  padding: 2px 7px;
  border-radius: 999px;
  background-color: var(--gold-soft);
  border: 1px solid color-mix(in srgb, var(--warn) 30%, transparent);
  font-family: var(--font-num);
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.04em;
  color: var(--warn);
}

.recent-chevron {
  color: var(--muted);
}

/* —— 常用英雄 —— */

.fav-list {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 6px;
  margin: 2px 0 0;
  padding: 0;
  list-style: none;
}

.fav-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1px;
  min-width: 0;
}

.fav-avatar {
  width: 52px;
  height: 52px;
  margin-bottom: 4px;
  border-radius: 50%;
  border: 2px solid color-mix(in srgb, var(--accent) 30%, var(--surface-strong));
  background-color: var(--surface-strong);
  object-fit: cover;
  box-shadow: 0 5px 12px -7px rgb(var(--shadow-rgb) / 0.4);
}

.fav-avatar-placeholder {
  display: grid;
  place-items: center;
  border-color: var(--line);
  color: var(--muted);
}

.fav-name {
  font-size: 12px;
  font-weight: 600;
  color: var(--ink);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 100%;
}

.fav-rate {
  font-family: var(--font-num);
  font-size: 13px;
  font-weight: 600;
  color: var(--accent-ink);
}

.fav-label {
  font-size: 10px;
  color: var(--muted);
}

/* —— 智能自动化 —— */

.auto-list {
  display: flex;
  flex-direction: column;
  margin: 0;
  padding: 0;
  list-style: none;
}

.auto-row {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 10px 0;
}

.auto-row + .auto-row {
  border-top: 1px solid var(--line);
}

.auto-icon {
  display: grid;
  place-items: center;
  flex: none;
  width: 32px;
  height: 32px;
  border-radius: 10px;
  color: var(--accent-ink);
  background-color: color-mix(in srgb, var(--accent) 12%, transparent);
}

.auto-icon.is-green {
  color: var(--success);
  background-color: color-mix(in srgb, var(--success) 12%, transparent);
}

.auto-icon.is-blue {
  color: var(--info);
  background-color: color-mix(in srgb, var(--info) 12%, transparent);
}

.auto-icon.is-amber {
  color: var(--warn);
  background-color: color-mix(in srgb, var(--warn) 12%, transparent);
}

.auto-text {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-width: 0;
}

.auto-title {
  font-size: 13px;
  font-weight: 600;
  line-height: 1.4;
  color: var(--ink);
}

.auto-desc {
  font-size: 11px;
  line-height: 1.45;
  color: var(--muted);
}

.auto-note {
  display: flex;
  align-items: flex-start;
  gap: 5px;
  margin: 8px 0 0;
  padding-top: 8px;
  border-top: 1px solid var(--line);
  font-size: 11px;
  line-height: 1.5;
  color: var(--muted);
}

.auto-note.is-error {
  color: var(--danger);
}

.auto-note > svg {
  flex: none;
  margin-top: 1px;
}

@media (max-width: 1080px) {
  .home-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .recent-card {
    grid-column: 1 / -1;
  }
}

@media (max-width: 860px) {
  .hero-content {
    max-width: 100%;
  }

  .hero-mascot {
    opacity: 0.28;
    max-width: 60%;
  }

  .hero-info {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 640px) {
  .home-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .recent-items {
    display: none;
  }
}
</style>
