<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { storeToRefs } from 'pinia'

import AppIcon from '@/components/icons/AppIcon.vue'
import AugmentCard from '@/components/aram/AugmentCard.vue'
import AugmentComparator from '@/components/aram/AugmentComparator.vue'
import AugmentIcon from '@/components/aram/AugmentIcon.vue'
import TierBadge from '@/components/aram/TierBadge.vue'
import RuneIcon from '@/components/runes/RuneIcon.vue'
import ToggleSwitch from '@/components/ui/ToggleSwitch.vue'
import {
  aramItemName,
  aramSpellName,
  aggregatePersonalAugmentStats,
  balanceToneSummary,
  formatBalanceBadges,
  formatBalancePatch,
  formatRate,
  resolveChampionBalance,
  runeNameOf,
  runeStyleNameOf,
  searchAugments,
  sortAramRuneOptions,
  type RarityKey,
} from '@/lib/aram'
import { runeDescriptionOf } from '@/lib/runes'
import {
  championSquareUrl,
  handleImageError,
  itemIconFallbackUrl,
  itemIconUrl,
  spellIconFallbackUrlById,
  spellIconUrlById,
} from '@/lib/assets'
import { championById } from '@/lib/champions'
import { clientCommands } from '@/lib/ipc/commands'
import { toIpcError } from '@/lib/ipc/errors'
import { useAramStore } from '@/stores/aram'
import { useAssetsStore } from '@/stores/assets'
import { useAutomationStore } from '@/stores/automation'
import { useMatchesStore } from '@/stores/matches'
import type { AramChampionRank, AramItemOption, AramRuneOption, AugmentRecord } from '@/types/ipc'

const props = defineProps<{
  championId: number
  rank: AramChampionRank | null
}>()

const aramStore = useAramStore()
const assetsStore = useAssetsStore()
const automationStore = useAutomationStore()
const matchesStore = useMatchesStore()

const {
  usingFallback,
  augments,
  augmentById,
  balanceMap,
  tierList,
  buildsByChampionId,
  loadingBuildIds,
  compareSlots,
} = storeToRefs(aramStore)
const { championVersion } = storeToRefs(assetsStore)
const { aramBench, loaded: automationLoaded } = storeToRefs(automationStore)
const { selfMatches, selfSource } = storeToRefs(matchesStore)

const build = computed(() => buildsByChampionId.value[props.championId] ?? null)
const loading = computed(() => !!loadingBuildIds.value[props.championId])
const refreshing = ref(false)
const ddragonVersion = computed(() => championVersion.value ?? undefined)

const champion = computed(() => championById(props.championId))
const championName = computed(() => champion.value?.name ?? `英雄 #${props.championId}`)
const championAlias = computed(() => champion.value?.alias ?? '')

const displayTier = computed(() => build.value?.tier || props.rank?.tier || 0)
const displayRank = computed(() => build.value?.rank || props.rank?.rank || 0)
const displayWinRate = computed(() => build.value?.winRate ?? props.rank?.winRate ?? null)
const displayPickRate = computed(() => build.value?.pickRate ?? props.rank?.pickRate ?? null)
const displayKda = computed(() => build.value?.kda ?? props.rank?.kda ?? null)

// —— 大乱斗平衡修正 ——

const displayBalance = computed(() =>
  resolveChampionBalance(
    props.championId,
    build.value?.balance ?? props.rank?.balance ?? null,
    balanceMap.value,
    championAlias.value || null,
  ),
)
const balanceBadges = computed(() => formatBalanceBadges(displayBalance.value))
const balancePatch = computed(() =>
  formatBalancePatch(
    build.value?.balancePatch ?? balanceMap.value?.patch ?? tierList.value?.balancePatch,
  ),
)
const balanceSummary = computed(() => balanceToneSummary(displayBalance.value))

const isWishlisted = computed(() => aramBench.value.wishlistChampionIds.includes(props.championId))

async function toggleWishlist() {
  if (!automationLoaded.value) await automationStore.ensureLoaded()
  if (isWishlisted.value) {
    await automationStore.removePriority('aramBench', props.championId)
  } else {
    await automationStore.addPriority('aramBench', props.championId)
  }
}

async function refreshBuild() {
  if (refreshing.value || loading.value) return
  refreshing.value = true
  try {
    await aramStore.loadChampionBuild(props.championId, true)
  } finally {
    refreshing.value = false
  }
}

// —— 最佳海克斯强化符文 ——

const RARITY_FILTERS: ReadonlyArray<{ id: 'all' | RarityKey; label: string }> = [
  { id: 'all', label: '全部' },
  { id: 'silver', label: '白银' },
  { id: 'gold', label: '黄金' },
  { id: 'prismatic', label: '棱彩' },
]

const keyword = ref('')
const rarityFilter = ref<'all' | RarityKey>('all')
const aramOnly = ref(true)

const augmentResults = computed(() =>
  searchAugments(
    build.value?.augments ?? null,
    augments.value,
    keyword.value,
    rarityFilter.value,
    aramOnly.value,
  ),
)

const compareIdSet = computed(() => {
  const ids = new Set<number>()
  for (const slot of compareSlots.value) {
    if (slot) ids.add(slot.id)
  }
  return ids
})

function handleCompareSelect(index: number, augment: AugmentRecord | null) {
  aramStore.setCompareSlot(index, augment)
}

