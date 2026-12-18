/** 符文配置器的本地方案数据：职业选手推荐 / 高胜率套路 / 抗压出装。 */

export type RunePathId = 'domination' | 'inspiration' | 'sorcery' | 'resolve' | 'precision'
export type RuneBuildId = 'pro' | 'winrate' | 'bully'

export interface RuneOption {
  id: string
  name: string
  /** 圆形节点里显示的单个汉字 */
  glyph: string
}

export interface RunePath {
  id: RunePathId
  name: string
}

export interface RuneBuild {
  id: RuneBuildId
  label: string
  description: string
  primary: {
    path: RunePath
    keystones: RuneOption[]
    /** 3 行，每行 3 个备选 */
    rows: RuneOption[][]
  }
  secondary: {
    path: RunePath
    /** 2 行，每行 3 个备选 */
    rows: RuneOption[][]
  }
  spells: [string, string]
  skillOrder: Array<'Q' | 'W' | 'E' | 'R'>
  items: number[]
  itemNote: string
}

export const RUNE_PATH_NAMES: Record<RunePathId, string> = {
  domination: '主宰',
  inspiration: '启迪',
  sorcery: '巫术',
  resolve: '坚决',
  precision: '精密',
}

const DOMINATION_KEYSTONES: RuneOption[] = [
  { id: 'electrocute', name: '电刑', glyph: '电' },
  { id: 'predator', name: '掠食者', glyph: '掠' },
  { id: 'dark-harvest', name: '黑暗收割', glyph: '收' },
]
const DOMINATION_ROWS: RuneOption[][] = [
  [
    { id: 'cheap-shot', name: '恶意中伤', glyph: '恶' },
    { id: 'sudden-impact', name: '猛然冲击', glyph: '猛' },
    { id: 'taste-of-blood', name: '血之滋味', glyph: '血' },
  ],
  [
    { id: 'eyeball-collection', name: '眼球收集器', glyph: '眼' },
    { id: 'zombie-ward', name: '僵尸守卫', glyph: '僵' },
    { id: 'poro-snax', name: '魄罗佳肴', glyph: '魄' },
  ],
  [
    { id: 'ultimate-hunter', name: '终极猎人', glyph: '终' },
    { id: 'treasure-hunter', name: '寻宝猎人', glyph: '寻' },
    { id: 'relentless-hunter', name: '无情猎手', glyph: '无' },
  ],
]

const INSPIRATION_ROWS: RuneOption[][] = [
  [
    { id: 'magical-footwear', name: '神奇之鞋', glyph: '鞋' },
    { id: 'perfect-timing', name: '完美时机', glyph: '时' },
    { id: 'hexflash', name: '海克斯闪现', glyph: '闪' },
  ],
  [
    { id: 'cosmic-insight', name: '星界洞悉', glyph: '星' },
    { id: 'time-warp-tonic', name: '时间扭曲补药', glyph: '补' },
    { id: 'approach-velocity', name: '行进速率', glyph: '速' },
  ],
]

const SORCERY_ROWS: RuneOption[][] = [
  [
    { id: 'manaflow-band', name: '法力流系带', glyph: '带' },
    { id: 'nimbus-cloak', name: '灵光披风', glyph: '光' },
    { id: 'nullifying-orb', name: '无效化法球', glyph: '球' },
  ],
  [
    { id: 'transcendence', name: '超然', glyph: '超' },
    { id: 'celerity', name: '迅捷', glyph: '迅' },
    { id: 'absolute-focus', name: '绝对专注', glyph: '专' },
  ],
]

const RESOLVE_KEYSTONES: RuneOption[] = [
  { id: 'grasp-of-the-undying', name: '不灭之握', glyph: '握' },
  { id: 'aftershock', name: '余震', glyph: '震' },
  { id: 'guardian', name: '守护者', glyph: '守' },
]
const RESOLVE_ROWS: RuneOption[][] = [
  [
    { id: 'demolish', name: '爆破', glyph: '爆' },
    { id: 'font-of-life', name: '生命源泉', glyph: '源' },
    { id: 'shield-bash', name: '盾牌猛击', glyph: '盾' },
  ],
  [
    { id: 'second-wind', name: '复苏之风', glyph: '风' },
    { id: 'conditioning', name: '调节', glyph: '调' },
    { id: 'bone-plating', name: '骸骨镀层', glyph: '骨' },
  ],
  [
    { id: 'overgrowth', name: '过度生长', glyph: '长' },
    { id: 'revitalize', name: '复苏', glyph: '苏' },
    { id: 'unflinching', name: '坚定', glyph: '定' },
  ],
]

const PRO_BUILD: RuneBuild = {
  id: 'pro',
  label: '职业选手推荐',
  description: '电刑爆发 + 启迪减冷却，适合中路对线与小规模团战。',
  primary: {
    path: { id: 'domination', name: RUNE_PATH_NAMES.domination },
    keystones: DOMINATION_KEYSTONES,
    rows: DOMINATION_ROWS,
  },
  secondary: { path: { id: 'inspiration', name: RUNE_PATH_NAMES.inspiration }, rows: INSPIRATION_ROWS },
  spells: ['SummonerFlash', 'SummonerDot'],
  skillOrder: ['Q', 'E', 'W', 'Q', 'Q', 'R'],
  items: [6655, 3020, 3089, 3135, 4645, 3157],
  itemNote: '爆发法师标准三件套，中后期补影焰与中娅沙漏。',
}

const WINRATE_BUILD: RuneBuild = {
  id: 'winrate',
  label: '高胜率套路',
  description: '主宰 + 巫术，强调法力续航与滚雪球能力。',
  primary: {
    path: { id: 'domination', name: RUNE_PATH_NAMES.domination },
    keystones: DOMINATION_KEYSTONES,
    rows: DOMINATION_ROWS,
  },
  secondary: { path: { id: 'sorcery', name: RUNE_PATH_NAMES.sorcery }, rows: SORCERY_ROWS },
  spells: ['SummonerFlash', 'SummonerTeleport'],
  skillOrder: ['Q', 'W', 'E', 'Q', 'Q', 'R'],
  items: [6655, 3020, 4645, 3089, 3135, 3165],
  itemNote: '高胜率滚雪球路线，重伤与法穿优先。',
}

const BULLY_BUILD: RuneBuild = {
  id: 'bully',
  label: '抗压出装',
  description: '不灭之握 + 启迪，面对强开阵容更耐打。',
  primary: {
    path: { id: 'resolve', name: RUNE_PATH_NAMES.resolve },
    keystones: RESOLVE_KEYSTONES,
    rows: RESOLVE_ROWS,
  },
  secondary: { path: { id: 'inspiration', name: RUNE_PATH_NAMES.inspiration }, rows: INSPIRATION_ROWS },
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
