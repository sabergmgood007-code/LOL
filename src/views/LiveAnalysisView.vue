<script setup lang="ts">
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { storeToRefs } from 'pinia'

import TrendChart from '@/components/charts/TrendChart.vue'
import AppIcon from '@/components/icons/AppIcon.vue'
import PageHeader from '@/components/layout/PageHeader.vue'
import ToggleSwitch from '@/components/ui/ToggleSwitch.vue'
import { useChartColors } from '@/composables/useChartColors'
import { useLiveSnapshot } from '@/composables/useLiveSnapshot'
import { championSquareUrl, handleImageError, spellIconUrl } from '@/lib/assets'
import {
  DEMO_BLUE_TEAM,
  DEMO_LIVE,
  DEMO_RED_TEAM,
  localChampionName,
  spellName,
  type DemoLivePlayer,
} from '@/lib/demo'
import {
  buildEarlyPower,
  computeLaneWinProb,
  formatClock,
  type CombatantStats,
} from '@/lib/stats'
import { useClientStore } from '@/stores/client'
import type { PlayerSnapshot, Side } from '@/types/ipc'

const clientStore = useClientStore()
const { phaseText } = storeToRefs(clientStore)
const { snapshot, error, loading, inGame, refresh } = useLiveSnapshot()

const colors = useChartColors()
const teamColors = computed(() => [colors.value.teamBlue, colors.value.teamRed])

// —— 真实局内数据 → 视图模型 ——

interface AnalysisPlayer {
  id: string
  side: Side
  alias: string
  championName: string
  summonerName: string
  rankText: string
  winRateText: string | null
  statusText: string
  statusTone: 'good' | 'warn' | 'bad'
  kills: number
  deaths: number
  assists: number
  creepScore: number
  kda: number
}

function demoToVM(player: DemoLivePlayer): AnalysisPlayer {
  return {
    id: player.id,
    side: player.side,
    alias: player.alias,
    championName: player.championName,
    summonerName: player.summonerName,
    rankText: player.rankText,
    winRateText: `${player.winRate.toFixed(1)}%`,
    statusText: player.statusText,
    statusTone: player.statusTone,
    kills: player.kills,
    deaths: player.deaths,
    assists: player.assists,
    creepScore: player.creepScore,
    kda: player.kda,
  }
}

function realToVM(player: PlayerSnapshot, index: number): AnalysisPlayer {
  const dead = player.isDead
  return {
    id: `${player.side}-${player.summonerName}-${index}`,
    side: player.side,
    alias: player.championName,
    championName: localChampionName(player.championName),
    summonerName: player.summonerName,
    rankText: `补刀 ${player.creepScore} · 视野 ${player.wardScore}`,
    winRateText: null,
    statusText: dead
      ? player.respawnsInSecs !== null
        ? `复活中 ${player.respawnsInSecs}s`
        : '已阵亡'
      : '存活',
    statusTone: dead ? 'bad' : 'good',
    kills: player.kills,
    deaths: player.deaths,
    assists: player.assists,
    creepScore: player.creepScore,
    kda: player.kda,
  }
}

const DEMO_BLUE_VM = DEMO_BLUE_TEAM.map(demoToVM)
const DEMO_RED_VM = DEMO_RED_TEAM.map(demoToVM)

// —— 双模式：真实局内优先 / 未开局示例预览 / 仅等待态 ——

const previewEnabled = ref(true)

const mode = computed<'real' | 'preview' | 'waiting'>(() => {
  if (inGame.value) return 'real'
  return previewEnabled.value ? 'preview' : 'waiting'
})

const realPlayers = computed<AnalysisPlayer[]>(() => {
  if (mode.value !== 'real' || !snapshot.value) return []
  return snapshot.value.players.map(realToVM)
})

const bluePlayers = computed<AnalysisPlayer[]>(() => {
  if (mode.value === 'real') return realPlayers.value.filter((player) => player.side === 'blue')
  if (mode.value === 'preview') return DEMO_BLUE_VM
  return []
})

