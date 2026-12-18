<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { storeToRefs } from 'pinia'

import ChampionPriorityPicker from '@/components/automation/ChampionPriorityPicker.vue'
import AppIcon from '@/components/icons/AppIcon.vue'
import RuneConfigurator from '@/components/runes/RuneConfigurator.vue'
import MascotPreferences from '@/components/settings/MascotPreferences.vue'
import ToggleSwitch from '@/components/ui/ToggleSwitch.vue'
import { championSquareUrl, handleImageError } from '@/lib/assets'
import { championById } from '@/lib/champions'
import { clientCommands } from '@/lib/ipc/commands'
import { toIpcError } from '@/lib/ipc/errors'
import { THEMES } from '@/lib/theme'
import { useAutomationStore, type PriorityListTarget } from '@/stores/automation'
import { useClientStore } from '@/stores/client'
import { useThemeStore } from '@/stores/theme'

type TabId = 'runes' | 'pickban' | 'aram' | 'postgame' | 'assistant'

const TABS: ReadonlyArray<{ id: TabId; label: string }> = [
  { id: 'runes', label: '符文配置' },
  { id: 'pickban', label: '选人与禁用' },
  { id: 'aram', label: '大乱斗秒抢' },
  { id: 'postgame', label: '局后流与接受' },
  { id: 'assistant', label: '个性化与辅助' },
]

const activeTab = ref<TabId>('runes')

const automationStore = useAutomationStore()
const clientStore = useClientStore()
const themeStore = useThemeStore()
const { theme } = storeToRefs(themeStore)
const { champSelect } = storeToRefs(clientStore)
const {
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
  loaded,
  saving,
  saveError,
  loadError,
  usingFallback,
} = storeToRefs(automationStore)

onMounted(() => {
  void automationStore.ensureLoaded()
})

// —— 优先队列更新（任意增删 / 上移下移都经 v-model 一次性持久化到 settings_update） ——

function onPriorityUpdate(target: PriorityListTarget, ids: number[]) {
  if (target === 'autoPick') void automationStore.setAutoPick({ championIds: ids })
  else if (target === 'autoBan') void automationStore.setAutoBan({ championIds: ids })
  else void automationStore.setAramBench({ wishlistChampionIds: ids })
}

// —— 延迟滑块：拖动时本地草稿即时显示，释放时落盘 settings_update ——

const lockDelayDraft = ref<number | null>(null)
const banDelayDraft = ref<number | null>(null)
const grabDelayDraft = ref<number | null>(null)

const lockDelayShown = computed(() => lockDelayDraft.value ?? autoPick.value.lockDelayMs)
const banDelayShown = computed(() => banDelayDraft.value ?? autoBan.value.banDelayMs)
const grabDelayShown = computed(() => grabDelayDraft.value ?? aramBench.value.grabDelayMs)

function rangeValue(event: Event): number {
  return Number((event.target as HTMLInputElement).value)
}

function onLockDelayInput(event: Event) {
  lockDelayDraft.value = rangeValue(event)
}

function onLockDelayCommit(event: Event) {
  const value = rangeValue(event)
  lockDelayDraft.value = null
  void automationStore.setAutoPick({ lockDelayMs: value })
}

function onBanDelayInput(event: Event) {
  banDelayDraft.value = rangeValue(event)
}

function onBanDelayCommit(event: Event) {
  const value = rangeValue(event)
  banDelayDraft.value = null
  void automationStore.setAutoBan({ banDelayMs: value })
}

function onGrabDelayInput(event: Event) {
  grabDelayDraft.value = rangeValue(event)
}

function onGrabDelayCommit(event: Event) {
  const value = rangeValue(event)
  grabDelayDraft.value = null
  void automationStore.setAramBench({ grabDelayMs: value })
}

// —— 大乱斗实时备战席 ——

interface BenchChampion {
  id: number
  name: string
  alias: string
}

const localChampionName = computed(() => {
  const id = champSelect.value?.localChampionId ?? 0
  if (!id) return null
  return championById(id)?.name ?? `英雄 ${id}`
})

