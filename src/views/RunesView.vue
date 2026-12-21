<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { storeToRefs } from 'pinia'

import AppIcon from '@/components/icons/AppIcon.vue'
import PageHeader from '@/components/layout/PageHeader.vue'
import RuneConfigurator from '@/components/runes/RuneConfigurator.vue'
import { aramItemName, aramSpellName, formatRate } from '@/lib/aram'
import {
  championSquareUrl,
  handleImageError,
  itemIconFallbackUrl,
  itemIconUrl,
  spellIconFallbackUrlById,
  spellIconUrlById,
} from '@/lib/assets'
import {
  BUILD_MODE_LABELS,
  isPreviewBuild,
  positionLabel,
} from '@/lib/builds'
import { championByAlias } from '@/lib/champions'
import { FALLBACK_CHAMPIONS, localChampionName } from '@/lib/demo'
import { useAssetsStore } from '@/stores/assets'
import { useBuildsStore } from '@/stores/builds'
import type { AramItemOption, BuildMode, ChampionRecord } from '@/types/ipc'

const route = useRoute()
const router = useRouter()

const assetsStore = useAssetsStore()
const { champions, championVersion } = storeToRefs(assetsStore)
const buildsStore = useBuildsStore()
const { error: buildError } = storeToRefs(buildsStore)

onMounted(() => {
  void assetsStore.loadChampions()
})

const QUICK_ALIASES = [
  'Ahri',
  'Viego',
  'Ezreal',
  'LeeSin',
  'Lux',
  'Aatrox',
  'Syndra',
  'Yasuo',
  'Jinx',
  'KaiSa',
  'Akali',
  'Thresh',
]

const quickChampions = computed<ChampionRecord[]>(() =>
  QUICK_ALIASES.map(
    (alias) =>
      champions.value.find((champion) => champion.alias === alias) ??
      FALLBACK_CHAMPIONS.find((champion) => champion.alias === alias),
  ).filter((champion): champion is ChampionRecord => champion !== undefined),
)

function aliasFromQuery(): string | null {
  const raw = route.query.champion
  const value = Array.isArray(raw) ? raw[0] : raw
  if (typeof value !== 'string' || !value.trim()) return null
  return value.trim()
}

const selectedAlias = ref(aliasFromQuery() ?? 'Ahri')

watch(
  () => route.query.champion,
  () => {
    const next = aliasFromQuery()
    if (next) selectedAlias.value = next
  },
)

watch(selectedAlias, (alias) => {
  if (aliasFromQuery() === alias) return
  void router.replace({ path: '/runes', query: { champion: alias } })
})

function selectQuick(alias: string) {
  selectedAlias.value = alias
}

const selectedChampion = computed<ChampionRecord | null>(() => {
  const target = selectedAlias.value.trim().toLowerCase()
  return (
    champions.value.find((champion) => champion.alias.toLowerCase() === target) ??
    championByAlias(target) ??
    FALLBACK_CHAMPIONS.find((champion) => champion.alias.toLowerCase() === target) ??
    null
  )
})

const selectedName = computed(() => {
  const champion = selectedChampion.value
  if (champion) return champion.name
  return localChampionName(selectedAlias.value)
})

// —— 与中间符文配置器共享的模式 / 分路 / 实时构筑 ——

const mode = ref<BuildMode>('ranked')
const position = ref<string | null>(null)

const requestedPosition = computed<string | null>(() => {
  if (mode.value === 'aram') return null
  const current = position.value
  if (!current || current === 'ARAM') return null
  return current
})

const build = computed(() => {
  const champion = selectedChampion.value
  if (!champion) return null
  return buildsStore.buildOf(champion.id, mode.value, requestedPosition.value)
})

const loading = computed(() => {
  const champion = selectedChampion.value
  if (!champion) return false
  return buildsStore.isLoading(champion.id, mode.value, requestedPosition.value)
})

const previewBuild = computed(() => isPreviewBuild(build.value))

