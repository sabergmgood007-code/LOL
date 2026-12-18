<script setup lang="ts">
import { getCurrentWindow, type Window } from '@tauri-apps/api/window'
import { storeToRefs } from 'pinia'

import AppIcon from '@/components/icons/AppIcon.vue'
import { THEMES } from '@/lib/theme'
import { useThemeStore } from '@/stores/theme'

const themeStore = useThemeStore()
const { theme } = storeToRefs(themeStore)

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
  <!-- 整条标题栏都是窗口拖拽区；内部按钮正常接收点击 -->
  <header class="titlebar" data-tauri-drag-region>
    <div class="titlebar-brand" data-tauri-drag-region>
      <span class="titlebar-name">League Akari</span>
      <span class="titlebar-sub">峡谷伴侣</span>
    </div>

    <div class="titlebar-theme" role="radiogroup" aria-label="主题">
      <button
        v-for="item in THEMES"
        :key="item.id"
        type="button"
        role="radio"
        class="theme-option"
        :class="{ 'is-active': theme === item.id }"
        :aria-checked="theme === item.id"
        :aria-label="item.label"
        :title="item.label"
        @click="themeStore.setTheme(item.id)"
      >
        <AppIcon :name="item.icon" :size="15" />
      </button>
    </div>

    <div class="titlebar-controls">
      <button type="button" class="window-button" aria-label="最小化" @click="minimize">
        <AppIcon name="minimize" :size="15" />
      </button>
      <button type="button" class="window-button" aria-label="最大化或还原" @click="toggleMaximize">
        <AppIcon name="maximize" :size="14" />
      </button>
      <button type="button" class="window-button is-close" aria-label="关闭" @click="close">
        <AppIcon name="close" :size="15" />
      </button>
    </div>
  </header>
</template>

<style scoped>
.titlebar {
  display: flex;
  align-items: center;
  gap: 14px;
  height: 36px;
  padding-left: 18px;
  color: var(--muted);
  user-select: none;
}

.titlebar-brand {
  display: flex;
  align-items: baseline;
  gap: 8px;
  pointer-events: none;
}

.titlebar-name {
  font-family: var(--font-num);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  color: var(--accent-ink);
}

.titlebar-sub {
  font-size: 11px;
  letter-spacing: 0.06em;
  color: var(--muted);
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
  width: 26px;
  height: 22px;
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
  box-shadow: 0 1px 4px rgb(var(--shadow-rgb) / 0.12);
}

.titlebar-controls {
  display: flex;
}

.window-button {
  display: grid;
  place-items: center;
  width: 42px;
  height: 30px;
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
