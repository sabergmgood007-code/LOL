<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, shallowRef, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { useRouter } from 'vue-router'

import TrendChart from '@/components/charts/TrendChart.vue'
import AppIcon from '@/components/icons/AppIcon.vue'
import PageHeader from '@/components/layout/PageHeader.vue'
import ScoutPlayerCard from '@/components/live/ScoutPlayerCard.vue'
import PlayerNoteDialog from '@/components/notes/PlayerNoteDialog.vue'
import ToggleSwitch from '@/components/ui/ToggleSwitch.vue'
import { useChartColors } from '@/composables/useChartColors'
import { useLiveSnapshot } from '@/composables/useLiveSnapshot'
import {
  championSquareUrl,
  handleImageError,
  spellIconFallbackUrlById,
  spellIconUrlById,
} from '@/lib/assets'
import { DEMO_LIVE } from '@/lib/demo'
import { clientCommands, liveCommands } from '@/lib/ipc/commands'
import { toIpcError } from '@/lib/ipc/errors'
import {
  DEMO_SCOUTING,
  buildBoardPlayers,
  buildTeamBrief,
  demoMetricsOf,
  resolveChampionInfo,
  scoutingQueueLabel,
  type BoardPlayer,
  type ChampionResolver,
} from '@/lib/scouting'
import {
  buildEarlyPower,
  computeLaneWinProb,
  formatClock,
  type CombatantStats,
} from '@/lib/stats'
import { useAssetsStore } from '@/stores/assets'
import { useClientStore } from '@/stores/client'
import { useNotesStore } from '@/stores/notes'
import type { IpcError, PlayerNote, ScoutedPlayer, ScoutingSnapshot } from '@/types/ipc'

const router = useRouter()
const clientStore = useClientStore()
const assetsStore = useAssetsStore()
const notesStore = useNotesStore()
const { phase, phaseText, isConnected } = storeToRefs(clientStore)
const {
  snapshot: liveSnapshot,
  error: liveError,
  loading: liveLoading,
  inGame,
  refresh: refreshLive,
} = useLiveSnapshot()

const colors = useChartColors()
const teamColors = computed(() => [colors.value.teamBlue, colors.value.teamRed])

onMounted(() => {
  void assetsStore.loadChampions()
  void assetsStore.loadVersions()
  void notesStore.ensureLoaded()
})

// —— 十人情报（选人 / 局内）扫描 ——

const SCOUTING_PHASES: ReadonlySet<string> = new Set([
  'ChampSelect',
  'GameStart',
  'InProgress',
  'Reconnect',
])
const isScoutingPhase = computed(() => SCOUTING_PHASES.has(phase.value ?? ''))

const scouting = shallowRef<ScoutingSnapshot | null>(null)
const scoutingLoading = ref(false)
const scoutingError = shallowRef<IpcError | null>(null)

let scoutingSeq = 0
let scoutingRequest: Promise<void> | null = null

function cancelScouting() {
  scoutingSeq += 1
  scoutingRequest = null
  scoutingLoading.value = false
}

/** 并发防重：同一时刻只保留一个在途扫描请求，重复触发复用同一个 Promise */
function fetchScouting(): Promise<void> {
  if (!isConnected.value) return Promise.resolve()
  if (scoutingRequest) return scoutingRequest

  const seq = ++scoutingSeq
  scoutingLoading.value = true
  scoutingError.value = null

  let request: Promise<void> = Promise.resolve()
  const run = async () => {
    try {
      const next = await liveCommands.scouting()
      if (seq !== scoutingSeq) return
      scouting.value = next
    } catch (cause) {
      if (seq !== scoutingSeq) return
      scoutingError.value = toIpcError(cause)
    } finally {
      if (seq === scoutingSeq) {
        scoutingLoading.value = false
        if (scoutingRequest === request) scoutingRequest = null
      }
    }
  }
  request = run()
  scoutingRequest = request
  return request
}

/** 重新扫描：作废在途请求并立即重新拉取（仅在选人 / 对局阶段可用） */
function rescan() {
  if (!isConnected.value || !isScoutingPhase.value) return
  cancelScouting()
  void fetchScouting()
}

watch(
  [isConnected, phase],
  ([connected, current], previous) => {
    if (!connected || !SCOUTING_PHASES.has(current ?? '')) {
      cancelScouting()
      scouting.value = null
      scoutingError.value = null
      return
    }
    // 阶段推进（选人 → GameStart → 对局）时作废旧阶段的在途结果并重新扫描一次
    if (previous && previous[1] !== current) cancelScouting()
    void fetchScouting()
  },
  { immediate: true },
)