const activePosition = computed(() => {
  if (mode.value === 'aram') return 'ARAM'
  return requestedPosition.value ?? build.value?.position ?? 'MID'
})

watch(
  () => [selectedChampion.value?.id ?? 0, mode.value, requestedPosition.value] as const,
  ([championId, currentMode, requested]) => {
    if (!championId || championId <= 0) return
    void buildsStore.loadBuild({
      championId,
      mode: currentMode,
      position: requested,
    })
  },
  { immediate: true },
)

const ddragonVersion = computed(() => championVersion.value ?? undefined)

const spellOptions = computed<AramItemOption[]>(() =>
  (build.value?.summonerSpells ?? []).slice(0, 3),
)

interface ItemGroup {
  key: string
  title: string
  options: AramItemOption[]
}

const itemGroups = computed<ItemGroup[]>(() => {
  const current = build.value
  if (!current) return []
  return [
    { key: 'starter', title: '出门装', options: current.starterItems.slice(0, 2) },
    { key: 'boots', title: '鞋子', options: current.boots.slice(0, 2) },
    { key: 'core', title: '核心三件套', options: current.coreItems.slice(0, 3) },
  ].filter((group) => group.options.length > 0)
})

const skillPriority = computed<string[]>(() => {
  const current = build.value
  if (!current) return []
  if (current.skillOrder.length > 0) return current.skillOrder.slice(0, 3)
  const seen: string[] = []
  for (const skill of current.skillLevelOrder) {
    if (!seen.includes(skill)) seen.push(skill)
    if (seen.length >= 3) break
  }
  return seen
})

const skillLevels = computed<string[]>(() => (build.value?.skillLevelOrder ?? []).slice(0, 15))

const hasBuildContent = computed(
  () =>
    spellOptions.value.length > 0 ||
    skillPriority.value.length > 0 ||
    skillLevels.value.length > 0 ||
    itemGroups.value.length > 0,
)

function retryBuild() {
  const champion = selectedChampion.value
  if (!champion) return
  void buildsStore.refreshBuild({
    championId: champion.id,
    mode: mode.value,
    position: requestedPosition.value,
  })
}

function spellIcon(id: number): string {
  return spellIconUrlById(id, ddragonVersion.value)
}

function spellFallback(id: number): string {
  return spellIconFallbackUrlById(id)
}

function itemIcon(id: number): string {
  return itemIconUrl(id, ddragonVersion.value)
}

function itemFallback(id: number): string {
  return itemIconFallbackUrl(id)
}
</script>

