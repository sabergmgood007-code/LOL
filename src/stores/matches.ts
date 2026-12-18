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
  MATCH_PAGE_SIZE,
  buildLiveTrend,
  canGoToPage,
  convertDemoMatch,
  convertMatchSummary,
  enrichMatchWithDetail,
  favoriteChampionsFromMatches,
  hasNextPage as computeHasNextPage,
  pageBounds,
  type ChampionInfo,
  type FavoriteChampion,
  type MatchRecord,
  type MatchTrendData,
} from '@/lib/matches'
import { summonerDisplayName } from '@/lib/phase'
import { summarizeMatches } from '@/lib/stats'
import { useAssetsStore } from '@/stores/assets'
import { useClientStore } from '@/stores/client'
import type {
  CurrentSummoner,
  MatchDetail,
  RankedStats,
  SummonerProfile,
} from '@/types/ipc'

export type MatchSource = 'live' | 'demo'

const RECENT_SEARCH_KEY = 'akari.recentSummonerSearches'

function readRecentSearches(): string[] {
  if (typeof localStorage === 'undefined') return []
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(RECENT_SEARCH_KEY) ?? '[]')
    if (!Array.isArray(raw)) return []
    return raw.filter((item): item is string => typeof item === 'string').slice(0, 6)
  } catch {
    return []
  }
}

/**
 * League Akari 式战绩架构：
 * - `self*` 永远保存当前登录玩家自己的第 1 页战绩，供首页稳定展示，不受战绩页搜索他人影响
 * - `matches` / `source` / `page` 等是战绩页当前查看的召唤师（默认自己）的分页数据
 * - `detailsByGameId` 按需加载 10 人详情并缓存，加载后自动反哺列表行的伤占/参团/MVP/SVP
 * - 未连接客户端 / 浏览器预览时自动回退示例战绩（source = 'demo'）
 */
