/**
 * 大乱斗胜率排行榜与海克斯强化符文的纯函数工具 + 浏览器无 Tauri 预览兜底数据。
 *
 * 这里不依赖任何 Tauri / Pinia API，便于单测与在示例模式下复用：
 * - 梯队筛选 / 排序 / 搜索
 * - 版本排名升降
 * - 海克斯关键词速查（优先该英雄有胜率数据的推荐条目，再补充词典里匹配的大乱斗池条目）
 * - 个人真实战绩海克斯统计
 * - 符文 / 装备 / 英雄中文名等展示辅助
 */
import { CHAMPIONS, championById } from '@/lib/champions'
import { itemName } from '@/lib/demo'
import { RUNE_PATHS, STAT_SHARD_ROWS } from '@/lib/runes'
import type {
  AramAugmentGroups,
  AramChampionBuild,
  AramChampionRank,
  AramItemOption,
  AramRuneOption,
  AramTierList,
  AugmentRecord,
  ChampionAugmentStat,
} from '@/types/ipc'

// —— 展示用常量 ——

export const ROLE_LABELS: Readonly<Record<string, string>> = {
  MAGE: '法师',
  MARKSMAN: '射手',
  FIGHTER: '战士',
  ASSASSIN: '刺客',
  TANK: '坦克',
  SUPPORT: '辅助',
}

export const ROLE_OPTIONS: ReadonlyArray<{ id: string; label: string }> = [
  { id: 'MAGE', label: '法师' },
  { id: 'MARKSMAN', label: '射手' },
  { id: 'FIGHTER', label: '战士' },
  { id: 'ASSASSIN', label: '刺客' },
  { id: 'TANK', label: '坦克' },
  { id: 'SUPPORT', label: '辅助' },
]

export type RarityKey = 'silver' | 'gold' | 'prismatic'

export interface RarityMeta {
  label: string
  glyph: string
}

export const RARITY_META: Readonly<Record<RarityKey, RarityMeta>> = {
  silver: { label: '白银', glyph: '银' },
  gold: { label: '黄金', glyph: '金' },
  prismatic: { label: '棱彩', glyph: '彩' },
}

const RARITY_ORDER: Readonly<Record<string, number>> = {
  silver: 0,
  gold: 1,
  prismatic: 2,
}

export function rarityLabel(rarity: string): string {
  return RARITY_META[rarity as RarityKey]?.label ?? rarity
}

export function rarityOrder(rarity: string): number {
  return RARITY_ORDER[rarity] ?? 99
}

export function rarityOf(rarity: string): RarityKey {
  if (rarity === 'gold' || rarity === 'prismatic') return rarity
  return 'silver'
}

/** 展示文案：T1..T5；0 / 未知返回「未定级」 */
export function tierLabel(tier: number): string {
  return Number.isFinite(tier) && tier >= 1 && tier <= 5 ? `T${Math.trunc(tier)}` : '未定级'
}

/** 把 0..1 的比率格式化为百分比；非法值显示 -- */
export function formatRate(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '--'
  return `${(value * 100).toFixed(digits)}%`
}

export function roleLabel(role: string): string {
  return ROLE_LABELS[role.toUpperCase()] ?? role
}

// —— 符文 / 装备 / 召唤师技能中文名 ——

export const RUNE_STYLE_NAMES: Readonly<Record<number, string>> = {
  8000: '精密',
  8100: '主宰',
  8200: '巫术',
  8400: '坚决',
  8300: '启迪',
}

const RUNE_PERK_NAMES: ReadonlyMap<number, string> = (() => {
  const map = new Map<number, string>()
  for (const path of Object.values(RUNE_PATHS)) {
    for (const keystone of path.keystones) map.set(keystone.riotId, keystone.name)
    for (const row of path.rows) {
      for (const option of row) map.set(option.riotId, option.name)
    }
  }
  for (const row of STAT_SHARD_ROWS) {
    for (const shard of row) map.set(shard.id, shard.name)
  }
  return map
})()

export function runeNameOf(perkId: number): string {
  return RUNE_PERK_NAMES.get(perkId) ?? `符文 ${perkId}`
}

export function runeStyleNameOf(styleId: number): string {
  return RUNE_STYLE_NAMES[styleId] ?? `系别 ${styleId}`
}

/** 大乱斗常用装备中文名（Data Dragon / 腾讯 CDN 图标用 ID 拼装） */
export const ARAM_ITEM_NAMES: Readonly<Record<number, string>> = {
  1001: '速度之靴',
  1054: '多兰之盾',
  1055: '多兰之刃',
  1056: '多兰之戒',
  2003: '生命药水',
  2051: '守护者号角',
  2052: '守护者法球',
  2053: '守护者战锤',
  2054: '守护者之眼',
  2055: '控制守卫',
  3006: '狂战士胫甲',
  3020: '法师之靴',
  3031: '无尽之刃',
  3033: '凡性的提醒',
  3036: '多米尼克领主的致意',
  3047: '铁板靴',
  3053: '斯特拉克的挑战护手',
  3068: '日炎圣盾',
  3071: '黑色切割者',
  3072: '饮血剑',
  3078: '三相之力',
  3083: '狂徒铠甲',
  3089: '灭世者的死亡之帽',
  3102: '女妖面纱',
  3111: '水银之靴',
  3116: '瑞莱的冰晶节杖',
  3117: '轻灵之靴',
  3135: '虚空之杖',
  3143: '兰顿之兆',
  3153: '破败王者之刃',
  3157: '中娅沙漏',
  3158: '明朗之靴',
  3165: '莫雷洛秘典',
  3742: '亡者的板甲',
  6333: '死亡之舞',
  6653: '兰德里的苦楚',
  6655: '卢登的激荡',
  6672: '不朽盾弓',
  6692: '星蚀',
  4645: '影焰',
}

