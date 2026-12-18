<script setup lang="ts">
import AppIcon from '@/components/icons/AppIcon.vue'
import { handleImageError } from '@/lib/assets'
import type { ClientStatus } from '@/types/ipc'

const {
  status,
  phaseText,
  summonerName,
  summonerLevel,
  rankText,
  avatarUrl,
  avatarFallbackUrl = '',
  avatarPlaceholderUrl = '',
  error,
} = defineProps<{
  status: ClientStatus
  phaseText: string
  summonerName: string
  summonerLevel: number
  rankText: string | null
  avatarUrl: string
  /** 头像主地址失败后的二级回退（腾讯 CDN） */
  avatarFallbackUrl?: string
  /** 二级回退也失败时的占位图（看板娘头像） */
  avatarPlaceholderUrl?: string
  /** 最近一次操作失败的提示 */
  error: string | null
}>()

const emit = defineEmits<{
  refresh: []
}>()

const HINTS: Record<ClientStatus, string> = {
  stopped: '启动英雄联盟客户端后，这里会自动连上并显示你的召唤师信息。',
  connecting: '已经找到客户端，正在握手。',
  connected: '',
  disconnected: '连接断开了。客户端重新就绪后会自动重连。',
}

const HINTS_TITLE: Record<ClientStatus, string> = {
  stopped: '还没有检测到客户端',
  connecting: '正在连接客户端',
  connected: '',
  disconnected: '连接已断开',
}
</script>

<template>
  <section class="status panel" aria-label="客户端状态">
    <div class="status-body">
      <template v-if="status === 'connected'">
        <img
          v-if="avatarUrl"
          class="status-avatar"
          :src="avatarUrl"
          :data-fallback="avatarFallbackUrl"
          alt=""
          width="52"
          height="52"
          @error="handleImageError($event, avatarPlaceholderUrl)"
        />
        <div class="status-identity">
          <h2 class="status-name">{{ summonerName }}</h2>
          <p class="status-meta">
            <span>等级 {{ summonerLevel }}</span>
            <span v-if="rankText" class="status-rank">{{ rankText }}</span>
            <span v-else class="status-muted">本赛季未定级</span>
          </p>
        </div>
        <p class="status-phase">
          <span class="eyebrow">当前阶段</span>
          <span class="status-phase-text">{{ phaseText }}</span>
        </p>
      </template>

      <template v-else>
        <span class="status-icon" :class="`is-${status}`">
          <AppIcon :name="status === 'stopped' ? 'info' : 'alert'" />
        </span>
        <div class="status-identity">
          <h2 class="status-name">{{ HINTS_TITLE[status] }}</h2>
          <p class="status-muted">{{ HINTS[status] }}</p>
        </div>
      </template>
    </div>

    <p v-if="error" class="status-error" role="alert">{{ error }}</p>

    <button
      v-if="status === 'connected'"
      type="button"
      class="status-refresh"
      aria-label="重新读取客户端状态"
      @click="emit('refresh')"
    >
      <AppIcon name="refresh" :size="16" />
      <span>刷新</span>
    </button>
  </section>
</template>

<style scoped>
.status {
  position: relative;
  padding: 20px 20px;
  min-height: 132px;
}

.status-body {
  display: flex;
  align-items: center;
  gap: 16px;
}

.status-avatar {
  flex: none;
  width: 52px;
  height: 52px;
  border-radius: 50%;
  background-color: var(--surface-strong);
  object-fit: cover;
}

.status-icon {
  display: grid;
  place-items: center;
  flex: none;
  width: 44px;
  height: 44px;
  border-radius: 50%;
  color: var(--muted);
  background-color: var(--surface-strong);
  border: 1px solid var(--line);
}

.status-icon.is-disconnected,
.status-icon.is-connecting {
  color: var(--warn);
}

.status-identity {
  min-width: 0;
}

.status-name {
  margin: 0;
  font-size: 20px;
  font-weight: 600;
  line-height: 1.3;
  color: var(--ink);
  overflow-wrap: anywhere;
}

.status-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 12px;
  margin: 4px 0 0;
  font-size: 13px;
  color: var(--ink);
}

.status-muted {
  margin: 4px 0 0;
  font-size: 13px;
  color: var(--muted);
}

.status-rank {
  font-weight: 500;
  color: var(--accent-ink);
}

.status-phase {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin: 0 0 0 auto;
  padding-left: 16px;
  text-align: right;
}

.status-phase-text {
  font-size: 16px;
  font-weight: 500;
  color: var(--ink);
}

.status-refresh {
  position: absolute;
  top: 12px;
  right: 12px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 10px;
  border: 0;
  border-radius: 8px;
  background-color: transparent;
  font-size: 12px;
  color: var(--muted);
  cursor: pointer;
  transition:
    background-color 150ms ease,
    color 150ms ease;
}

.status-refresh:hover {
  background-color: var(--surface-strong);
  color: var(--ink);
}

.status-error {
  margin: 12px 0 0;
  padding: 8px 12px;
  border-radius: 8px;
  font-size: 13px;
  color: var(--danger);
  background-color: color-mix(in srgb, var(--danger) 10%, transparent);
}
</style>
