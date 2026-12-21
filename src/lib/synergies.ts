/**
 * 海克斯大乱斗核心羁绊/流派数据与局内三选一对比决策（纯函数，无 Tauri / Vue 依赖）。
 *
 * - 8 大核心流派基于 CommunityDragon 官方 `cherry-augments.json` / `augment-lists.json`
 *   已核实的真实 apiName 与官方中文名整理
 * - `AUGMENT_FALLBACK_SUMMARIES` 只在后端未提供官方中文 `description` 时兜底，并明确标注「模式简述」
 * - `evaluateCompareSlots` 负责三选一横向对比的推荐排序、胜率差、陷阱预警与羁绊协同提示
 */
import type { AramChampionBuild, AugmentRecord, ChampionAugmentStat } from '@/types/ipc'

export type SynergyRole = 'MAGE' | 'MARKSMAN' | 'FIGHTER' | 'ASSASSIN' | 'TANK' | 'SUPPORT'

export interface SynergyMember {
  /** CommunityDragon 官方 apiName（真实数据，大小写不敏感匹配） */
  apiName: string
  /** CommunityDragon 官方中文名 */
  name: string
}

export interface SynergyCoreCombo {
  /** 2 件 / 3 件核心协同 */
  count: 2 | 3
  label: string
  text: string
}

export interface SynergySet {
  id: string
  /** 完整名称，如「金币雨 · 经济发育」 */
  name: string
  /** 紧凑胶囊用短名，如「金币雨」 */
  shortName: string
  /** 流派标签，如「经济发育」 */
  archetype: string
  /** 套装看点 */
  summary: string
  /** 2 件 / 3 件核心协同看点 */
  combos: readonly SynergyCoreCombo[]
  /** 适配英雄类型中文描述 */
  fits: readonly string[]
  /** 适配定位（用于一图流定位筛选） */
  roles: readonly SynergyRole[]
  /** 套内全部海克斯成员 */
  members: readonly SynergyMember[]
}