const redPlayers = computed<AnalysisPlayer[]>(() => {
  if (mode.value === 'real') return realPlayers.value.filter((player) => player.side === 'red')
  if (mode.value === 'preview') return DEMO_RED_VM
  return []
})

const selectedBlueIndex = ref(0)
const selectedRedIndex = ref(0)

const selectedBlue = computed<AnalysisPlayer | null>(
  () => bluePlayers.value[selectedBlueIndex.value] ?? bluePlayers.value[0] ?? null,
)
const selectedRed = computed<AnalysisPlayer | null>(
  () => redPlayers.value[selectedRedIndex.value] ?? redPlayers.value[0] ?? null,
)

function selectBlue(index: number) {
  selectedBlueIndex.value = index
}

function selectRed(index: number) {
  selectedRedIndex.value = index
}

watch(mode, () => {
  selectedBlueIndex.value = 0
  selectedRedIndex.value = 0
})

watch([bluePlayers, redPlayers], ([blue, red]) => {
  if (selectedBlueIndex.value >= blue.length) selectedBlueIndex.value = 0
  if (selectedRedIndex.value >= red.length) selectedRedIndex.value = 0
})

// —— 对局横幅 ——

const gameTimeSecs = computed(() => {
  if (mode.value === 'real') return snapshot.value?.gameTimeSecs ?? 0
  return DEMO_LIVE.gameTimeSecs
})

const bannerTitle = computed(() => {
  if (mode.value === 'real') {
    const current = snapshot.value
    return current ? `当前对局：${current.mapName} · ${current.gameMode}` : '当前对局：正在读取局内数据…'
  }
  return `当前对局：${DEMO_LIVE.region} · ${DEMO_LIVE.gameMode}`
})

const bannerStatusText = computed(() => {
  const clock = formatClock(gameTimeSecs.value)
  if (mode.value === 'real') return `对局进行中 · 游戏时间 ${clock}`
  return `示例对局预览 · 游戏时间 ${clock}`
})

// —— 对位分析 ——

const SKILL_PRIORITY = ['Q', 'W', 'E'] as const

function toCombatant(player: AnalysisPlayer): CombatantStats {
  return {
    kills: player.kills,
    deaths: player.deaths,
    assists: player.assists,
    creepScore: player.creepScore,
    kda: player.kda,
  }
}

const laneWinProb = computed(() => {
  const blue = selectedBlue.value
  const red = selectedRed.value
  if (!blue || !red) return 50
  return computeLaneWinProb(toCombatant(blue), toCombatant(red))
})

const earlyPower = computed(() => {
  const blue = selectedBlue.value
  const red = selectedRed.value
  if (!blue || !red) return { labels: [] as string[], blue: [] as number[], red: [] as number[] }
  return buildEarlyPower(toCombatant(blue), toCombatant(red))
})

const earlyPowerSeries = computed(() => [
  { name: selectedBlue.value?.championName ?? '蓝色方', values: earlyPower.value.blue },
  { name: selectedRed.value?.championName ?? '红色方', values: earlyPower.value.red },
])

// —— 敌人召唤师技能计时：真实 1 秒倒计时，再次点击重置，卸载时清理 ——

type TimerKey = 'flash' | 'other'
const TIMER_KEYS: readonly TimerKey[] = ['flash', 'other']
const TIMER_DURATIONS: Record<TimerKey, number> = { flash: 300, other: 180 }

const timerState = reactive<Record<TimerKey, { running: boolean; remaining: number }>>({
  flash: { running: false, remaining: TIMER_DURATIONS.flash },
  other: { running: false, remaining: TIMER_DURATIONS.other },
})

let ticker: ReturnType<typeof setInterval> | null = null

function stopTicker() {
  if (ticker !== null) {
    clearInterval(ticker)
    ticker = null
  }
}

function resetAllTimers() {
  stopTicker()
  for (const key of TIMER_KEYS) {
    timerState[key].running = false
    timerState[key].remaining = TIMER_DURATIONS[key]
  }
}

