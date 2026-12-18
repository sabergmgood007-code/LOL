import type { TagKind } from '@/types/analysis'

/** 雷达图六个维度的固定顺序与中文标签，与 Rust `RadarScores` 的字段一一对应 */
export const RADAR_DIMENSIONS = [
  { key: 'offense', label: '进攻' },
  { key: 'survival', label: '生存' },
  { key: 'farm', label: '发育' },
  { key: 'vision', label: '视野' },
  { key: 'teamwork', label: '团队' },
  { key: 'consistency', label: '稳定' },
] as const

export type RadarDimensionKey = (typeof RADAR_DIMENSIONS)[number]['key']

export const TAG_LABELS: Record<TagKind, string> = {
  hot_streak: '连胜中',
  losing_streak: '连败中',
  one_trick: '绝活哥',
  aggressive: '对线激进',
  steady: '打法稳健',
}
