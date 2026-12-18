<script setup lang="ts">
import { computed } from 'vue'
import { storeToRefs } from 'pinia'

import AppIcon from '@/components/icons/AppIcon.vue'
import PageHeader from '@/components/layout/PageHeader.vue'
import { useLiveSnapshot } from '@/composables/useLiveSnapshot'
import { championSquareUrl } from '@/lib/assets'
import { useClientStore } from '@/stores/client'
import type { Side, TeamSnapshot } from '@/types/ipc'

const { snapshot, error, loading, inGame, refresh } = useLiveSnapshot()
const clientStore = useClientStore()
const { phaseText } = storeToRefs(clientStore)

type TeamStatKey =
  'kills' | 'towerKills' | 'dragonKills' | 'baronKills' | 'riftHeraldKills' | 'inhibitorKills'

const TEAM_STATS: ReadonlyArray<{ key: TeamStatKey; label: string }> = [
  { key: 'kills', label: '击杀' },
  { key: 'towerKills', label: '推塔' },
  { key: 'dragonKills', label: '小龙' },
  { key: 'baronKills', label: '大龙' },
  { key: 'riftHeraldKills', label: '先锋' },
  { key: 'inhibitorKills', label: '水晶' },
]

function sideLabel(side: Side): string {
  return side === 'blue' ? '蓝方' : '红方'
}

const teams = computed<TeamSnapshot[]>(() => snapshot.value?.teams ?? [])

/** 蓝方在前、红方在后；空数据时不渲染分组 */
const playerGroups = computed(() => {
  const players = snapshot.value?.players ?? []
  return (['blue', 'red'] as const).map((side) => ({
    side,
    label: sideLabel(side),
    players: players.filter((player) => player.side === side),
  }))
})

/** 秒数格式化成 `分:秒`，超过一小时再加小时段 */
function formatGameTime(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds))
  const hours = Math.floor(safe / 3600)
  const minutes = Math.floor((safe % 3600) / 60)
  const seconds = safe % 60
  const tail = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
  return hours > 0 ? `${hours}:${tail}` : `${minutes}:${String(seconds).padStart(2, '0')}`
}
</script>

