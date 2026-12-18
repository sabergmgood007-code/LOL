/**
 * 符文配置器的本地方案数据：职业选手推荐 / 高胜率套路 / 抗压出装。
 * 所有符文节点都带真实 Riot Perk ID，可直接组成 LCU 符文页写入请求。
 */
import type { RunePageInput } from '@/types/ipc'

export type RunePathId = 'domination' | 'inspiration' | 'sorcery' | 'resolve' | 'precision'
export type RuneBuildId = 'pro' | 'winrate' | 'bully'

export interface RuneOption {
  id: string
  name: string
  /** 圆形节点里显示的单个汉字 */
  glyph: string
  /** 真实 Riot Perk ID */
  riotId: number
}

export interface RunePath {
  id: RunePathId
  name: string
  /** 真实 Riot 系别 ID（precision 8000 / domination 8100 / sorcery 8200 / resolve 8400 / inspiration 8300） */
  riotId: number
}

export interface RunePathDefinition {
  path: RunePath
  keystones: readonly RuneOption[]
  /** 3 排，每排 3 个备选 */
  rows: readonly (readonly RuneOption[])[]
}

export interface RuneBuild {
  id: RuneBuildId
  label: string
  description: string
  primary: RunePathDefinition
  secondary: RunePathDefinition
  spells: [string, string]
  skillOrder: Array<'Q' | 'W' | 'E' | 'R'>
  items: number[]
  itemNote: string
}

export interface RuneShardOption {
  /** 真实 Riot Stat Shard Perk ID */
  id: number
  name: string
  /** 紧凑按钮上的短名 */
  short: string
}

/** 3 排属性碎片：进攻 / 灵活 / 防御，每排 3 选 1 */
export const STAT_SHARD_ROWS: readonly [
  readonly RuneShardOption[],
  readonly RuneShardOption[],
  readonly RuneShardOption[],
] = [
  [
    { id: 5008, name: '适应之力', short: '适应' },
    { id: 5005, name: '攻击速度', short: '攻速' },
    { id: 5007, name: '技能急速', short: '急速' },
  ],
  [
    { id: 5008, name: '适应之力', short: '适应' },
    { id: 5010, name: '移动速度', short: '移速' },
    { id: 5001, name: '成长生命', short: '成长' },
  ],
  [
    { id: 5011, name: '生命值', short: '生命' },
    { id: 5013, name: '韧性与减速抗性', short: '韧性' },
    { id: 5001, name: '成长生命', short: '成长' },
  ],
] as const

export const STAT_SHARD_ROW_LABELS = ['进攻', '灵活', '防御'] as const

/** 3 排属性碎片各选 1 个，元素是真实 Riot Perk ID；默认：适应之力 / 移动速度 / 生命值 */
export type RuneShardSelection = readonly [number, number, number]
export const DEFAULT_SHARDS: RuneShardSelection = [5008, 5010, 5011]

export const RUNE_PATH_NAMES: Record<RunePathId, string> = {
  domination: '主宰',
  inspiration: '启迪',
  sorcery: '巫术',
  resolve: '坚决',
  precision: '精密',
}

export const RUNE_PATH_RIOT_IDS: Record<RunePathId, number> = {
  precision: 8000,
  domination: 8100,
  sorcery: 8200,
  resolve: 8400,
  inspiration: 8300,
}

function pathOf(id: RunePathId): RunePath {
  return { id, name: RUNE_PATH_NAMES[id], riotId: RUNE_PATH_RIOT_IDS[id] }
}

const PRECISION_PATH: RunePathDefinition = {
  path: pathOf('precision'),
  keystones: [
    { id: 'conqueror', name: '征服者', glyph: '征', riotId: 8010 },
    { id: 'lethal-tempo', name: '致命节奏', glyph: '奏', riotId: 8008 },
    { id: 'fleet-footwork', name: '迅捷步法', glyph: '步', riotId: 8021 },
    { id: 'press-the-attack', name: '强攻', glyph: '强', riotId: 8005 },
  ],
  rows: [
    [
      { id: 'absorb-life', name: '吸收生命', glyph: '吸', riotId: 9101 },
      { id: 'triumph', name: '凯旋', glyph: '凯', riotId: 9111 },
      { id: 'presence-of-mind', name: '气定神闲', glyph: '定', riotId: 8009 },
    ],
    [
      { id: 'legend-alacrity', name: '欢欣', glyph: '欢', riotId: 9104 },
      { id: 'legend-haste', name: '急速', glyph: '急', riotId: 9105 },
      { id: 'legend-bloodline', name: '血统', glyph: '血', riotId: 9103 },
    ],
    [
      { id: 'coup-de-grace', name: '致命一击', glyph: '击', riotId: 8014 },
      { id: 'cut-down', name: '砍倒', glyph: '砍', riotId: 8017 },
      { id: 'last-stand', name: '坚毅不倒', glyph: '毅', riotId: 8299 },
    ],
  ],
}

