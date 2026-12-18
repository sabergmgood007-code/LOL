<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { storeToRefs } from 'pinia'

import mascotAvatar from '@/assets/images/mascot-akari-avatar.png'
import ClientStatusPanel from '@/components/home/ClientStatusPanel.vue'
import AppIcon from '@/components/icons/AppIcon.vue'
import PageHeader from '@/components/layout/PageHeader.vue'
import PlayerNoteDialog from '@/components/notes/PlayerNoteDialog.vue'
import MascotPreferences from '@/components/settings/MascotPreferences.vue'
import { profileIconFallbackUrl, profileIconUrl } from '@/lib/assets'
import {
  filterNotes,
  formatNoteAlert,
  formatNoteUpdatedAt,
  noteSentiment,
  shortPuuid,
  type NoteSentiment,
} from '@/lib/notes'
import { rankLabel, summonerDisplayName } from '@/lib/phase'
import { THEMES, type ThemeId } from '@/lib/theme'
import { useAssetsStore } from '@/stores/assets'
import { useClientStore } from '@/stores/client'
import { useMatchesStore } from '@/stores/matches'
import { useNotesStore } from '@/stores/notes'
import { useThemeStore } from '@/stores/theme'
import type { ClientStatus, PlayerNote } from '@/types/ipc'

const router = useRouter()
const themeStore = useThemeStore()
const { theme } = storeToRefs(themeStore)

const clientStore = useClientStore()
const matchesStore = useMatchesStore()
const notesStore = useNotesStore()
const {
  status,
  port,
  phaseText,
  summoner,
  primaryRank,
  primaryRankLabel,
  primaryRankIsFlexFallback,
  isConnected,
  error,
} = storeToRefs(clientStore)

// —— 客户端诊断 ——

const STATUS_LABELS: Record<ClientStatus, string> = {
  stopped: '客户端未运行',
  connecting: '正在连接',
  connected: '已连接',
  disconnected: '连接已断开',
}

const summonerName = computed(() =>
  isConnected.value && summoner.value ? summonerDisplayName(summoner.value) : '未连接',
)
const summonerLevel = computed(() => summoner.value?.summonerLevel ?? 0)
const rankText = computed(() => {
  const queue = primaryRank.value
  const label = rankLabel(queue)
  if (!queue || !label) return null
  // 单双排未定级而回退显示灵活排位时，标注队列名
  if (primaryRankIsFlexFallback.value && primaryRankLabel.value) {
    return `${primaryRankLabel.value} · ${label}`
  }
  return label
})

const refreshing = ref(false)
async function refreshClient() {
  if (refreshing.value) return
  refreshing.value = true
  try {
    // 同时刷新客户端状态与真实战绩，保证回到首页/战绩页时数据一致
    await Promise.all([clientStore.refresh(), matchesStore.refresh()])
  } finally {
    refreshing.value = false
  }
}

// —— 主题卡片预览 ——

const THEME_PREVIEWS: Record<ThemeId, string> = {
  sakura: 'linear-gradient(135deg, #f5f6fa 0%, #f8dbe7 55%, #e8538a 100%)',
  mint: 'linear-gradient(135deg, #f1f8f5 0%, #cdeee3 55%, #17a17d 100%)',
  dark: 'linear-gradient(135deg, #201e2a 0%, #382a3f 55%, #f27aa8 100%)',
}

function themeLabel(id: ThemeId, label: string): string {
  return id === 'dark' ? '深色模式' : label
}

// —— 静态资源版本与同步 ——

const assetsStore = useAssetsStore()
const {
  champions,
  versions,
  syncing,
  error: assetsError,
  usingFallback,
  championVersion,
} = storeToRefs(assetsStore)

onMounted(() => {
  void assetsStore.loadChampions()
  void assetsStore.loadVersions()
  void notesStore.ensureLoaded()
})

// —— 玩家备注与避坑库 ——

const notesQuery = ref('')
const filteredNotes = computed(() => filterNotes(notesStore.notes, notesQuery.value))
const pendingDeletePuuid = ref<string | null>(null)
const noteTarget = ref<{ puuid: string; name: string; note: PlayerNote | null } | null>(null)

watch(notesQuery, () => {
  pendingDeletePuuid.value = null
})