<template>
  <div class="live">
    <PageHeader
      eyebrow="局内"
      title="局内对位"
      description="对局进行中每 5 秒自动读取一次双方数据；离开对局后停止刷新。"
    />

    <!-- 不在对局中 -->
    <section v-if="!inGame" class="panel live-state" role="status">
      <span class="live-state-icon">
        <AppIcon name="crosshair" :size="22" />
      </span>
      <div class="live-state-body">
        <h2 class="live-state-title">当前不在对局中</h2>
        <p class="live-state-text">
          客户端当前阶段：<strong>{{ phaseText }}</strong
          >。进入对局后，这里会自动开始读取实时数据，不需要手动刷新。
        </p>
      </div>
    </section>

    <template v-else>
      <!-- 有旧快照时出错：保留上一帧，仅在顶部提示 -->
      <p v-if="error && snapshot" class="live-alert" role="alert">
        <AppIcon name="alert" :size="16" />
        <span>局内数据刷新失败：{{ error.message }}（{{ error.code }}）</span>
        <button type="button" class="live-alert-retry" :disabled="loading" @click="refresh">
          重试
        </button>
      </p>

      <!-- 首次加载 -->
      <section v-if="!snapshot && loading" class="panel live-state" aria-busy="true" role="status">
        <span class="live-state-icon is-spinning">
          <AppIcon name="refresh" :size="22" />
        </span>
        <div class="live-state-body">
          <h2 class="live-state-title">正在读取局内数据…</h2>
          <p class="live-state-text">对局刚开始时 Live Client 接口可能稍晚就绪，会自动重试。</p>
        </div>
      </section>

      <!-- 首次加载失败且没有可用快照 -->
      <section v-else-if="!snapshot && error" class="panel live-state is-error" role="alert">
        <span class="live-state-icon">
          <AppIcon name="alert" :size="22" />
        </span>
        <div class="live-state-body">
          <h2 class="live-state-title">读取局内数据失败</h2>
          <p class="live-state-text">{{ error.message }}（{{ error.code }}）</p>
        </div>
        <button type="button" class="live-action" :disabled="loading" @click="refresh">
          <AppIcon name="refresh" :size="15" />
          <span>{{ loading ? '正在重试…' : '重试' }}</span>
        </button>
      </section>

      <template v-else-if="snapshot">
        <!-- 对局信息 -->
        <section class="panel live-head" aria-label="对局信息">
          <div class="live-head-main">
            <p class="eyebrow">对局时间</p>
            <p class="live-clock">{{ formatGameTime(snapshot.gameTimeSecs) }}</p>
          </div>
          <div class="live-head-meta">
            <p class="live-mode">{{ snapshot.gameMode }} · {{ snapshot.mapName }}</p>
            <p class="live-sync"><span class="live-sync-dot" />每 5 秒自动刷新</p>
          </div>
          <button type="button" class="live-action" :disabled="loading" @click="refresh">
            <AppIcon name="refresh" :size="15" />
            <span>{{ loading ? '刷新中…' : '立即刷新' }}</span>
          </button>
        </section>

        <!-- 双方团队数据 -->
        <section class="live-teams" aria-label="双方团队数据">
          <article
            v-for="team in teams"
            :key="team.side"
            class="panel team-card"
            :class="`is-${team.side}`"
          >
            <h2 class="team-title">
              <span class="team-dot" />
              {{ sideLabel(team.side) }}
            </h2>
            <dl class="team-stats">
              <div v-for="stat in TEAM_STATS" :key="stat.key" class="team-stat">
                <dt>{{ stat.label }}</dt>
                <dd>{{ team[stat.key] }}</dd>
              </div>
            </dl>
          </article>
        </section>

        <!-- 双方玩家 -->
        <section class="live-players" aria-label="双方玩家数据">
          <article
            v-for="group in playerGroups"
            :key="group.side"
            class="panel player-panel"
            :class="`is-${group.side}`"
          >
            <h2 class="player-panel-title">
              <span class="team-dot" />
              {{ group.label }}
              <span class="player-panel-count">{{ group.players.length }} 人</span>
            </h2>
            <p v-if="group.players.length === 0" class="player-empty">暂无该方玩家数据</p>
            <ul v-else class="player-list">
              <li
                v-for="player in group.players"
                :key="`${player.side}-${player.summonerName}`"
                class="player-row"
                :class="{ 'is-dead': player.isDead }"
              >
                <img
                  class="player-champ"
                  :src="championSquareUrl(player.championName)"
                  :alt="player.championName"
                  width="36"
                  height="36"
                  loading="lazy"
                />
                <div class="player-id">
                  <span class="player-name">{{ player.summonerName }}</span>
                  <span class="player-champ-name">{{ player.championName }}</span>
                </div>
                <div class="player-kda">
                  <span class="player-kda-num">
                    {{ player.kills }} / {{ player.deaths }} / {{ player.assists }}
                  </span>
                  <span class="player-kda-ratio">KDA {{ player.kda.toFixed(2) }}</span>
                </div>
                <div class="player-misc">
                  <span>补刀 {{ player.creepScore }}</span>
                  <span>视野 {{ player.wardScore }}</span>
                </div>
                <span v-if="player.isDead" class="player-status is-dead">
                  {{ player.respawnsInSecs !== null ? `复活 ${player.respawnsInSecs}s` : '已阵亡' }}
                </span>
                <span v-else class="player-status is-alive">存活</span>
              </li>
            </ul>
          </article>
        </section>
      </template>
    </template>
  </div>
</template>

<style scoped>
.live-state {
  display: flex;
  align-items: flex-start;
  gap: 16px;
  padding: 24px;
}

.live-state.is-error .live-state-icon {
  color: var(--danger);
  background-color: color-mix(in srgb, var(--danger) 12%, transparent);
  border-color: color-mix(in srgb, var(--danger) 32%, transparent);
}