function toggleTimer(key: TimerKey) {
  const timer = timerState[key]
  if (timer.running) {
    // 再次点击：重置为冷却初始时间并停止该计时
    timer.running = false
    timer.remaining = TIMER_DURATIONS[key]
    if (!TIMER_KEYS.some((item) => timerState[item].running)) stopTicker()
    return
  }

  timer.remaining = TIMER_DURATIONS[key]
  timer.running = true

  if (ticker === null) {
    ticker = setInterval(() => {
      let anyRunning = false
      for (const item of TIMER_KEYS) {
        const current = timerState[item]
        if (!current.running) continue
        current.remaining = Math.max(0, current.remaining - 1)
        if (current.remaining <= 0) {
          current.running = false
        } else {
          anyRunning = true
        }
      }
      if (!anyRunning) stopTicker()
    }, 1000)
  }
}

// 切换对位对象时重置计时，避免把上一位敌人的冷却带到下一位身上
watch(
  [() => selectedBlue.value?.id, () => selectedRed.value?.id],
  () => resetAllTimers(),
)

onBeforeUnmount(() => stopTicker())
</script>

<template>
  <div class="live">
    <PageHeader
      eyebrow="对局分析"
      title="对局分析"
      description="真实对局进行中每 5 秒读取一次双方 10 人数据；未开局时可以先预览示例对局布局。"
    />

    <!-- 未在对局中：示例预览开关 -->
    <section v-if="!inGame" class="panel preview-bar" aria-label="示例预览提示">
      <span class="preview-text">
        <AppIcon name="info" :size="15" />
        <span>
          当前未检测到进行中的对局 · 正在展示示例对局布局，进入对局后将自动切换真实数据。
          <span class="preview-phase">客户端阶段：{{ phaseText }}</span>
        </span>
      </span>
      <ToggleSwitch v-model="previewEnabled" label="示例预览" />
    </section>

    <!-- 仅等待态 -->
    <section v-if="mode === 'waiting'" class="panel live-waiting" role="status">
      <span class="waiting-icon">
        <AppIcon name="crosshair" :size="24" />
      </span>
      <h2 class="waiting-title">等待进入对局…</h2>
      <p class="waiting-text">
        客户端当前阶段：{{ phaseText }}。进入对局后，本页会自动切换为真实双方 10 人数据并每 5 秒刷新。
      </p>
      <button type="button" class="ghost-button" @click="previewEnabled = true">
        <AppIcon name="sparkles" :size="15" />
        <span>重新打开示例预览</span>
      </button>
    </section>

    <!-- 真实局内：首次加载 / 首次失败 -->
    <template v-else-if="mode === 'real' && !snapshot">
      <section v-if="error && !loading" class="panel live-waiting is-error" role="alert">
        <span class="waiting-icon">
          <AppIcon name="alert" :size="24" />
        </span>
        <h2 class="waiting-title">读取局内数据失败</h2>
        <p class="waiting-text">{{ error.message }}（{{ error.code }}）</p>
        <button type="button" class="ghost-button" :disabled="loading" @click="refresh">
          <AppIcon name="refresh" :size="15" />
          <span>重试</span>
        </button>
      </section>
      <section v-else class="panel live-waiting" aria-busy="true" role="status">
        <span class="waiting-icon is-spinning">
          <AppIcon name="refresh" :size="24" />
        </span>
        <h2 class="waiting-title">正在读取局内数据…</h2>
        <p class="waiting-text">对局刚开始时 Live Client 接口可能稍晚就绪，会自动重试。</p>
      </section>
    </template>

    <!-- 完整三栏布局：真实快照 或 示例预览 -->
    <template v-else>
      <p v-if="mode === 'real' && error && snapshot" class="live-alert" role="alert">
        <AppIcon name="alert" :size="15" />
        <span>局内数据刷新失败：{{ error.message }}（{{ error.code }}），当前显示的是上一帧数据。</span>
        <button type="button" class="live-alert-retry" :disabled="loading" @click="refresh">
          重试
        </button>
      </p>

      <!-- 顶部对局横幅 -->
      <section class="panel live-banner" aria-label="对局信息">
        <div class="banner-title">
          <span class="banner-icon">
            <AppIcon name="pulse" :size="17" />
          </span>
          <h2>{{ bannerTitle }}</h2>
          <span v-if="mode === 'preview'" class="sample-badge">示例数据</span>
        </div>
        <div class="status-pill" :class="{ 'is-preview': mode === 'preview' }">
          <span class="status-dot" />
          <span>{{ bannerStatusText }}</span>
        </div>
      </section>

      <!-- 三栏对位区 -->
      <div class="live-board">
        <!-- 蓝色方 -->
        <section class="team-column" aria-label="蓝色方">
          <h3 class="team-header is-blue">蓝色方</h3>
          <ul v-if="bluePlayers.length > 0" class="team-list">
            <li v-for="(player, index) in bluePlayers" :key="player.id">
              <button
                type="button"
                class="player-card panel"
                :class="{ 'is-selected': selectedBlue?.id === player.id }"
                :aria-pressed="selectedBlue?.id === player.id"
                @click="selectBlue(index)"
              >
                <img
                  class="player-avatar is-blue"
                  :src="championSquareUrl(player.alias)"
                  :alt="player.championName"
                  width="42"
                  height="42"
                  loading="lazy"
                />
                <span class="player-main">
                  <span class="player-name">{{ player.championName }}</span>
                  <span class="player-summoner">{{ player.summonerName }}</span>
                  <span class="player-tags">
                    <span class="player-rank">{{ player.rankText }}</span>
                    <span v-if="player.winRateText" class="player-winrate">
                      胜率 {{ player.winRateText }}
                    </span>
                    <span class="player-status" :class="`is-${player.statusTone}`">
                      <AppIcon
                        :name="player.statusTone === 'good' ? 'check' : 'alert'"
                        :size="11"
                      />
                      {{ player.statusText }}
                    </span>
                  </span>
                </span>
                <span class="player-kda">
                  <span class="player-kda-value">
                    {{ player.kills }} / {{ player.deaths }} / {{ player.assists }}
                  </span>
                  <span class="player-kda-sub">KDA {{ player.kda.toFixed(2) }}</span>
                </span>
              </button>
            </li>
          </ul>
          <p v-else class="panel team-empty">暂无蓝色方队员数据</p>
        </section>

        <!-- 中央对位分析 -->
        <section class="panel lane-card" aria-label="对位分析">
          <header class="lane-head">
            <h3 class="lane-title">对位分析</h3>
            <span class="lane-hint">点击两侧队员切换对位</span>
          </header>

          <template v-if="selectedBlue && selectedRed">
            <div class="lane-versus">
              <div class="lane-fighter">
                <img
                  class="lane-avatar is-blue"
                  :src="championSquareUrl(selectedBlue.alias)"
                  :alt="selectedBlue.championName"
                  width="68"
                  height="68"
                />
                <span class="lane-fighter-name">{{ selectedBlue.championName }}</span>
                <span class="lane-fighter-sub">{{ selectedBlue.summonerName }}</span>
              </div>
              <span class="lane-vs">VS</span>
              <div class="lane-fighter">
                <img
                  class="lane-avatar is-red"
                  :src="championSquareUrl(selectedRed.alias)"
                  :alt="selectedRed.championName"
                  width="68"
                  height="68"
                />
                <span class="lane-fighter-name">{{ selectedRed.championName }}</span>
                <span class="lane-fighter-sub">{{ selectedRed.summonerName }}</span>
              </div>
            </div>

            <div class="lane-block">
              <div class="prob-head">
                <span class="lane-block-title">胜率概率</span>
                <span class="prob-value">{{ laneWinProb.toFixed(1) }}%</span>
              </div>
              <div
                class="prob-bar"
                role="progressbar"
                aria-valuemin="0"
                aria-valuemax="100"
                :aria-valuenow="laneWinProb"
                :aria-label="`${selectedBlue.championName} 对位胜率概率`"
              >
                <span class="prob-bar-fill" :style="{ width: `${laneWinProb}%` }" />
              </div>
              <p class="lane-caption">
                按双方 KDA、补刀与击杀参与度估算 · {{ mode === 'preview' ? '示例' : '实时估算' }}
              </p>
            </div>

            <div class="lane-block">
              <h4 class="lane-block-title">早期战力对比</h4>
              <TrendChart
                :labels="earlyPower.labels"
                :series="earlyPowerSeries"
                :series-colors="teamColors"
                :height="132"
                :decimals="0"
              />
            </div>

            <div class="lane-block">
              <h4 class="lane-block-title">技能优先推荐</h4>
              <div class="skill-priority">
                <template v-for="(skill, index) in SKILL_PRIORITY" :key="skill">
                  <span class="lane-skill" :class="{ 'is-main': index === 0 }">{{ skill }}</span>
                  <AppIcon
                    v-if="index < SKILL_PRIORITY.length - 1"
                    name="chevronRight"
                    :size="14"
                    class="lane-skill-arrow"
                  />
                </template>
              </div>
              <p class="lane-caption">主升 Q · 副升 W · 3 级点 E（示例推荐）</p>
            </div>

            <div class="lane-block timers-block">
              <div class="timers-head">
                <h4 class="lane-block-title">敌人召唤师技能计时</h4>
                <span class="lane-caption">点击开始 · 再点重置</span>
              </div>
              <div class="timer-row">
                <button
                  type="button"
                  class="timer-button"
                  :class="{
                    'is-running': timerState.flash.running,
                    'is-finished': !timerState.flash.running && timerState.flash.remaining === 0,
                  }"
                  :aria-pressed="timerState.flash.running"
                  :aria-label="`闪现计时 ${formatClock(timerState.flash.remaining)}，点击${timerState.flash.running ? '重置' : '开始'}`"
                  :title="`闪现 · ${spellName('SummonerFlash')}`"
                  @click="toggleTimer('flash')"
                >
                  <img
                    :src="spellIconUrl('SummonerFlash')"
                    :alt="spellName('SummonerFlash')"
                    width="26"
                    height="26"
                    @error="handleImageError($event)"
                  />
                  <span class="timer-time">{{ formatClock(timerState.flash.remaining) }}</span>
                </button>
                <button
                  type="button"
                  class="timer-button"
                  :class="{
                    'is-running': timerState.other.running,
                    'is-finished': !timerState.other.running && timerState.other.remaining === 0,
                  }"
                  :aria-pressed="timerState.other.running"
                  :aria-label="`点燃或传送计时 ${formatClock(timerState.other.remaining)}，点击${timerState.other.running ? '重置' : '开始'}`"
                  title="点燃 / 传送"
                  @click="toggleTimer('other')"
                >
                  <img
                    :src="spellIconUrl('SummonerDot')"
                    :alt="spellName('SummonerDot')"
                    width="26"
                    height="26"
                    @error="handleImageError($event)"
                  />
                  <span class="timer-time">{{ formatClock(timerState.other.remaining) }}</span>
                </button>
              </div>
            </div>
          </template>
          <p v-else class="lane-empty">等待双方队员数据…</p>
        </section>

        <!-- 红色方 -->
        <section class="team-column" aria-label="红色方">
          <h3 class="team-header is-red">红色方</h3>
          <ul v-if="redPlayers.length > 0" class="team-list">
            <li v-for="(player, index) in redPlayers" :key="player.id">
              <button
                type="button"
                class="player-card panel"
                :class="{ 'is-selected': selectedRed?.id === player.id }"
                :aria-pressed="selectedRed?.id === player.id"
                @click="selectRed(index)"
              >
                <img
                  class="player-avatar is-red"
                  :src="championSquareUrl(player.alias)"
                  :alt="player.championName"
                  width="42"
                  height="42"
                  loading="lazy"
                />
                <span class="player-main">
                  <span class="player-name">{{ player.championName }}</span>
                  <span class="player-summoner">{{ player.summonerName }}</span>
                  <span class="player-tags">
                    <span class="player-rank">{{ player.rankText }}</span>
                    <span v-if="player.winRateText" class="player-winrate">
                      胜率 {{ player.winRateText }}
                    </span>
                    <span class="player-status" :class="`is-${player.statusTone}`">
                      <AppIcon
                        :name="player.statusTone === 'bad' ? 'alert' : player.statusTone === 'warn' ? 'alert' : 'check'"
                        :size="11"
                      />
                      {{ player.statusText }}
                    </span>
                  </span>
                </span>
                <span class="player-kda">
                  <span class="player-kda-value">
                    {{ player.kills }} / {{ player.deaths }} / {{ player.assists }}
                  </span>
                  <span class="player-kda-sub">KDA {{ player.kda.toFixed(2) }}</span>
                </span>
              </button>
            </li>
          </ul>
          <p v-else class="panel team-empty">暂无红色方队员数据</p>
        </section>
      </div>
    </template>
  </div>
