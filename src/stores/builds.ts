import { computed, ref, shallowRef } from 'vue'
import { defineStore } from 'pinia'

import { buildCacheKey, buildPreviewChampionBuild } from '@/lib/builds'
import { championCommands } from '@/lib/ipc/commands'
import { toIpcError } from '@/lib/ipc/errors'
import type { BuildMode, ChampionBuild } from '@/types/ipc'

/** 浏览器直接预览（没有 Tauri 注入）时使用差异化预览兜底数据；真实 Tauri 环境始终拉取后端 */
function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window
}

export interface BuildQuery {
  championId: number
  mode?: BuildMode
  position?: string | null
  forceRefresh?: boolean
}

/**
 * 英雄实时构筑数据层（召唤师峡谷 + 极地大乱斗通用）：
 * - 统一缓存 `championId + mode + position` 的真实 OP.GG 构筑
 * - 并发去重：同一 key 的并发请求共享同一个 Promise
 * - 失败时保留旧缓存并把错误暴露给界面重试
 * - 非 Tauri 浏览器预览按英雄定位生成差异化预览构筑（`preview-` 前缀 source）
 */
export const useBuildsStore = defineStore('builds', () => {
  const buildsByKey = shallowRef<Record<string, ChampionBuild>>({})
  const loadingKeys = ref<Record<string, boolean>>({})
  const error = shallowRef<string | null>(null)
  const usingFallback = ref(false)

  const pending = new Map<string, Promise<ChampionBuild | null>>()

  function setLoading(key: string, loading: boolean) {
    const next = { ...loadingKeys.value }
    if (loading) next[key] = true
    else delete next[key]
    loadingKeys.value = next
  }

  function setBuild(key: string, build: ChampionBuild) {
    buildsByKey.value = { ...buildsByKey.value, [key]: build }
  }

  function buildOf(
    championId: number,
    mode: BuildMode = 'ranked',
    position?: string | null,
  ): ChampionBuild | null {
    return buildsByKey.value[buildCacheKey(championId, mode, position)] ?? null
  }

  function isLoading(
    championId: number,
    mode: BuildMode = 'ranked',
    position?: string | null,
  ): boolean {
    return Boolean(loadingKeys.value[buildCacheKey(championId, mode, position)])
  }

  const loadingAny = computed(() => Object.keys(loadingKeys.value).length > 0)

  async function fetchBuild(
    key: string,
    query: {
      championId: number
      mode: BuildMode
      position?: string | null
      forceRefresh: boolean
    },
  ): Promise<ChampionBuild | null> {
    const { championId, mode, position, forceRefresh } = query
    if (!isTauriRuntime()) {
      const preview = buildPreviewChampionBuild(championId, mode, position)
      setBuild(key, preview)
      usingFallback.value = true
      error.value = null
      return preview
    }

    try {
      const build = await championCommands.build({
        championId,
        mode,
        position: mode === 'aram' ? null : (position ?? null),
        forceRefresh,
      })
      const normalized: ChampionBuild = {
        ...build,
        championId: build.championId ?? championId,
        mode: build.mode ?? mode,
        availablePositions: Array.isArray(build.availablePositions)
          ? build.availablePositions
          : [build.position ?? 'MID'],
        summonerSpells: Array.isArray(build.summonerSpells) ? build.summonerSpells : [],
        starterItems: Array.isArray(build.starterItems) ? build.starterItems : [],
        boots: Array.isArray(build.boots) ? build.boots : [],
        coreItems: Array.isArray(build.coreItems) ? build.coreItems : [],
        skillOrder: Array.isArray(build.skillOrder) ? build.skillOrder : [],
        skillLevelOrder: Array.isArray(build.skillLevelOrder) ? build.skillLevelOrder : [],
        runeOptions: Array.isArray(build.runeOptions) ? build.runeOptions : [],
      }
      setBuild(key, normalized)
      usingFallback.value = false
      error.value = null
      return normalized
    } catch (cause) {
      error.value = toIpcError(cause).message
      return buildsByKey.value[key] ?? null
    }
  }

  /**
   * 加载英雄实时构筑：命中缓存且非强制刷新时直接返回；
   * 同一 key 的并发请求共享同一个 Promise。
   */
  function loadBuild(query: BuildQuery): Promise<ChampionBuild | null> {
    const championId = Number.isFinite(query.championId) ? Math.trunc(query.championId) : 0
    if (championId <= 0) return Promise.resolve(null)
    const mode: BuildMode = query.mode === 'aram' ? 'aram' : 'ranked'
    const position = mode === 'aram' ? null : (query.position ?? null)
    const forceRefresh = query.forceRefresh === true
    const key = buildCacheKey(championId, mode, position)

    if (!forceRefresh) {
      const cached = buildsByKey.value[key]
      if (cached) return Promise.resolve(cached)
      const inFlight = pending.get(key)
      if (inFlight) return inFlight
    }

    setLoading(key, true)
    const request = fetchBuild(key, { championId, mode, position, forceRefresh }).finally(() => {
      setLoading(key, false)
      if (pending.get(key) === request) pending.delete(key)
    })
    pending.set(key, request)
    return request
  }

  /** 手动刷新：穿透后端缓存并强制重新拉取 */
  function refreshBuild(query: Omit<BuildQuery, 'forceRefresh'>): Promise<ChampionBuild | null> {
    return loadBuild({ ...query, forceRefresh: true })
  }

  function clearError() {
    error.value = null
  }

  return {
    buildsByKey,
    loadingKeys,
    loadingAny,
    error,
    usingFallback,
    buildOf,
    isLoading,
    loadBuild,
    refreshBuild,
    clearError,
  }
})
