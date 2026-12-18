/**
 * 战绩数据转换与推导的纯函数：
 * - 把 LCU `MatchSummary` / 示例 `DemoMatch` 统一成视图使用的 `MatchRecord`
 * - 队列分类、符文系名称、装备格规范化、6 维雷达分、常用英雄排行、近期趋势
 */
import { spellIdForKey } from '@/lib/assets'
import { fallbackChampionId, type DemoMatch, type MatchEconomyDiff } from '@/lib/demo'
import { clamp, kdaRatio, winRatePercent } from '@/lib/stats'
import type { RadarScores } from '@/types/analysis'
import type { MatchSummary } from '@/types/ipc'

/** 战绩页快捷筛选口径：排位单双 / 组队灵活 / 大乱斗与娱乐（其余模式） */
export type MatchCategory = 'solo' | 'flex' | 'casual'

export interface QueueMeta {
  queueId: number
  category: MatchCategory
  /** 完整中文名（卡片与搜索使用） */
  label: string
  /** 短标签 */
  shortLabel: string
}

const QUEUE_META: Record<number, QueueMeta> = {
  420: { queueId: 420, category: 'solo', label: '单双排位赛', shortLabel: '单双排位' },
  440: { queueId: 440, category: 'flex', label: '组队灵活', shortLabel: '组队灵活' },
  450: { queueId: 450, category: 'casual', label: '极地大乱斗', shortLabel: '极地大乱斗' },
  2400: { queueId: 2400, category: 'casual', label: '海克斯大乱斗', shortLabel: '海克斯大乱斗' },
  1700: { queueId: 1700, category: 'casual', label: '斗魂竞技场', shortLabel: '斗魂竞技场' },
  400: { queueId: 400, category: 'casual', label: '匹配模式', shortLabel: '匹配模式' },
  430: { queueId: 430, category: 'casual', label: '匹配模式', shortLabel: '匹配模式' },
  490: { queueId: 490, category: 'casual', label: '匹配模式', shortLabel: '匹配模式' },
}

/** 把 LCU 队列 ID 映射为分类与中文名；未知队列归入娱乐并按原 ID 展示 */
export function queueMeta(queueId: number): QueueMeta {
  return (
    QUEUE_META[queueId] ?? {
      queueId,
      category: 'casual',
      label: `其他模式（${queueId}）`,
      shortLabel: '其他模式',
    }
  )
}

const RUNE_STYLE_NAMES: Record<number, string> = {
  8000: '精密',
  8100: '主宰',
  8200: '巫术',
  8300: '坚决',
  8400: '启迪',
}

/** 符文系 ID → 中文名（8000 精密 / 8100 主宰 / 8200 巫术 / 8300 坚决 / 8400 启迪） */
export function runeStyleName(styleId: number): string {
  return RUNE_STYLE_NAMES[styleId] ?? (styleId > 0 ? `系 ${styleId}` : '未知')
}

/** 规范化成 6 件装备 + 1 个饰品的 7 槽数组，0 表示空槽；非法/负数一律视为空 */
export function normalizeItems(raw: readonly number[] | null | undefined): number[] {
  const slots = [0, 0, 0, 0, 0, 0, 0]
  if (Array.isArray(raw)) {
    raw.slice(0, 7).forEach((value, index) => {
      if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
        slots[index] = Math.trunc(value)
      }
    })
  }
  return slots
}

export interface ChampionInfo {
  alias: string
  name: string
}

export type ChampionResolver = (championId: number) => ChampionInfo | null

export interface MatchRecord {
  id: string
  gameId: number | null
  gameCreation: number
  /** 真实战绩：`MM-DD HH:mm`；示例数据：`示例` */
  playedAtText: string
  season: string
  outcome: 'win' | 'loss'
  win: boolean
  mvp: boolean
  summonerName: string
  championId: number
  championAlias: string
  championName: string
  queueId: number
  /** 快捷筛选分类 */
  mode: MatchCategory
  /** 完整队列中文名，如「海克斯大乱斗」 */
  modeLabel: string
  queueLabel: string
  durationSecs: number
  kda: { kills: number; deaths: number; assists: number }
  kdaRatio: number
  cs: number
  csPerMin: number
  gold: number
  /** 团队伤害占比（仅示例数据提供，0..1）；真实战绩无团队总伤害，为 null */
  damageShare: number | null
  /** 对英雄造成的伤害（真实战绩） */
  damageDealt: number
  visionScore: number
  /** 两个召唤师技能的数字 ID */
  spells: [number, number]
  /** 主系 / 副系符文系名称 */
  runes: [string, string]
  /** 6 件装备 + 1 个饰品，0 表示空槽 */
  items: number[]
  radar: RadarScores
  /** 分时对位经济差（仅示例数据提供）；真实战绩没有时间线时为 null */
  economy: MatchEconomyDiff | null
}