function noteTone(note: PlayerNote): NoteSentiment {
  return noteSentiment(note.tag || note.note)
}

function noteTagText(note: PlayerNote): string {
  return note.tag.trim() || '已备注'
}

function noteBodyText(note: PlayerNote): string {
  return note.note.trim() || formatNoteAlert(note)
}

function openNote(note: PlayerNote) {
  pendingDeletePuuid.value = null
  noteTarget.value = { puuid: note.puuid, name: shortPuuid(note.puuid), note }
}

function inspectNote(puuid: string) {
  void router.push({ name: 'matches', query: { puuid } })
}

async function confirmDeleteNote(puuid: string) {
  if (notesStore.saving) return
  if (pendingDeletePuuid.value !== puuid) {
    pendingDeletePuuid.value = puuid
    return
  }
  pendingDeletePuuid.value = null
  await notesStore.remove(puuid)
}

const avatarInfo = computed(() => {
  if (!isConnected.value || !summoner.value) {
    return { src: '', fallback: '', placeholder: mascotAvatar }
  }
  return {
    src: profileIconUrl(summoner.value, championVersion.value ?? undefined),
    fallback: profileIconFallbackUrl(summoner.value),
    placeholder: mascotAvatar,
  }
})

const ASSET_KIND_LABELS: Record<string, string> = {
  champion: '英雄表',
  item: '装备图标',
  rune: '符文图标',
  spell: '召唤师技能',
}

function formatTimestamp(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '—'
  // 后端时间戳是毫秒；兼容可能出现的秒级值
  const date = new Date(value < 1e12 ? value * 1000 : value)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleString('zh-CN', { hour12: false })
}

const versionRows = computed(() =>
  versions.value.map((item) => ({
    kind: item.kind,
    label: ASSET_KIND_LABELS[item.kind] ?? item.kind,
    version: item.version,
    updatedAtText: formatTimestamp(item.updatedAt),
  })),
)

const syncNotice = ref<string | null>(null)

async function handleSync() {
  if (syncing.value) return
  syncNotice.value = null
  const report = await assetsStore.syncChampions()
  if (report) {
    syncNotice.value = report.updated
      ? `已同步到 v${report.toVersion}，共 ${report.records} 条英雄记录。`
      : `已是最新版本 v${report.toVersion}（${report.records} 条英雄记录）。`
  }
}

const dataPaths = [
  {
    label: '本地数据库（SQLite）',
    value: '%APPDATA%\\com.lolcompanion.desktop\\companion.sqlite',
    note: '保存设置与静态资源缓存，由后端统一读写',
  },
  {
    label: '日志目录',
    value: '%LOCALAPPDATA%\\com.lolcompanion.desktop\\logs\\companion.log',
    note: '按天滚动写入，排查问题时请附上最近一天的日志',
  },
]
</script>

