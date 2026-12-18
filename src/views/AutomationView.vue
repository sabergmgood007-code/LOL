<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { storeToRefs } from 'pinia'

import AppIcon from '@/components/icons/AppIcon.vue'
import RuneConfigurator from '@/components/runes/RuneConfigurator.vue'
import MascotPreferences from '@/components/settings/MascotPreferences.vue'
import ToggleSwitch from '@/components/ui/ToggleSwitch.vue'
import type { IconName } from '@/components/icons/paths'
import { championSquareUrl } from '@/lib/assets'
import { FALLBACK_CHAMPIONS } from '@/lib/demo'
import { THEMES } from '@/lib/theme'
import { useAutomationStore } from '@/stores/automation'
import { useThemeStore } from '@/stores/theme'
import type { ChampionRecord } from '@/types/ipc'

type TabId = 'runes' | 'autopick' | 'autoaccept' | 'assistant' | 'voice'
type SettingKey = 'autoAccept' | 'autoPick' | 'jungleTimer' | 'autoSendFlashTime' | 'voiceBroadcast'

const TABS: ReadonlyArray<{ id: TabId; label: string }> = [
  { id: 'runes', label: '符文配置' },
  { id: 'autopick', label: '秒锁英雄' },
  { id: 'autoaccept', label: '自动接受' },
  { id: 'assistant', label: '战局助手' },
  { id: 'voice', label: '语音播报' },
]

interface SettingRowMeta {
  key: SettingKey
  icon: IconName
  title: string
  desc: string
  real: boolean
}

const SETTING_ROWS: ReadonlyArray<SettingRowMeta> = [
  {
    key: 'autoAccept',
    icon: 'check',
    title: '自动接受对局',
    desc: '匹配成功后自动替你接受对局，由后端自动化引擎真实执行。',
    real: true,
  },
  {
    key: 'autoPick',
    icon: 'clock',
    title: '秒锁英雄',
    desc: '轮到你选人时按优先英雄自动锁定；当前后端选人接口占位，仅保存偏好。',
    real: false,
  },
  {
    key: 'jungleTimer',
    icon: 'flame',
    title: '局内打野计时',
    desc: '记录野怪刷新时间并在局内提示；偏好已保存，功能开发中。',
    real: false,
  },
  {
    key: 'autoSendFlashTime',
    icon: 'clock',
    title: '自动发送对面闪现时间',
    desc: '把敌方闪现冷却时间发送到聊天框；偏好已保存，功能开发中。',
    real: false,
  },
  {
    key: 'voiceBroadcast',
    icon: 'volume',
    title: '看板娘语音互动',
    desc: '对局事件触发看板娘语音播报；偏好已保存，功能开发中。',
    real: false,
  },
]

/** 页签与设置行的联动关系：符文配置展示全部 5 行，其余页签过滤到对应能力 */
const TAB_FILTER: Record<TabId, readonly SettingKey[] | null> = {
  runes: null,
  autopick: ['autoPick'],
  autoaccept: ['autoAccept'],
  assistant: ['jungleTimer', 'autoSendFlashTime'],
  voice: ['voiceBroadcast'],
}

const activeTab = ref<TabId>('runes')
const activeTabLabel = computed(
  () => TABS.find((tab) => tab.id === activeTab.value)?.label ?? '全部',
)

const visibleRows = computed(() => {
  const filter = TAB_FILTER[activeTab.value]
  if (!filter) return SETTING_ROWS
  return SETTING_ROWS.filter((row) => filter.includes(row.key))
})

// 秒锁英雄的优先英雄占位选择（真实持久化到 autoPick.championIds）
const PRIORITY_ALIASES = ['Ahri', 'Viego', 'Ezreal', 'LeeSin', 'Lux', 'Aatrox']
const PRIORITY_CHAMPIONS: ChampionRecord[] = PRIORITY_ALIASES.map(
  (alias) =>
    FALLBACK_CHAMPIONS.find((champion) => champion.alias === alias) ?? {
      id: 0,
      alias,
      name: alias,
    },
).filter((champion) => champion.id > 0)