</template>

<style scoped>
.live {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.live > :deep(.page-head) {
  margin-bottom: 2px;
}

/* —— 未开局提示条 —— */

.preview-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px 16px;
  padding: 10px 14px;
}

.preview-text {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  flex: 1;
  min-width: 0;
  font-size: 12px;
  line-height: 1.65;
  color: var(--ink);
}

.preview-text > svg {
  flex: none;
  margin-top: 2px;
  color: var(--info);
}

.preview-phase {
  margin-left: 6px;
  color: var(--muted);
}

/* —— 等待 / 加载 / 错误 —— */

.live-waiting {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 38px 24px;
  text-align: center;
}

.waiting-icon {
  display: grid;
  place-items: center;
  width: 52px;
  height: 52px;
  margin-bottom: 4px;
  border-radius: 50%;
  border: 1px solid var(--line);
  background-color: var(--surface-strong);
  color: var(--accent-ink);
}

.is-error .waiting-icon {
  color: var(--danger);
  background-color: color-mix(in srgb, var(--danger) 10%, transparent);
  border-color: color-mix(in srgb, var(--danger) 30%, transparent);
}

.waiting-icon.is-spinning {
  animation: live-spin 1.1s linear infinite;
}

@keyframes live-spin {
  to {
    transform: rotate(360deg);
  }
}