<template>
  <div class="runes">
    <PageHeader
      eyebrow="符文配置"
      title="符文配置"
      description="选择英雄并切换模式与分路，使用实时 OP.GG 推荐符文方案，可自由调整主副系与属性碎片；一键写入游戏客户端符文页，进入选人时自动联动本局英雄与分路。"
    />

    <div class="runes-grid">
      <!-- 左侧英雄快选 -->
      <aside class="panel quick-panel" aria-label="英雄快选">
        <header class="quick-head">
          <h2 class="quick-title">英雄快选</h2>
          <span class="quick-count">{{ quickChampions.length }} 位常用</span>
        </header>
        <ul class="quick-list">
          <li v-for="champion in quickChampions" :key="champion.alias">
            <button
              type="button"
              class="quick-item"
              :class="{ 'is-active': selectedAlias.toLowerCase() === champion.alias.toLowerCase() }"
              :aria-pressed="selectedAlias.toLowerCase() === champion.alias.toLowerCase()"
              @click="selectQuick(champion.alias)"
            >
              <img
                :src="championSquareUrl(champion.alias)"
                :alt="champion.name"
                width="28"
                height="28"
                loading="lazy"
              />
              <span class="quick-item-text">
                <span class="quick-item-name">{{ champion.name }}</span>
                <span class="quick-item-alias">{{ champion.alias }}</span>
              </span>
            </button>
          </li>
        </ul>
        <RouterLink to="/champions" class="quick-link">
          <span>在英雄数据中查看全部英雄</span>
          <AppIcon name="chevronRight" :size="13" />
        </RouterLink>
      </aside>

      <!-- 中间：符文配置器（与自动工具页复用同一组件） -->
      <div class="runes-main">
        <RuneConfigurator
          v-model:champion-alias="selectedAlias"
          v-model:mode="mode"
          v-model:position="position"
        />
      </div>

      <!-- 右侧：真实 OP.GG 实时构筑面板 -->
      <aside class="panel build-preview" aria-label="实时出装与技能加点">
        <header class="preview-head">
          <h2 class="preview-title">实时出装</h2>
          <span class="source-badge" :class="{ 'is-preview': previewBuild }">
            <AppIcon :name="previewBuild ? 'info' : 'pulse'" :size="11" />
            <span>{{ previewBuild ? '预览示例' : 'OP.GG 实时构筑' }}</span>
          </span>
        </header>
        <p class="preview-sub">
          {{ selectedName }} · {{ BUILD_MODE_LABELS[mode] }} ·
          {{ positionLabel(activePosition) }}
          {{
            previewBuild
              ? '· 浏览器预览示例数据'
              : '· OP.GG 实时数据'
          }}
        </p>

        <div v-if="loading && !build" class="preview-state" role="status">
          <span class="preview-spinner" aria-hidden="true" />
          <span>正在读取实时构筑…</span>
        </div>

        <p v-else-if="buildError && !build" class="preview-alert" role="alert">
          <AppIcon name="alert" :size="13" />
          <span>读取失败：{{ buildError }}</span>
          <button type="button" class="retry-btn" @click="retryBuild">重试</button>
        </p>

        <template v-else-if="build">
          <!-- 英雄数据概要 -->
          <div class="summary-row" aria-label="英雄数据概要">
            <span class="summary-stat">
              <strong>{{ formatRate(build.winRate) }}</strong>
              <small>胜率</small>
            </span>
            <span class="summary-stat">
              <strong>{{ formatRate(build.pickRate) }}</strong>
              <small>选取率</small>
            </span>
            <span class="summary-stat">
              <strong>{{ Number.isFinite(build.kda) ? build.kda.toFixed(2) : '--' }}</strong>
              <small>KDA</small>
            </span>
            <span v-if="build.tier >= 1 && build.tier <= 5" class="summary-tier" :data-tier="build.tier">
              T{{ build.tier }}
              <small v-if="build.rank > 0">#{{ build.rank }}</small>
            </span>
          </div>

          <!-- 召唤师技能 -->
          <section v-if="spellOptions.length > 0" class="preview-section" aria-label="召唤师技能">
            <h3 class="section-title">召唤师技能</h3>
            <ul class="spell-options">
              <li
                v-for="(option, index) in spellOptions"
                :key="`spell-${index}`"
                class="spell-option"
              >
                <span class="icon-pair">
                  <img
                    v-for="(spellId, iconIndex) in option.ids"
                    :key="`${spellId}-${iconIndex}`"
                    :src="spellIcon(spellId)"
                    :data-fallback="spellFallback(spellId)"
                    :alt="aramSpellName(spellId)"
                    :title="aramSpellName(spellId)"
                    width="28"
                    height="28"
                    loading="lazy"
                    @error="handleImageError($event)"
                  />
                </span>
                <span class="option-rate">
                  <strong>{{ formatRate(option.winRate) }}</strong>
                  <small>选取 {{ formatRate(option.pickRate) }}</small>
                </span>
              </li>
            </ul>
          </section>

          <!-- 技能加点顺序 -->
          <section
            v-if="skillPriority.length > 0 || skillLevels.length > 0"
            class="preview-section"
            aria-label="技能加点顺序"
          >
            <h3 class="section-title">技能加点</h3>
            <p v-if="skillPriority.length > 0" class="skill-priority">
              <template v-for="(skill, index) in skillPriority" :key="`${skill}-${index}`">
                <span class="skill-pill" :data-skill="skill">{{ skill }}</span>
                <AppIcon
                  v-if="index < skillPriority.length - 1"
                  name="chevronRight"
                  :size="12"
                  class="skill-arrow"
                />
              </template>
            </p>
            <ol v-if="skillLevels.length > 0" class="skill-levels" aria-label="逐级加点顺序">
              <li
                v-for="(skill, index) in skillLevels"
                :key="`level-${index}`"
                class="skill-level-chip"
                :data-skill="skill"
                :title="`${index + 1} 级：${skill}`"
              >
                <span class="skill-level-key">{{ skill }}</span>
                <span class="skill-level-num">{{ index + 1 }}</span>
              </li>
            </ol>
          </section>

          <!-- 出门装 → 鞋子 → 核心三件套 -->
          <section
            v-for="group in itemGroups"
            :key="group.key"
            class="preview-section"
            :aria-label="group.title"
          >
            <h3 class="section-title">{{ group.title }}</h3>
            <ul class="item-options">
              <li
                v-for="(option, index) in group.options"
                :key="`${group.key}-${index}`"
                class="item-option"
              >
                <span class="item-icons">
                  <span
                    v-for="(itemId, iconIndex) in option.ids"
                    :key="`${itemId}-${iconIndex}`"
                    class="item-icon-slot"
                    :title="aramItemName(itemId)"
                  >
                    <img
                      :src="itemIcon(itemId)"
                      :data-fallback="itemFallback(itemId)"
                      :alt="aramItemName(itemId)"
                      width="26"
                      height="26"
                      loading="lazy"
                      @error="handleImageError($event)"
                    />
                  </span>
                </span>
                <span class="option-rate">
                  <strong>{{ formatRate(option.winRate) }}</strong>
                  <small>选取 {{ formatRate(option.pickRate) }}</small>
                </span>
              </li>
            </ul>
          </section>

          <p v-if="!hasBuildContent" class="preview-empty" role="status">
            该英雄当前模式 / 分路暂无出装与加点数据。
          </p>
        </template>

        <p v-else class="preview-empty" role="status">选择左侧或中间英雄查看实时构筑。</p>
      </aside>
    </div>
  </div>
