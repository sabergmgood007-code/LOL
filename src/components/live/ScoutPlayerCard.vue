<script setup lang="ts">
import { computed } from 'vue'

import AppIcon from '@/components/icons/AppIcon.vue'
import { championSquareUrl, handleImageError } from '@/lib/assets'
import type { BoardPlayer } from '@/lib/scouting'

const { player, selected = false } = defineProps<{
  player: BoardPlayer
  selected?: boolean
}>()

const emit = defineEmits<{
  select: []
  inspect: []
  note: []
}>()

function recentTitle(results: readonly boolean[]): string {
  const wins = results.filter(Boolean).length
  return `近 ${results.length} 场：${wins} 胜 ${results.length - wins} 负`
}

function noteIcon(): 'alert' | 'check' | 'info' {
  if (player.noteView.tone === 'danger') return 'alert'
  if (player.noteView.tone === 'positive') return 'check'
  return 'info'
}

const playerMetaVisible = computed(
  () =>
    !!player.premadeGroup ||
    player.historyUnavailable ||
    player.styleTags.length > 0 ||
    !!player.live?.isDead,
)
</script>

<template>
  <div
    class="player-card panel"
    :class="{ 'is-selected': selected }"
    role="button"
    tabindex="0"
    :aria-pressed="selected"
    :aria-label="`选择 ${player.summonerName}（${player.championName}）的对位`"
    @click="emit('select')"
    @keydown.enter.prevent="emit('select')"
    @keydown.space.prevent="emit('select')"
  >
    <div class="player-top">
      <img
        class="player-avatar"
        :class="`is-${player.side}`"
        :src="championSquareUrl(player.championAlias)"
        :alt="player.championName"
        width="40"
        height="40"
        loading="lazy"
        @error="handleImageError($event)"
      />
      <div class="player-main">
        <div class="player-name-row">
          <span class="player-champion-name">{{ player.championName }}</span>
          <span class="player-tier" :class="`is-${player.tierTone}`">{{ player.scoreText }}</span>
        </div>

        <div class="player-summoner-row">
          <button
            type="button"
            class="player-summoner-link"
            :title="`查看 ${player.summonerName} 的战绩`"
            @click.stop="emit('inspect')"
          >
            {{ player.summonerName }}
          </button>
          <span v-if="player.isSelf" class="player-self-tag">自己</span>
          <button
            type="button"
            class="player-note-btn"
            :class="[
              player.noteView.note ? `is-marked is-${player.noteView.tone}` : '',
            ]"
            :title="player.noteView.note ? '编辑玩家备注' : '添加玩家备注'"
            :aria-label="`${player.noteView.note ? '编辑' : '添加'} ${player.summonerName} 的本地备注`"
            @click.stop="emit('note')"
          >
            <AppIcon name="edit" :size="10" />
          </button>
        </div>

        <div class="player-rank-row">
          <img
            v-if="player.rankEmblem"
            class="player-rank-emblem"
            :src="player.rankEmblem"
            :data-fallback="player.rankEmblemFallback"
            alt=""
            width="16"
            height="16"
            loading="lazy"
            @error="handleImageError($event)"
          />
          <span class="player-rank-short" :title="`当前段位：${player.rankShort}`">
            {{ player.rankShort }}
          </span>
          <span class="player-rank-sep" aria-hidden="true">·</span>
          <span class="player-winrate">
            {{ player.games > 0 ? `胜率 ${player.winRateText}` : '近期无样本' }}
          </span>
          <span
            v-if="player.recentResults.length > 0"
            class="recent-dots"
            role="img"
            :aria-label="recentTitle(player.recentResults)"
            :title="recentTitle(player.recentResults)"
          >
            <span
              v-for="(win, index) in player.recentResults"
              :key="index"
              class="recent-dot"
              :class="win ? 'is-win' : 'is-loss'"
            />
          </span>
        </div>
      </div>
    </div>

    <div v-if="playerMetaVisible" class="player-meta-row">
      <span
        v-if="player.premadeGroup"
        class="premade-badge"
        :class="`tone-${player.premadeTone}`"
        :title="`与队友 ${player.premadeGroup} 组开黑（近期同队场次）`"
      >
        开黑 {{ player.premadeGroup }} 组
      </span>
      <span v-if="player.historyUnavailable" class="player-unavailable">战绩未取到</span>
      <span
        v-for="tag in player.styleTags"
        :key="tag.kind"
        class="style-tag"
        :class="`is-${tag.kind}`"
      >
        {{ tag.label }}
      </span>
      <span v-if="player.live?.isDead" class="player-dead">
        阵亡{{ player.live.respawnsInSecs !== null ? ` ${player.live.respawnsInSecs}s` : '' }}
      </span>
    </div>

    <div class="player-kda-row">
      <template v-if="player.live">
        <span class="player-kda-value">
          {{ player.kills }} / {{ player.deaths }} / {{ player.assists }}
        </span>
        <span class="player-kda-sub">
          KDA {{ player.kda.toFixed(2) }} · 补刀 {{ player.creepScore }}
        </span>
      </template>
      <template v-else>
        <span class="player-kda-value is-recent">近期 KDA {{ player.kda.toFixed(2) }}</span>
        <span class="player-kda-sub">选人阶段 · 尚无局内数据</span>
      </template>
    </div>

    <div
      v-if="player.noteView.note"
      class="player-note-alert"
      :class="`is-${player.noteView.tone}`"
    >
      <AppIcon :name="noteIcon()" :size="11" class="player-note-icon" />
      <span class="player-note-text">{{ player.noteView.alertText }}</span>
      <button
        type="button"
        class="player-note-edit"
        :aria-label="`编辑 ${player.summonerName} 的本地备注`"
        @click.stop="emit('note')"
      >
        <AppIcon name="edit" :size="9" />
        <span>编辑</span>
      </button>
    </div>
  </div>