.waiting-title {
  margin: 0;
  font-size: 17px;
  font-weight: 600;
  color: var(--ink);
}

.waiting-text {
  margin: 0;
  max-width: 46ch;
  font-size: 13px;
  line-height: 1.7;
  color: var(--muted);
}

.ghost-button {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-top: 6px;
  padding: 7px 14px;
  border-radius: 10px;
  border: 1px solid var(--line);
  background-color: var(--surface-strong);
  font-size: 13px;
  font-weight: 500;
  color: var(--ink);
  cursor: pointer;
  transition:
    border-color 150ms ease,
    color 150ms ease;
}

.ghost-button:hover {
  border-color: var(--accent);
  color: var(--accent-ink);
}

.live-alert {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  padding: 9px 12px;
  border-radius: 10px;
  border: 1px solid color-mix(in srgb, var(--danger) 34%, transparent);
  background-color: color-mix(in srgb, var(--danger) 10%, transparent);
  font-size: 12px;
  color: var(--ink);
}

.live-alert > svg {
  flex: none;
  color: var(--danger);
}

.live-alert > span {
  flex: 1;
  min-width: 0;
}

.live-alert-retry {
  flex: none;
  padding: 3px 10px;
  border-radius: 8px;
  border: 1px solid color-mix(in srgb, var(--danger) 34%, transparent);
  background-color: var(--surface-strong);
  font-size: 12px;
  color: var(--ink);
  cursor: pointer;
}

