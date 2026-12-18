/**
 * 与 Rust `companion_model::analysis` 一一对应。
 * 战绩分析接口尚未接入，这些类型先行定义，供图表组件与后续联调使用。
 */

export type TagKind = 'hot_streak' | 'losing_streak' | 'one_trick' | 'aggressive' | 'steady'

export interface PlayerTag {
  kind: TagKind
  championId?: number
}

export interface ChampionPick {
  championId: number
  games: number
  wins: number
}

/** 雷达图六个维度，每项 0 ~ 100 */
export type RadarDimension = 'offense' | 'survival' | 'farm' | 'vision' | 'teamwork' | 'consistency'
export type RadarScores = Record<RadarDimension, number>

export interface PlayerAnalysis {
  puuid: string
  displayName: string | null
  games: number
  wins: number
  winRate: number
  kda: number
  /** 正数连胜场次，负数连败场次 */
  currentStreak: number
  tags: PlayerTag[]
  championPicks: ChampionPick[]
  radar: RadarScores
  /** 最新的一场在前 */
  recentResults: boolean[]
}

export interface TeamAnalysis {
  allies: PlayerAnalysis[]
  enemies: PlayerAnalysis[]
  /** 战绩没取到的 PUUID */
  unavailable: string[]
  computedInMs: number
}
