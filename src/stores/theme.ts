import { shallowRef } from 'vue'
import { defineStore } from 'pinia'

import { THEMES, isThemeId, type ThemeId } from '@/lib/theme'

const STORAGE_KEY = 'companion.theme'
const DEFAULT_THEME: ThemeId = 'sakura'

function applyTheme(theme: ThemeId) {
  document.documentElement.dataset.theme = theme
}

function readStoredTheme(): ThemeId {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    return isThemeId(stored) ? stored : DEFAULT_THEME
  } catch {
    // 隐私模式等场景下读不到存储：退回默认主题
    return DEFAULT_THEME
  }
}

/**
 * 主题是纯前端状态：存在 localStorage，启动时立刻生效，不用等 Rust 回话，避免闪烁。
 * 需要持久化到 SQLite 的设置不在这里，见 `stores/automation.ts`。
 */
export const useThemeStore = defineStore('theme', () => {
  const theme = shallowRef<ThemeId>(readStoredTheme())
  applyTheme(theme.value)

  function setTheme(next: ThemeId) {
    theme.value = next
    applyTheme(next)
    try {
      localStorage.setItem(STORAGE_KEY, next)
    } catch {
      // 写不进去时仅本次会话生效
    }
  }

  return { theme, themes: THEMES, setTheme }
})