const benchChampions = computed<BenchChampion[]>(() => {
  const summary = champSelect.value
  if (!summary || !summary.benchEnabled) return []
  return summary.benchChampionIds.map((id) => {
    const record = championById(id)
    return {
      id,
      name: record?.name ?? `英雄 ${id}`,
      alias: record?.alias ?? '',
    }
  })
})

const swappingId = ref<number | null>(null)
const swapFeedback = ref<{ type: 'success' | 'error'; message: string } | null>(null)

async function swapBenchChampion(championId: number, name: string) {
  if (swappingId.value !== null) return
  swappingId.value = championId
  swapFeedback.value = null
  try {
    await clientCommands.swapBenchChampion(championId)
    swapFeedback.value = {
      type: 'success',
      message: `已向客户端发送备战席秒换请求：${name}，等待选人状态刷新。`,
    }
  } catch (cause) {
    swapFeedback.value = {
      type: 'error',
      message: `秒换 ${name} 失败：${toIpcError(cause).message}`,
    }
  } finally {
    swappingId.value = null
  }
}
</script>

<template>
  <div class="automation">
    <header class="auto-head">
      <p class="eyebrow">自动工具</p>
      <h1 class="auto-title">智能自动化中心 · 战局快人一步</h1>
      <p class="auto-sub">
        符文一键写入、自动选人 /
        禁用、大乱斗备战席秒抢与局后流自动化现已全部接通后端自动化引擎；个性化辅助偏好会诚实保存并注明开发中状态。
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

    <!-- 全局加载 / 保存状态 -->
    <p v-if="!loaded" class="state-banner" role="status">正在读取自动化设置…</p>
    <template v-else>
      <p v-if="saveError" class="state-banner is-error" role="alert">
        <AppIcon name="alert" :size="14" />
        <span>保存失败：{{ saveError }}（已恢复原设置）</span>
      </p>
      <p v-else-if="saving" class="state-banner" role="status">
        <AppIcon name="refresh" :size="14" />
        <span>正在保存设置…</span>
      </p>
      <p v-else-if="usingFallback && loadError" class="state-banner" role="status">
        <AppIcon name="info" :size="14" />
        <span>未连接后端，当前显示本地默认设置；修改会在保存失败时自动回滚。</span>
      </p>

      <!-- 1. 符文配置：左栏符文配置器 + 右上核心自动化总开关 + 右下看板娘个性化与主题 -->
      <div v-if="activeTab === 'runes'" class="auto-grid">
        <div class="auto-left">
          <RuneConfigurator />
        </div>

        <div class="auto-right">
          <section class="panel settings-card" aria-label="核心自动化总开关">
            <header class="card-head">
              <h2 class="card-title">核心自动化总开关</h2>
              <span class="real-badge">真实生效</span>
            </header>

            <ul class="settings-list">
              <li class="setting-item">
                <div class="setting-row">
                  <span class="setting-icon"><AppIcon name="sparkles" :size="16" /></span>
                  <div class="setting-text">
                    <h3 class="setting-title">自动应用符文</h3>
                    <p class="setting-desc">
                      进入选人检测到本局英雄后，自动把下方配置器切到该英雄并一键写入符文页。
                    </p>
                  </div>
                  <ToggleSwitch
                    :model-value="autoRunes"
                    label="自动应用符文"
                    hide-label
                    :disabled="!loaded"
                    @update:model-value="(value) => automationStore.setAutoRunes(value === true)"
                  />
                </div>
              </li>
              <li class="setting-item">
                <div class="setting-row">
                  <span class="setting-icon"><AppIcon name="check" :size="16" /></span>
                  <div class="setting-text">
                    <h3 class="setting-title">自动接受对局</h3>
                    <p class="setting-desc">
                      匹配成功后自动替你接受对局，由后端自动化引擎真实执行。
                    </p>
                  </div>
                  <ToggleSwitch
                    :model-value="autoAccept"
                    label="自动接受对局"
                    hide-label
                    :disabled="!loaded"
                    @update:model-value="(value) => automationStore.setAutoAccept(value === true)"
                  />
                </div>
              </li>
              <li class="setting-item">
                <div class="setting-row">
                  <span class="setting-icon"><AppIcon name="sword" :size="16" /></span>
                  <div class="setting-text">
                    <h3 class="setting-title">自动选人</h3>
                    <p class="setting-desc">
                      轮到你选人时按「选人与禁用」页的优先队列自动锁定英雄。
                    </p>
                  </div>
                  <ToggleSwitch
                    :model-value="autoPick.enabled"
                    label="自动选人"
                    hide-label
                    :disabled="!loaded"
                    @update:model-value="
                      (value) => automationStore.setAutoPick({ enabled: value === true })
                    "
                  />
                </div>
              </li>
              <li class="setting-item">
                <div class="setting-row">
                  <span class="setting-icon"><AppIcon name="helmet" :size="16" /></span>
                  <div class="setting-text">
                    <h3 class="setting-title">大乱斗备战席秒抢</h3>
                    <p class="setting-desc">
                      大乱斗 / 海克斯大乱斗选人时按心愿英雄榜自动抢下更高优先级的备战席英雄。
                    </p>
                  </div>
                  <ToggleSwitch
                    :model-value="aramBench.enabled"
                    label="大乱斗备战席秒抢"
                    hide-label
                    :disabled="!loaded"
                    @update:model-value="
                      (value) => automationStore.setAramBench({ enabled: value === true })
                    "
                  />
                </div>
              </li>
            </ul>
          </section>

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
                  :aria-label="`${item.label}主题`"
                  :title="item.description"
                  @click="themeStore.setTheme(item.id)"
                >
                  <span class="theme-dot" :style="{ backgroundColor: item.swatch }" />
                  <span>{{ item.label }}</span>
                </button>
              </div>
            </div>
          </section>
        </div>
      </div>

      <!-- 2. 选人与禁用 -->
      <div v-else-if="activeTab === 'pickban'" class="auto-cards-grid">
        <section class="panel feature-card" aria-label="真实自动选人">
          <header class="card-head">
            <h2 class="card-title">真实自动选人</h2>
            <span class="real-badge">真实生效</span>
          </header>
          <div class="setting-row">
            <span class="setting-icon"><AppIcon name="sword" :size="16" /></span>
            <div class="setting-text">
              <h3 class="setting-title">轮到我方选人时自动锁定</h3>
              <p class="setting-desc">
                按优先队列从高到低选择当前可用的第一名英雄，并在设定延迟后锁定。
              </p>
            </div>
            <ToggleSwitch
              :model-value="autoPick.enabled"
              label="开启自动选人"
              hide-label
              :disabled="!loaded"
              @update:model-value="
                (value) => automationStore.setAutoPick({ enabled: value === true })
              "
            />
          </div>

          <ChampionPriorityPicker
            :model-value="autoPick.championIds"
            label="选人优先队列"
            placeholder="搜索 173 位英雄加入选人优先队列"
            empty-hint="还没有添加优先英雄；未选择时不会自动锁定任何英雄。"
            :disabled="!loaded"
            @update:model-value="(ids) => onPriorityUpdate('autoPick', ids)"
          />

          <div class="slider-field">
            <div class="slider-head">
              <label class="slider-label" for="auto-pick-delay">锁定延迟</label>
              <span class="slider-value">{{ lockDelayShown }} ms</span>
            </div>
            <input
              id="auto-pick-delay"
              class="delay-range"
              type="range"
              min="0"
              max="3000"
              step="50"
              :value="lockDelayShown"
              :disabled="!loaded"
              aria-label="自动选人锁定延迟毫秒"
              @input="onLockDelayInput"
              @change="onLockDelayCommit"
            />
            <p class="slider-hint">
              延迟越大，越能先展示预选并与队友沟通；0 ms 表示轮到你时立即锁定。
            </p>
          </div>
        </section>

        <section class="panel feature-card" aria-label="真实自动禁用">
          <header class="card-head">
            <h2 class="card-title">真实自动禁用</h2>
            <span class="real-badge">真实生效</span>
          </header>
          <div class="setting-row">
            <span class="setting-icon"><AppIcon name="shield" :size="16" /></span>
            <div class="setting-text">
              <h3 class="setting-title">轮到我方禁用时自动禁用</h3>
              <p class="setting-desc">按禁用优先队列自动禁用第一名可禁用英雄，到禁用延迟后提交。</p>
            </div>
            <ToggleSwitch
              :model-value="autoBan.enabled"
              label="开启自动禁用"
              hide-label
              :disabled="!loaded"
              @update:model-value="
                (value) => automationStore.setAutoBan({ enabled: value === true })
              "
            />
          </div>

          <p class="safety-note" role="note">
            <AppIcon name="shield" :size="14" />
            <span>
              <strong>自动跳过队友预选意图，绝不误禁：</strong
              >后端会在禁用前检查队友的预选与意图，只从你的优先队列里挑选不会误伤队友的英雄。
            </span>
          </p>

          <ChampionPriorityPicker
            :model-value="autoBan.championIds"
            label="禁用优先队列"
            placeholder="搜索 173 位英雄加入禁用优先队列"
            empty-hint="还没有添加禁用英雄；未选择时不会自动禁用任何英雄。"
            :disabled="!loaded"
            @update:model-value="(ids) => onPriorityUpdate('autoBan', ids)"
          />

          <div class="slider-field">
            <div class="slider-head">
              <label class="slider-label" for="auto-ban-delay">禁用延迟</label>
              <span class="slider-value">{{ banDelayShown }} ms</span>
            </div>
            <input
              id="auto-ban-delay"
              class="delay-range"
              type="range"
              min="0"
              max="3000"
              step="50"
              :value="banDelayShown"
              :disabled="!loaded"
              aria-label="自动禁用延迟毫秒"
              @input="onBanDelayInput"
              @change="onBanDelayCommit"
            />
            <p class="slider-hint">默认 1000 ms，给后端留出读取队友预选意图的时间，避免误禁。</p>
          </div>
        </section>
      </div>

      <!-- 3. 大乱斗秒抢 -->
      <div v-else-if="activeTab === 'aram'" class="auto-cards-grid">
        <section class="panel feature-card" aria-label="大乱斗备战席自动秒抢">
          <header class="card-head">
            <h2 class="card-title">大乱斗 / 海克斯大乱斗备战席秒抢</h2>
            <span class="real-badge">真实生效</span>
          </header>
          <div class="setting-row">
            <span class="setting-icon"><AppIcon name="helmet" :size="16" /></span>
            <div class="setting-text">
              <h3 class="setting-title">自动抢下更高优先级的备战席英雄</h3>
              <p class="setting-desc">
                只抢比当前所持英雄优先级更高的备战席英雄，心愿榜靠前的英雄最优先。
              </p>
            </div>
            <ToggleSwitch
              :model-value="aramBench.enabled"
              label="开启大乱斗备战席秒抢"
              hide-label
              :disabled="!loaded"
              @update:model-value="
                (value) => automationStore.setAramBench({ enabled: value === true })
              "
            />
          </div>

          <p class="safety-note" role="note">
            <AppIcon name="info" :size="14" />
            <span>
              <strong>只抢比当前所持英雄优先级更高的备战席英雄：</strong
              >如果心愿榜没有命中备战席，或当前英雄优先级更高，就保持不动；关闭开关立即停止自动换英雄。
            </span>
          </p>

          <ChampionPriorityPicker
            :model-value="aramBench.wishlistChampionIds"
            label="心愿英雄榜"
            placeholder="搜索 173 位英雄加入心愿英雄榜"
            empty-hint="心愿英雄榜为空；未配置心愿英雄时不会自动抢备战席英雄。"
            :disabled="!loaded"
            @update:model-value="(ids) => onPriorityUpdate('aramBench', ids)"
          />

          <div class="slider-field">
            <div class="slider-head">
              <label class="slider-label" for="aram-grab-delay">抢夺延迟</label>
              <span class="slider-value">{{ grabDelayShown }} ms</span>
            </div>
            <input
              id="aram-grab-delay"
              class="delay-range"
              type="range"
              min="0"
              max="3000"
              step="50"
              :value="grabDelayShown"
              :disabled="!loaded"
              aria-label="大乱斗备战席抢夺延迟毫秒"
              @input="onGrabDelayInput"
              @change="onGrabDelayCommit"
            />
            <p class="slider-hint">
              默认 300 ms，进入选人事件后按延迟执行一次秒抢，不会重复刷请求。
            </p>
          </div>
        </section>

        <section class="panel feature-card" aria-label="实时备战席">
          <header class="card-head">
            <h2 class="card-title">实时备战席</h2>
            <span v-if="champSelect?.benchEnabled" class="real-badge">选人联动中</span>
            <span v-else class="muted-badge">等待选人事件</span>
          </header>

          <template v-if="champSelect && champSelect.benchEnabled">
            <p class="bench-summary">
              当前英雄：
              <strong>{{ localChampionName ?? '未知' }}</strong>
              <span v-if="champSelect.localChampionLocked" class="bench-state">已锁定</span>
              <span v-if="champSelect.assignedPosition" class="bench-position">
                分路 {{ champSelect.assignedPosition }}
              </span>
            </p>

            <div v-if="benchChampions.length > 0" class="bench-grid">
              <button
                v-for="(champion, index) in benchChampions"
                :key="champion.id"
                type="button"
                class="bench-card"
                :disabled="swappingId !== null"
                :aria-label="`秒换 ${champion.name}`"
                :title="`秒换 ${champion.name} · ${champion.alias}`"
                @click="swapBenchChampion(champion.id, champion.name)"
              >
                <span class="bench-index">#{{ index + 1 }}</span>
                <img
                  :src="championSquareUrl(champion.alias)"
                  :alt="champion.name"
                  width="44"
                  height="44"
                  loading="lazy"
                  @error="handleImageError($event)"
                />
                <span class="bench-name">{{ champion.name }}</span>
                <span class="bench-alias">{{ champion.alias }}</span>
                <span class="bench-action">
                  {{ swappingId === champion.id ? '秒换中…' : '一键秒换' }}
                </span>
              </button>
            </div>
            <p v-else class="bench-empty">备战席暂时没有可用英雄，或所有英雄都已在你手中。</p>
          </template>
          <p v-else-if="champSelect" class="bench-empty">
            当前选人没有启用备战席（通常只在极地大乱斗 / 海克斯大乱斗模式出现）。
          </p>
          <p v-else class="bench-empty">
            当前未处于选人阶段。进入大乱斗选人后，这里会通过
            <code>client:champ_select</code> 事件实时显示可换英雄，点击即可手动一秒换人。
          </p>

          <p
            v-if="swapFeedback"
            class="feedback-note"
            :class="swapFeedback.type === 'success' ? 'is-success' : 'is-error'"
            :role="swapFeedback.type === 'success' ? 'status' : 'alert'"
          >
            <AppIcon :name="swapFeedback.type === 'success' ? 'check' : 'alert'" :size="14" />
            <span>{{ swapFeedback.message }}</span>
          </p>
        </section>
      </div>

      <!-- 4. 局后流与接受 -->
      <div v-else-if="activeTab === 'postgame'" class="auto-cards-grid">
        <section class="panel feature-card" aria-label="自动接受对局">
          <header class="card-head">
            <h2 class="card-title">自动接受对局</h2>
            <span class="real-badge">真实生效</span>
          </header>
          <div class="setting-row">
            <span class="setting-icon"><AppIcon name="check" :size="16" /></span>
            <div class="setting-text">
              <h3 class="setting-title">匹配成功后自动接受</h3>
              <p class="setting-desc">
                在 ReadyCheck 阶段自动替你点击接受，由后端自动化引擎真实执行；每局只触发一次。
              </p>
            </div>
            <ToggleSwitch
              :model-value="autoAccept"
              label="自动接受对局"
              hide-label
              :disabled="!loaded"
              @update:model-value="(value) => automationStore.setAutoAccept(value === true)"
            />
          </div>
          <p class="safety-note" role="note">
            <AppIcon name="shield" :size="14" />
            <span>一次性触发：只在检测到 ReadyCheck 时提交一次接受请求；失败不会循环重试。</span>
          </p>
        </section>

        <section class="panel feature-card" aria-label="结算与局后流程">
          <header class="card-head">
            <h2 class="card-title">结算与局后流程</h2>
            <span class="real-badge">真实生效</span>
          </header>

          <ul class="settings-list">
            <li class="setting-item">
              <div class="setting-row">
                <span class="setting-icon"><AppIcon name="sparkles" :size="16" /></span>
                <div class="setting-text">
                  <h3 class="setting-title">结算自动点赞队友</h3>
                  <p class="setting-desc">
                    在结算界面自动为每位队友点赞（尊敬对手 / 队友），每局只执行一次。
                  </p>
                </div>
                <ToggleSwitch
                  :model-value="postGame.autoHonor"
                  label="结算自动点赞队友"
                  hide-label
                  :disabled="!loaded"
                  @update:model-value="
                    (value) => automationStore.setPostGame({ autoHonor: value === true })
                  "
                />
              </div>
            </li>
            <li class="setting-item">
              <div class="setting-row">
                <span class="setting-icon"><AppIcon name="refresh" :size="16" /></span>
                <div class="setting-text">
                  <h3 class="setting-title">自动点击再来一局</h3>
                  <p class="setting-desc">
                    在结算界面自动点击「再来一局」，沿用本局模式，不会替你修改房间设置。
                  </p>
                </div>
                <ToggleSwitch
                  :model-value="postGame.autoPlayAgain"
                  label="自动点击再来一局"
                  hide-label
                  :disabled="!loaded"
                  @update:model-value="
                    (value) => automationStore.setPostGame({ autoPlayAgain: value === true })
                  "
                />
              </div>
            </li>
            <li class="setting-item">
              <div class="setting-row">
                <span class="setting-icon"><AppIcon name="play" :size="16" /></span>
                <div class="setting-text">
                  <h3 class="setting-title">再来一局后自动重开匹配</h3>
                  <p class="setting-desc">
                    回到房间后自动重新开始匹配；仅在已经通过「再来一局」回到房间时触发。
                  </p>
                </div>
                <ToggleSwitch
                  :model-value="postGame.autoRequeue"
                  label="再来一局后自动重开匹配"
                  hide-label
                  :disabled="!loaded"
                  @update:model-value="
                    (value) => automationStore.setPostGame({ autoRequeue: value === true })
                  "
                />
              </div>
            </li>
          </ul>

          <p class="safety-note" role="note">
            <AppIcon name="shield" :size="14" />
            <span>
              <strong>一次性触发安全说明：</strong
              >每项局后动作每局只在对应阶段触发一次；失败或阶段不匹配时不会循环重试；关闭任一开关立即失效。自动重开匹配依赖已回到房间，不会在未准备好时反复排队。
            </span>
          </p>
        </section>
      </div>

      <!-- 5. 个性化与辅助 -->
      <div v-else class="auto-cards-grid">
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
                :aria-label="`${item.label}主题`"
                :title="item.description"
                @click="themeStore.setTheme(item.id)"
              >
                <span class="theme-dot" :style="{ backgroundColor: item.swatch }" />
                <span>{{ item.label }}</span>
              </button>
            </div>
          </div>
        </section>

        <section class="panel feature-card" aria-label="辅助偏好">
          <header class="card-head">
            <h2 class="card-title">辅助偏好</h2>
            <span class="muted-badge">偏好已保存 · 执行开发中</span>
          </header>

          <ul class="settings-list">
            <li class="setting-item">
              <div class="setting-row">
                <span class="setting-icon"><AppIcon name="flame" :size="16" /></span>
                <div class="setting-text">
                  <h3 class="setting-title">局内打野计时</h3>
                  <p class="setting-desc">
                    偏好已保存；野怪刷新记录与局内提示仍在开发中，不会改变对局。
                  </p>
                </div>
                <ToggleSwitch
                  :model-value="jungleTimer"
                  label="局内打野计时"
                  hide-label
                  :disabled="!loaded"
                  @update:model-value="(value) => automationStore.setJungleTimer(value === true)"
                />
              </div>
            </li>
            <li class="setting-item">
              <div class="setting-row">
                <span class="setting-icon"><AppIcon name="clock" :size="16" /></span>
                <div class="setting-text">
                  <h3 class="setting-title">自动发送对面闪现时间</h3>
                  <p class="setting-desc">偏好已保存；自动计时并发送到聊天框的功能仍在开发中。</p>
                </div>
                <ToggleSwitch
                  :model-value="autoSendFlashTime"
                  label="自动发送对面闪现时间"
                  hide-label
                  :disabled="!loaded"
                  @update:model-value="
                    (value) => automationStore.setAutoSendFlashTime(value === true)
                  "
                />
              </div>
            </li>
            <li class="setting-item">
              <div class="setting-row">
                <span class="setting-icon"><AppIcon name="volume" :size="16" /></span>
                <div class="setting-text">
                  <h3 class="setting-title">看板娘语音播报</h3>
                  <p class="setting-desc">
                    偏好已保存；对局事件触发语音播报仍在开发中，不会播放音频。
                  </p>
                </div>
                <ToggleSwitch
                  :model-value="voiceBroadcast"
                  label="看板娘语音播报"
                  hide-label
                  :disabled="!loaded"
                  @update:model-value="(value) => automationStore.setVoiceBroadcast(value === true)"
                />
              </div>
            </li>
            <li class="setting-item">
              <div class="setting-row">
                <span class="setting-icon"><AppIcon name="user" :size="16" /></span>
                <div class="setting-text">
                  <h3 class="setting-title">局内助手</h3>
                  <p class="setting-desc">偏好已保存；局内实时助手提示仍在开发中，不会改变对局。</p>
                </div>
                <ToggleSwitch
                  :model-value="liveAssistant"
                  label="局内助手"
                  hide-label
                  :disabled="!loaded"
                  @update:model-value="(value) => automationStore.setLiveAssistant(value === true)"
                />
              </div>
            </li>
          </ul>
        </section>
      </div>
    </template>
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
  max-width: 74ch;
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
  font: inherit;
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

