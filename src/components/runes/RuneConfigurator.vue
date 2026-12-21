<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { storeToRefs } from 'pinia'

import AppIcon from '@/components/icons/AppIcon.vue'
import RuneIcon from '@/components/runes/RuneIcon.vue'
import { formatRate } from '@/lib/aram'
import { championSquareUrl, handleImageError } from '@/lib/assets'
import {
  BUILD_MODE_LABELS,
  RANKED_POSITIONS,
  isPreviewBuild,
  normalizeAssignedPosition,
  positionLabel,
} from '@/lib/builds'
import { CHAMPIONS, championById, championByAlias } from '@/lib/champions'
import { FALLBACK_CHAMPIONS } from '@/lib/demo'
import { clientCommands } from '@/lib/ipc/commands'
import { toIpcError } from '@/lib/ipc/errors'
import {
  DEFAULT_SHARDS,
  RUNE_PATHS,
  RUNE_PATH_LIST,
  STAT_SHARD_ROWS,
  STAT_SHARD_ROW_LABELS,
  buildCustomRunePageInput,
  runeDisplayNameOf,
  runeOptionByRiotId,
  runePathByRiotId,
  type RunePathDefinition,
  type RunePathId,
} from '@/lib/runes'
import { useAssetsStore } from '@/stores/assets'
import { useAutomationStore } from '@/stores/automation'
import { useBuildsStore } from '@/stores/builds'
import { useClientStore } from '@/stores/client'
import type { AramRuneOption, BuildMode, ChampionRecord, RunePageInput } from '@/types/ipc'

const championAlias = defineModel<string>('championAlias', { default: 'Ahri' })
const mode = defineModel<BuildMode>('mode', { default: 'ranked' })
const position = defineModel<string | null>('position', { default: null })

const assetsStore = useAssetsStore()
const {
  champions,
  loading: championsLoading,
  usingFallback: championsUsingFallback,
} = storeToRefs(assetsStore)

const clientStore = useClientStore()
const { champSelect, isConnected } = storeToRefs(clientStore)
const automationStore = useAutomationStore()
const { autoRunes } = storeToRefs(automationStore)
const buildsStore = useBuildsStore()
const { error: buildError } = storeToRefs(buildsStore)

onMounted(() => {
  void assetsStore.loadChampions()
  void automationStore.ensureLoaded()
})

const DEFAULT_CHAMPION: ChampionRecord = FALLBACK_CHAMPIONS[0] ?? {
  id: 103,
  alias: 'Ahri',
  name: '阿狸',
}

const MODE_OPTIONS: readonly BuildMode[] = ['ranked', 'aram']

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

// —— 实时构筑加载（championId + mode + position） ——

const requestedPosition = computed<string | null>(() => {
  if (mode.value === 'aram') return null
  const current = position.value
  if (!current || current === 'ARAM') return null
  return current
})

const currentBuild = computed(() =>
  buildsStore.buildOf(selectedChampion.value.id, mode.value, requestedPosition.value),
)
const buildLoading = computed(() =>
  buildsStore.isLoading(selectedChampion.value.id, mode.value, requestedPosition.value),
)
const previewBuild = computed(() => isPreviewBuild(currentBuild.value))

const positionChoices = computed<string[]>(() => {
  const positions = (currentBuild.value?.availablePositions ?? []).filter(
    (item) => item !== 'ARAM',
  )
  return positions.length > 0 ? positions : [...RANKED_POSITIONS]
})

const activePosition = computed(() => {
  if (mode.value === 'aram') return 'ARAM'
  return requestedPosition.value ?? currentBuild.value?.position ?? 'MID'
})

let loadSeq = 0

watch(
  () => [selectedChampion.value.id, mode.value, requestedPosition.value] as const,
  async ([championId, currentMode, requested]) => {
    if (!championId || championId <= 0) return
    const seq = ++loadSeq
    const result = await buildsStore.loadBuild({
      championId,
      mode: currentMode,
      position: requested,
    })
    if (seq !== loadSeq || !result) return
    // 用户当前显式分路不在该英雄可选分路内时，自动回落到后端返回的默认分路
    if (
      currentMode === 'ranked' &&
      requested &&
      result.availablePositions.length > 0 &&
      !result.availablePositions.includes(requested) &&
      result.position &&
      result.position !== requested
    ) {
      position.value = result.position
    }
  },
  { immediate: true },
)

const refreshing = ref(false)

async function refreshBuild() {
  if (refreshing.value || buildLoading.value) return
  refreshing.value = true
  try {
    await buildsStore.refreshBuild({
      championId: selectedChampion.value.id,
      mode: mode.value,
      position: requestedPosition.value,
    })
  } finally {
    refreshing.value = false
  }
}

function setMode(next: BuildMode) {
  mode.value = next
}

function selectPosition(next: string) {
  position.value = next
}

// —— 符文选择状态（自由可编辑真图标符文树） ——

interface RuneSelection {
  primaryStyleId: number
  keystoneId: number
  primaryRows: [number, number, number]
  secondaryStyleId: number
  secondaryRows: [number | null, number | null, number | null]
  /** 副系已选排的先后顺序，用于 3 选 2 满额时自动顶替更早选择的一排 */
  secondaryPickOrder: number[]
  shardIds: [number, number, number]
}

function resolvePath(styleId: number): RunePathDefinition {
  return runePathByRiotId(styleId) ?? RUNE_PATHS.precision
}

function alternatePath(excludeRiotId: number): RunePathDefinition {
  return (
    RUNE_PATH_LIST.find((definition) => definition.path.riotId !== excludeRiotId) ??
    RUNE_PATHS.domination
  )
}

