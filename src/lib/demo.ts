/**
 * 界面示例数据与兜底静态表。
 * 真实战绩 / 对位分析接口尚未接入，首页、战绩查询、对局分析在无真实数据时统一使用这里的示例，
 * 并在界面上明确标注「示例数据」。英雄兜底表只在未连接后端时使用。
 */
import type { RadarScores } from '@/types/analysis'
import type { ChampionRecord, Side } from '@/types/ipc'

export const CURRENT_SUMMONER_DISPLAY = 'Akari_Sora'

/** 后端不可用（或浏览器预览）时的英雄兜底表：字段与 ChampionRecord 完全一致 */
export const FALLBACK_CHAMPIONS: ChampionRecord[] = [
  { id: 103, alias: 'Ahri', name: '阿狸' },
  { id: 234, alias: 'Viego', name: '佛耶戈' },
  { id: 81, alias: 'Ezreal', name: '伊泽瑞尔' },
  { id: 64, alias: 'LeeSin', name: '盲僧' },
  { id: 99, alias: 'Lux', name: '拉克丝' },
  { id: 266, alias: 'Aatrox', name: '亚托克斯' },
  { id: 134, alias: 'Syndra', name: '辛德拉' },
  { id: 236, alias: 'Lucian', name: '卢锡安' },
  { id: 44, alias: 'Taric', name: '塔里克' },
  { id: 24, alias: 'Jax', name: '贾克斯' },
  { id: 157, alias: 'Yasuo', name: '亚索' },
  { id: 222, alias: 'Jinx', name: '金克丝' },
  { id: 145, alias: 'KaiSa', name: '卡莎' },
  { id: 412, alias: 'Thresh', name: '锤石' },
  { id: 92, alias: 'Riven', name: '锐雯' },
  { id: 202, alias: 'Jhin', name: '烬' },
  { id: 55, alias: 'Katarina', name: '卡特琳娜' },
  { id: 122, alias: 'Darius', name: '德莱厄斯' },
  { id: 141, alias: 'Kayn', name: '凯隐' },
  { id: 84, alias: 'Akali', name: '阿卡丽' },
  { id: 17, alias: 'Teemo', name: '提莫' },
  { id: 16, alias: 'Soraka', name: '索拉卡' },
]

const CHAMPION_ALIAS_TO_NAME = new Map(FALLBACK_CHAMPIONS.map((item) => [item.alias, item.name]))
const CHAMPION_ALIAS_TO_ID = new Map(FALLBACK_CHAMPIONS.map((item) => [item.alias, item.id]))

/** 把 Live Client 返回的英文英雄别名翻译成中文名；未知别名原样返回 */
export function localChampionName(alias: string): string {
  return CHAMPION_ALIAS_TO_NAME.get(alias) ?? alias
}

/** 内置兜底表里的英雄 ID，未知别名返回 0 */
export function fallbackChampionId(alias: string): number {
  return CHAMPION_ALIAS_TO_ID.get(alias) ?? 0
}

export interface SummonerSpellInfo {
  key: string
  name: string
  cooldownSecs: number
}

/** 召唤师技能中文名与冷却时间 */
export const SUMMONER_SPELLS: Record<string, SummonerSpellInfo> = {
  SummonerFlash: { key: 'SummonerFlash', name: '闪现', cooldownSecs: 300 },
  SummonerDot: { key: 'SummonerDot', name: '引燃', cooldownSecs: 180 },
  SummonerTeleport: { key: 'SummonerTeleport', name: '传送', cooldownSecs: 360 },
  SummonerHeal: { key: 'SummonerHeal', name: '治疗术', cooldownSecs: 240 },
  SummonerBarrier: { key: 'SummonerBarrier', name: '屏障', cooldownSecs: 180 },
  SummonerExhaust: { key: 'SummonerExhaust', name: '虚弱', cooldownSecs: 210 },
  SummonerGhost: { key: 'SummonerGhost', name: '疾跑', cooldownSecs: 210 },
  SummonerCleanse: { key: 'SummonerCleanse', name: '净化', cooldownSecs: 210 },
  SummonerSmite: { key: 'SummonerSmite', name: '惩戒', cooldownSecs: 15 },
}

