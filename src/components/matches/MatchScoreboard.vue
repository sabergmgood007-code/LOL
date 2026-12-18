<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'

import AppIcon from '@/components/icons/AppIcon.vue'
import AugmentIcon from '@/components/aram/AugmentIcon.vue'
import PlayerNoteDialog from '@/components/notes/PlayerNoteDialog.vue'
import {
  championSquareUrl,
  handleImageError,
  itemIconFallbackUrl,
  itemIconUrl,
  spellIconFallbackUrlById,
  spellIconUrlById,
  spellKeyById,
} from '@/lib/assets'
import { FALLBACK_CHAMPIONS, itemName } from '@/lib/demo'
import {
  computeMvpBadges,
  normalizeAugments,
  normalizeItems,
  participantDisplayName,
  type MatchBadge,
} from '@/lib/matches'
import { formatNoteAlert, noteSentiment, type NoteSentiment } from '@/lib/notes'
import { useAramStore } from '@/stores/aram'
import { useAssetsStore } from '@/stores/assets'
import { useNotesStore } from '@/stores/notes'
import type {
  AugmentRecord,
  MatchDetail,
  MatchParticipantDetail,
  MatchTeamDetail,
  PlayerNote,
} from '@/types/ipc'

const {
  detail = null,
  loading = false,
  error = null,
  viewedPuuid = null,
  viewedName = '',
  viewedTeamId = 0,
  viewedChampionId = 0,
  ddragonVersion = undefined,
} = defineProps<{
  detail?: MatchDetail | null
  loading?: boolean
  error?: string | null
  /** 当前查看玩家的 PUUID（优先用于高亮「当前」行） */
  viewedPuuid?: string | null
  /** 当前查看玩家的展示名（PUUID 缺失时的兜底匹配） */
  viewedName?: string
  viewedTeamId?: number
  viewedChampionId?: number
  ddragonVersion?: string | null
}>()

const emit = defineEmits<{
  retry: []
  inspect: [puuid: string | null]
}>()

const assetsStore = useAssetsStore()
const notesStore = useNotesStore()
const aramStore = useAramStore()

onMounted(() => {
  void notesStore.ensureLoaded()
})

// 10 人详情里有人携带海克斯强化符文时，按需加载词典并展示图标
watch(
  () => detail?.participants.some((participant) => (participant.augments?.length ?? 0) > 0) ?? false,
  (hasAugments) => {
    if (hasAugments) void aramStore.ensureAugmentsLoaded()
  },
  { immediate: true },
)

function participantAugments(participant: MatchParticipantDetail): AugmentRecord[] {
  const records: AugmentRecord[] = []
  for (const id of normalizeAugments(participant.augments)) {
    const augment = aramStore.augmentById.get(id)
    if (augment) records.push(augment)
  }
  return records
}

const noteTarget = ref<{ puuid: string; name: string; note: PlayerNote | null } | null>(null)

function openNote(row: ScoreboardRow) {
  if (!row.participant.puuid) return
  noteTarget.value = {
    puuid: row.participant.puuid,
    name: row.displayName,
    note: row.note,
  }
}

function championInfo(championId: number): { alias: string; name: string } {
  const found =
    assetsStore.findChampionById(championId) ??
    FALLBACK_CHAMPIONS.find((champion) => champion.id === championId)
  return found ? { alias: found.alias, name: found.name } : { alias: '', name: `英雄 #${championId}` }
}

function spellSrc(spellId: number): string {
  return spellIconUrlById(spellId, ddragonVersion)
}

function spellTitle(spellId: number): string {
  return spellKeyById(spellId) ?? '召唤师技能'
}

function itemSrc(itemId: number): string {
  return itemIconUrl(itemId, ddragonVersion)
}

function goldText(value: number): string {
  return `${(value / 1000).toFixed(1)}k`
}

function damageText(value: number): string {
  return `${(value / 1000).toFixed(1)}k`
}

function isSelfParticipant(participant: MatchParticipantDetail): boolean {
  if (viewedPuuid && participant.puuid) return participant.puuid === viewedPuuid
  const name = viewedName.trim().toLowerCase()
  if (name && participantDisplayName(participant).toLowerCase() === name) return true
  if (viewedTeamId > 0 && viewedChampionId > 0) {
    return participant.teamId === viewedTeamId && participant.championId === viewedChampionId
  }
  return false
}