<template>
  <div class="settings">
    <PageHeader
      eyebrow="系统设置"
      title="系统设置"
      description="在这里调整外观主题与看板娘偏好，查看客户端连接诊断和 Data Dragon 静态资源版本。"
    />

    <div class="settings-grid">
      <!-- 左列：外观与看板娘 -->
      <div class="settings-col">
        <section class="panel settings-card" aria-label="外观与主题">
          <header class="card-head">
            <h2 class="card-title">外观与主题</h2>
            <span class="card-hint">切换立即生效并记住选择</span>
          </header>
          <div class="theme-cards" role="radiogroup" aria-label="颜色主题">
            <button
              v-for="item in THEMES"
              :key="item.id"
              type="button"
              role="radio"
              class="theme-card"
              :class="{ 'is-active': theme === item.id }"
              :aria-checked="theme === item.id"
              @click="themeStore.setTheme(item.id)"
            >
              <span class="theme-preview" :style="{ background: THEME_PREVIEWS[item.id] }">
                <span class="theme-preview-dot" />
                <span class="theme-preview-bar" />
                <span class="theme-preview-bar is-short" />
              </span>
              <span class="theme-card-body">
                <span class="theme-card-title">
                  <AppIcon :name="item.icon" :size="14" />
                  {{ themeLabel(item.id, item.label) }}
                </span>
                <span class="theme-card-desc">{{ item.description }}</span>
              </span>
              <span v-if="theme === item.id" class="theme-check" aria-hidden="true">
                <AppIcon name="check" :size="13" />
              </span>
            </button>
          </div>
        </section>

        <section class="panel settings-card" aria-label="看板娘偏好">
          <header class="card-head">
            <h2 class="card-title">看板娘偏好</h2>
            <span class="card-hint">头像、互动频率与 UI 透明度</span>
          </header>
          <MascotPreferences />
        </section>

        <section class="panel settings-card notes-card" aria-label="玩家备注与避坑库">
          <header class="card-head">
            <h2 class="card-title">玩家备注与避坑库</h2>
            <span class="notes-count">{{ notesStore.notes.length }} 条备注</span>
          </header>
          <p class="notes-desc">
            在战绩详情或对局分析里标记过的玩家会汇总在这里；点击玩家可跳转查看战绩，下次遇到会自动高亮提醒。
          </p>

          <label class="notes-search">
            <AppIcon name="search" :size="13" />
            <input
              v-model="notesQuery"
              type="search"
              placeholder="搜索标签 / 备注内容 / PUUID"
              aria-label="搜索玩家备注"
            />
            <button
              v-if="notesQuery"
              type="button"
              class="notes-search-clear"
              aria-label="清空备注搜索"
              @click="notesQuery = ''"
            >
              <AppIcon name="close" :size="11" />
            </button>
          </label>

          <p v-if="notesStore.usingFallback" class="notes-hint">
            <AppIcon name="info" :size="12" />
            <span>未连接桌面后端：备注暂存在浏览器本地缓存（localStorage），在桌面端会自动写入 SQLite。</span>
          </p>
          <p v-if="notesStore.error" class="notes-error" role="alert">
            <AppIcon name="alert" :size="13" />
            <span>{{ notesStore.error }}</span>
          </p>

          <ul v-if="filteredNotes.length > 0" class="notes-list">
            <li v-for="note in filteredNotes" :key="note.puuid" class="note-row">
              <div class="note-row-head">
                <button
                  type="button"
                  class="note-row-link"
                  :title="`查看 ${shortPuuid(note.puuid)} 的战绩`"
                  @click="inspectNote(note.puuid)"
                >
                  <AppIcon name="user" :size="12" />
                  <span>{{ shortPuuid(note.puuid) }}</span>
                  <AppIcon name="chevronRight" :size="11" />
                </button>
                <span class="note-row-tag" :class="`is-${noteTone(note)}`">
                  {{ noteTagText(note) }}
                </span>
                <span class="note-row-time">{{ formatNoteUpdatedAt(note.updatedAt) }}</span>
              </div>
              <p class="note-row-body">{{ noteBodyText(note) }}</p>
              <div class="note-row-actions">
                <button
                  type="button"
                  class="note-action"
                  :disabled="notesStore.saving"
                  @click="openNote(note)"
                >
                  <AppIcon name="edit" :size="11" />
                  <span>编辑</span>
                </button>
                <button
                  type="button"
                  class="note-action is-danger"
                  :class="{ 'is-confirming': pendingDeletePuuid === note.puuid }"
                  :disabled="notesStore.saving"
                  @click="confirmDeleteNote(note.puuid)"
                >
                  <AppIcon name="close" :size="11" />
                  <span>{{ pendingDeletePuuid === note.puuid ? '确认删除' : '删除' }}</span>
                </button>
              </div>
            </li>
          </ul>
          <p v-else class="notes-empty">
            {{
              notesStore.notes.length === 0
                ? '还没有标记过玩家。在战绩详情或对局分析里点「备注」即可添加本地避坑 / 大腿标记。'
                : '没有匹配的备注，换个标签、备注关键词或 PUUID 试试。'
            }}
          </p>
        </section>
      </div>

      <!-- 右列：诊断、资源版本、路径 -->
      <div class="settings-col">
        <div class="client-block">
          <ClientStatusPanel
            :status="status"
            :phase-text="phaseText"
            :summoner-name="summonerName"
            :summoner-level="summonerLevel"
            :rank-text="rankText"
            :avatar-url="avatarInfo.src"
            :avatar-fallback-url="avatarInfo.fallback"
            :avatar-placeholder-url="avatarInfo.placeholder"
            :error="error"
            @refresh="refreshClient"
          />

          <section class="panel diag-meta" aria-label="客户端连接诊断">
            <header class="card-head">
              <h2 class="card-title">客户端连接诊断</h2>
              <button
                type="button"
                class="refresh-button"
                :disabled="refreshing"
                @click="refreshClient"
              >
                <AppIcon
                  name="refresh"
                  :size="13"
                  :class="{ 'is-spinning': refreshing }"
                />
                <span>{{ refreshing ? '刷新中…' : '手动刷新' }}</span>
              </button>
            </header>
            <dl class="diag-grid">
              <div class="diag-item">
                <dt>连接状态</dt>
                <dd>{{ STATUS_LABELS[status] }}</dd>
              </div>
              <div class="diag-item">
                <dt>LCU 端口</dt>
                <dd>{{ port ?? '—' }}</dd>
              </div>
              <div class="diag-item">
                <dt>当前阶段</dt>
                <dd>{{ phaseText }}</dd>
              </div>
              <div class="diag-item">
                <dt>最近错误</dt>
                <dd :class="{ 'is-error': error }">{{ error ?? '无' }}</dd>
              </div>
            </dl>
          </section>
        </div>

        <section class="panel settings-card" aria-label="Data Dragon 静态资源版本">
          <header class="card-head">
            <h2 class="card-title">Data Dragon 静态资源</h2>
            <span class="version-badge">
              {{ championVersion ? `v${championVersion}` : '版本未同步' }}
            </span>
            <button
              type="button"
              class="sync-button"
              :disabled="syncing"
              @click="handleSync"
            >
              <AppIcon name="refresh" :size="13" :class="{ 'is-spinning': syncing }" />
              <span>{{ syncing ? '同步中…' : '立即同步英雄表' }}</span>
            </button>
          </header>

          <p v-if="usingFallback" class="asset-note" role="status">
            <AppIcon name="info" :size="14" />
            <span>
              未连接后端，英雄表暂用内置兜底列表（{{ champions.length }} 位）；同步将在后端可用时写入 SQLite。{{
                assetsError ? `（${assetsError}）` : ''
              }}
            </span>
          </p>
          <p v-else-if="assetsError" class="asset-note is-error" role="alert">
            <AppIcon name="alert" :size="14" />
            <span>静态资源操作提示：{{ assetsError }}</span>
          </p>
          <p v-if="syncNotice" class="asset-note is-ok" role="status">
            <AppIcon name="check" :size="14" />
            <span>{{ syncNotice }}</span>
          </p>

          <div class="table-wrap">
            <table class="version-table">
              <thead>
                <tr>
                  <th scope="col">资源</th>
                  <th scope="col">版本</th>
                  <th scope="col">更新时间</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="row in versionRows" :key="row.kind">
                  <td>{{ row.label }}</td>
                  <td><code class="version-code">{{ row.version }}</code></td>
                  <td>{{ row.updatedAtText }}</td>
                </tr>
                <tr v-if="versionRows.length === 0">
                  <td colspan="3" class="table-empty">
                    暂无资源版本记录，连接后端后点击「立即同步英雄表」写入。
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <p class="asset-foot">
            当前英雄表：<strong>{{ champions.length }}</strong> 位（本地 SQLite 缓存）
          </p>
        </section>

        <section class="panel settings-card" aria-label="本地数据与日志路径">
          <header class="card-head">
            <h2 class="card-title">本地数据与日志路径</h2>
            <span class="readonly-badge">
              <AppIcon name="lock" :size="11" />
              只读提示
            </span>
          </header>
          <ul class="paths-list">
            <li v-for="item in dataPaths" :key="item.label" class="path-item">
              <span class="path-label">{{ item.label }}</span>
              <code class="path-value">{{ item.value }}</code>
              <span class="path-note">{{ item.note }}</span>
            </li>
          </ul>
        </section>
      </div>
    </div>

    <PlayerNoteDialog
      :open="!!noteTarget"
      :puuid="noteTarget?.puuid ?? ''"
      :player-name="noteTarget?.name ?? ''"
      :initial-note="noteTarget?.note ?? null"
      @close="noteTarget = null"
    />
  </div>
