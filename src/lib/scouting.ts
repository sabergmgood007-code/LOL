/**
 * 选人 / 局内十人情报（Seraphine 风格）的纯函数与示例数据：
 * - 段位徽章、段位简称与战力评分胶囊的色调
 * - 玩家风格标签、近期胜负、开黑分组与本地备注/预警条解析
 * - 把后端 scouting 快照与局内 5 秒 Live 快照合并成卡片视图模型
 * - 选人阶段发送到聊天室的单行队友简报
 * - 未进入选人/对局时的示例情报（含开黑分组 A/B、评级与避坑备注）
 */
import { rankEmblemFallbackUrl, rankEmblemUrl } from '@/lib/assets'
import { DEMO_BLUE_TEAM, DEMO_RED_TEAM, FALLBACK_CHAMPIONS } from '@/lib/demo'
import { formatNoteAlert, noteSentiment, shortPuuid, type NoteSentiment } from '@/lib/notes'
import { formatPercent } from '@/lib/stats'
import type {
  ChampionRecord,
  PlayerAnalysis,
  PlayerNote,
  PlayerSnapshot,
  PlayerTag,
  RankedQueue,
  RankedStats,
  ScoutedPlayer,
  ScoutingSnapshot,
  Side,
  TagKind,
} from '@/types/ipc'

// —— 英雄映射 ——

export interface ChampionBrief {
  alias: string
  name: string
}

export type ChampionResolver = (championId: number) => ChampionBrief

/** 优先使用后端英雄表（173 英雄），未加载时退回内置常用英雄兜底表 */
export function resolveChampionInfo(
  championId: number,
  champions: readonly ChampionRecord[],
): ChampionBrief {
  const found =
    champions.find((item) => item.id === championId) ??
    FALLBACK_CHAMPIONS.find((item) => item.id === championId)
  return found
    ? { alias: found.alias, name: found.name }
    : { alias: '', name: `英雄 #${championId}` }
}

// —— 段位 ——

const SOLO_QUEUE = 'RANKED_SOLO_5x5'
const FLEX_QUEUE = 'RANKED_FLEX_SR'

const TIER_SHORT_NAMES: Record<string, string> = {
  IRON: '黑铁',
  BRONZE: '黄铜',
  SILVER: '白银',
  GOLD: '黄金',
  PLATINUM: '铂金',
  EMERALD: '翡翠',
  DIAMOND: '钻石',
  MASTER: '大师',
  GRANDMASTER: '宗师',
  CHALLENGER: '王者',
}

const DIVISION_ROMAN: Record<string, string> = { I: 'Ⅰ', II: 'Ⅱ', III: 'Ⅲ', IV: 'Ⅳ' }

export function isPlacedQueue(queue: RankedQueue | null | undefined): queue is RankedQueue {
  if (!queue) return false
  const tier = queue.tier.trim().toUpperCase()
  return tier !== '' && tier !== 'UNRANKED'
}

/** 主展示段位：单双排已定级优先，其次灵活组排，再退回任意已定级队列 */
export function primaryRankQueue(ranked: RankedStats | null | undefined): RankedQueue | null {
  const placed = (ranked?.queueMap ?? []).filter(isPlacedQueue)
  return (
    placed.find((queue) => queue.queueType === SOLO_QUEUE) ??
    placed.find((queue) => queue.queueType === FLEX_QUEUE) ??
    placed[0] ??
    null
  )
}

export interface RankBadgeView {
  /** 小写段位键（用于 `rankEmblemUrl`） */
  tier: string
  /** 段位简称，例如 `超凡大师 Ⅰ` / `翡翠 Ⅱ` / `未定级` */
  short: string
  emblem: string
  emblemFallback: string
}