interface ScoreboardRow {
  participant: MatchParticipantDetail
  alias: string
  championName: string
  displayName: string
  badge: MatchBadge | null
  isSelf: boolean
  items: number[]
  damageSharePct: number
  killParticipation: number
  note: PlayerNote | null
  noteTone: NoteSentiment
  noteSummary: string
}

interface ScoreboardTeam {
  teamId: number
  tone: 'blue' | 'red' | 'neutral'
  name: string
  win: boolean
  kills: number
  deaths: number
  assists: number
  goldEarned: number
  towerKills: number
  dragonKills: number
  baronKills: number
  inhibitorKills: number
  rows: ScoreboardRow[]
}

const teamBlocks = computed<ScoreboardTeam[]>(() => {
  const current = detail
  if (!current) return []
  const badges = computeMvpBadges(current)
  const teamIds = Array.from(
    new Set([...current.teams.map((team) => team.teamId), ...current.participants.map((p) => p.teamId)]),
  )
  const orderOf = (id: number) => (id === 100 ? 0 : id === 200 ? 1 : 2) * 100_000 + id
  teamIds.sort((a, b) => orderOf(a) - orderOf(b))

  return teamIds.map((teamId) => {
    const team = current.teams.find((item) => item.teamId === teamId)
    const participants = current.participants.filter((p) => p.teamId === teamId)
    const sum = (pick: (participant: MatchParticipantDetail) => number) =>
      participants.reduce((total, participant) => total + pick(participant), 0)
    const effective: MatchTeamDetail = team ?? {
      teamId,
      win: participants[0]?.win ?? false,
      kills: sum((p) => p.kills),
      deaths: sum((p) => p.deaths),
      assists: sum((p) => p.assists),
      goldEarned: sum((p) => p.goldEarned),
      totalDamageToChampions: sum((p) => p.damageDealtToChampions),
      towerKills: 0,
      dragonKills: 0,
      baronKills: 0,
      inhibitorKills: 0,
    }
    const tone: ScoreboardTeam['tone'] =
      teamId === 100 ? 'blue' : teamId === 200 ? 'red' : 'neutral'

    return {
      teamId,
      tone,
      name: teamId === 100 ? '蓝色方' : teamId === 200 ? '红色方' : `队伍 ${teamId}`,
      win: effective.win,
      kills: effective.kills,
      deaths: effective.deaths,
      assists: effective.assists,
      goldEarned: effective.goldEarned,
      towerKills: effective.towerKills,
      dragonKills: effective.dragonKills,
      baronKills: effective.baronKills,
      inhibitorKills: effective.inhibitorKills,
      rows: participants.map((participant) => {
        const info = championInfo(participant.championId)
        const note = participant.puuid ? notesStore.noteOf(participant.puuid) : null
        return {
          participant,
          alias: info.alias,
          championName: info.name,
          displayName: participantDisplayName(participant),
          badge: badges.badges[participant.participantId] ?? null,
          isSelf: isSelfParticipant(participant),
          items: normalizeItems(participant.items),
          damageSharePct: Math.min(100, Math.max(0, participant.damageShare)),
          killParticipation: Math.min(100, Math.max(0, participant.killParticipation)),
          note,
          noteTone: note ? noteSentiment(note.tag) : 'neutral',
          noteSummary: note ? formatNoteAlert(note) : '',
        }
      }),
    }
  })
})
</script>