export function spellName(key: string): string {
  return SUMMONER_SPELLS[key]?.name ?? key
}

/** 示例装备中文名（仅用于 title / aria-label，图标走腾讯 CDN 的物品 ID） */
export const ITEM_NAMES: Record<number, string> = {
  6655: '卢登的激荡',
  3020: '法师之靴',
  3089: '灭世者的死亡之帽',
  3135: '虚空之杖',
  3157: '中娅沙漏',
  3165: '莫雷洛秘典',
  4645: '影焰',
  3116: '瑞莱的冰晶节杖',
  6653: '兰德里的苦楚',
  6692: '星蚀',
  3047: '铁板靴',
  6333: '死亡之舞',
  3053: '斯特拉克的挑战护手',
  3071: '黑色切割者',
  3078: '三相之力',
  3742: '亡者的板甲',
  3068: '日炎圣盾',
  3143: '兰顿之兆',
  3111: '水银之靴',
  3153: '破败王者之刃',
  6672: '不朽盾弓',
  3031: '无尽之刃',
  3006: '狂战士胫甲',
  3036: '多米尼克领主的致意',
  3072: '饮血剑',
  3033: '凡性的提醒',
  3117: '轻灵之靴',
  3102: '女妖面纱',
  3158: '明朗之靴',
  3083: '狂徒铠甲',
  3340: '侦查守卫',
  3363: '远见改造',
  3364: '神谕透镜',
  2055: '控制守卫',
}

export function itemName(itemId: number): string {
  return ITEM_NAMES[itemId] ?? `装备 ${itemId}`
}

export interface PopularChampion {
  alias: string
  name: string
  winRate: number
  kda: number
  games: number
}

/** 首页「常用英雄」与战绩页排行的示例英雄 */
export const DEMO_FAVORITE_CHAMPIONS: readonly PopularChampion[] = [
  { alias: 'Ahri', name: '阿狸', winRate: 58.6, kda: 4.2, games: 32 },
  { alias: 'Viego', name: '佛耶戈', winRate: 55.2, kda: 3.6, games: 21 },
  { alias: 'Ezreal', name: '伊泽瑞尔', winRate: 52.8, kda: 3.9, games: 18 },
]

export type MatchMode = 'solo' | 'flex' | 'aram'
export type MatchOutcome = 'win' | 'loss'
export type MatchSeason = 'S15' | 'S14'

export const MATCH_MODE_LABELS: Record<MatchMode, string> = {
  solo: '排位单双',
  flex: '组队灵活',
  aram: '大乱斗',
}

export const MATCH_MODE_DETAIL: Record<MatchMode, string> = {
  solo: '单双排位',
  flex: '灵活组排',
  aram: '极地大乱斗',
}

export interface MatchEconomyDiff {
  labels: string[]
  /** 我方对位经济差（正数） */
  ally: number[]
  /** 对方对位经济差（负数） */
  enemy: number[]
}

export interface DemoMatch {
  id: string
  season: MatchSeason
  outcome: MatchOutcome
  mvp: boolean
  summonerName: string
  championAlias: string
  championName: string
  mode: MatchMode
  durationSecs: number
  kda: { kills: number; deaths: number; assists: number }
  cs: number
  csPerMin: number
  gold: number
  /** 团队伤害占比，0..1 */
  damageShare: number
  visionScore: number
  spells: [string, string]
  runes: [string, string]
  items: number[]
  trinket: number
  radar: RadarScores
  economy: MatchEconomyDiff
}

