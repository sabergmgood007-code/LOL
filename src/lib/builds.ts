/**
 * 英雄实时构筑的共享辅助与浏览器预览兜底。
 *
 * 真实 Tauri 环境由后端 `champion_get_build` 返回 OP.GG 实时数据；
 * 这里只负责：
 * - 分路 / 模式的展示文案
 * - 非 Tauri 浏览器预览时，按英雄真实定位生成差异化的合理预览构筑（带明显预览标识）
 */
import { previewPrimaryRole } from '@/lib/aram'
import { championById } from '@/lib/champions'
import type {
  AramItemOption,
  AramRuneOption,
  BuildMode,
  ChampionBuild,
} from '@/types/ipc'

// —— 展示常量 ——

export const POSITION_LABELS: Readonly<Record<string, string>> = {
  TOP: '上单',
  JUNGLE: '打野',
  MID: '中单',
  ADC: '下路',
  SUPPORT: '辅助',
  ARAM: '大乱斗',
}

export const RANKED_POSITIONS = ['TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT'] as const

export const BUILD_MODE_LABELS: Readonly<Record<BuildMode, string>> = {
  ranked: '召唤师峡谷',
  aram: '极地大乱斗',
}

export function positionLabel(position: string | null | undefined): string {
  const trimmed = (position ?? '').trim()
  if (!trimmed) return '默认分路'
  const key = trimmed.toUpperCase()
  const direct = POSITION_LABELS[key]
  if (direct) return direct
  const normalized = normalizeAssignedPosition(trimmed)
  if (normalized) return POSITION_LABELS[normalized] ?? trimmed
  return position ?? ''
}

/** LCU 选人分路原始字符串 → 标准分路代码（无法识别返回 null） */
export function normalizeAssignedPosition(raw: string | null | undefined): string | null {
  const value = (raw ?? '').trim().toLowerCase()
  if (!value) return null
  if (value === 'top' || value === 'toplane') return 'TOP'
  if (value === 'jungle') return 'JUNGLE'
  if (value === 'middle' || value === 'mid' || value === 'midlane') return 'MID'
  if (value === 'bottom' || value === 'bot' || value === 'adc' || value === 'adc_carry') {
    return 'ADC'
  }
  if (value === 'utility' || value === 'support') return 'SUPPORT'
  if (value === 'aram') return 'ARAM'
  return null
}

/** 预览示例数据标识（真实 OP.GG 数据 source 为 `opgg-ranked` / `opgg-aram`） */
export function isPreviewBuild(build: ChampionBuild | null | undefined): boolean {
  return !!build && build.source.startsWith('preview')
}

export function buildCacheKey(
  championId: number,
  mode: BuildMode,
  position?: string | null,
): string {
  const normalizedMode: BuildMode = mode === 'aram' ? 'aram' : 'ranked'
  const pos = normalizedMode === 'aram' ? 'ARAM' : (position ?? '').trim().toUpperCase()
  return `${championId}:${normalizedMode}:${pos || 'AUTO'}`
}

// —— 预览兜底数据 ——

function hashSeed(input: string): number {
  let hash = 2166136261
  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index)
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

interface PreviewRunePage {
  primaryStyleId: number
  subStyleId: number
  selectedPerkIds: number[]
}