// —— 模式：真实扫描（选人 / 局内） / 扫描中 / 示例预览 / 等待 ——

const previewEnabled = ref(true)

type LiveMode = 'live' | 'champ_select' | 'scanning' | 'preview' | 'waiting'

const hasRealScouting = computed(() => {
  const snap = scouting.value
  return (
    isConnected.value &&
    !!snap &&
    ((snap.blueTeam?.length ?? 0) > 0 || (snap.redTeam?.length ?? 0) > 0)
  )
})

const mode = computed<LiveMode>(() => {
  const snap = scouting.value
  if (hasRealScouting.value && snap) {
    if (snap.stage === 'in_game' || inGame.value) return 'live'
    return 'champ_select'
  }
  if (isConnected.value && isScoutingPhase.value) return 'scanning'
  return previewEnabled.value ? 'preview' : 'waiting'
})

// —— 本地备注删除后的即时遮蔽（不必等后端重扫返回就隐藏旧快照备注） ——

const suppressedNotes = shallowRef<ReadonlySet<string>>(new Set())

const viewScouting = computed<ScoutingSnapshot | null>(() => {
  let base: ScoutingSnapshot | null = null
  if (mode.value === 'preview') base = DEMO_SCOUTING
  else if (mode.value === 'live' || mode.value === 'champ_select') base = scouting.value
  if (!base) return null
  if (suppressedNotes.value.size === 0) return base
  const strip = (player: ScoutedPlayer): ScoutedPlayer =>
    suppressedNotes.value.has(player.puuid) ? { ...player, note: null } : player
  return {
    ...base,
    blueTeam: base.blueTeam.map(strip),
    redTeam: base.redTeam.map(strip),
  }
})

const championOf: ChampionResolver = (championId) =>
  resolveChampionInfo(championId, assetsStore.champions)

const board = computed(() => {
  const snap = viewScouting.value
  if (!snap) return { blue: [] as BoardPlayer[], red: [] as BoardPlayer[] }
  return buildBoardPlayers(snap, {
    championOf,
    noteOf: (puuid) => notesStore.noteOf(puuid),
    livePlayers: mode.value === 'live' ? liveSnapshot.value?.players : null,
    demoMetricsOf: mode.value === 'preview' ? demoMetricsOf : undefined,
  })
})

const bluePlayers = computed(() => board.value.blue)
const redPlayers = computed(() => board.value.red)
const selfSide = computed<'blue' | 'red'>(() => viewScouting.value?.selfSide ?? 'blue')

const selectedBlueIndex = ref(0)
const selectedRedIndex = ref(0)