/** 8 大海克斯大乱斗核心羁绊/流派 */
export const SYNERGY_SETS: readonly SynergySet[] = [
  {
    id: 'gold-rain',
    name: '金币雨 · 经济发育',
    shortName: '金币雨',
    archetype: '经济发育',
    summary: '疯狂滚雪球、10 分钟六神装',
    combos: [
      { count: 2, label: '2 件协同', text: '夺金 + 捐赠：击杀与金币收益互相喂养，雪球滚得飞快' },
      {
        count: 3,
        label: '3 件协同',
        text: '尖端发明家 + 属性叠属性：装备与面板提前成型，10 分钟六神装',
      },
    ],
    fits: ['射手', '法师', '发育型英雄'],
    roles: ['MARKSMAN', 'MAGE'],
    members: [
      { apiName: 'Goldrend', name: '夺金' },
      { apiName: 'Donation', name: '捐赠' },
      { apiName: 'ARAM_ApexInventor', name: '尖端发明家' },
      { apiName: 'ARAM_FromBeginningToEnd', name: '有始有终' },
      { apiName: 'ARAM_Upgrade_Collector', name: '升级：收集者' },
      { apiName: 'ARAM_Stats', name: '属性！' },
      { apiName: 'ARAM_StatsOnStats', name: '属性叠属性！' },
      { apiName: 'ARAM_StatsOnStatsOnStats', name: '属性叠属性叠属性！' },
    ],
  },
  {
    id: 'dive-bomb',
    name: '俯冲炸弹 · 复活自爆',
    shortName: '俯冲炸弹',
    archetype: '复活自爆',
    summary: '缩短复活、进场或阵亡连环自爆',
    combos: [
      { count: 2, label: '2 件协同', text: '俯冲轰炸 + 小丑学院：阵亡自爆与复活缩短循环' },
      {
        count: 3,
        label: '3 件协同',
        text: '灵魄炸弹 + 冰雪爆裂 + 罪恶快感：进场与阵亡都能连环爆炸清场',
      },
    ],
    fits: ['刺客', '战士', '开团坦克'],
    roles: ['ASSASSIN', 'FIGHTER', 'TANK'],
    members: [
      { apiName: 'ARAM_DiveBomber', name: '俯冲轰炸' },
      { apiName: 'ARAM_ClownCollege', name: '小丑学院' },
      { apiName: 'ARAM_SpiritBomb', name: '灵魄炸弹' },
      { apiName: 'Snowbomb', name: '冰雪爆裂' },
      { apiName: 'ARAM_GetExcited', name: '罪恶快感' },
      { apiName: 'GetJinxed', name: '罪恶快感！' },
    ],
  },
  {
    id: 'stackosaurus',
    name: '叠角龙 · 无限成长',
    shortName: '叠角龙',
    archetype: '无限成长',
    summary: '永久层数翻倍、越打越无解',
    combos: [
      { count: 2, label: '2 件协同', text: '叠角龙 + 钢化你心：永久层数翻倍，越早拿越滚越肥' },
      {
        count: 3,
        label: '3 件协同',
        text: '超凡邪恶 + 坦克引擎 + 歌利亚巨人：双抗血量与法强同步暴涨',
      },
    ],
    fits: ['坦克', '战士', '无限叠层'],
    roles: ['TANK', 'FIGHTER'],
    members: [
      { apiName: 'ARAM_StackosaurusRex', name: '叠角龙' },
      { apiName: 'ARAM_Quest_SteelYourHeart', name: '钢化你心' },
      { apiName: 'ARAM_PhenomenalEvil', name: '超凡邪恶' },
      { apiName: 'ARAM_TankEngine', name: '坦克引擎' },
      { apiName: 'ARAM_Goliath', name: '歌利亚巨人' },
      { apiName: 'SoulEater', name: '吞噬灵魂' },
    ],
  },
  {
    id: 'archmage',
    name: '大法师 · 无限技能',
    shortName: '大法师',
    archetype: '无限技能',
    summary: '超高急速、法力循环、技能零空窗',
    combos: [
      { count: 2, label: '2 件协同', text: '大法师 + 尤里卡：技能急速与回蓝形成法力循环' },
      { count: 3, label: '3 件协同', text: '循环往复 + 溢流 + 魔法飞弹：技能零空窗，持续倾泻火力' },
    ],
    fits: ['法师', '辅助', '技能型英雄'],
    roles: ['MAGE', 'SUPPORT'],
    members: [
      { apiName: 'ARAM_Archmage', name: '大法师' },
      { apiName: 'ARAM_Eureka', name: '尤里卡' },
      { apiName: 'ARAM_Recursion', name: '循环往复' },
      { apiName: 'InfiniteRecursion', name: '无限循环往复' },
      { apiName: 'ARAM_SpecializedRecursion', name: '急速之追求' },
      { apiName: 'ARAM_BreadAndButter', name: '面包和黄油' },
      { apiName: 'ARAM_BreadAndCheese', name: '面包和奶酪' },
      { apiName: 'ARAM_BreadAndJam', name: '面包和果酱' },
      { apiName: 'ARAM_Overflow', name: '溢流' },
      { apiName: 'ARAM_MagicMissile', name: '魔法飞弹' },
    ],
  },
  {
    id: 'snowball',
    name: '下雪天 · 超级雪球',
    shortName: '下雪天',
    archetype: '超级雪球',
    summary: '雪球减 CD、巨型雪球开团与位移拉扯',
    combos: [
      {
        count: 2,
        label: '2 件协同',
        text: '下雪天 + 史上最大雪球：雪球冷却大减，巨型雪球先手开团',
      },
      { count: 3, label: '3 件协同', text: '神圣雪球 + 弹球 + 闪现向前：连环控场与位移拉扯' },
    ],
    fits: ['开团坦克', '刺客', '控制法师'],
    roles: ['TANK', 'ASSASSIN', 'MAGE'],
    members: [
      { apiName: 'ARAM_Snowday', name: '下雪天' },
      { apiName: 'BiggestSnowballEver', name: '史上最大雪球' },
      { apiName: 'GoldenSnowball', name: '神圣雪球' },
      { apiName: 'PinballSnowball', name: '弹球' },
      { apiName: 'Snowbomb', name: '冰雪爆裂' },
      { apiName: 'ARAM_Flashy', name: '闪现向前' },
      { apiName: 'Flash2', name: '闪闪现现' },
    ],
  },
  {
    id: 'bees',
    name: '小蜜蜂 · 特效召唤',
    shortName: '小蜜蜂',
    archetype: '特效召唤',
    summary: '召唤物与高攻速特效流、粘人持续压制',
    combos: [
      { count: 2, label: '2 件协同', text: '小蜜蜂！！！ + 弹跳蜜蜂：蜂群持续弹跳叮咬' },
      { count: 3, label: '3 件协同', text: '仆从大师 + 双刀流 + 台风：高攻速特效召唤流粘人压制' },
    ],
    fits: ['射手', '战士', '召唤流'],
    roles: ['MARKSMAN', 'FIGHTER'],
    members: [
      { apiName: 'BEES', name: '小蜜蜂！！！' },
      { apiName: 'BouncingBees', name: '弹跳蜜蜂' },
      { apiName: 'ARAM_Minionmancer', name: '仆从大师' },
      { apiName: 'TickleMonster', name: '嗡嗡怪兽' },
      { apiName: 'ARAM_DualWield', name: '双刀流' },
      { apiName: 'ARAM_Typhoon', name: '台风' },
      { apiName: 'ARAM_EtherealWeapon', name: '虚幻武器' },
      { apiName: 'ARAM_TapDancer', name: '踢踏舞' },
    ],
  },
  {
    id: 'crit-burst',
    name: '暴击处决 · 极致爆发',
    shortName: '暴击处决',
    archetype: '极致爆发',
    summary: '技能暴击、穿甲秒脆皮、暴击回血',
    combos: [
      { count: 2, label: '2 件协同', text: '珠光护手 + 珠光手镯：技能可以暴击，爆发上限质变' },
      {
        count: 3,
        label: '3 件协同',
        text: '关键暴击 + 穿针引线 + 会心治疗：穿甲斩杀脆皮还能暴击回血',
      },
    ],
    fits: ['刺客', '射手', '爆发法师'],
    roles: ['ASSASSIN', 'MARKSMAN', 'MAGE'],
    members: [
      { apiName: 'ARAM_JeweledGauntlet', name: '珠光护手' },
      { apiName: 'JeweledBracelet', name: '珠光手镯' },
      { apiName: 'ARAM_ItsCritical', name: '关键暴击' },
      { apiName: 'CriticalRhythm', name: '暴击律动' },
      { apiName: 'ARAM_CriticalHealing', name: '会心治疗' },
      { apiName: 'ARAM_Vulnerability', name: '易损' },
      { apiName: 'ARAM_ThreadtheNeedle', name: '穿针引线' },
      { apiName: 'GlassCannon', name: '玻璃大炮' },
    ],
  },
  {
    id: 'ultimate',
    name: '终极刷新 · 大招连发',
    shortName: '终极刷新',
    archetype: '大招连发',
    summary: '大招重置与免控、团战连放两波 R',
    combos: [
      { count: 2, label: '2 件协同', text: '终极刷新 + 终极唤醒：终极技能冷却大幅缩短' },
      {
        count: 3,
        label: '3 件协同',
        text: '终极不可阻挡 + 杀戮时间到了 + 最终形态：团战免控连放两波 R',
      },
    ],
    fits: ['大招流法师', '战士', '开团坦克'],
    roles: ['MAGE', 'FIGHTER', 'TANK'],
    members: [
      { apiName: 'ARAM_UltimateRevolution', name: '终极刷新' },
      { apiName: 'UltimateAwakening', name: '终极唤醒' },
      { apiName: 'UltimateRecursion', name: '终极循环往复' },
      { apiName: 'ARAM_UltimateUnstoppable', name: '终极不可阻挡' },
      { apiName: 'ARAM_ItsKillingTime', name: '杀戮时间到了' },
      { apiName: 'FinalForm', name: '最终形态' },
      { apiName: 'ARAM_FeyMagic', name: '精怪魔法' },
    ],
  },
]

