import type { TagKind } from '@/types/analysis'

/**
 * 雷达图六个维度的固定顺序与中文标签，与 Rust `RadarScores` 的字段一一对应。
 * 文案采用界面上的对位分析口径（伤害 / 承伤 / 发育 / 视野 / 控制 / 参团）。
 */
export const RADAR_DIMENSIONS = [
  { key: 'offense', label: '伤害' },
  { key: 'survival', label: '承伤' },
  { key: 'farm', label: '发育' },
  { key: 'vision', label: '视野' },
  { key: 'consistency', label: '控制' },
  { key: 'teamwork', label: '参团' },
] as const

export type RadarDimensionKey = (typeof RADAR_DIMENSIONS)[number]['key']

export const TAG_LABELS: Record<TagKind, string> = {
  hot_streak: '连胜中',
  losing_streak: '连败中',
  one_trick: '绝活哥',
  aggressive: '对线激进',
  steady: '打法稳健',
}