const selectedBlue = computed<BoardPlayer | null>(
  () => bluePlayers.value[selectedBlueIndex.value] ?? bluePlayers.value[0] ?? null,
)
const selectedRed = computed<BoardPlayer | null>(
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

// —— 顶部状态 / 对局横幅 ——

const scoutingMeta = computed(() => {
  const snap = scouting.value
  if (!hasRealScouting.value || !snap) return ''
  const total = snap.blueTeam.length + snap.redTeam.length
  const elapsed = Number.isFinite(snap.computedInMs) ? ` · 耗时 ${Math.round(snap.computedInMs)}ms` : ''
  return `已扫描 ${total} 人${elapsed}`
})

const queueLabel = computed(() => {
  const snap = viewScouting.value
  if (!snap) return ''
  return scoutingQueueLabel(snap.queueId, snap.gameMode)
})

const controlTitle = computed(() => {
  switch (mode.value) {
    case 'live':
      return '对局进行中 · 实时数据每 5 秒刷新'
    case 'champ_select':
      return '选人阶段 · 双方十人情报已就绪'
    case 'scanning':
      return scoutingLoading.value ? '正在扫描双方十人情报…' : '等待扫描双方十人情报'
    case 'preview':
      return '示例数据预览 · 未检测到选人或进行中的对局'
    default:
      return '等待进入选人 / 对局…'
  }
})

const controlSub = computed(() => {
  const parts = [`客户端阶段：${phaseText.value}`]
  if (mode.value === 'champ_select' || mode.value === 'live') {
    parts.push('数据来源：客户端十人情报扫描')
  } else if (mode.value === 'scanning') {
    parts.push('正在读取双方段位、近期战绩、开黑关系与本地备注')
  } else if (mode.value === 'preview') {
    parts.push(
      isConnected.value
        ? '当前不在选人 / 对局阶段，先展示示例数据'
        : '未连接桌面客户端，先展示示例数据',
    )
  } else {
    parts.push('进入选人阶段或对局后自动切换真实数据')
  }
  return parts.join(' · ')
})

const scanningTitle = computed(() => {
  if (scoutingLoading.value) return '正在扫描双方十人情报…'
  if (scoutingError.value) return '十人情报扫描失败'
  if (!scouting.value) return '等待扫描双方十人情报'
  return '暂未获取到双方十人名单'
})

const scanningText = computed(() => {
  if (scoutingLoading.value) {
    return '正在并发读取双方 10 位玩家的段位、近期战绩、英雄偏好与开黑分组，请稍候…'
  }
  if (scoutingError.value) {
    return `${scoutingError.value.message}（${scoutingError.value.code}）`
  }
  if (scouting.value) {
    return '当前阶段可能尚未完成英雄选择或对局尚未开始，可点击「重新扫描」再试。'
  }
  return '进入选人阶段或对局后会自动扫描双方十人情报。'
})

const gameTimeSecs = computed(() => {
  if (mode.value === 'live') return liveSnapshot.value?.gameTimeSecs ?? 0
  return DEMO_LIVE.gameTimeSecs
})

const bannerTitle = computed(() => {
  if (mode.value === 'live') {
    const current = liveSnapshot.value
    return current
      ? `当前对局：${current.mapName} · ${current.gameMode}`
      : '当前对局：正在读取局内实时数据…'
  }
  if (mode.value === 'champ_select') {
    return `${queueLabel.value ? `${queueLabel.value} · ` : ''}选人阶段`
  }
  return `示例对局：${DEMO_LIVE.region} · ${DEMO_LIVE.gameMode}`
})

const bannerStatusText = computed(() => {
  if (mode.value === 'live') {
    return `对局进行中 · 游戏时间 ${formatClock(gameTimeSecs.value)}`
  }
  if (mode.value === 'champ_select') return '选人阶段 · 情报已就绪'
  return `示例对局预览 · 游戏时间 ${formatClock(gameTimeSecs.value)}`
})

// —— 队友简报发送到选人聊天室 ——

const briefText = computed(() => {
  if (mode.value !== 'champ_select' && mode.value !== 'preview') return ''
  const snap = viewScouting.value
  if (!snap) return ''
  return buildTeamBrief(snap, championOf, (puuid) => notesStore.noteOf(puuid))
})

const canSendBrief = computed(() => isConnected.value && briefText.value !== '')

const briefConfirming = ref(false)
const briefSending = ref(false)
const briefResult = ref<{ tone: 'ok' | 'error'; text: string } | null>(null)
const briefExpanded = ref(false)

watch(
  mode,
  (nextMode) => {
    // 真正进入选人阶段时自动展开简报条；示例预览默认折叠，让蓝红十人卡片优先落在首屏
    briefExpanded.value = nextMode === 'champ_select'
  },
  { immediate: true },
)

watch(briefText, () => {
  briefConfirming.value = false
  briefResult.value = null
})

watch(mode, () => {
  briefConfirming.value = false
  briefResult.value = null
})

function requestSendBrief() {
  if (!canSendBrief.value || briefSending.value) return
  briefResult.value = null
  if (!briefConfirming.value) {
    briefConfirming.value = true
    return
  }
  void sendBrief()
}

function cancelSendBrief() {
  if (briefSending.value) return
  briefConfirming.value = false
}

async function sendBrief() {
  if (!canSendBrief.value || briefSending.value) return
  briefSending.value = true
  briefConfirming.value = false
  const text = briefText.value
  try {
    await clientCommands.sendChampSelectMessage(text)
    briefResult.value = { tone: 'ok', text: `已发送到选人聊天室：${text}` }
  } catch (cause) {
    briefResult.value = { tone: 'error', text: `发送失败：${toIpcError(cause).message}` }
  } finally {
    briefSending.value = false
  }
}

// —— 本地备注弹窗 ——

const noteTarget = ref<{ puuid: string; name: string; note: PlayerNote | null } | null>(null)

function openNote(player: BoardPlayer) {
  if (!player.puuid) return
  noteTarget.value = {
    puuid: player.puuid,
    name: player.summonerName,
    note: player.noteView.note,
  }
}

function unSuppressNote(puuid: string) {
  if (!suppressedNotes.value.has(puuid)) return
  const next = new Set(suppressedNotes.value)
  next.delete(puuid)
  suppressedNotes.value = next
}

function handleNoteSaved(note: PlayerNote) {
  unSuppressNote(note.puuid)
  if (isConnected.value && isScoutingPhase.value) rescan()
}

function handleNoteDeleted(puuid: string) {
  const next = new Set(suppressedNotes.value)
  next.add(puuid)
  suppressedNotes.value = next
  if (isConnected.value && isScoutingPhase.value) rescan()
}

// —— 对位分析与计时器 ——

const SKILL_PRIORITY = ['Q', 'W', 'E'] as const

function toCombatant(player: BoardPlayer): CombatantStats {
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

const laneCaption = computed(() => {
  if (mode.value === 'champ_select') {
    return '选人阶段按双方近期 KDA 估算；开局后切换为实时 K/D/A 与补刀'
  }
  return `按双方 K/D/A、补刀与击杀参与度估算 · ${mode.value === 'preview' ? '示例' : '实时'}`
})

const earlyCaption = computed(() => {
  if (mode.value === 'champ_select') return '选人阶段暂无局内数据，按双方近期 KDA 粗略估算'
  if (mode.value === 'preview') return '按示例对局数据估算'
  return '按当前局内 K/D/A 与补刀实时估算'
})

type TimerKey = 'flash' | 'ignite' | 'teleport'

interface SpellTimer {
  key: TimerKey
  spellId: number
  label: string
  title: string
  duration: number
}

const TIMER_DURATIONS: Record<TimerKey, number> = {
  flash: 300,
  ignite: 180,
  teleport: 360,
}

const TIMER_KEYS: readonly TimerKey[] = ['flash', 'ignite', 'teleport']

const TIMERS: readonly SpellTimer[] = [
  { key: 'flash', spellId: 4, label: '闪现', title: '闪现 · 冷却 300 秒', duration: 300 },
  {
    key: 'ignite',
    spellId: 14,
    label: '点燃',
    title: '点燃（引燃）· 冷却 180 秒',
    duration: 180,
  },
  { key: 'teleport', spellId: 12, label: '传送', title: '传送 · 冷却 360 秒', duration: 360 },
]

const timerState = reactive<Record<TimerKey, { running: boolean; remaining: number }>>({
  flash: { running: false, remaining: TIMER_DURATIONS.flash },
  ignite: { running: false, remaining: TIMER_DURATIONS.ignite },
  teleport: { running: false, remaining: TIMER_DURATIONS.teleport },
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

function timerIconUrl(spellId: number): string {
  return spellIconUrlById(spellId, assetsStore.championVersion)
}

function timerFallbackUrl(spellId: number): string {
  return spellIconFallbackUrlById(spellId)
}

function inspectPlayer(player: BoardPlayer) {
  if (!player.puuid) return
  void router.push({ name: 'matches', query: { puuid: player.puuid } })
}

// 切换对位对象时重置计时，避免把上一位敌人的冷却带到下一位身上
watch(
  [() => selectedBlue.value?.id, () => selectedRed.value?.id],
  () => resetAllTimers(),
)

onBeforeUnmount(() => {
  stopTicker()
  cancelScouting()
})
</script>

<template>
  <div class="live">
    <PageHeader
      eyebrow="对局分析"
      title="对局分析"
      description="选人阶段扫描双方十人段位、胜率、开黑分组与本地备注预警；对局进行中每 5 秒刷新实时 K/D/A、补刀与游戏时间。"
    />

    <!-- 顶部状态与扫描控制 -->
    <section class="panel control-bar" aria-label="对局分析状态">
      <div class="control-status">
        <span class="control-icon" :class="`is-${mode}`">
          <AppIcon
            :name="
              mode === 'live'
                ? 'pulse'
                : mode === 'champ_select'
                  ? 'helmet'
                  : mode === 'scanning'
                    ? 'refresh'
                    : 'info'
            "
            :size="17"
            :class="{ 'is-spinning': mode === 'scanning' && scoutingLoading }"
          />
        </span>
        <div class="control-text">
          <span class="control-title">{{ controlTitle }}</span>
          <span class="control-sub">{{ controlSub }}</span>
        </div>
      </div>
      <div class="control-actions">
        <span v-if="scoutingMeta" class="scouting-meta">{{ scoutingMeta }}</span>
        <button
          v-if="isConnected && isScoutingPhase"
          type="button"
          class="scan-button"
          :disabled="scoutingLoading"
          @click="rescan"
        >
          <AppIcon name="refresh" :size="13" :class="{ 'is-spinning': scoutingLoading }" />
          <span>{{ scoutingLoading ? '扫描中…' : '重新扫描' }}</span>
        </button>
        <ToggleSwitch
          v-if="!isScoutingPhase || !isConnected"
          v-model="previewEnabled"
          label="示例预览"
        />
      </div>
    </section>

    <!-- 仅等待态 -->
    <section v-if="mode === 'waiting'" class="panel live-waiting" role="status">
      <span class="waiting-icon">
        <AppIcon name="crosshair" :size="24" />
      </span>
      <h2 class="waiting-title">等待进入选人 / 对局…</h2>
      <p class="waiting-text">
        客户端当前阶段：{{ phaseText }}。进入选人阶段或对局后，本页会自动扫描双方 10 人情报并切换为真实数据。
      </p>
      <button type="button" class="ghost-button" @click="previewEnabled = true">
        <AppIcon name="sparkles" :size="15" />
        <span>重新打开示例预览</span>
      </button>
    </section>

    <!-- 已连接且处于选人/对局阶段：首次扫描 / 扫描失败 / 空名单 -->
    <section
      v-else-if="mode === 'scanning'"
      class="panel live-waiting"
      :class="{ 'is-error': !!scoutingError && !scoutingLoading }"
      role="status"
      :aria-busy="scoutingLoading"
    >
      <span class="waiting-icon" :class="{ 'is-spinning': scoutingLoading }">
        <AppIcon :name="scoutingError && !scoutingLoading ? 'alert' : 'refresh'" :size="24" />
      </span>
      <h2 class="waiting-title">{{ scanningTitle }}</h2>
      <p class="waiting-text">{{ scanningText }}</p>
      <button type="button" class="ghost-button" :disabled="scoutingLoading" @click="rescan">
        <AppIcon name="refresh" :size="15" />
        <span>{{ scoutingLoading ? '扫描中…' : '重新扫描' }}</span>
      </button>
    </section>

    <!-- 完整三栏布局：选人阶段 / 局内实时 / 示例预览 -->
    <template v-else-if="viewScouting">
      <p v-if="mode === 'live' && liveError" class="live-alert" role="alert">
        <AppIcon name="alert" :size="15" />
        <span>
          局内实时数据刷新失败：{{ liveError.message }}（{{ liveError.code }}），当前展示最近一次缓存数据。
        </span>
        <button type="button" class="live-alert-retry" :disabled="liveLoading" @click="refreshLive">
          重试
        </button>
      </p>

      <!-- 顶部对局横幅 -->
      <section class="panel live-banner" aria-label="对局信息">
        <div class="banner-title">
          <span class="banner-icon">
            <AppIcon
              :name="mode === 'live' ? 'pulse' : mode === 'champ_select' ? 'helmet' : 'sparkles'"
              :size="17"
            />
          </span>
          <h2>{{ bannerTitle }}</h2>
          <span v-if="mode === 'preview'" class="sample-badge">示例数据</span>
          <span class="side-badge" :class="{ 'is-red': selfSide === 'red' }">
            我方{{ selfSide === 'red' ? '红色方' : '蓝色方' }}
          </span>
        </div>
        <div
          class="status-pill"
          :class="{ 'is-preview': mode === 'preview', 'is-picking': mode === 'champ_select' }"
        >
          <span class="status-dot" />
          <span>{{ bannerStatusText }}</span>
        </div>
      </section>

      <!-- 选人聊天室队友简报（选人期自动展开；示例预览默认折叠以让十人战绩落在首屏） -->
      <section
        v-if="(mode === 'champ_select' || mode === 'preview') && briefText"
        class="panel brief-bar"
        :class="{ 'is-collapsed': !briefExpanded }"
        aria-label="队友简报"
      >
        <div class="brief-info">
          <div class="brief-head">
            <span class="brief-label">
              <AppIcon name="send" :size="13" />
              <span>选人聊天室 · 队友简报</span>
            </span>
            <button
              type="button"
              class="brief-toggle"
              :aria-expanded="briefExpanded"
              @click="briefExpanded = !briefExpanded"
            >
              <span>{{ briefExpanded ? '收起简报' : '展开简报预览' }}</span>
              <AppIcon name="chevronDown" :size="12" :class="{ 'is-open': briefExpanded }" />
            </button>
          </div>
          <template v-if="briefExpanded">
            <p class="brief-text">{{ briefText }}</p>
            <p class="brief-hint">
              <span v-if="canSendBrief">点击按钮后会再次确认，只发送到本局选人聊天室。</span>
              <span v-else>当前未连接桌面客户端；连接并进入选人阶段后即可发送到聊天室。</span>
            </p>
          </template>
        </div>
        <div v-if="briefExpanded" class="brief-actions">
          <template v-if="briefConfirming">
            <button
              type="button"
              class="brief-button is-confirm"
              :disabled="briefSending"
              @click="requestSendBrief"
            >
              <AppIcon name="send" :size="13" />
              <span>{{ briefSending ? '发送中…' : '确认发送到聊天室' }}</span>
            </button>
            <button
              type="button"
              class="brief-cancel"
              :disabled="briefSending"
              @click="cancelSendBrief"
            >
              取消
            </button>
          </template>
          <button
            v-else
            type="button"
            class="brief-button"
            :disabled="!canSendBrief || briefSending"
            :title="canSendBrief ? '发送前会再次确认' : '需连接客户端并处于选人阶段'"
            @click="requestSendBrief"
          >
            <AppIcon name="send" :size="13" />
            <span>{{ briefSending ? '发送中…' : '发送队友简报到聊天室' }}</span>
          </button>
        </div>
        <p
          v-if="briefResult"
          class="brief-result"
          :class="`is-${briefResult.tone}`"
          :role="briefResult.tone === 'error' ? 'alert' : 'status'"
        >
          <AppIcon :name="briefResult.tone === 'ok' ? 'check' : 'alert'" :size="13" />
          <span>{{ briefResult.text }}</span>
        </p>
      </section>

      <!-- 三栏对位区 -->
      <div class="live-board">
        <!-- 蓝色方 -->
        <section class="team-column" aria-label="蓝色方">
          <h3 class="team-header is-blue">蓝色方</h3>
          <ul v-if="bluePlayers.length > 0" class="team-list">
            <li v-for="(player, index) in bluePlayers" :key="player.id">
              <ScoutPlayerCard
                :player="player"
                :selected="selectedBlue?.id === player.id"
                @select="selectBlue(index)"
                @inspect="inspectPlayer(player)"
                @note="openNote(player)"
              />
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
                  :src="championSquareUrl(selectedBlue.championAlias)"
                  :alt="selectedBlue.championName"
                  width="68"
                  height="68"
                  @error="handleImageError($event)"
                />
                <span class="lane-fighter-name">{{ selectedBlue.championName }}</span>
                <span class="lane-fighter-sub">{{ selectedBlue.summonerName }}</span>
              </div>
              <span class="lane-vs">VS</span>
              <div class="lane-fighter">
                <img
                  class="lane-avatar is-red"
                  :src="championSquareUrl(selectedRed.championAlias)"
                  :alt="selectedRed.championName"
                  width="68"
                  height="68"
                  @error="handleImageError($event)"
                />
                <span class="lane-fighter-name">{{ selectedRed.championName }}</span>
                <span class="lane-fighter-sub">{{ selectedRed.summonerName }}</span>
              </div>
            </div>

            <div class="lane-block">
              <div class="prob-head">
                <span class="lane-block-title">对位胜率概率</span>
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
              <p class="lane-caption">{{ laneCaption }}</p>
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
              <p class="lane-caption">{{ earlyCaption }}</p>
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
                  v-for="timer in TIMERS"
                  :key="timer.key"
                  type="button"
                  class="timer-button"
                  :class="{
                    'is-running': timerState[timer.key].running,
                    'is-finished':
                      !timerState[timer.key].running && timerState[timer.key].remaining === 0,
                  }"
                  :aria-pressed="timerState[timer.key].running"
                  :aria-label="`${timer.label}计时 ${formatClock(timerState[timer.key].remaining)}，点击${timerState[timer.key].running ? '重置' : '开始'}`"
                  :title="timer.title"
                  @click="toggleTimer(timer.key)"
                >
                  <img
                    :src="timerIconUrl(timer.spellId)"
                    :data-fallback="timerFallbackUrl(timer.spellId)"
                    :alt="timer.label"
                    width="24"
                    height="24"
                    @error="handleImageError($event)"
                  />
                  <span class="timer-text">
                    <span class="timer-label">{{ timer.label }}</span>
                    <span class="timer-time">{{ formatClock(timerState[timer.key].remaining) }}</span>
                  </span>
                </button>
              </div>
              <p class="lane-caption">
                以敌人交出关键技能的瞬间点击开始；再次点击可随时重置。
              </p>
            </div>
          </template>
          <p v-else class="lane-empty">等待双方队员数据…</p>
        </section>

        <!-- 红色方 -->
        <section class="team-column" aria-label="红色方">
          <h3 class="team-header is-red">红色方</h3>
          <ul v-if="redPlayers.length > 0" class="team-list">
            <li v-for="(player, index) in redPlayers" :key="player.id">
              <ScoutPlayerCard
                :player="player"
                :selected="selectedRed?.id === player.id"
                @select="selectRed(index)"
                @inspect="inspectPlayer(player)"
                @note="openNote(player)"
              />
            </li>
          </ul>
          <p v-else class="panel team-empty">暂无红色方队员数据</p>
        </section>
      </div>
    </template>

    <PlayerNoteDialog
      :open="!!noteTarget"
      :puuid="noteTarget?.puuid ?? ''"
      :player-name="noteTarget?.name ?? ''"
      :initial-note="noteTarget?.note ?? null"
      @close="noteTarget = null"
      @saved="handleNoteSaved"
      @deleted="handleNoteDeleted"
    />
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

/* —— 顶部状态与扫描控制 —— */

.control-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px 16px;
  padding: 10px 14px;
}

.control-status {
  display: flex;
  align-items: center;
  gap: 9px;
  flex: 1;
  min-width: 0;
}

.control-icon {
  display: grid;
  place-items: center;
  flex: none;
  width: 32px;
  height: 32px;
  border-radius: 10px;
  background-color: color-mix(in srgb, var(--accent) 12%, transparent);
  color: var(--accent-ink);
}

.control-icon.is-live {
  background-color: color-mix(in srgb, var(--success) 12%, transparent);
  color: var(--success);
}

.control-icon.is-champ_select {
  background-color: color-mix(in srgb, var(--info) 11%, transparent);
  color: var(--info);
}

.control-icon.is-preview {
  background-color: color-mix(in srgb, var(--info) 10%, transparent);
  color: var(--info);
}

.control-text {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.control-title {
  font-size: 12.5px;
  font-weight: 600;
  line-height: 1.45;
  color: var(--ink);
  overflow-wrap: anywhere;
}

.control-sub {
  font-size: 11px;
  line-height: 1.55;
  color: var(--muted);
  overflow-wrap: anywhere;
}

.control-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
  flex: none;
}

.scouting-meta {
  font-family: var(--font-num);
  font-size: 10.5px;
  color: var(--muted);
  white-space: nowrap;
}

.scan-button {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 5px 11px;
  border-radius: 9px;
  border: 1px solid var(--line);
  background-color: var(--surface-strong);
  font: inherit;
  font-size: 11.5px;
  font-weight: 500;
  color: var(--ink);
  cursor: pointer;
  white-space: nowrap;
  transition:
    border-color 150ms ease,
    color 150ms ease;
}

.scan-button:hover:not(:disabled) {
  border-color: var(--accent);
  color: var(--accent-ink);
}

.scan-button:disabled {
  opacity: 0.65;
  cursor: progress;
}

.is-spinning {
  animation: live-spin 1.1s linear infinite;
}

@keyframes live-spin {
  to {
    transform: rotate(360deg);
  }
}

/* —— 等待 / 扫描 / 错误 —— */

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

.live-waiting.is-error .waiting-icon {
  color: var(--danger);
  background-color: color-mix(in srgb, var(--danger) 10%, transparent);
  border-color: color-mix(in srgb, var(--danger) 30%, transparent);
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
  font: inherit;
  font-size: 13px;
  font-weight: 500;
  color: var(--ink);
  cursor: pointer;
  transition:
    border-color 150ms ease,
    color 150ms ease;
}

.ghost-button:hover:not(:disabled) {
  border-color: var(--accent);
  color: var(--accent-ink);
}

.ghost-button:disabled {
  opacity: 0.65;
  cursor: progress;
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
  font: inherit;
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
  flex-wrap: wrap;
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

.side-badge {
  flex: none;
  padding: 1px 7px;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--team-blue) 36%, transparent);
  background-color: color-mix(in srgb, var(--team-blue) 6%, var(--surface-strong));
  font-size: 10px;
  font-weight: 600;
  line-height: 1.6;
  color: var(--info);
  white-space: nowrap;
}

.side-badge.is-red {
  border-color: color-mix(in srgb, var(--team-red) 36%, transparent);
  background-color: color-mix(in srgb, var(--team-red) 6%, var(--surface-strong));
  color: var(--danger);
}

.status-pill {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  flex: none;
  padding: 5px 12px;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--success) 34%, transparent);
  background-color: color-mix(in srgb, var(--success) 8%, var(--surface-strong));
  font-size: 12px;
  font-weight: 500;
  color: var(--success);
  white-space: nowrap;
}

