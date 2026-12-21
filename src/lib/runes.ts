/**
 * 符文配置器的官方符文数据（Data Dragon 16.24.1 runesReforged + CommunityDragon perks）。
 *
 * - 全部 5 条符文系、62 枚符文（含 16.24.1 最新的 8992 冥火之触、8224 公理秘术）与 7 枚属性碎片
 * - 每项都带真实 Riot Perk ID、Data Dragon 图标路径、中文名与官方中文效果描述
 * - 所有符文节点都可直接组成 LCU 符文页写入请求
 */
import type { RunePageInput } from '@/types/ipc'

export type RunePathId = 'domination' | 'inspiration' | 'sorcery' | 'resolve' | 'precision'
export type RuneBuildId = 'pro' | 'winrate' | 'bully'

const DDRAGON_CDN = 'https://ddragon.leagueoflegends.com/cdn'
const CDRAGON_PERK_BASE =
  'https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global/default/v1'

export interface RuneOption {
  id: string
  name: string
  /** 真实 Riot Perk ID */
  riotId: number
  /** Data Dragon 图标相对路径，如 `perk-images/Styles/...png` */
  icon: string
  /** 官方中文效果描述 */
  description: string
}

export interface RunePath {
  id: RunePathId
  name: string
  /** 真实 Riot 系别 ID（precision 8000 / domination 8100 / sorcery 8200 / resolve 8400 / inspiration 8300） */
  riotId: number
  /** Data Dragon 符文系徽章图标相对路径 */
  icon: string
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
  /** 紧凑按钮上的简洁数值文案 */
  short: string
  /** Data Dragon 属性碎片图标相对路径 */
  icon: string
  /** 官方中文效果描述 */
  description: string
}

function rune(
  id: string,
  riotId: number,
  name: string,
  icon: string,
  description: string,
): RuneOption {
  return { id, riotId, name, icon, description }
}

function shard(
  id: number,
  name: string,
  short: string,
  icon: string,
  description: string,
): RuneShardOption {
  return { id, name, short, icon, description }
}