.live-state-icon {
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

.live-state-icon.is-spinning {
  animation: live-spin 1.2s linear infinite;
}

@keyframes live-spin {
  to {
    transform: rotate(360deg);
  }
}

.live-state-body {
  flex: 1;
  min-width: 0;
}

.live-state-title {
  margin: 0;
  font-size: 16px;
  font-weight: 600;
  color: var(--ink);
}

.live-state-text {
  margin: 4px 0 0;
  font-size: 13px;
  line-height: 1.7;
  color: var(--muted);
}

.live-state-text strong {
  font-weight: 500;
  color: var(--ink);
}

.live-alert {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0 0 16px;
  padding: 10px 14px;
  border-radius: 10px;
  border: 1px solid color-mix(in srgb, var(--danger) 35%, transparent);
  background-color: color-mix(in srgb, var(--danger) 10%, transparent);
  font-size: 13px;
  color: var(--ink);
}

.live-alert > svg {
  flex: none;
  color: var(--danger);
}

.live-alert > span {
  flex: 1;
  min-width: 0;
}

.live-alert-retry {
  flex: none;
  padding: 4px 12px;
  border-radius: 8px;
  border: 1px solid color-mix(in srgb, var(--danger) 35%, transparent);
  background-color: var(--surface-strong);
  font-size: 12px;
  color: var(--ink);
  cursor: pointer;
}

.live-alert-retry:disabled {
  cursor: not-allowed;
  opacity: 0.6;
}

.live-action {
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

.live-action:hover:not(:disabled) {
  border-color: var(--accent);
  color: var(--accent-ink);
}

.live-action:disabled {
  cursor: not-allowed;
  opacity: 0.6;
}

.live-state > .live-action {
  align-self: center;
}

.live-head {
  display: flex;
  align-items: center;
  gap: 20px;
  padding: 16px 20px;
  margin-bottom: 16px;
}

.live-head-main {
  min-width: 0;
}

.live-clock {
  margin: 2px 0 0;
  font-family: var(--font-num);
  font-size: 28px;
  font-weight: 600;
  line-height: 1.1;
  color: var(--ink);
  font-variant-numeric: tabular-nums;
}

.live-head-meta {
  flex: 1;
  min-width: 0;
  margin-left: auto;
  text-align: right;
}

.live-mode {
  margin: 0;
  font-size: 14px;
  font-weight: 500;
  color: var(--ink);
  overflow-wrap: anywhere;
}

.live-sync {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin: 2px 0 0;
  font-size: 12px;
  color: var(--muted);
}

.live-sync-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background-color: var(--success);
}

.live-teams {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
  gap: 16px;
  margin-bottom: 16px;
}

.team-card {
  padding: 16px 20px 18px;
  border-top: 2px solid var(--line);
}

.team-card.is-blue {
  border-top-color: var(--info);
}

.team-card.is-red {
  border-top-color: var(--danger);
}

.team-title,
.player-panel-title {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  font-size: 14px;
  font-weight: 600;
  color: var(--ink);
}

.team-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background-color: var(--track);
}

.is-blue .team-dot {
  background-color: var(--info);
}

.is-red .team-dot {
  background-color: var(--danger);
}

.team-stats {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px 16px;
  margin: 14px 0 0;
}

.team-stat dt {
  font-size: 12px;
  color: var(--muted);
}

.team-stat dd {
  margin: 2px 0 0;
  font-family: var(--font-num);
  font-size: 20px;
  font-weight: 600;
  line-height: 1.2;
  color: var(--ink);
}

.live-players {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(360px, 1fr));
  gap: 16px;
  align-items: start;
}

.player-panel {
  padding: 16px 16px 12px;
  min-width: 0;
}

.player-panel-title {
  padding: 0 4px 10px;
}

.player-panel-count {
  margin-left: auto;
  font-size: 12px;
  font-weight: 400;
  color: var(--muted);
}

.player-empty {
  margin: 4px 4px 8px;
  font-size: 13px;
  color: var(--muted);
}

.player-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.player-row {
  display: grid;
  grid-template-columns: 36px minmax(0, 1fr) auto auto auto;
  align-items: center;
  gap: 10px;
  padding: 8px 6px;
  border-radius: 10px;
  transition: background-color 150ms ease;
}

.player-row:hover {
  background-color: var(--surface-strong);
}

.player-row.is-dead .player-champ,
.player-row.is-dead .player-id,
.player-row.is-dead .player-kda,
.player-row.is-dead .player-misc {
  opacity: 0.55;
}

.player-champ {
  display: block;
  width: 36px;
  height: 36px;
  border-radius: 8px;
  border: 1px solid var(--line);
  background-color: var(--surface-strong);
  object-fit: cover;
}

.player-id {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.player-name {
  font-size: 13px;
  font-weight: 500;
  color: var(--ink);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.player-champ-name {
  font-size: 11px;
  color: var(--muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.player-kda {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  font-variant-numeric: tabular-nums;
}

.player-kda-num {
  font-family: var(--font-num);
  font-size: 13px;
  font-weight: 500;
  color: var(--ink);
}

.player-kda-ratio {
  font-size: 11px;
  color: var(--muted);
}

.player-misc {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  font-family: var(--font-num);
  font-size: 11px;
  line-height: 1.5;
  color: var(--muted);
  white-space: nowrap;
}

.player-status {
  justify-self: end;
  min-width: 4.2em;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 11px;
  text-align: center;
  white-space: nowrap;
}

.player-status.is-alive {
  color: var(--success);
  background-color: color-mix(in srgb, var(--success) 12%, transparent);
}

.player-status.is-dead {
  color: var(--danger);
  background-color: color-mix(in srgb, var(--danger) 14%, transparent);
}

@media (max-width: 720px) {
  .live-head {
    flex-wrap: wrap;
  }

  .live-head-meta {
    text-align: left;
  }

  .live-players {
    grid-template-columns: minmax(0, 1fr);
  }

  .player-row {
    grid-template-columns: 36px minmax(0, 1fr) auto;
  }

  .player-misc {
    display: none;
  }
}
</style>