<template>
  <section class="scoreboard" aria-label="十人蓝红对局面板">
    <div v-if="error && !detail" class="sb-state is-error" role="alert">
      <AppIcon name="alert" :size="16" />
      <span>读取对局详情失败：{{ error }}</span>
      <button type="button" class="sb-retry" @click="emit('retry')">重试</button>
    </div>

    <div v-else-if="loading && !detail" class="sb-state" role="status" aria-busy="true">
      <span class="sb-spinner" aria-hidden="true" />
      <span>正在读取 10 人详细数据…</span>
    </div>

    <template v-else-if="detail">
      <p v-if="error" class="sb-warn" role="status">
        <AppIcon name="info" :size="13" />
        <span>{{ error }}</span>
      </p>

      <div class="sb-teams">
        <section
          v-for="team in teamBlocks"
          :key="team.teamId"
          class="sb-team"
          :class="`is-${team.tone}`"
        >
          <header class="sb-team-head">
            <div class="sb-team-title">
              <span class="sb-team-name">{{ team.name }}</span>
              <span class="sb-team-result">{{ team.win ? '胜利' : '失败' }}</span>
              <span class="sb-team-kda">
                击杀 {{ team.kills }} · 死亡 {{ team.deaths }} · 助攻 {{ team.assists }}
              </span>
            </div>
            <div class="sb-team-meta">
              <span>经济 {{ goldText(team.goldEarned) }}</span>
              <span>推塔 {{ team.towerKills }}</span>
              <span>小龙 {{ team.dragonKills }}</span>
              <span>大龙 {{ team.baronKills }}</span>
            </div>
          </header>

          <ul class="sb-rows">
            <li
              v-for="row in team.rows"
              :key="row.participant.participantId"
              class="sb-row"
              :class="[{ 'is-self': row.isSelf }, `is-${team.tone}`]"
            >
              <span class="sb-champ">
                <span class="sb-avatar-wrap">
                  <img
                    v-if="row.alias"
                    class="sb-avatar"
                    :src="championSquareUrl(row.alias)"
                    :alt="row.championName"
                    width="30"
                    height="30"
                    loading="lazy"
                    @error="handleImageError($event)"
                  />
                  <span v-else class="sb-avatar sb-avatar-placeholder" aria-hidden="true">
                    <AppIcon name="helmet" :size="13" />
                  </span>
                  <span v-if="row.participant.champLevel > 0" class="sb-level">
                    {{ row.participant.champLevel }}
                  </span>
                </span>
                <span class="sb-spells">
                  <template
                    v-for="(spellId, index) in [
                      row.participant.spell1Id,
                      row.participant.spell2Id,
                    ]"
                    :key="index"
                  >
                    <img
                      v-if="spellSrc(spellId)"
                      :src="spellSrc(spellId)"
                      :data-fallback="spellIconFallbackUrlById(spellId)"
                      :alt="spellTitle(spellId)"
                      :title="spellTitle(spellId)"
                      width="13"
                      height="13"
                      loading="lazy"
                      @error="handleImageError($event)"
                    />
                    <span v-else class="sb-spell-empty" />
                  </template>
                </span>
              </span>

              <span class="sb-player">
                <button
                  type="button"
                  class="sb-name-button"
                  :class="{ 'is-self': row.isSelf }"
                  :disabled="row.isSelf"
                  :title="row.isSelf ? '当前查看的玩家' : `查看 ${row.displayName} 的战绩`"
                  @click="emit('inspect', row.participant.puuid)"
                >
                  <span class="sb-name-text">{{ row.displayName }}</span>
                </button>
                <span class="sb-badges">
                  <span v-if="row.isSelf" class="sb-self-tag">当前</span>
                  <span v-if="row.badge === 'MVP'" class="mvp-pill">MVP</span>
                  <span v-else-if="row.badge === 'SVP'" class="svp-pill">SVP</span>
                  <span
                    v-if="row.note"
                    class="sb-note-badge"
                    :class="`is-${row.noteTone}`"
                    :title="row.noteSummary"
                  >
                    <AppIcon
                      :name="
                        row.noteTone === 'danger'
                          ? 'alert'
                          : row.noteTone === 'positive'
                            ? 'check'
                            : 'user'
                      "
                      :size="9"
                    />
                    <span>{{ row.note.tag.trim() || '已备注' }}</span>
                  </span>
                  <button
                    v-if="row.participant.puuid"
                    type="button"
                    class="sb-note-button"
                    :class="{ 'is-marked': !!row.note }"
                    :title="row.note ? '编辑玩家备注' : '添加玩家备注'"
                    :aria-label="`${row.note ? '编辑' : '添加'} ${row.displayName} 的玩家备注`"
                    @click.stop="openNote(row)"
                  >
                    <AppIcon name="edit" :size="10" />
                    <span>{{ row.note ? '已标记' : '备注' }}</span>
                  </button>
                  <span
                    v-if="participantAugments(row.participant).length > 0"
                    class="sb-augments"
                    aria-label="本局海克斯强化符文"
                  >
                    <AugmentIcon
                      v-for="augment in participantAugments(row.participant)"
                      :key="augment.id"
                      :augment="augment"
                      :size="14"
                      :title="`海克斯 · ${augment.name}`"
                    />
                  </span>
                </span>
              </span>

              <span class="sb-kda">
                <span class="sb-kda-value">
                  {{ row.participant.kills }} / {{ row.participant.deaths }} /
                  {{ row.participant.assists }}
                </span>
                <span class="sb-kda-sub">参团 {{ row.killParticipation }}%</span>
              </span>

              <span class="sb-damage">
                <span class="sb-damage-head">
                  <span>{{ damageText(row.participant.damageDealtToChampions) }}</span>
                  <strong>{{ row.damageSharePct }}%</strong>
                </span>
                <span class="sb-damage-bar" aria-hidden="true">
                  <span class="sb-damage-fill" :style="{ width: `${row.damageSharePct}%` }" />
                </span>
              </span>

              <span class="sb-econ">
                <span>{{ goldText(row.participant.goldEarned) }} 金币</span>
                <span>{{ row.participant.cs }} 刀 · {{ row.participant.visionScore }} 视野</span>
              </span>

              <span class="sb-items" aria-label="装备">
                <span
                  v-for="(itemId, index) in row.items"
                  :key="index"
                  class="sb-item"
                  :class="{ 'is-trinket': index === 6, 'is-empty': !itemId }"
                  :title="itemId ? itemName(itemId) : '空装备格'"
                >
                  <img
                    v-if="itemId"
                    :src="itemSrc(itemId)"
                    :data-fallback="itemIconFallbackUrl(itemId)"
                    :alt="itemName(itemId)"
                    width="17"
                    height="17"
                    loading="lazy"
                    @error="handleImageError($event)"
                  />
                </span>
              </span>
            </li>
          </ul>
        </section>
      </div>

      <p class="sb-hint">
        <AppIcon name="info" :size="12" />
        <span>
          点击其他召唤师名可直接查看对方战绩；点击「备注」标记避坑或大腿，下次遇到会自动高亮提醒。
        </span>
      </p>
    </template>

    <PlayerNoteDialog
      :open="!!noteTarget"
      :puuid="noteTarget?.puuid ?? ''"
      :player-name="noteTarget?.name ?? ''"
      :initial-note="noteTarget?.note ?? null"
      @close="noteTarget = null"
    />
  </section>