</template>

<style scoped>
.runes {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.runes > :deep(.page-head) {
  margin-bottom: 2px;
}

.runes-grid {
  display: grid;
  grid-template-columns: 164px minmax(0, 1fr) 256px;
  gap: 12px;
  align-items: start;
}

.runes-main {
  min-width: 0;
}

/* —— 英雄快选 —— */

.quick-panel {
  padding: 14px 10px 12px;
  min-width: 0;
}

.quick-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 6px;
  padding: 0 4px 8px;
}

.quick-title {
  margin: 0;
  font-size: 14px;
  font-weight: 600;
  color: var(--ink);
}

.quick-count {
  font-size: 10px;
  color: var(--muted);
  white-space: nowrap;
}

.quick-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.quick-item {
  display: flex;
  align-items: center;
  gap: 7px;
  width: 100%;
  padding: 5px 5px;
  border: 1px solid transparent;
  border-radius: 10px;
  background: transparent;
  text-align: left;
  font: inherit;
  color: var(--ink);
  cursor: pointer;
  transition:
    background-color 150ms ease,
    border-color 150ms ease;
}

.quick-item:hover {
  background-color: color-mix(in srgb, var(--surface-strong) 75%, transparent);
}

.quick-item.is-active {
  border-color: color-mix(in srgb, var(--accent) 36%, transparent);
  background-color: color-mix(in srgb, var(--accent) 12%, transparent);
}

.quick-item img {
  flex: none;
  border-radius: 50%;
  background-color: var(--surface-strong);
  object-fit: cover;
}