/* —— 对局横幅 —— */

.live-banner {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 14px;
  padding: 12px 16px;
}

.banner-title {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.banner-icon {
  display: grid;
  place-items: center;
  flex: none;
  width: 30px;
  height: 30px;
  border-radius: 9px;
  background-color: color-mix(in srgb, var(--accent) 12%, transparent);
  color: var(--accent-ink);
}

.banner-title h2 {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
  color: var(--ink);
  overflow-wrap: anywhere;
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

.status-pill {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  flex: none;
  padding: 5px 12px;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--success) 34%, transparent);
  background-color: color-mix(in srgb, var(--success) 11%, transparent);
  font-size: 12px;
  font-weight: 500;
  color: var(--success);
  white-space: nowrap;
}

.status-pill.is-preview {
  border-color: color-mix(in srgb, var(--info) 32%, transparent);
  background-color: color-mix(in srgb, var(--info) 10%, transparent);
  color: var(--info);
}

.status-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background-color: currentColor;
  animation: status-pulse 1.8s ease-out infinite;
}

@keyframes status-pulse {
  0% {
    box-shadow: 0 0 0 0 color-mix(in srgb, currentColor 45%, transparent);
  }
  70% {
    box-shadow: 0 0 0 6px transparent;
  }
  100% {
    box-shadow: 0 0 0 0 transparent;
  }
}