.status-pill.is-preview {
  border-color: color-mix(in srgb, var(--info) 32%, transparent);
  background-color: color-mix(in srgb, var(--info) 7%, var(--surface-strong));
  color: var(--info);
}

.status-pill.is-picking {
  border-color: color-mix(in srgb, var(--info) 32%, transparent);
  background-color: color-mix(in srgb, var(--info) 7%, var(--surface-strong));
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

/* —— 选人简报 —— */

.brief-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px 16px;
  padding: 12px 16px;
  border-color: color-mix(in srgb, var(--info) 24%, var(--line));
}

.brief-bar.is-collapsed {
  padding: 8px 14px;
}

.brief-info {
  display: flex;
  flex-direction: column;
  gap: 4px;
  flex: 1 1 320px;
  min-width: 0;
}

.brief-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.brief-label {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 11px;
  font-weight: 600;
  color: var(--info);
}

.brief-toggle {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 8px;
  border-radius: 999px;
  border: 1px solid var(--line);
  background-color: color-mix(in srgb, var(--surface-strong) 76%, transparent);
  font: inherit;
  font-size: 11px;
  color: var(--muted);
  cursor: pointer;
  transition:
    border-color 150ms ease,
    color 150ms ease;
}

.brief-toggle:hover {
  border-color: var(--accent);
  color: var(--accent-ink);
}