export function rankBadgeOf(ranked: RankedStats | null | undefined): RankBadgeView {
  const queue = primaryRankQueue(ranked)
  if (!queue) return { tier: '', short: '未定级', emblem: '', emblemFallback: '' }
  const rawTier = queue.tier.trim()
  const tier = rawTier.toLowerCase()
  const tierName = TIER_SHORT_NAMES[rawTier.toUpperCase()] ?? rawTier
  const rawDivision = queue.division?.trim() ?? ''
  const division = rawDivision ? (DIVISION_ROMAN[rawDivision.toUpperCase()] ?? rawDivision) : ''
  return {
    tier,
    short: division ? `${tierName} ${division}` : tierName,
    emblem: rankEmblemUrl(tier),
    emblemFallback: rankEmblemFallbackUrl(tier),
  }
}

// —— 战力评分胶囊 ——

export type TierTone = 'upper' | 'middle' | 'lower' | 'unknown'

/** 评级 → 胶囊配色：上等马（翡翠/金）、中等马（蓝）、下等马（暖红）、样本不足（中性） */
export function tierToneOf(tierLabel: string | null | undefined): TierTone {
  const label = (tierLabel ?? '').trim()
  if (label.includes('上等马')) return 'upper'
  if (label.includes('中等马')) return 'middle'
  if (label.includes('下等马')) return 'lower'
  return 'unknown'
}

/** 胶囊文案：`78 · 上等马`；样本不足时只展示文案 */
export function scoreCapsuleText(
  player: Pick<ScoutedPlayer, 'score' | 'tierLabel'>,
): string {
  const tier = player.tierLabel.trim() || '样本不足'
  if (tier === '样本不足' || !Number.isFinite(player.score) || player.score <= 0) return tier
  return `${Math.round(player.score)} · ${tier}`
}

// —— 风格标签 ——

const STYLE_TAG_LABELS: Record<TagKind, string> = {
  hot_streak: '连胜中',
  losing_streak: '连败中',
  one_trick: '绝活',
  aggressive: '激进',
  steady: '稳健',
}

export interface StyleTagView {
  kind: TagKind
  label: string
}

export function styleTagsOf(
  analysis: Pick<PlayerAnalysis, 'tags'> | null | undefined,
  championNameOf?: (championId: number) => string | null,
): StyleTagView[] {
  return (analysis?.tags ?? []).map((tag: PlayerTag) => {
    const base = STYLE_TAG_LABELS[tag.kind] ?? tag.kind
    if (tag.kind === 'one_trick' && tag.championId !== undefined) {
      const championName = championNameOf?.(tag.championId)?.trim()
      if (championName) return { kind: tag.kind, label: `${base}·${championName}` }
    }
    return { kind: tag.kind, label: base }
  })
}

// —— 开黑分组 ——

export const PREMADE_TONE_COUNT = 4

/** 把后端分组字母 A/B/C… 映射到主题安全的徽章色板序号 0..3 */
export function premadeToneOf(group: string | null | undefined): number {
  const code = (group ?? '').trim().toUpperCase().charCodeAt(0)
  if (!Number.isFinite(code) || code < 65) return 0
  return (code - 65) % PREMADE_TONE_COUNT
}

// —— 本地备注 ——

export interface PlayerNoteView {
  note: PlayerNote | null
  tone: NoteSentiment
  /** `避坑：上次一级送一血挂机` */
  text: string
  /** 带图标前缀的预警条文案，例如 `⚠ 避坑：上次一级送一血挂机` */
  alertText: string
}

/** 备注优先级：本地备注库 > 快照附带的备注；用于弹窗回填与卡片预警条 */
export function resolvePlayerNote(
  player: Pick<ScoutedPlayer, 'puuid' | 'note'>,
  lookup?: (puuid: string) => PlayerNote | null,
): PlayerNoteView {
  const found = lookup?.(player.puuid) ?? player.note ?? null
  if (!found) return { note: null, tone: 'neutral', text: '', alertText: '' }
  const tag = found.tag.trim()
  const body = found.note.trim()
  if (!tag && !body) return { note: null, tone: 'neutral', text: '', alertText: '' }
  const text = formatNoteAlert(found)
  // 只有标签为空时才看正文关键词，避免「大腿：从不坑」被正文里的「坑」误判成避坑
  const tone = noteSentiment(tag || body)
  const prefix = tone === 'danger' ? '⚠ ' : tone === 'positive' ? '★ ' : 'ℹ '
  return { note: found, tone, text, alertText: `${prefix}${text}` }
}

