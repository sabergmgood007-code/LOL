/**
 * 战绩数据转换与推导的纯函数：
 * - 把 LCU `MatchSummary` / 示例 `DemoMatch` / 10 人 `MatchDetail` 统一成视图使用的 `MatchRecord`
 * - 队列分类、符文系名称、装备格规范化、6 维雷达分、常用英雄排行、近期趋势
 * - 重开局识别、MVP/SVP 评分、详情反哺列表指标、蓝红团队对比、分页边界、相对时间
 */
import { spellIdForKey } from '@/lib/assets'
import { fallbackChampionId, type DemoMatch, type MatchEconomyDiff } from '@/lib/demo'
import { clamp, kdaRatio, winRatePercent } from '@/lib/stats'
import type { RadarScores } from '@/types/analysis'
import type { MatchDetail, MatchParticipantDetail, MatchSummary } from '@/types/ipc'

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
  /** 重开局：时长 < 300 秒或提前投降；展示灰色「重开」，不计入胜率 */
  remake: boolean
  /** 胜方最佳 */
  mvp: boolean
  /** 败方最佳（详情加载后由 computeMvpBadges 计算） */
  svp: boolean
  summonerName: string
  championId: number
  championAlias: string
  championName: string
  /** 英雄等级（0 表示未知，不显示角标） */
  champLevel: number
  /** 所属队伍 ID（100 蓝方 / 200 红方；未知为 0） */
  teamId: number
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
  /** 团队伤害占比百分比（0..100）：示例数据自带，真实战绩由 10 人详情反哺；未知为 null */
  damageShare: number | null
  /** 参团率百分比（0..100）：仅 10 人详情加载后填充 */
  killParticipation: number | null
  /** 对英雄造成的伤害（真实战绩；示例数据为 0） */
  damageDealt: number
  visionScore: number
  /** 两个召唤师技能的数字 ID */
  spells: [number, number]
  /** 主系 / 副系符文系名称 */
  runes: [string, string]
  /** 6 件装备 + 1 个饰品，0 表示空槽 */
  items: number[]
  /** 本局选过的海克斯强化符文 ID（LCU playerAugment1..6 非零值）；无则为空 */
  augments?: number[]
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

/** 把 LCU playerAugment1..6 之类的原始列表清洗成去重后的正整数 ID（保持原顺序） */
export function normalizeAugments(raw: readonly unknown[] | null | undefined): number[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<number>()
  const result: number[] = []
  for (const item of raw) {
    if (typeof item !== 'number' || !Number.isFinite(item)) continue
    const id = Math.trunc(item)
    if (id <= 0 || seen.has(id)) continue
    seen.add(id)
    result.push(id)
  }
  return result
}

/** 重开局判定：对局时长不足 300 秒或游戏提前投降结束 */
export function isRemakeMatch(info: {
  gameDurationSecs: number
  gameEndedInEarlySurrender?: boolean | null
}): boolean {
  if (info.gameEndedInEarlySurrender === true) return true
  const duration = Number.isFinite(info.gameDurationSecs) ? info.gameDurationSecs : 0
  return duration < 300
}

/** 展示口径的胜负结果：重开局单独归为 remake（灰色、不计胜率） */
export function matchResultKind(record: Pick<MatchRecord, 'outcome' | 'remake'>): 'win' | 'loss' | 'remake' {
  if (record.remake) return 'remake'
  return record.outcome
}

