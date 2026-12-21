import { computed, ref, shallowRef } from 'vue'
import { defineStore } from 'pinia'

import {
  buildPreviewBalanceMap,
  buildPreviewChampionBuild,
  buildPreviewTierList,
  getPreviewAugments,
} from '@/lib/aram'
import { aramCommands } from '@/lib/ipc/commands'
import { toIpcError } from '@/lib/ipc/errors'
import type {
  AramBalanceMap,
  AramChampionBuild,
  AramChampionRank,
  AramTierList,
  AugmentRecord,
  SyncReport,
} from '@/types/ipc'

/** 浏览器直接预览（没有 Tauri 注入）时使用预览兜底数据；真实 Tauri 环境始终拉取后端 */
function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window
}

/**
 * 大乱斗榜与海克斯强化符文数据层：
 * - 榜单、词典、单英雄构筑均带内存缓存
 * - 浏览器无 Tauri 预览时回退到确定性预览数据，并标记 `usingFallback = true`
 * - 真实 Tauri 环境只调用 Rust IPC，失败时把错误暴露给界面重试
 */
export const useAramStore = defineStore('aram', () => {
  const tierList = shallowRef<AramTierList | null>(null)
  const balanceMap = shallowRef<AramBalanceMap | null>(null)
  const augments = shallowRef<AugmentRecord[]>([])
  const buildsByChampionId = shallowRef<Record<number, AramChampionBuild>>({})
  const loadingTier = ref(false)
  const loadingAugments = ref(false)
  const loadingBuildIds = ref<Record<number, boolean>>({})
  const syncingAugments = ref(false)
  const error = shallowRef<string | null>(null)
  const usingFallback = ref(false)
  /** 局内三选一对比器槽位（最多 3 枚，跨视图保留） */
  const compareSlots = shallowRef<Array<AugmentRecord | null>>([null, null, null])

  const augmentById = computed<Map<number, AugmentRecord>>(
    () => new Map(augments.value.map((augment) => [augment.id, augment])),
  )
  const rankByChampionId = computed<Map<number, AramChampionRank>>(() => {
    const map = new Map<number, AramChampionRank>()
    for (const rank of tierList.value?.champions ?? []) map.set(rank.championId, rank)
    return map
  })
  const hasTierList = computed(() => (tierList.value?.champions.length ?? 0) > 0)

  let tierRequest: Promise<void> | null = null
  let augmentRequest: Promise<void> | null = null
  let balanceRequest: Promise<void> | null = null
  const buildRequests = new Map<number, Promise<AramChampionBuild | null>>()

  function setBuildLoading(championId: number, loading: boolean) {
    const next = { ...loadingBuildIds.value }
    if (loading) next[championId] = true
    else delete next[championId]
    loadingBuildIds.value = next
  }

  function usePreviewTierList() {
    tierList.value = buildPreviewTierList()
    usingFallback.value = true
    error.value = null
  }

  function usePreviewAugments() {
    augments.value = getPreviewAugments()
    usingFallback.value = true
  }

  function usePreviewBalanceMap() {
    balanceMap.value = buildPreviewBalanceMap()
    usingFallback.value = true
  }

  async function fetchTierList(forceRefresh: boolean): Promise<void> {
    if (!isTauriRuntime()) {
      usePreviewTierList()
      return
    }
    loadingTier.value = true
    error.value = null
    try {
      const result = await aramCommands.tierList(forceRefresh)
      tierList.value = {
        updatedAt: result.updatedAt,
        source: result.source,
        champions: Array.isArray(result.champions) ? result.champions : [],
      }
      usingFallback.value = false
      error.value = null
    } catch (cause) {
      error.value = toIpcError(cause).message
    } finally {
      loadingTier.value = false
    }
  }

  /** 首次进入页面时加载榜单；并发调用共享同一个请求 */
  function ensureTierListLoaded(): Promise<void> {
    if (hasTierList.value) return Promise.resolve()
    if (tierRequest) return tierRequest
    const request = fetchTierList(false).finally(() => {
      if (tierRequest === request) tierRequest = null
    })
    tierRequest = request
    return request
  }

  /** 手动刷新榜单（forceRefresh=true，穿透后端缓存） */
  async function refreshTierList(): Promise<void> {
    if (loadingTier.value) return
    if (tierRequest) await tierRequest
    await fetchTierList(true)
  }

  async function fetchAugments(): Promise<void> {
    if (!isTauriRuntime()) {
      usePreviewAugments()
      return
    }
    loadingAugments.value = true
    try {
      const list = await aramCommands.listAugments(true)
      augments.value = Array.isArray(list) ? list : []
      usingFallback.value = false
    } catch (cause) {
      error.value ??= toIpcError(cause).message
    } finally {
      loadingAugments.value = false
    }
  }

  async function fetchBalanceMap(forceRefresh: boolean): Promise<void> {
    if (!isTauriRuntime()) {
      usePreviewBalanceMap()
      return
    }
    try {
      const result = await aramCommands.balanceMap(forceRefresh)
      balanceMap.value = {
        patch: result.patch ?? null,
        updatedAt: result.updatedAt,
        source: result.source,
        champions: result.champions && typeof result.champions === 'object' ? result.champions : {},
      }
    } catch {
      // 平衡修正表是可选增强数据：失败时保留内联在榜单 / 构筑里的 balance，不打断主流程
      balanceMap.value = null
    }
  }

  /** 加载全英雄大乱斗平衡修正表（可选；内联在榜单与构筑里的 balance 优先） */
  function ensureBalanceMapLoaded(forceRefresh = false): Promise<void> {
    if (balanceMap.value && !forceRefresh) return Promise.resolve()
    if (balanceRequest && !forceRefresh) return balanceRequest
    const request = fetchBalanceMap(forceRefresh).finally(() => {
      if (balanceRequest === request) balanceRequest = null
    })
    balanceRequest = request
    return request
  }

  /** 加载海克斯中文词典（用于强化卡补全、战绩页图标与个人统计） */
  function ensureAugmentsLoaded(): Promise<void> {
    if (augments.value.length > 0) return Promise.resolve()
    if (augmentRequest) return augmentRequest
    const request = fetchAugments().finally(() => {
      if (augmentRequest === request) augmentRequest = null
    })
    augmentRequest = request
    return request
  }

  async function fetchChampionBuild(
    championId: number,
    forceRefresh: boolean,
  ): Promise<AramChampionBuild | null> {
    if (!Number.isFinite(championId) || championId <= 0) return null
    const id = Math.trunc(championId)

    if (!isTauriRuntime()) {
      const build = buildPreviewChampionBuild(id)
      buildsByChampionId.value = { ...buildsByChampionId.value, [id]: build }
      usingFallback.value = true
      return build
    }

    try {
      const build = await aramCommands.championBuild(id, forceRefresh)
      buildsByChampionId.value = { ...buildsByChampionId.value, [id]: build }
      error.value = null
      return build
    } catch (cause) {
      error.value = toIpcError(cause).message
      return buildsByChampionId.value[id] ?? null
    }
  }

  /** 加载单英雄构筑与最佳海克斯；命中缓存且非强制刷新时直接返回 */
  function loadChampionBuild(
    championId: number,
    forceRefresh = false,
  ): Promise<AramChampionBuild | null> {
    if (!Number.isFinite(championId) || championId <= 0) return Promise.resolve(null)
    const id = Math.trunc(championId)
    const cached = buildsByChampionId.value[id]
    if (cached && !forceRefresh) return Promise.resolve(cached)
    const pending = buildRequests.get(id)
    if (pending && !forceRefresh) return pending

    setBuildLoading(id, true)
    const request = fetchChampionBuild(id, forceRefresh).finally(() => {
      setBuildLoading(id, false)
      if (buildRequests.get(id) === request) buildRequests.delete(id)
    })
    buildRequests.set(id, request)
    return request
  }

  /** 同步海克斯词典（刷新中文名 / 图标）后重新拉取列表 */
  async function syncAugments(): Promise<SyncReport | null> {
    if (syncingAugments.value) return null
    if (!isTauriRuntime()) {
      usePreviewAugments()
      return {
        kind: 'augments',
        fromVersion: null,
        toVersion: '预览示例',
        records: augments.value.length,
        updated: false,
      }
    }
    syncingAugments.value = true
    error.value = null
    try {
      const report = await aramCommands.syncAugments()
      await fetchAugments()
      return report
    } catch (cause) {
      error.value = toIpcError(cause).message
      return null
    } finally {
      syncingAugments.value = false
    }
  }

  function rankOf(championId: number): AramChampionRank | null {
    return rankByChampionId.value.get(championId) ?? null
  }

  function buildOf(championId: number): AramChampionBuild | null {
    return buildsByChampionId.value[championId] ?? null
  }

  // —— 局内三选一对比器槽位 ——

  function normalizeSlots(
    slots: readonly (AugmentRecord | null | undefined)[],
  ): Array<AugmentRecord | null> {
    const next: Array<AugmentRecord | null> = [null, null, null]
    slots.slice(0, 3).forEach((slot, index) => {
      next[index] = slot ?? null
    })
    return next
  }

  function setCompareSlot(index: number, augment: AugmentRecord | null) {
    if (!Number.isInteger(index) || index < 0 || index > 2) return
    const next = [...compareSlots.value]
    next[index] = augment
    compareSlots.value = next
  }

  function setCompareSlots(slots: readonly (AugmentRecord | null | undefined)[]) {
    compareSlots.value = normalizeSlots(slots)
  }

  function clearCompareSlots() {
    compareSlots.value = [null, null, null]
  }

  /** 加入对比：已存在返回原槽位；否则填首个空槽，满槽时替换第 3 槽 */
  function addToCompare(augment: AugmentRecord | null | undefined): number | null {
    if (!augment) return null
    const existingIndex = compareSlots.value.findIndex((slot) => slot?.id === augment.id)
    if (existingIndex >= 0) return existingIndex
    const next = [...compareSlots.value]
    let target = next.findIndex((slot) => slot === null)
    if (target < 0) target = next.length - 1
    next[target] = augment
    compareSlots.value = next
    return target
  }

  /** 卡片「+ 对比 / 已选对比」切换：已选则移出，否则加入首个空槽 */
  function toggleCompare(
    augment: AugmentRecord | null | undefined,
  ): 'added' | 'removed' | 'replaced' {
    if (!augment) return 'removed'
    const existingIndex = compareSlots.value.findIndex((slot) => slot?.id === augment.id)
    if (existingIndex >= 0) {
      const next = [...compareSlots.value]
      next[existingIndex] = null
      compareSlots.value = next
      return 'removed'
    }
    const hadEmpty = compareSlots.value.some((slot) => slot === null)
    addToCompare(augment)
    return hadEmpty ? 'added' : 'replaced'
  }

  function removeCompareSlot(index: number) {
    setCompareSlot(index, null)
  }

  function isInCompare(augment: AugmentRecord | null | undefined): boolean {
    if (!augment) return false
    return compareSlots.value.some((slot) => slot?.id === augment.id)
  }

  return {
    tierList,
    balanceMap,
    augments,
    augmentById,
    buildsByChampionId,
    compareSlots,
    loadingTier,
    loadingAugments,
    loadingBuildIds,
    syncingAugments,
    error,
    usingFallback,
    hasTierList,
    // 动作
    ensureTierListLoaded,
    refreshTierList,
    ensureBalanceMapLoaded,
    ensureAugmentsLoaded,
    loadChampionBuild,
    syncAugments,
    rankOf,
    buildOf,
    setCompareSlot,
    setCompareSlots,
    clearCompareSlots,
    addToCompare,
    toggleCompare,
    removeCompareSlot,
    isInCompare,
  }
})
