<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { storeToRefs } from 'pinia'

import AppIcon from '@/components/icons/AppIcon.vue'
import {
  championSquareUrl,
  handleImageError,
  itemIconFallbackUrl,
  itemIconUrl,
  spellIconUrl,
} from '@/lib/assets'
import { CHAMPIONS, championById, championByAlias } from '@/lib/champions'
import { FALLBACK_CHAMPIONS, itemName, spellName } from '@/lib/demo'
import { clientCommands } from '@/lib/ipc/commands'
import { toIpcError } from '@/lib/ipc/errors'
import {
  DEFAULT_SHARDS,
  RUNE_BUILDS,
  STAT_SHARD_ROWS,
  STAT_SHARD_ROW_LABELS,
  buildRunePageInput,
  getRuneBuild,
  type RuneBuildId,
  type RuneOption,
  type RuneShardSelection,
} from '@/lib/runes'
import { useAssetsStore } from '@/stores/assets'
import { useAutomationStore } from '@/stores/automation'
import { useClientStore } from '@/stores/client'
import type { ChampionRecord, RunePageInput } from '@/types/ipc'

const championAlias = defineModel<string>('championAlias', { default: 'Ahri' })

const assetsStore = useAssetsStore()
const {
  champions,
  loading: championsLoading,
  usingFallback,
  championVersion,
} = storeToRefs(assetsStore)

const clientStore = useClientStore()
const { champSelect, isConnected } = storeToRefs(clientStore)
const automationStore = useAutomationStore()
const { autoRunes } = storeToRefs(automationStore)

onMounted(() => {
  void assetsStore.loadChampions()
  void automationStore.ensureLoaded()
})

const DEFAULT_CHAMPION: ChampionRecord = FALLBACK_CHAMPIONS[0] ?? {
  id: 103,
  alias: 'Ahri',
  name: '阿狸',
}

/** 后端英雄表就绪时用真实表，否则退回内置英雄静态表（完整 173 位） */
const searchableChampions = computed<ChampionRecord[]>(() =>
  champions.value.length > 0 ? champions.value : [...CHAMPIONS],
)

const selectedChampion = computed<ChampionRecord>(() => {
  const target = championAlias.value.trim().toLowerCase()
  return (
    searchableChampions.value.find((item) => item.alias.toLowerCase() === target) ??
    championByAlias(target) ??
    searchableChampions.value.find((item) => item.alias === DEFAULT_CHAMPION.alias) ??
    DEFAULT_CHAMPION
  )
})

// —— 英雄下拉选择器（支持名称 / 别名搜索） ——

const dropdownOpen = ref(false)
const championQuery = ref('')
const dropdownRoot = ref<HTMLElement | null>(null)
const searchInput = ref<HTMLInputElement | null>(null)

const filteredChampions = computed<ChampionRecord[]>(() => {
  const query = championQuery.value.trim().toLowerCase()
  if (!query) return searchableChampions.value
  return searchableChampions.value.filter(
    (item) => item.name.toLowerCase().includes(query) || item.alias.toLowerCase().includes(query),
  )
})

function openDropdown() {
  dropdownOpen.value = true
  void nextTick(() => searchInput.value?.focus())
}

function closeDropdown() {
  dropdownOpen.value = false
  championQuery.value = ''
}

function toggleDropdown() {
  if (dropdownOpen.value) closeDropdown()
  else openDropdown()
}

function selectChampion(record: ChampionRecord) {
  championAlias.value = record.alias
  closeDropdown()
}

function onDocumentPointerDown(event: PointerEvent) {
  if (!dropdownOpen.value) return
  const root = dropdownRoot.value
  if (root && event.target instanceof Node && !root.contains(event.target)) {
    closeDropdown()
  }
}

onMounted(() => document.addEventListener('pointerdown', onDocumentPointerDown))

// —— 符文流派与可点击符文树 ——

const buildId = ref<RuneBuildId>('pro')
const build = computed(() => getRuneBuild(buildId.value))

const selectedKeystone = ref('')
const selectedPrimaryRows = ref<string[]>([])
/** 副系 3 排，每排可为空；Riot 规则为 3 排中选 2 排 */
const selectedSecondaryRows = ref<Array<string | null>>([])
const selectedShards = ref<RuneShardSelection>([...DEFAULT_SHARDS] as [number, number, number])

function resetRuneSelections() {
  const current = build.value
  selectedKeystone.value = current.primary.keystones[0]?.id ?? ''
  selectedPrimaryRows.value = current.primary.rows.map((row) => row[0]?.id ?? '')
  selectedSecondaryRows.value = current.secondary.rows.map((row, index) =>
    index < 2 ? (row[0]?.id ?? null) : null,
  )
}

watch(buildId, resetRuneSelections, { immediate: true })