</template>

<style scoped>
.scoreboard {
  min-width: 0;
}

.sb-state {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 18px 14px;
  border-radius: 12px;
  border: 1px solid var(--line);
  background-color: color-mix(in srgb, var(--surface-strong) 55%, transparent);
  font-size: 12px;
  color: var(--muted);
}

.sb-state.is-error {
  border-color: color-mix(in srgb, var(--danger) 30%, transparent);
  background-color: color-mix(in srgb, var(--danger) 8%, transparent);
  color: var(--ink);
}

.sb-state.is-error > svg {
  flex: none;
  color: var(--danger);
}

.sb-retry {
  flex: none;
  padding: 3px 10px;
  border-radius: 8px;
  border: 1px solid color-mix(in srgb, var(--danger) 34%, transparent);
  background-color: var(--surface-strong);
  font-size: 12px;
  color: var(--ink);
  cursor: pointer;
}

.sb-spinner {
  width: 14px;
  height: 14px;
  border-radius: 50%;
  border: 2px solid color-mix(in srgb, var(--muted) 28%, transparent);
  border-top-color: var(--accent);
  animation: sb-spin 0.8s linear infinite;
}

@keyframes sb-spin {
  to {
    transform: rotate(360deg);
  }
}

.sb-warn {
  display: flex;
  align-items: center;
  gap: 5px;
  margin: 0 0 6px;
  padding: 6px 10px;
  border-radius: 8px;
  border: 1px solid color-mix(in srgb, var(--warn) 34%, transparent);
  background-color: color-mix(in srgb, var(--warn) 10%, transparent);
  font-size: 11px;
  color: var(--warn);
}

