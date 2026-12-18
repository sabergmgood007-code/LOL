import { computed, shallowRef } from 'vue'
import { defineStore } from 'pinia'
import type { UnlistenFn } from '@tauri-apps/api/event'

import { clientCommands } from '@/lib/ipc/commands'
import { clientEvents } from '@/lib/ipc/events'
import { toIpcError } from '@/lib/ipc/errors'
import { isInGame, mascotLine, mascotMood, phaseLabel, stageOf } from '@/lib/phase'
import type {
  ChampSelectSummary,
  ClientSnapshot,
  ClientStatus,
  CurrentSummoner,
  GameflowPhase,
  RankedQueue,
  RankedStats,
} from '@/types/ipc'

const SOLO_DUO = 'RANKED_SOLO_5x5'
const FLEX_SR = 'RANKED_FLEX_SR'

function isPlaced(queue: RankedQueue | null | undefined): queue is RankedQueue {
  return !!queue && queue.tier !== '' && queue.tier !== 'UNRANKED'
}

/**
 * 客户端状态的唯一数据源。
 * 数据全部来自 Rust：实时事件负责推送变化，快照负责给出初始状态。
 */
export const useClientStore = defineStore('client', () => {
  const status = shallowRef<ClientStatus>('stopped')
  const port = shallowRef<number | null>(null)
  const phase = shallowRef<GameflowPhase | null>(null)
  const summoner = shallowRef<CurrentSummoner | null>(null)
  const ranked = shallowRef<RankedStats | null>(null)
  /** 选人阶段摘要（含大乱斗备战席）；非选人或断线时为 null */
  const champSelect = shallowRef<ChampSelectSummary | null>(null)
  /** 最近一次启动订阅或刷新失败的提示；为空表示一切正常 */
  const error = shallowRef<string | null>(null)

  const isConnected = computed(() => status.value === 'connected')
  const inGame = computed(() => isConnected.value && isInGame(phase.value))
  const stage = computed(() => stageOf(phase.value))
  const phaseText = computed(() => phaseLabel(phase.value))
  const mood = computed(() => mascotMood(status.value, phase.value))
  const mascotText = computed(() => mascotLine(status.value, phase.value))
  const soloRank = computed(
    () => ranked.value?.queueMap.find((q) => q.queueType === SOLO_DUO) ?? null,
  )
  const flexRank = computed(
    () => ranked.value?.queueMap.find((q) => q.queueType === FLEX_SR) ?? null,
  )
  /** 主展示段位：优先单双排；单双排未定级但灵活排位有段位时回退灵活排位 */
  const primaryRank = computed<RankedQueue | null>(() => {
    if (isPlaced(soloRank.value)) return soloRank.value
    if (isPlaced(flexRank.value)) return flexRank.value
    return soloRank.value ?? flexRank.value ?? null
  })
  const primaryRankLabel = computed<string | null>(() => {
    const queue = primaryRank.value
    if (!queue) return null
    if (queue.queueType === SOLO_DUO) return '单双排'
    if (queue.queueType === FLEX_SR) return '灵活组排'
    return queue.queueType
  })
  /** 当前主展示段位是否来自灵活排位回退（单双排未定级） */
  const primaryRankIsFlexFallback = computed(
    () =>
      !!primaryRank.value && primaryRank.value.queueType === FLEX_SR && !isPlaced(soloRank.value),
  )

  let unlisten: UnlistenFn[] = []
  let started = false
  let champSelectRequest = 0

  function applySnapshot(snapshot: ClientSnapshot) {
    status.value = snapshot.status
    port.value = snapshot.port
    phase.value = snapshot.phase
    summoner.value = snapshot.summoner
    ranked.value = snapshot.ranked
  }

  /**
   * 主动读取一次选人摘要：仅在已连接且正处于 ChampSelect 时拉取，其他阶段直接清空。
   * 失败时静默清空，不影响主连接状态提示。
   */
  async function syncChampSelect() {
    if (status.value !== 'connected' || phase.value !== 'ChampSelect') {
      champSelect.value = null
      return
    }
    const token = ++champSelectRequest
    try {
      const summary = await clientCommands.champSelect()
      // 期间阶段/连接已变化或又有更新请求：丢弃过期结果
      if (token !== champSelectRequest) return
      if (status.value === 'connected' && phase.value === 'ChampSelect') {
        champSelect.value = summary
      } else {
        champSelect.value = null
      }
    } catch {
      if (token === champSelectRequest) champSelect.value = null
    }
  }

  /** 订阅实时事件并拉取初始快照。由根组件在挂载时调用，重复调用不会重复订阅。 */
  async function bootstrap() {
    if (started) return
    started = true
    error.value = null
    try {
      // 先订阅、再取快照：否则"订阅成功之前"发出的事件会丢
      unlisten = await Promise.all([
        clientEvents.status((event) => {
          status.value = event.status
          port.value = event.port
          // 与 Rust `Snapshot::apply` 保持一致：重新连接时清掉上一个账号的旧数据，
          // 断线时保留上一帧，界面可以继续显示上一次的画面
          if (event.status === 'connecting') {
            phase.value = null
            summoner.value = null
            ranked.value = null
            champSelectRequest += 1
            champSelect.value = null
          }
          if (event.status !== 'connected') {
            champSelectRequest += 1
            champSelect.value = null
          } else if (phase.value === 'ChampSelect') {
            void syncChampSelect()
          }
        }),
        clientEvents.phase((event) => {
          phase.value = event.phase
          if (event.phase === 'ChampSelect') {
            void syncChampSelect()
          } else {
            champSelectRequest += 1
            champSelect.value = null
          }
          // 段位现在由 client:ranked 事件实时推送；回到大厅时仍补一次完整快照兜底
          if (event.phase === 'Lobby') void refresh()
        }),
        clientEvents.summoner((next) => {
          summoner.value = next
        }),
        clientEvents.ranked((next) => {
          ranked.value = next
        }),
        clientEvents.champSelect((next) => {
          champSelect.value = next
        }),
      ])
      applySnapshot(await clientCommands.snapshot())
      if (status.value === 'connected' && phase.value === 'ChampSelect') {
        void syncChampSelect()
      } else {
        champSelect.value = null
      }
    } catch (cause) {
      error.value = toIpcError(cause).message
    }
  }

  /** 重新向客户端拉一遍完整状态。失败时只记录提示，不打断界面。 */
  async function refresh() {
    try {
      applySnapshot(await clientCommands.refresh())
      if (status.value === 'connected' && phase.value === 'ChampSelect') {
        await syncChampSelect()
      } else {
        champSelectRequest += 1
        champSelect.value = null
      }
      error.value = null
    } catch (cause) {
      error.value = toIpcError(cause).message
    }
  }

  /** 取消订阅。应用退出或测试时调用。 */
  function dispose() {
    unlisten.forEach((stop) => stop())
    unlisten = []
    started = false
  }

  return {
    status,
    port,
    phase,
    summoner,
    ranked,
    champSelect,
    error,
    // 派生状态
    isConnected,
    inGame,
    stage,
    phaseText,
    mood,
    mascotText,
    soloRank,
    flexRank,
    primaryRank,
    primaryRankLabel,
    primaryRankIsFlexFallback,
    // 动作
    bootstrap,
    refresh,
    dispose,
  }
})
