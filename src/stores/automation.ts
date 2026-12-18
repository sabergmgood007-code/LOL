import { computed, shallowRef } from 'vue'
import { defineStore } from 'pinia'

import { settingsCommands } from '@/lib/ipc/commands'
import { toIpcError } from '@/lib/ipc/errors'
import {
  addPriorityId,
  movePriorityId,
  removePriorityId,
  sanitizePriorityIds,
} from '@/lib/priority'
import { clampOpacity } from '@/lib/stats'
import type {
  AppSettings,
  AramBenchSettings,
  AutoBanSettings,
  AutoPickSettings,
  AutomationSettings,
  MascotSettings,
  PostGameSettings,
} from '@/types/ipc'

const DEFAULT_AUTO_PICK: AutoPickSettings = { enabled: false, championIds: [], lockDelayMs: 500 }
const DEFAULT_AUTO_BAN: AutoBanSettings = { enabled: false, championIds: [], banDelayMs: 1000 }
const DEFAULT_ARAM_BENCH: AramBenchSettings = {
  enabled: false,
  wishlistChampionIds: [],
  grabDelayMs: 300,
}
const DEFAULT_POST_GAME: PostGameSettings = {
  autoHonor: false,
  autoPlayAgain: false,
  autoRequeue: false,
}

const DEFAULT_AUTOMATION: AutomationSettings = {
  autoAccept: false,
  autoPick: DEFAULT_AUTO_PICK,
  autoBan: DEFAULT_AUTO_BAN,
  aramBench: DEFAULT_ARAM_BENCH,
  postGame: DEFAULT_POST_GAME,
  autoRunes: false,
  jungleTimer: false,
  autoSendFlashTime: false,
  voiceBroadcast: false,
  liveAssistant: false,
}

const DEFAULT_MASCOT: MascotSettings = {
  avatarId: 'default',
  interactionFrequency: 'normal',
  uiOpacity: 100,
}

/** 延迟滑块取 0..10000 ms 的整数 */
function normalizeDelay(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback
  return Math.min(10000, Math.max(0, Math.round(value)))
}

/**
 * 把 Rust 返回的设置补齐成完整结构：旧版本可能缺少新开关或 mascot 字段，
 * 缺失字段一律按默认值兜底，未知字段忽略。
 */
function normalizeSettings(raw: unknown): AppSettings {
  const source = (raw && typeof raw === 'object' ? raw : {}) as {
    automation?: Partial<AutomationSettings>
    mascot?: Partial<MascotSettings>
  }
  const automation = source.automation ?? {}
  const autoPick = (automation.autoPick ?? {}) as Partial<AutoPickSettings>
  const autoBan = (automation.autoBan ?? {}) as Partial<AutoBanSettings>
  const aramBench = (automation.aramBench ?? {}) as Partial<AramBenchSettings>
  const postGame = (automation.postGame ?? {}) as Partial<PostGameSettings>
  const mascot = source.mascot ?? {}

  return {
    automation: {
      autoAccept: automation.autoAccept === true,
      autoPick: {
        enabled: autoPick.enabled === true,
        championIds: sanitizePriorityIds(autoPick.championIds),
        lockDelayMs: normalizeDelay(autoPick.lockDelayMs, DEFAULT_AUTO_PICK.lockDelayMs),
      },
      autoBan: {
        enabled: autoBan.enabled === true,
        championIds: sanitizePriorityIds(autoBan.championIds),
        banDelayMs: normalizeDelay(autoBan.banDelayMs, DEFAULT_AUTO_BAN.banDelayMs),
      },
      aramBench: {
        enabled: aramBench.enabled === true,
        wishlistChampionIds: sanitizePriorityIds(aramBench.wishlistChampionIds),
        grabDelayMs: normalizeDelay(aramBench.grabDelayMs, DEFAULT_ARAM_BENCH.grabDelayMs),
      },
      postGame: {
        autoHonor: postGame.autoHonor === true,
        autoPlayAgain: postGame.autoPlayAgain === true,
        autoRequeue: postGame.autoRequeue === true,
      },
      autoRunes: automation.autoRunes === true,
      jungleTimer: automation.jungleTimer === true,
      autoSendFlashTime: automation.autoSendFlashTime === true,
      voiceBroadcast: automation.voiceBroadcast === true,
      liveAssistant: automation.liveAssistant === true,
    },
    mascot: {
      avatarId:
        typeof mascot.avatarId === 'string' && mascot.avatarId.trim()
          ? mascot.avatarId
          : DEFAULT_MASCOT.avatarId,
      interactionFrequency:
        typeof mascot.interactionFrequency === 'string' && mascot.interactionFrequency.trim()
          ? mascot.interactionFrequency
          : DEFAULT_MASCOT.interactionFrequency,
      uiOpacity: clampOpacity(
        typeof mascot.uiOpacity === 'number' ? mascot.uiOpacity : DEFAULT_MASCOT.uiOpacity,
      ),
    },
  }
}