export function matchResultLabel(record: Pick<MatchRecord, 'outcome' | 'remake'>): string {
  const kind = matchResultKind(record)
  if (kind === 'remake') return '重开'
  return kind === 'win' ? '胜利' : '失败'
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

/** 相对时间文案：今天内显示 `N分钟前 / N小时前`，昨天显示 `昨天 HH:mm`，更早显示日期；未来或非法值走原格式 */
export function relativeTimeText(timestamp: number, now: number = Date.now()): string {
  if (!Number.isFinite(timestamp) || timestamp <= 0) return ''
  const ms = timestamp < 1e12 ? timestamp * 1000 : timestamp
  const date = new Date(ms)
  if (Number.isNaN(date.getTime())) return ''
  const pad = (value: number) => String(value).padStart(2, '0')
  const hm = `${pad(date.getHours())}:${pad(date.getMinutes())}`
  const nowDate = new Date(now)
  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const dayDiff = Math.round((startOfDay(nowDate) - startOfDay(date)) / 86_400_000)
  const diff = now - ms

  if (diff < 0) return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${hm}`
  if (dayDiff === 0) {
    if (diff < 60_000) return '刚刚'
    if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}分钟前`
    return `${Math.floor(diff / 3_600_000)}小时前`
  }
  if (dayDiff === 1) return `昨天 ${hm}`
  if (dayDiff > 1 && dayDiff < 7) return `${dayDiff}天前`
  return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${hm}`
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
    remake: isRemakeMatch({
      gameDurationSecs: durationSecs,
      gameEndedInEarlySurrender: summary.gameEndedInEarlySurrender,
    }),
    // MatchSummary 没有队友数据，MVP/SVP 由 10 人详情加载后反哺
    mvp: false,
    svp: false,
    summonerName,
    championId: summary.championId,
    championAlias: champion?.alias ?? '',
    championName: champion?.name ?? `英雄 #${summary.championId}`,
    champLevel: typeof summary.champLevel === 'number' && summary.champLevel > 0 ? Math.trunc(summary.champLevel) : 0,
    teamId: typeof summary.teamId === 'number' ? summary.teamId : 0,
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
    killParticipation: null,
    damageDealt: summary.damageDealtToChampions,
    visionScore: summary.visionScore,
    spells: [summary.spell1Id, summary.spell2Id],
    runes: [runeStyleName(summary.perkPrimaryStyle), runeStyleName(summary.perkSubStyle)],
    items: normalizeItems(summary.items),
    augments: normalizeAugments(summary.augments),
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
    remake: false,
    mvp: match.mvp,
    svp: false,
    summonerName: match.summonerName,
    championId: fallbackChampionId(match.championAlias),
    championAlias: match.championAlias,
    championName: match.championName,
    champLevel: 18,
    teamId: 0,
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
    // 示例数据的伤害占比原本是 0..1，这里统一成百分比 0..100
    damageShare: Math.round(match.damageShare * 1000) / 10,
    killParticipation: null,
    damageDealt: 0,
    visionScore: match.visionScore,
    spells: [firstSpellId, secondSpellId],
    runes: [match.runes[0], match.runes[1]],
    items: normalizeItems([...match.items, match.trinket]),
    augments: [],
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

/** 按英雄聚合常用英雄（重开局不计入）：场次优先，其次胜率与 KDA；返回前 limit 名 */
export function favoriteChampionsFromMatches(
  matches: readonly MatchRecord[],
  resolveChampion: ChampionResolver,
  limit = 3,
): FavoriteChampion[] {
  const buckets = new Map<number, { games: number; wins: number; kdaSum: number }>()
  for (const match of matches) {
    if (match.remake) continue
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

/** 最近 maxPoints 场的真实近期趋势（按时间从旧到新，重开局不计入）：KDA 与分均补刀两条折线 */
export function buildLiveTrend(matches: readonly MatchRecord[], maxPoints = 6): MatchTrendData {
  const chronological = matches
    .filter((match) => !match.remake)
    .slice(0, maxPoints)
    .reverse()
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

// —— 10 人详情：MVP/SVP 评分、本人行识别、详情反哺、团队对比 ——

export type MatchBadge = 'MVP' | 'SVP'

export interface MvpBadgeResult {
  mvpParticipantId: number | null
  svpParticipantId: number | null
  /** participantId → MVP / SVP */
  badges: Record<number, MatchBadge>
}

/** 单名队员综合表现分：KDA + 参团率 + 伤害占比 + 分均补刀 + 分均视野 */
function participantScore(participant: MatchParticipantDetail, durationSecs: number): number {
  const minutes = Math.max(durationSecs / 60, 1)
  const kda = kdaRatio(participant.kills, participant.deaths, participant.assists)
  const csPerMin = participant.cs / minutes
  const visionPerMin = participant.visionScore / minutes
  return (
    Math.min(kda, 12) * 6 +
    participant.killParticipation * 0.55 +
    participant.damageShare * 0.6 +
    Math.min(csPerMin, 10) * 3 +
    Math.min(visionPerMin, 2) * 5
  )
}

/**
 * 为胜方最高分标 MVP、败方最高分标 SVP；重开局（<300 秒或提前投降）不标。
 * 同分时按 participantId 升序取先者，保证结果确定。
 */
export function computeMvpBadges(detail: MatchDetail): MvpBadgeResult {
  if (
    isRemakeMatch({
      gameDurationSecs: detail.gameDurationSecs,
      gameEndedInEarlySurrender: detail.gameEndedInEarlySurrender,
    })
  ) {
    return { mvpParticipantId: null, svpParticipantId: null, badges: {} }
  }

  const pickTop = (participants: readonly MatchParticipantDetail[]): MatchParticipantDetail | null => {
    if (participants.length === 0) return null
    return [...participants].sort((a, b) => {
      const diff = participantScore(b, detail.gameDurationSecs) - participantScore(a, detail.gameDurationSecs)
      return diff !== 0 ? diff : a.participantId - b.participantId
    })[0] ?? null
  }

  const mvp = pickTop(detail.participants.filter((p) => p.win))
  const svp = pickTop(detail.participants.filter((p) => !p.win))
  const badges: Record<number, MatchBadge> = {}
  if (mvp) badges[mvp.participantId] = 'MVP'
  if (svp) badges[svp.participantId] = 'SVP'

  return {
    mvpParticipantId: mvp?.participantId ?? null,
    svpParticipantId: svp?.participantId ?? null,
    badges,
  }
}

/** 队员展示名：优先 `GameName#TagLine`，否则 summonerName */
export function participantDisplayName(
  participant: Pick<MatchParticipantDetail, 'gameName' | 'tagLine' | 'summonerName'>,
): string {
  const game = participant.gameName?.trim()
  const tag = participant.tagLine?.trim()
  if (game && tag) return `${game}#${tag}`
  return game || participant.summonerName?.trim() || '未知召唤师'
}

export interface ViewedIdentity {
  puuid?: string | null
  summonerName?: string | null
}

/** 在 10 人详情中定位当前查看玩家（优先 puuid，其次召唤师名，最后按同队+同英雄兜底） */
export function findViewedParticipant(
  detail: MatchDetail,
  record: Pick<MatchRecord, 'teamId' | 'championId'>,
  identity: ViewedIdentity = {},
): MatchParticipantDetail | null {
  const puuid = identity.puuid?.trim()
  if (puuid) {
    const byPuuid = detail.participants.find((p) => p.puuid === puuid)
    if (byPuuid) return byPuuid
  }
  const name = identity.summonerName?.trim().toLowerCase()
  if (name) {
    const byName = detail.participants.find(
      (p) => participantDisplayName(p).toLowerCase() === name,
    )
    if (byName) return byName
  }
  if (record.teamId > 0) {
    const byTeamChampion = detail.participants.find(
      (p) => p.teamId === record.teamId && p.championId === record.championId,
    )
    if (byTeamChampion) return byTeamChampion
  }
  return detail.participants.find((p) => p.championId === record.championId) ?? null
}

/**
 * 详情反哺列表指标：把当前查看玩家在该场 10 人详情里的真实伤害占比、参团率、
 * MVP/SVP 徽标（以及更精确的等级/重开判定）写回战绩记录。
 */
export function enrichMatchWithDetail(
  record: MatchRecord,
  detail: MatchDetail | null | undefined,
  identity: ViewedIdentity = {},
): MatchRecord {
  if (!detail) return record
  const detailIsRemake = isRemakeMatch({
    gameDurationSecs: detail.gameDurationSecs,
    gameEndedInEarlySurrender: detail.gameEndedInEarlySurrender,
  })
  const badges = computeMvpBadges(detail)
  const participant = findViewedParticipant(detail, record, identity)
  if (!participant) {
    return {
      ...record,
      remake: record.remake || detailIsRemake,
      mvp: detailIsRemake ? false : record.mvp,
      svp: detailIsRemake ? false : record.svp,
    }
  }

  const badge = badges.badges[participant.participantId] ?? null
  return {
    ...record,
    remake: record.remake || detailIsRemake,
    mvp: detailIsRemake ? false : badge === 'MVP' ? true : badge === 'SVP' ? false : record.mvp,
    svp: detailIsRemake ? false : badge === 'SVP',
    damageShare: clamp(participant.damageShare, 0, 100),
    killParticipation: clamp(participant.killParticipation, 0, 100),
    champLevel: participant.champLevel > 0 ? participant.champLevel : record.champLevel,
    augments:
      record.augments && record.augments.length > 0
        ? record.augments
        : normalizeAugments(participant.augments),
  }
}

export interface TeamEdgePair {
  blue: number
  red: number
  bluePct: number
  redPct: number
}

export interface TeamComparison {
  damage: TeamEdgePair
  gold: TeamEdgePair
  kills: TeamEdgePair
}

/** 蓝红双方总伤害 / 总经济 / 总击杀对比（用于右侧分析栏） */
export function buildTeamComparison(detail: MatchDetail | null | undefined): TeamComparison | null {
  if (!detail) return null
  const BLUE = 100
  const RED = 200
  const totalsOf = (teamId: number) => {
    const team = detail.teams.find((item) => item.teamId === teamId)
    const members = detail.participants.filter((item) => item.teamId === teamId)
    return {
      kills: team?.kills ?? members.reduce((sum, p) => sum + p.kills, 0),
      gold: team?.goldEarned ?? members.reduce((sum, p) => sum + p.goldEarned, 0),
      damage:
        team?.totalDamageToChampions ?? members.reduce((sum, p) => sum + p.damageDealtToChampions, 0),
    }
  }
  const blue = totalsOf(BLUE)
  const red = totalsOf(RED)
  const pair = (blueValue: number, redValue: number): TeamEdgePair => {
    const total = blueValue + redValue
    const bluePct = total > 0 ? Math.round((blueValue / total) * 100) : 50
    return { blue: blueValue, red: redValue, bluePct, redPct: 100 - bluePct }
  }
  return {
    damage: pair(blue.damage, red.damage),
    gold: pair(blue.gold, red.gold),
    kills: pair(blue.kills, red.kills),
  }
}

// —— 分页边界 ——

export const MATCH_PAGE_SIZE = 20

export interface PageBounds {
  page: number
  begIndex: number
  endIndex: number
}

/** 页号（从 1 开始）→ begIndex / endIndex（闭区间，每页 pageSize 条）；非法页号按第 1 页处理 */
export function pageBounds(page: number, pageSize: number = MATCH_PAGE_SIZE): PageBounds {
  const size = Number.isFinite(pageSize) && pageSize > 0 ? Math.floor(pageSize) : MATCH_PAGE_SIZE
  const safePage = Number.isFinite(page) && page >= 1 ? Math.floor(page) : 1
  const begIndex = (safePage - 1) * size
  return { page: safePage, begIndex, endIndex: begIndex + size - 1 }
}

/** 本次返回条数达到一页上限时认为可能还有下一页 */
export function hasNextPage(returnedCount: number, pageSize: number = MATCH_PAGE_SIZE): boolean {
  return Number.isFinite(returnedCount) && returnedCount >= pageSize
}

/** 分页器边界：只允许上一页 / 下一页逐页切换，且 nextAvailable 为 false 时不能向后翻 */
export function canGoToPage(currentPage: number, targetPage: number, nextAvailable: boolean): boolean {
  const current = Number.isFinite(currentPage) && currentPage >= 1 ? Math.floor(currentPage) : 1
  if (!Number.isInteger(targetPage) || targetPage < 1) return false
  if (targetPage === current - 1) return current > 1
  if (targetPage === current + 1) return nextAvailable
  return false
}