.quick-item-text {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.quick-item-name {
  font-size: 12px;
  font-weight: 600;
  line-height: 1.35;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.quick-item-alias {
  font-family: var(--font-num);
  font-size: 9px;
  color: var(--muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.quick-link {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 4px;
  margin-top: 8px;
  padding: 8px 6px 2px;
  border-top: 1px solid var(--line);
  font-size: 11px;
  line-height: 1.5;
  color: var(--accent-ink);
  text-decoration: none;
}

.quick-link:hover {
  text-decoration: underline;
}

/* —— 实时出装面板 —— */

.build-preview {
  padding: 12px 12px 14px;
  min-width: 0;
}

.preview-head {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 4px;
}

.preview-title {
  margin: 0;
  font-size: 14px;
  font-weight: 600;
  color: var(--ink);
  white-space: nowrap;
}

.source-badge {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  margin-left: auto;
  padding: 1px 7px;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--success) 38%, transparent);
  background-color: color-mix(in srgb, var(--success) 10%, transparent);
  font-size: 9.5px;
  font-weight: 600;
  line-height: 1.65;
  color: var(--success);
  white-space: nowrap;
}

.source-badge.is-preview {
  border-color: color-mix(in srgb, var(--info) 36%, transparent);
  background-color: color-mix(in srgb, var(--info) 10%, transparent);
  color: var(--info);
}

.preview-sub {
  margin: 0 0 8px;
  font-size: 10.5px;
  line-height: 1.5;
  color: var(--muted);
}

.preview-state {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  padding: 20px 8px;
  border-radius: 10px;
  border: 1px dashed var(--line);
  font-size: 11.5px;
  color: var(--muted);
}

.preview-spinner {
  width: 13px;
  height: 13px;
  border-radius: 50%;
  border: 2px solid color-mix(in srgb, var(--muted) 28%, transparent);
  border-top-color: var(--accent);
  animation: preview-spin 800ms linear infinite;
}

@keyframes preview-spin {
  to {
    transform: rotate(360deg);
  }
}

.preview-alert {
  display: flex;
  align-items: center;
  gap: 5px;
  margin: 0;
  padding: 7px 8px;
  border-radius: 9px;
  border: 1px solid color-mix(in srgb, var(--danger) 36%, transparent);
  background-color: color-mix(in srgb, var(--danger) 8%, transparent);
  font-size: 10.5px;
  line-height: 1.45;
  color: var(--danger);
}

.preview-alert > svg {
  flex: none;
}

.retry-btn {
  margin-left: auto;
  padding: 1px 6px;
  border-radius: 6px;
  border: 1px solid color-mix(in srgb, var(--danger) 40%, transparent);
  background: transparent;
  font: inherit;
  font-size: 10px;
  font-weight: 600;
  color: var(--danger);
  cursor: pointer;
}

.preview-empty {
  margin: 0;
  padding: 12px;
  border-radius: 10px;
  border: 1px dashed var(--line);
  font-size: 11px;
  line-height: 1.55;
  color: var(--muted);
}

.summary-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px 8px;
  padding: 7px 8px;
  margin-bottom: 9px;
  border-radius: 10px;
  border: 1px solid var(--line);
  background-color: color-mix(in srgb, var(--bg) 52%, transparent);
}

.summary-stat {
  display: inline-flex;
  flex-direction: column;
  align-items: center;
  line-height: 1.2;
  min-width: 38px;
}

.summary-stat strong {
  font-family: var(--font-num);
  font-size: 12px;
  font-weight: 700;
  color: var(--ink);
}

.summary-stat small {
  font-size: 9px;
  color: var(--muted);
}

.summary-tier {
  display: inline-flex;
  align-items: baseline;
  gap: 3px;
  margin-left: auto;
  padding: 1px 7px;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--accent) 44%, transparent);
  background-color: color-mix(in srgb, var(--accent) 11%, transparent);
  font-family: var(--font-num);
  font-size: 11px;
  font-weight: 700;
  color: var(--accent-ink);
  white-space: nowrap;
}

.summary-tier small {
  font-size: 9px;
  font-weight: 600;
  color: var(--muted);
}

.preview-section {
  padding-top: 8px;
  margin-top: 8px;
  border-top: 1px solid var(--line);
}