function handleCompareClear() {
  aramStore.clearCompareSlots()
}

function handleCompareFillTop(list: AugmentRecord[]) {
  aramStore.setCompareSlots(list)
}

function handleToggleCompare(augment: AugmentRecord) {
  aramStore.toggleCompare(augment)
}

// —— 大乱斗符文与一键写入 ——

/** 该英雄前 3 套真实 OP.GG 符文页：优先按选取率降序（次级胜率降序），默认第 1 套最主流 */
const runeOptionPages = computed<AramRuneOption[]>(() =>
  sortAramRuneOptions(build.value?.runeOptions ?? [], 3),
)
const selectedRuneIndex = ref(0)
const bestRune = computed<AramRuneOption | null>(
  () => runeOptionPages.value[selectedRuneIndex.value] ?? runeOptionPages.value[0] ?? null,
)

type RunePerkVariant = 'path' | 'keystone' | 'rune' | 'shard'

interface RunePerkDisplay {
  id: number
  name: string
  description: string
  variant: RunePerkVariant
  index: number
}

const runePerks = computed<RunePerkDisplay[]>(() => {
  const ids = bestRune.value?.selectedPerkIds ?? []
  return ids.map((id, index) => {
    const name = runeNameOf(id)
    const description = runeDescriptionOf(id)
    const variant: RunePerkVariant =
      index === 0 ? 'keystone' : index >= 6 ? 'shard' : 'rune'
    return { id, name, description, variant, index }
  })
})

const applyingRune = ref(false)
const runeFeedback = ref<{ type: 'success' | 'error'; message: string } | null>(null)

async function applyRunes() {
  const rune = bestRune.value
  if (!rune || applyingRune.value) return
  applyingRune.value = true
  runeFeedback.value = null
  try {
    const applied = await clientCommands.applyRunePage({
      name: `Akari · 大乱斗 · ${championName.value}`,
      primaryStyleId: rune.primaryStyleId,
      subStyleId: rune.subStyleId,
      selectedPerkIds: [...rune.selectedPerkIds],
    })
    const replaced =
      applied.replacedPageId !== null && applied.replacedPageId !== undefined
        ? `已替换旧符文页 #${applied.replacedPageId}，`
        : ''
    runeFeedback.value = {
      type: 'success',
      message: `已写入游戏：符文页「${applied.name}」${replaced}共 ${applied.selectedPerkIds.length} 枚符文。`,
    }
  } catch (cause) {
    runeFeedback.value = {
      type: 'error',
      message: `应用大乱斗符文失败：${toIpcError(cause).message}`,
    }
  } finally {
    applyingRune.value = false
  }
}

// —— 推荐出装与技能加点 ——

interface BuildSection {
  key: string
  label: string
  kind: 'spell' | 'item'
  options: AramItemOption[]
  wide?: boolean
}

const buildSections = computed<BuildSection[]>(() => {
  const current = build.value
  if (!current) return []
  return [
    { key: 'spells', label: '召唤师技能', kind: 'spell', options: current.summonerSpells },
    { key: 'starter', label: '出门装', kind: 'item', options: current.starterItems },
    { key: 'boots', label: '鞋子', kind: 'item', options: current.boots },
    { key: 'core', label: '核心三件套', kind: 'item', options: current.coreItems, wide: true },
  ]
})

const skillOrder = computed(() => build.value?.skillOrder ?? [])

function optionIconSrc(id: number, kind: 'spell' | 'item'): string {
  return kind === 'spell'
    ? spellIconUrlById(id, ddragonVersion.value)
    : itemIconUrl(id, ddragonVersion.value)
}

function optionIconFallback(id: number, kind: 'spell' | 'item'): string {
  return kind === 'spell' ? spellIconFallbackUrlById(id) : itemIconFallbackUrl(id)
}

function optionIconTitle(id: number, kind: 'spell' | 'item'): string {
  return kind === 'spell' ? aramSpellName(id) : aramItemName(id)
}

// —— 我的个人海克斯实绩 ——

const personalScope = ref<'all' | 'champion'>('all')
const liveSelfMatches = computed(() => (selfSource.value === 'live' ? selfMatches.value : []))
const personalStats = computed(() =>
  aggregatePersonalAugmentStats(
    liveSelfMatches.value,
    augmentById.value,
    personalScope.value === 'champion' ? props.championId : null,
  ),
)
const allPersonalStats = computed(() =>
  aggregatePersonalAugmentStats(liveSelfMatches.value, augmentById.value),
)

watch(
  () => props.championId,
  () => {
    keyword.value = ''
    rarityFilter.value = 'all'
    runeFeedback.value = null
    selectedRuneIndex.value = 0
    aramStore.clearCompareSlots()
    void aramStore.ensureAugmentsLoaded()
  },
)

watch(build, () => {
  selectedRuneIndex.value = 0
})

onMounted(() => {
  void aramStore.ensureAugmentsLoaded()
  void assetsStore.loadVersions()
})
</script>