/**
 * KIWI 专属经典简述兜底表（key 为官方 apiName）。
 * 仅当后端 `augment.description` 为空时使用，界面会明确标注「模式简述」。
 */
export const AUGMENT_FALLBACK_SUMMARIES: Readonly<Record<string, string>> = {
  // —— 金币雨 · 经济发育 ——
  Goldrend: '参与击杀或攻击敌方英雄时获取额外金币，滚起经济雪球。',
  Donation: '将部分金币转化为属性或分给队友，强化团队经济循环。',
  ARAM_ApexInventor: '提升装备急速，并强化成装带来的属性收益。',
  ARAM_FromBeginningToEnd: '开局获得额外金币，并随对局推进持续补充经济。',
  ARAM_Upgrade_Collector: '强化收集者效果，处决低血量敌人并获取额外金币。',
  ARAM_Stats: '直接获得一批随机基础属性，全面提升作战能力。',
  ARAM_StatsOnStats: '每次获得属性时额外叠加一份属性，成长越滚越快。',
  ARAM_StatsOnStatsOnStats: '属性叠加效果再翻倍，中后期面板暴涨。',
  // —— 俯冲炸弹 · 复活自爆 ——
  ARAM_DiveBomber: '阵亡后短暂延迟并原地爆炸，对周围敌人造成范围伤害。',
  ARAM_ClownCollege: '缩短复活时间，复活后获得短暂爆发与加速。',
  ARAM_SpiritBomb: '阵亡时释放灵魄炸弹，对附近敌人造成伤害并减速。',
  Snowbomb: '阵亡或雪球命中后引爆冰霜，造成范围伤害与减速。',
  ARAM_GetExcited: '参与击杀后获得移速与攻速，连续击杀延长效果。',
  GetJinxed: '罪恶快感的强化版，参与击杀后触发更强的爆发增益。',
  // —— 叠角龙 · 无限成长 ——
  ARAM_StackosaurusRex: '永久成长层数效果提高，技能与攻击叠加双倍收益。',
  ARAM_Quest_SteelYourHeart: '永久叠加生命与护甲，越战越肉。',
  ARAM_PhenomenalEvil: '技能命中永久叠加法术强度，持续成长。',
  ARAM_TankEngine: '承受伤害与参与击杀永久提升最大生命值。',
  ARAM_Goliath: '获得大量最大生命值与体型，并附带韧性。',
  SoulEater: '参与击杀永久吞噬灵魂，叠加生命值与全能吸血。',
  // —— 大法师 · 无限技能 ——
  ARAM_Archmage: '大幅提升技能急速，并强化法术强度收益。',
  ARAM_Eureka: '获得大量法力回复，施放技能时缩减冷却。',
  ARAM_Recursion: '技能命中返还部分冷却，使技能衔接更紧密。',
  InfiniteRecursion: '循环往复效果升级，技能冷却返还比例更高。',
  ARAM_SpecializedRecursion: '提升技能急速，并进一步缩短核心技能冷却。',
  ARAM_BreadAndButter: '主技能获得额外急速与伤害加成。',
  ARAM_BreadAndCheese: '主技能命中后回复法力并造成额外伤害。',
  ARAM_BreadAndJam: '主技能连续命中时进一步缩短冷却。',
  ARAM_Overflow: '法力值上限转化为技能急速与法术强度。',
  ARAM_MagicMissile: '技能命中敌人时发射魔法飞弹，造成额外魔法伤害。',
  // —— 下雪天 · 超级雪球 ——
  ARAM_Snowday: '雪球冷却时间大幅缩短，命中敌人附带减速。',
  BiggestSnowballEver: '雪球体积与伤害提升，命中后击飞附近敌人。',
  GoldenSnowball: '雪球命中后获得护盾与短暂加速，强化开团生存。',
  PinballSnowball: '雪球命中后反弹至附近敌人，造成连环撞击。',
  ARAM_Flashy: '闪现冷却缩短，施放闪现后获得爆发性移速。',
  Flash2: '闪现冷却进一步缩短，并可储存额外闪现充能。',
  // —— 小蜜蜂 · 特效召唤 ——
  BEES: '攻击与技能命中会召唤小蜜蜂追击敌人。',
  BouncingBees: '小蜜蜂在敌人之间弹跳，造成额外魔法伤害。',
  ARAM_Minionmancer: '召唤物数量与属性提升，强化召唤流压制。',
  TickleMonster: '攻击附带额外魔法伤害，攻速越快触发越频繁。',
  ARAM_DualWield: '攻击附带额外一次弱化打击，提升特效触发频率。',
  ARAM_Typhoon: '攻击命中时卷起台风，对周围敌人造成范围伤害。',
  ARAM_EtherealWeapon: '攻击附带额外魔法伤害，并提升攻击特效收益。',
  ARAM_TapDancer: '攻击或施放技能后叠加攻速与移速。',
  // —— 暴击处决 · 极致爆发 ——
  ARAM_JeweledGauntlet: '技能可以暴击，暴击时造成额外伤害。',
  JeweledBracelet: '技能暴击几率提升，暴击后回复少量生命。',
  ARAM_ItsCritical: '暴击伤害大幅提升，暴击时附加额外伤害。',
  CriticalRhythm: '暴击后获得攻速与移速，连续暴击延长效果。',
  ARAM_CriticalHealing: '暴击时回复生命值，提升持续作战能力。',
  ARAM_Vulnerability: '攻击与技能使敌人易损，承受更多暴击伤害。',
  ARAM_ThreadtheNeedle: '获得护甲穿透与法术穿透，强化暴击爆发。',
  GlassCannon: '造成伤害大幅提升，但自身承受伤害增加。',
  // —— 终极刷新 · 大招连发 ——
  ARAM_UltimateRevolution: '施放终极技能后返还部分冷却，可更快再次施放。',
  UltimateAwakening: '终极技能等级与冷却缩减提升，大招更快转好。',
  UltimateRecursion: '终极技能命中返还大量冷却时间。',
  ARAM_UltimateUnstoppable: '施放终极技能时获得控制免疫与减伤。',
  ARAM_ItsKillingTime: '施放终极技能后进入亢奋，提升伤害与移速。',
  FinalForm: '施放终极技能后短暂强化全部技能效果。',
  ARAM_FeyMagic: '技能命中附加精怪魔法，缩短终极技能冷却。',
  // —— 预览词典里已有的通用海克斯也补一份经典简述 ——
  ARAM_Inventor: '获得一件随机成装，并提升装备急速。',
  ARAM_Executioner: '对低生命值敌人造成额外伤害，击杀后回复法力。',
  ARAM_Medkit: '使用召唤师技能后回复生命值并短暂获得加速。',
  ARAM_FrostTouch: '技能命中减速敌人，并造成额外魔法伤害。',
  ARAM_EnergyDrink: '参与击杀后回复生命值与法力值。',
  ARAM_BloodHunter: '对英雄造成伤害时获得全能吸血。',
  ARAM_Overclock: '技能急速提升，施放技能后短暂叠加。',
  ARAM_GiantForm: '体型增大，获得额外最大生命值与韧性。',
  ARAM_EndlessOrb: '技能命中时减少终极技能的冷却时间。',
  ARAM_Marksman: '远程攻击附带额外物理伤害与护甲穿透。',
  ARAM_SoulSiphon: '参与击杀永久获得法术强度。',
  ARAM_MagicWeave: '施放技能后强化下次攻击，造成额外魔法伤害。',
  ARAM_ExecutionDecree: '对低于 40% 生命值的敌人造成处决伤害。',
  ARAM_InfiniteFire: '大幅降低技能冷却，但受到额外伤害。',
  ARAM_InventorMaster: '强化你的装备效果，每件成装提供额外属性。',
  ARAM_Colossus: '获得大量最大生命值，控制敌人时回复生命。',
  ARAM_Starfall: '技能命中召唤星尘，叠满后造成范围魔法伤害。',
}

