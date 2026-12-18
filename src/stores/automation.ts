import { computed, shallowRef } from 'vue'
import { defineStore } from 'pinia'

import { settingsCommands } from '@/lib/ipc/commands'
import { toIpcError } from '@/lib/ipc/errors'
import type { AppSettings } from '@/types/ipc'

/**
 * 自动化设置。Rust 是唯一的持久化方（SQLite），这里只持有一份副本：
 * 修改时先乐观更新界面，再交给 Rust 落盘，失败则回滚。
 */
export const useAutomationStore = defineStore('automation', () => {
  const settings = shallowRef<AppSettings | null>(null)
  /** 加载失败的提示 */
  const loadError = shallowRef<string | null>(null)
  /** 最近一次保存失败的提示 */
  const saveError = shallowRef<string | null>(null)
  const saving = shallowRef(false)

  const loaded = computed(() => settings.value !== null)
  const autoAccept = computed(() => settings.value?.automation.autoAccept ?? false)

  let loading: Promise<void> | null = null
  // 每次修改加一；用于识别"这次保存的结果是不是已经被更新的修改覆盖"
  let editVersion = 0

  /** 首次调用时从 Rust 加载；并发调用共享同一个请求，失败后下次调用会重试。 */
  function ensureLoaded(): Promise<void> {
    if (!loading) {
      loading = (async () => {
        try {
          settings.value = await settingsCommands.get()
          loadError.value = null
        } catch (cause) {
          loadError.value = toIpcError(cause).message
        } finally {
          loading = null
        }
      })()
    }
    return loading
  }

  async function setAutoAccept(enabled: boolean) {
    const previous = settings.value
    if (!previous) return

    // 乐观更新：开关立刻跟随用户操作
    const next: AppSettings = {
      ...previous,
      automation: { ...previous.automation, autoAccept: enabled },
    }
    settings.value = next
    const version = ++editVersion
    saving.value = true
    saveError.value = null

    try {
      const saved = await settingsCommands.update(next)
      // 期间用户又改了一次：保留更新的值，不用这次的结果覆盖
      if (version === editVersion) settings.value = saved
    } catch (cause) {
      if (version === editVersion) {
        settings.value = previous
        saveError.value = toIpcError(cause).message
      }
    } finally {
      if (version === editVersion) saving.value = false
    }
  }

  return { settings, loadError, saveError, saving, loaded, autoAccept, ensureLoaded, setAutoAccept }
})
