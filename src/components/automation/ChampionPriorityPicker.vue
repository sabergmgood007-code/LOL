<script setup lang="ts">
import { computed, ref } from 'vue'

import AppIcon from '@/components/icons/AppIcon.vue'
import { championSquareUrl, handleImageError } from '@/lib/assets'
import { CHAMPIONS, searchChampions } from '@/lib/champions'
import { addPriorityId, movePriorityId, removePriorityId } from '@/lib/priority'
import type { ChampionRecord } from '@/types/ipc'

const props = withDefaults(
  defineProps<{
    modelValue: number[]
    /** 队列语义说明，例如「选人优先队列」 */
    label?: string
    placeholder?: string
    emptyHint?: string
    disabled?: boolean
  }>(),
  {
    label: '英雄优先队列',
    placeholder: '搜索英雄中文名或英文 Alias（共 173 位）',
    emptyHint: '还没有添加优先英雄，从下方搜索并点击加入。',
    disabled: false,
  },
)

const emit = defineEmits<{
  (event: 'update:modelValue', value: number[]): void
}>()

const query = ref('')

const byId = computed(() => new Map<number, ChampionRecord>(CHAMPIONS.map((c) => [c.id, c])))
const selectedIds = computed(() => props.modelValue.filter((id) => byId.value.has(id)))

const filtered = computed(() => searchChampions(query.value, 173))

function championOf(id: number): ChampionRecord | undefined {
  return byId.value.get(id)
}

function nameOf(id: number): string {
  return championOf(id)?.name ?? `英雄 ${id}`
}

function aliasOf(id: number): string {
  return championOf(id)?.alias ?? ''
}

function isSelected(id: number): boolean {
  return selectedIds.value.includes(id)
}

function addChampion(id: number) {
  if (props.disabled || isSelected(id)) return
  const next = addPriorityId(selectedIds.value, id)
  if (next.length !== selectedIds.value.length) emit('update:modelValue', next)
}

function removeChampion(id: number) {
  if (props.disabled) return
  emit('update:modelValue', removePriorityId(selectedIds.value, id))
}

function moveChampion(id: number, direction: 'up' | 'down') {
  if (props.disabled) return
  const next = movePriorityId(selectedIds.value, id, direction)
  if (next.join(',') !== selectedIds.value.join(',')) emit('update:modelValue', next)
}

function clearQuery() {
  query.value = ''
}
</script>

<template>
  <div class="priority-picker" :class="{ 'is-disabled': disabled }">
    <div class="picker-head">
      <span class="picker-label">{{ label }}</span>
      <span class="picker-count">已选 {{ selectedIds.length }} 位 · 越靠前优先级越高</span>
    </div>

    <!-- 已选优先队列：带真实头像的序号胶囊 -->
    <ol v-if="selectedIds.length > 0" class="picked-list" aria-label="已选优先队列">
      <li v-for="(id, index) in selectedIds" :key="id" class="picked-item">
        <span class="picked-rank">#{{ index + 1 }}</span>
        <img
          class="picked-avatar"
          :src="championSquareUrl(aliasOf(id))"
          :alt="nameOf(id)"
          width="22"
          height="22"
          loading="lazy"
          @error="handleImageError($event)"
        />
        <span class="picked-name">{{ nameOf(id) }}</span>
        <span class="picked-actions">
          <button
            type="button"
            class="picked-btn"
            :disabled="disabled || index === 0"
            :aria-label="`上移 ${nameOf(id)}`"
            :title="`上移 ${nameOf(id)}`"
            @click="moveChampion(id, 'up')"
          >
            <AppIcon name="chevronDown" :size="12" class="icon-up" />
          </button>
          <button
            type="button"
            class="picked-btn"
            :disabled="disabled || index === selectedIds.length - 1"
            :aria-label="`下移 ${nameOf(id)}`"
            :title="`下移 ${nameOf(id)}`"
            @click="moveChampion(id, 'down')"
          >
            <AppIcon name="chevronDown" :size="12" />
          </button>
          <button
            type="button"
            class="picked-btn is-remove"
            :disabled="disabled"
            :aria-label="`移除 ${nameOf(id)}`"
            :title="`移除 ${nameOf(id)}`"
            @click="removeChampion(id)"
          >
            <AppIcon name="close" :size="11" />
          </button>
        </span>
      </li>
    </ol>
    <p v-else class="picker-empty">{{ emptyHint }}</p>

    <!-- 英雄搜索（173 位真实英雄，中文名 / Alias） -->
    <div class="picker-search">
      <AppIcon name="search" :size="14" />
      <input
        v-model="query"
        type="search"
        class="picker-input"
        :placeholder="placeholder"
        :aria-label="`${label}搜索英雄`"
        :disabled="disabled"
        @keydown.esc="clearQuery"
      />
      <span v-if="query" class="picker-hits">{{ filtered.length }} 位匹配</span>
    </div>

    <ul class="picker-results" role="listbox" :aria-label="`${label}候选英雄`">
      <li v-for="champion in filtered" :key="champion.id">
        <button
          type="button"
          role="option"
          class="result-item"
          :class="{ 'is-picked': isSelected(champion.id) }"
          :aria-selected="isSelected(champion.id)"
          :disabled="disabled || isSelected(champion.id)"
          :title="`${champion.name} · ${champion.alias}`"
          @click="addChampion(champion.id)"
        >
          <img
            :src="championSquareUrl(champion.alias)"
            :alt="champion.name"
            width="22"
            height="22"
            loading="lazy"
            @error="handleImageError($event)"
          />
          <span class="result-name">{{ champion.name }}</span>
          <span class="result-alias">{{ champion.alias }}</span>
          <span class="result-mark" aria-hidden="true">{{
            isSelected(champion.id) ? '已加入' : '＋'
          }}</span>
        </button>
      </li>
      <li v-if="filtered.length === 0" class="picker-no-hit">
        没有匹配的英雄，试试中文名或英文 Alias
      </li>
    </ul>
  </div>
