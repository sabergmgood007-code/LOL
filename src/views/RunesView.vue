<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { storeToRefs } from 'pinia'

import AppIcon from '@/components/icons/AppIcon.vue'
import PageHeader from '@/components/layout/PageHeader.vue'
import RuneConfigurator from '@/components/runes/RuneConfigurator.vue'
import {
  championSquareUrl,
  handleImageError,
  itemIconFallbackUrl,
  itemIconUrl,
  spellIconUrl,
} from '@/lib/assets'
import { FALLBACK_CHAMPIONS, itemName, localChampionName, spellName } from '@/lib/demo'
import { getRuneBuild } from '@/lib/runes'
import { useAssetsStore } from '@/stores/assets'
import type { ChampionRecord } from '@/types/ipc'

const route = useRoute()
const router = useRouter()

const assetsStore = useAssetsStore()
const { champions, championVersion } = storeToRefs(assetsStore)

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

const selectedName = computed(() => {
  const target = selectedAlias.value.toLowerCase()
  const found =
    champions.value.find((champion) => champion.alias.toLowerCase() === target) ??
    FALLBACK_CHAMPIONS.find((champion) => champion.alias.toLowerCase() === target)
  return found?.name ?? localChampionName(selectedAlias.value)
})

const proBuild = getRuneBuild('pro')
const buildStages = [
  { title: '对线期', items: proBuild.items.slice(0, 2) },
  { title: '中期成型', items: proBuild.items.slice(2, 4) },
  { title: '后期补强', items: proBuild.items.slice(4, 6) },
]
</script>

<template>
  <div class="runes">
    <PageHeader
      eyebrow="符文配置"
      title="符文配置"
      description="选择英雄并切换流派，可自由调整符文与 3 排属性碎片；一键写入游戏客户端符文页，进入选人时自动联动本局英雄。"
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
        <RuneConfigurator v-model:champion-alias="selectedAlias" />
      </div>

      <!-- 右侧出装路线预览 -->
      <aside class="panel build-preview" aria-label="出装路线预览">
        <header class="preview-head">
          <h2 class="preview-title">出装路线预览</h2>
          <span class="sample-badge">示例出装</span>
        </header>
        <p class="preview-sub">
          以「{{ selectedName }} · 职业选手推荐」为例。真实出装会随版本与对局变化，当前仅作预览。
        </p>

        <ol class="build-stages">
          <li v-for="stage in buildStages" :key="stage.title" class="build-stage">
            <span class="stage-title">{{ stage.title }}</span>
            <span class="stage-items">
              <span
                v-for="itemId in stage.items"
                :key="itemId"
                class="stage-item"
                :title="itemName(itemId)"
              >
                <img
                  :src="itemIconUrl(itemId, championVersion)"
                  :data-fallback="itemIconFallbackUrl(itemId)"
                  :alt="itemName(itemId)"
                  width="30"
                  height="30"
                  loading="lazy"
                  @error="handleImageError($event)"
                />
              </span>
            </span>
          </li>
        </ol>

        <div class="preview-spells">
          <span class="preview-label">召唤师技能</span>
          <span class="preview-spell-pair">
            <img
              v-for="key in proBuild.spells"
              :key="key"
              :src="spellIconUrl(key)"
              :alt="spellName(key)"
              :title="spellName(key)"
              width="30"
              height="30"
              loading="lazy"
              @error="handleImageError($event)"
            />
          </span>
        </div>

        <p class="preview-note">{{ proBuild.itemNote }}</p>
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
  grid-template-columns: 176px minmax(0, 1fr) 226px;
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
  gap: 8px;
  width: 100%;
  padding: 5px 6px;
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

/* —— 出装路线预览 —— */

.build-preview {
  padding: 14px 14px 16px;
  min-width: 0;
}

.preview-head {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 6px;
}

.preview-title {
  margin: 0;
  font-size: 14px;
  font-weight: 600;
  color: var(--ink);
}

.sample-badge {
  margin-left: auto;
  padding: 1px 7px;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--warn) 34%, transparent);
  background-color: color-mix(in srgb, var(--warn) 10%, transparent);
  font-size: 10px;
  font-weight: 500;
  line-height: 1.6;
  color: var(--warn);
  white-space: nowrap;
}

.preview-sub {
  margin: 0 0 10px;
  font-size: 11px;
  line-height: 1.6;
  color: var(--muted);
}

.build-stages {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.build-stage {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 7px 9px;
  border-radius: 10px;
  background-color: color-mix(in srgb, var(--bg) 55%, transparent);
  border: 1px solid var(--line);
}

.stage-title {
  font-size: 12px;
  font-weight: 500;
  color: var(--ink);
  white-space: nowrap;
}

.stage-items {
  display: flex;
  gap: 4px;
}

.stage-item {
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  border-radius: 7px;
  border: 1px solid var(--line);
  background-color: var(--surface-strong);
  overflow: hidden;
}

.stage-item img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.preview-spells {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-top: 10px;
  padding-top: 10px;
  border-top: 1px solid var(--line);
}

.preview-label {
  font-size: 12px;
  font-weight: 500;
  color: var(--ink);
}

.preview-spell-pair {
  display: flex;
  gap: 4px;
}

.preview-spell-pair img {
  border-radius: 7px;
  border: 1px solid var(--line);
  background-color: var(--surface-strong);
  object-fit: cover;
}

.preview-note {
  margin: 10px 0 0;
  font-size: 11px;
  line-height: 1.6;
  color: var(--muted);
}

@media (max-width: 1040px) {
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