const automationStore = useAutomationStore()
const themeStore = useThemeStore()
const {
  autoAccept,
  autoPick,
  jungleTimer,
  autoSendFlashTime,
  voiceBroadcast,
  loaded,
  saving,
  saveError,
  loadError,
  usingFallback,
} = storeToRefs(automationStore)
const { theme } = storeToRefs(themeStore)

onMounted(() => {
  void automationStore.ensureLoaded()
})

function settingValue(key: SettingKey): boolean {
  switch (key) {
    case 'autoAccept':
      return autoAccept.value
    case 'autoPick':
      return autoPick.value.enabled
    case 'jungleTimer':
      return jungleTimer.value
    case 'autoSendFlashTime':
      return autoSendFlashTime.value
    case 'voiceBroadcast':
      return voiceBroadcast.value
  }
}

function toggleSetting(key: SettingKey, enabled: boolean) {
  switch (key) {
    case 'autoAccept':
      void automationStore.setAutoAccept(enabled)
      break
    case 'autoPick':
      void automationStore.setAutoPickEnabled(enabled)
      break
    case 'jungleTimer':
      void automationStore.setJungleTimer(enabled)
      break
    case 'autoSendFlashTime':
      void automationStore.setAutoSendFlashTime(enabled)
      break
    case 'voiceBroadcast':
      void automationStore.setVoiceBroadcast(enabled)
      break
  }
}

function onToggle(key: SettingKey, value: boolean | undefined) {
  toggleSetting(key, value === true)
}

function togglePriorityChampion(championId: number) {
  void automationStore.toggleAutoPickChampion(championId)
}
</script>

<template>
  <div class="automation">
    <header class="auto-head">
      <p class="eyebrow">自动工具</p>
      <h1 class="auto-title">智能自动化中心 · 战局快人一步</h1>
      <p class="auto-sub">
        统一管理符文方案、自动化开关与看板娘偏好。只有标注「真实生效」的功能会立即作用于游戏，其余能力会诚实保存偏好并注明开发中。
      </p>
    </header>

    <div class="auto-tabs" role="tablist" aria-label="自动化功能页签">
      <button
        v-for="tab in TABS"
        :key="tab.id"
        type="button"
        role="tab"
        class="auto-tab"
        :class="{ 'is-active': activeTab === tab.id }"
        :aria-selected="activeTab === tab.id"
        @click="activeTab = tab.id"
      >
        {{ tab.label }}
      </button>
    </div>

    <div class="auto-grid">
      <!-- 左栏：符文 / 装备一键配置 -->
      <div class="auto-left">
        <RuneConfigurator />
      </div>

      <!-- 右栏 -->
      <div class="auto-right">
        <!-- 自动化设置 -->
        <section class="panel settings-card" aria-label="自动化设置">
          <header class="card-head">
            <h2 class="card-title">自动化设置</h2>
            <span v-if="activeTab !== 'runes'" class="tab-filter-badge">
              已定位：{{ activeTabLabel }}
            </span>
            <button
              v-if="activeTab !== 'runes'"
              type="button"
              class="show-all"
              @click="activeTab = 'runes'"
            >
              显示全部
            </button>
          </header>

          <p v-if="!loaded" class="settings-state" role="status">正在读取自动化设置…</p>

          <template v-else>
            <ul class="settings-list">
              <li v-for="row in visibleRows" :key="row.key" class="setting-item">
                <div class="setting-row">
                  <span class="setting-icon">
                    <AppIcon :name="row.icon" :size="16" />
                  </span>
                  <div class="setting-text">
                    <h3 class="setting-title">
                      {{ row.title }}
                      <span v-if="row.real" class="real-badge">真实生效</span>
                    </h3>
                    <p class="setting-desc">{{ row.desc }}</p>
                  </div>
                  <ToggleSwitch
                    :model-value="settingValue(row.key)"
                    :label="row.title"
                    hide-label
                    :disabled="!loaded || saving"
                    @update:model-value="(value) => onToggle(row.key, value)"
                  />
                </div>

                <!-- 秒锁英雄：优先英雄占位选择 -->
                <div v-if="row.key === 'autoPick'" class="priority-picker">
                  <span class="priority-label">优先英雄（占位，仅保存偏好）</span>
                  <div class="priority-chips">
                    <button
                      v-for="champion in PRIORITY_CHAMPIONS"
                      :key="champion.id"
                      type="button"
                      class="priority-chip"
                      :class="{ 'is-active': autoPick.championIds.includes(champion.id) }"
                      :aria-pressed="autoPick.championIds.includes(champion.id)"
                      :disabled="!loaded || saving"
                      @click="togglePriorityChampion(champion.id)"
                    >
                      <img
                        :src="championSquareUrl(champion.alias)"
                        :alt="champion.name"
                        width="18"
                        height="18"
                        loading="lazy"
                      />
                      <span>{{ champion.name }}</span>
                    </button>
                  </div>
                </div>
              </li>
            </ul>

            <p v-if="saveError" class="settings-note is-error" role="alert">
              <AppIcon name="alert" :size="14" />
              <span>保存失败：{{ saveError }}（已恢复原设置）</span>
            </p>
            <p v-else-if="saving" class="settings-note" role="status">
              <AppIcon name="refresh" :size="14" />
              <span>正在保存…</span>
            </p>
            <p v-else-if="usingFallback && loadError" class="settings-note" role="status">
              <AppIcon name="info" :size="14" />
              <span>未连接后端，当前显示本地默认设置；修改会在保存失败时自动回滚。</span>
            </p>
          </template>
        </section>

        <!-- 看板娘个性化 -->
        <section class="panel mascot-card" aria-label="看板娘个性化">
          <header class="card-head">
            <h2 class="card-title">看板娘个性化</h2>
          </header>

          <MascotPreferences />

          <div class="theme-row">
            <span class="theme-row-title">颜色主题</span>
            <div class="theme-swatches" role="radiogroup" aria-label="颜色主题">
              <button
                v-for="item in THEMES"
                :key="item.id"
                type="button"
                role="radio"
                class="theme-swatch"
                :class="{ 'is-active': theme === item.id }"
                :aria-checked="theme === item.id"
                @click="themeStore.setTheme(item.id)"
              >
                <span class="theme-dot" :style="{ backgroundColor: item.swatch }" />
                <span>{{ item.id === 'dark' ? '深色模式' : item.label }}</span>
              </button>
            </div>
          </div>
        </section>
      </div>
    </div>
  </div>