/* —— 三栏对位区 —— */

.live-board {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(280px, 1.12fr) minmax(0, 1fr);
  gap: 12px;
  align-items: start;
}

.team-column {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}

.team-header {
  margin: 0;
  padding: 7px 12px;
  border-radius: 10px;
  font-size: 14px;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-align: center;
  color: #ffffff;
}

.team-header.is-blue {
  background: linear-gradient(
    135deg,
    var(--team-blue),
    color-mix(in srgb, var(--team-blue) 78%, #000000)
  );
}

.team-header.is-red {
  background: linear-gradient(
    135deg,
    var(--team-red),
    color-mix(in srgb, var(--team-red) 78%, #000000)
  );
}

.team-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.player-card {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 9px 10px;
  border-radius: 12px;
  text-align: left;
  font: inherit;
  color: var(--ink);
  cursor: pointer;
  transition:
    border-color 150ms ease,
    box-shadow 150ms ease;
}

.player-card:hover {
  border-color: color-mix(in srgb, var(--accent) 45%, var(--line));
}

.player-card.is-selected {
  border-color: var(--accent);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--accent) 20%, transparent);
}

.player-avatar {
  flex: none;
  width: 40px;
  height: 40px;
  border-radius: 50%;
  border: 2px solid var(--line);
  background-color: var(--surface-strong);
  object-fit: cover;
}

.player-avatar.is-blue {
  border-color: var(--team-blue);
}

.player-avatar.is-red {
  border-color: var(--team-red);
}

.player-main {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-width: 0;
}