/**
 * 拼音别名表（key 为小写 apiName）：支持全拼与首字母缩写，方便局内快速输入。
 * 真实全称 / 英文 apiName 本身也会参与匹配。
 */
export const AUGMENT_PINYIN_ALIASES: Readonly<Record<string, string>> = {
  goldrend: 'duojin dj',
  donation: 'juanzeng jz',
  aram_apexinventor: 'jianduanfamingjia jdfmj',
  aram_frombeginningtoend: 'youshiyoushi ysyz youshiyouzhong',
  aram_upgrade_collector: 'shengjishoujizhe sjshjz shoujizhe',
  aram_stats: 'shuxing sx',
  aram_statsonstats: 'shuxingdieshuxing sxdsx',
  aram_statsonstatsonstats: 'shuxingdieshuxingdieshuxing sxdsxdsx',
  aram_divebomber: 'fuchonghongzha fchz',
  aram_clowncollege: 'xiaochouxueyuan xcxy',
  aram_spiritbomb: 'lingpobadan lpzd lingpo',
  snowbomb: 'bingxuebaolie bxbl',
  aram_getexcited: 'zuiekuaigan zekg',
  getjinxed: 'zuiekuaigan zekg jinxed',
  aram_stackosaurusrex: 'diejiaolong djl',
  aram_quest_steelyourheart: 'ganghuangnixin ghxn ganghuashenxin',
  aram_phenomenalevil: 'chaofanxiee cfxe',
  aram_tankengine: 'tankeyinqing tkyq',
  aram_goliath: 'geliyajuren gljr geliya',
  souleater: 'tunshilinghun tslh',
  aram_archmage: 'dafashi dfs',
  aram_eureka: 'youlika ylka',
  aram_recursion: 'xunhuanwangfu xhwf',
  infiniterecursion: 'wuxianxunhuanwangfu wxxhwf',
  aram_specializedrecursion: 'jisuzhizhuiqi jszzq',
  aram_breadandbutter: 'mianbaohenaiyou mbhny',
  aram_breadandcheese: 'mianbaohenailao mbhnl',
  aram_breadandjam: 'mianbaohenaguojiang mbhgj',
  aram_overflow: 'yiliu yl',
  aram_magicmissile: 'mofafeidan mffd',
  aram_snowday: 'xiaxuetian xxt',
  biggestsnowballever: 'shishangzuidaxueqiu sszdxq',
  goldensnowball: 'shenshengxueqiu ssxq',
  pinballsnowball: 'tanqiu tq pinball',
  aram_flashy: 'shanxianxiangqian sxxq',
  flash2: 'shanshanxianxian ssxx shanxian',
  bees: 'xiaomifeng xmf bees',
  bouncingbees: 'tantiaomifeng ttmf',
  aram_minionmancer: 'pucongdashi pcds',
  ticklemonster: 'wengwengguai wwg',
  aram_dualwield: 'shuandaoliu sdl',
  aram_typhoon: 'taifeng tf',
  aram_etherealweapon: 'xuhuanwuqi xhwq',
  aram_tapdancer: 'titawu ttw',
  aram_jeweledgauntlet: 'zhuguanghushou zghs',
  jeweledbracelet: 'zhuguangshouzhuo zgshz',
  aram_itscritical: 'guanjianbaoji gjbj',
  criticalrhythm: 'baojilvdong bjld',
  aram_criticalhealing: 'huixinzhiliao hxzl',
  aram_vulnerability: 'yisun ys',
  aram_threadtheneedle: 'chuanzhenyinxian czyx',
  glasscannon: 'bolidapao bldp',
  aram_ultimaterevolution: 'zhongjishuaxin zjsx',
  ultimateawakening: 'zhongjihuanxing zjhx',
  ultimaterecursion: 'zhongjixunhuanwangfu zjxhxhwf',
  aram_ultimateunstoppable: 'zhongjibukezudang zjbkzd',
  aram_itskillingtime: 'shalu shijiandaole slsjdle',
  finalform: 'zuizhongxingtai zzxt',
  aram_feymagic: 'jingguaimofa jgmf',
  // 预览词典里已有的通用海克斯
  aram_inventor: 'famingjia fmj',
  aram_executioner: 'chujuezhe cjz',
  aram_medkit: 'jijiubao jjb',
  aram_frosttouch: 'bingshuangzhichu bszc',
  aram_energydrink: 'nengliangyinliao nlyl',
  aram_bloodhunter: 'shixuelieshou sxlx',
  aram_overclock: 'chaopinyunzhuan cpyz',
  aram_giantform: 'juxinghua jxh',
  aram_endlessorb: 'wujinqiu wjq',
  aram_marksman: 'shensheshou sss',
  aram_soulsiphon: 'linghunhongxi lhhx',
  aram_magicweave: 'mofabianzhi mfbz',
  aram_executiondecree: 'chujuexuangaoo cjx',
  aram_infinitefire: 'wuxianhuoli wxhl',
  aram_inventormaster: 'famingdashi fmds',
  aram_colossus: 'juxiangzhili jxzl',
  aram_starfall: 'xingchenzhuiluo xczl',
}