// —— 局内 5 秒快照与 scouting 合并 ——

export interface BoardMetrics {
  kills: number
  deaths: number
  assists: number
  kda: number
  creepScore: number
  wardScore?: number
  isDead: boolean
  respawnsInSecs: number | null
}

function metricsOfSnapshot(player: PlayerSnapshot): BoardMetrics {
  return {
    kills: player.kills,
    deaths: player.deaths,
    assists: player.assists,
    kda: player.kda,
    creepScore: player.creepScore,
    wardScore: player.wardScore,
    isDead: player.isDead,
    respawnsInSecs: player.respawnsInSecs,
  }
}

/** 召唤师名归一化：忽略 `#标签` 后缀与大小写（LCU 与 Live Client API 的取名口径不同） */
function summonerKey(name: string | null | undefined): string {
  return ((name ?? '').split('#')[0] ?? '').trim().toLowerCase()
}

/** 按同侧 + 归一化召唤师名匹配局内实时数据；匹配不到返回 null */
export function matchLiveMetrics(
  player: Pick<ScoutedPlayer, 'side' | 'summonerName' | 'analysis'>,
  livePlayers: readonly PlayerSnapshot[] | null | undefined,
): BoardMetrics | null {
  if (!livePlayers || livePlayers.length === 0) return null
  const candidates = livePlayers.filter((item) => item.side === player.side)
  if (candidates.length === 0) return null
  const target = summonerKey(player.summonerName || player.analysis?.displayName || '')
  if (!target) return null
  const exact = candidates.find((item) => summonerKey(item.summonerName) === target)
  if (exact) return metricsOfSnapshot(exact)
  const fuzzy = candidates.find((item) => {
    const key = summonerKey(item.summonerName)
    return key !== '' && (key.startsWith(target) || target.startsWith(key))
  })
  return fuzzy ? metricsOfSnapshot(fuzzy) : null
}

/** 预览示例的局内 KDA/补刀：沿用旧示例对局的双方数据，按英雄别名匹配 */
export function demoMetricsOf(side: Side, alias: string): BoardMetrics | null {
  const team = side === 'blue' ? DEMO_BLUE_TEAM : DEMO_RED_TEAM
  const source = team.find((item) => item.alias === alias)
  if (!source) return null
  return {
    kills: source.kills,
    deaths: source.deaths,
    assists: source.assists,
    kda: source.kda,
    creepScore: source.creepScore,
    isDead: false,
    respawnsInSecs: null,
  }
}

// —— 卡片视图模型 ——

export interface BoardBuildOptions {
  championOf: ChampionResolver
  noteOf?: (puuid: string) => PlayerNote | null
  livePlayers?: readonly PlayerSnapshot[] | null
  demoMetricsOf?: (side: Side, alias: string) => BoardMetrics | null
}

export interface BoardPlayer {
  id: string
  puuid: string
  side: Side
  championId: number
  championAlias: string
  championName: string
  summonerName: string
  isSelf: boolean
  rankShort: string
  rankTier: string
  rankEmblem: string
  rankEmblemFallback: string
  winRateText: string
  games: number
  score: number
  scoreText: string
  tierLabel: string
  tierTone: TierTone
  premadeGroup: string | null
  premadeTone: number
  styleTags: StyleTagView[]
  recentResults: boolean[]
  /** 局内实时（或示例）K/D/A、补刀；选人阶段尚未开局时为 null */
  live: BoardMetrics | null
  kills: number
  deaths: number
  assists: number
  creepScore: number
  kda: number
  noteView: PlayerNoteView
  historyUnavailable: boolean
}