export const useMatchesStore = defineStore('matches', () => {
  const clientStore = useClientStore()
  const assetsStore = useAssetsStore()
  const demoRecords: MatchRecord[] = DEMO_MATCHES.map(convertDemoMatch)

  // —— 当前登录自己的战绩（首页稳定数据源，始终为第 1 页） ——
  const selfRawMatches = shallowRef<MatchRecord[]>([...demoRecords])
  const selfSource = ref<MatchSource>('demo')
  const selfLoading = ref(false)
  const selfError = shallowRef<string | null>(null)

  // —— 战绩页当前查看的召唤师 ——
  const isViewingSelf = ref(true)
  const otherSummoner = shallowRef<CurrentSummoner | null>(null)
  const otherRanked = shallowRef<RankedStats | null>(null)
  const viewedSummoner = computed<CurrentSummoner | null>(() =>
    isViewingSelf.value ? clientStore.summoner : otherSummoner.value,
  )
  const viewedRanked = computed<RankedStats | null>(() =>
    isViewingSelf.value ? clientStore.ranked : otherRanked.value,
  )
  const lookupLoading = ref(false)
  const lookupError = shallowRef<string | null>(null)
  const recentSearches = ref<string[]>(readRecentSearches())

  // —— 战绩页列表与分页 ——
  const rawMatches = shallowRef<MatchRecord[]>([...demoRecords])
  const source = ref<MatchSource>('demo')
  const loading = ref(false)
  const error = shallowRef<string | null>(null)
  const page = ref(1)
  const hasNextPage = ref(false)

  // —— 10 人详情按需加载与缓存 ——
  const detailsByGameId = ref<Record<number, MatchDetail>>({})
  const detailLoading = ref<Record<number, boolean>>({})
  const detailErrors = ref<Record<number, string>>({})
  const detailInflight = new Map<number, Promise<MatchDetail | null>>()

  let initialized = false

  function resolveChampion(championId: number): ChampionInfo | null {
    const fromAssets = assetsStore.findChampionById(championId)
    if (fromAssets) return { alias: fromAssets.alias, name: fromAssets.name }
    const fallback = FALLBACK_CHAMPIONS.find((champion) => champion.id === championId)
    return fallback ? { alias: fallback.alias, name: fallback.name } : null
  }

  // —— 最近查询持久化 ——

  function persistRecentSearches() {
    if (typeof localStorage === 'undefined') return
    try {
      localStorage.setItem(RECENT_SEARCH_KEY, JSON.stringify(recentSearches.value))
    } catch {
      // 写不进去时仅本次会话生效
    }
  }

  function addRecentSearch(raw: string) {
    const label = raw.trim()
    if (!label) return
    recentSearches.value = [
      label,
      ...recentSearches.value.filter((item) => item.toLowerCase() !== label.toLowerCase()),
    ].slice(0, 6)
    persistRecentSearches()
  }

  function removeRecentSearch(label: string) {
    recentSearches.value = recentSearches.value.filter((item) => item !== label)
    persistRecentSearches()
  }

  // —— 派生数据 ——

  function demoFavoriteList(): FavoriteChampion[] {
    return DEMO_FAVORITE_CHAMPIONS.map((hero) => ({ ...hero }))
  }

  function demoTrend(): MatchTrendData {
    return {
      labels: [...DEMO_TREND.labels],
      series: DEMO_TREND.series.map((item) => ({ ...item, values: [...item.values] })),
      suffix: '%',
      decimals: 0,
    }
  }

  const viewedIdentity = computed(() => ({
    puuid: viewedSummoner.value?.puuid ?? null,
    summonerName: viewedSummoner.value ? summonerDisplayName(viewedSummoner.value) : '',
  }))

  const selfIdentity = computed(() => ({
    puuid: clientStore.summoner?.puuid ?? null,
    summonerName: clientStore.summoner ? summonerDisplayName(clientStore.summoner) : '',
  }))

  function enrichList(
    list: readonly MatchRecord[],
    identity: { puuid?: string | null; summonerName?: string | null },
  ): MatchRecord[] {
    return list.map((record) => {
      const detail = record.gameId != null ? detailsByGameId.value[record.gameId] : undefined
      return enrichMatchWithDetail(record, detail, identity)
    })
  }

  /** 战绩页当前查看玩家的战绩（已反哺详情指标） */
  const matches = computed<MatchRecord[]>(() => enrichList(rawMatches.value, viewedIdentity.value))
  /** 当前登录玩家自己的近期战绩（首页专用，不受搜索他人影响） */
  const selfMatches = computed<MatchRecord[]>(() =>
    enrichList(selfRawMatches.value, selfIdentity.value),
  )

  const summary = computed(() => summarizeMatches(matches.value))

  const favoriteChampions = computed<FavoriteChampion[]>(() => {
    if (source.value === 'demo') return demoFavoriteList()
    return favoriteChampionsFromMatches(matches.value, resolveChampion)
  })

  const selfFavoriteChampions = computed<FavoriteChampion[]>(() => {
    if (selfSource.value === 'demo') return demoFavoriteList()
    return favoriteChampionsFromMatches(selfMatches.value, resolveChampion)
  })

  const trend = computed<MatchTrendData>(() => {
    if (source.value === 'demo') return demoTrend()
    return buildLiveTrend(matches.value)
  })

  const selfTrend = computed<MatchTrendData>(() => {
    if (selfSource.value === 'demo') return demoTrend()
    return buildLiveTrend(selfMatches.value)
  })

  // —— 数据加载 ——

  /** 回退示例数据（未连接客户端 / 断开连接 / 首次真实拉取失败） */
  function useDemo() {
    rawMatches.value = [...demoRecords]
    source.value = 'demo'
    page.value = 1
    hasNextPage.value = false
    loading.value = false
    error.value = null
    selfRawMatches.value = [...demoRecords]
    selfSource.value = 'demo'
    selfLoading.value = false
    selfError.value = null
    isViewingSelf.value = true
    otherSummoner.value = null
    otherRanked.value = null
    lookupError.value = null
    initialized = true
  }

  async function requestMatchPage(
    target: CurrentSummoner | null,
    targetPage: number,
  ): Promise<MatchRecord[]> {
    // 先确保英雄表与 Data Dragon 版本就绪，才能按 championId 映射别名/中文名与图标版本
    await Promise.all([assetsStore.loadChampions(), assetsStore.loadVersions()])
    const bounds = pageBounds(targetPage, MATCH_PAGE_SIZE)
    const raw = await clientCommands.summonerMatches({
      puuid: target?.puuid ?? null,
      begIndex: bounds.begIndex,
      endIndex: bounds.endIndex,
    })
    const name = target ? summonerDisplayName(target) : ''
    return raw
      .map((item) => convertMatchSummary(item, resolveChampion, name))
      .sort((a, b) => b.gameCreation - a.gameCreation)
  }

  function applyViewedLive(records: MatchRecord[], targetPage: number) {
    rawMatches.value = records
    source.value = 'live'
    page.value = targetPage
    hasNextPage.value = computeHasNextPage(records.length, MATCH_PAGE_SIZE)
  }

  /**
   * 拉取当前登录玩家第 1 页（同时刷新首页数据）。
   * 如果战绩页当前正看着自己（isViewingSelf），一并更新战绩页列表；若正在看别人，则只更新 self*。
   */
  async function fetchSelfPage1(): Promise<void> {
    if (!clientStore.isConnected || !clientStore.summoner) {
      useDemo()
      return
    }
    const updateViewed = isViewingSelf.value
    if (updateViewed) {
      loading.value = true
      error.value = null
    }
    selfLoading.value = true
    selfError.value = null
    try {
      const records = await requestMatchPage(clientStore.summoner, 1)
      selfRawMatches.value = records
      selfSource.value = 'live'
      if (updateViewed) {
        applyViewedLive(records, 1)
        error.value = null
      }
    } catch (cause) {
      const message = toIpcError(cause).message
      selfError.value = message
      if (selfSource.value !== 'live' || selfRawMatches.value.length === 0) {
        selfRawMatches.value = [...demoRecords]
        selfSource.value = 'demo'
      }
      if (updateViewed) {
        error.value = message
        if (rawMatches.value.length === 0 || source.value !== 'live') {
          rawMatches.value = [...demoRecords]
          source.value = 'demo'
          page.value = 1
          hasNextPage.value = false
        }
      }
    } finally {
      selfLoading.value = false
      if (updateViewed) loading.value = false
      initialized = true
    }
  }

  /** 查看自己时的分页请求（第 1 页会同时刷新 selfMatches） */
  async function fetchSelfPageForView(targetPage: number): Promise<void> {
    if (targetPage <= 1) return fetchSelfPage1()
    if (!clientStore.isConnected || !clientStore.summoner) {
      useDemo()
      return
    }
    loading.value = true
    error.value = null
    try {
      const records = await requestMatchPage(clientStore.summoner, targetPage)
      applyViewedLive(records, targetPage)
    } catch (cause) {
      error.value = toIpcError(cause).message
    } finally {
      loading.value = false
      initialized = true
    }
  }

  /** 查看他人时的分页请求：失败时不清空为示例，避免把他人的页面展示成自己的示例数据 */
  async function fetchViewedOther(targetPage: number): Promise<void> {
    const target = otherSummoner.value
    if (!target) {
      error.value = '没有可查看的召唤师'
      rawMatches.value = []
      hasNextPage.value = false
      source.value = 'live'
      return
    }
    if (!target.puuid) {
      error.value = '该玩家缺少 PUUID，暂时无法查询战绩'
      rawMatches.value = []
      hasNextPage.value = false
      source.value = 'live'
      page.value = targetPage
      return
    }
    loading.value = true
    error.value = null
    try {
      const records = await requestMatchPage(target, targetPage)
      applyViewedLive(records, targetPage)
    } catch (cause) {
      error.value = toIpcError(cause).message
      rawMatches.value = []
      hasNextPage.value = false
    } finally {
      loading.value = false
      initialized = true
    }
  }

  // —— 对外动作 ——

  /** 首页挂载 / 自动刷新：只保证自己数据的实时性，不会把别人的战绩覆盖到首页 */
  function ensureSelfLoaded(): Promise<void> {
    if (clientStore.isConnected && clientStore.summoner) return fetchSelfPage1()
    if (!initialized) useDemo()
    return Promise.resolve()
  }

  /** 首页刷新按钮：只刷新自己（战绩页正看别人时不会改动对方列表） */
  function refreshSelf(): Promise<void> {
    if (!clientStore.isConnected || !clientStore.summoner) {
      if (isViewingSelf.value || selfSource.value !== 'demo') useDemo()
      return Promise.resolve()
    }
    return fetchSelfPage1()
  }

  /** 战绩页挂载：默认看自己；若之前已切到他人则刷新当前查看对象 */
  function ensureLoaded(): Promise<void> {
    if (clientStore.isConnected && clientStore.summoner) {
      if (isViewingSelf.value) return fetchSelfPage1()
      return fetchViewedOther(page.value)
    }
    useDemo()
    return Promise.resolve()
  }

  /** 战绩页刷新按钮：刷新当前查看召唤师的当前页 */
  function refresh(): Promise<void> {
    if (!clientStore.isConnected || !clientStore.summoner) {
      useDemo()
      return Promise.resolve()
    }
    return isViewingSelf.value ? fetchSelfPageForView(page.value) : fetchViewedOther(page.value)
  }

  /** 分页：只允许上一页 / 下一页逐页切换，示例模式 / 加载中忽略 */
  function goToPage(nextPage: number): Promise<void> {
    if (!clientStore.isConnected) return Promise.resolve()
    if (source.value !== 'live') return Promise.resolve()
    if (loading.value) return Promise.resolve()
    if (!canGoToPage(page.value, nextPage, hasNextPage.value)) return Promise.resolve()
    return isViewingSelf.value ? fetchSelfPageForView(nextPage) : fetchViewedOther(nextPage)
  }

  async function lookupAndLoad(
    query: string,
    historyLabel?: (profile: SummonerProfile) => string,
  ): Promise<boolean> {
    const clean = query.trim()
    if (!clean) {
      lookupError.value = '请输入要查询的召唤师名#标签（例如 中华子弹头#18274）'
      return false
    }
    if (lookupLoading.value) return false
    lookupLoading.value = true
    lookupError.value = null
    try {
      const profile = await clientCommands.lookupSummoner(clean)
      otherSummoner.value = profile.summoner
      otherRanked.value = profile.ranked
      const self = clientStore.summoner
      isViewingSelf.value = Boolean(
        self?.puuid && profile.summoner.puuid && self.puuid === profile.summoner.puuid,
      )
      addRecentSearch(historyLabel ? historyLabel(profile) : clean)
      page.value = 1
      if (isViewingSelf.value) await fetchSelfPage1()
      else await fetchViewedOther(1)
      return true
    } catch (cause) {
      lookupError.value = toIpcError(cause).message
      return false
    } finally {
      lookupLoading.value = false
    }
  }

  /** 查询任意同大区召唤师：成功切到目标并立即拉取第 1 页 */
  function searchSummoner(query: string): Promise<boolean> {
    return lookupAndLoad(query)
  }

  /** 10 人详情点击玩家名：按 PUUID 查询并拉取第 1 页 */
  function inspectSummonerByPuuid(puuid: string): Promise<boolean> {
    const clean = puuid?.trim() ?? ''
    if (!clean) {
      lookupError.value = '该玩家缺少 PUUID，无法查看战绩'
      return Promise.resolve(false)
    }
    return lookupAndLoad(clean, (profile) => summonerDisplayName(profile.summoner))
  }

  /** 一键切回当前登录召唤师并加载第 1 页 */
  function resetToSelf(): Promise<void> {
    isViewingSelf.value = true
    otherSummoner.value = null
    otherRanked.value = null
    lookupError.value = null
    page.value = 1
    if (!clientStore.isConnected || !clientStore.summoner) {
      useDemo()
      return Promise.resolve()
    }
    return fetchSelfPage1()
  }

  /** 按需加载某场 10 人详情：命中缓存直接返回；并发调用共享同一个请求 */
  function loadMatchDetail(gameId: number): Promise<MatchDetail | null> {
    if (!Number.isFinite(gameId) || gameId <= 0) return Promise.resolve(null)
    const cached = detailsByGameId.value[gameId]
    if (cached) return Promise.resolve(cached)
    const pending = detailInflight.get(gameId)
    if (pending) return pending

    detailLoading.value = { ...detailLoading.value, [gameId]: true }
    detailErrors.value = { ...detailErrors.value, [gameId]: '' }
    const request = (async (): Promise<MatchDetail | null> => {
      try {
        const detail = await clientCommands.matchDetail(gameId)
        detailsByGameId.value = { ...detailsByGameId.value, [gameId]: detail }
        detailErrors.value = { ...detailErrors.value, [gameId]: '' }
        return detail
      } catch (cause) {
        detailErrors.value = { ...detailErrors.value, [gameId]: toIpcError(cause).message }
        return null
      } finally {
        detailLoading.value = { ...detailLoading.value, [gameId]: false }
        detailInflight.delete(gameId)
      }
    })()
    detailInflight.set(gameId, request)
    return request
  }

  return {
    // 首页（自己的数据）
    selfMatches,
    selfSource,
    selfLoading,
    selfError,
    selfFavoriteChampions,
    selfTrend,
    // 战绩页（当前查看对象）
    matches,
    source,
    loading,
    error,
    page,
    pageSize: MATCH_PAGE_SIZE,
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
    // 10 人详情
    detailsByGameId,
    detailLoading,
    detailErrors,
    // 动作
    ensureLoaded,
    ensureSelfLoaded,
    refresh,
    refreshSelf,
    useDemo,
    resetToSelf,
    searchSummoner,
    inspectSummonerByPuuid,
    removeRecentSearch,
    goToPage,
    loadMatchDetail,
  }
})