/** 按英雄定位区分的预览符文方案（每套均 9 枚真实 Riot Perk ID） */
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
    {
      primaryStyleId: 8200,
      subStyleId: 8400,
      selectedPerkIds: [8214, 8224, 8210, 8237, 8444, 8453, 5008, 5010, 5011],
    },
    {
      primaryStyleId: 8300,
      subStyleId: 8200,
      selectedPerkIds: [8369, 8306, 8313, 8347, 8226, 8210, 5008, 5010, 5011],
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
      selectedPerkIds: [8005, 9111, 9104, 8014, 8306, 8347, 5005, 5010, 5011],
    },
    {
      primaryStyleId: 8000,
      subStyleId: 8400,
      selectedPerkIds: [8021, 8009, 9104, 8014, 8444, 8453, 5005, 5010, 5011],
    },
    {
      primaryStyleId: 8000,
      subStyleId: 8100,
      selectedPerkIds: [8010, 9111, 9105, 8299, 8126, 8135, 5008, 5010, 5011],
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
      selectedPerkIds: [8439, 8401, 8444, 8453, 9111, 8299, 5008, 5010, 5001],
    },
    {
      primaryStyleId: 8400,
      subStyleId: 8000,
      selectedPerkIds: [8437, 8446, 8444, 8453, 8009, 8299, 5008, 5010, 5001],
    },
    {
      primaryStyleId: 8000,
      subStyleId: 8400,
      selectedPerkIds: [8005, 9111, 9104, 8014, 8444, 8453, 5008, 5010, 5011],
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
    {
      primaryStyleId: 8000,
      subStyleId: 8100,
      selectedPerkIds: [8010, 9111, 9105, 8299, 8126, 8135, 5008, 5010, 5011],
    },
    {
      primaryStyleId: 8300,
      subStyleId: 8100,
      selectedPerkIds: [8369, 8306, 8313, 8347, 8126, 8135, 5008, 5010, 5011],
    },
  ],
  TANK: [
    {
      primaryStyleId: 8400,
      subStyleId: 8300,
      selectedPerkIds: [8439, 8401, 8444, 8453, 8306, 8347, 5008, 5010, 5001],
    },
    {
      primaryStyleId: 8400,
      subStyleId: 8000,
      selectedPerkIds: [8437, 8446, 8444, 8453, 8009, 8299, 5008, 5010, 5001],
    },
    {
      primaryStyleId: 8400,
      subStyleId: 8300,
      selectedPerkIds: [8465, 8463, 8444, 8453, 8306, 8347, 5008, 5010, 5001],
    },
    {
      primaryStyleId: 8300,
      subStyleId: 8400,
      selectedPerkIds: [8351, 8306, 8313, 8347, 8444, 8453, 5008, 5010, 5001],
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
    {
      primaryStyleId: 8400,
      subStyleId: 8300,
      selectedPerkIds: [8465, 8463, 8444, 8453, 8306, 8347, 5008, 5010, 5001],
    },
    {
      primaryStyleId: 8200,
      subStyleId: 8400,
      selectedPerkIds: [8229, 8226, 8210, 8237, 8444, 8453, 5008, 5010, 5011],
    },
  ],
}

const ROLE_POSITIONS: Readonly<Record<string, readonly string[]>> = {
  MAGE: ['MID', 'SUPPORT'],
  MARKSMAN: ['ADC'],
  FIGHTER: ['TOP', 'JUNGLE'],
  ASSASSIN: ['MID', 'JUNGLE'],
  TANK: ['TOP', 'SUPPORT'],
  SUPPORT: ['SUPPORT', 'MID'],
}

