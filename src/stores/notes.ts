import { computed, ref, shallowRef } from 'vue'
import { defineStore } from 'pinia'

import { notesCommands } from '@/lib/ipc/commands'
import { toIpcError } from '@/lib/ipc/errors'
import { indexNotes, normalizeNotes, sortNotesDesc } from '@/lib/notes'
import type { PlayerNote } from '@/types/ipc'

const FALLBACK_KEY = 'akari.playerNotes.fallback'

/** 浏览器预览（没有 Tauri 运行时）时把备注存在 localStorage，保证完整增删改查 */
function hasTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window
}

let memoryFallback: PlayerNote[] = []

function readFallback(): PlayerNote[] {
  if (typeof localStorage === 'undefined') return normalizeNotes(memoryFallback)
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(FALLBACK_KEY) ?? '[]')
    return normalizeNotes(raw)
  } catch {
    return normalizeNotes(memoryFallback)
  }
}

function writeFallback(notes: readonly PlayerNote[]) {
  memoryFallback = notes.map((note) => ({ ...note }))
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(FALLBACK_KEY, JSON.stringify(notes))
  } catch {
    // 隐私模式等场景下写不进去：本次会话仍由内存兜底
  }
}

/**
 * 玩家本地备注库。
 * 桌面端以 Rust SQLite 为唯一持久化方；浏览器预览自动回退 localStorage，
 * 界面无需感知差异，保存 / 删除后立即更新内存索引。
 */
export const useNotesStore = defineStore('notes', () => {
  const notes = shallowRef<PlayerNote[]>([])
  const byPuuid = shallowRef<Record<string, PlayerNote>>({})
  const loaded = ref(false)
  const pending = ref(0)
  const error = shallowRef<string | null>(null)
  const usingFallback = ref(false)

  const saving = computed(() => pending.value > 0)

  let loading: Promise<void> | null = null

  function applyList(list: readonly PlayerNote[]) {
    const sorted = sortNotesDesc(list)
    notes.value = sorted
    byPuuid.value = indexNotes(sorted)
    loaded.value = true
  }

  function applyFallback() {
    const list = readFallback()
    applyList(list)
    usingFallback.value = true
  }

  async function loadFromBackend(): Promise<void> {
    if (!hasTauriRuntime()) {
      applyFallback()
      error.value = null
      return
    }
    try {
      const list = await notesCommands.list()
      applyList(normalizeNotes(list))
      usingFallback.value = false
      error.value = null
    } catch (cause) {
      applyFallback()
      error.value = toIpcError(cause).message
    }
  }

  /** 首次加载；并发调用共享同一个请求 */
  function ensureLoaded(): Promise<void> {
    if (loaded.value) return Promise.resolve()
    if (!loading) {
      loading = loadFromBackend().finally(() => {
        loading = null
      })
    }
    return loading
  }

  /** 重新从后端（或本地缓存）拉取全部备注 */
  async function refresh(): Promise<void> {
    await loadFromBackend()
  }

  function persistLocal(list: readonly PlayerNote[]) {
    applyList(list)
    writeFallback(notes.value)
    loaded.value = true
    usingFallback.value = true
  }

  /** 新增或覆盖某位玩家的备注；保存失败返回 null */
  async function upsert(puuid: string, tag: string, note: string): Promise<PlayerNote | null> {
    const id = puuid.trim()
    if (!id) {
      error.value = '缺少玩家 PUUID，无法保存备注'
      return null
    }
    const next: PlayerNote = {
      puuid: id,
      tag: tag.trim(),
      note: note.trim(),
      updatedAt: Date.now(),
    }

    if (!hasTauriRuntime() || usingFallback.value) {
      const merged = [...notes.value.filter((item) => item.puuid !== id), next]
      persistLocal(merged)
      error.value = null
      return next
    }

    pending.value += 1
    error.value = null
    try {
      const saved = normalizeNotes([await notesCommands.upsert(id, next.tag, next.note)])[0] ?? next
      const merged = [...notes.value.filter((item) => item.puuid !== saved.puuid), saved]
      applyList(merged)
      return saved
    } catch (cause) {
      error.value = toIpcError(cause).message
      return null
    } finally {
      pending.value -= 1
    }
  }

  /** 删除某位玩家的备注 */
  async function remove(puuid: string): Promise<boolean> {
    const id = puuid.trim()
    if (!id) return false

    if (!hasTauriRuntime() || usingFallback.value) {
      persistLocal(notes.value.filter((item) => item.puuid !== id))
      error.value = null
      return true
    }

    pending.value += 1
    error.value = null
    try {
      await notesCommands.delete(id)
      applyList(notes.value.filter((item) => item.puuid !== id))
      return true
    } catch (cause) {
      error.value = toIpcError(cause).message
      return false
    } finally {
      pending.value -= 1
    }
  }

  /** 读取某位玩家的备注；不存在返回 null */
  function noteOf(puuid: string): PlayerNote | null {
    if (!puuid) return null
    return byPuuid.value[puuid] ?? null
  }

  return {
    notes,
    byPuuid,
    loaded,
    saving,
    error,
    usingFallback,
    ensureLoaded,
    refresh,
    upsert,
    remove,
    noteOf,
  }
})