function toBoardPlayer(
  player: ScoutedPlayer,
  options: BoardBuildOptions,
  index: number,
  side: Side,
): BoardPlayer {
  const info = options.championOf(player.championId)
  const live =
    options.demoMetricsOf?.(side, info.alias) ??
    matchLiveMetrics({ ...player, side }, options.livePlayers) ??
    null
  const analysis = player.analysis
  const rank = rankBadgeOf(player.ranked)
  const tierLabel = player.tierLabel.trim() || '样本不足'
  const summonerName =
    player.summonerName.trim() || analysis.displayName?.trim() || shortPuuid(player.puuid)
  return {
    id: `${side}-${player.puuid || index}-${player.championId}`,
    puuid: player.puuid,
    side,
    championId: player.championId,
    championAlias: info.alias,
    championName: info.name,
    summonerName,
    isSelf: player.isSelf,
    rankShort: rank.short,
    rankTier: rank.tier,
    rankEmblem: rank.emblem,
    rankEmblemFallback: rank.emblemFallback,
    winRateText:
      analysis.games > 0 && Number.isFinite(analysis.winRate)
        ? formatPercent(analysis.winRate * 100)
        : '--',
    games: analysis.games,
    score: player.score,
    scoreText: scoreCapsuleText({ score: player.score, tierLabel }),
    tierLabel,
    tierTone: tierToneOf(tierLabel),
    premadeGroup: player.premadeGroup?.trim() || null,
    premadeTone: premadeToneOf(player.premadeGroup),
    styleTags: styleTagsOf(analysis, (championId) => options.championOf(championId).name),
    recentResults: (analysis.recentResults ?? []).slice(0, 5),
    live,
    kills: live?.kills ?? 0,
    deaths: live?.deaths ?? 0,
    assists: live?.assists ?? 0,
    creepScore: live?.creepScore ?? 0,
    kda: live?.kda ?? (Number.isFinite(analysis.kda) ? analysis.kda : 0),
    noteView: resolvePlayerNote({ puuid: player.puuid, note: player.note }, options.noteOf),
    historyUnavailable: player.historyUnavailable,
  }
}

/** 把 scouting 快照按蓝/红两队转换为卡片视图模型，并合并局内实时数据与本地备注 */
export function buildBoardPlayers(
  snapshot: ScoutingSnapshot,
  options: BoardBuildOptions,
): { blue: BoardPlayer[]; red: BoardPlayer[] } {
  return {
    blue: (snapshot.blueTeam ?? []).map((player, index) =>
      toBoardPlayer(player, options, index, 'blue'),
    ),
    red: (snapshot.redTeam ?? []).map((player, index) =>
      toBoardPlayer(player, options, index, 'red'),
    ),
  }
}

// —— 选人聊天室队友简报 ——

const BRIEF_TAG_NAMES: Record<TagKind, string> = {
  hot_streak: '连胜',
  losing_streak: '连败',
  one_trick: '绝活',
  aggressive: '激进',
  steady: '稳健',
}

function sanitizeOneLine(text: string): string {
  return text.replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim()
}

function briefPlayer(
  player: ScoutedPlayer,
  championOf: ChampionResolver,
  noteOf?: (puuid: string) => PlayerNote | null,
): string {
  const champion = sanitizeOneLine(championOf(player.championId).name)
  const tier = player.tierLabel.trim() || '样本不足'
  const rating = tier === '样本不足' ? tier : `${player.score}分${tier}`
  const details: string[] = []
  for (const tag of player.analysis?.tags ?? []) {
    const label = BRIEF_TAG_NAMES[tag.kind]
    if (label) details.push(label)
  }
  if (player.premadeGroup?.trim()) details.push(`${player.premadeGroup.trim()}组`)
  const noteView = resolvePlayerNote(player, noteOf)
  if (noteView.note) {
    if (noteView.tone === 'danger') details.push('避坑')
    else if (noteView.tone === 'positive') details.push('大腿')
  }
  const unique = [...new Set(details.filter(Boolean))]
  return unique.length > 0 ? `${champion}${rating}(${unique.join('/')})` : `${champion}${rating}`
}