export function isTrapAugment(
  winRate: number | null | undefined,
  championWinRate: number | null | undefined,
): boolean {
  if (winRate === null || winRate === undefined || !Number.isFinite(winRate)) return false
  if (winRate < 0.48) return true
  if (
    championWinRate === null ||
    championWinRate === undefined ||
    !Number.isFinite(championWinRate)
  ) {
    return false
  }
  return championWinRate - winRate + 1e-9 >= 0.035
}

function formatPercentValue(value: number, digits = 1): string {
  return `${(value * 100).toFixed(digits)}%`
}

/** 生成陷阱预警的 hover 提示文案；非陷阱返回 null */
export function describeTrapReason(
  winRate: number | null | undefined,
  championWinRate: number | null | undefined,
): string | null {
  if (!isTrapAugment(winRate, championWinRate)) return null
  if (winRate === null || winRate === undefined) return null
  const reasons: string[] = []
  if (winRate < 0.48) {
    reasons.push(`该海克斯对本英雄胜率仅 ${formatPercentValue(winRate)}，低于 48% 警戒线`)
  }
  if (
    championWinRate !== null &&
    championWinRate !== undefined &&
    Number.isFinite(championWinRate) &&
    winRate >= 0.48 &&
    championWinRate - winRate + 1e-9 >= 0.035
  ) {
    reasons.push(`低于该英雄平均胜率 ${formatPercentValue(championWinRate - winRate)}（阈值 3.5%）`)
  }
  return reasons.length > 0
    ? `陷阱预警：${reasons.join('；')}`
    : '陷阱预警：该海克斯表现明显低于预期'
}

/** 相对英雄平均胜率的差值文案：+4.6% / -3.2% / 0.0% / -- */
export function formatWinRateDelta(delta: number | null | undefined, digits = 1): string {
  if (delta === null || delta === undefined || !Number.isFinite(delta)) return '--'
  const pct = delta * 100
  const factor = 10 ** digits
  const rounded = Math.round(pct * factor) / factor
  if (Math.abs(rounded) < 0.5 / factor) return `${(0).toFixed(digits)}%`
  const sign = rounded > 0 ? '+' : ''
  return `${sign}${rounded.toFixed(digits)}%`
}

// —— 兜底简述与羁绊匹配 ——

interface AugmentIdentity {
  apiName?: string | null
  name?: string | null
  description?: string | null
}

const FALLBACK_BY_API = new Map<string, string>()
const FALLBACK_BY_NAME = new Map<string, string>()
for (const [apiName, summary] of Object.entries(AUGMENT_FALLBACK_SUMMARIES)) {
  FALLBACK_BY_API.set(apiName.toLowerCase(), summary)
}
for (const set of SYNERGY_SETS) {
  for (const member of set.members) {
    const summary = FALLBACK_BY_API.get(member.apiName.toLowerCase())
    if (summary && !FALLBACK_BY_NAME.has(member.name)) {
      FALLBACK_BY_NAME.set(member.name, summary)
    }
  }
}

/** 取 KIWI 专属经典简述（按 apiName 优先、官方中文名兜底），找不到返回空字符串 */
export function getAugmentSummaryFallback(augment: AugmentIdentity | null | undefined): string {
  if (!augment) return ''
  const apiName = augment.apiName?.trim().toLowerCase()
  if (apiName) {
    const byApi = FALLBACK_BY_API.get(apiName)
    if (byApi) return byApi
  }
  const name = augment.name?.trim()
  if (name) {
    const byName = FALLBACK_BY_NAME.get(name)
    if (byName) return byName
  }
  return ''
}

