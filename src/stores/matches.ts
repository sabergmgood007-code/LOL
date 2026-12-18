import { computed, ref, shallowRef } from 'vue'
import { defineStore } from 'pinia'

import {
  DEMO_FAVORITE_CHAMPIONS,
  DEMO_MATCHES,
  DEMO_TREND,
  FALLBACK_CHAMPIONS,
} from '@/lib/demo'
import { clientCommands } from '@/lib/ipc/commands'
import { toIpcError } from '@/lib/ipc/errors'
import {
  buildLiveTrend,
  convertDemoMatch,
  convertMatchSummary,
  favoriteChampionsFromMatches,
  type ChampionInfo,
  type FavoriteChampion,
  type MatchRecord,
  type MatchTrendData,
} from '@/lib/matches'
import { summonerDisplayName } from '@/lib/phase'
import { summarizeMatches } from '@/lib/stats'
import { useAssetsStore } from '@/stores/assets'
import { useClientStore } from '@/stores/client'

export type MatchSource = 'live' | 'demo'

const DEMO_RECORDS: readonly MatchRecord[] = DEMO_MATCHES.map(convertDemoMatch)

/**
 * 战绩数据源：已连接客户端时拉取 LCU 真实战绩（client_get_match_history），
 * 未连接 / 浏览器预览 / 拉取失败时自动回退到示例战绩并标明 source = 'demo'。
 */
export const useMatchesStore = defineStore('matches', () => {
  const clientStore = useClientStore()
  const assetsStore = useAssetsStore()

  const matches = shallowRef<MatchRecord[]>([...DEMO_RECORDS])
  const source = ref<MatchSource>('demo')
  const loading = ref(false)
  const error = shallowRef<string | null>(null)

  let initialized = false
  let inflight: Promise<void> | null = null

  function resolveChampion(championId: number): ChampionInfo | null {
    const fromAssets = assetsStore.findChampionById(championId)
    if (fromAssets) return { alias: fromAssets.alias, name: fromAssets.name }
    const fallback = FALLBACK_CHAMPIONS.find((champion) => champion.id === championId)
    return fallback ? { alias: fallback.alias, name: fallback.name } : null
  }

  /** 回退示例数据（未连接客户端 / 手动切换 / 首次真实拉取失败） */
  function useDemo() {
    matches.value = [...DEMO_RECORDS]
    source.value = 'demo'
    error.value = null
    loading.value = false
    initialized = true
  }

  const summary = computed(() => summarizeMatches(matches.value))

  const favoriteChampions = computed<FavoriteChampion[]>(() => {
    if (source.value === 'demo') return DEMO_FAVORITE_CHAMPIONS.map((hero) => ({ ...hero }))
    return favoriteChampionsFromMatches(matches.value, resolveChampion)
  })

  const trend = computed<MatchTrendData>(() => {
    if (source.value === 'demo') {
      return {
        labels: [...DEMO_TREND.labels],
        series: DEMO_TREND.series.map((item) => ({ ...item, values: [...item.values] })),
        suffix: '%',
        decimals: 0,
      }
    }
    return buildLiveTrend(matches.value)
  })

  async function fetchLive(): Promise<void> {
    loading.value = true
    error.value = null
    try {
      // 先确保英雄表与 Data Dragon 版本就绪，才能按 championId 映射别名/中文名与图标版本
      await Promise.all([assetsStore.loadChampions(), assetsStore.loadVersions()])
      const raw = await clientCommands.matchHistory(20)
      const summoner = clientStore.summoner
      const summonerName = summoner ? summonerDisplayName(summoner) : ''
      const records = raw
        .map((item) => convertMatchSummary(item, resolveChampion, summonerName))
        .sort((a, b) => b.gameCreation - a.gameCreation)
      matches.value = records
      source.value = 'live'
    } catch (cause) {
      error.value = toIpcError(cause).message
      // 首次拉取失败（或此前还不是真实数据）：回退示例战绩，避免空白；已有 live 数据时保留旧数据
      if (matches.value.length === 0 || source.value !== 'live') {
        matches.value = [...DEMO_RECORDS]
        source.value = 'demo'
      }
    } finally {
      loading.value = false
      initialized = true
    }
  }

  /** 手动 / 自动刷新：已连接且召唤师就绪时拉真实战绩，否则回退示例 */
  function refresh(): Promise<void> {
    if (!clientStore.isConnected || !clientStore.summoner) {
      useDemo()
      return Promise.resolve()
    }
    if (inflight) return inflight
    const request = fetchLive().finally(() => {
      if (inflight === request) inflight = null
    })
    inflight = request
    return request
  }

  /**
   * 视图挂载时调用：已连接且召唤师就绪就拉取最新真实战绩（每次进入首页/战绩页都会刷新），
   * 否则首次调用时回退示例战绩。
   */
  function ensureLoaded(): Promise<void> {
    if (clientStore.isConnected && clientStore.summoner) return refresh()
    if (!initialized) useDemo()
    return Promise.resolve()
  }

  return {
    matches,
    source,
    loading,
    error,
    summary,
    favoriteChampions,
    trend,
    ensureLoaded,
    refresh,
    useDemo,
  }
})