.player-name {
  font-size: 13px;
  font-weight: 600;
  line-height: 1.35;
  color: var(--ink);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.player-summoner {
  font-size: 10px;
  line-height: 1.4;
  color: var(--muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.player-tags {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px 6px;
  margin-top: 1px;
}

.player-rank,
.player-winrate {
  font-size: 10px;
  color: var(--muted);
  white-space: nowrap;
}

.player-status {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  font-size: 10px;
  font-weight: 500;
  white-space: nowrap;
}

.player-status.is-good {
  color: var(--success);
}

.player-status.is-warn {
  color: var(--warn);
}

.player-status.is-bad {
  color: var(--danger);
}

.player-kda {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  flex: none;
}

.player-kda-value {
  font-family: var(--font-num);
  font-size: 13px;
  font-weight: 600;
  line-height: 1.3;
  color: var(--ink);
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

.player-kda-sub {
  font-family: var(--font-num);
  font-size: 10px;
  color: var(--muted);
  white-space: nowrap;
}

.team-empty {
  margin: 0;
  padding: 18px 12px;
  font-size: 12px;
  text-align: center;
  color: var(--muted);
}

/* —— 中央对位分析 —— */

.lane-card {
  padding: 14px 14px 16px;
  min-width: 0;
}

.lane-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 10px;
}

.lane-title {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
  color: var(--ink);
}

.lane-hint {
  font-size: 10px;
  color: var(--muted);
}

.lane-versus {
  display: flex;
  align-items: flex-start;
  justify-content: center;
  gap: 12px;
  padding: 2px 0 10px;
}

.lane-fighter {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  min-width: 0;
  max-width: 104px;
}

.lane-avatar {
  width: 64px;
  height: 64px;
  margin-bottom: 4px;
  border-radius: 50%;
  border: 2.5px solid var(--line);
  background-color: var(--surface-strong);
  object-fit: cover;
  box-shadow: 0 6px 16px -8px rgb(var(--shadow-rgb) / 0.45);
}

.lane-avatar.is-blue {
  border-color: var(--team-blue);
}

.lane-avatar.is-red {
  border-color: var(--team-red);
}

.lane-vs {
  align-self: center;
  font-family: var(--font-num);
  font-size: 14px;
  font-weight: 700;
  letter-spacing: 0.04em;
  color: var(--muted);
}

.lane-fighter-name {
  font-size: 13px;
  font-weight: 600;
  color: var(--ink);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 100%;
}

.lane-fighter-sub {
  font-size: 10px;
  color: var(--muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 100%;
}

.lane-block {
  padding-top: 10px;
  margin-top: 10px;
  border-top: 1px solid var(--line);
}

.lane-block-title {
  margin: 0;
  font-size: 12px;
  font-weight: 600;
  color: var(--ink);
}

.prob-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 6px;
}

.prob-value {
  font-family: var(--font-num);
  font-size: 16px;
  font-weight: 700;
  color: var(--accent-ink);
}

.prob-bar {
  height: 8px;
  border-radius: 999px;
  background-color: color-mix(in srgb, var(--muted) 16%, transparent);
  overflow: hidden;
}

.prob-bar-fill {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: linear-gradient(90deg, var(--team-blue), var(--accent));
  transition: width 300ms ease;
}

.lane-caption {
  margin: 5px 0 0;
  font-size: 10px;
  line-height: 1.55;
  color: var(--muted);
}

.skill-priority {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 8px;
}

.lane-skill {
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  border-radius: 10px;
  border: 1px solid var(--line);
  background-color: color-mix(in srgb, var(--surface-strong) 80%, transparent);
  font-family: var(--font-num);
  font-size: 15px;
  font-weight: 700;
  color: var(--ink);
}

.lane-skill.is-main {
  border-color: color-mix(in srgb, var(--accent) 45%, transparent);
  background-color: color-mix(in srgb, var(--accent) 14%, var(--surface-strong));
  color: var(--accent-ink);
}

.lane-skill-arrow {
  color: var(--muted);
}

.timers-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}

.timers-head .lane-caption {
  margin: 0;
}

.timer-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 8px;
}

.timer-button {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  flex: 1 1 94px;
  justify-content: center;
  padding: 6px 10px;
  border-radius: 10px;
  border: 1px solid var(--line);
  background-color: var(--surface-strong);
  font: inherit;
  cursor: pointer;
  transition:
    border-color 150ms ease,
    background-color 150ms ease,
    box-shadow 150ms ease;
}

.timer-button:hover {
  border-color: var(--accent);
}

.timer-button img {
  border-radius: 5px;
  object-fit: cover;
}

.timer-button .timer-time {
  font-family: var(--font-num);
  font-size: 14px;
  font-weight: 600;
  color: var(--ink);
  font-variant-numeric: tabular-nums;
}

.timer-button.is-running {
  border-color: var(--accent);
  background-color: color-mix(in srgb, var(--accent) 10%, var(--surface-strong));
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--accent) 18%, transparent);
}

.timer-button.is-running .timer-time {
  color: var(--accent-ink);
}

.timer-button.is-finished {
  border-color: color-mix(in srgb, var(--success) 40%, transparent);
}

.timer-button.is-finished .timer-time {
  color: var(--success);
}

.lane-empty {
  margin: 0;
  padding: 26px 8px;
  font-size: 13px;
  text-align: center;
  color: var(--muted);
}

@media (max-width: 1080px) {
  .live-board {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .lane-card {
    grid-column: 1 / -1;
    order: -1;
  }
}

@media (max-width: 640px) {
  .live-board {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