</template>

<style scoped>
.settings {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.settings > :deep(.page-head) {
  margin-bottom: 2px;
}

.settings-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
  align-items: start;
}

.settings-col {
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-width: 0;
}

.settings-card {
  padding: 16px 16px 18px;
  min-width: 0;
}

.card-head {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 10px;
}

.card-title {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
  color: var(--ink);
}

.card-hint {
  margin-left: auto;
  font-size: 11px;
  color: var(--muted);
}

/* —— 主题卡片 —— */

.theme-cards {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}

.theme-card {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 8px;
  border-radius: 12px;
  border: 1.5px solid var(--line);
  background-color: transparent;
  text-align: left;
  font: inherit;
  color: var(--ink);
  cursor: pointer;
  transition:
    border-color 150ms ease,
    box-shadow 150ms ease,
    transform 150ms ease;
}

.theme-card:hover {
  border-color: color-mix(in srgb, var(--accent) 55%, var(--line));
  transform: translateY(-1px);
}

.theme-card.is-active {
  border-color: var(--accent);
  background-color: color-mix(in srgb, var(--accent) 7%, transparent);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--accent) 16%, transparent);
}

.theme-preview {
  position: relative;
  display: block;
  height: 46px;
  border-radius: 8px;
  border: 1px solid rgb(0 0 0 / 0.06);
  overflow: hidden;
}

