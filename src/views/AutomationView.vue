<script setup lang="ts">
import { onMounted } from 'vue'
import { storeToRefs } from 'pinia'

import AppIcon from '@/components/icons/AppIcon.vue'
import PageHeader from '@/components/layout/PageHeader.vue'
import ToggleSwitch from '@/components/ui/ToggleSwitch.vue'
import { useAutomationStore } from '@/stores/automation'

const automationStore = useAutomationStore()
const { loaded, loadError, saveError, saving, autoAccept } = storeToRefs(automationStore)

onMounted(() => {
  // 重复调用由 store 自己去重；失败后再次调用会重试
  void automationStore.ensureLoaded()
})

function retry() {
  void automationStore.ensureLoaded()
}

function onAutoAcceptChange(enabled: boolean) {
  void automationStore.setAutoAccept(enabled)
}
</script>

<template>
  <div class="automation">
    <PageHeader
      eyebrow="自动化"
      title="自动化"
      description="把重复的操作交给峡谷伴侣。设置保存在本机，重启后依然有效。"
    />

    <!-- 正在读取设置 -->
    <section v-if="!loaded && !loadError" class="panel auto-state" aria-busy="true" role="status">
      <span class="auto-state-icon is-spinning">
        <AppIcon name="refresh" :size="22" />
      </span>
      <div class="auto-state-body">
        <h2 class="auto-state-title">正在读取自动化设置…</h2>
        <p class="auto-state-text">从本机读取已保存的偏好。</p>
      </div>
    </section>

    <!-- 读取失败 -->
    <section v-else-if="!loaded && loadError" class="panel auto-state is-error" role="alert">
      <span class="auto-state-icon">
        <AppIcon name="alert" :size="22" />
      </span>
      <div class="auto-state-body">
        <h2 class="auto-state-title">读取自动化设置失败</h2>
        <p class="auto-state-text">{{ loadError }}</p>
      </div>
      <button type="button" class="auto-action" @click="retry">
        <AppIcon name="refresh" :size="15" />
        <span>重试</span>
      </button>
    </section>

    <template v-else-if="loaded">
      <section class="panel auto-card" aria-label="已可用的自动化">
        <header class="auto-card-head">
          <h2 class="auto-card-title">对局助手</h2>
          <p class="auto-card-desc">已经实现的能力。修改后立即保存。</p>
        </header>

        <div class="auto-row">
          <div class="auto-row-body">
            <h3 class="auto-row-title">自动接受对局</h3>
            <p class="auto-row-desc">
              匹配成功后自动替你点“接受”，不用一直盯着客户端。保存失败会自动恢复原设置。
            </p>
          </div>
          <ToggleSwitch
            :model-value="autoAccept"
            label="自动接受"
            :disabled="saving"
            @update:model-value="onAutoAcceptChange"
          />
        </div>

        <p v-if="saveError" class="auto-message is-error" role="alert">
          <AppIcon name="alert" :size="15" />
          <span>保存失败：{{ saveError }}。设置已恢复为修改前的值。</span>
        </p>
        <p v-else-if="saving" class="auto-message" role="status">
          <AppIcon name="refresh" :size="15" />
          <span>正在保存…</span>
        </p>
      </section>

      <section class="panel auto-card" aria-label="尚未实现的能力">
        <header class="auto-card-head">
          <h2 class="auto-card-title">更多自动化</h2>
          <p class="auto-card-desc">以下能力尚未实现，仅作占位展示，当前版本不会生效。</p>
        </header>

        <ul class="auto-future-list">
          <li class="auto-row auto-future-row">
            <div class="auto-row-body">
              <h3 class="auto-row-title">
                自动选人
                <span class="auto-badge">敬请期待</span>
              </h3>
              <p class="auto-row-desc">
                选人阶段按预设优先级自动锁定英雄。暂未实现，当前不会替你选择英雄。
              </p>
            </div>
            <ToggleSwitch :model-value="false" label="暂未实现" disabled />
          </li>

          <li class="auto-row auto-future-row">
            <div class="auto-row-body">
              <h3 class="auto-row-title">
                语音播报
                <span class="auto-badge">敬请期待</span>
              </h3>
              <p class="auto-row-desc">
                用语音提醒匹配成功、选人阶段和对局开始。暂未实现，当前没有任何语音输出。
              </p>
            </div>
            <ToggleSwitch :model-value="false" label="暂未实现" disabled />
          </li>
        </ul>
      </section>

      <p class="auto-footnote">
        <AppIcon name="info" :size="14" />
        <span>自动化设置保存在本机 SQLite，由后端统一落盘；界面不会绕过它直接改配置。</span>
      </p>
    </template>
  </div>