export type AugmentDescriptionSource = 'official' | 'fallback' | 'empty'

export interface ResolvedAugmentDescription {
  text: string
  source: AugmentDescriptionSource
  /** 兜底时返回「模式简述」，其余为 null */
  sourceLabel: string | null
}

/**
 * 描述优先级：后端官方中文 description > KIWI 经典简述兜底（标注「模式简述」）> 「暂无效果描述」。
 */
export function resolveAugmentDescription(
  augment: AugmentIdentity | null | undefined,
): ResolvedAugmentDescription {
  const official = augment?.description?.trim() ?? ''
  if (official) return { text: official, source: 'official', sourceLabel: null }
  const fallback = getAugmentSummaryFallback(augment)
  if (fallback) return { text: fallback, source: 'fallback', sourceLabel: '模式简述' }
  return { text: '暂无效果描述', source: 'empty', sourceLabel: null }
}

const SYNERGY_BY_API = new Map<string, SynergySet[]>()
const SYNERGY_BY_NAME = new Map<string, SynergySet[]>()
for (const set of SYNERGY_SETS) {
  for (const member of set.members) {
    const apiKey = member.apiName.toLowerCase()
    const apiList = SYNERGY_BY_API.get(apiKey) ?? []
    apiList.push(set)
    SYNERGY_BY_API.set(apiKey, apiList)
    const nameList = SYNERGY_BY_NAME.get(member.name) ?? []
    nameList.push(set)
    SYNERGY_BY_NAME.set(member.name, nameList)
  }
}

/** 匹配某枚海克斯所属的羁绊套装（按 apiName 优先，其次官方中文名） */
export function synergiesForAugment(
  augment: (AugmentIdentity & { apiName: string }) | AugmentRecord | null | undefined,
): SynergySet[] {
  if (!augment) return []
  const byApi = augment.apiName
    ? SYNERGY_BY_API.get(augment.apiName.trim().toLowerCase())
    : undefined
  if (byApi && byApi.length > 0) return [...byApi]
  const byName = augment.name ? SYNERGY_BY_NAME.get(augment.name.trim()) : undefined
  return byName ? [...byName] : []
}

/** 按套装成员顺序，从词典中解析出全部匹配的真实海克斯记录 */
export function resolveSynergyMembers(
  set: SynergySet,
  catalog: readonly AugmentRecord[],
): AugmentRecord[] {
  const byApi = new Map<string, AugmentRecord>()
  const byName = new Map<string, AugmentRecord>()
  for (const augment of catalog) {
    if (!augment) continue
    if (augment.apiName) byApi.set(augment.apiName.trim().toLowerCase(), augment)
    if (augment.name && !byName.has(augment.name.trim())) byName.set(augment.name.trim(), augment)
  }
  const resolved: AugmentRecord[] = []
  const seenIds = new Set<number>()
  for (const member of set.members) {
    const found = byApi.get(member.apiName.toLowerCase()) ?? byName.get(member.name) ?? undefined
    if (!found || seenIds.has(found.id)) continue
    seenIds.add(found.id)
    resolved.push(found)
  }
  return resolved
}

/** 一图流搜索/筛选：按羁绊名、流派、看点、适配英雄或海克斯名/apiName 过滤 */
export function filterSynergySets(
  sets: readonly SynergySet[],
  options: { query?: string; role?: string | null } = {},
): SynergySet[] {
  const keyword = (options.query ?? '').trim().toLowerCase()
  const role = options.role?.trim().toUpperCase() ?? ''
  return sets.filter((set) => {
    if (role && !set.roles.includes(role as SynergyRole)) return false
    if (!keyword) return true
    const haystack = [
      set.name,
      set.shortName,
      set.archetype,
      set.summary,
      ...set.fits,
      ...set.combos.map((combo) => `${combo.label} ${combo.text}`),
      ...set.members.flatMap((member) => [
        member.name,
        member.apiName,
        AUGMENT_PINYIN_ALIASES[member.apiName.toLowerCase()] ?? '',
      ]),
    ]
      .join(' ')
      .toLowerCase()
    return keyword
      .split(/\s+/)
      .filter(Boolean)
      .every((token) => haystack.includes(token))
  })
}

// —— 局内三选一候选搜索 ——

export interface CompareSearchCandidate {
  augment: AugmentRecord
  winRate: number | null
  pickRate: number | null
  playCount: number
  inAramPool: boolean
  recommended: boolean
}

function findStatForAugment(
  build: AramChampionBuild | null | undefined,
  augment: AugmentRecord,
): ChampionAugmentStat | null {
  const groups = build?.augments
  if (!groups) return null
  const apiKey = augment.apiName.trim().toLowerCase()
  for (const list of [groups.silver ?? [], groups.gold ?? [], groups.prismatic ?? []]) {
    for (const stat of list) {
      const candidate = stat?.augment
      if (!candidate) continue
      if (candidate.id === augment.id || candidate.apiName.trim().toLowerCase() === apiKey) {
        return stat
      }
    }
  }
  return null
}

function candidateHaystack(augment: AugmentRecord): string {
  const apiKey = augment.apiName.trim().toLowerCase()
  const synergies = synergiesForAugment(augment)
  return [
    augment.name,
    augment.apiName,
    augment.tags.join(' '),
    augment.description,
    AUGMENT_PINYIN_ALIASES[apiKey] ?? '',
    ...synergies.map((set) => `套装 ${set.name} ${set.shortName} ${set.archetype} ${set.summary}`),
  ]
    .join(' ')
    .toLowerCase()
}