.sb-teams {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.sb-team {
  --sb-team: var(--muted);
  --sb-team-soft: color-mix(in srgb, var(--muted) 12%, transparent);
  border-radius: 12px;
  border: 1px solid var(--line);
  background-color: color-mix(in srgb, var(--surface-strong) 58%, transparent);
  overflow: hidden;
}

.sb-team.is-blue {
  --sb-team: var(--team-blue);
  --sb-team-soft: var(--team-blue-soft);
}

.sb-team.is-red {
  --sb-team: var(--team-red);
  --sb-team-soft: var(--team-red-soft);
}

.sb-team-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 3px 10px;
  padding: 6px 10px;
  color: #ffffff;
  background: linear-gradient(
    135deg,
    var(--sb-team),
    color-mix(in srgb, var(--sb-team) 78%, #000000)
  );
}

.sb-team-title {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 7px;
  min-width: 0;
}

.sb-team-name {
  font-size: 12.5px;
  font-weight: 700;
  letter-spacing: 0.03em;
}

.sb-team-result {
  padding: 0 6px;
  border-radius: 999px;
  background-color: rgb(255 255 255 / 0.22);
  font-size: 10px;
  font-weight: 600;
  line-height: 1.65;
  white-space: nowrap;
}

.sb-team-kda,
.sb-team-meta {
  font-size: 10px;
  line-height: 1.5;
  white-space: nowrap;
}

.sb-team-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 8px;
  opacity: 0.95;
}

.sb-rows {
  display: flex;
  flex-direction: column;
  margin: 0;
  padding: 0;
  list-style: none;
}

.sb-row {
  display: grid;
  grid-template-columns: 46px minmax(74px, 1.1fr) auto minmax(66px, 0.85fr) auto auto;
  align-items: center;
  gap: 6px;
  padding: 5px 8px;
}

.sb-row + .sb-row {
  border-top: 1px solid var(--line);
}

.sb-row.is-self {
  background-color: color-mix(in srgb, var(--sb-team) 10%, transparent);
  box-shadow: inset 2px 0 0 var(--sb-team);
}

.sb-champ {
  display: flex;
  align-items: center;
  gap: 3px;
  min-width: 0;
}

.sb-avatar-wrap {
  position: relative;
  flex: none;
  width: 30px;
  height: 30px;
}

.sb-avatar {
  display: block;
  width: 30px;
  height: 30px;
  border-radius: 50%;
  border: 1.5px solid var(--sb-team);
  background-color: var(--surface-strong);
  object-fit: cover;
}

.sb-avatar-placeholder {
  display: grid;
  place-items: center;
  color: var(--muted);
}

.sb-level {
  position: absolute;
  right: -3px;
  bottom: -3px;
  min-width: 15px;
  height: 14px;
  padding: 0 2px;
  border-radius: 999px;
  border: 1px solid var(--surface-strong);
  background-color: var(--ink);
  font-family: var(--font-num);
  font-size: 9px;
  font-weight: 600;
  line-height: 12px;
  text-align: center;
  color: var(--surface-strong);
}

.sb-spells {
  display: flex;
  flex-direction: column;
  gap: 1px;
  flex: none;
}

.sb-spells img,
.sb-spell-empty {
  display: block;
  width: 13px;
  height: 13px;
  border-radius: 3px;
  border: 1px solid var(--line);
  background-color: var(--surface-strong);
  object-fit: cover;
}

.sb-spell-empty {
  border-style: dashed;
}

.sb-player {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 1px;
  min-width: 0;
}

.sb-name-button {
  max-width: 100%;
  padding: 0;
  border: 0;
  background: transparent;
  font: inherit;
  font-size: 11px;
  font-weight: 500;
  line-height: 1.4;
  text-align: left;
  color: var(--ink);
  cursor: pointer;
}

.sb-name-button:hover:not(:disabled) {
  color: var(--accent-ink);
  text-decoration: underline;
}

.sb-name-button.is-self {
  font-weight: 600;
  cursor: default;
}