function selectPrimaryRow(rowIndex: number, optionId: string) {
  const next = [...selectedPrimaryRows.value]
  next[rowIndex] = optionId
  selectedPrimaryRows.value = next
}

const secondaryPickedCount = computed(
  () => selectedSecondaryRows.value.filter((optionId) => Boolean(optionId)).length,
)

function isSecondaryRowLocked(rowIndex: number): boolean {
  return secondaryPickedCount.value >= 2 && !selectedSecondaryRows.value[rowIndex]
}

function selectSecondaryRow(rowIndex: number, optionId: string) {
  const next = [...selectedSecondaryRows.value]
  if (next[rowIndex] === optionId) {
    // 再次点击已选符文：取消该排，方便换成另外一排
    next[rowIndex] = null
  } else if (next[rowIndex]) {
    next[rowIndex] = optionId
  } else if (secondaryPickedCount.value < 2) {
    next[rowIndex] = optionId
  } else {
    return
  }
  selectedSecondaryRows.value = next
}

function selectShard(rowIndex: number, shardId: number) {
  const next: [number, number, number] = [
    selectedShards.value[0],
    selectedShards.value[1],
    selectedShards.value[2],
  ]
  next[rowIndex] = shardId
  selectedShards.value = next
}

function shardRowLabel(rowIndex: number): string {
  return STAT_SHARD_ROW_LABELS[rowIndex] ?? ''
}

function optionName(options: readonly RuneOption[], id: string | undefined): string {
  return options.find((option) => option.id === id)?.name ?? '—'
}

const primaryPickedText = computed(() =>
  [
    optionName(build.value.primary.keystones, selectedKeystone.value),
    ...build.value.primary.rows.map((row, index) =>
      optionName(row, selectedPrimaryRows.value[index]),
    ),
  ].join(' · '),
)

const secondaryPickedText = computed(() => {
  const picked = build.value.secondary.rows
    .map((row, index) => {
      const id = selectedSecondaryRows.value[index]
      return id ? optionName(row, id) : null
    })
    .filter((name): name is string => name !== null)
  return picked.length > 0 ? picked.join(' · ') : '尚未选择'
})

// —— 选人英雄自动联动 ——

const localChampSelectChampion = computed<ChampionRecord | null>(() => {
  const championId = champSelect.value?.localChampionId ?? 0
  if (!championId) return null
  return (
    champions.value.find((champion) => champion.id === championId) ??
    championById(championId) ??
    null
  )
})

const champSelectBanner = computed(() => {
  const summary = champSelect.value
  const champion = localChampSelectChampion.value
  if (!summary || !champion) return null
  return {
    champion,
    locked: summary.localChampionLocked,
    stateText: summary.localChampionLocked ? '已锁定' : '预选',
    position: summary.assignedPosition,
  }
})

// 每局选人只自动切换一次本局英雄；选人结束（localChampionId 归零）后重新允许
const autoSwitchedChampionId = ref<number | null>(null)

watch(
  [() => champSelect.value?.localChampionId ?? 0, autoRunes],
  ([championId, enabled]) => {
    if (!championId) {
      autoSwitchedChampionId.value = null
      return
    }
    if (!enabled || autoSwitchedChampionId.value === championId) return
    const champion =
      champions.value.find((item) => item.id === championId) ?? championById(championId)
    if (!champion) return
    autoSwitchedChampionId.value = championId
    championAlias.value = champion.alias
  },
  { immediate: true },
)

// —— 真实一键写入 LCU 符文页 ——

type ApplyFeedback = { type: 'success' | 'error'; message: string }

const applying = ref(false)
const applyFeedback = ref<ApplyFeedback | null>(null)
let feedbackTimer: ReturnType<typeof setTimeout> | null = null

function showFeedback(type: ApplyFeedback['type'], message: string) {
  applyFeedback.value = { type, message }
  if (feedbackTimer) clearTimeout(feedbackTimer)
  feedbackTimer = null
  // 成功反馈自动消失；错误保留到下一次操作，方便用户看清原因
  if (type === 'success') {
    feedbackTimer = setTimeout(() => {
      applyFeedback.value = null
      feedbackTimer = null
    }, 10000)
  }
}