.preview-section:first-of-type {
  padding-top: 0;
  margin-top: 0;
  border-top: 0;
}

.section-title {
  margin: 0 0 6px;
  font-size: 11.5px;
  font-weight: 600;
  color: var(--ink);
}

.spell-options,
.item-options {
  display: flex;
  flex-direction: column;
  gap: 5px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.spell-option,
.item-option {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  padding: 4px 6px;
  border-radius: 8px;
  border: 1px solid var(--line);
  background-color: color-mix(in srgb, var(--surface-strong) 62%, transparent);
}

.icon-pair,
.item-icons {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  flex: none;
}

.icon-pair img {
  display: block;
  width: 28px;
  height: 28px;
  border-radius: 7px;
  border: 1px solid var(--line);
  background-color: var(--surface-strong);
  object-fit: cover;
}

.item-icon-slot {
  display: grid;
  place-items: center;
  width: 26px;
  height: 26px;
  border-radius: 6px;
  border: 1px solid var(--line);
  background-color: var(--surface-strong);
  overflow: hidden;
}

.item-icon-slot img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.option-rate {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  min-width: 0;
  line-height: 1.25;
}

.option-rate strong {
  font-family: var(--font-num);
  font-size: 11px;
  font-weight: 700;
  color: var(--ink);
}

.option-rate small {
  font-family: var(--font-num);
  font-size: 9px;
  color: var(--muted);
  white-space: nowrap;
}

.skill-priority {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 3px;
  margin: 0 0 6px;
}

.skill-pill {
  display: inline-grid;
  place-items: center;
  min-width: 24px;
  height: 24px;
  padding: 0 5px;
  border-radius: 7px;
  border: 1px solid color-mix(in srgb, var(--accent) 38%, var(--line));
  background-color: color-mix(in srgb, var(--accent) 10%, var(--surface-strong));
  font-family: var(--font-num);
  font-size: 12px;
  font-weight: 700;
  color: var(--accent-ink);
}

.skill-arrow {
  flex: none;
  color: var(--muted);
}

.skill-levels {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 3px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.skill-level-chip {
  position: relative;
  display: grid;
  place-items: center;
  height: 24px;
  border-radius: 6px;
  border: 1px solid var(--line);
  background-color: color-mix(in srgb, var(--surface-strong) 70%, transparent);
}

.skill-level-chip[data-skill='Q'] {
  border-color: color-mix(in srgb, #e05263 44%, var(--line));
  background-color: color-mix(in srgb, #e05263 12%, var(--surface-strong));
}

.skill-level-chip[data-skill='W'] {
  border-color: color-mix(in srgb, #7c8cf8 44%, var(--line));
  background-color: color-mix(in srgb, #7c8cf8 12%, var(--surface-strong));
}

.skill-level-chip[data-skill='E'] {
  border-color: color-mix(in srgb, #4ec97b 44%, var(--line));
  background-color: color-mix(in srgb, #4ec97b 12%, var(--surface-strong));
}

.skill-level-chip[data-skill='R'] {
  border-color: color-mix(in srgb, #c8aa6e 55%, var(--line));
  background-color: color-mix(in srgb, #c8aa6e 16%, var(--surface-strong));
}

.skill-level-key {
  font-family: var(--font-num);
  font-size: 11px;
  font-weight: 700;
  color: var(--ink);
  line-height: 1;
}

.skill-level-num {
  position: absolute;
  right: 3px;
  bottom: 1px;
  font-family: var(--font-num);
  font-size: 7.5px;
  line-height: 1;
  color: var(--muted);
}

@media (max-width: 1080px) {
  .runes-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .quick-panel {
    order: 1;
  }

  .runes-main {
    order: 2;
  }

  .build-preview {
    order: 3;
  }

  .quick-list {
    flex-direction: row;
    flex-wrap: wrap;
  }

  .quick-item {
    width: auto;
    padding-right: 10px;
  }
}
</style>