export function aramItemName(itemId: number): string {
  return ARAM_ITEM_NAMES[itemId] ?? itemName(itemId)
}

const ARAM_SPELL_NAMES: Readonly<Record<number, string>> = {
  1: '净化',
  3: '虚弱',
  4: '闪现',
  6: '疾跑',
  7: '治疗术',
  11: '惩戒',
  12: '传送',
  14: '引燃',
  21: '屏障',
  32: '雪球',
  39: '雪球',
}

export function aramSpellName(spellId: number): string {
  return ARAM_SPELL_NAMES[spellId] ?? `技能 ${spellId}`
}

// —— 版本排名升降 ——

/**
 * 当前排名相对上一版本的升降：
 * 正数 = 上升（如 3 → 1 返回 2），负数 = 下降，0 = 持平，null = 上一版本无数据 / 排名未知。
 */
export function rankDelta(rank: number, rankPrevPatch: number | null | undefined): number | null {
  if (!Number.isFinite(rank) || rank <= 0) return null
  if (rankPrevPatch === null || rankPrevPatch === undefined) return null
  if (!Number.isFinite(rankPrevPatch) || rankPrevPatch <= 0) return null
  return Math.trunc(rankPrevPatch) - Math.trunc(rank)
}

// —— 排行榜筛选与排序 ——

export type AramRankSortBy = 'tier' | 'winRate' | 'pickRate' | 'kda'

export interface AramChampionInfo {
  name: string
  alias?: string
}

export type ChampionNameResolver = (
  championId: number,
) => string | AramChampionInfo | null | undefined

export interface AramRankFilterOptions {
  query?: string
  /** 1..5 筛选；0 / null / undefined 表示全部 */
  tier?: number | null
  role?: string | null
  sortBy?: AramRankSortBy
  championNameOf?: ChampionNameResolver
}

function defaultChampionNameOf(championId: number): AramChampionInfo | null {
  const found = championById(championId)
  return found ? { name: found.name, alias: found.alias } : null
}

function championSearchText(championId: number, resolver: ChampionNameResolver): string {
  const info = resolver(championId)
  if (!info) return ''
  if (typeof info === 'string') return info.toLowerCase()
  return `${info.name ?? ''} ${info.alias ?? ''}`.toLowerCase()
}

function safeRank(rank: number): number {
  return Number.isFinite(rank) && rank > 0 ? Math.trunc(rank) : Number.MAX_SAFE_INTEGER
}

function safeTier(tier: number): number {
  return Number.isFinite(tier) && tier >= 1 && tier <= 5 ? Math.trunc(tier) : 99
}

function compareByTier(a: AramChampionRank, b: AramChampionRank): number {
  return (
    safeTier(a.tier) - safeTier(b.tier) ||
    safeRank(a.rank) - safeRank(b.rank) ||
    (Number(b.winRate) || 0) - (Number(a.winRate) || 0)
  )
}

/** 大乱斗排行榜筛选与排序（不修改入参） */
export function filterAndSortAramRanks(
  ranks: readonly AramChampionRank[],
  options: AramRankFilterOptions = {},
): AramChampionRank[] {
  const { query = '', tier = null, role = null, sortBy = 'tier' } = options
  const resolver = options.championNameOf ?? defaultChampionNameOf
  const keyword = query.trim().toLowerCase()
  const tierFilter = typeof tier === 'number' && tier >= 1 && tier <= 5 ? Math.trunc(tier) : null
  const roleFilter = role && role.trim() ? role.trim().toUpperCase() : null

  const filtered = ranks.filter((rank) => {
    if (tierFilter !== null && safeTier(rank.tier) !== tierFilter) return false
    if (
      roleFilter &&
      !rank.roles.some((item) => item.trim().toUpperCase() === roleFilter)
    ) {
      return false
    }
    if (keyword) {
      const haystack = championSearchText(rank.championId, resolver)
      if (!haystack.includes(keyword)) return false
    }
    return true
  })

  return filtered.sort((a, b) => {
    if (sortBy === 'winRate') {
      return (Number(b.winRate) || 0) - (Number(a.winRate) || 0) || compareByTier(a, b)
    }
    if (sortBy === 'pickRate') {
      return (Number(b.pickRate) || 0) - (Number(a.pickRate) || 0) || compareByTier(a, b)
    }
    if (sortBy === 'kda') {
      return (Number(b.kda) || 0) - (Number(a.kda) || 0) || compareByTier(a, b)
    }
    return compareByTier(a, b)
  })
}

// —— 海克斯强化符文搜索 ——

export function isAramPoolAugment(augment: AugmentRecord): boolean {
  return augment.isAram === true || augment.apiName.toUpperCase().startsWith('ARAM_')
}

export interface AramAugmentSearchItem {
  augment: AugmentRecord
  /** 该英雄的胜率（0..1）；词典补充条目为 null */
  winRate: number | null
  /** 该英雄的选取率（0..1）；词典补充条目为 null */
  pickRate: number | null
  playCount: number
  inAramPool: boolean
  /** 是否来自该英雄的推荐强化列表（有胜率数据） */
  recommended: boolean
}