const DOMINATION_PATH: RunePathDefinition = {
  path: pathOf('domination'),
  keystones: [
    { id: 'electrocute', name: '电刑', glyph: '电', riotId: 8112 },
    { id: 'dark-harvest', name: '黑暗收割', glyph: '收', riotId: 8128 },
    { id: 'hail-of-blades', name: '丛刃', glyph: '刃', riotId: 9923 },
  ],
  rows: [
    [
      { id: 'cheap-shot', name: '恶意中伤', glyph: '恶', riotId: 8126 },
      { id: 'taste-of-blood', name: '血之滋味', glyph: '味', riotId: 8139 },
      { id: 'sudden-impact', name: '猛然冲击', glyph: '猛', riotId: 8143 },
    ],
    [
      { id: 'sixth-sense', name: '第六感', glyph: '感', riotId: 8137 },
      { id: 'grisly-mementos', name: '可怖纪念品', glyph: '念', riotId: 8140 },
      { id: 'deep-ward', name: '深入守卫', glyph: '深', riotId: 8141 },
    ],
    [
      { id: 'ultimate-hunter', name: '终极猎人', glyph: '终', riotId: 8106 },
      { id: 'treasure-hunter', name: '寻宝猎人', glyph: '寻', riotId: 8135 },
      { id: 'relentless-hunter', name: '无情猎手', glyph: '无', riotId: 8105 },
    ],
  ],
}

const SORCERY_PATH: RunePathDefinition = {
  path: pathOf('sorcery'),
  keystones: [
    { id: 'summon-aery', name: '召唤艾黎', glyph: '艾', riotId: 8214 },
    { id: 'arcane-comet', name: '奥术彗星', glyph: '彗', riotId: 8229 },
    { id: 'phase-rush', name: '相位猛冲', glyph: '相', riotId: 8230 },
  ],
  rows: [
    [
      { id: 'nullifying-orb', name: '无效化法球', glyph: '球', riotId: 8224 },
      { id: 'manaflow-band', name: '法力流系带', glyph: '带', riotId: 8226 },
      { id: 'nimbus-cloak', name: '灵光披风', glyph: '光', riotId: 8275 },
    ],
    [
      { id: 'transcendence', name: '超然', glyph: '超', riotId: 8210 },
      { id: 'celerity', name: '迅捷', glyph: '迅', riotId: 8234 },
      { id: 'absolute-focus', name: '绝对专注', glyph: '专', riotId: 8233 },
    ],
    [
      { id: 'scorch', name: '焦灼', glyph: '灼', riotId: 8237 },
      { id: 'waterwalking', name: '水上行走', glyph: '水', riotId: 8232 },
      { id: 'gathering-storm', name: '风暴聚集', glyph: '暴', riotId: 8236 },
    ],
  ],
}

const RESOLVE_PATH: RunePathDefinition = {
  path: pathOf('resolve'),
  keystones: [
    { id: 'grasp-of-the-undying', name: '不灭之握', glyph: '握', riotId: 8437 },
    { id: 'aftershock', name: '余震', glyph: '震', riotId: 8439 },
    { id: 'guardian', name: '守护者', glyph: '守', riotId: 8465 },
  ],
  rows: [
    [
      { id: 'demolish', name: '爆破', glyph: '爆', riotId: 8446 },
      { id: 'font-of-life', name: '生命源泉', glyph: '源', riotId: 8463 },
      { id: 'shield-bash', name: '护盾猛击', glyph: '盾', riotId: 8401 },
    ],
    [
      { id: 'conditioning', name: '调节', glyph: '调', riotId: 8429 },
      { id: 'second-wind', name: '复苏之风', glyph: '风', riotId: 8444 },
      { id: 'bone-plating', name: '骸骨镀层', glyph: '骨', riotId: 8473 },
    ],
    [
      { id: 'overgrowth', name: '过度生长', glyph: '长', riotId: 8451 },
      { id: 'revitalize', name: '复苏', glyph: '苏', riotId: 8453 },
      { id: 'unflinching', name: '坚定', glyph: '定', riotId: 8242 },
    ],
  ],
}