function pathOf(styleId: number): RunePathDefinition {
  return resolvePath(styleId)
}

function createDefaultSelection(
  primaryStyleId = 8000,
  secondaryStyleId = 8100,
  shardIds: readonly [number, number, number] = DEFAULT_SHARDS,
): RuneSelection {
  const primary = pathOf(primaryStyleId)
  const secondaryCandidate = runePathByRiotId(secondaryStyleId)
  const secondary =
    secondaryCandidate && secondaryCandidate.path.riotId !== primary.path.riotId
      ? secondaryCandidate
      : alternatePath(primary.path.riotId)
  return {
    primaryStyleId: primary.path.riotId,
    keystoneId: primary.keystones[0]?.riotId ?? 8010,
    primaryRows: [
      primary.rows[0]?.[0]?.riotId ?? 9101,
      primary.rows[1]?.[0]?.riotId ?? 9104,
      primary.rows[2]?.[0]?.riotId ?? 8014,
    ],
    secondaryStyleId: secondary.path.riotId,
    secondaryRows: [
      secondary.rows[0]?.[0]?.riotId ?? null,
      secondary.rows[1]?.[0]?.riotId ?? null,
      null,
    ],
    secondaryPickOrder: [0, 1],
    shardIds: [shardIds[0], shardIds[1], shardIds[2]],
  }
}

/** 把后端的 9 枚 Riot Perk ID 规范化为可编辑选择，任何非法/缺失项都安全回落到默认值 */
function selectionFromOption(option: AramRuneOption): RuneSelection {
  const primary = pathOf(option.primaryStyleId)
  const secondaryCandidate = runePathByRiotId(option.subStyleId)
  const secondary =
    secondaryCandidate && secondaryCandidate.path.riotId !== primary.path.riotId
      ? secondaryCandidate
      : alternatePath(primary.path.riotId)
  const selection = createDefaultSelection(primary.path.riotId, secondary.path.riotId)
  const [keystoneId, row0, row1, row2, subA, subB, shard0, shard1, shard2] =
    option.selectedPerkIds

  if (keystoneId !== undefined && primary.keystones.some((item) => item.riotId === keystoneId)) {
    selection.keystoneId = keystoneId
  }
  const primaryRowIds = [row0, row1, row2]
  primaryRowIds.forEach((perkId, rowIndex) => {
    if (perkId === undefined) return
    if (primary.rows[rowIndex]?.some((item) => item.riotId === perkId)) {
      if (rowIndex === 0) selection.primaryRows[0] = perkId
      else if (rowIndex === 1) selection.primaryRows[1] = perkId
      else if (rowIndex === 2) selection.primaryRows[2] = perkId
    }
  })

  const secondaryRows: [number | null, number | null, number | null] = [null, null, null]
  const pickOrder: number[] = []
  for (const perkId of [subA, subB]) {
    if (perkId === undefined) continue
    const lookup = runeOptionByRiotId(perkId)
    if (
      !lookup ||
      lookup.path.path.riotId !== secondary.path.riotId ||
      lookup.rowIndex < 0 ||
      lookup.rowIndex > 2
    ) {
      continue
    }
    if (secondaryRows[lookup.rowIndex] !== null) continue
    secondaryRows[lookup.rowIndex] = perkId
    pickOrder.push(lookup.rowIndex)
  }
  // 副系不足 2 个时按排顺序补齐，保证始终满足 3 选 2
  for (const rowIndex of [0, 1, 2]) {
    if (pickOrder.length >= 2) break
    if (secondaryRows[rowIndex] !== null) continue
    const fallbackId = secondary.rows[rowIndex]?.[0]?.riotId ?? null
    if (fallbackId === null) continue
    secondaryRows[rowIndex] = fallbackId
    pickOrder.push(rowIndex)
  }
  selection.secondaryRows = secondaryRows
  selection.secondaryPickOrder = pickOrder.slice(0, 2)

  const shards: [number, number, number] = [...selection.shardIds]
  const shardCandidates = [shard0, shard1, shard2]
  shardCandidates.forEach((shardId, rowIndex) => {
    if (shardId === undefined) return
    if (STAT_SHARD_ROWS[rowIndex]?.some((item) => item.id === shardId)) {
      if (rowIndex === 0) shards[0] = shardId
      else if (rowIndex === 1) shards[1] = shardId
      else if (rowIndex === 2) shards[2] = shardId
    }
  })
  selection.shardIds = shards
  return selection
}

const selection = ref<RuneSelection>(createDefaultSelection())

// —— 推荐符文方案（Top 4） ——

const runeOptions = computed<AramRuneOption[]>(() => {
  const list = (currentBuild.value?.runeOptions ?? []).filter(
    (option) => option.selectedPerkIds.length === 9,
  )
  return [...list]
    .sort((a, b) => b.winRate - a.winRate || b.pickRate - a.pickRate)
    .slice(0, 4)
})

const activeOptionIndex = ref(0)

const activeOption = computed<AramRuneOption | null>(
  () => runeOptions.value[activeOptionIndex.value] ?? null,
)

const activeOptionSelection = computed<RuneSelection | null>(() =>
  activeOption.value ? selectionFromOption(activeOption.value) : null,
)

const customized = computed(() => {
  const target = activeOptionSelection.value
  if (!target) return false
  const current = selection.value
  return (
    current.primaryStyleId !== target.primaryStyleId ||
    current.secondaryStyleId !== target.secondaryStyleId ||
    current.keystoneId !== target.keystoneId ||
    current.primaryRows.some((id, index) => id !== target.primaryRows[index]) ||
    current.secondaryRows.some(
      (id, index) => (id ?? 0) !== (target.secondaryRows[index] ?? 0),
    ) ||
    current.shardIds.some((id, index) => id !== target.shardIds[index])
  )
})

