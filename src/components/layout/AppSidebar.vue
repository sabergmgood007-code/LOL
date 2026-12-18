<script setup lang="ts">
import { computed } from 'vue'
import { storeToRefs } from 'pinia'

import AppIcon from '@/components/icons/AppIcon.vue'
import { NAV_ITEMS } from '@/lib/navigation'
import { useClientStore } from '@/stores/client'
import type { ClientStatus } from '@/types/ipc'

const clientStore = useClientStore()
const { status, port, phaseText } = storeToRefs(clientStore)

const STATUS_TEXT: Record<ClientStatus, string> = {
  stopped: '客户端未运行',
  connecting: '正在连接',
  connected: '已连接客户端',
  disconnected: '连接已断开',
}

const statusText = computed(() =>
  status.value === 'connected' && port.value
    ? `已连接 · 端口 ${port.value}`
    : STATUS_TEXT[status.value],
)
</script>

<template>
  <aside class="sidebar">
    <div class="brand">
      <span class="brand-mark" aria-hidden="true">
        <svg viewBox="0 0 44 44" class="brand-svg">
          <defs>
            <linearGradient id="akari-shield" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stop-color="#5b9bff" />
              <stop offset="1" stop-color="#1c3a8c" />
            </linearGradient>
          </defs>
          <path
            d="M22 3 38 10v12c0 9-6.5 15.5-16 19C12.5 37.5 6 31 6 22V10Z"
            fill="url(#akari-shield)"
            stroke="#f3c969"
            stroke-width="2"
          />
          <path
            d="M16 13.5v17h12"
            fill="none"
            stroke="#f3c969"
            stroke-width="3"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
          <path d="M22 17.5l3.8 4-3.8 4-3.8-4Z" fill="#ffffff" opacity="0.92" />
        </svg>
      </span>
      <span class="brand-text">
        <span class="brand-name">英雄联盟桌面助手</span>
        <span class="brand-sub">League Akari</span>
      </span>
    </div>

    <nav class="nav" aria-label="主导航">
      <ul class="nav-list">
        <li v-for="item in NAV_ITEMS" :key="item.to">
          <RouterLink
            :to="item.to"
            class="nav-link"
            :active-class="item.to === '/' ? '' : 'is-active'"
            exact-active-class="is-active"
          >
            <AppIcon :name="item.icon" :size="18" />
            <span>{{ item.label }}</span>
          </RouterLink>
        </li>
      </ul>
    </nav>

    <div class="sidebar-status panel" role="status" aria-live="polite">
      <span class="status-dot" :class="`is-${status}`" />
      <span class="sidebar-status-body">
        <span class="sidebar-status-title">{{ statusText }}</span>
        <span class="sidebar-status-phase">{{ phaseText }}</span>
      </span>
    </div>
  </aside>
</template>

<style scoped>
.sidebar {
  display: flex;
  flex-direction: column;
  gap: 18px;
  width: 200px;
  flex: none;
  padding: 6px 12px 14px;
  user-select: none;
}

.brand {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 4px 6px 8px;
}

.brand-mark {
  flex: none;
  width: 38px;
  height: 38px;
  filter: drop-shadow(0 4px 8px rgb(var(--shadow-rgb) / 0.18));
}

.brand-svg {
  display: block;
  width: 100%;
  height: 100%;
}

.brand-text {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.brand-name {
  font-size: 13px;
  font-weight: 600;
  line-height: 1.35;
  letter-spacing: 0.01em;
  color: var(--ink);
  white-space: nowrap;
}

.brand-sub {
  font-family: var(--font-num);
  font-size: 11px;
  letter-spacing: 0.04em;
  color: var(--muted);
}

.nav-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.nav-link {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 9px 14px;
  border-radius: 12px;
  font-size: 14px;
  font-weight: 500;
  letter-spacing: 0.01em;
  color: var(--muted);
  text-decoration: none;
  transition:
    background-color 150ms ease,
    color 150ms ease,
    box-shadow 150ms ease;
}

.nav-link:hover {
  background-color: var(--surface-strong);
  color: var(--ink);
}

.nav-link.is-active {
  background-color: var(--accent-strong);
  color: var(--on-accent);
  box-shadow: 0 8px 18px -10px var(--accent-strong);
}

.sidebar-status {
  display: flex;
  align-items: center;
  gap: 9px;
  margin-top: auto;
  padding: 10px 12px;
  border-radius: 12px;
}

.status-dot {
  flex: none;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background-color: var(--track);
}

.status-dot.is-connecting {
  background-color: var(--warn);
}

.status-dot.is-connected {
  background-color: var(--success);
}

.status-dot.is-disconnected {
  background-color: var(--danger);
}

.sidebar-status-body {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.sidebar-status-title {
  font-size: 12px;
  font-weight: 500;
  line-height: 1.4;
  color: var(--ink);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.sidebar-status-phase {
  font-size: 11px;
  line-height: 1.4;
  color: var(--muted);
}
</style>