const INSPIRATION_PATH: RunePathDefinition = {
  path: pathOf('inspiration'),
  keystones: [
    { id: 'glacial-augment', name: '冰川增幅', glyph: '冰', riotId: 8351 },
    { id: 'unsealed-spellbook', name: '启封的秘籍', glyph: '秘', riotId: 8360 },
    { id: 'first-strike', name: '先攻', glyph: '先', riotId: 8369 },
  ],
  rows: [
    [
      { id: 'hexflash', name: '海克斯闪现', glyph: '闪', riotId: 8306 },
      { id: 'magical-footwear', name: '神奇之鞋', glyph: '鞋', riotId: 8304 },
      { id: 'cash-back', name: '返现', glyph: '返', riotId: 8321 },
    ],
    [
      { id: 'triple-tonic', name: '三重补药', glyph: '补', riotId: 8313 },
      { id: 'time-warp-tonic', name: '时间扭曲补药', glyph: '时', riotId: 8352 },
      { id: 'biscuit-delivery', name: '饼干配送', glyph: '饼', riotId: 8345 },
    ],
    [
      { id: 'cosmic-insight', name: '星界洞悉', glyph: '星', riotId: 8347 },
      { id: 'approach-velocity', name: '行近速率', glyph: '速', riotId: 8410 },
      { id: 'jack-of-all-trades', name: '多面手', glyph: '面', riotId: 8316 },
    ],
  ],
}

/** 五条符文系的完整真实数据（含基石与 3 排普通符文） */
export const RUNE_PATHS: Readonly<Record<RunePathId, RunePathDefinition>> = {
  precision: PRECISION_PATH,
  domination: DOMINATION_PATH,
  sorcery: SORCERY_PATH,
  resolve: RESOLVE_PATH,
  inspiration: INSPIRATION_PATH,
}

export const RUNE_PATH_LIST: readonly RunePathDefinition[] = [
  PRECISION_PATH,
  DOMINATION_PATH,
  SORCERY_PATH,
  RESOLVE_PATH,
  INSPIRATION_PATH,
]

const PRO_BUILD: RuneBuild = {
  id: 'pro',
  label: '职业选手推荐',
  description: '电刑爆发 + 启迪减冷却，适合中路对线与小规模团战。',
  primary: DOMINATION_PATH,
  secondary: INSPIRATION_PATH,
  spells: ['SummonerFlash', 'SummonerDot'],
  skillOrder: ['Q', 'E', 'W', 'Q', 'Q', 'R'],
  items: [6655, 3020, 3089, 3135, 4645, 3157],
  itemNote: '爆发法师标准三件套，中后期补影焰与中娅沙漏。',
}

const WINRATE_BUILD: RuneBuild = {
  id: 'winrate',
  label: '高胜率套路',
  description: '主宰 + 巫术，强调法力续航与滚雪球能力。',
  primary: DOMINATION_PATH,
  secondary: SORCERY_PATH,
  spells: ['SummonerFlash', 'SummonerTeleport'],
  skillOrder: ['Q', 'W', 'E', 'Q', 'Q', 'R'],
  items: [6655, 3020, 4645, 3089, 3135, 3165],
  itemNote: '高胜率滚雪球路线，重伤与法穿优先。',
}

const BULLY_BUILD: RuneBuild = {
  id: 'bully',
  label: '抗压出装',
  description: '不灭之握 + 启迪，面对强开阵容更耐打。',
  primary: RESOLVE_PATH,
  secondary: INSPIRATION_PATH,
  spells: ['SummonerTeleport', 'SummonerFlash'],
  skillOrder: ['E', 'Q', 'W', 'E', 'E', 'R'],
  items: [6653, 3117, 3116, 3157, 3102, 3089],
  itemNote: '抗压续航路线，先做清线与保命装。',
}