/** 把 UI 透明度（70..100）写到根元素 CSS 变量，所有面板立刻跟着变化 */
function applyOpacityToRoot(opacity: number) {
  if (typeof document === 'undefined') return
  document.documentElement.style.setProperty('--card-opacity', String(clampOpacity(opacity) / 100))
}

export type PriorityListTarget = 'autoPick' | 'autoBan' | 'aramBench'
export type PriorityDirection = 'up' | 'down'

/**
 * 统一设置（自动化 + 看板娘）。Rust 是唯一的持久化方（SQLite），这里只持有一份副本：
 * 修改时先乐观更新界面，再交给 Rust 落盘，失败则回滚。
 */
export const useAutomationStore = defineStore('automation', () => {
  const settings = shallowRef<AppSettings | null>(null)
  /** 加载失败的提示；此时界面退回本地默认设置继续可用 */
  const loadError = shallowRef<string | null>(null)
  /** 最近一次保存失败的提示 */
  const saveError = shallowRef<string | null>(null)
  const saving = shallowRef(false)
  /** 是否处于本地默认设置兜底状态（例如浏览器里直接预览、后端暂不可用） */
  const usingFallback = shallowRef(false)

  applyOpacityToRoot(DEFAULT_MASCOT.uiOpacity)

  const loaded = computed(() => settings.value !== null)
  const automation = computed<AutomationSettings>(
    () => settings.value?.automation ?? DEFAULT_AUTOMATION,
  )
  const mascot = computed<MascotSettings>(() => settings.value?.mascot ?? DEFAULT_MASCOT)
  const autoAccept = computed(() => automation.value.autoAccept)
  const autoPick = computed(() => automation.value.autoPick)
  const autoBan = computed(() => automation.value.autoBan)
  const aramBench = computed(() => automation.value.aramBench)
  const postGame = computed(() => automation.value.postGame)
  const autoRunes = computed(() => automation.value.autoRunes)
  const jungleTimer = computed(() => automation.value.jungleTimer)
  const autoSendFlashTime = computed(() => automation.value.autoSendFlashTime)
  const voiceBroadcast = computed(() => automation.value.voiceBroadcast)
  const liveAssistant = computed(() => automation.value.liveAssistant)

  let loading: Promise<void> | null = null
  // 每次修改加一；用于识别"这次保存的结果是不是已经被更新的修改覆盖"
  let editVersion = 0

  async function fetchSettings(): Promise<void> {
    try {
      const next = normalizeSettings(await settingsCommands.get())
      settings.value = next
      loadError.value = null
      usingFallback.value = false
      applyOpacityToRoot(next.mascot.uiOpacity)
    } catch (cause) {
      // 浏览器无 Tauri 预览或后端暂不可用：用默认设置兜底保持界面可用，并记录提示
      const fallback = normalizeSettings(null)
      settings.value = fallback
      loadError.value = toIpcError(cause).message
      usingFallback.value = true
      applyOpacityToRoot(fallback.mascot.uiOpacity)
    }
  }

  /** 首次调用时从 Rust 加载；并发调用共享同一个请求，失败后下次调用会重试。 */
  function ensureLoaded(): Promise<void> {
    if (loaded.value && !usingFallback.value) return Promise.resolve()
    if (!loading) {
      loading = fetchSettings().finally(() => {
        loading = null
      })
    }
    return loading
  }

  async function persist(mutator: (current: AppSettings) => AppSettings) {
    const previous = settings.value
    if (!previous) return

    const next = normalizeSettings(mutator(previous))
    settings.value = next
    applyOpacityToRoot(next.mascot.uiOpacity)
    const version = ++editVersion
    saving.value = true
    saveError.value = null

    try {
      const saved = normalizeSettings(await settingsCommands.update(next))
      // 期间用户又改了一次：保留更新的值，不用这次的结果覆盖
      if (version === editVersion) {
        settings.value = saved
        applyOpacityToRoot(saved.mascot.uiOpacity)
      }
    } catch (cause) {
      if (version === editVersion) {
        settings.value = previous
        applyOpacityToRoot(previous.mascot.uiOpacity)
        saveError.value = toIpcError(cause).message
      }
    } finally {
      if (version === editVersion) saving.value = false
    }
  }

  // —— 自动化开关 ——

  function updateAutomation(patch: Partial<AutomationSettings>) {
    return persist((s) => ({ ...s, automation: { ...s.automation, ...patch } }))
  }

  function setAutoAccept(enabled: boolean) {
    return updateAutomation({ autoAccept: enabled })
  }

  function setAutoRunes(enabled: boolean) {
    return updateAutomation({ autoRunes: enabled })
  }

  function setJungleTimer(enabled: boolean) {
    return updateAutomation({ jungleTimer: enabled })
  }

  function setAutoSendFlashTime(enabled: boolean) {
    return updateAutomation({ autoSendFlashTime: enabled })
  }

  function setVoiceBroadcast(enabled: boolean) {
    return updateAutomation({ voiceBroadcast: enabled })
  }

  function setLiveAssistant(enabled: boolean) {
    return updateAutomation({ liveAssistant: enabled })
  }

  // —— 结构化设置更新动作（patch 合并 + 字段清洗） ——

  function setAutoPick(patch: Partial<AutoPickSettings>) {
    return persist((s) => {
      const current = s.automation.autoPick
      return {
        ...s,
        automation: {
          ...s.automation,
          autoPick: {
            enabled: patch.enabled ?? current.enabled,
            championIds:
              patch.championIds !== undefined
                ? sanitizePriorityIds(patch.championIds)
                : current.championIds,
            lockDelayMs:
              patch.lockDelayMs !== undefined
                ? normalizeDelay(patch.lockDelayMs, current.lockDelayMs)
                : current.lockDelayMs,
          },
        },
      }
    })
  }

  function setAutoBan(patch: Partial<AutoBanSettings>) {
    return persist((s) => {
      const current = s.automation.autoBan
      return {
        ...s,
        automation: {
          ...s.automation,
          autoBan: {
            enabled: patch.enabled ?? current.enabled,
            championIds:
              patch.championIds !== undefined
                ? sanitizePriorityIds(patch.championIds)
                : current.championIds,
            banDelayMs:
              patch.banDelayMs !== undefined
                ? normalizeDelay(patch.banDelayMs, current.banDelayMs)
                : current.banDelayMs,
          },
        },
      }
    })
  }

  function setAramBench(patch: Partial<AramBenchSettings>) {
    return persist((s) => {
      const current = s.automation.aramBench
      return {
        ...s,
        automation: {
          ...s.automation,
          aramBench: {
            enabled: patch.enabled ?? current.enabled,
            wishlistChampionIds:
              patch.wishlistChampionIds !== undefined
                ? sanitizePriorityIds(patch.wishlistChampionIds)
                : current.wishlistChampionIds,
            grabDelayMs:
              patch.grabDelayMs !== undefined
                ? normalizeDelay(patch.grabDelayMs, current.grabDelayMs)
                : current.grabDelayMs,
          },
        },
      }
    })
  }

  function setPostGame(patch: Partial<PostGameSettings>) {
    return persist((s) => {
      const current = s.automation.postGame
      return {
        ...s,
        automation: {
          ...s.automation,
          postGame: {
            autoHonor: patch.autoHonor ?? current.autoHonor,
            autoPlayAgain: patch.autoPlayAgain ?? current.autoPlayAgain,
            autoRequeue: patch.autoRequeue ?? current.autoRequeue,
          },
        },
      }
    })
  }

  function setAutoPickEnabled(enabled: boolean) {
    return setAutoPick({ enabled })
  }

  function setAutoPickChampionIds(ids: number[]) {
    return setAutoPick({ championIds: ids })
  }

  function toggleAutoPickChampion(championId: number) {
    const current = settings.value?.automation.autoPick.championIds ?? []
    const nextIds = current.includes(championId)
      ? removePriorityId(current, championId)
      : addPriorityId(current, championId)
    return setAutoPick({ championIds: nextIds })
  }

  // —— 任意英雄优先队列（自动选人 / 自动禁用 / 大乱斗心愿单） ——

  function currentList(target: PriorityListTarget): number[] {
    const current = settings.value?.automation
    if (!current) return []
    if (target === 'autoPick') return current.autoPick.championIds
    if (target === 'autoBan') return current.autoBan.championIds
    return current.aramBench.wishlistChampionIds
  }

  function persistPriorityList(target: PriorityListTarget, nextIds: number[]) {
    if (target === 'autoPick') return setAutoPick({ championIds: nextIds })
    if (target === 'autoBan') return setAutoBan({ championIds: nextIds })
    return setAramBench({ wishlistChampionIds: nextIds })
  }

  /** 把英雄加入指定优先队列末尾（去重） */
  function addPriority(target: PriorityListTarget, championId: number) {
    return persistPriorityList(target, addPriorityId(currentList(target), championId))
  }

  /** 从指定优先队列移除英雄 */
  function removePriority(target: PriorityListTarget, championId: number) {
    return persistPriorityList(target, removePriorityId(currentList(target), championId))
  }

  /** 上移 / 下移指定优先队列里的英雄 */
  function movePriority(
    target: PriorityListTarget,
    championId: number,
    direction: PriorityDirection,
  ) {
    return persistPriorityList(target, movePriorityId(currentList(target), championId, direction))
  }

  // —— 看板娘个性化 ——

  function updateMascot(patch: Partial<MascotSettings>) {
    return persist((s) => ({
      ...s,
      mascot: {
        ...s.mascot,
        ...patch,
        uiOpacity: clampOpacity(patch.uiOpacity ?? s.mascot.uiOpacity),
      },
    }))
  }

  return {
    settings,
    loadError,
    saveError,
    saving,
    loaded,
    usingFallback,
    automation,
    mascot,
    autoAccept,
    autoPick,
    autoBan,
    aramBench,
    postGame,
    autoRunes,
    jungleTimer,
    autoSendFlashTime,
    voiceBroadcast,
    liveAssistant,
    // 动作
    ensureLoaded,
    setAutoAccept,
    setAutoRunes,
    setJungleTimer,
    setAutoSendFlashTime,
    setVoiceBroadcast,
    setLiveAssistant,
    setAutoPick,
    setAutoBan,
    setAramBench,
    setPostGame,
    setAutoPickEnabled,
    setAutoPickChampionIds,
    toggleAutoPickChampion,
    addPriority,
    removePriority,
    movePriority,
    updateMascot,
  }
})