.theme-preview-dot {
  position: absolute;
  top: 9px;
  left: 9px;
  width: 12px;
  height: 12px;
  border-radius: 50%;
  background-color: rgb(255 255 255 / 0.86);
  box-shadow: 0 1px 3px rgb(0 0 0 / 0.2);
}

.theme-preview-bar {
  position: absolute;
  left: 9px;
  bottom: 14px;
  width: 54%;
  height: 6px;
  border-radius: 3px;
  background-color: rgb(255 255 255 / 0.72);
}

.theme-preview-bar.is-short {
  bottom: 6px;
  width: 34%;
  opacity: 0.75;
}

.theme-card-body {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.theme-card-title {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 12px;
  font-weight: 600;
  color: var(--ink);
}

.theme-card-desc {
  font-size: 10px;
  line-height: 1.45;
  color: var(--muted);
}

.theme-check {
  position: absolute;
  top: 6px;
  right: 6px;
  display: grid;
  place-items: center;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background-color: var(--accent-strong);
  color: var(--on-accent);
}

/* —— 客户端诊断 —— */

.client-block {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.diag-meta {
  padding: 14px 16px 16px;
}

.refresh-button {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  margin-left: auto;
  padding: 4px 10px;
  border-radius: 9px;
  border: 1px solid var(--line);
  background-color: var(--surface-strong);
  font-size: 11px;
  font-weight: 500;
  color: var(--ink);
  cursor: pointer;
  transition:
    border-color 150ms ease,
    color 150ms ease;
}

.refresh-button:hover:not(:disabled) {
  border-color: var(--accent);
  color: var(--accent-ink);
}

.refresh-button:disabled {
  cursor: progress;
  opacity: 0.7;
}

.is-spinning {
  animation: settings-spin 1s linear infinite;
}

@keyframes settings-spin {
  to {
    transform: rotate(360deg);
  }
}

.diag-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px 16px;
  margin: 0;
}

.diag-item {
  min-width: 0;
}

.diag-item dt {
  font-size: 11px;
  color: var(--muted);
}

.diag-item dd {
  margin: 1px 0 0;
  font-size: 13px;
  font-weight: 500;
  color: var(--ink);
  overflow-wrap: anywhere;
}

.diag-item dd.is-error {
  color: var(--danger);
  font-weight: 400;
}

/* —— 静态资源 —— */

.version-badge {
  padding: 1px 8px;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--accent) 28%, var(--line));
  background-color: color-mix(in srgb, var(--accent) 9%, transparent);
  font-family: var(--font-num);
  font-size: 11px;
  font-weight: 600;
  color: var(--accent-ink);
  white-space: nowrap;
}

.sync-button {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  margin-left: auto;
  padding: 5px 11px;
  border-radius: 9px;
  border: 1px solid var(--line);
  background-color: var(--surface-strong);
  font-size: 11px;
  font-weight: 500;
  color: var(--ink);
  cursor: pointer;
  transition:
    border-color 150ms ease,
    color 150ms ease;
}

.sync-button:hover:not(:disabled) {
  border-color: var(--accent);
  color: var(--accent-ink);
}

.sync-button:disabled {
  cursor: progress;
  opacity: 0.7;
}