<template>
  <section class="panel build-panel" aria-label="英雄大乱斗构筑与最佳海克斯">
    <!-- 英雄头部 -->
    <header class="build-head">
      <div class="build-identity">
        <span class="build-avatar">
          <span class="build-avatar-fallback" aria-hidden="true">
            <AppIcon name="helmet" :size="22" />
          </span>
          <img
            v-if="championAlias"
            class="build-avatar-img"
            :src="championSquareUrl(championAlias)"
            :alt="championName"
            width="56"
            height="56"
            @error="handleImageError($event)"
          />
        </span>

        <div class="build-title">
          <div class="build-name-row">
            <h2 class="build-name">{{ championName }}</h2>
            <TierBadge :tier="displayTier" size="md" />
            <span v-if="usingFallback" class="preview-pill">预览示例</span>
          </div>
          <p class="build-sub">
            <span v-if="displayRank > 0">大乱斗 #{{ displayRank }}</span>
            <span v-if="displayRank > 0" aria-hidden="true">·</span>
            <span>{{ championAlias || `ID ${championId}` }}</span>
          </p>
          <div class="build-stats">
            <span class="head-stat">
              <strong>{{ formatRate(displayWinRate) }}</strong>
              <small>胜率</small>
            </span>
            <span class="head-stat">
              <strong>{{ formatRate(displayPickRate) }}</strong>
              <small>登场率</small>
            </span>
            <span class="head-stat">
              <strong>{{ displayKda != null ? displayKda.toFixed(2) : '--' }}</strong>
              <small>KDA</small>
            </span>
          </div>
          <div class="build-balance" :title="balanceSummary.tooltip" aria-label="大乱斗平衡修正">
            <span class="build-balance-label">大乱斗平衡修正</span>
            <span v-if="balancePatch" class="balance-patch">{{ balancePatch }}</span>
            <template v-if="balanceBadges.length > 0">
              <span
                v-for="badge in balanceBadges"
                :key="badge.key"
                class="balance-badge"
                :class="`is-${badge.tone}`"
                :title="badge.detail"
              >
                {{ badge.text }}
              </span>
            </template>
            <span v-else class="balance-neutral">大乱斗无额外数值修正</span>
          </div>
        </div>
      </div>

      <div class="build-actions">
        <button
          type="button"
          class="ghost-button refresh-build-button"
          :disabled="refreshing || loading"
          @click="refreshBuild"
        >
          <AppIcon name="refresh" :size="14" :class="{ 'is-spinning': refreshing || loading }" />
          <span>{{ refreshing || loading ? '刷新中…' : '刷新该英雄数据' }}</span>
        </button>
        <button
          type="button"
          class="wishlist-button"
          :class="{ 'is-wishlisted': isWishlisted }"
          :aria-pressed="isWishlisted"
          @click="toggleWishlist"
        >
          <span aria-hidden="true">{{ isWishlisted ? '★' : '☆' }}</span>
          <span>{{ isWishlisted ? '已入心愿单' : '加入心愿单' }}</span>
        </button>
      </div>
    </header>

    <p v-if="aramStore.error && !build" class="cb-note is-error" role="alert">
      <AppIcon name="alert" :size="14" />
      <span>加载该英雄构筑失败：{{ aramStore.error }}</span>
    </p>
    <p v-else-if="aramStore.error && build" class="cb-note is-warn" role="status">
      <AppIcon name="info" :size="14" />
      <span>刷新失败，当前展示缓存数据：{{ aramStore.error }}</span>
    </p>

    <div v-if="loading && !build" class="cb-state" role="status">
      <span class="cb-spinner" aria-hidden="true" />
      <span>正在读取该英雄的大乱斗构筑与最佳海克斯…</span>
    </div>

    <template v-else-if="build">
      <!-- 最佳海克斯强化符文 -->
      <section class="build-section augment-section" aria-label="最佳海克斯强化符文">
        <AugmentComparator
          :slots="compareSlots"
          :build="build"
          :catalog="augments"
          @select="handleCompareSelect"
          @clear="handleCompareClear"
          @fill-top="handleCompareFillTop"
        />

        <div class="section-head">
          <div>
            <p class="eyebrow">最佳海克斯强化符文</p>
            <h3 class="section-title">局内 3 选 1 速查</h3>
          </div>
          <span class="augment-count">共 {{ augmentResults.length }} 个</span>
        </div>

        <label class="augment-search">
          <AppIcon name="search" :size="15" />
          <input
            v-model="keyword"
            type="search"
            class="augment-search-input"
            placeholder="局内 3 选 1 速查：输入海克斯名，如 发明 / 魔法 / 处决"
            aria-label="搜索海克斯强化符文"
          />
        </label>

        <div class="augment-controls">
          <div class="rarity-filters" role="group" aria-label="海克斯稀有度筛选">
            <button
              v-for="filter in RARITY_FILTERS"
              :key="filter.id"
              type="button"
              class="rarity-filter"
              :class="[`is-${filter.id}`, { 'is-active': rarityFilter === filter.id }]"
              :aria-pressed="rarityFilter === filter.id"
              :data-rarity="filter.id"
              @click="rarityFilter = filter.id"
            >
              {{ filter.label }}
            </button>
          </div>
          <div class="aram-only-toggle">
            <ToggleSwitch v-model="aramOnly" label="仅看海克斯大乱斗池" />
          </div>
        </div>

        <div v-if="augmentResults.length > 0" class="augment-grid">
          <AugmentCard
            v-for="item in augmentResults"
            :key="item.augment.id"
            :augment="item.augment"
            :win-rate="item.winRate"
            :pick-rate="item.pickRate"
            :play-count="item.playCount"
            :in-aram-pool="item.inAramPool"
            :recommended="item.recommended"
            :champion-win-rate="build.winRate"
            :in-compare="compareIdSet.has(item.augment.id)"
            @toggle-compare="handleToggleCompare"
          />
        </div>
        <p v-else class="cb-empty" role="status">
          没有匹配的海克斯，试试更短的关键词（如 发明 / 魔法 /
          处决），或关闭「仅看海克斯大乱斗池」。
        </p>

        <p class="augment-footnote">
          <AppIcon name="info" :size="12" />
          <span>
            大乱斗出装/符文/加点来自 OP.GG 实时统计 · 海克斯胜率参考 OP.GG 斗魂竞技场（仅作强度参考）
          </span>
        </p>
      </section>

      <!-- 大乱斗符文 -->
      <section class="build-section rune-section" aria-label="大乱斗符文">
        <div class="section-head">
          <div>
            <p class="eyebrow">大乱斗符文</p>
            <h3 class="section-title">最主流符文页</h3>
          </div>
          <button
            type="button"
            class="apply-rune-button"
            :disabled="!bestRune || applyingRune"
            @click="applyRunes"
          >
            <AppIcon name="sparkles" :size="14" />
            <span>{{ applyingRune ? '正在写入符文页…' : '一键应用大乱斗符文到游戏' }}</span>
          </button>
        </div>

        <template v-if="bestRune">
          <div
            v-if="runeOptionPages.length > 0"
            class="aram-rune-tabs"
            role="tablist"
            aria-label="大乱斗推荐符文方案"
          >
            <button
              v-for="(option, index) in runeOptionPages"
              :key="`${option.primaryStyleId}-${option.subStyleId}-${index}`"
              type="button"
              role="tab"
              class="aram-rune-tab"
              :class="{ 'is-active': selectedRuneIndex === index }"
              :aria-selected="selectedRuneIndex === index"
              :aria-label="`大乱斗方案 ${index + 1}：${runeNameOf(option.selectedPerkIds[0] ?? 0)} · ${runeStyleNameOf(option.subStyleId)}`"
              @click="selectedRuneIndex = index"
            >
              <RuneIcon
                :id="option.selectedPerkIds[0] ?? 0"
                variant="keystone"
                :size="24"
                :active="selectedRuneIndex === index"
              />
              <span class="aram-rune-tab-text">
                <span class="aram-rune-tab-title">
                  {{ runeNameOf(option.selectedPerkIds[0] ?? 0) }} ·
                  {{ runeStyleNameOf(option.subStyleId) }}
                </span>
                <span class="aram-rune-tab-meta">
                  <span v-if="index === 0" class="aram-rune-popular">最主流</span>
                  胜率 {{ formatRate(option.winRate) }} · 选取 {{ formatRate(option.pickRate) }}
                </span>
              </span>
            </button>
          </div>

          <div class="rune-summary">
            <span class="rune-style-pill is-primary">
              <RuneIcon
                :id="bestRune.primaryStyleId"
                variant="path"
                :size="18"
                :title="`主系 ${runeStyleNameOf(bestRune.primaryStyleId)}符文系`"
              />
              <span>主系 {{ runeStyleNameOf(bestRune.primaryStyleId) }}</span>
            </span>
            <span class="rune-style-pill">
              <RuneIcon
                :id="bestRune.subStyleId"
                variant="path"
                :size="18"
                :title="`副系 ${runeStyleNameOf(bestRune.subStyleId)}符文系`"
              />
              <span>副系 {{ runeStyleNameOf(bestRune.subStyleId) }}</span>
            </span>
            <span class="rune-rate">
              胜率 <strong>{{ formatRate(bestRune.winRate) }}</strong>
              <small>选取率 {{ formatRate(bestRune.pickRate) }}</small>
            </span>
          </div>

          <ul class="rune-perks" aria-label="9 枚符文概要">
            <li
              v-for="perk in runePerks"
              :key="`${perk.id}-${perk.index}`"
              class="rune-perk"
              :title="perk.description ? `${perk.name}：${perk.description}` : perk.name"
            >
              <RuneIcon
                :id="perk.id"
                :variant="perk.variant"
                :size="perk.variant === 'keystone' ? 22 : 18"
              />
              <span class="rune-name">{{ perk.name }}</span>
            </li>
          </ul>
        </template>
        <p v-else class="cb-empty" role="status">该英雄暂时没有可用的大乱斗符文页。</p>

        <p
          v-if="runeFeedback"
          class="rune-feedback"
          :class="`is-${runeFeedback.type}`"
          :role="runeFeedback.type === 'error' ? 'alert' : 'status'"
        >
          <AppIcon :name="runeFeedback.type === 'error' ? 'alert' : 'check'" :size="13" />
          <span>{{ runeFeedback.message }}</span>
        </p>
      </section>

      <!-- 推荐出装与技能加点 -->
      <section class="build-section items-section" aria-label="大乱斗推荐出装与技能加点">
        <div class="section-head">
          <div>
            <p class="eyebrow">大乱斗构筑</p>
            <h3 class="section-title">推荐出装与技能加点</h3>
          </div>
          <span class="skill-order-wrap">
            <span class="skill-order-label">加点</span>
            <span class="skill-order">
              <template v-for="(skill, index) in skillOrder" :key="`${skill}-${index}`">
                <span class="skill-pill">{{ skill }}</span>
                <span v-if="index < skillOrder.length - 1" class="skill-arrow">{{ ' > ' }}</span>
              </template>
            </span>
          </span>
        </div>

        <div class="build-grid">
          <div
            v-for="section in buildSections"
            :key="section.key"
            class="build-group"
            :class="{ 'is-wide': section.wide }"
          >
            <p class="build-group-label">{{ section.label }}</p>
            <div v-if="section.options.length > 0" class="build-options">
              <div
                v-for="(option, optionIndex) in section.options"
                :key="`${section.key}-${optionIndex}`"
                class="build-option"
              >
                <span class="build-icons">
                  <template v-for="(id, iconIndex) in option.ids" :key="`${id}-${iconIndex}`">
                    <img
                      v-if="optionIconSrc(id, section.kind)"
                      class="build-icon"
                      :src="optionIconSrc(id, section.kind)"
                      :data-fallback="optionIconFallback(id, section.kind)"
                      :alt="optionIconTitle(id, section.kind)"
                      :title="optionIconTitle(id, section.kind)"
                      width="24"
                      height="24"
                      loading="lazy"
                      @error="handleImageError($event)"
                    />
                    <span
                      v-else
                      class="build-icon-empty"
                      :title="optionIconTitle(id, section.kind)"
                    >
                      <AppIcon name="helmet" :size="12" />
                    </span>
                  </template>
                </span>
                <span class="build-option-rate">
                  <strong>{{ formatRate(option.winRate) }}</strong>
                  <small>胜率 · 选取 {{ formatRate(option.pickRate) }}</small>
                </span>
              </div>
            </div>
            <p v-else class="build-group-empty">暂无推荐</p>
          </div>
        </div>
      </section>

      <!-- 我的个人海克斯实绩 -->
      <section class="build-section personal-section" aria-label="我的个人海克斯实绩">
        <div class="section-head">
          <div>
            <p class="eyebrow">我的个人海克斯实绩</p>
            <h3 class="section-title">真实战绩里的海克斯表现</h3>
          </div>
          <div class="personal-scope" role="group" aria-label="个人海克斯统计范围">
            <button
              type="button"
              class="scope-pill"
              :class="{ 'is-active': personalScope === 'all' }"
              :aria-pressed="personalScope === 'all'"
              @click="personalScope = 'all'"
            >
              全部大乱斗
            </button>
            <button
              type="button"
              class="scope-pill"
              :class="{ 'is-active': personalScope === 'champion' }"
              :aria-pressed="personalScope === 'champion'"
              @click="personalScope = 'champion'"
            >
              当前英雄
            </button>
          </div>
        </div>

        <ul v-if="personalStats.length > 0" class="personal-pills">
          <li
            v-for="stat in personalStats"
            :key="stat.augment.id"
            class="personal-pill"
            :title="`${stat.augment.name}：${stat.augment.description}`"
          >
            <AugmentIcon :augment="stat.augment" :size="20" />
            <span class="personal-name">{{ stat.augment.name }}</span>
            <span class="personal-rate">
              {{ formatRate(stat.winRate, 0) }} · {{ stat.games }} 场
            </span>
          </li>
        </ul>
        <p v-else-if="liveSelfMatches.length === 0" class="cb-empty" role="status">
          暂无真实 LCU 海克斯大乱斗战绩；连接客户端并完成一局后会自动统计你选过的海克斯。
        </p>
        <p
          v-else-if="personalScope === 'champion' && allPersonalStats.length > 0"
          class="cb-empty"
          role="status"
        >
          该英雄暂时没有海克斯战绩，切换到「全部大乱斗」可查看其他英雄的实绩。
        </p>
        <p v-else class="cb-empty" role="status">
          最近的真实大乱斗对局里还没有记录到海克斯强化符文。
        </p>
      </section>
    </template>

    <p v-else-if="!loading" class="cb-empty" role="status">
      点击左侧排行榜中的任意英雄，查看最佳海克斯与完整大乱斗构筑。
    </p>
  </section>