async function applyRunes(targetChampion?: ChampionRecord) {
  if (applying.value) return
  if (targetChampion) championAlias.value = targetChampion.alias
  const champion = targetChampion ?? selectedChampion.value

  if (!isConnected.value) {
    showFeedback(
      'error',
      '尚未连接到游戏客户端，无法写入符文页。请先启动并登录 League 客户端后再试。',
    )
    return
  }
  if (selectedSecondaryRows.value.filter(Boolean).length !== 2) {
    showFeedback('error', '副系符文需要从 3 排中选择 2 排不同的符文后再应用。')
    return
  }

  let page: RunePageInput
  try {
    page = buildRunePageInput(
      champion.name,
      build.value,
      { keystone: selectedKeystone.value, rows: selectedPrimaryRows.value },
      selectedSecondaryRows.value,
      selectedShards.value,
    )
  } catch (cause) {
    showFeedback(
      'error',
      `符文方案无效，无法写入：${cause instanceof Error ? cause.message : String(cause)}`,
    )
    return
  }

  applying.value = true
  applyFeedback.value = null
  try {
    const applied = await clientCommands.applyRunePage(page)
    const replaceText =
      applied.replacedPageId !== null ? `已替换旧符文页 #${applied.replacedPageId}` : '已新建符文页'
    showFeedback(
      'success',
      `已写入游戏：符文页「${applied.name}」${replaceText}，共 ${applied.selectedPerkIds.length} 个 Riot 符文 / 属性碎片。`,
    )
  } catch (cause) {
    showFeedback('error', `写入符文失败：${toIpcError(cause).message}`)
  } finally {
    applying.value = false
  }
}

function switchAndApplyLocalChampion() {
  const champion = localChampSelectChampion.value
  if (!champion) return
  void applyRunes(champion)
}

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onDocumentPointerDown)
  if (feedbackTimer) clearTimeout(feedbackTimer)
})
</script>

