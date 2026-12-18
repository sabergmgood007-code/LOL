<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import AppIcon from '@/components/icons/AppIcon.vue'
import { formatNoteAlert, noteSentiment, shortPuuid } from '@/lib/notes'
import { useNotesStore } from '@/stores/notes'
import type { PlayerNote } from '@/types/ipc'

const props = defineProps<{
  open: boolean
  puuid: string
  /** 目标玩家名（未知时用 PUUID 缩写兜底） */
  playerName?: string | null
  /** 外部已知的备注（示例数据 / 快照），用于在备注库尚未加载完成时也能回填 */
  initialNote?: PlayerNote | null
}>()

const emit = defineEmits<{
  close: []
  saved: [note: PlayerNote]
  deleted: [puuid: string]
}>()

const notesStore = useNotesStore()

const QUICK_TAGS = ['避坑', '演员/挂机', '大腿', '绝活哥', '开黑好友'] as const

const tag = ref('')
const note = ref('')
const localError = ref<string | null>(null)
const tagInput = ref<HTMLInputElement | null>(null)

const currentNote = computed<PlayerNote | null>(
  () => notesStore.noteOf(props.puuid) ?? props.initialNote ?? null,
)

const targetName = computed(() => {
  const name = props.playerName?.trim()
  if (name) return name
  const short = shortPuuid(props.puuid)
  return short === '—' ? '未指定玩家' : `玩家 ${short}`
})

const existingSummary = computed(() => {
  const existing = currentNote.value
  if (!existing) return ''
  return formatNoteAlert(existing)
})

const saving = computed(() => notesStore.saving)

watch(
  () => [props.open, props.puuid] as const,
  ([open]) => {
    if (!open) return
    const existing = notesStore.noteOf(props.puuid) ?? props.initialNote ?? null
    tag.value = existing?.tag ?? ''
    note.value = existing?.note ?? ''
    localError.value = null
    void nextTick(() => tagInput.value?.focus())
  },
  { immediate: true },
)

function close() {
  if (saving.value) return
  emit('close')
}

async function handleSave() {
  if (saving.value) return
  const cleanTag = tag.value.trim()
  const cleanNote = note.value.trim()
  if (!cleanTag && !cleanNote) {
    localError.value = '请至少选择标签或填写备注内容'
    return
  }
  localError.value = null
  const saved = await notesStore.upsert(props.puuid, cleanTag, cleanNote)
  if (!saved) {
    localError.value = notesStore.error ?? '保存备注失败'
    return
  }
  emit('saved', saved)
  emit('close')
}

async function handleDelete() {
  if (saving.value || !currentNote.value) return
  localError.value = null
  const ok = await notesStore.remove(props.puuid)
  if (!ok) {
    localError.value = notesStore.error ?? '删除备注失败'
    return
  }
  emit('deleted', props.puuid)
  emit('close')
}

function onKeydown(event: KeyboardEvent) {
  if (!props.open) return
  if (event.key === 'Escape') {
    event.preventDefault()
    close()
  }
}

onMounted(() => {
  if (typeof window !== 'undefined') window.addEventListener('keydown', onKeydown)
})

onBeforeUnmount(() => {
  if (typeof window !== 'undefined') window.removeEventListener('keydown', onKeydown)
})
</script>