/**
 * 三选一槽位候选搜索：当前英雄推荐（带胜率）+ 全部 KIWI 词典。
 * 支持中文名、官方 apiName、拼音别名/首字母与关键词。
 */
export function searchCompareCandidates(
  build: AramChampionBuild | null | undefined,
  catalog: readonly AugmentRecord[],
  keyword = '',
  limit = 12,
): CompareSearchCandidate[] {
  const normalized = keyword.trim().toLowerCase()
  const candidates: CompareSearchCandidate[] = []
  const seenIds = new Set<number>()

  const groups = build?.augments
  for (const list of [groups?.silver ?? [], groups?.gold ?? [], groups?.prismatic ?? []]) {
    for (const stat of list) {
      const augment = stat?.augment
      if (!augment || seenIds.has(augment.id)) continue
      seenIds.add(augment.id)
      candidates.push({
        augment,
        winRate: stat.winRate ?? null,
        pickRate: stat.pickRate ?? null,
        playCount: stat.playCount ?? 0,
        inAramPool: stat.inAramPool,
        recommended: true,
      })
    }
  }
  for (const augment of catalog) {
    if (!augment || seenIds.has(augment.id)) continue
    seenIds.add(augment.id)
    const inAramPool = augment.isAram === true || augment.apiName.toUpperCase().startsWith('ARAM_')
    candidates.push({
      augment,
      winRate: null,
      pickRate: null,
      playCount: 0,
      inAramPool,
      recommended: false,
    })
  }

  if (!normalized) {
    const recommended = candidates
      .filter((item) => item.recommended)
      .sort(
        (a, b) =>
          (b.winRate ?? 0) - (a.winRate ?? 0) ||
          (b.pickRate ?? 0) - (a.pickRate ?? 0) ||
          a.augment.name.localeCompare(b.augment.name, 'zh-CN'),
      )
    if (recommended.length > 0) return recommended.slice(0, limit)
    return candidates.slice(0, limit)
  }

  const tokens = normalized.split(/\s+/).filter(Boolean)
  const nameMatchRank = (augment: AugmentRecord): number => {
    const nameKey = augment.name.trim().toLowerCase()
    const apiKey = augment.apiName.trim().toLowerCase()
    const aliases = (AUGMENT_PINYIN_ALIASES[apiKey] ?? '').split(/\s+/).filter(Boolean)
    if (nameKey === normalized || apiKey === normalized) return 0
    if (nameKey.startsWith(normalized)) return 1
    if (nameKey.includes(normalized)) return 2
    if (aliases.some((alias) => alias === normalized || alias.startsWith(normalized))) return 3
    if (apiKey.includes(normalized)) return 4
    return 5
  }

  return candidates
    .filter((item) => {
      const haystack = candidateHaystack(item.augment)
      return tokens.every((token) => haystack.includes(token))
    })
    .sort((a, b) => {
      const rankDiff = nameMatchRank(a.augment) - nameMatchRank(b.augment)
      if (rankDiff !== 0) return rankDiff
      if (a.recommended !== b.recommended) return a.recommended ? -1 : 1
      const winDiff = (b.winRate ?? 0) - (a.winRate ?? 0)
      if (winDiff !== 0) return winDiff
      return a.augment.name.localeCompare(b.augment.name, 'zh-CN')
    })
    .slice(0, limit)
}

// —— 三选一横向对比决策 ——

export interface CompareSlot {
  augment: AugmentRecord
  slotIndex: number
}

export interface CompareSynergyHint {
  synergy: SynergySet
  augments: AugmentRecord[]
  text: string
}

export interface CompareEvaluationItem {
  slotIndex: number
  augment: AugmentRecord
  rarity: string
  winRate: number | null
  pickRate: number | null
  playCount: number
  inAramPool: boolean
  recommended: boolean
  championWinRate: number | null
  winRateDelta: number | null
  winRateDeltaText: string
  isTrap: boolean
  trapReason: string | null
  synergies: SynergySet[]
  description: ResolvedAugmentDescription
  score: number
  /** 1 为最推荐 */
  rank: number
  isTopPick: boolean
}

export interface CompareEvaluation {
  /** 仅包含已填槽位，按推荐顺序排名（rank 1 在最前） */
  items: CompareEvaluationItem[]
  /** 与入参槽位一一对应；空槽为 null */
  itemsBySlot: Array<CompareEvaluationItem | null>
  orderedSlotIndexes: number[]
  /** 至少填了 2 个槽位时，给出推荐首选槽位；否则为 null */
  recommendedSlotIndex: number | null
  synergyHints: CompareSynergyHint[]
  filledCount: number
}

function rarityScore(rarity: string): number {
  if (rarity === 'prismatic') return 0.003
  if (rarity === 'gold') return 0.002
  return 0.001
}

function augmentWithCatalogDescription(
  augment: AugmentRecord,
  catalog: readonly AugmentRecord[],
): AugmentRecord {
  if (augment.description?.trim()) return augment
  const apiKey = augment.apiName.trim().toLowerCase()
  const matched = catalog.find(
    (item) =>
      item &&
      (item.id === augment.id || (item.apiName && item.apiName.trim().toLowerCase() === apiKey)),
  )
  if (matched?.description?.trim()) return { ...augment, description: matched.description }
  return augment
}

function scoreCompareSlot(
  augment: AugmentRecord,
  stat: ChampionAugmentStat | null,
  championWinRate: number | null,
  sharedSynergyBonus: number,
): number {
  const rarityTie = rarityScore(augment.rarity)
  if (
    !stat ||
    stat.winRate === null ||
    stat.winRate === undefined ||
    !Number.isFinite(stat.winRate)
  ) {
    // 词典里没有该英雄胜率数据的海克斯：排序低于正常推荐，但保留稀有度微弱区分
    return 0.4 + rarityTie
  }
  const winRate = stat.winRate
  const baseline = championWinRate ?? 0.5
  const delta = winRate - baseline
  const pickRate = Number.isFinite(stat.pickRate) ? stat.pickRate : 0
  let score = winRate + delta * 0.75 + pickRate * 0.04
  if (isTrapAugment(winRate, championWinRate)) score -= 0.08
  if (!stat.inAramPool) score -= 0.015
  return score + sharedSynergyBonus + rarityTie
}