.brief-toggle svg {
  transition: transform 150ms ease;
}

.brief-toggle svg.is-open {
  transform: rotate(180deg);
}

.brief-text {
  margin: 0;
  padding: 7px 9px;
  border-radius: 9px;
  border: 1px solid var(--line);
  background-color: color-mix(in srgb, var(--bg) 55%, var(--surface-strong));
  font-family: var(--font-num);
  font-size: 11.5px;
  line-height: 1.65;
  color: var(--ink);
  overflow-wrap: anywhere;
  user-select: text;
}

.brief-hint {
  margin: 0;
  font-size: 10.5px;
  line-height: 1.55;
  color: var(--muted);
}

.brief-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  flex: none;
}

.brief-button {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 7px 13px;
  border-radius: 10px;
  border: 1px solid transparent;
  background-color: var(--accent-strong);
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  color: var(--on-accent);
  cursor: pointer;
  white-space: nowrap;
  box-shadow: 0 8px 18px -12px var(--accent-strong);
  transition:
    filter 120ms ease,
    opacity 120ms ease;
}

.brief-button:hover:not(:disabled) {
  filter: brightness(1.05);
}

.brief-button:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.brief-button.is-confirm {
  border-color: color-mix(in srgb, var(--accent) 55%, transparent);
}

.brief-cancel {
  padding: 7px 11px;
  border-radius: 10px;
  border: 1px solid var(--line);
  background-color: transparent;
  font: inherit;
  font-size: 12px;
  color: var(--ink);
  cursor: pointer;
}

