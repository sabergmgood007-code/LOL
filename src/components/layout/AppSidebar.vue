<script setup lang="ts">
import { computed } from 'vue'
import { storeToRefs } from 'pinia'

import AppIcon from '@/components/icons/AppIcon.vue'
import { NAV_ITEMS } from '@/lib/navigation'
import { useClientStore } from '@/stores/client'
import type { ClientStatus } from '@/types/ipc'

const clientStore = useClientStore()
const { status, port } = storeToRefs(clientStore)

const STATUS_TEXT: Record<ClientStatus, string> = {
  stopped: '客户端未运行',
  connecting: '正在连接',
  connected: '已连接客户端',
  disconnected: '连接已断开',
}

const statusText = computed(() =>
  status.value === 'connected' && port.value ? `已连接 · 端口 ${port.value}` : STATUS_TEXT[status.value],
)
</script>

<template>
  <nav class="sidebar" aria-label="主导航">
    <ul class="sidebar-list">
      <li v-for="item in NAV_ITEMS" :key="item.to">
        <RouterLink :to="item.to" class="sidebar-link" active-class="is-active">
          <AppIcon :name="item.icon" />
          <span>{{ item.label }}</span>
        </RouterLink>
      </li>
    </ul>

    <div class="sidebar-status" role="status" aria-live="polite">
      <span class="status-dot" :class="`is-${status}`" />
      <span>{{ statusText }}</span>
    </div>
  </nav>
</template>

<style scoped>
.sidebar {
  display: flex;
  flex-direction: column;
  gap: 24px;
  width: 196px;
  flex: none;
  padding: 8px 12px 16px;
  user-select: none;
}

.sidebar-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.sidebar-link {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 12px;
  border-radius: 10px;
  font-size: 14px;
  font-weight: 500;
  letter-spacing: 0.02em;
  color: var(--muted);
  text-decoration: none;
  transition:
    background-color 150ms ease,
    color 150ms ease;
}

.sidebar-link:hover {
  background-color: var(--surface);
  color: var(--ink);
}

.sidebar-link.is-active {
  background-color: var(--accent-ink);
  color: var(--on-accent);
}

.sidebar-status {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: auto;
  padding: 0 12px;
  font-size: 12px;
  letter-spacing: 0.01em;
  color: var(--muted);
}

/* 状态点：颜色之外还有文字说明，不单靠颜色传达状态 */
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
</style>