</template>

<style scoped>
.build-panel {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 14px;
  min-width: 0;
}

/* —— 英雄头部 —— */

.build-head {
  display: flex;
  flex-direction: column;
  gap: 9px;
}

.build-identity {
  display: flex;
  align-items: center;
  gap: 11px;
  min-width: 0;
}

.build-avatar {
  position: relative;
  flex: none;
  width: 56px;
  height: 56px;
  border-radius: 50%;
  border: 2px solid var(--surface-strong);
  box-shadow: 0 8px 18px -12px rgb(var(--shadow-rgb) / 0.55);
  overflow: hidden;
}

.build-avatar-fallback {
  display: grid;
  place-items: center;
  width: 100%;
  height: 100%;
  background-color: color-mix(in srgb, var(--accent) 14%, var(--surface-strong));
  color: var(--muted);
}

.build-avatar-img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.build-title {
  flex: 1;
  min-width: 0;
}

.build-name-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 5px 7px;
}

.build-name {
  margin: 0;
  font-size: 19px;
  font-weight: 600;
  line-height: 1.25;
  color: var(--ink);
}

.preview-pill {
  padding: 0 6px;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--info) 36%, transparent);
  background-color: color-mix(in srgb, var(--info) 11%, transparent);
  font-size: 9.5px;
  font-weight: 600;
  line-height: 1.65;
  color: var(--info);
  white-space: nowrap;
}