/**
 * 局内海克斯三选一横向对比：
 * - 读取当前英雄构筑里的强化胜率，计算相对英雄均胜率的差值
 * - 低胜率或明显低于英雄均胜率时标记陷阱预警
 * - 2~3 个槽位时按综合得分排序，最高分标记「推荐首选」
 * - 若有 2 个以上槽位同属一个羁绊，输出协同提示
 */
export function evaluateCompareSlots(
  slots: readonly (AugmentRecord | null | undefined)[],
  build: AramChampionBuild | null | undefined,
  catalog: readonly AugmentRecord[],
): CompareEvaluation {
  const rawChampionWinRate = build?.winRate
  const championWinRate =
    typeof rawChampionWinRate === 'number' && Number.isFinite(rawChampionWinRate)
      ? rawChampionWinRate
      : null

  const candidates = slots.map((slot, slotIndex) => {
    if (!slot) return null
    const augment = augmentWithCatalogDescription(slot, catalog)
    return { slotIndex, augment }
  })

  // 统计同一羁绊在已选槽位中出现的次数（按 augment.id 去重，避免同一枚重复计入）
  const synergyCounts = new Map<string, number>()
  for (const candidate of candidates) {
    if (!candidate) continue
    const seen = new Set<string>()
    for (const set of synergiesForAugment(candidate.augment)) {
      if (seen.has(set.id)) continue
      seen.add(set.id)
      synergyCounts.set(set.id, (synergyCounts.get(set.id) ?? 0) + 1)
    }
  }

  const provisional = candidates.map((candidate) => {
    if (!candidate) return null
    const { augment, slotIndex } = candidate
    const stat = findStatForAugment(build, augment)
    const winRate =
      stat && typeof stat.winRate === 'number' && Number.isFinite(stat.winRate)
        ? stat.winRate
        : null
    const pickRate =
      stat && typeof stat.pickRate === 'number' && Number.isFinite(stat.pickRate)
        ? stat.pickRate
        : null
    const recommended = stat !== null
    const winRateDelta =
      winRate !== null && championWinRate !== null ? winRate - championWinRate : null
    const trap = recommended && isTrapAugment(winRate, championWinRate)
    const synergies = synergiesForAugment(augment)
    const sharedSynergyBonus = synergies.reduce((bonus, set) => {
      const count = synergyCounts.get(set.id) ?? 0
      if (count >= 3) return bonus + 0.02
      if (count === 2) return bonus + 0.012
      return bonus
    }, 0)
    const score = scoreCompareSlot(augment, stat, championWinRate, sharedSynergyBonus)
    const item: CompareEvaluationItem = {
      slotIndex,
      augment,
      rarity: augment.rarity,
      winRate,
      pickRate,
      playCount: stat?.playCount ?? 0,
      inAramPool:
        stat?.inAramPool ??
        (augment.isAram === true || augment.apiName.toUpperCase().startsWith('ARAM_')),
      recommended,
      championWinRate,
      winRateDelta,
      winRateDeltaText: formatWinRateDelta(winRateDelta),
      isTrap: trap,
      trapReason: trap ? describeTrapReason(winRate, championWinRate) : null,
      synergies,
      description: resolveAugmentDescription(augment),
      score,
      rank: 0,
      isTopPick: false,
    }
    return item
  })

  const filledItems = provisional.filter((item): item is CompareEvaluationItem => item !== null)
  filledItems.sort(
    (a, b) =>
      b.score - a.score ||
      (b.winRate ?? 0) - (a.winRate ?? 0) ||
      (b.pickRate ?? 0) - (a.pickRate ?? 0) ||
      a.slotIndex - b.slotIndex,
  )
  const recommendedSlotIndex = filledItems.length >= 2 ? (filledItems[0]?.slotIndex ?? null) : null
  const rankedItems = filledItems.map((item, index) => ({
    ...item,
    rank: index + 1,
    isTopPick: recommendedSlotIndex !== null && item.slotIndex === recommendedSlotIndex,
  }))
  const rankedBySlot = new Map(rankedItems.map((item) => [item.slotIndex, item]))
  const itemsBySlot: Array<CompareEvaluationItem | null> = slots.map((_, index) => {
    return rankedBySlot.get(index) ?? null
  })

  const synergyHints: CompareSynergyHint[] = []
  for (const set of SYNERGY_SETS) {
    const members: AugmentRecord[] = []
    const seenIds = new Set<number>()
    // 协同提示按槽位顺序（选项 1 → 2 → 3）列出，和玩家看到的三选一顺序一致
    for (const item of itemsBySlot) {
      if (!item) continue
      if (!item.synergies.some((candidate) => candidate.id === set.id)) continue
      if (seenIds.has(item.augment.id)) continue
      seenIds.add(item.augment.id)
      members.push(item.augment)
    }
    if (members.length < 2) continue
    const quoted = members.map((member) => `「${member.name}」`).join('+')
    synergyHints.push({
      synergy: set,
      augments: members,
      text: `协同提示：已选${quoted}可组成【${set.shortName}】流派`,
    })
  }

  return {
    items: rankedItems,
    itemsBySlot,
    orderedSlotIndexes: rankedItems.map((item) => item.slotIndex),
    recommendedSlotIndex,
    synergyHints,
    filledCount: rankedItems.length,
  }
}