// 新英雄 / 新模式 / 新分路的数据到达时，自动载入 Top 1 推荐方案
watch(
  () => currentBuild.value,
  (build) => {
    if (!build) return
    const first = runeOptions.value[0]
    activeOptionIndex.value = 0
    selection.value = first
      ? selectionFromOption(first)
      : createDefaultSelection(
          mode.value === 'aram' ? 8100 : 8000,
          mode.value === 'aram' ? 8000 : 8100,
        )
  },
  { immediate: true },
)

function optionTitle(option: AramRuneOption): string {
  const keystoneId = option.selectedPerkIds[0] ?? 0
  return `${runeDisplayNameOf(keystoneId)} · ${runeDisplayNameOf(option.subStyleId)}`
}

function pickOption(index: number) {
  const option = runeOptions.value[index]
  if (!option) return
  activeOptionIndex.value = index
  selection.value = selectionFromOption(option)
}

function resetToActiveOption() {
  const target = activeOptionSelection.value
  if (!target) return
  selection.value = { ...target, secondaryPickOrder: [...target.secondaryPickOrder] }
}

// —— 主系编辑 ——

const primaryPathId = computed<RunePathId>(() => pathOf(selection.value.primaryStyleId).path.id)
const secondaryPathId = computed<RunePathId>(
  () => pathOf(selection.value.secondaryStyleId).path.id,
)
const primaryPath = computed<RunePathDefinition>(() =>
  pathOf(selection.value.primaryStyleId),
)
const secondaryPath = computed<RunePathDefinition>(() =>
  pathOf(selection.value.secondaryStyleId),
)
const secondaryPathChoices = computed<RunePathDefinition[]>(() =>
  RUNE_PATH_LIST.filter(
    (definition) => definition.path.riotId !== selection.value.primaryStyleId,
  ),
)

function firstRowDefaults(path: RunePathDefinition): [number, number, number] {
  return [
    path.rows[0]?.[0]?.riotId ?? 0,
    path.rows[1]?.[0]?.riotId ?? 0,
    path.rows[2]?.[0]?.riotId ?? 0,
  ]
}

function selectPrimaryPath(pathId: RunePathId) {
  const path = RUNE_PATHS[pathId]
  const current = selection.value
  if (current.primaryStyleId === path.path.riotId) return
  // 新主系若与当前副系相同，则主副系互换
  const nextSecondary =
    current.secondaryStyleId === path.path.riotId
      ? pathOf(current.primaryStyleId)
      : pathOf(current.secondaryStyleId)
  selection.value = {
    primaryStyleId: path.path.riotId,
    keystoneId: path.keystones[0]?.riotId ?? current.keystoneId,
    primaryRows: firstRowDefaults(path),
    secondaryStyleId: nextSecondary.path.riotId,
    secondaryRows: [
      nextSecondary.rows[0]?.[0]?.riotId ?? null,
      nextSecondary.rows[1]?.[0]?.riotId ?? null,
      null,
    ],
    secondaryPickOrder: [0, 1],
    shardIds: [...current.shardIds],
  }
}

function selectSecondaryPath(pathId: RunePathId) {
  const path = RUNE_PATHS[pathId]
  const current = selection.value
  if (path.path.riotId === current.primaryStyleId) return
  if (path.path.riotId === current.secondaryStyleId) return
  selection.value = {
    ...current,
    secondaryStyleId: path.path.riotId,
    secondaryRows: [
      path.rows[0]?.[0]?.riotId ?? null,
      path.rows[1]?.[0]?.riotId ?? null,
      null,
    ],
    secondaryPickOrder: [0, 1],
  }
}

function selectKeystone(perkId: number) {
  selection.value = { ...selection.value, keystoneId: perkId }
}

function selectPrimaryRow(rowIndex: number, perkId: number) {
  const current = selection.value
  const next: [number, number, number] = [
    current.primaryRows[0],
    current.primaryRows[1],
    current.primaryRows[2],
  ]
  if (rowIndex === 0) next[0] = perkId
  else if (rowIndex === 1) next[1] = perkId
  else if (rowIndex === 2) next[2] = perkId
  selection.value = { ...current, primaryRows: next }
}

const secondaryPickedCount = computed(
  () => selection.value.secondaryRows.filter((item) => item !== null).length,
)

/** 副系 3 选 2：已满 2 排时再点第 3 排自动顶替更早选择的那一排；点已选项取消 */
function selectSecondaryRow(rowIndex: number, perkId: number) {
  const current = selection.value
  const rows: [number | null, number | null, number | null] = [
    current.secondaryRows[0],
    current.secondaryRows[1],
    current.secondaryRows[2],
  ]
  let order = [...current.secondaryPickOrder]

  if (rows[rowIndex] === perkId) {
    if (rowIndex === 0) rows[0] = null
    else if (rowIndex === 1) rows[1] = null
    else rows[2] = null
    order = order.filter((item) => item !== rowIndex)
  } else if (rows[rowIndex] != null) {
    if (rowIndex === 0) rows[0] = perkId
    else if (rowIndex === 1) rows[1] = perkId
    else rows[2] = perkId
    order = order.filter((item) => item !== rowIndex)
    order.push(rowIndex)
  } else {
    if (order.length >= 2) {
      const oldest = order.shift()
      if (oldest !== undefined && oldest !== rowIndex) {
        if (oldest === 0) rows[0] = null
        else if (oldest === 1) rows[1] = null
        else rows[2] = null
      }
    }
    if (rowIndex === 0) rows[0] = perkId
    else if (rowIndex === 1) rows[1] = perkId
    else rows[2] = perkId
    order.push(rowIndex)
  }

  selection.value = {
    ...current,
    secondaryRows: rows,
    secondaryPickOrder: order.slice(-2),
  }
}