.state-banner {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 0;
  padding: 8px 12px;
  border-radius: 10px;
  border: 1px solid var(--line);
  background-color: color-mix(in srgb, var(--surface-strong) 70%, transparent);
  font-size: 12px;
  line-height: 1.55;
  color: var(--muted);
}

.state-banner.is-error {
  border-color: color-mix(in srgb, var(--danger) 34%, transparent);
  background-color: color-mix(in srgb, var(--danger) 8%, transparent);
  color: var(--danger);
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

.auto-cards-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
  align-items: start;
}

.settings-card,
.mascot-card,
.feature-card {
  padding: 16px 16px 18px;
  min-width: 0;
}

.feature-card {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.card-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
}

.feature-card .card-head {
  margin-bottom: 0;
}

.card-title {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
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

.muted-badge {
  padding: 0 7px;
  border-radius: 999px;
  border: 1px solid var(--line);
  background-color: color-mix(in srgb, var(--muted) 8%, transparent);
  font-size: 10px;
  font-weight: 500;
  line-height: 1.6;
  color: var(--muted);
}

/* —— 设置列表 —— */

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
  padding: 10px 0;
}

.settings-card .setting-row:first-child,
.feature-card > .setting-row {
  padding-top: 2px;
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

/* —— 安全提示 / 反馈 —— */

.safety-note {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  margin: 0;
  padding: 9px 11px;
  border-radius: 10px;
  border: 1px solid color-mix(in srgb, var(--info) 28%, transparent);
  background-color: color-mix(in srgb, var(--info) 8%, transparent);
  font-size: 11px;
  line-height: 1.6;
  color: var(--ink);
}

.safety-note > svg {
  flex: none;
  margin-top: 2px;
  color: var(--info);
}

.safety-note strong {
  font-weight: 600;
}

.feedback-note {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  margin: 0;
  padding: 9px 11px;
  border-radius: 10px;
  font-size: 12px;
  line-height: 1.55;
}

.feedback-note > svg {
  flex: none;
  margin-top: 2px;
}

.feedback-note.is-success {
  border: 1px solid color-mix(in srgb, var(--success) 38%, transparent);
  background-color: color-mix(in srgb, var(--success) 11%, transparent);
  color: var(--success);
}

.feedback-note.is-error {
  border: 1px solid color-mix(in srgb, var(--danger) 38%, transparent);
  background-color: color-mix(in srgb, var(--danger) 9%, transparent);
  color: var(--danger);
}

/* —— 延迟滑块 —— */

.slider-field {
  padding: 10px 12px 11px;
  border-radius: 11px;
  border: 1px solid var(--line);
  background-color: color-mix(in srgb, var(--bg) 55%, transparent);
}

.slider-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 5px;
}