.brief-cancel:hover:not(:disabled) {
  border-color: var(--accent);
  color: var(--accent-ink);
}

.brief-result {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  flex: 1 1 100%;
  margin: 0;
  padding: 7px 9px;
  border-radius: 9px;
  border: 1px solid color-mix(in srgb, var(--success) 32%, transparent);
  background-color: color-mix(in srgb, var(--success) 7%, var(--surface-strong));
  font-size: 11.5px;
  line-height: 1.55;
  color: var(--success);
  overflow-wrap: anywhere;
}

.brief-result > svg {
  flex: none;
  margin-top: 2px;
}

.brief-result.is-error {
  border-color: color-mix(in srgb, var(--danger) 32%, transparent);
  background-color: color-mix(in srgb, var(--danger) 8%, var(--surface-strong));
  color: var(--danger);
}

/* —— 三栏对位区 —— */

.live-board {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(290px, 1.08fr) minmax(0, 1fr);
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
  justify-content: center;
  gap: 6px;
  flex: 1 1 88px;
  min-width: 0;
  padding: 6px 8px;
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
  flex: none;
  border-radius: 5px;
  object-fit: cover;
}

.timer-text {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  min-width: 0;
  line-height: 1.25;
}

.timer-label {
  font-size: 9.5px;
  color: var(--muted);
  white-space: nowrap;
}

.timer-button .timer-time {
  font-family: var(--font-num);
  font-size: 13px;
  font-weight: 600;
  color: var(--ink);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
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

  .control-actions {
    width: 100%;
    justify-content: space-between;
  }

  .brief-actions {
    width: 100%;
  }

  .brief-button {
    flex: 1;
    justify-content: center;
  }
}
</style>