<template>
  <Teleport to="body">
    <Transition name="note-modal">
      <div v-if="open" class="note-overlay" @click.self="close">
        <section
          class="note-dialog"
          role="dialog"
          aria-modal="true"
          aria-labelledby="player-note-title"
        >
          <header class="note-head">
            <span class="note-target-icon" aria-hidden="true">
              <AppIcon name="user" :size="17" />
            </span>
            <div class="note-target-text">
              <h2 id="player-note-title" class="note-title">玩家备注</h2>
              <div class="note-target-line">
                <span class="note-target-name">{{ targetName }}</span>
                <code class="note-puuid" :title="puuid">{{ shortPuuid(puuid) }}</code>
              </div>
            </div>
            <button
              type="button"
              class="note-close"
              aria-label="关闭备注弹窗"
              :disabled="saving"
              @click="close"
            >
              <AppIcon name="close" :size="16" />
            </button>
          </header>

          <p v-if="currentNote" class="note-existing">
            <AppIcon name="check" :size="12" />
            <span class="note-existing-label">已有备注</span>
            <span class="note-existing-text">{{ existingSummary }}</span>
          </p>

          <div class="note-field">
            <label class="note-field-label" for="player-note-tag">
              快捷标签
              <span>点击填入，也可自由输入</span>
            </label>
            <div class="note-quick-tags" role="group" aria-label="快捷标签">
              <button
                v-for="item in QUICK_TAGS"
                :key="item"
                type="button"
                class="quick-tag"
                :class="[`is-${noteSentiment(item)}`, { 'is-active': tag === item }]"
                :aria-pressed="tag === item"
                @click="tag = item"
              >
                {{ item }}
              </button>
            </div>
            <input
              id="player-note-tag"
              ref="tagInput"
              v-model="tag"
              class="note-input"
              type="text"
              maxlength="24"
              placeholder="输入标签，例如 避坑 / 大腿 / 开黑好友"
              autocomplete="off"
            />
          </div>

          <div class="note-field">
            <label class="note-field-label" for="player-note-body">
              备注内容
              <span>只保存在本机，不会发送给其他玩家</span>
            </label>
            <div class="note-textarea-wrap">
              <textarea
                id="player-note-body"
                v-model="note"
                class="note-textarea"
                rows="3"
                maxlength="200"
                placeholder="记录这局遇到的表现，例如：上次一级送一血挂机"
              />
              <span class="note-counter">{{ note.length }}/200</span>
            </div>
          </div>

          <p v-if="localError" class="note-error" role="alert">
            <AppIcon name="alert" :size="13" />
            <span>{{ localError }}</span>
          </p>

          <footer class="note-actions">
            <button
              v-if="currentNote"
              type="button"
              class="note-delete"
              :disabled="saving"
              @click="handleDelete"
            >
              删除备注
            </button>
            <span class="note-actions-spacer" />
            <button type="button" class="note-cancel" :disabled="saving" @click="close">
              取消
            </button>
            <button type="button" class="note-save" :disabled="saving" @click="handleSave">
              {{ saving ? '保存中…' : '保存备注' }}
            </button>
          </footer>
        </section>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.note-overlay {
  position: fixed;
  inset: 0;
  z-index: 1000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
  background-color: rgb(20 16 28 / 0.46);
  backdrop-filter: blur(4px);
}

.note-dialog {
  display: flex;
  flex-direction: column;
  gap: 12px;
  width: min(440px, 100%);
  max-height: calc(100vh - 40px);
  padding: 18px;
  border-radius: 18px;
  border: 1px solid var(--line);
  background-color: var(--surface-strong);
  color: var(--ink);
  box-shadow: 0 26px 70px -28px rgb(var(--shadow-rgb) / 0.62);
  overflow-y: auto;
}

.note-head {
  display: flex;
  align-items: flex-start;
  gap: 10px;
}

.note-target-icon {
  display: grid;
  place-items: center;
  flex: none;
  width: 36px;
  height: 36px;
  border-radius: 11px;
  background-color: color-mix(in srgb, var(--accent) 12%, transparent);
  color: var(--accent-ink);
}

.note-target-text {
  display: flex;
  flex-direction: column;
  gap: 2px;
  flex: 1;
  min-width: 0;
}

.note-title {
  margin: 0;
  font-size: 15px;
  font-weight: 700;
  line-height: 1.35;
  color: var(--ink);
}

.note-target-line {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 7px;
  min-width: 0;
}

.note-target-name {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--ink);
  overflow-wrap: anywhere;
}

.note-puuid {
  padding: 1px 6px;
  border-radius: 6px;
  border: 1px solid var(--line);
  background-color: color-mix(in srgb, var(--muted) 9%, transparent);
  font-family: var(--font-num);
  font-size: 10.5px;
  line-height: 1.6;
  color: var(--muted);
  white-space: nowrap;
}

.note-close {
  display: grid;
  place-items: center;
  flex: none;
  width: 30px;
  height: 30px;
  border-radius: 9px;
  border: 1px solid var(--line);
  background-color: transparent;
  color: var(--muted);
  cursor: pointer;
  transition:
    border-color 150ms ease,
    color 150ms ease,
    background-color 150ms ease;
}

.note-close:hover:not(:disabled) {
  border-color: var(--accent);
  background-color: color-mix(in srgb, var(--accent) 8%, transparent);
  color: var(--accent-ink);
}

.note-close:disabled {
  opacity: 0.55;
  cursor: progress;
}

.note-existing {
  display: flex;
  align-items: center;
  gap: 5px;
  margin: 0;
  padding: 7px 10px;
  border-radius: 10px;
  border: 1px solid color-mix(in srgb, var(--info) 28%, transparent);
  background-color: color-mix(in srgb, var(--info) 8%, transparent);
  font-size: 11.5px;
  line-height: 1.55;
  color: var(--ink);
}

.note-existing > svg {
  flex: none;
  color: var(--info);
}

.note-existing-label {
  flex: none;
  font-weight: 600;
  color: var(--info);
}