</template>

<style scoped>
.priority-picker {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}

.picker-head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 4px 10px;
}

.picker-label {
  font-size: 12px;
  font-weight: 600;
  color: var(--ink);
}

.picker-count {
  font-size: 11px;
  color: var(--muted);
}

.picked-list {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin: 0;
  padding: 8px;
  border-radius: 11px;
  border: 1px solid var(--line);
  background-color: color-mix(in srgb, var(--bg) 55%, transparent);
  list-style: none;
}

.picked-item {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 4px 2px 7px;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--accent) 40%, var(--line));
  background-color: color-mix(in srgb, var(--accent) 10%, var(--surface-strong));
  font-size: 12px;
  color: var(--ink);
}

.picked-rank {
  font-family: var(--font-num);
  font-size: 11px;
  font-weight: 700;
  color: var(--accent-ink);
}

.picked-avatar {
  border-radius: 50%;
  object-fit: cover;
  background-color: var(--surface-strong);
}

.picked-name {
  font-weight: 500;
  white-space: nowrap;
}

.picked-actions {
  display: inline-flex;
  align-items: center;
  gap: 1px;
  margin-left: 1px;
}

.picked-btn {
  display: grid;
  place-items: center;
  width: 20px;
  height: 20px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: var(--muted);
  cursor: pointer;
  transition:
    background-color 120ms ease,
    color 120ms ease;
}

.picked-btn:hover:not(:disabled) {
  background-color: color-mix(in srgb, var(--accent) 16%, transparent);
  color: var(--accent-ink);
}

.picked-btn.is-remove:hover:not(:disabled) {
  background-color: color-mix(in srgb, var(--danger) 14%, transparent);
  color: var(--danger);
}

.picked-btn:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}

.icon-up {
  transform: rotate(180deg);
}

.picker-empty {
  margin: 0;
  padding: 8px 10px;
  border-radius: 10px;
  border: 1px dashed var(--line);
  font-size: 11px;
  line-height: 1.55;
  color: var(--muted);
}

.picker-search {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 10px;
  border-radius: 9px;
  border: 1px solid var(--line);
  background-color: var(--surface-strong);
  color: var(--muted);
}

.picker-input {
  flex: 1;
  min-width: 0;
  border: 0;
  outline: none;
  background: transparent;
  font: inherit;
  font-size: 12px;
  color: var(--ink);
}

.picker-input::placeholder {
  color: var(--muted);
}

.picker-hits {
  flex: none;
  font-size: 10px;
  color: var(--muted);
  white-space: nowrap;
}

.picker-results {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(168px, 1fr));
  gap: 4px;
  max-height: 206px;
  margin: 0;
  padding: 4px;
  overflow-y: auto;
  border-radius: 10px;
  border: 1px solid var(--line);
  background-color: color-mix(in srgb, var(--bg) 55%, transparent);
  list-style: none;
}

.result-item {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  min-width: 0;
  padding: 4px 6px;
  border: 1px solid transparent;
  border-radius: 8px;
  background: transparent;
  font: inherit;
  font-size: 12px;
  text-align: left;
  color: var(--ink);
  cursor: pointer;
  transition:
    background-color 120ms ease,
    border-color 120ms ease;
}

.result-item:hover:not(:disabled) {
  border-color: color-mix(in srgb, var(--accent) 30%, transparent);
  background-color: color-mix(in srgb, var(--accent) 10%, transparent);
}

.result-item:disabled {
  cursor: default;
  opacity: 0.62;
}

.result-item.is-picked {
  border-color: color-mix(in srgb, var(--accent) 26%, transparent);
  background-color: color-mix(in srgb, var(--accent) 8%, transparent);
}

.result-item img {
  flex: none;
  border-radius: 50%;
  background-color: var(--surface-strong);
  object-fit: cover;
}

.result-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 500;
}

.result-alias {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: var(--font-num);
  font-size: 10px;
  color: var(--muted);
}

.result-mark {
  flex: none;
  margin-left: auto;
  font-size: 10px;
  color: var(--accent-ink);
}

.picker-no-hit {
  grid-column: 1 / -1;
  padding: 10px;
  font-size: 11px;
  text-align: center;
  color: var(--muted);
}

.priority-picker.is-disabled {
  opacity: 0.72;
}
</style>