export type RadarInput = Pick<
  MatchSummary,
  | 'kills'
  | 'deaths'
  | 'assists'
  | 'cs'
  | 'damageDealtToChampions'
  | 'damageTaken'
  | 'visionScore'
  | 'ccTimeSecs'
  | 'gameDurationSecs'
>

/**
 * 由单场真实战绩推导 6 维雷达分（0..100）。
 * 没有队伍总数据，因此按分均伤害、分均承伤与 KDA、分均补刀、分均视野、分均控制时间、KDA+助攻估算。
 */
export function computeMatchRadar(input: RadarInput): RadarScores {
  const duration = Number.isFinite(input.gameDurationSecs) ? Math.max(input.gameDurationSecs, 0) : 0
  const minutes = Math.max(duration / 60, 1)
  const kda = kdaRatio(input.kills, input.deaths, input.assists)

  const scale = (value: number, low: number, high: number): number => {
    if (!Number.isFinite(value)) return 0
    if (value <= low) return 0
    if (value >= high) return 100
    return ((value - low) / (high - low)) * 100
  }
  const score = (value: number) => Math.round(clamp(value, 0, 100))
  const deathPenalty = Math.max(0, input.deaths - 2) * 3

  return {
    offense: score(scale(input.damageDealtToChampions / minutes, 250, 1400)),
    survival: score(
      scale(input.damageTaken / minutes, 300, 1500) * 0.65 +
        scale(kda, 1, 8) * 0.35 +
        8 -
        deathPenalty,
    ),
    farm: score(scale(input.cs / minutes, 3, 9.5)),
    vision: score(scale(input.visionScore / minutes, 0.25, 1.3)),
    consistency: score(scale(input.ccTimeSecs / minutes, 0.5, 8)),
    teamwork: score(
      scale(kda, 1.2, 7.5) * 0.6 + scale(input.assists / minutes, 0.15, 1) * 0.4,
    ),
  }
}

/** 由对局创建时间推导展示时间与年份赛季；兼容秒/毫秒时间戳 */
export function playedAtInfo(timestamp: number): { text: string; season: string } {
  if (!Number.isFinite(timestamp) || timestamp <= 0) {
    return { text: '', season: '当前赛季' }
  }
  const ms = timestamp < 1e12 ? timestamp * 1000 : timestamp
  const date = new Date(ms)
  if (Number.isNaN(date.getTime())) {
    return { text: '', season: '当前赛季' }
  }
  const pad = (value: number) => String(value).padStart(2, '0')
  return {
    text: `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`,
    season: String(date.getFullYear()),
  }
}

/** LCU MatchSummary → 统一战绩记录 */
export function convertMatchSummary(
  summary: MatchSummary,
  resolveChampion: ChampionResolver,
  summonerName = '',
): MatchRecord {
  const meta = queueMeta(summary.queueId)
  const champion = resolveChampion(summary.championId)
  const durationSecs = Math.max(
    0,
    Math.floor(Number.isFinite(summary.gameDurationSecs) ? summary.gameDurationSecs : 0),
  )
  const minutes = Math.max(durationSecs / 60, 1)
  const played = playedAtInfo(summary.gameCreation)
  const kda = { kills: summary.kills, deaths: summary.deaths, assists: summary.assists }

  return {
    id: String(summary.gameId),
    gameId: summary.gameId,
    gameCreation: summary.gameCreation,
    playedAtText: played.text,
    season: played.season,
    outcome: summary.win ? 'win' : 'loss',
    win: summary.win,
    // MatchSummary 没有队友数据，不虚构 MVP
    mvp: false,
    summonerName,
    championId: summary.championId,
    championAlias: champion?.alias ?? '',
    championName: champion?.name ?? `英雄 #${summary.championId}`,
    queueId: summary.queueId,
    mode: meta.category,
    modeLabel: meta.label,
    queueLabel: meta.shortLabel,
    durationSecs,
    kda,
    kdaRatio: kdaRatio(kda.kills, kda.deaths, kda.assists),
    cs: summary.cs,
    csPerMin: Math.round((summary.cs / minutes) * 10) / 10,
    gold: summary.goldEarned,
    damageShare: null,
    damageDealt: summary.damageDealtToChampions,
    visionScore: summary.visionScore,
    spells: [summary.spell1Id, summary.spell2Id],
    runes: [runeStyleName(summary.perkPrimaryStyle), runeStyleName(summary.perkSubStyle)],
    items: normalizeItems(summary.items),
    radar: computeMatchRadar(summary),
    economy: null,
  }
}