<template>
  <section class="rune-config panel" aria-label="符文与装备一键配置">
    <header class="rune-config-head">
      <div>
        <h2 class="rune-config-title">符文 / 装备一键配置</h2>
        <p class="rune-config-sub">真实 Riot 符文物件 · 9 个合法 Perk ID，一键写入客户端符文页</p>
      </div>
      <span v-if="usingFallback" class="rune-fallback">内置英雄兜底</span>
    </header>

    <!-- 选人阶段联动横幅 -->
    <div v-if="champSelectBanner" class="champ-select-banner" role="status">
      <div class="banner-main">
        <img
          class="banner-avatar"
          :src="championSquareUrl(champSelectBanner.champion.alias)"
          :alt="champSelectBanner.champion.name"
          width="38"
          height="38"
          @error="handleImageError($event)"
        />
        <div class="banner-text">
          <p class="banner-title">
            检测到正在选人：{{ champSelectBanner.champion.name }}
            <span class="banner-state" :class="{ 'is-locked': champSelectBanner.locked }">
              {{ champSelectBanner.stateText }}
            </span>
          </p>
          <p class="banner-sub">
            {{ champSelectBanner.position ? `分路 ${champSelectBanner.position} · ` : ''
            }}{{
              autoRunes
                ? '已开启自动符文：将自动切换到本局英雄'
                : '点击右侧按钮切换英雄并立即写入符文'
            }}
          </p>
        </div>
      </div>
      <button
        type="button"
        class="banner-btn"
        :disabled="applying"
        @click="switchAndApplyLocalChampion"
      >
        <AppIcon name="sparkles" :size="14" />
        <span>一键切到此英雄并应用符文</span>
      </button>
    </div>

    <!-- 英雄选择 -->
    <div class="champion-field">
      <img
        class="champion-avatar"
        :src="championSquareUrl(selectedChampion.alias)"
        :alt="selectedChampion.name"
        width="56"
        height="56"
      />
      <div ref="dropdownRoot" class="champion-picker">
        <span class="champion-picker-label">{{ selectedChampion.name }}</span>
        <button
          type="button"
          class="champion-select"
          :aria-expanded="dropdownOpen"
          aria-haspopup="listbox"
          aria-label="选择英雄"
          @click="toggleDropdown"
        >
          <span class="champion-select-value">
            {{ selectedChampion.name }}
            <span class="champion-select-alias">{{ selectedChampion.alias }}</span>
          </span>
          <AppIcon name="chevronDown" :size="16" />
        </button>

        <div v-if="dropdownOpen" class="champion-menu">
          <div class="champion-search">
            <AppIcon name="search" :size="14" />
            <input
              ref="searchInput"
              v-model="championQuery"
              type="search"
              placeholder="搜索英雄名称或英文别名"
              aria-label="搜索英雄"
              @keydown.esc="closeDropdown"
            />
          </div>
          <p v-if="championsLoading" class="champion-hint">正在读取英雄列表…</p>
          <ul class="champion-options" role="listbox" aria-label="英雄列表">
            <li v-for="champion in filteredChampions" :key="champion.id">
              <button
                type="button"
                role="option"
                class="champion-option"
                :class="{ 'is-selected': champion.alias === selectedChampion.alias }"
                :aria-selected="champion.alias === selectedChampion.alias"
                @click="selectChampion(champion)"
              >
                <img
                  :src="championSquareUrl(champion.alias)"
                  :alt="champion.name"
                  width="24"
                  height="24"
                  loading="lazy"
                />
                <span class="champion-option-name">{{ champion.name }}</span>
                <span class="champion-option-alias">{{ champion.alias }}</span>
              </button>
            </li>
            <li v-if="filteredChampions.length === 0" class="champion-hint">没有匹配的英雄</li>
          </ul>
        </div>
      </div>
    </div>

    <!-- 流派切换 -->
    <div class="build-tabs" role="tablist" aria-label="符文流派">
      <button
        v-for="item in RUNE_BUILDS"
        :key="item.id"
        type="button"
        role="tab"
        class="build-tab"
        :class="{ 'is-active': buildId === item.id }"
        :aria-selected="buildId === item.id"
        @click="buildId = item.id"
      >
        {{ item.label }}
      </button>
    </div>
    <p class="build-desc">{{ build.description }}</p>

    <!-- 符文树 -->
    <div class="rune-branches">
      <section class="rune-branch" :data-path="build.primary.path.id">
        <header class="rune-branch-head">
          <span class="rune-path-name">{{ build.primary.path.name }}</span>
          <span class="rune-keystone-name">{{
            optionName(build.primary.keystones, selectedKeystone)
          }}</span>
        </header>
        <div class="rune-tree rune-tree-primary">
          <div
            class="rune-keystone-col"
            role="group"
            :aria-label="`${build.primary.path.name}基石符文`"
          >
            <button
              v-for="keystone in build.primary.keystones"
              :key="keystone.id"
              type="button"
              class="rune-node is-keystone"
              :class="{ 'is-active': selectedKeystone === keystone.id }"
              :aria-pressed="selectedKeystone === keystone.id"
              :title="`${keystone.name} · Riot #${keystone.riotId}`"
              :aria-label="keystone.name"
              @click="selectedKeystone = keystone.id"
            >
              <span class="rune-glyph">{{ keystone.glyph }}</span>
            </button>
          </div>
          <div class="rune-rows">
            <div
              v-for="(row, rowIndex) in build.primary.rows"
              :key="rowIndex"
              class="rune-row"
              role="group"
              :aria-label="`${build.primary.path.name}第 ${rowIndex + 1} 层`"
            >
              <button
                v-for="option in row"
                :key="option.id"
                type="button"
                class="rune-node"
                :class="{ 'is-active': selectedPrimaryRows[rowIndex] === option.id }"
                :aria-pressed="selectedPrimaryRows[rowIndex] === option.id"
                :title="`${option.name} · Riot #${option.riotId}`"
                :aria-label="option.name"
                @click="selectPrimaryRow(rowIndex, option.id)"
              >
                <span class="rune-glyph">{{ option.glyph }}</span>
              </button>
            </div>
          </div>
        </div>
        <p class="rune-picked">已选：{{ primaryPickedText }}</p>
      </section>

      <section class="rune-branch" :data-path="build.secondary.path.id">
        <header class="rune-branch-head">
          <span class="rune-path-name">{{ build.secondary.path.name }}</span>
          <span class="rune-keystone-name">副系 · 3 选 2（{{ secondaryPickedCount }}/2）</span>
        </header>
        <div class="rune-tree rune-tree-secondary">
          <div class="rune-rows">
            <div
              v-for="(row, rowIndex) in build.secondary.rows"
              :key="rowIndex"
              class="rune-row"
              :class="{ 'is-locked': isSecondaryRowLocked(rowIndex) }"
              role="group"
              :aria-label="`${build.secondary.path.name}第 ${rowIndex + 1} 排`"
            >
              <button
                v-for="option in row"
                :key="option.id"
                type="button"
                class="rune-node is-small"
                :class="{ 'is-active': selectedSecondaryRows[rowIndex] === option.id }"
                :aria-pressed="selectedSecondaryRows[rowIndex] === option.id"
                :disabled="isSecondaryRowLocked(rowIndex)"
                :title="`${option.name} · Riot #${option.riotId}${
                  selectedSecondaryRows[rowIndex] === option.id ? '（点击取消该排）' : ''
                }`"
                :aria-label="option.name"
                @click="selectSecondaryRow(rowIndex, option.id)"
              >
                <span class="rune-glyph">{{ option.glyph }}</span>
              </button>
            </div>
          </div>
        </div>
        <p class="rune-picked">
          已选：{{ secondaryPickedText }}（从 3 排中任选 2 排，点击已选符文可取消该排）
        </p>
      </section>
    </div>

    <!-- 3 排属性碎片 -->
    <div class="shard-panel" aria-label="属性碎片">
      <header class="shard-head">
        <span class="shard-title">属性碎片</span>
        <span class="shard-sub">3 排各选 1 个 · 真实 Riot Stat Shard ID</span>
      </header>
      <div class="shard-rows">
        <div
          v-for="(row, rowIndex) in STAT_SHARD_ROWS"
          :key="rowIndex"
          class="shard-row"
          role="group"
          :aria-label="`${shardRowLabel(rowIndex)}属性碎片`"
        >
          <span class="shard-row-label">{{ shardRowLabel(rowIndex) }}</span>
          <div class="shard-options">
            <button
              v-for="shard in row"
              :key="`${rowIndex}-${shard.id}`"
              type="button"
              class="shard-option"
              :class="{ 'is-active': selectedShards[rowIndex] === shard.id }"
              :aria-pressed="selectedShards[rowIndex] === shard.id"
              :aria-label="`${shardRowLabel(rowIndex)}：${shard.name}`"
              :title="`${shard.name} · Riot #${shard.id}`"
              @click="selectShard(rowIndex, shard.id)"
            >
              {{ shard.name }}
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- 召唤师技能 + 技能加点 -->
    <div class="loadout-grid">
      <div class="loadout-block">
        <h3 class="loadout-title">召唤师技能</h3>
        <div class="spell-pair">
          <span v-for="key in build.spells" :key="key" class="spell-chip" :title="spellName(key)">
            <img
              :src="spellIconUrl(key)"
              :alt="spellName(key)"
              width="34"
              height="34"
              loading="lazy"
              @error="handleImageError($event)"
            />
          </span>
        </div>
      </div>

      <div class="loadout-block">
        <h3 class="loadout-title">技能加点顺序</h3>
        <ol class="skill-order" aria-label="技能加点顺序">
          <li
            v-for="(skill, index) in build.skillOrder"
            :key="`${skill}-${index}`"
            class="skill-order-item"
          >
            <span class="skill-step" :title="`${index + 1} 级：${skill}`">
              <span class="skill-key">{{ skill }}</span>
              <span class="skill-level">{{ index + 1 }}</span>
            </span>
            <AppIcon
              v-if="index < build.skillOrder.length - 1"
              name="chevronRight"
              :size="12"
              class="skill-arrow"
            />
          </li>
        </ol>
      </div>
    </div>

    <div class="items-preview">
      <h3 class="loadout-title">推荐出装</h3>
      <ul class="items-row">
        <li v-for="itemId in build.items" :key="itemId" class="item-slot" :title="itemName(itemId)">
          <img
            :src="itemIconUrl(itemId, championVersion)"
            :data-fallback="itemIconFallbackUrl(itemId)"
            :alt="itemName(itemId)"
            width="32"
            height="32"
            loading="lazy"
            @error="handleImageError($event)"
          />
        </li>
      </ul>
      <p class="items-note">{{ build.itemNote }}</p>
    </div>

    <button
      type="button"
      class="apply-button"
      :disabled="applying"
      :aria-busy="applying"
      @click="applyRunes()"
    >
      <AppIcon
        :name="applying ? 'refresh' : 'sparkles'"
        :size="17"
        :class="{ 'is-spinning': applying }"
      />
      <span>{{ applying ? '正在写入游戏符文页…' : '一键应用到游戏' }}</span>
    </button>

    <p v-if="!isConnected" class="apply-conn-hint">
      当前未连接到游戏客户端，点击应用会提示连接失败；请先启动并登录 League 客户端。
    </p>

    <Transition name="toast">
      <p
        v-if="applyFeedback"
        class="rune-toast"
        :class="applyFeedback.type === 'success' ? 'is-success' : 'is-error'"
        :role="applyFeedback.type === 'success' ? 'status' : 'alert'"
      >
        <AppIcon :name="applyFeedback.type === 'success' ? 'check' : 'alert'" :size="15" />
        <span>{{ applyFeedback.message }}</span>
      </p>
    </Transition>
  </section>