</template>

<style scoped>
.automation {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.auto-head {
  margin-bottom: 2px;
}

.auto-title {
  margin: 2px 0 0;
  font-size: 24px;
  font-weight: 700;
  line-height: 1.3;
  letter-spacing: -0.01em;
  color: var(--ink);
}

.auto-sub {
  margin: 5px 0 0;
  max-width: 68ch;
  font-size: 12px;
  line-height: 1.65;
  color: var(--muted);
}

.auto-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 6px;
  border-bottom: 1px solid var(--line);
}

.auto-tab {
  position: relative;
  padding: 7px 12px 9px;
  border: 0;
  background: transparent;
  font-size: 13px;
  font-weight: 500;
  color: var(--muted);
  cursor: pointer;
  transition: color 150ms ease;
}

.auto-tab:hover {
  color: var(--ink);
}

.auto-tab.is-active {
  color: var(--accent-ink);
  font-weight: 600;
}

.auto-tab.is-active::after {
  content: '';
  position: absolute;
  left: 10px;
  right: 10px;
  bottom: -1px;
  height: 2.5px;
  border-radius: 2px 2px 0 0;
  background-color: var(--accent-strong);
}

.auto-grid {
  display: grid;
  grid-template-columns: minmax(0, 54fr) minmax(0, 46fr);
  gap: 14px;
  align-items: start;
}

.auto-left,
.auto-right {
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-width: 0;
}

/* —— 自动化设置 —— */

.settings-card,
.mascot-card {
  padding: 16px 16px 18px;
  min-width: 0;
}

.card-head {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 8px;
}

.card-title {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
  color: var(--ink);
}

.tab-filter-badge {
  padding: 1px 8px;
  border-radius: 999px;
  background-color: color-mix(in srgb, var(--accent) 12%, transparent);
  border: 1px solid color-mix(in srgb, var(--accent) 30%, transparent);
  font-size: 10px;
  font-weight: 500;
  color: var(--accent-ink);
}

