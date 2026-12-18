/**
 * 玩家本地备注相关的纯函数：
 * - 标签情绪判定（红 / 绿 / 中性），供记分板、对局分析预警条与备注库着色
 * - 备注排序 / 检索 / 兜底数据校验 / PUUID 脱敏展示
 */
import type { PlayerNote } from '@/types/ipc'

export type NoteSentiment = 'danger' | 'positive' | 'neutral'

/** 负面标签关键词：含任意一个即判为避坑预警 */
const DANGER_KEYWORDS = [
  '避坑',
  '演员',
  '挂机',
  '消极',
  '坑',
  '黑名单',
  '摆烂',
  '送人头',
  '骂人',
] as const

/** 正面标签关键词：大腿 / 高手 / 绝活 / 好友 / carry */
const POSITIVE_KEYWORDS = ['大腿', '高手', '绝活', '好友', 'carry'] as const

/**
 * 按标签文案判断情绪，用于决定徽标与预警条颜色。
 * 先判负面（「坑C」这类仍算危险），再判正面；其余返回中性。
 * 对单独的大写/半角 C（如「C位」「C」）也识别为正面，但不会把「ADC」「toxic」误判成正面。
 */
export function noteSentiment(tag: string): NoteSentiment {
  const text = (tag ?? '').trim().toLowerCase()
  if (!text) return 'neutral'
  if (DANGER_KEYWORDS.some((keyword) => text.includes(keyword))) return 'danger'
  if (POSITIVE_KEYWORDS.some((keyword) => text.includes(keyword))) return 'positive'
  if (/(^|[^a-z])c([^a-z]|$)/.test(text)) return 'positive'
  return 'neutral'
}

/** 预警条完整文案：`标签：备注`；缺少一侧时只展示存在的内容 */
export function formatNoteAlert(note: Pick<PlayerNote, 'tag' | 'note'>): string {
  const tag = note.tag.trim()
  const body = note.note.trim()
  if (tag && body) return `${tag}：${body}`
  return tag || body || '已标记'
}

/** PUUID 缩写：前 8 位 + 省略号 + 后 4 位，避免弹窗和列表被长串占满 */
export function shortPuuid(puuid: string): string {
  const clean = (puuid ?? '').trim()
  if (!clean) return '—'
  if (clean.length <= 14) return clean
  return `${clean.slice(0, 8)}…${clean.slice(-4)}`
}

/** 按 updatedAt 降序排序（不修改入参） */
export function sortNotesDesc(notes: readonly PlayerNote[]): PlayerNote[] {
  return [...notes].sort((a, b) => b.updatedAt - a.updatedAt)
}

/** 校验并规范化本地缓存 / 后端返回的备注列表，按更新时间降序 */
export function normalizeNotes(raw: unknown): PlayerNote[] {
  if (!Array.isArray(raw)) return []
  const list: PlayerNote[] = []
  for (const item of raw) {
    if (typeof item !== 'object' || item === null) continue
    const record = item as Record<string, unknown>
    const puuid = typeof record.puuid === 'string' ? record.puuid.trim() : ''
    if (!puuid) continue
    const tag = typeof record.tag === 'string' ? record.tag : ''
    const note = typeof record.note === 'string' ? record.note : ''
    const updatedAt =
      typeof record.updatedAt === 'number' && Number.isFinite(record.updatedAt)
        ? record.updatedAt
        : 0
    list.push({ puuid, tag, note, updatedAt })
  }
  return sortNotesDesc(list)
}

/** 把备注列表建成 PUUID 索引 */
export function indexNotes(notes: readonly PlayerNote[]): Record<string, PlayerNote> {
  const map: Record<string, PlayerNote> = {}
  for (const note of notes) map[note.puuid] = note
  return map
}

/** 备注库搜索：匹配标签、备注内容与 PUUID（忽略大小写） */
export function filterNotes(notes: readonly PlayerNote[], query: string): PlayerNote[] {
  const keyword = query.trim().toLowerCase()
  if (!keyword) return [...notes]
  return notes.filter((note) =>
    [note.tag, note.note, note.puuid].some((field) => field.toLowerCase().includes(keyword)),
  )
}

/** 备注更新时间展示（兼容秒 / 毫秒时间戳） */
export function formatNoteUpdatedAt(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '—'
  const date = new Date(value < 1e12 ? value * 1000 : value)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleString('zh-CN', { hour12: false })
}