/** 7 条示例战绩；真实战绩接口接入前仅用于展示交互 */
export const DEMO_MATCHES: readonly DemoMatch[] = [
  {
    id: 'm1',
    season: 'S15',
    outcome: 'win',
    mvp: true,
    summonerName: CURRENT_SUMMONER_DISPLAY,
    championAlias: 'Ahri',
    championName: '阿狸',
    mode: 'solo',
    durationSecs: 1815,
    kda: { kills: 12, deaths: 2, assists: 9 },
    cs: 224,
    csPerMin: 7.4,
    gold: 16200,
    damageShare: 0.339,
    visionScore: 26,
    spells: ['SummonerFlash', 'SummonerDot'],
    runes: ['电刑', '启迪'],
    items: [6655, 3020, 3089, 3135, 4645, 3157],
    trinket: 3340,
    radar: { offense: 86, survival: 62, farm: 82, vision: 68, consistency: 74, teamwork: 80 },
    economy: {
      labels: ['10:00', '14:00', '18:00', '22:00', '26:00', '30:00'],
      ally: [0, 220, 540, 780, 1120, 1460],
      enemy: [0, -120, -260, -340, -520, -610],
    },
  },
  {
    id: 'm2',
    season: 'S15',
    outcome: 'loss',
    mvp: false,
    summonerName: CURRENT_SUMMONER_DISPLAY,
    championAlias: 'Viego',
    championName: '佛耶戈',
    mode: 'solo',
    durationSecs: 1580,
    kda: { kills: 6, deaths: 7, assists: 4 },
    cs: 188,
    csPerMin: 6.1,
    gold: 12100,
    damageShare: 0.274,
    visionScore: 21,
    spells: ['SummonerFlash', 'SummonerSmite'],
    runes: ['征服者', '精密'],
    items: [6692, 3047, 6333, 3053, 3071, 3742],
    trinket: 3364,
    radar: { offense: 66, survival: 74, farm: 68, vision: 60, consistency: 55, teamwork: 62 },
    economy: {
      labels: ['10:00', '14:00', '18:00', '22:00', '26:00', '30:00'],
      ally: [0, -180, -320, -650, -420, -890],
      enemy: [0, 150, 380, 720, 860, 1180],
    },
  },
  {
    id: 'm3',
    season: 'S15',
    outcome: 'win',
    mvp: false,
    summonerName: CURRENT_SUMMONER_DISPLAY,
    championAlias: 'Ezreal',
    championName: '伊泽瑞尔',
    mode: 'flex',
    durationSecs: 1945,
    kda: { kills: 9, deaths: 3, assists: 11 },
    cs: 286,
    csPerMin: 7.8,
    gold: 17400,
    damageShare: 0.374,
    visionScore: 24,
    spells: ['SummonerFlash', 'SummonerHeal'],
    runes: ['征服者', '精密'],
    items: [3153, 3006, 6672, 3031, 3036, 3072],
    trinket: 3340,
    radar: { offense: 84, survival: 70, farm: 88, vision: 66, consistency: 78, teamwork: 76 },
    economy: {
      labels: ['10:00', '14:00', '18:00', '22:00', '26:00', '30:00'],
      ally: [0, 180, 420, 680, 940, 1280],
      enemy: [0, -90, -210, -300, -460, -520],
    },
  },
  {
    id: 'm4',
    season: 'S15',
    outcome: 'loss',
    mvp: false,
    summonerName: CURRENT_SUMMONER_DISPLAY,
    championAlias: 'Lux',
    championName: '拉克丝',
    mode: 'aram',
    durationSecs: 1120,
    kda: { kills: 11, deaths: 8, assists: 14 },
    cs: 62,
    csPerMin: 3.3,
    gold: 10800,
    damageShare: 0.325,
    visionScore: 12,
    spells: ['SummonerFlash', 'SummonerDot'],
    runes: ['奥术彗星', '巫术'],
    items: [6655, 4645, 3089, 3135, 3020, 3157],
    trinket: 2055,
    radar: { offense: 78, survival: 48, farm: 42, vision: 34, consistency: 58, teamwork: 72 },
    economy: {
      labels: ['04:00', '06:00', '08:00', '10:00', '12:00', '14:00'],
      ally: [0, 120, -80, 140, -60, -220],
      enemy: [0, -60, 90, -40, 120, 260],
    },
  },
  {
    id: 'm5',
    season: 'S15',
    outcome: 'win',
    mvp: true,
    summonerName: CURRENT_SUMMONER_DISPLAY,
    championAlias: 'Yasuo',
    championName: '亚索',
    mode: 'solo',
    durationSecs: 1685,
    kda: { kills: 15, deaths: 5, assists: 6 },
    cs: 254,
    csPerMin: 8.4,
    gold: 18600,
    damageShare: 0.352,
    visionScore: 19,
    spells: ['SummonerFlash', 'SummonerExhaust'],
    runes: ['征服者', '精密'],
    items: [6672, 3006, 3031, 3033, 3072, 3153],
    trinket: 3340,
    radar: { offense: 92, survival: 66, farm: 86, vision: 58, consistency: 76, teamwork: 64 },
    economy: {
      labels: ['10:00', '14:00', '18:00', '22:00', '26:00', '30:00'],
      ally: [0, 260, 610, 920, 1340, 1710],
      enemy: [0, -140, -280, -310, -490, -720],
    },
  },
  {
    id: 'm6',
    season: 'S15',
    outcome: 'win',
    mvp: false,
    summonerName: CURRENT_SUMMONER_DISPLAY,
    championAlias: 'Jinx',
    championName: '金克丝',
    mode: 'flex',
    durationSecs: 2010,
    kda: { kills: 10, deaths: 4, assists: 13 },
    cs: 312,
    csPerMin: 8.7,
    gold: 19800,
    damageShare: 0.388,
    visionScore: 29,
    spells: ['SummonerFlash', 'SummonerBarrier'],
    runes: ['致命节奏', '精密'],
    items: [3006, 6672, 3031, 3036, 3033, 3072],
    trinket: 3340,
    radar: { offense: 88, survival: 60, farm: 90, vision: 72, consistency: 80, teamwork: 78 },
    economy: {
      labels: ['10:00', '14:00', '18:00', '22:00', '26:00', '30:00'],
      ally: [0, 150, 380, 720, 1180, 1520],
      enemy: [0, -110, -190, -360, -420, -560],
    },
  },
  {
    id: 'm7',
    season: 'S15',
    outcome: 'loss',
    mvp: false,
    summonerName: CURRENT_SUMMONER_DISPLAY,
    championAlias: 'KaiSa',
    championName: '卡莎',
    mode: 'solo',
    durationSecs: 1495,
    kda: { kills: 5, deaths: 8, assists: 5 },
    cs: 221,
    csPerMin: 7.1,
    gold: 13900,
    damageShare: 0.292,
    visionScore: 23,
    spells: ['SummonerFlash', 'SummonerHeal'],
    runes: ['致命节奏', '精密'],
    items: [3153, 3006, 6672, 3036, 3031, 3111],
    trinket: 3340,
    radar: { offense: 72, survival: 54, farm: 78, vision: 62, consistency: 60, teamwork: 66 },
    economy: {
      labels: ['10:00', '14:00', '18:00', '22:00', '26:00', '30:00'],
      ally: [0, -100, -260, -480, -720, -980],
      enemy: [0, 160, 340, 620, 880, 1120],
    },
  },
]