/** 个别英雄的默认分路覆盖（预览兜底用） */
const POSITION_OVERRIDES: Readonly<Record<string, readonly string[]>> = {
  LeeSin: ['JUNGLE', 'TOP'],
  MasterYi: ['JUNGLE'],
  Viego: ['JUNGLE'],
  Kayn: ['JUNGLE'],
  Nidalee: ['JUNGLE'],
  Elise: ['JUNGLE'],
  XinZhao: ['JUNGLE', 'TOP'],
  Jax: ['TOP', 'JUNGLE'],
  Yasuo: ['MID', 'TOP'],
  Yone: ['MID', 'TOP'],
  Akali: ['MID', 'TOP'],
  Katarina: ['MID'],
  Kassadin: ['MID'],
  Ahri: ['MID', 'SUPPORT'],
  Syndra: ['MID'],
  Lux: ['MID', 'SUPPORT'],
  Brand: ['MID', 'SUPPORT'],
  Zyra: ['SUPPORT', 'MID'],
  Sona: ['SUPPORT'],
  Soraka: ['SUPPORT'],
  Janna: ['SUPPORT'],
  Lulu: ['SUPPORT'],
  Nami: ['SUPPORT'],
  Karma: ['SUPPORT', 'MID'],
  Thresh: ['SUPPORT'],
  Blitzcrank: ['SUPPORT'],
  Leona: ['SUPPORT'],
  Nautilus: ['SUPPORT', 'JUNGLE'],
  Braum: ['SUPPORT'],
  Alistar: ['SUPPORT'],
  Jinx: ['ADC'],
  Ezreal: ['ADC'],
  KaiSa: ['ADC'],
  Vayne: ['ADC'],
  Ashe: ['ADC'],
  Lucian: ['ADC', 'MID'],
  Caitlyn: ['ADC'],
  Jhin: ['ADC'],
  MissFortune: ['ADC'],
  Aatrox: ['TOP'],
  Darius: ['TOP'],
  Garen: ['TOP'],
  Sett: ['TOP', 'SUPPORT'],
  Mordekaiser: ['TOP'],
  Riven: ['TOP'],
  Malphite: ['TOP', 'SUPPORT'],
  Ornn: ['TOP'],
  Sion: ['TOP'],
  DrMundo: ['TOP', 'JUNGLE'],
  Taric: ['SUPPORT'],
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

const PREVIEW_SKILL_ORDERS: Readonly<
  Record<string, { priority: string[]; levels: string[] }>
> = {
  MAGE: {
    priority: ['Q', 'W', 'E'],
    levels: ['Q', 'W', 'E', 'Q', 'Q', 'R', 'Q', 'W', 'Q', 'W', 'R', 'W', 'W', 'E', 'E'],
  },
  MARKSMAN: {
    priority: ['Q', 'W', 'E'],
    levels: ['Q', 'W', 'E', 'Q', 'Q', 'R', 'Q', 'W', 'Q', 'W', 'R', 'W', 'W', 'E', 'E'],
  },
  FIGHTER: {
    priority: ['Q', 'E', 'W'],
    levels: ['Q', 'E', 'W', 'Q', 'Q', 'R', 'Q', 'E', 'Q', 'E', 'R', 'E', 'E', 'W', 'W'],
  },
  ASSASSIN: {
    priority: ['Q', 'E', 'W'],
    levels: ['Q', 'E', 'W', 'Q', 'Q', 'R', 'Q', 'E', 'Q', 'E', 'R', 'E', 'E', 'W', 'W'],
  },
  TANK: {
    priority: ['Q', 'W', 'E'],
    levels: ['Q', 'W', 'E', 'Q', 'Q', 'R', 'Q', 'W', 'Q', 'W', 'R', 'W', 'W', 'E', 'E'],
  },
  SUPPORT: {
    priority: ['W', 'Q', 'E'],
    levels: ['W', 'Q', 'E', 'W', 'W', 'R', 'W', 'Q', 'W', 'Q', 'R', 'Q', 'Q', 'E', 'E'],
  },
}

const PREVIEW_SPELLS_BY_POSITION: Readonly<Record<string, readonly number[][]>> = {
  TOP: [
    [4, 12],
    [4, 14],
    [4, 3],
  ],
  JUNGLE: [
    [4, 11],
    [12, 11],
  ],
  MID: [
    [4, 14],
    [4, 12],
    [4, 7],
  ],
  ADC: [
    [4, 7],
    [4, 21],
    [4, 14],
  ],
  SUPPORT: [
    [4, 14],
    [4, 3],
    [4, 7],
  ],
  ARAM: [
    [4, 32],
    [4, 21],
    [4, 3],
  ],
}

function previewOption(
  ids: number[],
  seed: number,
  salt: number,
  winBase: number,
  pickBase: number,
): AramItemOption {
  return {
    ids: [...ids],
    winRate: roundTo(winBase + seeded(seed, salt) * 0.045, 3),
    pickRate: roundTo(pickBase + seeded(seed, salt + 5) * 0.14, 3),
    playCount: 400 + Math.round(seeded(seed, salt + 9) * 8000),
  }
}

const previewBuildCache = new Map<string, ChampionBuild>()

/**
 * 非 Tauri 浏览器预览用的单英雄构筑（确定性生成）：
 * 按英雄真实定位（法师 / 刺客 / 射手 / 战士 / 坦克 / 辅助）给出差异化符文、出装、召唤师技能与加点，
 * 只会用于纯前端预览，source 以 `preview-` 开头供界面显示「预览示例」徽标。
 */
export function buildPreviewChampionBuild(
  championId: number,
  mode: BuildMode = 'ranked',
  position?: string | null,
): ChampionBuild {
  const id = Number.isFinite(championId) && championId > 0 ? Math.trunc(championId) : 103
  const normalizedMode: BuildMode = mode === 'aram' ? 'aram' : 'ranked'
  const cacheKey = `${id}:${normalizedMode}:${position ?? ''}`
  const cached = previewBuildCache.get(cacheKey)
  if (cached) return cached

  const champion = championById(id)
  const role = previewPrimaryRole(id)
  const seed = hashSeed(`champion-build:${id}:${normalizedMode}`)

  const rolePositions = POSITION_OVERRIDES[champion?.alias ?? ''] ??
    ROLE_POSITIONS[role] ?? ['MID']
  const availablePositions = normalizedMode === 'aram' ? ['ARAM'] : [...rolePositions]
  const requested = (position ?? '').trim().toUpperCase()
  const resolvedPosition =
    normalizedMode === 'aram'
      ? 'ARAM'
      : availablePositions.includes(requested)
        ? requested
        : (availablePositions[0] ?? 'MID')

  const pages = PREVIEW_RUNE_PAGES[role] ?? PREVIEW_RUNE_PAGES.MAGE ?? []
  const runeOptions: AramRuneOption[] = pages.map((page, index) => ({
    primaryStyleId: page.primaryStyleId,
    subStyleId: page.subStyleId,
    selectedPerkIds: [...page.selectedPerkIds],
    winRate: roundTo(0.555 - index * 0.016 + seeded(seed, 61 + index) * 0.01, 3),
    pickRate: roundTo(0.42 - index * 0.09 + seeded(seed, 71 + index) * 0.03, 3),
    playCount: 1200 - index * 220 + Math.round(seeded(seed, 79 + index) * 900),
  }))

  const itemSet = PREVIEW_ITEM_SETS[role] ?? PREVIEW_ITEM_SETS.MAGE
  const defaultItemSet: PreviewItemSet =
    itemSet ?? { starter: [[1056, 2003]], boots: [3020], core: [[6655, 3020, 3089]] }
  const spellSet =
    PREVIEW_SPELLS_BY_POSITION[resolvedPosition] ?? PREVIEW_SPELLS_BY_POSITION.MID ?? [[4, 14]]
  const skillOrder = PREVIEW_SKILL_ORDERS[role] ?? PREVIEW_SKILL_ORDERS.MAGE

  const build: ChampionBuild = {
    championId: id,
    mode: normalizedMode,
    position: resolvedPosition,
    availablePositions,
    updatedAt: Date.now(),
    source: normalizedMode === 'aram' ? 'preview-aram' : 'preview-ranked',
    winRate: roundTo(
      (normalizedMode === 'aram' ? 0.515 : 0.505) + seeded(seed, 3) * 0.07,
      3,
    ),
    pickRate: roundTo(0.035 + seeded(seed, 5) * 0.16, 3),
    kda: roundTo(2.5 + seeded(seed, 7) * 1.8, 2),
    tier: 1 + (hashSeed(`tier:${id}:${normalizedMode}`) % 4),
    rank: 1 + (hashSeed(`rank:${id}`) % 60),
    summonerSpells: spellSet.map((ids, index) =>
      previewOption(ids, seed, 83 + index * 7, 0.532 - index * 0.015, 0.68 - index * 0.25),
    ),
    starterItems: defaultItemSet.starter.map((ids, index) =>
      previewOption(ids, seed, 101 + index * 7, 0.528, 0.58 - index * 0.22),
    ),
    boots: defaultItemSet.boots.map((bootId, index) =>
      previewOption([bootId], seed, 121 + index * 7, 0.531, 0.5 - index * 0.2),
    ),
    coreItems: defaultItemSet.core.map((ids, index) =>
      previewOption(ids, seed, 141 + index * 7, 0.557, 0.44 - index * 0.1),
    ),
    skillOrder: [...(skillOrder?.priority ?? ['Q', 'W', 'E'])],
    skillLevelOrder: [...(skillOrder?.levels ?? [])],
    runeOptions,
  }

  previewBuildCache.set(cacheKey, build)
  return build
}