</template>

<style scoped>
.rune-config {
  padding: 18px 20px 20px;
  min-width: 0;
}

.rune-config-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 12px;
}

.rune-config-title {
  margin: 0;
  font-size: 16px;
  font-weight: 600;
  color: var(--ink);
}

.rune-config-sub {
  margin: 2px 0 0;
  font-size: 12px;
  color: var(--muted);
}

.rune-fallback {
  flex: none;
  padding: 1px 8px;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--warn) 36%, transparent);
  background-color: color-mix(in srgb, var(--warn) 10%, transparent);
  font-size: 11px;
  color: var(--warn);
}

/* —— 选人阶段联动横幅 —— */

.champ-select-banner {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 12px;
  margin-bottom: 12px;
  padding: 10px 12px;
  border-radius: 12px;
  border: 1px solid color-mix(in srgb, var(--accent) 46%, transparent);
  background-color: color-mix(in srgb, var(--accent) 11%, var(--surface-strong));
  box-shadow: 0 8px 18px -16px var(--accent-strong);
}

.banner-main {
  display: flex;
  align-items: center;
  gap: 9px;
  min-width: 0;
}

.banner-avatar {
  flex: none;
  width: 38px;
  height: 38px;
  border-radius: 50%;
  border: 2px solid var(--accent);
  background-color: var(--surface-strong);
  object-fit: cover;
}