function augmentHaystack(augment: AugmentRecord): string {
  return [
    augment.name,
    augment.apiName,
    augment.tags.join(' '),
    augment.description,
    String(augment.id),
  ]
    .join(' ')
    .toLowerCase()
}

function augmentMatchesKeyword(augment: AugmentRecord, keyword: string): boolean {
  if (!keyword) return true
  const haystack = augmentHaystack(augment)
  return keyword
    .split(/\s+/)
    .filter(Boolean)
    .every((token) => haystack.includes(token))
}

function rarityMatches(augment: AugmentRecord, rarityFilter: string): boolean {
  const filter = rarityFilter.trim().toLowerCase()
  if (!filter || filter === 'all') return true
  return augment.rarity.toLowerCase() === filter
}

const CATALOG_EXTRA_LIMIT = 24

/**
 * 局内 3 选 1 速查：
 * 1. 先列出该英雄有胜率数据的推荐海克斯（按胜率优先）
 * 2. 关键词非空时，再从词典中补充额外匹配的大乱斗池海克斯（标记 recommended=false，无该英雄胜率）
 */
export function searchAugments(
  groups: AramAugmentGroups | null | undefined,
  catalog: readonly AugmentRecord[],
  keyword = '',
  rarityFilter: string = 'all',
  aramOnly = true,
): AramAugmentSearchItem[] {
  const normalizedKeyword = keyword.trim().toLowerCase()
  const recommendedItems: AramAugmentSearchItem[] = []
  const seen = new Set<number>()

  const groupLists: ReadonlyArray<readonly ChampionAugmentStat[]> = [
    groups?.silver ?? [],
    groups?.gold ?? [],
    groups?.prismatic ?? [],
  ]

  for (const list of groupLists) {
    for (const stat of list) {
      const augment = stat.augment
      if (!augment || seen.has(augment.id)) continue
      if (!rarityMatches(augment, rarityFilter)) continue
      if (aramOnly && !stat.inAramPool) continue
      if (!augmentMatchesKeyword(augment, normalizedKeyword)) continue
      seen.add(augment.id)
      recommendedItems.push({
        augment,
        winRate: stat.winRate,
        pickRate: stat.pickRate,
        playCount: stat.playCount,
        inAramPool: stat.inAramPool,
        recommended: true,
      })
    }
  }

  recommendedItems.sort((a, b) => {
    const winDiff = (b.winRate ?? 0) - (a.winRate ?? 0)
    if (winDiff !== 0) return winDiff
    const rarityDiff = rarityOrder(a.augment.rarity) - rarityOrder(b.augment.rarity)
    if (rarityDiff !== 0) return rarityDiff
    return (b.pickRate ?? 0) - (a.pickRate ?? 0)
  })

  // 没有关键词时只展示推荐条目；若推荐为空则允许浏览词典补充（避免空白）
  if (!normalizedKeyword && recommendedItems.length > 0) return recommendedItems

  const extras: AramAugmentSearchItem[] = []
  for (const augment of catalog) {
    if (!augment || seen.has(augment.id)) continue
    if (!rarityMatches(augment, rarityFilter)) continue
    const inPool = isAramPoolAugment(augment)
    if (aramOnly && !inPool) continue
    if (!augmentMatchesKeyword(augment, normalizedKeyword)) continue
    seen.add(augment.id)
    extras.push({
      augment,
      winRate: null,
      pickRate: null,
      playCount: 0,
      inAramPool: inPool,
      recommended: false,
    })
  }

  extras.sort((a, b) => {
    const nameHitA = normalizedKeyword && a.augment.name.toLowerCase().includes(normalizedKeyword)
    const nameHitB = normalizedKeyword && b.augment.name.toLowerCase().includes(normalizedKeyword)
    if (nameHitA !== nameHitB) return nameHitA ? -1 : 1
    return a.augment.name.localeCompare(b.augment.name, 'zh-CN')
  })

  return [...recommendedItems, ...extras.slice(0, CATALOG_EXTRA_LIMIT)]
}

// —— 个人海克斯实绩 ——

export interface PersonalMatchLike {
  championId?: number
  win?: boolean
  outcome?: 'win' | 'loss'
  remake?: boolean
  augments?: readonly number[]
}

export interface PersonalAugmentStat {
  augment: AugmentRecord
  games: number
  wins: number
  /** 0..1 */
  winRate: number
}

type AugmentLookup = ReadonlyMap<number, AugmentRecord> | Readonly<Record<number, AugmentRecord>>

function lookupAugment(lookup: AugmentLookup, id: number): AugmentRecord | undefined {
  if (lookup instanceof Map) return lookup.get(id)
  return (lookup as Readonly<Record<number, AugmentRecord>>)[id]
}

/**
 * 从真实 LCU 战绩的 `augments[]` 聚合个人海克斯胜率与场次。
 * - 自动排除重开局、没有 augments 的对局与未知词典 ID
 * - 传入 championId 时只统计该英雄；不传 / 0 时统计全部英雄
 */