.slider-label {
  font-size: 12px;
  font-weight: 600;
  color: var(--ink);
}

.slider-value {
  font-family: var(--font-num);
  font-size: 12px;
  font-weight: 600;
  color: var(--accent-ink);
}

.delay-range {
  width: 100%;
  height: 6px;
  margin: 4px 0 6px;
  border-radius: 999px;
  appearance: none;
  background: var(--track);
  cursor: pointer;
}

.delay-range:disabled {
  cursor: not-allowed;
  opacity: 0.6;
}

.delay-range::-webkit-slider-thumb {
  appearance: none;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background-color: var(--knob);
  border: 2px solid var(--accent-strong);
  box-shadow: 0 2px 6px rgb(var(--shadow-rgb) / 0.25);
}

.delay-range::-moz-range-thumb {
  width: 14px;
  height: 14px;
  border-radius: 50%;
  background-color: var(--knob);
  border: 2px solid var(--accent-strong);
  box-shadow: 0 2px 6px rgb(var(--shadow-rgb) / 0.25);
}

.slider-hint {
  margin: 0;
  font-size: 11px;
  line-height: 1.55;
  color: var(--muted);
}

/* —— 实时备战席 —— */

.bench-summary {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin: 0;
  font-size: 12px;
  color: var(--muted);
}