.banner-text {
  min-width: 0;
}

.banner-title {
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

.banner-state {
  padding: 0 7px;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--warn) 42%, transparent);
  background-color: color-mix(in srgb, var(--warn) 14%, transparent);
  font-size: 10px;
  font-weight: 500;
  line-height: 1.65;
  color: var(--warn);
}

.banner-state.is-locked {
  border-color: color-mix(in srgb, var(--success) 42%, transparent);
  background-color: color-mix(in srgb, var(--success) 14%, transparent);
  color: var(--success);
}

.banner-sub {
  margin: 2px 0 0;
  font-size: 11px;
  line-height: 1.5;
  color: var(--muted);
}

.banner-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  flex: none;
  padding: 7px 11px;
  border: 0;
  border-radius: 9px;
  background-color: var(--accent-strong);
  font-size: 12px;
  font-weight: 600;
  color: var(--on-accent);
  cursor: pointer;
  transition:
    filter 120ms ease,
    transform 120ms ease;
}

.banner-btn:hover:not(:disabled) {
  filter: brightness(1.06);
}

.banner-btn:active:not(:disabled) {
  transform: translateY(1px);
}

.banner-btn:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

/* —— 属性碎片 —— */

.shard-panel {
  margin-top: 12px;
  padding: 11px 12px 12px;
  border-radius: 12px;
  border: 1px solid var(--line);
  background-color: color-mix(in srgb, var(--bg) 55%, transparent);
}

.shard-head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 2px 8px;
  margin-bottom: 8px;
}

.shard-title {
  font-size: 12px;
  font-weight: 600;
  color: var(--ink);
}

.shard-sub {
  font-size: 10px;
  color: var(--muted);
}