.build-sub {
  display: flex;
  flex-wrap: wrap;
  gap: 3px;
  margin: 2px 0 0;
  font-family: var(--font-num);
  font-size: 10.5px;
  color: var(--muted);
}

.build-stats {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 12px;
  margin-top: 5px;
}

.head-stat {
  display: inline-flex;
  align-items: baseline;
  gap: 4px;
  white-space: nowrap;
}

.head-stat strong {
  font-family: var(--font-num);
  font-size: 13px;
  font-weight: 600;
  color: var(--ink);
}

.head-stat small {
  font-size: 10px;
  color: var(--muted);
}

.build-balance {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 3px 5px;
  margin-top: 6px;
  padding: 4px 6px;
  border: 1px solid var(--line);
  border-radius: 9px;
  background-color: color-mix(in srgb, var(--surface-strong) 58%, transparent);
}

.build-balance-label {
  font-size: 9.5px;
  font-weight: 600;
  letter-spacing: 0.02em;
  color: var(--muted);
  white-space: nowrap;
}

.balance-patch {
  padding: 0 5px;
  border: 1px solid color-mix(in srgb, var(--info) 32%, transparent);
  border-radius: 999px;
  background-color: color-mix(in srgb, var(--info) 9%, transparent);
  font-family: var(--font-num);
  font-size: 9px;
  font-weight: 600;
  line-height: 1.55;
  color: var(--info);
  white-space: nowrap;
}

