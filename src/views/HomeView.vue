<script setup lang="ts">
import { computed } from 'vue'
import { storeToRefs } from 'pinia'

import ClientStatusPanel from '@/components/home/ClientStatusPanel.vue'
import MascotStage from '@/components/home/MascotStage.vue'
import PhaseTrack from '@/components/home/PhaseTrack.vue'
import AppIcon from '@/components/icons/AppIcon.vue'
import PageHeader from '@/components/layout/PageHeader.vue'
import { profileIconUrl } from '@/lib/assets'
import { NAV_ITEMS } from '@/lib/navigation'
import { rankLabel, summonerDisplayName } from '@/lib/phase'
import { useClientStore } from '@/stores/client'

const clientStore = useClientStore()
const { status, phaseText, summoner, soloRank, isConnected, stage, mood, mascotText, error } =
  storeToRefs(clientStore)

const summonerName = computed(() =>
  summoner.value ? summonerDisplayName(summoner.value) : '等待连接',
)
const summonerLevel = computed(() => summoner.value?.summonerLevel ?? 0)
const rankText = computed(() => rankLabel(soloRank.value))
const avatarUrl = computed(() => (summoner.value ? profileIconUrl(summoner.value) : ''))

// 首页不再重复导航到首页本身
const shortcuts = NAV_ITEMS.filter((item) => item.to !== '/')

const SHORTCUT_HINTS: Record<string, string> = {
  '/matches': '近期战绩与能力雷达',
  '/live': '对局中的实时数据',
  '/automation': '自动接受与更多设置',
}
</script>

<template>
  <div class="home">
    <PageHeader
      eyebrow="概览"
      title="欢迎回来"
      description="峡谷伴侣会跟着客户端的状态自动更新这里的一切，不需要手动刷新。"
    />

    <div class="home-grid">
      <MascotStage :mood="mood" :message="mascotText" />

      <div class="home-column">
        <ClientStatusPanel
          :status="status"
          :phase-text="phaseText"
          :summoner-name="summonerName"
          :summoner-level="summonerLevel"
          :rank-text="rankText"
          :avatar-url="avatarUrl"
          :error="error"
          @refresh="clientStore.refresh"
        />

        <section class="panel home-track" aria-label="对局进度">
          <div class="home-track-head">
            <p class="eyebrow">对局进度</p>
            <span class="home-track-phase">{{ phaseText }}</span>
          </div>
          <PhaseTrack :stage="stage" :active="isConnected" />
        </section>

        <nav class="home-links" aria-label="快捷入口">
          <RouterLink
            v-for="item in shortcuts"
            :key="item.to"
            :to="item.to"
            class="home-link panel"
          >
            <span class="home-link-icon">
              <AppIcon :name="item.icon" />
            </span>
            <span class="home-link-body">
              <span class="home-link-label">{{ item.label }}</span>
              <span class="home-link-desc">{{ SHORTCUT_HINTS[item.to] ?? '' }}</span>
            </span>
          </RouterLink>
        </nav>
      </div>
    </div>
  </div>
</template>

<style scoped>
.home-grid {
  display: grid;
  grid-template-columns: minmax(240px, 300px) minmax(0, 1fr);
  gap: 20px;
  align-items: stretch;
}

.home-column {
  display: flex;
  flex-direction: column;
  gap: 20px;
  min-width: 0;
}

.home-track {
  padding: 18px 20px 22px;
}

.home-track-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 18px;
}

.home-track-head .eyebrow {
  margin: 0;
}

.home-track-phase {
  font-size: 13px;
  color: var(--ink);
}

.home-links {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
  gap: 12px;
}

.home-link {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 14px 16px;
  color: var(--ink);
  text-decoration: none;
  transition:
    border-color 150ms ease,
    transform 150ms cubic-bezier(0.2, 0, 0, 1);
}

.home-link:hover {
  border-color: var(--accent);
  transform: translateY(-1px);
}

.home-link-icon {
  display: grid;
  place-items: center;
  flex: none;
  width: 34px;
  height: 34px;
  border-radius: 10px;
  background-color: var(--surface-strong);
  border: 1px solid var(--line);
  color: var(--accent-ink);
}

.home-link-body {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.home-link-label {
  font-size: 14px;
  font-weight: 500;
}

.home-link-desc {
  font-size: 12px;
  color: var(--muted);
}

/* 窗口窄时角色舞台收窄，不把右侧内容挤成一条 */
@media (max-width: 860px) {
  .home-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