/**
 * 拼一条可直接发到选人聊天室的单行简报：
 * 我方 5 人（评分/评级 + 标签 + 开黑组 + 避坑/大腿标记）+ 敌方评分最高的 2 人。
 */
export function buildTeamBrief(
  snapshot: ScoutingSnapshot,
  championOf: ChampionResolver,
  noteOf?: (puuid: string) => PlayerNote | null,
): string {
  const ownTeam = snapshot.selfSide === 'red' ? snapshot.redTeam : snapshot.blueTeam
  const enemyTeam = snapshot.selfSide === 'red' ? snapshot.blueTeam : snapshot.redTeam
  const segments: string[] = []
  if (ownTeam.length > 0) {
    const own = ownTeam.map((player) => briefPlayer(player, championOf, noteOf)).join('、')
    segments.push(`我方：${own}`)
  }
  const threats = [...enemyTeam]
    .filter((player) => player.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 2)
  if (threats.length > 0) {
    segments.push(`敌方重点：${threats.map((player) => briefPlayer(player, championOf, noteOf)).join('、')}`)
  }
  if (segments.length === 0) return ''
  return sanitizeOneLine(`[选人情报] ${segments.join('；')}`)
}

// —— 示例情报数据 ——

const DEMO_NOTE_UPDATED_AT = 1_790_000_000_000

interface DemoScoutSeed {
  puuid: string
  summonerName: string
  championId: number
  side: Side
  tier: string
  division: string
  leaguePoints: number
  games: number
  wins: number
  kda: number
  currentStreak: number
  tags: PlayerTag[]
  radar: PlayerAnalysis['radar']
  recentResults: boolean[]
  score: number
  tierLabel: string
  assignedPosition: string
  premadeGroup?: string | null
  isSelf?: boolean
  note?: PlayerNote | null
}

function demoRanked(seed: DemoScoutSeed): RankedStats {
  return {
    queueMap: [
      {
        queueType: SOLO_QUEUE,
        tier: seed.tier,
        division: seed.division,
        leaguePoints: seed.leaguePoints,
        wins: seed.wins,
        losses: Math.max(0, seed.games - seed.wins),
      },
    ],
  }
}

function demoScouted(seed: DemoScoutSeed): ScoutedPlayer {
  const winRate = seed.games > 0 ? seed.wins / seed.games : 0
  const pickGames = Math.max(1, Math.round(seed.games * 0.6))
  const pickWins = Math.min(pickGames, Math.round(seed.wins * 0.6))
  return {
    puuid: seed.puuid,
    summonerName: seed.summonerName,
    profileIconId: 0,
    side: seed.side,
    championId: seed.championId,
    assignedPosition: seed.assignedPosition,
    isSelf: seed.isSelf === true,
    ranked: demoRanked(seed),
    analysis: {
      puuid: seed.puuid,
      displayName: seed.summonerName,
      games: seed.games,
      wins: seed.wins,
      winRate,
      kda: seed.kda,
      currentStreak: seed.currentStreak,
      tags: seed.tags,
      championPicks: [{ championId: seed.championId, games: pickGames, wins: pickWins }],
      radar: seed.radar,
      recentResults: seed.recentResults,
    },
    score: seed.score,
    tierLabel: seed.tierLabel,
    premadeGroup: seed.premadeGroup ?? null,
    note: seed.note ?? null,
    historyUnavailable: false,
  }
}