.balance-badge {
  padding: 0 5px;
  border-radius: 999px;
  border: 1px solid var(--line);
  font-family: var(--font-num);
  font-size: 9.5px;
  font-weight: 600;
  line-height: 1.6;
  white-space: nowrap;
  cursor: help;
}

.balance-badge.is-buff {
  border-color: color-mix(in srgb, var(--success) 40%, transparent);
  background-color: color-mix(in srgb, var(--success) 11%, transparent);
  color: var(--success);
}

.balance-badge.is-nerf {
  border-color: color-mix(in srgb, var(--danger) 40%, transparent);
  background-color: color-mix(in srgb, var(--danger) 10%, transparent);
  color: var(--danger);
}

.balance-neutral {
  font-size: 10px;
  line-height: 1.5;
  color: var(--muted);
}

.build-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.ghost-button,
.wishlist-button {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 6px 10px;
  border-radius: 10px;
  border: 1px solid var(--line);
  background-color: color-mix(in srgb, var(--surface-strong) 72%, transparent);
  font: inherit;
  font-size: 11.5px;
  font-weight: 500;
  color: var(--ink);
  cursor: pointer;
  transition:
    border-color 150ms ease,
    color 150ms ease,
    background-color 150ms ease;
}

.ghost-button:hover:not(:disabled) {
  border-color: var(--accent);
  color: var(--accent-ink);
}

.ghost-button:disabled {
  cursor: not-allowed;
  opacity: 0.55;
}

.wishlist-button {
  border-color: color-mix(in srgb, var(--warn) 32%, var(--line));
  color: var(--warn);
}

.wishlist-button:hover {
  border-color: var(--warn);
  background-color: color-mix(in srgb, var(--gold-soft) 55%, transparent);
}

.wishlist-button.is-wishlisted {
  border-color: color-mix(in srgb, var(--warn) 55%, var(--accent));
  background-color: var(--gold-soft);
  font-weight: 600;
}

.is-spinning {
  animation: aram-spin 0.9s linear infinite;
}

@keyframes aram-spin {
  to {
    transform: rotate(360deg);
  }
}

.cb-note {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  margin: 0;
  padding: 7px 9px;
  border-radius: 10px;
  border: 1px solid var(--line);
  font-size: 11.5px;
  line-height: 1.55;
  color: var(--muted);
}

.cb-note > svg {
  flex: none;
  margin-top: 2px;
}

.cb-note.is-error {
  border-color: color-mix(in srgb, var(--danger) 35%, transparent);
  background-color: color-mix(in srgb, var(--danger) 8%, transparent);
  color: var(--danger);
}

.cb-note.is-warn {
  border-color: color-mix(in srgb, var(--warn) 35%, transparent);
  background-color: color-mix(in srgb, var(--gold-soft) 45%, transparent);
  color: var(--warn);
}

.cb-state {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 26px 12px;
  font-size: 12.5px;
  color: var(--muted);
}

.cb-spinner {
  width: 14px;
  height: 14px;
  border-radius: 50%;
  border: 2px solid color-mix(in srgb, var(--muted) 28%, transparent);
  border-top-color: var(--accent);
  animation: aram-spin 0.8s linear infinite;
}

.cb-empty {
  margin: 0;
  padding: 12px;
  border-radius: 10px;
  border: 1px dashed var(--line);
  font-size: 11.5px;
  line-height: 1.6;
  color: var(--muted);
}

/* —— 区块通用 —— */

.build-section {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-top: 11px;
  border-top: 1px solid var(--line);
}

.section-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 6px 10px;
}

.section-head .eyebrow {
  margin: 0;
}

.section-title {
  margin: 1px 0 0;
  font-size: 14px;
  font-weight: 600;
  line-height: 1.35;
  color: var(--ink);
}