export const RUNE_BUILDS: readonly RuneBuild[] = [PRO_BUILD, WINRATE_BUILD, BULLY_BUILD]

export const DEFAULT_RUNE_BUILD_ID: RuneBuildId = 'pro'

export function getRuneBuild(id: RuneBuildId): RuneBuild {
  return RUNE_BUILDS.find((build) => build.id === id) ?? PRO_BUILD
}

/** 所有合法的 Riot 符文物件 ID（含 5 条系别、全部符文节点与 3 排属性碎片） */
export const VALID_RUNE_PERK_IDS: ReadonlySet<number> = (() => {
  const ids = new Set<number>()
  for (const definition of RUNE_PATH_LIST) {
    ids.add(definition.path.riotId)
    for (const keystone of definition.keystones) ids.add(keystone.riotId)
    for (const row of definition.rows) {
      for (const option of row) ids.add(option.riotId)
    }
  }
  for (const row of STAT_SHARD_ROWS) {
    for (const shard of row) ids.add(shard.id)
  }
  return ids
})()

export interface RunePrimarySelection {
  keystone: string
  /** 3 排主系普通符文，各选 1 个 option.id */
  rows: readonly (string | null | undefined)[]
}

/**
 * 把配置器的选择组装成可直接提交给 LCU 的符文页：
 * 1 基石 + 3 主系普通符文 + 2 副系普通符文 + 3 属性碎片 = 9 个真实 Riot Perk ID。
 */
export function buildRunePageInput(
  championName: string,
  build: RuneBuild,
  selectedPrimary: RunePrimarySelection,
  selectedSub: readonly (string | null | undefined)[],
  selectedShards: RuneShardSelection,
): RunePageInput {
  const keystone = build.primary.keystones.find((option) => option.id === selectedPrimary.keystone)
  if (!keystone) {
    throw new Error(`未知的基石符文：${selectedPrimary.keystone}`)
  }

  if (selectedPrimary.rows.length !== build.primary.rows.length) {
    throw new Error(`主系符文需要选择 ${build.primary.rows.length} 排`)
  }

  const primaryPerks: number[] = []
  for (const [rowIndex, row] of build.primary.rows.entries()) {
    const optionId = selectedPrimary.rows[rowIndex]
    const option = row.find((item) => item.id === optionId)
    if (!option) {
      throw new Error(`主系第 ${rowIndex + 1} 排符文无效：${optionId ?? '未选择'}`)
    }
    primaryPerks.push(option.riotId)
  }

  if (selectedSub.length !== build.secondary.rows.length) {
    throw new Error(`副系符文需要按 ${build.secondary.rows.length} 排提供选择（3 排中选 2 排）`)
  }
  const secondaryPerks: number[] = []
  for (const [rowIndex, optionId] of selectedSub.entries()) {
    if (!optionId) continue
    const row = build.secondary.rows[rowIndex]
    const option = row?.find((item) => item.id === optionId)
    if (!option) {
      throw new Error(`副系第 ${rowIndex + 1} 排符文无效：${optionId}`)
    }
    secondaryPerks.push(option.riotId)
  }
  if (secondaryPerks.length !== 2) {
    throw new Error(`副系符文需要从不同排选择 2 个（当前 ${secondaryPerks.length} 个）`)
  }

  if (selectedShards.length !== STAT_SHARD_ROWS.length) {
    throw new Error('属性碎片需要 3 排各选 1 个')
  }
  const shardPerks: number[] = []
  for (const [rowIndex, shardId] of selectedShards.entries()) {
    const row = STAT_SHARD_ROWS[rowIndex]
    const shard = row?.find((item) => item.id === shardId)
    if (!shard) {
      throw new Error(`属性碎片第 ${rowIndex + 1} 排无效：${shardId}`)
    }
    shardPerks.push(shard.id)
  }

  const selectedPerkIds = [keystone.riotId, ...primaryPerks, ...secondaryPerks, ...shardPerks]
  if (selectedPerkIds.length !== 9) {
    throw new Error(`符文页必须包含 9 个 Perk ID（当前 ${selectedPerkIds.length} 个）`)
  }

  return {
    name: `Akari · ${championName} - ${build.label}`,
    primaryStyleId: build.primary.path.riotId,
    subStyleId: build.secondary.path.riotId,
    selectedPerkIds,
  }
}