const DEMO_BLUE_SEEDS: DemoScoutSeed[] = [
  {
    puuid: 'demo-puuid-0001-aaaa-aaaa-000000000001',
    summonerName: '暗裔剑魔',
    championId: 266,
    side: 'blue',
    tier: 'GOLD',
    division: 'IV',
    leaguePoints: 42,
    games: 14,
    wins: 5,
    kda: 1.9,
    currentStreak: -3,
    tags: [{ kind: 'losing_streak' }],
    radar: { offense: 52, survival: 35, farm: 55, vision: 40, teamwork: 42, consistency: 35 },
    recentResults: [false, false, false, true, false],
    score: 44,
    tierLabel: '下等马',
    assignedPosition: 'TOP',
    note: {
      puuid: 'demo-puuid-0001-aaaa-aaaa-000000000001',
      tag: '避坑',
      note: '上次一级送一血挂机',
      updatedAt: DEMO_NOTE_UPDATED_AT,
    },
  },
  {
    puuid: 'demo-puuid-0002-aaaa-aaaa-000000000002',
    summonerName: '暗夜猎手',
    championId: 64,
    side: 'blue',
    tier: 'DIAMOND',
    division: 'II',
    leaguePoints: 66,
    games: 16,
    wins: 9,
    kda: 3.6,
    currentStreak: 1,
    tags: [{ kind: 'steady' }],
    radar: { offense: 66, survival: 62, farm: 58, vision: 64, teamwork: 70, consistency: 68 },
    recentResults: [true, false, true, true, false],
    score: 68,
    tierLabel: '中等马',
    assignedPosition: 'JUNGLE',
    premadeGroup: 'A',
  },
  {
    puuid: 'demo-puuid-0003-aaaa-aaaa-000000000003',
    summonerName: 'Akari_Sora',
    championId: 103,
    side: 'blue',
    tier: 'EMERALD',
    division: 'II',
    leaguePoints: 54,
    games: 14,
    wins: 9,
    kda: 5.2,
    currentStreak: 3,
    tags: [{ kind: 'hot_streak' }, { kind: 'one_trick', championId: 103 }],
    radar: { offense: 84, survival: 72, farm: 78, vision: 70, teamwork: 82, consistency: 80 },
    recentResults: [true, true, true, false, true],
    score: 86,
    tierLabel: '上等马',
    assignedPosition: 'MIDDLE',
    premadeGroup: 'A',
    isSelf: true,
  },
  {
    puuid: 'demo-puuid-0004-aaaa-aaaa-000000000004',
    summonerName: '圣枪游侠',
    championId: 236,
    side: 'blue',
    tier: 'EMERALD',
    division: 'I',
    leaguePoints: 78,
    games: 14,
    wins: 8,
    kda: 4.8,
    currentStreak: 2,
    tags: [{ kind: 'aggressive' }],
    radar: { offense: 82, survival: 64, farm: 80, vision: 58, teamwork: 66, consistency: 60 },
    recentResults: [true, false, true, false, true],
    score: 76,
    tierLabel: '上等马',
    assignedPosition: 'BOTTOM',
  },
  {
    puuid: 'demo-puuid-0005-aaaa-aaaa-000000000005',
    summonerName: '星界游侠',
    championId: 44,
    side: 'blue',
    tier: 'PLATINUM',
    division: 'I',
    leaguePoints: 24,
    games: 12,
    wins: 6,
    kda: 3.4,
    currentStreak: 0,
    tags: [{ kind: 'steady' }],
    radar: { offense: 40, survival: 66, farm: 42, vision: 74, teamwork: 82, consistency: 66 },
    recentResults: [false, true, true, false, true],
    score: 58,
    tierLabel: '中等马',
    assignedPosition: 'UTILITY',
  },
]