/** 首页「近期数据趋势」示例：胜率与参团率两条折线 */
export const DEMO_TREND = {
  labels: ['1月', '2月', '3月', '4月', '5月', '6月'],
  series: [
    { name: '胜率 %', values: [52, 56, 50, 60, 55, 58.6] },
    { name: '参团率 %', values: [62, 66, 58, 71, 68, 72] },
  ],
}

export type LiveStatusTone = 'good' | 'warn'

export interface DemoLivePlayer {
  id: string
  side: Side
  alias: string
  championName: string
  summonerName: string
  rankText: string
  winRate: number
  statusText: string
  statusTone: LiveStatusTone
  kills: number
  deaths: number
  assists: number
  creepScore: number
  kda: number
  spells: [string, string]
}

/** 对局分析示例预览：双方各 5 人，顺序与真实 LiveSnapshot 的蓝方在前、红方在后一致 */
export const DEMO_BLUE_TEAM: readonly DemoLivePlayer[] = [
  {
    id: 'blue-0',
    side: 'blue',
    alias: 'Ahri',
    championName: '阿狸',
    summonerName: 'Akari_Sora',
    rankText: '超凡大师 I',
    winRate: 58.6,
    statusText: '连胜中',
    statusTone: 'good',
    kills: 14,
    deaths: 2,
    assists: 11,
    creepScore: 224,
    kda: 8.5,
    spells: ['SummonerFlash', 'SummonerDot'],
  },
  {
    id: 'blue-1',
    side: 'blue',
    alias: 'LeeSin',
    championName: '盲僧',
    summonerName: '暗夜猎手',
    rankText: '璀璨钻石 II',
    winRate: 54.2,
    statusText: '状态良好',
    statusTone: 'good',
    kills: 9,
    deaths: 3,
    assists: 12,
    creepScore: 178,
    kda: 4.6,
    spells: ['SummonerFlash', 'SummonerSmite'],
  },
  {
    id: 'blue-2',
    side: 'blue',
    alias: 'Lucian',
    championName: '卢锡安',
    summonerName: '圣枪游侠',
    rankText: '流光翡翠 I',
    winRate: 56.0,
    statusText: '连胜中',
    statusTone: 'good',
    kills: 11,
    deaths: 4,
    assists: 8,
    creepScore: 241,
    kda: 4.8,
    spells: ['SummonerFlash', 'SummonerHeal'],
  },
  {
    id: 'blue-3',
    side: 'blue',
    alias: 'Taric',
    championName: '塔里克',
    summonerName: '星界游侠',
    rankText: '华贵铂金 I',
    winRate: 52.4,
    statusText: '状态稳健',
    statusTone: 'good',
    kills: 4,
    deaths: 2,
    assists: 17,
    creepScore: 42,
    kda: 3.4,
    spells: ['SummonerFlash', 'SummonerExhaust'],
  },
  {
    id: 'blue-4',
    side: 'blue',
    alias: 'Aatrox',
    championName: '亚托克斯',
    summonerName: '暗裔剑魔',
    rankText: '荣耀黄金 IV',
    winRate: 50.8,
    statusText: '状态良好',
    statusTone: 'good',
    kills: 7,
    deaths: 5,
    assists: 6,
    creepScore: 196,
    kda: 2.6,
    spells: ['SummonerFlash', 'SummonerTeleport'],
  },
]