export function aggregatePersonalAugmentStats(
  matches: readonly PersonalMatchLike[],
  augmentById: AugmentLookup,
  championId?: number | null,
): PersonalAugmentStat[] {
  const filterChampion =
    typeof championId === 'number' && Number.isFinite(championId) && championId > 0
      ? Math.trunc(championId)
      : null
  const buckets = new Map<number, { augment: AugmentRecord; games: number; wins: number }>()

  for (const match of matches) {
    if (!match || match.remake) continue
    if (filterChampion !== null && match.championId !== filterChampion) continue
    const rawAugments = match.augments
    if (!Array.isArray(rawAugments) || rawAugments.length === 0) continue
    const won = match.win === true || match.outcome === 'win'
    const seenInMatch = new Set<number>()
    for (const rawId of rawAugments) {
      if (typeof rawId !== 'number' || !Number.isFinite(rawId)) continue
      const id = Math.trunc(rawId)
      if (id <= 0 || seenInMatch.has(id)) continue
      seenInMatch.add(id)
      const augment = lookupAugment(augmentById, id)
      if (!augment) continue
      const bucket = buckets.get(id) ?? { augment, games: 0, wins: 0 }
      bucket.games += 1
      if (won) bucket.wins += 1
      buckets.set(id, bucket)
    }
  }

  return Array.from(buckets.values())
    .map((bucket) => ({
      augment: bucket.augment,
      games: bucket.games,
      wins: bucket.wins,
      winRate: bucket.games > 0 ? bucket.wins / bucket.games : 0,
    }))
    .sort(
      (a, b) =>
        b.games - a.games ||
        b.winRate - a.winRate ||
        a.augment.name.localeCompare(b.augment.name, 'zh-CN'),
    )
}

// =====================================================================
// 浏览器无 Tauri 预览兜底数据（带「预览示例」标识；真实 Tauri 环境不读取）
// =====================================================================

export const PREVIEW_SOURCE_LABEL = '预览示例'