const DEMO_RED_SEEDS: DemoScoutSeed[] = [
  {
    puuid: 'demo-puuid-0006-bbbb-bbbb-000000000006',
    summonerName: '武器大师',
    championId: 24,
    side: 'red',
    tier: 'GOLD',
    division: 'I',
    leaguePoints: 88,
    games: 15,
    wins: 5,
    kda: 1.7,
    currentStreak: -4,
    tags: [{ kind: 'losing_streak' }],
    radar: { offense: 48, survival: 38, farm: 52, vision: 30, teamwork: 36, consistency: 30 },
    recentResults: [false, true, false, false, false],
    score: 38,
    tierLabel: '下等马',
    assignedPosition: 'TOP',
  },
  {
    puuid: 'demo-puuid-0007-bbbb-bbbb-000000000007',
    summonerName: '破败之王',
    championId: 234,
    side: 'red',
    tier: 'MASTER',
    division: 'II',
    leaguePoints: 210,
    games: 13,
    wins: 7,
    kda: 3.4,
    currentStreak: 0,
    tags: [{ kind: 'one_trick', championId: 234 }],
    radar: { offense: 72, survival: 58, farm: 68, vision: 56, teamwork: 60, consistency: 56 },
    recentResults: [true, false, true, false, true],
    score: 64,
    tierLabel: '中等马',
    assignedPosition: 'JUNGLE',
    premadeGroup: 'B',
  },
  {
    puuid: 'demo-puuid-0008-bbbb-bbbb-000000000008',
    summonerName: '暗黑元首',
    championId: 134,
    side: 'red',
    tier: 'MASTER',
    division: 'I',
    leaguePoints: 312,
    games: 13,
    wins: 8,
    kda: 4.4,
    currentStreak: 3,
    tags: [{ kind: 'hot_streak' }, { kind: 'aggressive' }],
    radar: { offense: 86, survival: 64, farm: 78, vision: 62, teamwork: 68, consistency: 74 },
    recentResults: [true, true, true, false, true],
    score: 82,
    tierLabel: '上等马',
    assignedPosition: 'MIDDLE',
    premadeGroup: 'B',
  },
  {
    puuid: 'demo-puuid-0009-bbbb-bbbb-000000000009',
    summonerName: '探险家',
    championId: 81,
    side: 'red',
    tier: 'DIAMOND',
    division: 'I',
    leaguePoints: 40,
    games: 13,
    wins: 7,
    kda: 4.1,
    currentStreak: 1,
    tags: [{ kind: 'aggressive' }],
    radar: { offense: 76, survival: 58, farm: 74, vision: 54, teamwork: 62, consistency: 58 },
    recentResults: [true, false, true, false, true],
    score: 62,
    tierLabel: '中等马',
    assignedPosition: 'BOTTOM',
  },
  {
    puuid: 'demo-puuid-0010-bbbb-bbbb-000000000010',
    summonerName: '光辉女郎',
    championId: 99,
    side: 'red',
    tier: 'PLATINUM',
    division: 'II',
    leaguePoints: 35,
    games: 12,
    wins: 6,
    kda: 2.9,
    currentStreak: -1,
    tags: [{ kind: 'steady' }],
    radar: { offense: 54, survival: 52, farm: 46, vision: 70, teamwork: 72, consistency: 58 },
    recentResults: [false, true, false, true, false],
    score: 55,
    tierLabel: '中等马',
    assignedPosition: 'UTILITY',
  },
]

const QUEUE_LABELS: Record<number, string> = {
  400: '普通征召',
  420: '单双排位',
  430: '普通匹配',
  440: '灵活组排',
  450: '极地大乱斗',
  490: '快速模式',
  1700: '斗魂竞技场',
  2400: '海克斯大乱斗',
}

/** 对局队列中文名：优先按 queueId 映射，未知队列退回 gameMode 原名 */
export function scoutingQueueLabel(queueId: number, gameMode?: string | null): string {
  const label = QUEUE_LABELS[queueId]
  if (label) return label
  const mode = (gameMode ?? '').trim()
  if (!mode) return '未知模式'
  if (mode === 'CLASSIC') return '经典模式'
  if (mode === 'ARAM') return '极地大乱斗'
  return mode
}

/** 无对局 / 无 Tauri 预览时的选人阶段十人示例情报 */
export const DEMO_SCOUTING: ScoutingSnapshot = {
  stage: 'champ_select',
  queueId: 420,
  gameMode: 'CLASSIC',
  selfSide: 'blue',
  blueTeam: DEMO_BLUE_SEEDS.map(demoScouted),
  redTeam: DEMO_RED_SEEDS.map(demoScouted),
  computedInMs: 42,
}