function selectShard(rowIndex: number, shardId: number) {
  const current = selection.value
  const next: [number, number, number] = [current.shardIds[0], current.shardIds[1], current.shardIds[2]]
  if (rowIndex === 0) next[0] = shardId
  else if (rowIndex === 1) next[1] = shardId
  else if (rowIndex === 2) next[2] = shardId
  selection.value = { ...current, shardIds: next }
}

// —— 当前选择派生信息 ——

const keystoneName = computed(() => runeDisplayNameOf(selection.value.keystoneId))
const keystoneDescription = computed(() => {
  const current = primaryPath.value.keystones.find(
    (item) => item.riotId === selection.value.keystoneId,
  )
  return current?.description ?? ''
})

const primaryPerkIds = computed<number[]>(() => [
  selection.value.keystoneId,
  selection.value.primaryRows[0],
  selection.value.primaryRows[1],
  selection.value.primaryRows[2],
])

const secondaryPerkIds = computed<number[]>(() => {
  const rows = selection.value.secondaryRows
  const ids: number[] = []
  for (const rowIndex of [0, 1, 2]) {
    const perkId = rows[rowIndex]
    if (perkId != null) ids.push(perkId)
  }
  return ids
})

const secondaryPickedText = computed(() => {
  const names: string[] = []
  for (const rowIndex of [0, 1, 2]) {
    const perkId = selection.value.secondaryRows[rowIndex]
    if (perkId != null) names.push(runeDisplayNameOf(perkId))
  }
  return names.length > 0 ? names.join(' · ') : '尚未选择'
})

// —— 选人英雄与分路自动联动 ——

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

// 进入选人阶段时，若分路有效则自动切换到对应分路
const autoPositionKey = ref<string | null>(null)