/* —— 海克斯搜索与卡片 —— */

.augment-count {
  font-family: var(--font-num);
  font-size: 10.5px;
  color: var(--muted);
  white-space: nowrap;
}

.augment-search {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 10px;
  border-radius: 11px;
  border: 1px solid var(--line);
  background-color: color-mix(in srgb, var(--surface-strong) 78%, transparent);
  color: var(--muted);
  transition: border-color 150ms ease;
}

.augment-search:focus-within {
  border-color: var(--accent);
}

.augment-search-input {
  flex: 1;
  min-width: 0;
  border: 0;
  outline: none;
  background: transparent;
  font: inherit;
  font-size: 12px;
  color: var(--ink);
}

.augment-search-input::placeholder {
  color: var(--muted);
}

.augment-controls {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 6px 10px;
}

.rarity-filters {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.rarity-filter {
  padding: 3px 9px;
  border-radius: 999px;
  border: 1px solid var(--line);
  background-color: color-mix(in srgb, var(--surface-strong) 68%, transparent);
  font: inherit;
  font-size: 11px;
  font-weight: 500;
  line-height: 1.5;
  color: var(--muted);
  cursor: pointer;
  transition:
    border-color 150ms ease,
    color 150ms ease,
    background-color 150ms ease;
}

.rarity-filter:hover {
  border-color: color-mix(in srgb, var(--accent) 45%, var(--line));
  color: var(--ink);
}

.rarity-filter.is-active {
  border-color: color-mix(in srgb, var(--accent) 55%, var(--line));
  background-color: color-mix(in srgb, var(--accent) 14%, transparent);
  color: var(--accent-ink);
  font-weight: 600;
}

.rarity-filter.is-gold.is-active {
  border-color: color-mix(in srgb, var(--warn) 55%, var(--line));
  background-color: var(--gold-soft);
  color: var(--warn);
}

.rarity-filter.is-prismatic.is-active {
  border-color: color-mix(in srgb, var(--accent) 50%, var(--info));
  background: linear-gradient(
    120deg,
    color-mix(in srgb, var(--accent) 16%, transparent),
    color-mix(in srgb, var(--info) 16%, transparent)
  );
  color: var(--accent-ink);
}

.aram-only-toggle :deep(.toggle) {
  gap: 6px;
}

.aram-only-toggle :deep(.toggle-label) {
  font-size: 11px;
  color: var(--muted);
}

.aram-only-toggle :deep(.toggle-track) {
  width: 34px;
  height: 19px;
}

.aram-only-toggle :deep(.toggle-knob) {
  width: 15px;
  height: 15px;
}

.augment-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(185px, 1fr));
  gap: 6px;
}

.augment-footnote {
  display: flex;
  align-items: center;
  gap: 5px;
  margin: 0;
  font-size: 10px;
  line-height: 1.5;
  color: var(--muted);
}

.augment-footnote > svg {
  flex: none;
}

/* —— 符文 —— */

.apply-rune-button {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 6px 11px;
  border: 0;
  border-radius: 10px;
  background-color: var(--accent-strong);
  font: inherit;
  font-size: 11.5px;
  font-weight: 600;
  color: var(--on-accent);
  cursor: pointer;
  box-shadow: 0 8px 18px -12px var(--accent-strong);
  transition:
    filter 150ms ease,
    opacity 150ms ease;
}

.apply-rune-button:hover:not(:disabled) {
  filter: brightness(1.06);
}

.apply-rune-button:disabled {
  cursor: not-allowed;
  opacity: 0.55;
}

.aram-rune-tabs {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(148px, 1fr));
  gap: 5px;
}

.aram-rune-tab {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  padding: 5px 7px;
  border-radius: 11px;
  border: 1px solid var(--line);
  background-color: color-mix(in srgb, var(--surface-strong) 68%, transparent);
  text-align: left;
  font: inherit;
  color: var(--muted);
  cursor: pointer;
  transition:
    border-color 150ms ease,
    background-color 150ms ease,
    box-shadow 150ms ease;
}

.aram-rune-tab:hover {
  border-color: color-mix(in srgb, var(--accent) 45%, var(--line));
}

.aram-rune-tab.is-active {
  border-color: color-mix(in srgb, var(--accent) 60%, var(--line));
  background-color: color-mix(in srgb, var(--accent) 10%, var(--surface-strong));
  box-shadow: 0 5px 14px -10px var(--accent-strong);
}