export const DEMO_RED_TEAM: readonly DemoLivePlayer[] = [
  {
    id: 'red-0',
    side: 'red',
    alias: 'Syndra',
    championName: '辛德拉',
    summonerName: '暗黑元首',
    rankText: '超凡大师 I',
    winRate: 55.1,
    statusText: '对线激进',
    statusTone: 'warn',
    kills: 12,
    deaths: 4,
    assists: 9,
    creepScore: 218,
    kda: 3.6,
    spells: ['SummonerFlash', 'SummonerDot'],
  },
  {
    id: 'red-1',
    side: 'red',
    alias: 'Viego',
    championName: '佛耶戈',
    summonerName: '破败之王',
    rankText: '超凡大师 II',
    winRate: 56.3,
    statusText: '对线激进',
    statusTone: 'warn',
    kills: 10,
    deaths: 5,
    assists: 11,
    creepScore: 183,
    kda: 3.1,
    spells: ['SummonerFlash', 'SummonerSmite'],
  },
  {
    id: 'red-2',
    side: 'red',
    alias: 'Ezreal',
    championName: '伊泽瑞尔',
    summonerName: '探险家',
    rankText: '璀璨钻石 I',
    winRate: 54.8,
    statusText: '对线激进',
    statusTone: 'warn',
    kills: 13,
    deaths: 3,
    assists: 10,
    creepScore: 232,
    kda: 4.7,
    spells: ['SummonerFlash', 'SummonerTeleport'],
  },
  {
    id: 'red-3',
    side: 'red',
    alias: 'Lux',
    championName: '拉克丝',
    summonerName: '光辉女郎',
    rankText: '华贵铂金 II',
    winRate: 52.5,
    statusText: '对线激进',
    statusTone: 'warn',
    kills: 6,
    deaths: 5,
    assists: 15,
    creepScore: 48,
    kda: 2.1,
    spells: ['SummonerFlash', 'SummonerDot'],
  },
  {
    id: 'red-4',
    side: 'red',
    alias: 'Jax',
    championName: '贾克斯',
    summonerName: '武器大师',
    rankText: '荣耀黄金 I',
    winRate: 51.0,
    statusText: '对线激进',
    statusTone: 'warn',
    kills: 8,
    deaths: 6,
    assists: 5,
    creepScore: 172,
    kda: 1.7,
    spells: ['SummonerFlash', 'SummonerTeleport'],
  },
]

/** 对局分析示例数据常量 */
export const DEMO_LIVE = {
  gameTimeSecs: 135,
  mapName: '召唤师峡谷',
  gameMode: '单双排位赛',
  region: '艾欧尼亚',
}