.bench-summary strong {
  color: var(--ink);
  font-weight: 600;
}

.bench-state {
  padding: 0 7px;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--success) 40%, transparent);
  background-color: color-mix(in srgb, var(--success) 12%, transparent);
  font-size: 10px;
  line-height: 1.65;
  color: var(--success);
}

.bench-position {
  padding: 0 7px;
  border-radius: 999px;
  border: 1px solid var(--line);
  font-size: 10px;
  line-height: 1.65;
  color: var(--muted);
}

.bench-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(104px, 1fr));
  gap: 8px;
}

.bench-card {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
  padding: 10px 6px 8px;
  border-radius: 12px;
  border: 1px solid var(--line);
  background-color: color-mix(in srgb, var(--bg) 55%, transparent);
  font: inherit;
  color: var(--ink);
  cursor: pointer;
  transition:
    border-color 150ms ease,
    background-color 150ms ease,
    transform 120ms ease;
}

.bench-card:hover:not(:disabled) {
  border-color: var(--accent);
  background-color: color-mix(in srgb, var(--accent) 10%, var(--surface-strong));
  transform: translateY(-1px);
}

.bench-card:disabled {
  opacity: 0.62;
  cursor: progress;
}

.bench-index {
  position: absolute;
  top: 5px;
  left: 6px;
  font-family: var(--font-num);
  font-size: 10px;
  font-weight: 700;
  color: var(--accent-ink);
}