.aram-rune-tab-text {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.aram-rune-tab-title {
  font-size: 10.5px;
  font-weight: 600;
  line-height: 1.35;
  color: var(--ink);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.aram-rune-tab-meta {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-family: var(--font-num);
  font-size: 9px;
  line-height: 1.35;
  color: var(--muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.aram-rune-tab.is-active .aram-rune-tab-meta {
  color: var(--accent-ink);
}

.aram-rune-popular {
  flex: none;
  padding: 0 4px;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--accent) 40%, transparent);
  background-color: color-mix(in srgb, var(--accent) 12%, transparent);
  font-family: inherit;
  font-size: 8.5px;
  font-weight: 600;
  line-height: 1.5;
  color: var(--accent-ink);
}

.rune-summary {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 5px 7px;
}

.rune-style-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 8px 2px 3px;
  border-radius: 999px;
  border: 1px solid var(--line);
  background-color: color-mix(in srgb, var(--surface-strong) 70%, transparent);
  font-size: 10.5px;
  font-weight: 500;
  line-height: 1.55;
  color: var(--ink);
  white-space: nowrap;
}

.rune-style-pill.is-primary {
  border-color: color-mix(in srgb, var(--accent) 42%, var(--line));
  background-color: color-mix(in srgb, var(--accent) 11%, transparent);
  color: var(--accent-ink);
  font-weight: 600;
}

.rune-rate {
  margin-left: auto;
  font-size: 10.5px;
  color: var(--muted);
  white-space: nowrap;
}

.rune-rate strong {
  font-family: var(--font-num);
  font-size: 12px;
  color: var(--ink);
}

.rune-rate small {
  margin-left: 5px;
  font-size: 10px;
  color: var(--muted);
}

.rune-perks {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.rune-perk {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 8px 2px 3px;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--line) 82%, transparent);
  background-color: color-mix(in srgb, var(--surface-strong) 68%, transparent);
}

.rune-perk:hover {
  border-color: color-mix(in srgb, var(--accent) 42%, var(--line));
}

.rune-name {
  font-size: 10px;
  line-height: 1.4;
  color: var(--ink);
  white-space: nowrap;
}

.rune-feedback {
  display: flex;
  align-items: flex-start;
  gap: 5px;
  margin: 0;
  padding: 6px 9px;
  border-radius: 9px;
  border: 1px solid var(--line);
  font-size: 11px;
  line-height: 1.5;
}

.rune-feedback > svg {
  flex: none;
  margin-top: 2px;
}

.rune-feedback.is-success {
  border-color: color-mix(in srgb, var(--success) 35%, transparent);
  background-color: color-mix(in srgb, var(--success) 9%, transparent);
  color: var(--success);
}

.rune-feedback.is-error {
  border-color: color-mix(in srgb, var(--danger) 35%, transparent);
  background-color: color-mix(in srgb, var(--danger) 8%, transparent);
  color: var(--danger);
}

/* —— 推荐出装 —— */

.skill-order-wrap {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}

.skill-order-label {
  font-size: 10px;
  color: var(--muted);
}

.skill-order {
  display: inline-flex;
  align-items: center;
  gap: 3px;
}

.skill-pill {
  display: inline-grid;
  place-items: center;
  min-width: 20px;
  height: 20px;
  padding: 0 4px;
  border-radius: 6px;
  border: 1px solid color-mix(in srgb, var(--accent) 35%, var(--line));
  background-color: color-mix(in srgb, var(--accent) 10%, transparent);
  font-family: var(--font-num);
  font-size: 11px;
  font-weight: 700;
  color: var(--accent-ink);
}

.skill-arrow {
  font-family: var(--font-num);
  font-size: 11px;
  color: var(--muted);
}

.build-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 7px;
}

.build-group {
  padding: 7px 8px;
  border-radius: 10px;
  border: 1px solid var(--line);
  background-color: color-mix(in srgb, var(--surface-strong) 60%, transparent);
  min-width: 0;
}

.build-group.is-wide {
  grid-column: 1 / -1;
}

.build-group-label {
  margin: 0 0 5px;
  font-size: 10.5px;
  font-weight: 600;
  letter-spacing: 0.02em;
  color: var(--muted);
}

.build-options {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.build-option {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.build-icons {
  display: flex;
  flex-wrap: wrap;
  gap: 3px;
  flex: none;
}

.build-icon,
.build-icon-empty {
  display: block;
  width: 24px;
  height: 24px;
  border-radius: 6px;
  border: 1px solid var(--line);
  background-color: var(--surface-strong);
  object-fit: cover;
}

.build-icon-empty {
  display: grid;
  place-items: center;
  color: var(--muted);
}

.build-option-rate {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.build-option-rate strong {
  font-family: var(--font-num);
  font-size: 11.5px;
  font-weight: 600;
  line-height: 1.25;
  color: var(--ink);
}

.build-option-rate small {
  font-size: 9.5px;
  line-height: 1.3;
  color: var(--muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.build-group-empty {
  margin: 0;
  font-size: 10.5px;
  color: var(--muted);
}

/* —— 个人海克斯实绩 —— */

.personal-scope {
  display: inline-flex;
  gap: 3px;
  padding: 2px;
  border-radius: 999px;
  border: 1px solid var(--line);
  background-color: color-mix(in srgb, var(--surface-strong) 66%, transparent);
}

.scope-pill {
  padding: 2px 8px;
  border: 0;
  border-radius: 999px;
  background: transparent;
  font: inherit;
  font-size: 10px;
  font-weight: 500;
  color: var(--muted);
  cursor: pointer;
}

.scope-pill.is-active {
  background-color: var(--accent-strong);
  color: var(--on-accent);
  font-weight: 600;
}

.personal-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.personal-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 8px 3px 4px;
  border-radius: 999px;
  border: 1px solid var(--line);
  background-color: color-mix(in srgb, var(--surface-strong) 72%, transparent);
}

.personal-name {
  font-size: 11px;
  font-weight: 500;
  color: var(--ink);
  white-space: nowrap;
}

.personal-rate {
  font-family: var(--font-num);
  font-size: 10px;
  color: var(--muted);
  white-space: nowrap;
}
</style>