.shard-rows {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.shard-row {
  display: grid;
  grid-template-columns: 34px minmax(0, 1fr);
  align-items: center;
  gap: 8px;
}

.shard-row-label {
  font-size: 11px;
  font-weight: 500;
  color: var(--muted);
  white-space: nowrap;
}

.shard-options {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 5px;
}

.shard-option {
  padding: 5px 4px;
  border-radius: 8px;
  border: 1px solid var(--line);
  background-color: var(--surface-strong);
  font: inherit;
  font-size: 11px;
  line-height: 1.35;
  color: var(--muted);
  cursor: pointer;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  transition:
    border-color 150ms ease,
    background-color 150ms ease,
    color 150ms ease;
}

.shard-option:hover {
  border-color: color-mix(in srgb, var(--accent) 50%, var(--line));
  color: var(--ink);
}

.shard-option.is-active {
  border-color: var(--accent);
  background-color: color-mix(in srgb, var(--accent) 14%, var(--surface-strong));
  color: var(--accent-ink);
  font-weight: 600;
}

/* —— 英雄选择 —— */

.champion-field {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 14px;
}

.champion-avatar {
  flex: none;
  width: 56px;
  height: 56px;
  border-radius: 50%;
  border: 2px solid var(--accent);
  background-color: var(--surface-strong);
  object-fit: cover;
  box-shadow: 0 6px 14px -8px var(--accent);
}

.champion-picker {
  position: relative;
  flex: 1;
  min-width: 0;
}

.champion-picker-label {
  display: block;
  margin-bottom: 3px;
  font-size: 12px;
  font-weight: 500;
  color: var(--ink);
}

.champion-select {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  padding: 8px 12px;
  border-radius: 10px;
  border: 1px solid var(--line);
  background-color: var(--surface-strong);
  font-size: 13px;
  color: var(--ink);
  cursor: pointer;
  transition: border-color 150ms ease;
}

.champion-select:hover {
  border-color: var(--accent);
}

.champion-select-value {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.champion-select-alias {
  margin-left: 4px;
  font-size: 11px;
  color: var(--muted);
}

.champion-menu {
  position: absolute;
  top: calc(100% + 6px);
  left: 0;
  right: 0;
  z-index: 30;
  padding: 8px;
  border-radius: 12px;
  border: 1px solid var(--line);
  background-color: var(--surface-strong);
  box-shadow: 0 18px 40px -18px rgb(var(--shadow-rgb) / 0.45);
}

.champion-search {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 10px;
  margin-bottom: 6px;
  border-radius: 8px;
  border: 1px solid var(--line);
  background-color: var(--bg);
  color: var(--muted);
}

.champion-search input {
  flex: 1;
  min-width: 0;
  border: 0;
  outline: none;
  background: transparent;
  font: inherit;
  font-size: 13px;
  color: var(--ink);
}

.champion-search input::placeholder {
  color: var(--muted);
}

.champion-options {
  max-height: 220px;
  margin: 0;
  padding: 0;
  overflow-y: auto;
  list-style: none;
}

.champion-option {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 6px 8px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  font-size: 13px;
  text-align: left;
  color: var(--ink);
  cursor: pointer;
}

.champion-option:hover,
.champion-option.is-selected {
  background-color: color-mix(in srgb, var(--accent) 12%, transparent);
}

.champion-option img {
  border-radius: 50%;
  background-color: var(--surface-strong);
}

.champion-option-name {
  font-weight: 500;
}

.champion-option-alias {
  margin-left: auto;
  font-family: var(--font-num);
  font-size: 11px;
  color: var(--muted);
}

.champion-hint {
  margin: 8px 4px;
  font-size: 12px;
  color: var(--muted);
}

/* —— 流派切换 —— */

.build-tabs {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 4px;
  padding: 4px;
  border-radius: 12px;
  background-color: color-mix(in srgb, var(--muted) 10%, transparent);
}

.build-tab {
  padding: 8px 6px;
  border: 0;
  border-radius: 9px;
  background: transparent;
  font-size: 13px;
  font-weight: 500;
  color: var(--muted);
  cursor: pointer;
  transition:
    background-color 150ms ease,
    color 150ms ease;
}

.build-tab:hover {
  color: var(--ink);
}

.build-tab.is-active {
  background-color: var(--surface-strong);
  color: var(--accent-ink);
  box-shadow: 0 2px 8px -4px rgb(var(--shadow-rgb) / 0.3);
}

.build-desc {
  margin: 8px 2px 12px;
  font-size: 12px;
  color: var(--muted);
}

/* —— 符文树 —— */

.rune-branches {
  display: grid;
  grid-template-columns: minmax(0, 1.15fr) minmax(0, 0.85fr);
  gap: 16px;
  padding: 14px 12px 12px;
  border-radius: 12px;
  border: 1px solid var(--line);
  background-color: color-mix(in srgb, var(--bg) 55%, transparent);
}

.rune-branch {
  min-width: 0;
  --rune-color: var(--accent);
}

.rune-branch[data-path='inspiration'] {
  --rune-color: var(--info);
}

.rune-branch[data-path='sorcery'] {
  --rune-color: var(--chart-2);
}

.rune-branch[data-path='resolve'] {
  --rune-color: var(--success);
}

.rune-branch[data-path='precision'] {
  --rune-color: var(--warn);
}

.rune-branch + .rune-branch {
  padding-left: 16px;
  border-left: 1px solid var(--line);
}

.rune-branch-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 10px;
}

.rune-path-name {
  font-size: 13px;
  font-weight: 600;
  color: var(--ink);
}

.rune-keystone-name {
  font-size: 11px;
  color: var(--muted);
}

.rune-tree {
  display: flex;
  align-items: center;
  gap: 14px;
}

.rune-keystone-col {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 10px;
  flex: none;
}

.rune-keystone-col::before {
  content: '';
  position: absolute;
  top: 18px;
  bottom: 18px;
  left: 50%;
  width: 2px;
  background-color: var(--line);
  transform: translateX(-50%);
}

.rune-rows {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
}

.rune-row {
  position: relative;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  justify-items: center;
  gap: 6px;
}

.rune-row::before {
  content: '';
  position: absolute;
  top: 50%;
  left: 12%;
  right: 12%;
  height: 2px;
  background-color: var(--line);
  transform: translateY(-50%);
}

.rune-row.is-locked .rune-node {
  opacity: 0.42;
  cursor: not-allowed;
}

.rune-row.is-locked .rune-node:hover {
  border-color: var(--line);
  color: var(--muted);
}

.rune-node {
  position: relative;
  z-index: 1;
  display: grid;
  place-items: center;
  width: 38px;
  height: 38px;
  padding: 0;
  border-radius: 50%;
  border: 1.5px solid var(--line);
  background-color: var(--surface-strong);
  color: var(--muted);
  cursor: pointer;
  transition:
    border-color 150ms ease,
    background-color 150ms ease,
    box-shadow 150ms ease,
    transform 150ms ease;
}

.rune-node.is-keystone {
  width: 42px;
  height: 42px;
}

.rune-node.is-small {
  width: 34px;
  height: 34px;
}

.rune-node:hover {
  border-color: color-mix(in srgb, var(--rune-color) 60%, var(--line));
  color: var(--ink);
}

.rune-node.is-active {
  border-color: var(--rune-color);
  background-color: color-mix(in srgb, var(--rune-color) 18%, var(--surface-strong));
  color: var(--ink);
  box-shadow:
    0 0 0 3px color-mix(in srgb, var(--rune-color) 18%, transparent),
    0 6px 14px -8px var(--rune-color);
  transform: translateY(-1px);
}

.rune-glyph {
  font-size: 13px;
  font-weight: 600;
  line-height: 1;
}

.rune-node.is-keystone .rune-glyph {
  font-size: 15px;
}

.rune-picked {
  margin: 10px 0 0;
  font-size: 11px;
  line-height: 1.5;
  color: var(--muted);
}

/* —— 底部：技能 / 加点 / 出装 —— */

.loadout-grid {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: 18px;
  margin-top: 14px;
}

.loadout-title {
  margin: 0 0 8px;
  font-size: 12px;
  font-weight: 500;
  color: var(--muted);
}

.spell-pair {
  display: flex;
  gap: 6px;
}

.spell-chip {
  display: block;
  width: 36px;
  height: 36px;
  border-radius: 9px;
  overflow: hidden;
  border: 1px solid var(--line);
  background-color: var(--surface-strong);
}

.spell-chip img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.skill-order {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.skill-order-item {
  display: inline-flex;
  align-items: center;
  gap: 2px;
}

.skill-step {
  position: relative;
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  border-radius: 9px;
  border: 1px solid color-mix(in srgb, var(--accent) 32%, transparent);
  background-color: color-mix(in srgb, var(--accent) 10%, var(--surface-strong));
  color: var(--ink);
}

.skill-key {
  font-family: var(--font-num);
  font-size: 14px;
  font-weight: 700;
  line-height: 1;
}

.skill-level {
  position: absolute;
  right: 3px;
  bottom: 2px;
  font-family: var(--font-num);
  font-size: 9px;
  line-height: 1;
  color: var(--muted);
}

.skill-arrow {
  flex: none;
  color: var(--muted);
}

.items-preview {
  margin-top: 14px;
}

.items-row {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.item-slot {
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  border-radius: 9px;
  border: 1px solid var(--line);
  background-color: var(--surface-strong);
  overflow: hidden;
}

.item-slot img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.items-note {
  margin: 8px 0 0;
  font-size: 12px;
  color: var(--muted);
}

.apply-button {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  width: 100%;
  margin-top: 16px;
  padding: 11px 16px;
  border: 0;
  border-radius: 12px;
  background-color: var(--accent-strong);
  font-size: 14px;
  font-weight: 600;
  letter-spacing: 0.02em;
  color: var(--on-accent);
  cursor: pointer;
  box-shadow: 0 10px 22px -12px var(--accent-strong);
  transition:
    transform 120ms ease,
    filter 120ms ease;
}

.apply-button:hover {
  filter: brightness(1.05);
}

.apply-button:active {
  transform: translateY(1px);
}

.apply-button:disabled {
  opacity: 0.68;
  cursor: progress;
}

.apply-button .is-spinning {
  animation: apply-spin 900ms linear infinite;
}

@keyframes apply-spin {
  to {
    transform: rotate(360deg);
  }
}

.apply-conn-hint {
  margin: 8px 2px 0;
  font-size: 11px;
  line-height: 1.55;
  color: var(--muted);
}

.rune-toast {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin: 12px 0 0;
  padding: 10px 12px;
  border-radius: 10px;
  border: 1px solid color-mix(in srgb, var(--info) 32%, transparent);
  background-color: color-mix(in srgb, var(--info) 10%, transparent);
  font-size: 12px;
  line-height: 1.6;
  color: var(--ink);
}

.rune-toast > svg {
  flex: none;
  margin-top: 2px;
  color: var(--info);
}

.rune-toast.is-success {
  border-color: color-mix(in srgb, var(--success) 40%, transparent);
  background-color: color-mix(in srgb, var(--success) 12%, transparent);
  color: var(--success);
}

.rune-toast.is-success > svg {
  color: var(--success);
}

.rune-toast.is-error {
  border-color: color-mix(in srgb, var(--danger) 40%, transparent);
  background-color: color-mix(in srgb, var(--danger) 10%, transparent);
  color: var(--danger);
}

.rune-toast.is-error > svg {
  color: var(--danger);
}

.toast-enter-active,
.toast-leave-active {
  transition: opacity 180ms ease;
}

.toast-enter-from,
.toast-leave-to {
  opacity: 0;
}

@media (max-width: 760px) {
  .rune-branches {
    grid-template-columns: minmax(0, 1fr);
  }

  .rune-branch + .rune-branch {
    padding-left: 0;
    padding-top: 14px;
    border-left: 0;
    border-top: 1px solid var(--line);
  }

  .loadout-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