</template>

<style scoped>
.automation {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.automation > :deep(.page-head) {
  margin-bottom: 4px;
}

.auto-state {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 22px 24px;
}

.auto-state-icon {
  display: grid;
  place-items: center;
  flex: none;
  width: 44px;
  height: 44px;
  border-radius: 50%;
  border: 1px solid var(--line);
  background-color: var(--surface-strong);
  color: var(--accent-ink);
}

.auto-state.is-error .auto-state-icon {
  color: var(--danger);
  background-color: color-mix(in srgb, var(--danger) 12%, transparent);
  border-color: color-mix(in srgb, var(--danger) 32%, transparent);
}

.auto-state-icon.is-spinning {
  animation: auto-spin 1.2s linear infinite;
}

@keyframes auto-spin {
  to {
    transform: rotate(360deg);
  }
}

.auto-state-body {
  flex: 1;
  min-width: 0;
}

.auto-state-title {
  margin: 0;
  font-size: 16px;
  font-weight: 600;
  color: var(--ink);
}

.auto-state-text {
  margin: 4px 0 0;
  font-size: 13px;
  color: var(--muted);
  overflow-wrap: anywhere;
}

.auto-action {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex: none;
  padding: 7px 12px;
  border-radius: 9px;
  border: 1px solid var(--line);
  background-color: var(--surface-strong);
  font-size: 13px;
  color: var(--ink);
  cursor: pointer;
  transition:
    border-color 150ms ease,
    color 150ms ease;
}

.auto-action:hover {
  border-color: var(--accent);
  color: var(--accent-ink);
}

.auto-card {
  padding: 18px 20px 20px;
}

.auto-card-head {
  margin-bottom: 6px;
}

.auto-card-title {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
  color: var(--ink);
}

.auto-card-desc {
  margin: 2px 0 0;
  font-size: 12px;
  color: var(--muted);
}

.auto-row {
  display: flex;
  align-items: center;
  gap: 20px;
  padding: 14px 0;
}

.auto-row + .auto-row {
  border-top: 1px solid var(--line);
}

.auto-row-body {
  flex: 1;
  min-width: 0;
}

.auto-row-title {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin: 0;
  font-size: 14px;
  font-weight: 600;
  color: var(--ink);
}

.auto-row-desc {
  margin: 4px 0 0;
  max-width: 62ch;
  font-size: 13px;
  line-height: 1.6;
  color: var(--muted);
}

.auto-future-list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.auto-future-row {
  align-items: flex-start;
}

.auto-future-row :deep(.toggle) {
  margin-top: 2px;
  opacity: 0.75;
}

.auto-badge {
  padding: 1px 8px;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--warn) 40%, transparent);
  background-color: color-mix(in srgb, var(--warn) 12%, transparent);
  font-size: 11px;
  font-weight: 500;
  line-height: 1.6;
  color: var(--warn);
}

.auto-message {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 0;
  padding-top: 10px;
  border-top: 1px solid var(--line);
  font-size: 12px;
  color: var(--muted);
  overflow-wrap: anywhere;
}

.auto-message.is-error {
  color: var(--danger);
}

.auto-message > svg {
  flex: none;
}

.auto-footnote {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  margin: 0;
  padding: 0 4px;
  font-size: 12px;
  color: var(--muted);
}

.auto-footnote > svg {
  flex: none;
  margin-top: 3px;
}

@media (max-width: 640px) {
  .auto-row {
    flex-wrap: wrap;
  }
}
</style>
