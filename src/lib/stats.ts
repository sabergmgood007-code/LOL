/** 战绩 / 对位分析里的纯函数工具，全部无副作用，便于单元测试。 */

export function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min
  return Math.min(max, Math.max(min, value))
}

/** UI 透明度百分比：70..100，非法值退回 100 */
export function clampOpacity(value: number): number {
  if (!Number.isFinite(value)) return 100
  return clamp(Math.round(value), 70, 100)
}

/** 胜率百分比（保留 1 位小数）；没有任何场次时返回 null */
export function winRatePercent(wins: number, losses: number): number | null {
  const total = wins + losses
  if (!Number.isFinite(total) || total <= 0) return null
  return Math.round((wins / total) * 1000) / 10
}

export function formatPercent(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '--'
  return `${value.toFixed(digits)}%`
}

/** KDA 比值：分母为 0 时按 1 计，与后端 `PlayerSnapshot.kda` 的口径一致 */
export function kdaRatio(kills: number, deaths: number, assists: number): number {
  return (kills + assists) / Math.max(deaths, 1)
}

/** 把游戏时长（秒）格式化成 `分:秒`；超过一小时补上小时段 */
export function formatDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(totalSeconds) ? totalSeconds : 0))
  const hours = Math.floor(safe / 3600)
  const minutes = Math.floor((safe % 3600) / 60)
  const seconds = safe % 60
  const tail = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
  return hours > 0 ? `${hours}:${tail}` : `${minutes}:${String(seconds).padStart(2, '0')}`
}

/** 把秒数格式化成带前导零的 `MM:SS`（超过 99 分钟时分钟位自然增长） */
export function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(totalSeconds) ? totalSeconds : 0))
  const minutes = Math.floor(safe / 60)
  const seconds = safe % 60
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}

/** 带千分位的整数，例如 16200 → `16,200` */
export function formatInteger(value: number): string {
  if (!Number.isFinite(value)) return '0'
  return Math.round(value).toLocaleString('en-US')
}

/** 带符号的差值，例如 +1,460 / -610 / 0 */
export function formatSigned(value: number): string {
  if (!Number.isFinite(value)) return '0'
  const sign = value > 0 ? '+' : value < 0 ? '-' : ''
  return `${sign}${formatInteger(Math.abs(value))}`
}

export interface CombatantStats {
  kills: number
  deaths: number
  assists: number
  creepScore: number
  kda: number
}

function lanePower(player: CombatantStats): number {
  const kda = Number.isFinite(player.kda) ? player.kda : kdaRatio(player.kills, player.deaths, player.assists)
  return kda * 0.65 + player.creepScore / 100 + ((player.kills + player.assists) / Math.max(player.deaths, 1)) * 0.12
}

/** 对位胜率概率（%）：以双方 KDA、补刀与击杀参与度做确定性估算，限制在 35..65 */
export function computeLaneWinProb(blue: CombatantStats, red: CombatantStats): number {
  const diff = lanePower(blue) - lanePower(red)
  return Math.round(clamp(50 + diff * 1.8, 35, 65) * 10) / 10
}

export const EARLY_POWER_LABELS = ['02:00', '03:30', '05:00', '06:30', '08:00'] as const

/** 早期战力对比曲线：由双方数据确定性推导，保证同一对位每次渲染一致 */
export function buildEarlyPower(
  blue: CombatantStats,
  red: CombatantStats,
  labels: readonly string[] = EARLY_POWER_LABELS,
): { labels: string[]; blue: number[]; red: number[] } {
  const baseOf = (player: CombatantStats) => player.kda * 14 + player.kills * 9 + player.creepScore * 0.55
  const blueBase = baseOf(blue)
  const redBase = baseOf(red)
  const blueValues: number[] = []
  const redValues: number[] = []

  labels.forEach((_, index) => {
    const t = labels.length <= 1 ? 1 : index / (labels.length - 1)
    const wave = Math.sin((blueBase + redBase + index) * 0.7) * 6
    blueValues.push(Math.max(0, Math.round(blueBase * (0.35 + 0.65 * t) + wave)))
    redValues.push(Math.max(0, Math.round(redBase * (0.35 + 0.65 * t) - wave)))
  })

  return { labels: [...labels], blue: blueValues, red: redValues }
}

export interface MatchFilterable {
  championAlias: string
  championName: string
  summonerName: string
  mode: string
  modeLabel?: string
  season: string
  outcome: 'win' | 'loss'
  /** 重开局不计胜负，但可被「重开」关键词搜到 */
  remake?: boolean
}

export interface MatchFilters {
  /** 空白字符串表示不过滤 */
  query: string
  /** null 表示全部模式 */
  mode: string | null
  /** null 表示全部赛季 */
  season: string | null
}

/** 按模式、赛季与关键词过滤战绩列表；关键词匹配英雄中英文名、模式、召唤师名与胜负 */
export function filterMatches<T extends MatchFilterable>(
  matches: readonly T[],
  filters: MatchFilters,
): T[] {
  const query = filters.query.trim().toLowerCase()
  return matches.filter((match) => {
    if (filters.mode !== null && match.mode !== filters.mode) return false
    if (filters.season !== null && match.season !== filters.season) return false
    if (!query) return true
    const haystack = [
      match.championAlias,
      match.championName,
      match.modeLabel ?? match.mode,
      match.summonerName,
      match.remake ? '重开 重开局' : match.outcome === 'win' ? '胜利 胜' : '失败 负',
    ]
      .join(' ')
      .toLowerCase()
    return haystack.includes(query)
  })
}

export interface MatchSummarizable {
  outcome: 'win' | 'loss'
  /** 重开局不计入胜率分子分母与平均 KDA */
  remake?: boolean
  kda: { kills: number; deaths: number; assists: number }
}

export interface MatchSummary {
  /** 有效场次（不含重开局） */
  count: number
  wins: number
  losses: number
  /** 重开局场次（展示用，不计入 count / 胜率 / 平均 KDA） */
  remakes: number
  winRate: number | null
  avgKda: number | null
}

/** 汇总当前筛选结果的胜负、胜率与平均 KDA；重开局不计入分子分母，空列表/全是重开返回 null 指标 */
export function summarizeMatches(matches: readonly MatchSummarizable[]): MatchSummary {
  const remakes = matches.filter((match) => match.remake === true).length
  const decided = matches.filter((match) => match.remake !== true)
  const count = decided.length
  if (count === 0) {
    return { count: 0, wins: 0, losses: 0, remakes, winRate: null, avgKda: null }
  }
  const wins = decided.filter((match) => match.outcome === 'win').length
  const totalKda = decided.reduce(
    (sum, match) => sum + kdaRatio(match.kda.kills, match.kda.deaths, match.kda.assists),
    0,
  )
  return {
    count,
    wins,
    losses: count - wins,
    remakes,
    winRate: winRatePercent(wins, count - wins),
    avgKda: Math.round((totalKda / count) * 100) / 100,
  }
}