.show-all {
  margin-left: auto;
  padding: 2px 4px;
  border: 0;
  background: transparent;
  font-size: 11px;
  color: var(--accent-ink);
  cursor: pointer;
}

.show-all:hover {
  text-decoration: underline;
}

.settings-state {
  margin: 8px 0;
  font-size: 13px;
  color: var(--muted);
}

.settings-list {
  display: flex;
  flex-direction: column;
  margin: 0;
  padding: 0;
  list-style: none;
}

.setting-item + .setting-item {
  border-top: 1px solid var(--line);
}

.setting-row {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  padding: 11px 0;
}

.setting-icon {
  display: grid;
  place-items: center;
  flex: none;
  width: 30px;
  height: 30px;
  border-radius: 9px;
  background-color: color-mix(in srgb, var(--accent) 10%, transparent);
  color: var(--accent-ink);
}

.setting-text {
  flex: 1;
  min-width: 0;
}

.setting-title {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin: 0;
  font-size: 13px;
  font-weight: 600;
  line-height: 1.4;
  color: var(--ink);
}

.real-badge {
  padding: 0 6px;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--success) 36%, transparent);
  background-color: color-mix(in srgb, var(--success) 12%, transparent);
  font-size: 10px;
  font-weight: 500;
  line-height: 1.6;
  color: var(--success);
}

.setting-desc {
  margin: 2px 0 0;
  font-size: 11px;
  line-height: 1.55;
  color: var(--muted);
}

.setting-row :deep(.toggle) {
  flex: none;
  margin-top: 3px;
}

.priority-picker {
  margin: -2px 0 4px 39px;
  padding: 8px 10px 10px;
  border-radius: 10px;
  border: 1px solid var(--line);
  background-color: color-mix(in srgb, var(--bg) 55%, transparent);
}

.priority-label {
  display: block;
  margin-bottom: 6px;
  font-size: 11px;
  color: var(--muted);
}

.priority-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}

.priority-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 7px 2px 3px;
  border-radius: 999px;
  border: 1px solid var(--line);
  background-color: var(--surface-strong);
  font-size: 11px;
  color: var(--ink);
  cursor: pointer;
  transition:
    border-color 150ms ease,
    background-color 150ms ease;
}

.priority-chip img {
  border-radius: 50%;
  object-fit: cover;
}

.priority-chip:hover:not(:disabled) {
  border-color: var(--accent);
}

.priority-chip.is-active {
  border-color: var(--accent);
  background-color: color-mix(in srgb, var(--accent) 14%, var(--surface-strong));
  color: var(--accent-ink);
  font-weight: 500;
}

.priority-chip:disabled {
  cursor: not-allowed;
  opacity: 0.6;
}

.settings-note {
  display: flex;
  align-items: flex-start;
  gap: 5px;
  margin: 6px 0 0;
  padding-top: 9px;
  border-top: 1px solid var(--line);
  font-size: 11px;
  line-height: 1.55;
  color: var(--muted);
}

.settings-note.is-error {
  color: var(--danger);
}

.settings-note > svg {
  flex: none;
  margin-top: 1px;
}

/* —— 看板娘个性化 —— */

.theme-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
  margin-top: 14px;
  padding-top: 12px;
  border-top: 1px solid var(--line);
}

.theme-row-title {
  font-size: 12px;
  font-weight: 500;
  color: var(--ink);
}

.theme-swatches {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.theme-swatch {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 9px 4px 6px;
  border-radius: 999px;
  border: 1px solid var(--line);
  background-color: transparent;
  font-size: 11px;
  color: var(--muted);
  cursor: pointer;
  transition:
    border-color 150ms ease,
    color 150ms ease;
}

.theme-swatch:hover {
  color: var(--ink);
}

.theme-swatch.is-active {
  border-color: var(--accent);
  background-color: color-mix(in srgb, var(--accent) 10%, transparent);
  color: var(--accent-ink);
  font-weight: 500;
}

.theme-dot {
  width: 13px;
  height: 13px;
  border-radius: 4px;
  border: 1px solid rgb(0 0 0 / 0.12);
  box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.18);
}

@media (max-width: 1000px) {
  .auto-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