</template>

<style scoped>
.player-card {
  display: flex;
  flex-direction: column;
  gap: 7px;
  width: 100%;
  padding: 9px 10px;
  border-radius: 12px;
  text-align: left;
  font: inherit;
  color: var(--ink);
  cursor: pointer;
  transition:
    border-color 150ms ease,
    box-shadow 150ms ease;
}

.player-card:hover {
  border-color: color-mix(in srgb, var(--accent) 45%, var(--line));
}

.player-card:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 1px;
}

.player-card.is-selected {
  border-color: var(--accent);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--accent) 20%, transparent);
}

.player-top {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.player-avatar {
  flex: none;
  width: 40px;
  height: 40px;
  border-radius: 50%;
  border: 2px solid var(--line);
  background-color: var(--surface-strong);
  object-fit: cover;
}

.player-avatar.is-blue {
  border-color: var(--team-blue);
}

.player-avatar.is-red {
  border-color: var(--team-red);
}

.player-main {
  display: flex;
  flex-direction: column;
  gap: 2px;
  flex: 1;
  min-width: 0;
}

.player-name-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 3px 6px;
  min-width: 0;
}

.player-champion-name {
  font-size: 13px;
  font-weight: 600;
  line-height: 1.3;
  color: var(--ink);
}

.player-tier {
  flex: none;
  padding: 1px 7px;
  border-radius: 999px;
  border: 1px solid var(--line);
  background-color: color-mix(in srgb, var(--surface-strong) 90%, var(--muted));
  font-family: var(--font-num);
  font-size: 9.5px;
  font-weight: 700;
  line-height: 1.55;
  color: var(--muted);
  white-space: nowrap;
}

.player-tier.is-upper {
  border-color: color-mix(in srgb, var(--warn) 46%, transparent);
  background-color: color-mix(in srgb, var(--warn) 10%, var(--surface-strong));
  color: var(--warn);
}

.player-tier.is-middle {
  border-color: color-mix(in srgb, var(--info) 42%, transparent);
  background-color: color-mix(in srgb, var(--info) 8%, var(--surface-strong));
  color: var(--info);
}

.player-tier.is-lower {
  border-color: color-mix(in srgb, var(--danger) 40%, transparent);
  background-color: color-mix(in srgb, var(--danger) 8%, var(--surface-strong));
  color: var(--danger);
}

.player-summoner-row {
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
}

.player-summoner-link {
  max-width: 100%;
  padding: 0;
  border: none;
  background: transparent;
  font: inherit;
  font-size: 11px;
  font-weight: 500;
  color: var(--accent-ink);
  cursor: pointer;
  text-align: left;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.player-summoner-link:hover {
  text-decoration: underline;
  text-underline-offset: 2px;
}

.player-self-tag {
  flex: none;
  padding: 0 5px;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--accent) 35%, transparent);
  background-color: color-mix(in srgb, var(--accent) 12%, transparent);
  font-size: 9px;
  font-weight: 600;
  line-height: 1.55;
  color: var(--accent-ink);
}

.player-note-btn {
  display: grid;
  place-items: center;
  flex: none;
  width: 20px;
  height: 20px;
  padding: 0;
  border-radius: 6px;
  border: 1px solid var(--line);
  background-color: transparent;
  color: var(--muted);
  cursor: pointer;
  transition:
    border-color 150ms ease,
    color 150ms ease,
    background-color 150ms ease;
}

.player-note-btn:hover {
  border-color: var(--accent);
  color: var(--accent-ink);
}

.player-note-btn.is-marked {
  border-color: color-mix(in srgb, var(--info) 40%, var(--line));
  background-color: color-mix(in srgb, var(--info) 9%, transparent);
  color: var(--info);
}

.player-note-btn.is-marked.is-danger {
  border-color: color-mix(in srgb, var(--danger) 42%, var(--line));
  background-color: color-mix(in srgb, var(--danger) 9%, transparent);
  color: var(--danger);
}

.player-note-btn.is-marked.is-positive {
  border-color: color-mix(in srgb, var(--success) 42%, var(--line));
  background-color: color-mix(in srgb, var(--success) 9%, transparent);
  color: var(--success);
}

.player-rank-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px 5px;
  min-width: 0;
}

.player-rank-emblem {
  flex: none;
  width: 16px;
  height: 16px;
  object-fit: contain;
}