.asset-note {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  margin: 0 0 8px;
  padding: 8px 10px;
  border-radius: 9px;
  border: 1px solid color-mix(in srgb, var(--info) 26%, transparent);
  background-color: color-mix(in srgb, var(--info) 8%, transparent);
  font-size: 11px;
  line-height: 1.55;
  color: var(--ink);
  overflow-wrap: anywhere;
}

.asset-note > svg {
  flex: none;
  margin-top: 2px;
  color: var(--info);
}

.asset-note.is-error {
  border-color: color-mix(in srgb, var(--danger) 30%, transparent);
  background-color: color-mix(in srgb, var(--danger) 8%, transparent);
}

.asset-note.is-error > svg {
  color: var(--danger);
}

.asset-note.is-ok {
  border-color: color-mix(in srgb, var(--success) 30%, transparent);
  background-color: color-mix(in srgb, var(--success) 9%, transparent);
}

.asset-note.is-ok > svg {
  color: var(--success);
}

.table-wrap {
  overflow-x: auto;
  border-radius: 10px;
  border: 1px solid var(--line);
}

.version-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 12px;
}

.version-table th {
  padding: 8px 10px;
  background-color: color-mix(in srgb, var(--bg) 55%, transparent);
  font-size: 11px;
  font-weight: 500;
  text-align: left;
  color: var(--muted);
  white-space: nowrap;
}

.version-table td {
  padding: 8px 10px;
  border-top: 1px solid var(--line);
  color: var(--ink);
  white-space: nowrap;
}

.version-table td:last-child {
  color: var(--muted);
}

.version-code {
  padding: 1px 5px;
  border-radius: 5px;
  background-color: color-mix(in srgb, var(--muted) 12%, transparent);
  font-family: var(--font-num);
  font-size: 11px;
  color: var(--ink);
}

.table-empty {
  text-align: center;
  color: var(--muted) !important;
  white-space: normal !important;
}

.asset-foot {
  margin: 9px 0 0;
  font-size: 11px;
  color: var(--muted);
}

.asset-foot strong {
  font-family: var(--font-num);
  color: var(--ink);
}

/* —— 路径提示 —— */

.readonly-badge {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  margin-left: auto;
  padding: 1px 8px;
  border-radius: 999px;
  border: 1px solid var(--line);
  background-color: color-mix(in srgb, var(--muted) 8%, transparent);
  font-size: 10px;
  color: var(--muted);
  white-space: nowrap;
}

.paths-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.path-item {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.path-label {
  font-size: 12px;
  font-weight: 500;
  color: var(--ink);
}

.path-value {
  display: block;
  padding: 6px 9px;
  border-radius: 8px;
  border: 1px solid var(--line);
  background-color: color-mix(in srgb, var(--bg) 55%, transparent);
  font-family: var(--font-num);
  font-size: 11px;
  line-height: 1.5;
  color: var(--ink);
  overflow-wrap: anywhere;
  user-select: all;
}

.path-note {
  font-size: 11px;
  color: var(--muted);
}

/* —— 玩家备注与避坑库 —— */

.notes-count {
  margin-left: auto;
  padding: 1px 8px;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--accent) 28%, var(--line));
  background-color: color-mix(in srgb, var(--accent) 9%, transparent);
  font-family: var(--font-num);
  font-size: 10.5px;
  font-weight: 600;
  color: var(--accent-ink);
  white-space: nowrap;
}

.notes-desc {
  margin: -2px 0 9px;
  font-size: 11.5px;
  line-height: 1.65;
  color: var(--muted);
}

.notes-search {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 0 9px;
  border-radius: 10px;
  border: 1px solid var(--line);
  background-color: color-mix(in srgb, var(--bg) 62%, var(--surface-strong));
  color: var(--muted);
  transition:
    border-color 150ms ease,
    box-shadow 150ms ease;
}

.notes-search:focus-within {
  border-color: var(--accent);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 14%, transparent);
}

.notes-search input {
  flex: 1;
  min-width: 0;
  height: 32px;
  border: none;
  background: transparent;
  font: inherit;
  font-size: 12px;
  color: var(--ink);
  outline: none;
}

.notes-search input::placeholder {
  color: var(--muted);
}