.sb-name-text {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sb-badges {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 3px;
  min-height: 15px;
}

.sb-self-tag,
.mvp-pill,
.svp-pill {
  padding: 0 5px;
  border-radius: 999px;
  font-size: 9px;
  font-weight: 600;
  line-height: 1.6;
  white-space: nowrap;
}

.sb-self-tag {
  border: 1px solid color-mix(in srgb, var(--sb-team) 36%, transparent);
  background-color: var(--sb-team-soft);
  color: var(--ink);
}

.sb-augments {
  display: inline-flex;
  align-items: center;
  gap: 2px;
}

.mvp-pill {
  border: 1px solid color-mix(in srgb, var(--warn) 32%, transparent);
  background-color: var(--gold-soft);
  color: var(--warn);
}

.svp-pill {
  border: 1px solid color-mix(in srgb, var(--info) 34%, transparent);
  background-color: color-mix(in srgb, var(--info) 12%, transparent);
  color: var(--info);
}

.sb-note-badge {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  max-width: 96px;
  padding: 0 5px;
  border-radius: 999px;
  border: 1px solid var(--line);
  font-size: 9px;
  font-weight: 600;
  line-height: 1.65;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.sb-note-badge > span {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}

.sb-note-badge > svg {
  flex: none;
}

.sb-note-badge.is-danger {
  border-color: color-mix(in srgb, var(--danger) 42%, transparent);
  background-color: color-mix(in srgb, var(--danger) 12%, transparent);
  color: var(--danger);
}

.sb-note-badge.is-positive {
  border-color: color-mix(in srgb, var(--success) 42%, transparent);
  background-color: color-mix(in srgb, var(--success) 12%, transparent);
  color: var(--success);
}

.sb-note-badge.is-neutral {
  border-color: color-mix(in srgb, var(--info) 36%, transparent);
  background-color: color-mix(in srgb, var(--info) 10%, transparent);
  color: var(--info);
}

.sb-note-button {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  flex: none;
  padding: 0 5px;
  border-radius: 999px;
  border: 1px solid var(--line);
  background-color: transparent;
  font: inherit;
  font-size: 9px;
  font-weight: 500;
  line-height: 1.6;
  color: var(--muted);
  white-space: nowrap;
  cursor: pointer;
  transition:
    border-color 150ms ease,
    background-color 150ms ease,
    color 150ms ease;
}

.sb-note-button:hover {
  border-color: var(--accent);
  background-color: color-mix(in srgb, var(--accent) 8%, transparent);
  color: var(--accent-ink);
}

.sb-note-button.is-marked {
  border-color: color-mix(in srgb, var(--accent) 36%, var(--line));
  background-color: color-mix(in srgb, var(--accent) 10%, transparent);
  color: var(--accent-ink);
  font-weight: 600;
}

.sb-kda {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  white-space: nowrap;
}

.sb-kda-value {
  font-family: var(--font-num);
  font-size: 11px;
  font-weight: 600;
  line-height: 1.3;
  color: var(--ink);
  font-variant-numeric: tabular-nums;
}

.sb-kda-sub {
  font-size: 9.5px;
  color: var(--muted);
}

.sb-damage {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.sb-damage-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 4px;
  font-family: var(--font-num);
  font-size: 10px;
  line-height: 1.2;
  color: var(--muted);
  white-space: nowrap;
}

.sb-damage-head strong {
  font-weight: 600;
  color: var(--ink);
}

.sb-damage-bar {
  display: block;
  height: 5px;
  border-radius: 999px;
  background-color: color-mix(in srgb, var(--muted) 16%, transparent);
  overflow: hidden;
}

.sb-damage-fill {
  display: block;
  height: 100%;
  border-radius: inherit;
  background-color: var(--sb-team);
  transition: width 260ms ease;
}

.sb-econ {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  font-family: var(--font-num);
  font-size: 9.5px;
  line-height: 1.35;
  color: var(--muted);
  white-space: nowrap;
}

.sb-items {
  display: grid;
  grid-template-columns: repeat(4, 17px);
  gap: 2px;
}

.sb-item {
  display: grid;
  place-items: center;
  width: 17px;
  height: 17px;
  border-radius: 4px;
  border: 1px solid var(--line);
  background-color: var(--surface-strong);
  overflow: hidden;
}

.sb-item.is-trinket {
  border-color: color-mix(in srgb, var(--accent) 32%, var(--line));
}

.sb-item.is-empty {
  border-style: dashed;
  background-color: color-mix(in srgb, var(--bg) 65%, transparent);
}

.sb-item img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.sb-hint {
  display: flex;
  align-items: flex-start;
  gap: 4px;
  margin: 7px 2px 0;
  font-size: 10.5px;
  line-height: 1.5;
  color: var(--muted);
}

.sb-hint > svg {
  flex: none;
  margin-top: 2px;
}

@media (max-width: 900px) {
  .sb-row {
    grid-template-columns: 46px minmax(70px, 1fr) auto minmax(60px, 0.8fr) auto;
  }

  .sb-items {
    display: none;
  }
}
</style>