.note-existing-text {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.note-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.note-field-label {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 3px 7px;
  font-size: 12px;
  font-weight: 600;
  color: var(--ink);
}

.note-field-label > span {
  font-size: 10.5px;
  font-weight: 400;
  color: var(--muted);
}

.note-quick-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.quick-tag {
  padding: 3px 10px;
  border-radius: 999px;
  border: 1px solid var(--line);
  background-color: transparent;
  font: inherit;
  font-size: 11.5px;
  font-weight: 500;
  line-height: 1.55;
  color: var(--muted);
  cursor: pointer;
  transition:
    border-color 150ms ease,
    background-color 150ms ease,
    color 150ms ease;
}

.quick-tag.is-danger {
  border-color: color-mix(in srgb, var(--danger) 36%, var(--line));
  color: var(--danger);
}

.quick-tag.is-positive {
  border-color: color-mix(in srgb, var(--success) 38%, var(--line));
  color: var(--success);
}

.quick-tag:hover {
  background-color: color-mix(in srgb, var(--accent) 8%, transparent);
}

.quick-tag.is-danger:hover {
  background-color: color-mix(in srgb, var(--danger) 10%, transparent);
}

.quick-tag.is-positive:hover {
  background-color: color-mix(in srgb, var(--success) 10%, transparent);
}

.quick-tag.is-active {
  border-color: var(--accent);
  background-color: color-mix(in srgb, var(--accent) 14%, transparent);
  color: var(--ink);
  font-weight: 600;
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--accent) 16%, transparent);
}

.quick-tag.is-active.is-danger {
  border-color: var(--danger);
  background-color: color-mix(in srgb, var(--danger) 13%, transparent);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--danger) 16%, transparent);
}

.quick-tag.is-active.is-positive {
  border-color: var(--success);
  background-color: color-mix(in srgb, var(--success) 13%, transparent);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--success) 16%, transparent);
}

.note-input,
.note-textarea {
  width: 100%;
  box-sizing: border-box;
  padding: 8px 10px;
  border-radius: 10px;
  border: 1px solid var(--line);
  background-color: color-mix(in srgb, var(--bg) 62%, var(--surface-strong));
  font: inherit;
  font-size: 13px;
  line-height: 1.55;
  color: var(--ink);
  outline: none;
  transition:
    border-color 150ms ease,
    box-shadow 150ms ease;
}

.note-input::placeholder,
.note-textarea::placeholder {
  color: var(--muted);
}

.note-input:focus,
.note-textarea:focus {
  border-color: var(--accent);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 16%, transparent);
}

.note-textarea-wrap {
  position: relative;
}

.note-textarea {
  resize: vertical;
  min-height: 76px;
  padding-bottom: 20px;
}

.note-counter {
  position: absolute;
  right: 9px;
  bottom: 5px;
  font-family: var(--font-num);
  font-size: 10px;
  color: var(--muted);
  pointer-events: none;
}

.note-error {
  display: flex;
  align-items: flex-start;
  gap: 5px;
  margin: 0;
  padding: 7px 9px;
  border-radius: 9px;
  border: 1px solid color-mix(in srgb, var(--danger) 34%, transparent);
  background-color: color-mix(in srgb, var(--danger) 9%, transparent);
  font-size: 11.5px;
  line-height: 1.5;
  color: var(--ink);
}

.note-error > svg {
  flex: none;
  margin-top: 1px;
  color: var(--danger);
}

.note-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  padding-top: 4px;
}

.note-actions-spacer {
  flex: 1;
}

.note-delete,
.note-cancel,
.note-save {
  padding: 7px 14px;
  border-radius: 10px;
  border: 1px solid transparent;
  font: inherit;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
  transition:
    filter 120ms ease,
    border-color 150ms ease,
    background-color 150ms ease,
    color 150ms ease;
}

.note-delete {
  border-color: color-mix(in srgb, var(--danger) 38%, var(--line));
  background-color: color-mix(in srgb, var(--danger) 9%, transparent);
  color: var(--danger);
}

.note-delete:hover:not(:disabled) {
  background-color: color-mix(in srgb, var(--danger) 15%, transparent);
}

.note-cancel {
  border-color: var(--line);
  background-color: transparent;
  color: var(--ink);
}

.note-cancel:hover:not(:disabled) {
  border-color: var(--accent);
  color: var(--accent-ink);
}

.note-save {
  background-color: var(--accent-strong);
  color: var(--on-accent);
  box-shadow: 0 8px 18px -12px var(--accent-strong);
}

.note-save:hover:not(:disabled) {
  filter: brightness(1.05);
}

.note-delete:disabled,
.note-cancel:disabled,
.note-save:disabled {
  opacity: 0.65;
  cursor: progress;
}

.note-modal-enter-active,
.note-modal-leave-active {
  transition: opacity 160ms ease;
}

.note-modal-enter-active .note-dialog,
.note-modal-leave-active .note-dialog {
  transition:
    transform 160ms ease,
    opacity 160ms ease;
}

.note-modal-enter-from,
.note-modal-leave-to {
  opacity: 0;
}

.note-modal-enter-from .note-dialog,
.note-modal-leave-to .note-dialog {
  transform: translateY(8px) scale(0.985);
  opacity: 0;
}
</style>