.bench-card img {
  border-radius: 50%;
  border: 2px solid color-mix(in srgb, var(--accent) 46%, transparent);
  background-color: var(--surface-strong);
  object-fit: cover;
}

.bench-name {
  font-size: 12px;
  font-weight: 600;
  line-height: 1.35;
  white-space: nowrap;
}

.bench-alias {
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: var(--font-num);
  font-size: 9px;
  color: var(--muted);
}

.bench-action {
  margin-top: 2px;
  padding: 1px 8px;
  border-radius: 999px;
  background-color: color-mix(in srgb, var(--accent) 14%, transparent);
  font-size: 10px;
  font-weight: 500;
  line-height: 1.7;
  color: var(--accent-ink);
}

.bench-empty {
  margin: 0;
  padding: 14px 12px;
  border-radius: 10px;
  border: 1px dashed var(--line);
  font-size: 12px;
  line-height: 1.65;
  color: var(--muted);
}

.bench-empty code {
  padding: 1px 5px;
  border-radius: 5px;
  background-color: color-mix(in srgb, var(--muted) 12%, transparent);
  font-family: var(--font-num);
  font-size: 11px;
}

/* —— 看板娘个性化 / 主题 —— */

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
  font: inherit;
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

@media (max-width: 1080px) {
  .auto-grid,
  .auto-cards-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