.notes-search-clear {
  display: grid;
  place-items: center;
  flex: none;
  width: 20px;
  height: 20px;
  border: none;
  border-radius: 6px;
  background-color: color-mix(in srgb, var(--muted) 12%, transparent);
  color: var(--muted);
  cursor: pointer;
}

.notes-search-clear:hover {
  color: var(--ink);
}

.notes-hint,
.notes-error {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  margin: 8px 0 0;
  padding: 7px 9px;
  border-radius: 9px;
  border: 1px solid color-mix(in srgb, var(--info) 26%, transparent);
  background-color: color-mix(in srgb, var(--info) 8%, transparent);
  font-size: 11px;
  line-height: 1.55;
  color: var(--ink);
  overflow-wrap: anywhere;
}

.notes-hint > svg,
.notes-error > svg {
  flex: none;
  margin-top: 2px;
  color: var(--info);
}

.notes-error {
  border-color: color-mix(in srgb, var(--danger) 32%, transparent);
  background-color: color-mix(in srgb, var(--danger) 8%, transparent);
}

.notes-error > svg {
  color: var(--danger);
}

.notes-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 10px 0 0;
  padding: 0;
  list-style: none;
}

.note-row {
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding: 9px 10px;
  border-radius: 11px;
  border: 1px solid var(--line);
  background-color: color-mix(in srgb, var(--surface-strong) 72%, transparent);
  transition: border-color 150ms ease;
}

.note-row:hover {
  border-color: color-mix(in srgb, var(--accent) 36%, var(--line));
}

.note-row-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 7px;
  min-width: 0;
}

.note-row-link {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 0;
  border: none;
  background: transparent;
  font-family: var(--font-num);
  font-size: 11.5px;
  font-weight: 600;
  color: var(--accent-ink);
  cursor: pointer;
}

.note-row-link:hover {
  text-decoration: underline;
  text-underline-offset: 2px;
}

.note-row-tag {
  padding: 0 7px;
  border-radius: 999px;
  border: 1px solid var(--line);
  background-color: color-mix(in srgb, var(--muted) 8%, transparent);
  font-size: 10px;
  font-weight: 500;
  line-height: 1.65;
  color: var(--muted);
  white-space: nowrap;
}

.note-row-tag.is-danger {
  border-color: color-mix(in srgb, var(--danger) 36%, transparent);
  background-color: color-mix(in srgb, var(--danger) 10%, transparent);
  color: var(--danger);
}

.note-row-tag.is-positive {
  border-color: color-mix(in srgb, var(--success) 36%, transparent);
  background-color: color-mix(in srgb, var(--success) 10%, transparent);
  color: var(--success);
}

.note-row-tag.is-neutral {
  border-color: color-mix(in srgb, var(--info) 32%, transparent);
  background-color: color-mix(in srgb, var(--info) 8%, transparent);
  color: var(--info);
}

.note-row-time {
  margin-left: auto;
  font-family: var(--font-num);
  font-size: 10px;
  color: var(--muted);
  white-space: nowrap;
}

.note-row-body {
  margin: 0;
  font-size: 12px;
  line-height: 1.6;
  color: var(--ink);
  overflow-wrap: anywhere;
}

.note-row-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.note-action {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 9px;
  border-radius: 8px;
  border: 1px solid var(--line);
  background-color: transparent;
  font: inherit;
  font-size: 11px;
  font-weight: 500;
  color: var(--ink);
  cursor: pointer;
  transition:
    border-color 150ms ease,
    background-color 150ms ease,
    color 150ms ease;
}

.note-action:hover:not(:disabled) {
  border-color: var(--accent);
  color: var(--accent-ink);
}

.note-action.is-danger {
  color: var(--muted);
}

.note-action.is-danger:hover:not(:disabled),
.note-action.is-danger.is-confirming {
  border-color: color-mix(in srgb, var(--danger) 42%, var(--line));
  background-color: color-mix(in srgb, var(--danger) 10%, transparent);
  color: var(--danger);
}

.note-action:disabled {
  opacity: 0.6;
  cursor: progress;
}

.notes-empty {
  margin: 10px 0 0;
  padding: 14px 12px;
  border-radius: 10px;
  border: 1px dashed var(--line);
  font-size: 12px;
  line-height: 1.65;
  text-align: center;
  color: var(--muted);
}

@media (max-width: 1040px) {
  .settings-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 520px) {
  .theme-cards {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