.player-rank-short {
  font-size: 10px;
  font-weight: 600;
  color: var(--ink);
  white-space: nowrap;
}

.player-rank-sep {
  font-size: 10px;
  color: var(--muted);
}

.player-winrate {
  font-size: 10px;
  color: var(--muted);
  white-space: nowrap;
}

.recent-dots {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  margin-left: auto;
}

.recent-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
}

.recent-dot.is-win {
  background-color: var(--success);
}

.recent-dot.is-loss {
  background-color: var(--danger);
}

.player-meta-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 3px 4px;
}

.premade-badge {
  padding: 1px 6px;
  border-radius: 999px;
  border: 1px solid var(--line);
  font-size: 9.5px;
  font-weight: 700;
  line-height: 1.55;
  white-space: nowrap;
}

.premade-badge.tone-0 {
  border-color: color-mix(in srgb, var(--accent) 48%, transparent);
  background-color: color-mix(in srgb, var(--accent) 8%, var(--surface-strong));
  color: var(--accent-ink);
}

.premade-badge.tone-1 {
  border-color: color-mix(in srgb, var(--info) 46%, transparent);
  background-color: color-mix(in srgb, var(--info) 7%, var(--surface-strong));
  color: var(--info);
}

.premade-badge.tone-2 {
  border-color: color-mix(in srgb, var(--warn) 50%, transparent);
  background-color: color-mix(in srgb, var(--warn) 7%, var(--surface-strong));
  color: var(--warn);
}

.premade-badge.tone-3 {
  border-color: color-mix(in srgb, var(--success) 46%, transparent);
  background-color: color-mix(in srgb, var(--success) 7%, var(--surface-strong));
  color: var(--success);
}

.style-tag {
  padding: 1px 6px;
  border-radius: 6px;
  border: 1px solid var(--line);
  background-color: color-mix(in srgb, var(--muted) 7%, transparent);
  font-size: 9.5px;
  font-weight: 500;
  line-height: 1.55;
  color: var(--ink);
  white-space: nowrap;
}

.style-tag.is-hot_streak {
  border-color: color-mix(in srgb, var(--warn) 42%, var(--line));
  color: var(--warn);
}

.style-tag.is-losing_streak {
  border-color: color-mix(in srgb, var(--danger) 36%, var(--line));
  color: var(--danger);
}

.style-tag.is-one_trick {
  border-color: color-mix(in srgb, var(--accent) 42%, var(--line));
  color: var(--accent-ink);
}

.style-tag.is-aggressive {
  border-color: color-mix(in srgb, var(--info) 38%, var(--line));
  color: var(--info);
}

.style-tag.is-steady {
  color: var(--muted);
}

.player-unavailable {
  padding: 1px 6px;
  border-radius: 6px;
  border: 1px dashed var(--line);
  font-size: 9.5px;
  line-height: 1.55;
  color: var(--muted);
  white-space: nowrap;
}

.player-dead {
  padding: 1px 6px;
  border-radius: 6px;
  border: 1px solid color-mix(in srgb, var(--danger) 38%, transparent);
  background-color: color-mix(in srgb, var(--danger) 10%, transparent);
  font-size: 9.5px;
  font-weight: 600;
  line-height: 1.55;
  color: var(--danger);
  white-space: nowrap;
}

.player-kda-row {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 2px 8px;
  padding-top: 6px;
  border-top: 1px solid var(--line);
}

.player-kda-value {
  font-family: var(--font-num);
  font-size: 13px;
  font-weight: 700;
  line-height: 1.3;
  color: var(--ink);
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

.player-kda-value.is-recent {
  font-size: 11.5px;
  font-weight: 600;
}

.player-kda-sub {
  font-family: var(--font-num);
  font-size: 10px;
  color: var(--muted);
  white-space: nowrap;
}

.player-note-alert {
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 5px 7px;
  border-radius: 8px;
  border: 1px solid color-mix(in srgb, var(--info) 30%, transparent);
  background-color: color-mix(in srgb, var(--info) 8%, var(--surface-strong));
  font-size: 10.5px;
  line-height: 1.5;
  color: var(--info);
}

.player-note-alert.is-danger {
  border-color: color-mix(in srgb, var(--danger) 34%, transparent);
  background-color: color-mix(in srgb, var(--danger) 8%, var(--surface-strong));
  color: var(--danger);
}

.player-note-alert.is-positive {
  border-color: color-mix(in srgb, var(--success) 34%, transparent);
  background-color: color-mix(in srgb, var(--success) 7%, var(--surface-strong));
  color: var(--success);
}

.player-note-icon {
  flex: none;
}

.player-note-text {
  flex: 1;
  min-width: 0;
  font-weight: 600;
  color: inherit;
  overflow-wrap: anywhere;
}

.player-note-edit {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  flex: none;
  padding: 2px 6px;
  border-radius: 6px;
  border: 1px solid currentColor;
  background-color: transparent;
  font: inherit;
  font-size: 9.5px;
  font-weight: 600;
  line-height: 1.4;
  color: inherit;
  cursor: pointer;
}

.player-note-edit:hover {
  background-color: color-mix(in srgb, currentColor 12%, transparent);
}
</style>