const DEMO_QUEUE_BY_MODE: Record<DemoMatch['mode'], number> = {
  solo: 420,
  flex: 440,
  aram: 450,
}

/** 示例战绩 → 统一战绩记录（用于未连接客户端 / 浏览器预览时的回退） */
export function convertDemoMatch(match: DemoMatch): MatchRecord {
  const queueId = DEMO_QUEUE_BY_MODE[match.mode]
  const meta = queueMeta(queueId)
  const firstSpellId = spellIdForKey(match.spells[0])
  const secondSpellId = spellIdForKey(match.spells[1])
  return {
    id: match.id,
    gameId: null,
    gameCreation: 0,
    playedAtText: '示例',
    season: match.season,
    outcome: match.outcome,
    win: match.outcome === 'win',
    mvp: match.mvp,
    summonerName: match.summonerName,
    championId: fallbackChampionId(match.championAlias),
    championAlias: match.championAlias,
    championName: match.championName,
    queueId,
    mode: meta.category,
    modeLabel: meta.label,
    queueLabel: meta.shortLabel,
    durationSecs: match.durationSecs,
    kda: { ...match.kda },
    kdaRatio: kdaRatio(match.kda.kills, match.kda.deaths, match.kda.assists),
    cs: match.cs,
    csPerMin: match.csPerMin,
    gold: match.gold,
    damageShare: match.damageShare,
    damageDealt: 0,
    visionScore: match.visionScore,
    spells: [firstSpellId, secondSpellId],
    runes: [match.runes[0], match.runes[1]],
    items: normalizeItems([...match.items, match.trinket]),
    radar: { ...match.radar },
    economy: match.economy,
  }
}

export interface FavoriteChampion {
  alias: string
  name: string
  winRate: number
  kda: number
  games: number
}

/** 按英雄聚合常用英雄：场次优先，其次胜率与 KDA；返回前 limit 名 */
export function favoriteChampionsFromMatches(
  matches: readonly MatchRecord[],
  resolveChampion: ChampionResolver,
  limit = 3,
): FavoriteChampion[] {
  const buckets = new Map<number, { games: number; wins: number; kdaSum: number }>()
  for (const match of matches) {
    const bucket = buckets.get(match.championId) ?? { games: 0, wins: 0, kdaSum: 0 }
    bucket.games += 1
    bucket.wins += match.outcome === 'win' ? 1 : 0
    bucket.kdaSum += match.kdaRatio
    buckets.set(match.championId, bucket)
  }

  return Array.from(buckets.entries())
    .map(([championId, bucket]) => {
      const info = resolveChampion(championId)
      return {
        alias: info?.alias ?? '',
        name: info?.name ?? `英雄 #${championId}`,
        winRate: winRatePercent(bucket.wins, bucket.games - bucket.wins) ?? 0,
        kda: Math.round((bucket.kdaSum / bucket.games) * 10) / 10,
        games: bucket.games,
      }
    })
    .sort((a, b) => b.games - a.games || b.winRate - a.winRate || b.kda - a.kda)
    .slice(0, limit)
}

export interface MatchTrendData {
  labels: string[]
  series: Array<{ name: string; values: number[] }>
  suffix: string
  decimals: number
}

/** 最近 maxPoints 场的真实近期趋势（按时间从旧到新）：KDA 与分均补刀两条折线 */
export function buildLiveTrend(matches: readonly MatchRecord[], maxPoints = 6): MatchTrendData {
  const chronological = [...matches].slice(0, maxPoints).reverse()
  return {
    labels: chronological.map((match, index) =>
      match.playedAtText ? match.playedAtText.slice(0, 5) : `第${index + 1}场`,
    ),
    series: [
      { name: 'KDA', values: chronological.map((match) => Math.round(match.kdaRatio * 100) / 100) },
      {
        name: '分均补刀',
        values: chronological.map((match) => Math.round(match.csPerMin * 10) / 10),
      },
    ],
    suffix: '',
    decimals: 1,
  }
}