/** 3 排属性碎片：进攻 / 灵活 / 防御，每排 3 选 1 */
export const STAT_SHARD_ROWS: readonly [
  readonly RuneShardOption[],
  readonly RuneShardOption[],
  readonly RuneShardOption[],
] = [
  [
    shard(
      5008,
      '适应之力',
      '+9 适应',
      'perk-images/StatMods/StatModsAdaptiveForceIcon.png',
      '+9 适应之力',
    ),
    shard(
      5005,
      '攻击速度',
      '+10% 攻速',
      'perk-images/StatMods/StatModsAttackSpeedIcon.png',
      '+10%攻击速度',
    ),
    shard(
      5007,
      '技能急速',
      '+8 急速',
      'perk-images/StatMods/StatModsCDRScalingIcon.png',
      '+8技能急速',
    ),
  ],
  [
    shard(
      5008,
      '适应之力',
      '+9 适应',
      'perk-images/StatMods/StatModsAdaptiveForceIcon.png',
      '+9 适应之力',
    ),
    shard(
      5010,
      '移动速度',
      '+2% 移速',
      'perk-images/StatMods/StatModsMovementSpeedIcon.png',
      '+2.5% 移动速度',
    ),
    shard(
      5001,
      '成长生命值',
      '+10~180 生命',
      'perk-images/StatMods/StatModsHealthPlusIcon.png',
      '+10-180生命值(基于等级)',
    ),
  ],
  [
    shard(
      5011,
      '生命值',
      '+65 生命',
      'perk-images/StatMods/StatModsHealthScalingIcon.png',
      '+65生命值',
    ),
    shard(
      5013,
      '韧性与减速抗性',
      '+15% 韧性',
      'perk-images/StatMods/StatModsTenacityIcon.png',
      '+15%韧性和减速抗性',
    ),
    shard(
      5001,
      '成长生命值',
      '+10~180 生命',
      'perk-images/StatMods/StatModsHealthPlusIcon.png',
      '+10-180生命值(基于等级)',
    ),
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

const RUNE_PATH_ICONS: Record<RunePathId, string> = {
  precision: 'perk-images/Styles/7201_Precision.png',
  domination: 'perk-images/Styles/7200_Domination.png',
  sorcery: 'perk-images/Styles/7202_Sorcery.png',
  resolve: 'perk-images/Styles/7204_Resolve.png',
  inspiration: 'perk-images/Styles/7203_Whimsy.png',
}

/** 每系主题色（与 RuneIcon 激活光环一致） */
export const RUNE_PATH_COLORS: Record<RunePathId, string> = {
  precision: '#c8aa6e',
  domination: '#e05263',
  sorcery: '#7c8cf8',
  resolve: '#4ec97b',
  inspiration: '#49c4d6',
}

function pathOf(id: RunePathId): RunePath {
  return {
    id,
    name: RUNE_PATH_NAMES[id],
    riotId: RUNE_PATH_RIOT_IDS[id],
    icon: RUNE_PATH_ICONS[id],
  }
}

const PRECISION_PATH: RunePathDefinition = {
  path: pathOf('precision'),
  keystones: [
    rune(
      'conqueror',
      8010,
      '征服者',
      'perk-images/Styles/Precision/Conqueror/Conqueror.png',
      '在攻击敌方英雄时提供适应之力。在达到12层后，将你的一部分伤害转化为等额的治疗效果。',
    ),
    rune(
      'lethal-tempo',
      8008,
      '致命节奏',
      'perk-images/Styles/Precision/LethalTempo/LethalTempoTemp.png',
      '攻击一个敌方英雄会为你提供攻击速度，至多至6层。在满层时，攻击还会附带额外自适应伤害。',
    ),
    rune(
      'fleet-footwork',
      8021,
      '迅捷步法',
      'perk-images/Styles/Precision/FleetFootwork/FleetFootwork.png',
      '攻击和移动会积攒能量层数。在100层时，你的下次攻击会治疗你并提升移动速度。',
    ),
    rune(
      'press-the-attack',
      8005,
      '强攻',
      'perk-images/Styles/Precision/PressTheAttack/PressTheAttack.png',
      '连续3次命中一名敌方英雄将造成额外伤害，并增加你的伤害，直到你离开与英雄的战斗状态。',
    ),
  ],
  rows: [
    [
      rune(
        'absorb-life',
        9101,
        '吸收生命力',
        'perk-images/Styles/Precision/AbsorbLife/AbsorbLife.png',
        '击杀目标后治疗你。',
      ),
      rune(
        'triumph',
        9111,
        '凯旋',
        'perk-images/Styles/Precision/Triumph.png',
        '参与击杀会回复你5%的已损失生命值并提供额外20金币。',
      ),
      rune(
        'presence-of-mind',
        8009,
        '气定神闲',
        'perk-images/Styles/Precision/PresenceOfMind/PresenceOfMind.png',
        '在对一名敌方英雄造成伤害时回复少量法力值或能量值。参与击杀后会回复法力值或能量值。',
      ),
    ],
    [
      rune(
        'legend-alacrity',
        9104,
        '传说：欢欣',
        'perk-images/Styles/Precision/LegendAlacrity/LegendAlacrity.png',
        '参与击杀敌人将提供永久的攻击速度。',
      ),
      rune(
        'legend-haste',
        9105,
        '传说：急速',
        'perk-images/Styles/Precision/LegendHaste/LegendHaste.png',
        '参与击杀敌人将提供永久的基础技能急速。',
      ),
      rune(
        'legend-bloodline',
        9103,
        '传说：血统',
        'perk-images/Styles/Precision/LegendBloodline/LegendBloodline.png',
        '参与击杀敌方英雄会永久提升生命偷取。直到达到上限。一旦达到上限，就会提升你的最大生命值。相对其它传说符文来说，前期更弱但后期更强。',
      ),
    ],
    [
      rune(
        'coup-de-grace',
        8014,
        '恩赐解脱',
        'perk-images/Styles/Precision/CoupDeGrace/CoupDeGrace.png',
        '对低生命值的敌方英雄造成更多伤害。',
      ),
      rune(
        'cut-down',
        8017,
        '砍倒',
        'perk-images/Styles/Precision/CutDown/CutDown.png',
        '对高生命值的敌方英雄造成更多伤害。',
      ),
      rune(
        'last-stand',
        8299,
        '坚毅不倒',
        'perk-images/Styles/Sorcery/LastStand/LastStand.png',
        '当你的生命值较低时，你的攻击对英雄多造成伤害。',
      ),
    ],
  ],
}

const DOMINATION_PATH: RunePathDefinition = {
  path: pathOf('domination'),
  keystones: [
    rune(
      'electrocute',
      8112,
      '电刑',
      'perk-images/Styles/Domination/Electrocute/Electrocute.png',
      '在3秒内用3个独立的攻击或技能命中一位英雄时，会造成额外的自适应伤害。',
    ),
    rune(
      'dark-harvest',
      8128,
      '黑暗收割',
      'perk-images/Styles/Domination/DarkHarvest/DarkHarvest.png',
      '伤害一名低生命值的英雄时会造成自适应伤害并从该猎物身上收割灵魂。',
    ),
    rune(
      'hail-of-blades',
      9923,
      '丛刃',
      'perk-images/Styles/Domination/HailOfBlades/HailOfBlades.png',
      '对一名敌方英雄发起的前3次攻击获得大量攻击速度和额外真实伤害。',
    ),
  ],
  rows: [
    [
      rune(
        'cheap-shot',
        8126,
        '恶意中伤',
        'perk-images/Styles/Domination/CheapShot/CheapShot.png',
        '对移动或行动受损的敌方英雄造成额外真实伤害。',
      ),
      rune(
        'taste-of-blood',
        8139,
        '血之滋味',
        'perk-images/Styles/Domination/TasteOfBlood/GreenTerror_TasteOfBlood.png',
        '在你伤害一名敌方英雄时治疗自身。',
      ),
      rune(
        'sudden-impact',
        8143,
        '猛然冲击',
        'perk-images/Styles/Domination/SuddenImpact/SuddenImpact.png',
        '在使用一次突进、跃击、闪烁、传送效果或离开潜行状态后，用普攻和技能对敌方英雄造成伤害时会造成额外真实伤害。',
      ),
    ],
    [
      rune(
        'sixth-sense',
        8137,
        '第六感',
        'perk-images/Styles/Domination/SixthSense/SixthSense.png',
        '在一段较长的冷却时间后，自动感知一个附近未被追踪且未被看见的守卫，并将其报给全队。 11级：还会使该守卫显形10秒。',
      ),
      rune(
        'grisly-mementos',
        8140,
        '可怖纪念品',
        'perk-images/Styles/Domination/GrislyMementos/GrislyMementos.png',
        '在参与击杀英雄时获得1个纪念品，至多至18个。 获得基于已收集纪念品数量的6饰品急速。',
      ),
      rune(
        'deep-ward',
        8141,
        '深入守卫',
        'perk-images/Styles/Domination/DeepWard/DeepWard.png',
        '你在敌方野区布置的守卫处于深入状态，获得生命值和持续时长。 9级：布置在河道中的守卫也会处于深入状态。',
      ),
    ],
    [
      rune(
        'treasure-hunter',
        8135,
        '寻宝猎人',
        'perk-images/Styles/Domination/TreasureHunter/TreasureHunter.png',
        '独特的参与击杀会基于层数提供额外的金币。',
      ),
      rune(
        'relentless-hunter',
        8105,
        '无情猎手',
        'perk-images/Styles/Domination/RelentlessHunter/RelentlessHunter.png',
        '独特的参与击杀会提供永久的非战斗状态移动速度加成。',
      ),
      rune(
        'ultimate-hunter',
        8106,
        '终极猎人',
        'perk-images/Styles/Domination/UltimateHunter/UltimateHunter.png',
        '独特的参与击杀会永久为你的终极技能提供冷却缩减。',
      ),
    ],
  ],
}

const SORCERY_PATH: RunePathDefinition = {
  path: pathOf('sorcery'),
  keystones: [
    rune(
      'summon-aery',
      8214,
      '召唤：艾黎',
      'perk-images/Styles/Sorcery/SummonAery/SummonAery.png',
      '你的攻击和技能会向目标派出艾黎，来对敌方英雄造成伤害或为友方英雄套上护盾。',
    ),
    rune(
      'arcane-comet',
      8229,
      '奥术彗星',
      'perk-images/Styles/Sorcery/ArcaneComet/ArcaneComet.png',
      '用一个技能对一名英雄造成伤害时，会在其位置处召唤一颗彗星。',
    ),
    rune(
      'phase-rush',
      8230,
      '风暴掠袭者的狂涌',
      'perk-images/Styles/Sorcery/PhaseRush/StormraidersSurgeRuneIcon2.png',
      '对一个英雄造成其25%最大生命值的伤害时，会提供爆发性的移动速度和减速抗性。',
    ),
    rune(
      'deathfire-touch',
      8992,
      '冥火之触',
      'perk-images/Styles/Sorcery/DeathfireTouch/DEATHFIRE_TOUCH_KEYSTONE.png',
      '用一个技能对一名英雄造成伤害时，会持续灼烧该英雄。',
    ),
  ],
  rows: [
    [
      rune(
        'axiom-arcanist',
        8224,
        '公理秘术',
        'perk-images/Styles/Sorcery/NullifyingOrb/Axiom_Arcanist.png',
        '你的终极技能的伤害、治疗和护盾获得提升。参与击杀一名敌方英雄后，会使你的终极技能的当前冷却时间缩短。',
      ),
      rune(
        'manaflow-band',
        8226,
        '法力流系带',
        'perk-images/Styles/Sorcery/ManaflowBand/ManaflowBand.png',
        '用一个技能命中一名敌方英雄时，可永久使你的最大法力值提升25，提升法力的上限为250法力。 在达到250额外法力值后，每5秒回复你1%的已损失法力值。',
      ),
      rune(
        'nimbus-cloak',
        8275,
        '灵光披风',
        'perk-images/Styles/Sorcery/NimbusCloak/6361.png',
        '在你施放一个召唤师技能后，为你提供一个短暂的移动速度提升，并允许你无视单位的碰撞体积。',
      ),
    ],
    [
      rune(
        'transcendence',
        8210,
        '超然',
        'perk-images/Styles/Sorcery/Transcendence/Transcendence.png',
        '在到达以下等级时提供加成： 5级：+5技能急速 8级：+5技能急速 11级：在参与击杀敌方英雄后，使基础技能的剩余冷却时间缩短20%。',
      ),
      rune(
        'celerity',
        8234,
        '迅捷',
        'perk-images/Styles/Sorcery/Celerity/CelerityTemp.png',
        '你身上的所有移动速度加成的效能提升7%并提供1%移动速度。',
      ),
      rune(
        'absolute-focus',
        8233,
        '绝对专注',
        'perk-images/Styles/Sorcery/AbsoluteFocus/AbsoluteFocus.png',
        '在高于70%生命值时，获得额外的自适应伤害。',
      ),
    ],
    [
      rune(
        'scorch',
        8237,
        '焦灼',
        'perk-images/Styles/Sorcery/Scorch/Scorch.png',
        '你每10秒内命中的第一个技能会灼烧英雄。',
      ),
      rune(
        'waterwalking',
        8232,
        '水上行走',
        'perk-images/Styles/Sorcery/Waterwalking/Waterwalking.png',
        '在河道时提供移动速度和法术强度或攻击力，自动适应。',
      ),
      rune(
        'gathering-storm',
        8236,
        '风暴聚集',
        'perk-images/Styles/Sorcery/GatheringStorm/GatheringStorm.png',
        '随着游戏的进程而获得数额不断提升的攻击力或法术强度，自动适应。',
      ),
    ],
  ],
}

const RESOLVE_PATH: RunePathDefinition = {
  path: pathOf('resolve'),
  keystones: [
    rune(
      'grasp-of-the-undying',
      8437,
      '不灭之握',
      'perk-images/Styles/Resolve/GraspOfTheUndying/GraspOfTheUndying.png',
      '在战斗中每过4秒，你对一个英雄发起的下一次普攻将会造成额外魔法伤害、治疗你、并永久提升你的生命值。',
    ),
    rune(
      'aftershock',
      8439,
      '余震',
      'perk-images/Styles/Resolve/VeteranAftershock/VeteranAftershock.png',
      '在你定身一个敌方英雄后提供防御属性，稍后会在你的周围造成爆发性的魔法伤害。',
    ),
    rune(
      'guardian',
      8465,
      '守护者',
      'perk-images/Styles/Resolve/Guardian/Guardian.png',
      '守护你选作技能目标的友军和那些距离你非常近的友军们。如果你和一个被守护的友军即将承受伤害，那么你们两个都会获得一层护盾。',
    ),
  ],
  rows: [
    [
      rune(
        'demolish',
        8446,
        '爆破',
        'perk-images/Styles/Resolve/Demolish/Demolish.png',
        '你对防御塔的第三次攻击造成额外伤害。',
      ),
      rune(
        'font-of-life',
        8463,
        '生命源泉',
        'perk-images/Styles/Resolve/FontOfLife/FontOfLife.png',
        '干扰一个敌方英雄的移动可治疗附近的友方英雄们。',
      ),
      rune(
        'shield-bash',
        8401,
        '护盾猛击',
        'perk-images/Styles/Resolve/MirrorShell/MirrorShell.png',
        '当你获得一个护盾时，你的下次对英雄发起的普攻造成额外自适应伤害。',
      ),
    ],
    [
      rune(
        'conditioning',
        8429,
        '调节',
        'perk-images/Styles/Resolve/Conditioning/Conditioning.png',
        '在12分钟后获得+8护甲和+8魔抗，并使你的护甲和魔抗提升3%。',
      ),
      rune(
        'second-wind',
        8444,
        '复苏之风',
        'perk-images/Styles/Resolve/SecondWind/SecondWind.png',
        '在受到来自一名敌方英雄的伤害后，会持续治疗一些已损失生命值。',
      ),
      rune(
        'bone-plating',
        8473,
        '骸骨镀层',
        'perk-images/Styles/Resolve/BonePlating/BonePlating.png',
        '在承受来自一名敌方英雄的伤害后，你所受的下3次来自英雄的技能或攻击将少造成30-60伤害(基于等级)。 持续时长：1.5秒 冷却时间：55秒',
      ),
    ],
    [
      rune(
        'overgrowth',
        8451,
        '过度生长',
        'perk-images/Styles/Resolve/Overgrowth/Overgrowth.png',
        '在附近有小兵或野怪死亡时获得永久最大生命值。',
      ),
      rune(
        'revitalize',
        8453,
        '复苏',
        'perk-images/Styles/Resolve/Revitalize/Revitalize.png',
        '获得5%治疗和护盾强度。 你对低于40%生命值的目标施放或获得的治疗效果和护盾效果会增强10%。',
      ),
      rune(
        'unflinching',
        8242,
        '坚定',
        'perk-images/Styles/Sorcery/Unflinching/Unflinching.png',
        '在被控制时获得护甲与魔抗。',
      ),
    ],
  ],
}

const INSPIRATION_PATH: RunePathDefinition = {
  path: pathOf('inspiration'),
  keystones: [
    rune(
      'glacial-augment',
      8351,
      '冰川增幅',
      'perk-images/Styles/Inspiration/GlacialAugment/GlacialAugment.png',
      '定身一名敌方英雄时会引发3道冰川射线来减速附近的敌人们并降低他们对你的队友们的伤害。',
    ),
    rune(
      'unsealed-spellbook',
      8360,
      '启封的秘籍',
      'perk-images/Styles/Inspiration/UnsealedSpellbook/UnsealedSpellbook.png',
      '在非战斗状态下置换召唤师技能。置换到独特的召唤师技能时将提升你未来进行置换的速率。',
    ),
    rune(
      'first-strike',
      8369,
      '先攻',
      'perk-images/Styles/Inspiration/FirstStrike/FirstStrike.png',
      '在你率先发起与英雄的战斗时，造成7%额外伤害，持续3秒，并基于该额外伤害提供金币。',
    ),
  ],
  rows: [
    [
      rune(
        'hexflash',
        8306,
        '海克斯科技闪现罗网',
        'perk-images/Styles/Inspiration/HextechFlashtraption/HextechFlashtraption.png',
        '当【闪现】尚未冷却完毕时，它会被替换为海克斯闪现。 海克斯闪现：引导，然后闪烁到一个新位置。',
      ),
      rune(
        'magical-footwear',
        8304,
        '神奇之鞋',
        'perk-images/Styles/Inspiration/MagicalFootwear/MagicalFootwear.png',
        '你在12分钟时获得免费的鞋子，但你在之前不能购买鞋子。每次协助击杀都会让你的鞋子的到来时间提前45秒。',
      ),
      rune(
        'cash-back',
        8321,
        '返现',
        'perk-images/Styles/Inspiration/CashBack/CashBack2.png',
        '在你购买传说级装备时返还一些金币。',
      ),
    ],
    [
      rune(
        'triple-tonic',
        8313,
        '三重补药',
        'perk-images/Styles/Inspiration/PerfectTiming/AlchemistCabinet.png',
        '在达到3级时，获得一瓶【贪财合剂】。 在达到6级时，获得一瓶【原力合剂】。 在达到9级时，获得一瓶【技能合剂】。',
      ),
      rune(
        'time-warp-tonic',
        8352,
        '时间扭曲补药',
        'perk-images/Styles/Inspiration/TimeWarpTonic/TimeWarpTonic.png',
        '药水会即刻提供一部分回复额度。',
      ),
      rune(
        'biscuit-delivery',
        8345,
        '饼干配送',
        'perk-images/Styles/Inspiration/BiscuitDelivery/BiscuitDelivery.png',
        '每过2分钟获得一个免费的【饼干】，直到6分钟为止。享用或出售一个饼干可永久提升你的最大生命值并回复生命值。',
      ),
    ],
    [
      rune(
        'cosmic-insight',
        8347,
        '星界洞悉',
        'perk-images/Styles/Inspiration/CosmicInsight/CosmicInsight.png',
        '+18召唤师技能急速 +10装备急速',
      ),
      rune(
        'approach-velocity',
        8410,
        '行近速率',
        'perk-images/Styles/Resolve/ApproachVelocity/ApproachVelocity.png',
        '朝着附近移动受损的敌方英雄移动时，获得移动速度加成，如果移动受损是你施加的，这个加成还会提升。',
      ),
      rune(
        'jack-of-all-trades',
        8316,
        '多面手',
        'perk-images/Styles/Inspiration/JackOfAllTrades/JackofAllTrades2.png',
        '每从装备中获得一种不同属性，就会获得一层【多面手】。每层为你提供1技能急速。 在5层和10层时获得额外的适应之力。',
      ),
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

// —— 官方图标索引与查询纯函数 ——

const RUNE_ICON_BY_ID: ReadonlyMap<number, string> = (() => {
  const map = new Map<number, string>()
  for (const definition of RUNE_PATH_LIST) {
    map.set(definition.path.riotId, definition.path.icon)
    for (const keystone of definition.keystones) map.set(keystone.riotId, keystone.icon)
    for (const row of definition.rows) {
      for (const option of row) map.set(option.riotId, option.icon)
    }
  }
  for (const row of STAT_SHARD_ROWS) {
    for (const shard of row) {
      if (!map.has(shard.id)) map.set(shard.id, shard.icon)
    }
  }
  return map
})()

const RUNE_PATH_BY_RIOT_ID: ReadonlyMap<number, RunePathDefinition> = new Map(
  RUNE_PATH_LIST.map((definition) => [definition.path.riotId, definition]),
)

interface RuneOptionLookup {
  option: RuneOption
  path: RunePathDefinition
  /** -1 表示基石，0..2 表示普通排 */
  rowIndex: number
}

const RUNE_OPTION_BY_RIOT_ID: ReadonlyMap<number, RuneOptionLookup> = (() => {
  const map = new Map<number, RuneOptionLookup>()
  for (const definition of RUNE_PATH_LIST) {
    for (const keystone of definition.keystones) {
      map.set(keystone.riotId, { option: keystone, path: definition, rowIndex: -1 })
    }
    for (const [rowIndex, row] of definition.rows.entries()) {
      for (const option of row) {
        map.set(option.riotId, { option, path: definition, rowIndex })
      }
    }
  }
  return map
})()

const RUNE_SHARD_BY_ID: ReadonlyMap<number, RuneShardOption> = (() => {
  const map = new Map<number, RuneShardOption>()
  for (const row of STAT_SHARD_ROWS) {
    for (const shard of row) {
      if (!map.has(shard.id)) map.set(shard.id, shard)
    }
  }
  return map
})()

/** 按 Riot 系别 ID（8000/8100/8200/8400/8300）查符文系定义 */
export function runePathByRiotId(styleId: number): RunePathDefinition | null {
  return RUNE_PATH_BY_RIOT_ID.get(styleId) ?? null
}

/** 按 Riot Perk ID 查符文节点（含所属符文系与所在排；rowIndex = -1 表示基石） */
export function runeOptionByRiotId(perkId: number): RuneOptionLookup | null {
  return RUNE_OPTION_BY_RIOT_ID.get(perkId) ?? null
}

/** 按 Riot 属性碎片 ID 查属性碎片定义 */
export function runeShardByRiotId(shardId: number): RuneShardOption | null {
  return RUNE_SHARD_BY_ID.get(shardId) ?? null
}

/** 某枚 Riot Perk ID 所属的符文系（系别徽章 / 符文 / 属性碎片均可查） */
export function runePathOfPerkId(perkId: number): RunePathDefinition | null {
  const path = RUNE_PATH_BY_RIOT_ID.get(perkId)
  if (path) return path
  return RUNE_OPTION_BY_RIOT_ID.get(perkId)?.path ?? null
}

/** 官方符文图标地址（Data Dragon 主源，支持系别 / 符文 / 属性碎片 ID） */
export function runeIconUrl(id: number): string {
  const icon = RUNE_ICON_BY_ID.get(id)
  return icon ? `${DDRAGON_CDN}/img/${icon}` : ''
}

/** 官方符文图标备源地址（CommunityDragon；与主源路径大小写无关） */
export function runeIconFallbackUrl(id: number): string {
  const icon = RUNE_ICON_BY_ID.get(id)
  return icon ? `${CDRAGON_PERK_BASE}/${icon.toLowerCase()}` : ''
}

/** 某枚符文 / 属性碎片 / 符文系的官方中文效果描述 */
export function runeDescriptionOf(id: number): string {
  const path = RUNE_PATH_BY_RIOT_ID.get(id)
  if (path) return `${path.path.name}符文系`
  const option = RUNE_OPTION_BY_RIOT_ID.get(id)
  if (option) return option.option.description
  return RUNE_SHARD_BY_ID.get(id)?.description ?? ''
}

/** 某枚符文 / 属性碎片 / 符文系的官方中文名 */
export function runeDisplayNameOf(id: number): string {
  const path = RUNE_PATH_BY_RIOT_ID.get(id)
  if (path) return path.path.name
  const option = RUNE_OPTION_BY_RIOT_ID.get(id)
  if (option) return option.option.name
  return RUNE_SHARD_BY_ID.get(id)?.name ?? `符文 #${id}`
}

// —— 内置流派模板（兼容既有单测与默认展示） ——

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

// —— 自由主副系符文页构建与校验 ——

export interface RunePrimarySelection {
  keystone: string
  /** 3 排主系普通符文，各选 1 个 option.id */
  rows: readonly (string | null | undefined)[]
}

/** 校验属性碎片 3 排各选 1 个且均为合法 Riot 碎片 ID */
function validateShardIds(shardIds: readonly number[]): number[] {
  if (shardIds.length !== STAT_SHARD_ROWS.length) {
    throw new Error('属性碎片需要 3 排各选 1 个')
  }
  const validated: number[] = []
  for (const [rowIndex, shardId] of shardIds.entries()) {
    const row = STAT_SHARD_ROWS[rowIndex]
    const shard = row?.find((item) => item.id === shardId)
    if (!shard) {
      throw new Error(`属性碎片第 ${rowIndex + 1} 排无效：${shardId}`)
    }
    validated.push(shard.id)
  }
  return validated
}

/**
 * 按任意主副系自由组合构建可直接提交给 LCU 的符文页：
 * - primaryPerkIds: 1 基石 + 3 排普通符文（共 4 个 Riot Perk ID）
 * - secondaryPerkIds: 副系 3 排中任选 2 排（共 2 个 Riot Perk ID，来自不同排）
 * - shardIds: 3 排属性碎片各 1 个
 * 最终严格校验 9 枚真实 Riot Perk ID。
 */
export function buildCustomRunePageInput(
  championName: string,
  label: string,
  primaryStyleId: number,
  subStyleId: number,
  primaryPerkIds: readonly number[],
  secondaryPerkIds: readonly number[],
  shardIds: readonly number[],
): RunePageInput {
  const primaryPath = runePathByRiotId(primaryStyleId)
  if (!primaryPath) {
    throw new Error(`未知的主系符文系：${primaryStyleId}`)
  }
  const subPath = runePathByRiotId(subStyleId)
  if (!subPath) {
    throw new Error(`未知的副系符文系：${subStyleId}`)
  }
  if (primaryPath.path.riotId === subPath.path.riotId) {
    throw new Error('主系与副系不能选择同一条符文系')
  }

  if (primaryPerkIds.length !== 4) {
    throw new Error(`主系符文需要 1 基石 + 3 排普通符文（共 4 个，当前 ${primaryPerkIds.length} 个）`)
  }
  const [keystoneId, ...primaryRowIds] = primaryPerkIds as [number, ...number[]]
  const keystone = primaryPath.keystones.find((option) => option.riotId === keystoneId)
  if (!keystone) {
    throw new Error(`主系基石符文无效：${keystoneId} 不属于${primaryPath.path.name}`)
  }
  const primaryIds: number[] = []
  for (const [rowIndex, perkId] of primaryRowIds.entries()) {
    const option = primaryPath.rows[rowIndex]?.find((item) => item.riotId === perkId)
    if (!option) {
      throw new Error(`主系第 ${rowIndex + 1} 排符文无效：${perkId}`)
    }
    primaryIds.push(option.riotId)
  }

  if (secondaryPerkIds.length !== 2) {
    throw new Error(`副系符文需要从 3 排中选 2 排（共 2 个，当前 ${secondaryPerkIds.length} 个）`)
  }
  const secondaryIds: number[] = []
  const usedSecondaryRows = new Set<number>()
  for (const perkId of secondaryPerkIds) {
    const lookup = runeOptionByRiotId(perkId)
    if (!lookup) {
      throw new Error(`未知的副系符文 Perk ID：${perkId}`)
    }
    if (lookup.path.path.riotId !== subPath.path.riotId || lookup.rowIndex < 0) {
      throw new Error(`副系符文无效：${perkId} 不属于${subPath.path.name}普通符文`)
    }
    if (usedSecondaryRows.has(lookup.rowIndex)) {
      throw new Error(`副系符文需要来自不同排：第 ${lookup.rowIndex + 1} 排重复选择`)
    }
    usedSecondaryRows.add(lookup.rowIndex)
    secondaryIds.push(lookup.option.riotId)
  }

  const shardIdsValidated = validateShardIds(shardIds)

  const selectedPerkIds = [
    keystone.riotId,
    ...primaryIds,
    ...secondaryIds,
    ...shardIdsValidated,
  ]
  if (selectedPerkIds.length !== 9) {
    throw new Error(`符文页必须包含 9 个 Perk ID（当前 ${selectedPerkIds.length} 个）`)
  }
  for (const perkId of selectedPerkIds) {
    if (!VALID_RUNE_PERK_IDS.has(perkId)) {
      throw new Error(`符文页包含未知的 Riot Perk ID：${perkId}`)
    }
  }

  return {
    name: `Akari · ${championName} - ${label}`,
    primaryStyleId: primaryPath.path.riotId,
    subStyleId: subPath.path.riotId,
    selectedPerkIds,
  }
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

  const shardPerks = validateShardIds(selectedShards)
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