watch(
  () =>
    [
      champSelect.value?.localChampionId ?? 0,
      champSelect.value?.assignedPosition ?? null,
    ] as const,
  ([championId, assignedPosition]) => {
    if (!championId) {
      autoPositionKey.value = null
      return
    }
    const key = `${championId}:${assignedPosition ?? ''}`
    if (autoPositionKey.value === key) return
    const normalized = normalizeAssignedPosition(assignedPosition)
    if (!normalized || normalized === 'ARAM') return
    autoPositionKey.value = key
    position.value = normalized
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

function currentPageLabel(): string {
  if (customized.value) return '自定义符文'
  const subName = runeDisplayNameOf(selection.value.secondaryStyleId)
  return `${keystoneName.value} · ${subName}`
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
  if (secondaryPerkIds.value.length !== 2) {
    showFeedback('error', '副系符文需要从 3 排中选择 2 排不同的符文后再应用。')
    return
  }

  let page: RunePageInput
  try {
    page = buildCustomRunePageInput(
      champion.name,
      currentPageLabel(),
      selection.value.primaryStyleId,
      selection.value.secondaryStyleId,
      primaryPerkIds.value,
      secondaryPerkIds.value,
      selection.value.shardIds,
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
        <h2 class="rune-config-title">符文配置</h2>
        <p class="rune-config-sub">
          官方符文图标 · 实时 OP.GG 推荐方案 · 自由切换主副系与属性碎片，一键写入游戏客户端
        </p>
      </div>
      <span v-if="championsUsingFallback" class="rune-fallback">内置英雄兜底</span>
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
            {{
              champSelectBanner.position
                ? `分路 ${positionLabel(champSelectBanner.position)} · `
                : ''
            }}{{
              autoRunes
                ? '已开启自动符文：将自动切换到本局英雄与分路'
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
        width="52"
        height="52"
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

    <!-- 顶部栏：模式切换 + 分路切换 + 数据源 / 刷新 -->
    <div class="control-bar">
      <div class="control-group">
        <div class="mode-switch" role="group" aria-label="构筑模式">
          <button
            v-for="item in MODE_OPTIONS"
            :key="item"
            type="button"
            class="mode-pill"
            :class="{ 'is-active': mode === item }"
            :aria-pressed="mode === item"
            @click="setMode(item)"
          >
            {{ BUILD_MODE_LABELS[item] }}
          </button>
        </div>
        <div
          v-if="mode === 'ranked'"
          class="position-switch"
          role="group"
          aria-label="英雄分路"
        >
          <button
            v-for="pos in positionChoices"
            :key="pos"
            type="button"
            class="position-pill"
            :class="{ 'is-active': activePosition === pos }"
            :aria-pressed="activePosition === pos"
            @click="selectPosition(pos)"
          >
            {{ positionLabel(pos) }}
          </button>
        </div>
      </div>
      <div class="source-tools">
        <span class="source-badge" :class="{ 'is-preview': previewBuild }">
          <AppIcon :name="previewBuild ? 'info' : 'pulse'" :size="12" />
          <span>{{ previewBuild ? '预览示例' : 'OP.GG 实时方案' }}</span>
        </span>
        <button
          type="button"
          class="refresh-btn"
          :disabled="buildLoading || refreshing"
          aria-label="刷新英雄构筑"
          title="刷新英雄实时构筑"
          @click="refreshBuild"
        >
          <AppIcon
            name="refresh"
            :size="14"
            :class="{ 'is-spinning': buildLoading || refreshing }"
          />
        </button>
      </div>
    </div>

    <p v-if="buildError && !currentBuild" class="build-alert" role="alert">
      <AppIcon name="alert" :size="14" />
      <span>读取实时构筑失败：{{ buildError }}</span>
      <button type="button" class="alert-retry" @click="refreshBuild">重试</button>
    </p>
    <p v-else-if="buildError && currentBuild" class="build-alert is-warn" role="status">
      <AppIcon name="info" :size="14" />
      <span>刷新失败，当前展示缓存数据：{{ buildError }}</span>
    </p>

    <div v-if="buildLoading && !currentBuild" class="build-loading" role="status">
      <span class="loading-spinner" aria-hidden="true" />
      <span>正在读取该英雄的 OP.GG 实时构筑…</span>
    </div>

    <!-- 真实 OP.GG 推荐符文方案 -->
    <div v-if="runeOptions.length > 0" class="scheme-bar">
      <div class="scheme-tabs" role="tablist" aria-label="推荐符文方案">
        <button
          v-for="(option, index) in runeOptions"
          :key="`${option.primaryStyleId}-${option.subStyleId}-${index}`"
          type="button"
          role="tab"
          class="scheme-tab"
          :class="{ 'is-active': activeOptionIndex === index }"
          :aria-selected="activeOptionIndex === index"
          :aria-label="`推荐方案 ${index + 1}：${optionTitle(option)}`"
          @click="pickOption(index)"
        >
          <span class="scheme-icons">
            <RuneIcon
              :id="option.selectedPerkIds[0] ?? 0"
              variant="keystone"
              :size="28"
              :active="activeOptionIndex === index"
            />
            <RuneIcon
              :id="option.subStyleId"
              variant="path"
              :size="20"
              :active="activeOptionIndex === index"
            />
          </span>
          <span class="scheme-text">
            <span class="scheme-title">{{ optionTitle(option) }}</span>
            <span class="scheme-meta">
              胜率 {{ formatRate(option.winRate) }} · 选取 {{ formatRate(option.pickRate) }}
            </span>
          </span>
        </button>
      </div>
      <div v-if="customized" class="custom-flag" role="status">
        <span class="custom-label">
          <AppIcon name="edit" :size="12" />
          已自定义微调
        </span>
        <button type="button" class="custom-reset" @click="resetToActiveOption">
          还原到推荐方案
        </button>
      </div>
    </div>

    <!-- 真图标可编辑符文树 -->
    <div class="rune-branches">
      <!-- 主系面板 -->
      <section class="rune-branch is-primary" :data-path="primaryPathId">
        <header class="branch-head">
          <div class="branch-heading">
            <span class="branch-role">主系</span>
            <span class="branch-path-name">{{ runeDisplayNameOf(selection.primaryStyleId) }}</span>
          </div>
          <div class="path-switch" role="group" aria-label="选择主系符文系">
            <button
              v-for="path in RUNE_PATH_LIST"
              :key="path.path.id"
              type="button"
              class="path-badge"
              :class="{ 'is-active': selection.primaryStyleId === path.path.riotId }"
              :aria-pressed="selection.primaryStyleId === path.path.riotId"
              :aria-label="`主系 ${path.path.name}`"
              @click="selectPrimaryPath(path.path.id)"
            >
              <RuneIcon
                :id="path.path.riotId"
                variant="path"
                :size="30"
                :active="selection.primaryStyleId === path.path.riotId"
                :path-id="path.path.id"
              />
            </button>
          </div>
        </header>

        <div class="keystone-row" role="group" aria-label="主系基石符文">
          <button
            v-for="keystone in primaryPath.keystones"
            :key="keystone.riotId"
            type="button"
            class="rune-node is-keystone"
            :class="{ 'is-active': selection.keystoneId === keystone.riotId }"
            :aria-pressed="selection.keystoneId === keystone.riotId"
            :aria-label="`基石 ${keystone.name}`"
            @click="selectKeystone(keystone.riotId)"
          >
            <RuneIcon
              :id="keystone.riotId"
              variant="keystone"
              :size="44"
              :active="selection.keystoneId === keystone.riotId"
              :path-id="primaryPathId"
            />
            <span class="node-name">{{ keystone.name }}</span>
          </button>
        </div>

        <div class="keystone-detail">
          <strong class="keystone-detail-name">{{ keystoneName }}</strong>
          <p class="keystone-detail-desc">{{ keystoneDescription }}</p>
        </div>

        <div class="rune-rows">
          <div
            v-for="(row, rowIndex) in primaryPath.rows"
            :key="rowIndex"
            class="rune-row"
            role="group"
            :aria-label="`${runeDisplayNameOf(selection.primaryStyleId)}第 ${rowIndex + 1} 排`"
          >
            <button
              v-for="option in row"
              :key="option.riotId"
              type="button"
              class="rune-node is-rune"
              :class="{ 'is-active': selection.primaryRows[rowIndex] === option.riotId }"
              :aria-pressed="selection.primaryRows[rowIndex] === option.riotId"
              :aria-label="`主系 ${option.name}`"
              @click="selectPrimaryRow(rowIndex, option.riotId)"
            >
              <RuneIcon
                :id="option.riotId"
                variant="rune"
                :size="34"
                :active="selection.primaryRows[rowIndex] === option.riotId"
                :path-id="primaryPathId"
              />
              <span class="node-name">{{ option.name }}</span>
            </button>
          </div>
        </div>
      </section>

      <!-- 副系面板 -->
      <section class="rune-branch is-secondary" :data-path="secondaryPathId">
        <header class="branch-head">
          <div class="branch-heading">
            <span class="branch-role">副系</span>
            <span class="branch-path-name">{{ runeDisplayNameOf(selection.secondaryStyleId) }}</span>
            <span class="branch-count">{{ secondaryPickedCount }}/2</span>
          </div>
          <div class="path-switch" role="group" aria-label="选择副系符文系">
            <button
              v-for="path in secondaryPathChoices"
              :key="path.path.id"
              type="button"
              class="path-badge is-compact"
              :class="{ 'is-active': selection.secondaryStyleId === path.path.riotId }"
              :aria-pressed="selection.secondaryStyleId === path.path.riotId"
              :aria-label="`副系 ${path.path.name}`"
              @click="selectSecondaryPath(path.path.id)"
            >
              <RuneIcon
                :id="path.path.riotId"
                variant="path"
                :size="28"
                :active="selection.secondaryStyleId === path.path.riotId"
                :path-id="path.path.id"
              />
            </button>
          </div>
        </header>

        <div class="rune-rows">
          <div
            v-for="(row, rowIndex) in secondaryPath.rows"
            :key="rowIndex"
            class="rune-row is-secondary-row"
            role="group"
            :aria-label="`${runeDisplayNameOf(selection.secondaryStyleId)}第 ${rowIndex + 1} 排`"
          >
            <button
              v-for="option in row"
              :key="option.riotId"
              type="button"
              class="rune-node is-rune is-small"
              :class="{ 'is-active': selection.secondaryRows[rowIndex] === option.riotId }"
              :aria-pressed="selection.secondaryRows[rowIndex] === option.riotId"
              :aria-label="`副系 ${option.name}`"
              @click="selectSecondaryRow(rowIndex, option.riotId)"
            >
              <RuneIcon
                :id="option.riotId"
                variant="rune"
                :size="32"
                :active="selection.secondaryRows[rowIndex] === option.riotId"
                :path-id="secondaryPathId"
              />
              <span class="node-name">{{ option.name }}</span>
            </button>
          </div>
        </div>

        <p class="branch-hint">
          3 选 2：满 2 排后再点第 3 排会自动替换更早选择的一排；再次点击已选符文可取消。
        </p>
        <p class="branch-picked">已选：{{ secondaryPickedText }}</p>
      </section>
    </div>

    <!-- 3 排属性碎片 -->
    <div class="shard-panel" aria-label="属性碎片">
      <header class="shard-head">
        <span class="shard-title">属性碎片</span>
        <span class="shard-sub">3 排各选 1 个 · 官方 Riot 属性碎片图标</span>
      </header>
      <div class="shard-rows">
        <div
          v-for="(row, rowIndex) in STAT_SHARD_ROWS"
          :key="rowIndex"
          class="shard-row"
          role="group"
          :aria-label="`${STAT_SHARD_ROW_LABELS[rowIndex]}属性碎片`"
        >
          <span class="shard-row-label">{{ STAT_SHARD_ROW_LABELS[rowIndex] }}</span>
          <div class="shard-options">
            <button
              v-for="shard in row"
              :key="`${rowIndex}-${shard.id}`"
              type="button"
              class="shard-option"
              :class="{ 'is-active': selection.shardIds[rowIndex] === shard.id }"
              :aria-pressed="selection.shardIds[rowIndex] === shard.id"
              :aria-label="`${STAT_SHARD_ROW_LABELS[rowIndex]}：${shard.name} ${shard.short}`"
              :title="`${shard.name}：${shard.description}`"
              @click="selectShard(rowIndex, shard.id)"
            >
              <RuneIcon
                :id="shard.id"
                variant="shard"
                :size="24"
                :active="selection.shardIds[rowIndex] === shard.id"
              />
              <span class="shard-short">{{ shard.short }}</span>
            </button>
          </div>
        </div>
      </div>
    </div>

    <button
      type="button"
      class="apply-button"
      :disabled="applying || (buildLoading && !currentBuild)"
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
  padding: 16px 18px 18px;
  min-width: 0;
}

.rune-config-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 10px;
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
  line-height: 1.5;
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

/* —— 英雄选择 —— */

.champion-field {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 12px;
}

.champion-avatar {
  flex: none;
  width: 52px;
  height: 52px;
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
  margin-bottom: 2px;
  font-size: 11px;
  font-weight: 500;
  color: var(--muted);
}

.champion-select {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  padding: 7px 12px;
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

/* —— 顶部栏：模式 / 分路 / 数据源 —— */

.control-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 6px 10px;
  margin-bottom: 10px;
}

.control-group {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  min-width: 0;
}

.mode-switch,
.position-switch {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 2px;
  padding: 3px;
  border-radius: 10px;
  border: 1px solid var(--line);
  background-color: color-mix(in srgb, var(--muted) 8%, transparent);
}

.mode-pill,
.position-pill {
  padding: 4px 9px;
  border: 0;
  border-radius: 7px;
  background: transparent;
  font: inherit;
  font-size: 11.5px;
  font-weight: 500;
  line-height: 1.45;
  color: var(--muted);
  cursor: pointer;
  white-space: nowrap;
  transition:
    background-color 150ms ease,
    color 150ms ease;
}

.mode-pill:hover,
.position-pill:hover {
  color: var(--ink);
}

.mode-pill.is-active,
.position-pill.is-active {
  background-color: var(--surface-strong);
  color: var(--accent-ink);
  font-weight: 600;
  box-shadow: 0 2px 8px -4px rgb(var(--shadow-rgb) / 0.3);
}

.position-switch {
  border-color: transparent;
  background-color: transparent;
  padding: 0;
  gap: 4px;
}

.position-pill {
  border: 1px solid var(--line);
  background-color: color-mix(in srgb, var(--surface-strong) 72%, transparent);
  padding: 3px 8px;
}

.position-pill.is-active {
  border-color: color-mix(in srgb, var(--accent) 48%, var(--line));
  background-color: color-mix(in srgb, var(--accent) 14%, var(--surface-strong));
  box-shadow: none;
}

.source-tools {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  flex: none;
}

.source-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 8px;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--success) 38%, transparent);
  background-color: color-mix(in srgb, var(--success) 10%, transparent);
  font-size: 10.5px;
  font-weight: 600;
  line-height: 1.5;
  color: var(--success);
  white-space: nowrap;
}

.source-badge.is-preview {
  border-color: color-mix(in srgb, var(--info) 36%, transparent);
  background-color: color-mix(in srgb, var(--info) 10%, transparent);
  color: var(--info);
}

.refresh-btn {
  display: inline-grid;
  place-items: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border-radius: 8px;
  border: 1px solid var(--line);
  background-color: color-mix(in srgb, var(--surface-strong) 72%, transparent);
  color: var(--muted);
  cursor: pointer;
  transition:
    border-color 150ms ease,
    color 150ms ease;
}

.refresh-btn:hover:not(:disabled) {
  border-color: var(--accent);
  color: var(--accent-ink);
}

.refresh-btn:disabled {
  cursor: not-allowed;
  opacity: 0.6;
}

.is-spinning {
  animation: rune-spin 900ms linear infinite;
}

@keyframes rune-spin {
  to {
    transform: rotate(360deg);
  }
}

.build-alert {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 0 0 10px;
  padding: 8px 10px;
  border-radius: 10px;
  border: 1px solid color-mix(in srgb, var(--danger) 36%, transparent);
  background-color: color-mix(in srgb, var(--danger) 8%, transparent);
  font-size: 11.5px;
  line-height: 1.5;
  color: var(--danger);
}

.build-alert.is-warn {
  border-color: color-mix(in srgb, var(--warn) 36%, transparent);
  background-color: color-mix(in srgb, var(--warn) 8%, transparent);
  color: var(--warn);
}

.build-alert > svg {
  flex: none;
}

.alert-retry {
  margin-left: auto;
  padding: 2px 8px;
  border-radius: 7px;
  border: 1px solid color-mix(in srgb, var(--danger) 40%, transparent);
  background-color: transparent;
  font: inherit;
  font-size: 11px;
  font-weight: 600;
  color: var(--danger);
  cursor: pointer;
}

.build-loading {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  margin-bottom: 10px;
  padding: 18px 12px;
  border-radius: 12px;
  border: 1px dashed var(--line);
  font-size: 12px;
  color: var(--muted);
}

.loading-spinner {
  width: 14px;
  height: 14px;
  border-radius: 50%;
  border: 2px solid color-mix(in srgb, var(--muted) 28%, transparent);
  border-top-color: var(--accent);
  animation: rune-spin 800ms linear infinite;
}

/* —— 推荐符文方案标签栏 —— */

.scheme-bar {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-bottom: 12px;
}

.scheme-tabs {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
  gap: 6px;
}

.scheme-tab {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  padding: 7px 8px;
  border-radius: 11px;
  border: 1px solid var(--line);
  background-color: color-mix(in srgb, var(--surface-strong) 68%, transparent);
  text-align: left;
  font: inherit;
  color: var(--muted);
  cursor: pointer;
  transition:
    border-color 160ms ease,
    background-color 160ms ease,
    box-shadow 160ms ease,
    transform 160ms ease;
}

.scheme-tab:hover {
  border-color: color-mix(in srgb, var(--accent) 45%, var(--line));
  background-color: color-mix(in srgb, var(--surface-strong) 88%, transparent);
}

.scheme-tab.is-active {
  border-color: color-mix(in srgb, var(--accent) 62%, var(--line));
  background-color: color-mix(in srgb, var(--accent) 10%, var(--surface-strong));
  box-shadow: 0 6px 16px -12px var(--accent-strong);
  transform: translateY(-1px);
}

.scheme-icons {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  flex: none;
}

.scheme-text {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.scheme-title {
  font-size: 11.5px;
  font-weight: 600;
  line-height: 1.35;
  color: var(--ink);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.scheme-meta {
  font-family: var(--font-num);
  font-size: 10px;
  line-height: 1.35;
  color: var(--muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.scheme-tab.is-active .scheme-meta {
  color: var(--accent-ink);
}

.custom-flag {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 9px;
  border-radius: 10px;
  border: 1px solid color-mix(in srgb, var(--warn) 36%, transparent);
  background-color: color-mix(in srgb, var(--warn) 8%, transparent);
}

.custom-label {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 11px;
  font-weight: 600;
  color: var(--warn);
}

.custom-reset {
  padding: 2px 9px;
  border-radius: 7px;
  border: 1px solid color-mix(in srgb, var(--warn) 44%, transparent);
  background-color: color-mix(in srgb, var(--warn) 8%, transparent);
  font: inherit;
  font-size: 11px;
  font-weight: 600;
  color: var(--warn);
  cursor: pointer;
  transition: background-color 150ms ease;
}

.custom-reset:hover {
  background-color: color-mix(in srgb, var(--warn) 16%, transparent);
}

/* —— 符文树 —— */

.rune-branches {
  display: grid;
  grid-template-columns: minmax(0, 1.14fr) minmax(0, 0.86fr);
  gap: 14px;
  padding: 12px 12px 12px;
  border-radius: 14px;
  border: 1px solid var(--line);
  background-color: color-mix(in srgb, var(--bg) 58%, transparent);
}

.rune-branch {
  min-width: 0;
  --rune-color: var(--accent);
}

.rune-branch[data-path='precision'] {
  --rune-color: #c8aa6e;
}

.rune-branch[data-path='domination'] {
  --rune-color: #e05263;
}

.rune-branch[data-path='sorcery'] {
  --rune-color: #7c8cf8;
}

.rune-branch[data-path='resolve'] {
  --rune-color: #4ec97b;
}

.rune-branch[data-path='inspiration'] {
  --rune-color: #49c4d6;
}

.rune-branch.is-secondary {
  display: flex;
  flex-direction: column;
  padding-left: 14px;
  border-left: 1px solid var(--line);
}

.branch-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 6px 8px;
  margin-bottom: 9px;
}

.branch-heading {
  display: inline-flex;
  align-items: baseline;
  gap: 6px;
  min-width: 0;
}

.branch-role {
  padding: 1px 6px;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--rune-color) 48%, transparent);
  background-color: color-mix(in srgb, var(--rune-color) 12%, transparent);
  font-size: 10px;
  font-weight: 600;
  line-height: 1.6;
  color: var(--ink);
  white-space: nowrap;
}

.branch-path-name {
  font-size: 13px;
  font-weight: 600;
  color: var(--ink);
  white-space: nowrap;
}

.branch-count {
  font-family: var(--font-num);
  font-size: 10.5px;
  color: var(--muted);
}

.path-switch {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  flex-wrap: wrap;
}

.path-badge {
  display: inline-grid;
  place-items: center;
  padding: 2px;
  border-radius: 50%;
  border: 1px solid transparent;
  background: transparent;
  cursor: pointer;
  transition:
    border-color 160ms ease,
    background-color 160ms ease,
    transform 160ms ease;
}

.path-badge:hover {
  background-color: color-mix(in srgb, var(--surface-strong) 70%, transparent);
  transform: translateY(-1px);
}

.path-badge.is-active {
  border-color: color-mix(in srgb, var(--rune-color) 60%, transparent);
  background-color: color-mix(in srgb, var(--rune-color) 12%, var(--surface-strong));
}

.path-badge.is-compact {
  padding: 1px;
}

/* 基石排 */

.keystone-row {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(64px, 1fr));
  gap: 6px;
  padding: 9px 8px 8px;
  border-radius: 12px;
  border: 1px solid color-mix(in srgb, var(--rune-color) 22%, var(--line));
  background:
    radial-gradient(circle at 50% 0%, color-mix(in srgb, var(--rune-color) 14%, transparent), transparent 70%),
    color-mix(in srgb, var(--surface-strong) 46%, transparent);
}

.rune-node {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  min-width: 0;
  padding: 3px 2px;
  border: 0;
  border-radius: 10px;
  background: transparent;
  font: inherit;
  color: var(--muted);
  cursor: pointer;
  transition: transform 150ms ease;
}

.rune-node:hover {
  transform: translateY(-1px);
}

.rune-node.is-active .node-name {
  color: var(--ink);
  font-weight: 600;
}

.node-name {
  max-width: 100%;
  font-size: 10px;
  line-height: 1.25;
  text-align: center;
  color: var(--muted);
  overflow-wrap: anywhere;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.keystone-detail {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 2px 8px;
  margin: 8px 2px 9px;
  min-height: 32px;
}

.keystone-detail-name {
  flex: none;
  padding: 1px 8px;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--rune-color) 46%, transparent);
  background-color: color-mix(in srgb, var(--rune-color) 12%, transparent);
  font-size: 11px;
  font-weight: 600;
  line-height: 1.6;
  color: var(--ink);
  white-space: nowrap;
}

.keystone-detail-desc {
  flex: 1;
  min-width: 120px;
  margin: 0;
  font-size: 11px;
  line-height: 1.55;
  color: var(--muted);
}

/* 普通符文 3 排 */

.rune-rows {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.rune-row {
  position: relative;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 4px;
  padding: 5px 4px;
  border-radius: 10px;
  border: 1px solid transparent;
  transition:
    border-color 150ms ease,
    background-color 150ms ease;
}

.rune-row + .rune-row {
  border-top-color: color-mix(in srgb, var(--line) 75%, transparent);
}

.rune-row.is-secondary-row .rune-node {
  padding: 2px 1px;
}

.rune-branch.is-secondary .rune-rows {
  gap: 4px;
}

.branch-hint {
  margin: 8px 2px 0;
  font-size: 10px;
  line-height: 1.5;
  color: var(--muted);
}

.branch-picked {
  margin: 3px 2px 0;
  font-size: 11px;
  line-height: 1.5;
  color: var(--ink);
  overflow-wrap: anywhere;
}

/* —— 属性碎片 —— */

.shard-panel {
  margin-top: 12px;
  padding: 10px 12px 11px;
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
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  padding: 4px 6px;
  border-radius: 10px;
  border: 1px solid var(--line);
  background-color: var(--surface-strong);
  font: inherit;
  font-size: 11px;
  line-height: 1.35;
  color: var(--muted);
  cursor: pointer;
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
  border-color: color-mix(in srgb, var(--accent) 62%, var(--line));
  background-color: color-mix(in srgb, var(--accent) 12%, var(--surface-strong));
  color: var(--accent-ink);
  font-weight: 600;
  box-shadow: 0 4px 12px -10px var(--accent-strong);
}

.shard-short {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* —— 应用按钮与提示 —— */

.apply-button {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  width: 100%;
  margin-top: 14px;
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

.apply-button:hover:not(:disabled) {
  filter: brightness(1.05);
}

.apply-button:active:not(:disabled) {
  transform: translateY(1px);
}

.apply-button:disabled {
  opacity: 0.68;
  cursor: progress;
}

.apply-button .is-spinning {
  animation: rune-spin 900ms linear infinite;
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

  .rune-branch.is-secondary {
    padding-left: 0;
    padding-top: 12px;
    border-left: 0;
    border-top: 1px solid var(--line);
  }
}
</style>
