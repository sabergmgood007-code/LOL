<script setup lang="ts">
import { getCurrentWindow, type Window } from '@tauri-apps/api/window'

import AppIcon from '@/components/icons/AppIcon.vue'
import { useThemeStore } from '@/stores/theme'

const themeStore = useThemeStore()

// 直接用浏览器打开（没有 Tauri 外壳）时 getCurrentWindow 会同步抛错，
// 在 Tauri 中窗口操作返回的 Promise 也可能被拒绝；统一用 async/await 接住
async function withWindow(action: (window: Window) => Promise<unknown>) {
  try {
    await action(getCurrentWindow())
  } catch {
    // 不在 Tauri 中运行，或窗口操作被拒绝，忽略即可
  }
}

const minimize = () => withWindow((window) => window.minimize())
const toggleMaximize = () => withWindow((window) => window.toggleMaximize())
const close = () => withWindow((window) => window.close())
</script>

<template>
  <!-- 整条标题栏都是窗口拖拽区；内部元素不接收指针事件，按下时事件才会落到这里 -->
  <header class="titlebar" data-tauri-drag-region>
    <div class="titlebar-brand">
      <svg class="titlebar-mark" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path
          d="M12 2.6 20.5 7.5v9L12 21.4 3.5 16.5v-9Z"
          fill="none"
          stroke="currentColor"
          stroke-width="1.6"
          stroke-linejoin="round"
        />
        <path d="M12 7.2 16 12l-4 4.8L8 12Z" fill="currentColor" />
      </svg>
      <span class="titlebar-name">峡谷伴侣</span>
    </div>

    <div class="titlebar-theme" role="radiogroup" aria-label="主题">
      <button
        v-for="theme in themeStore.themes"
        :key="theme.id"
        type="button"
        role="radio"
        class="theme-option"
        :class="{ 'is-active': themeStore.theme === theme.id }"
        :aria-checked="themeStore.theme === theme.id"
        :aria-label="theme.label"
        :title="theme.label"
        @click="themeStore.setTheme(theme.id)"
      >
        <AppIcon :name="theme.icon" :size="16" />
      </button>
    </div>

    <div class="titlebar-controls">
      <button type="button" class="window-button" aria-label="最小化" @click="minimize">
        <AppIcon name="minimize" />
      </button>
      <button type="button" class="window-button" aria-label="最大化或还原" @click="toggleMaximize">
        <AppIcon name="maximize" />
      </button>
      <button type="button" class="window-button is-close" aria-label="关闭" @click="close">
        <AppIcon name="close" />
      </button>
    </div>
  </header>
</template>

<style scoped>
.titlebar {
  display: flex;
  align-items: center;
  gap: 16px;
  height: 40px;
  padding-left: 16px;
  color: var(--muted);
  user-select: none;
}

.titlebar-brand {
  display: flex;
  align-items: center;
  gap: 8px;
  pointer-events: none;
}

.titlebar-mark {
  width: 18px;
  height: 18px;
  color: var(--accent-ink);
}

.titlebar-name {
  font-size: 13px;
  font-weight: 500;
  letter-spacing: 0.02em;
  color: var(--ink);
}

.titlebar-theme {
  display: flex;
  gap: 2px;
  margin-left: auto;
  padding: 2px;
  border-radius: 999px;
  background-color: var(--surface);
  border: 1px solid var(--line);
}

.theme-option {
  display: grid;
  place-items: center;
  width: 28px;
  height: 24px;
  padding: 0;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: var(--muted);
  cursor: pointer;
  transition:
    background-color 150ms ease,
    color 150ms ease;
}

.theme-option:hover {
  color: var(--ink);
}

.theme-option.is-active {
  background-color: var(--surface-strong);
  color: var(--accent-ink);
}

.titlebar-controls {
  display: flex;
}

.window-button {
  display: grid;
  place-items: center;
  width: 44px;
  height: 32px;
  padding: 0;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--muted);
  cursor: pointer;
  transition:
    background-color 100ms ease-out,
    color 100ms ease-out;
}

.window-button:hover {
  background-color: var(--surface-strong);
  color: var(--ink);
}

.window-button.is-close:hover {
  background-color: var(--danger);
  color: #ffffff;
}
</style>
