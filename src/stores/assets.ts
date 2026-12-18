import { computed, shallowRef } from 'vue'
import { defineStore } from 'pinia'

import { FALLBACK_CHAMPIONS } from '@/lib/demo'
import { assetsCommands } from '@/lib/ipc/commands'
import { toIpcError } from '@/lib/ipc/errors'
import type { AssetVersion, ChampionRecord, SyncReport } from '@/types/ipc'

/**
 * Data Dragon 静态资源（英雄表与资源版本）。
 * 英雄表优先来自后端 SQLite；未连接后端 / 浏览器预览时退回内置常用英雄兜底表并标注。
 */
export const useAssetsStore = defineStore('assets', () => {
  const champions = shallowRef<ChampionRecord[]>([])
  const versions = shallowRef<AssetVersion[]>([])
  const loading = shallowRef(false)
  const syncing = shallowRef(false)
  const error = shallowRef<string | null>(null)
  const usingFallback = shallowRef(false)
  const lastSync = shallowRef<SyncReport | null>(null)

  const loaded = computed(() => champions.value.length > 0)
  const championVersion = computed(
    () => versions.value.find((item) => item.kind === 'champion')?.version ?? null,
  )

  let championsRequest: Promise<void> | null = null

  async function fetchChampions(): Promise<void> {
    try {
      const list = await assetsCommands.listChampions()
      if (list.length > 0) {
        champions.value = list
        usingFallback.value = false
        error.value = null
        return
      }
      // 同步表为空：先用兜底表占位，让界面不至于空白
      champions.value = [...FALLBACK_CHAMPIONS]
      usingFallback.value = true
    } catch (cause) {
      champions.value = [...FALLBACK_CHAMPIONS]
      usingFallback.value = true
      error.value = toIpcError(cause).message
    }
  }

  /** 加载英雄表；并发调用共享同一个请求，成功加载真实表后不再重复请求 */
  function loadChampions(force = false): Promise<void> {
    if (!force && loaded.value && !usingFallback.value) return Promise.resolve()
    if (championsRequest && !force) return championsRequest
    loading.value = true
    const request = fetchChampions().finally(() => {
      loading.value = false
      if (championsRequest === request) championsRequest = null
    })
    championsRequest = request
    return request
  }

  /** 读取各静态资源版本（Data Dragon 版本、更新时间） */
  async function loadVersions(): Promise<void> {
    try {
      versions.value = await assetsCommands.versions()
    } catch (cause) {
      error.value ??= toIpcError(cause).message
    }
  }

  /** 手动同步英雄表；成功后刷新版本列表与英雄表 */
  async function syncChampions(): Promise<SyncReport | null> {
    if (syncing.value) return null
    syncing.value = true
    error.value = null
    try {
      const report = await assetsCommands.syncChampions()
      lastSync.value = report
      await loadVersions()
      await loadChampions(true)
      return report
    } catch (cause) {
      error.value = toIpcError(cause).message
      return null
    } finally {
      syncing.value = false
    }
  }

  function findChampion(alias: string): ChampionRecord | undefined {
    const target = alias.trim().toLowerCase()
    return champions.value.find((item) => item.alias.toLowerCase() === target)
  }

  function findChampionById(championId: number): ChampionRecord | undefined {
    return champions.value.find((item) => item.id === championId)
  }

  function championName(alias: string): string {
    return findChampion(alias)?.name ?? alias
  }

  return {
    champions,
    versions,
    loading,
    syncing,
    error,
    usingFallback,
    lastSync,
    loaded,
    championVersion,
    loadChampions,
    loadVersions,
    syncChampions,
    findChampion,
    findChampionById,
    championName,
  }
})