function hashSeed(value: string): number {
  let hash = 2166136261
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

function seeded(seed: number, salt: number): number {
  let x = (seed ^ Math.imul(salt + 1, 0x9e3779b1)) >>> 0
  x ^= x << 13
  x ^= x >>> 17
  x ^= x << 5
  return (x >>> 0) / 0xffffffff
}

function roundTo(value: number, digits: number): number {
  const factor = 10 ** digits
  return Math.round(value * factor) / factor
}

const PREVIEW_ROLE_BY_ALIAS: Readonly<Record<string, readonly string[]>> = {
  Ahri: ['MAGE', 'ASSASSIN'],
  Annie: ['MAGE'],
  Lux: ['MAGE', 'SUPPORT'],
  Ezreal: ['MARKSMAN', 'MAGE'],
  Jinx: ['MARKSMAN'],
  KaiSa: ['MARKSMAN'],
  Vayne: ['MARKSMAN'],
  Ashe: ['MARKSMAN'],
  Caitlyn: ['MARKSMAN'],
  Jhin: ['MARKSMAN'],
  MissFortune: ['MARKSMAN'],
  Sivir: ['MARKSMAN'],
  Tristana: ['MARKSMAN'],
  Twitch: ['MARKSMAN'],
  KogMaw: ['MARKSMAN'],
  Corki: ['MARKSMAN', 'MAGE'],
  LeeSin: ['FIGHTER', 'ASSASSIN'],
  MasterYi: ['ASSASSIN', 'FIGHTER'],
  Yasuo: ['FIGHTER', 'ASSASSIN'],
  Yone: ['FIGHTER', 'ASSASSIN'],
  Riven: ['FIGHTER'],
  Darius: ['FIGHTER', 'TANK'],
  Garen: ['FIGHTER', 'TANK'],
  Aatrox: ['FIGHTER', 'TANK'],
  Sett: ['FIGHTER', 'TANK'],
  Mordekaiser: ['FIGHTER', 'TANK'],
  Zed: ['ASSASSIN'],
  Katarina: ['ASSASSIN'],
  Akali: ['ASSASSIN'],
  Talon: ['ASSASSIN'],
  Kayn: ['ASSASSIN', 'FIGHTER'],
  Khazix: ['ASSASSIN'],
  Rengar: ['ASSASSIN'],
  Fizz: ['ASSASSIN'],
  Evelynn: ['ASSASSIN'],
  Diana: ['ASSASSIN', 'FIGHTER'],
  Malphite: ['TANK'],
  Leona: ['TANK', 'SUPPORT'],
  Nautilus: ['TANK', 'SUPPORT'],
  Blitzcrank: ['TANK', 'SUPPORT'],
  Thresh: ['TANK', 'SUPPORT'],
  Amumu: ['TANK', 'SUPPORT'],
  Sion: ['TANK', 'FIGHTER'],
  Ornn: ['TANK'],
  Rammus: ['TANK'],
  Braum: ['TANK', 'SUPPORT'],
  Alistar: ['TANK', 'SUPPORT'],
  Chogath: ['TANK', 'MAGE'],
  DrMundo: ['TANK', 'FIGHTER'],
  Maokai: ['TANK', 'SUPPORT'],
  Zac: ['TANK', 'FIGHTER'],
  Taric: ['SUPPORT', 'TANK'],
  TahmKench: ['TANK', 'SUPPORT'],
  Soraka: ['SUPPORT'],
  Sona: ['SUPPORT', 'MAGE'],
  Lulu: ['SUPPORT', 'MAGE'],
  Janna: ['SUPPORT', 'MAGE'],
  Nami: ['SUPPORT', 'MAGE'],
  Karma: ['SUPPORT', 'MAGE'],
  Seraphine: ['SUPPORT', 'MAGE'],
  Morgana: ['SUPPORT', 'MAGE'],
  Zilean: ['SUPPORT', 'MAGE'],
  Nidalee: ['ASSASSIN', 'MAGE'],
  Jayce: ['FIGHTER', 'MARKSMAN'],
  Heimerdinger: ['MAGE'],
  Xerath: ['MAGE'],
  Velkoz: ['MAGE'],
  Ziggs: ['MAGE'],
  Veigar: ['MAGE'],
  Brand: ['MAGE'],
  Zyra: ['MAGE', 'SUPPORT'],
  Swain: ['MAGE', 'FIGHTER'],
  Cassiopeia: ['MAGE'],
  Orianna: ['MAGE'],
  Syndra: ['MAGE'],
  Viktor: ['MAGE'],
  Anivia: ['MAGE'],
  Ryze: ['MAGE'],
  Kassadin: ['ASSASSIN', 'MAGE'],
  Leblanc: ['ASSASSIN', 'MAGE'],
  Viego: ['FIGHTER', 'ASSASSIN'],
}

const FALLBACK_ROLE_POOLS: ReadonlyArray<readonly string[]> = [
  ['MAGE'],
  ['MARKSMAN'],
  ['FIGHTER'],
  ['ASSASSIN'],
  ['TANK'],
  ['SUPPORT'],
  ['MAGE', 'SUPPORT'],
  ['FIGHTER', 'TANK'],
]

function previewRolesFor(championId: number, alias?: string): string[] {
  const curated = alias ? PREVIEW_ROLE_BY_ALIAS[alias] : undefined
  if (curated) return [...curated]
  const pool = FALLBACK_ROLE_POOLS[hashSeed(`role:${championId}`) % FALLBACK_ROLE_POOLS.length]
  return pool ? [...pool] : ['MAGE']
}

let previewTierListCache: AramTierList | null = null

/** 预览用 173 位英雄大乱斗榜单（确定性生成，带「预览示例」标识） */
export function buildPreviewTierList(): AramTierList {
  if (previewTierListCache) return previewTierListCache
  const entries = CHAMPIONS.map((champion) => {
    const seed = hashSeed(`${champion.id}:${champion.alias}`)
    return {
      championId: champion.id,
      alias: champion.alias,
      winRate: roundTo(0.455 + seeded(seed, 11) * 0.125, 3),
      pickRate: roundTo(0.025 + seeded(seed, 13) * 0.32, 3),
      kda: roundTo(2.3 + seeded(seed, 17) * 3.3, 2),
      playCount: 800 + Math.round(seeded(seed, 19) * 24000),
      seed,
    }
  })

  const sorted = [...entries].sort(
    (a, b) => b.winRate - a.winRate || a.championId - b.championId,
  )
  const total = sorted.length

  const champions: AramChampionRank[] = sorted.map((entry, index) => {
    const rank = index + 1
    const percentile = rank / total
    const tier = percentile <= 0.1 ? 1 : percentile <= 0.32 ? 2 : percentile <= 0.62 ? 3 : percentile <= 0.84 ? 4 : 5
    const prevRoll = seeded(entry.seed, 23)
    const rankPrevPatch =
      prevRoll < 0.16
        ? null
        : Math.max(
            1,
            Math.min(total, rank + Math.round((seeded(entry.seed, 29) - 0.5) * 10)),
          )
    return {
      championId: entry.championId,
      tier,
      rank,
      rankPrevPatch,
      winRate: entry.winRate,
      pickRate: entry.pickRate,
      kda: entry.kda,
      playCount: entry.playCount,
      roles: previewRolesFor(entry.championId, entry.alias),
    }
  })

  previewTierListCache = {
    updatedAt: Date.now(),
    source: `${PREVIEW_SOURCE_LABEL} · OP.GG 参考`,
    champions,
  }
  return previewTierListCache
}

interface PreviewAugmentDefinition {
  id: number
  apiName: string
  name: string
  description: string
  rarity: RarityKey
  isAram: boolean
  tags: string[]
}

const PREVIEW_AUGMENT_DEFINITIONS: readonly PreviewAugmentDefinition[] = [
  {
    id: 1001,
    apiName: 'ARAM_Inventor',
    name: '发明家',
    description: '获得一件随机成装，并提升装备急速。',
    rarity: 'silver',
    isAram: true,
    tags: ['装备', '经济'],
  },
  {
    id: 1002,
    apiName: 'ARAM_MagicMissile',
    name: '魔法飞弹',
    description: '技能命中敌人时发射魔法飞弹，造成额外魔法伤害。',
    rarity: 'silver',
    isAram: true,
    tags: ['魔法', '伤害'],
  },
  {
    id: 1003,
    apiName: 'ARAM_Executioner',
    name: '处决者',
    description: '对低生命值敌人造成额外伤害，击杀后回复法力。',
    rarity: 'silver',
    isAram: true,
    tags: ['处决', '伤害'],
  },
  {
    id: 1004,
    apiName: 'ARAM_Medkit',
    name: '急救包',
    description: '使用召唤师技能后回复生命值并短暂获得加速。',
    rarity: 'silver',
    isAram: true,
    tags: ['回复', '生存'],
  },
  {
    id: 1005,
    apiName: 'ARAM_FrostTouch',
    name: '冰霜之触',
    description: '技能命中减速敌人，并造成额外魔法伤害。',
    rarity: 'silver',
    isAram: true,
    tags: ['控制', '魔法'],
  },
  {
    id: 1006,
    apiName: 'ARAM_EnergyDrink',
    name: '能量饮料',
    description: '参与击杀后回复生命值与法力值。',
    rarity: 'silver',
    isAram: true,
    tags: ['续航'],
  },
  {
    id: 1007,
    apiName: 'ARAM_BloodHunter',
    name: '嗜血猎手',
    description: '对英雄造成伤害时获得全能吸血。',
    rarity: 'silver',
    isAram: true,
    tags: ['吸血'],
  },
  {
    id: 1008,
    apiName: 'Arena_EternalEmber',
    name: '不灭余烬',
    description: '阵亡后化为余烬继续灼烧附近敌人。',
    rarity: 'silver',
    isAram: false,
    tags: ['生存'],
  },
  {
    id: 2001,
    apiName: 'ARAM_Overclock',
    name: '超频运转',
    description: '技能急速提升，施放技能后短暂叠加。',
    rarity: 'gold',
    isAram: true,
    tags: ['急速'],
  },
  {
    id: 2002,
    apiName: 'ARAM_GiantForm',
    name: '巨型化',
    description: '体型增大，获得额外最大生命值与韧性。',
    rarity: 'gold',
    isAram: true,
    tags: ['坦克'],
  },
  {
    id: 2003,
    apiName: 'ARAM_EndlessOrb',
    name: '无尽法球',
    description: '技能命中时减少终极技能的冷却时间。',
    rarity: 'gold',
    isAram: true,
    tags: ['终极技能'],
  },
  {
    id: 2004,
    apiName: 'ARAM_Marksman',
    name: '神射手',
    description: '远程攻击附带额外物理伤害与护甲穿透。',
    rarity: 'gold',
    isAram: true,
    tags: ['射手'],
  },
  {
    id: 2005,
    apiName: 'ARAM_SoulSiphon',
    name: '灵魂虹吸',
    description: '参与击杀永久获得法术强度。',
    rarity: 'gold',
    isAram: true,
    tags: ['成长', '法术'],
  },
  {
    id: 2006,
    apiName: 'ARAM_MagicWeave',
    name: '魔法编织',
    description: '施放技能后强化下次攻击，造成额外魔法伤害。',
    rarity: 'gold',
    isAram: true,
    tags: ['魔法', '攻击'],
  },
  {
    id: 2007,
    apiName: 'Arena_SteelBulwark',
    name: '钢铁壁垒',
    description: '获得护盾时提升双抗。',
    rarity: 'gold',
    isAram: false,
    tags: ['防御'],
  },
  {
    id: 3001,
    apiName: 'ARAM_ExecutionDecree',
    name: '处决宣告',
    description: '对低于 40% 生命值的敌人造成处决伤害。',
    rarity: 'prismatic',
    isAram: true,
    tags: ['处决'],
  },
  {
    id: 3002,
    apiName: 'ARAM_InfiniteFire',
    name: '无限火力',
    description: '大幅降低技能冷却，但受到额外伤害。',
    rarity: 'prismatic',
    isAram: true,
    tags: ['急速', '魔法'],
  },
  {
    id: 3003,
    apiName: 'ARAM_InventorMaster',
    name: '发明大师',
    description: '强化你的装备效果，每件成装提供额外属性。',
    rarity: 'prismatic',
    isAram: true,
    tags: ['装备'],
  },
  {
    id: 3004,
    apiName: 'ARAM_Colossus',
    name: '巨像之力',
    description: '获得大量最大生命值，控制敌人时回复生命。',
    rarity: 'prismatic',
    isAram: true,
    tags: ['坦克'],
  },
  {
    id: 3005,
    apiName: 'ARAM_Starfall',
    name: '星辰坠落',
    description: '技能命中召唤星尘，叠满后造成范围魔法伤害。',
    rarity: 'prismatic',
    isAram: true,
    tags: ['魔法'],
  },
  {
    id: 3006,
    apiName: 'Arena_BerserkerRage',
    name: '狂战士之怒',
    description: '生命值越低攻击速度越高，击杀后延长。',
    rarity: 'prismatic',
    isAram: false,
    tags: ['战士'],
  },
]

function previewAugmentIconUrl(rarity: string, glyph: string): string {
  const palettes: Record<string, [string, string]> = {
    gold: ['#7a4b00', '#f2c14e'],
    prismatic: ['#3b2f9c', '#e8538a'],
    silver: ['#4b5563', '#cbd5e1'],
  }
  const [dark, light] = palettes[rarity] ?? palettes.silver ?? ['#4b5563', '#cbd5e1']
  const safeGlyph = glyph.replace(/[<>&"]/g, '')
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><radialGradient id="g" cx="32%" cy="26%" r="82%"><stop offset="0" stop-color="${light}"/><stop offset="1" stop-color="${dark}"/></radialGradient></defs><rect width="64" height="64" rx="15" fill="url(#g)"/><path d="M32 8.5l6.4 13L52 23.4 41.4 33.7 44 47.8 32 41.2 20 47.8l2.6-14.1L12 23.4l13.6-1.9Z" fill="#ffffff" fill-opacity=".16" stroke="#ffffff" stroke-opacity=".55" stroke-width="2"/><text x="32" y="38.5" text-anchor="middle" font-family="'Microsoft YaHei','PingFang SC',sans-serif" font-size="19" font-weight="700" fill="#ffffff">${safeGlyph}</text></svg>`
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

let previewAugmentsCache: AugmentRecord[] | null = null

/** 预览用海克斯词典（21 条，涵盖银 / 金 / 棱彩与少量非大乱斗池条目） */
export function getPreviewAugments(): AugmentRecord[] {
  if (previewAugmentsCache) return previewAugmentsCache
  previewAugmentsCache = PREVIEW_AUGMENT_DEFINITIONS.map((definition) => ({
    id: definition.id,
    apiName: definition.apiName,
    name: definition.name,
    description: definition.description,
    rarity: definition.rarity,
    iconUrl: previewAugmentIconUrl(definition.rarity, definition.name.slice(0, 1)),
    isAram: definition.isAram,
    tags: [...definition.tags],
  }))
  return previewAugmentsCache
}

const PREVIEW_RECOMMEND_COUNTS: Readonly<Record<RarityKey, number>> = {
  silver: 4,
  gold: 4,
  prismatic: 3,
}

function previewAugmentGroupsFor(championId: number): AramAugmentGroups {
  const catalog = getPreviewAugments()
  const seed = hashSeed(`augments:${championId}`)
  const groups: AramAugmentGroups = { silver: [], gold: [], prismatic: [] }

  for (const rarity of ['silver', 'gold', 'prismatic'] as const) {
    const pool = catalog.filter((augment) => augment.rarity === rarity)
    const ranked = pool
      .map((augment) => ({ augment, score: seeded(seed ^ augment.id, augment.id) }))
      .sort((a, b) => b.score - a.score)
    const count = Math.min(PREVIEW_RECOMMEND_COUNTS[rarity], pool.length)
    const stats: ChampionAugmentStat[] = ranked.slice(0, count).map(({ augment }) => ({
      augment,
      winRate: roundTo(0.505 + seeded(seed + augment.id, 31) * 0.135, 3),
      pickRate: roundTo(0.035 + seeded(seed + augment.id, 37) * 0.22, 3),
      playCount: 120 + Math.round(seeded(seed + augment.id, 41) * 3600),
      inAramPool: augment.isAram,
    }))
    stats.sort((a, b) => b.winRate - a.winRate)
    groups[rarity] = stats
  }
  return groups
}

interface PreviewRunePage {
  primaryStyleId: number
  subStyleId: number
  selectedPerkIds: number[]
}

const PREVIEW_RUNE_PAGES: Readonly<Record<string, readonly PreviewRunePage[]>> = {
  MAGE: [
    {
      primaryStyleId: 8200,
      subStyleId: 8300,
      selectedPerkIds: [8229, 8226, 8210, 8237, 8306, 8347, 5008, 5010, 5011],
    },
    {
      primaryStyleId: 8100,
      subStyleId: 8200,
      selectedPerkIds: [8112, 8126, 8137, 8106, 8226, 8210, 5008, 5010, 5011],
    },
  ],
  MARKSMAN: [
    {
      primaryStyleId: 8000,
      subStyleId: 8200,
      selectedPerkIds: [8008, 8009, 9105, 8014, 8226, 8210, 5005, 5010, 5011],
    },
    {
      primaryStyleId: 8000,
      subStyleId: 8300,
      selectedPerkIds: [8021, 8009, 9104, 8014, 8306, 8347, 5005, 5010, 5011],
    },
  ],
  FIGHTER: [
    {
      primaryStyleId: 8000,
      subStyleId: 8400,
      selectedPerkIds: [8010, 9111, 9105, 8299, 8444, 8453, 5008, 5010, 5011],
    },
    {
      primaryStyleId: 8400,
      subStyleId: 8000,
      selectedPerkIds: [8439, 8401, 8444, 8453, 9111, 8299, 5008, 5013, 5001],
    },
  ],
  ASSASSIN: [
    {
      primaryStyleId: 8100,
      subStyleId: 8000,
      selectedPerkIds: [8112, 8143, 8140, 8106, 8009, 8014, 5008, 5010, 5011],
    },
    {
      primaryStyleId: 8100,
      subStyleId: 8300,
      selectedPerkIds: [8128, 8126, 8140, 8106, 8306, 8347, 5008, 5010, 5011],
    },
  ],
  TANK: [
    {
      primaryStyleId: 8400,
      subStyleId: 8300,
      selectedPerkIds: [8439, 8401, 8444, 8453, 8306, 8347, 5008, 5013, 5001],
    },
    {
      primaryStyleId: 8400,
      subStyleId: 8000,
      selectedPerkIds: [8437, 8446, 8444, 8453, 8009, 8299, 5008, 5013, 5001],
    },
  ],
  SUPPORT: [
    {
      primaryStyleId: 8200,
      subStyleId: 8400,
      selectedPerkIds: [8214, 8226, 8210, 8237, 8444, 8453, 5008, 5010, 5011],
    },
    {
      primaryStyleId: 8300,
      subStyleId: 8200,
      selectedPerkIds: [8351, 8306, 8313, 8347, 8226, 8210, 5008, 5010, 5011],
    },
  ],
}

interface PreviewItemSet {
  starter: number[][]
  boots: number[]
  core: number[][]
}

const PREVIEW_ITEM_SETS: Readonly<Record<string, PreviewItemSet>> = {
  MAGE: {
    starter: [
      [1056, 2003],
      [2052, 2003],
    ],
    boots: [3020, 3158],
    core: [
      [6655, 3020, 3089],
      [6653, 3020, 3135],
      [6655, 3116, 3157],
    ],
  },
  MARKSMAN: {
    starter: [
      [1055, 2003],
      [2053, 2003],
    ],
    boots: [3006, 3117],
    core: [
      [6672, 3006, 3031],
      [3153, 3006, 3036],
      [3072, 3006, 3031],
    ],
  },
  FIGHTER: {
    starter: [
      [1054, 2003],
      [2053, 2003],
    ],
    boots: [3047, 3111],
    core: [
      [6692, 3047, 3053],
      [3078, 3047, 6333],
      [3071, 3047, 3083],
    ],
  },
  ASSASSIN: {
    starter: [
      [1055, 2003],
      [2053, 2003],
    ],
    boots: [3047, 3158],
    core: [
      [6692, 3047, 3071],
      [3078, 3047, 6333],
      [3153, 3006, 3036],
    ],
  },
  TANK: {
    starter: [
      [1054, 2003],
      [2051, 2003],
    ],
    boots: [3047, 3111],
    core: [
      [3068, 3047, 3083],
      [3742, 3111, 3143],
      [3071, 3047, 3053],
    ],
  },
  SUPPORT: {
    starter: [
      [2054, 2003],
      [2052, 2003],
    ],
    boots: [3158, 3020],
    core: [
      [6653, 3158, 3116],
      [3102, 3158, 3089],
      [3165, 3158, 3102],
    ],
  },
}

const PREVIEW_SKILL_ORDERS: Readonly<Record<string, readonly string[]>> = {
  MAGE: ['Q', 'W', 'E'],
  MARKSMAN: ['Q', 'W', 'E'],
  FIGHTER: ['Q', 'W', 'E'],
  ASSASSIN: ['Q', 'W', 'E'],
  TANK: ['Q', 'W', 'E'],
  SUPPORT: ['W', 'Q', 'E'],
}

function previewPrimaryRole(championId: number): string {
  const champion = championById(championId)
  const roles = previewRolesFor(championId, champion?.alias)
  return roles[0] ?? 'MAGE'
}

function previewItemOption(
  ids: number[],
  seed: number,
  salt: number,
  winBase: number,
  pickBase: number,
): AramItemOption {
  return {
    ids: [...ids],
    winRate: roundTo(winBase + seeded(seed, salt) * 0.045, 3),
    pickRate: roundTo(pickBase + seeded(seed, salt + 5) * 0.16, 3),
    playCount: 400 + Math.round(seeded(seed, salt + 9) * 8000),
  }
}

const previewBuildCache = new Map<number, AramChampionBuild>()

/** 预览用单英雄最佳海克斯速查与大乱斗构筑（确定性生成） */
export function buildPreviewChampionBuild(championId: number): AramChampionBuild {
  const id = Number.isFinite(championId) && championId > 0 ? Math.trunc(championId) : 103
  const cached = previewBuildCache.get(id)
  if (cached) return cached

  const tierList = buildPreviewTierList()
  const rank = tierList.champions.find((item) => item.championId === id)
  const seed = hashSeed(`build:${id}`)
  const role = previewPrimaryRole(id)
  const itemSet = PREVIEW_ITEM_SETS[role] ?? PREVIEW_ITEM_SETS.MAGE ?? {
    starter: [[1056, 2003]],
    boots: [3020],
    core: [[6655, 3020, 3089]],
  }
  const runePages = PREVIEW_RUNE_PAGES[role] ?? PREVIEW_RUNE_PAGES.MAGE ?? []

  const runeOptions: AramRuneOption[] = runePages.map((page, index) => ({
    primaryStyleId: page.primaryStyleId,
    subStyleId: page.subStyleId,
    selectedPerkIds: [...page.selectedPerkIds],
    winRate: roundTo(0.548 - index * 0.018 + seeded(seed, 61 + index) * 0.012, 3),
    pickRate: roundTo(0.34 - index * 0.15 + seeded(seed, 71 + index) * 0.04, 3),
    playCount: 900 - index * 380 + Math.round(seeded(seed, 79 + index) * 600),
  }))

  const build: AramChampionBuild = {
    championId: id,
    updatedAt: tierList.updatedAt,
    winRate: rank?.winRate ?? roundTo(0.49 + seeded(seed, 3) * 0.06, 3),
    pickRate: rank?.pickRate ?? roundTo(0.04 + seeded(seed, 5) * 0.18, 3),
    kda: rank?.kda ?? roundTo(2.6 + seeded(seed, 7) * 2.2, 2),
    tier: rank?.tier ?? 3,
    rank: rank?.rank ?? 0,
    summonerSpells: [
      previewItemOption([4, 32], seed, 83, 0.545, 0.68),
      previewItemOption([4, 21], seed, 89, 0.515, 0.1),
    ],
    starterItems: itemSet.starter.map((ids, index) =>
      previewItemOption(ids, seed, 101 + index, 0.525, 0.52 - index * 0.2),
    ),
    boots: itemSet.boots.map((bootId, index) =>
      previewItemOption([bootId], seed, 121 + index, 0.53, 0.48 - index * 0.22),
    ),
    coreItems: itemSet.core.map((ids, index) =>
      previewItemOption(ids, seed, 141 + index, 0.555, 0.42 - index * 0.11),
    ),
    skillOrder: [...(PREVIEW_SKILL_ORDERS[role] ?? ['Q', 'W', 'E'])],
    runeOptions,
    augments: previewAugmentGroupsFor(id),
    augmentStatsSource: `${PREVIEW_SOURCE_LABEL} · OP.GG 强化热度参考`,
  }

  previewBuildCache.set(id, build)
  return build
}
