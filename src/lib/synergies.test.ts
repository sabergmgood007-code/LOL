import { describe, expect, it } from 'vitest'

import { getPreviewAugments } from '@/lib/aram'
import {
  AUGMENT_FALLBACK_SUMMARIES,
  SYNERGY_SETS,
  describeTrapReason,
  evaluateCompareSlots,
  filterSynergySets,
  formatWinRateDelta,
  getAugmentSummaryFallback,
  isTrapAugment,
  resolveAugmentDescription,
  resolveSynergyMembers,
  searchCompareCandidates,
  synergiesForAugment,
} from '@/lib/synergies'
import type {
  AramChampionBuild,
  AramAugmentGroups,
  AugmentRecord,
  ChampionAugmentStat,
} from '@/types/ipc'

function makeAugment(overrides: Partial<AugmentRecord> = {}): AugmentRecord {
  return {
    id: 1,
    apiName: 'ARAM_DiveBomber',
    name: '俯冲轰炸',
    description: '官方中文效果描述。',
    rarity: 'gold',
    iconUrl: 'https://example.com/augment.png',
    isAram: true,
    tags: ['自爆'],
    ...overrides,
  }
}

function makeStat(
  augment: AugmentRecord,
  overrides: Partial<ChampionAugmentStat> = {},
): ChampionAugmentStat {
  return {
    augment,
    winRate: 0.54,
    pickRate: 0.1,
    playCount: 500,
    inAramPool: true,
    ...overrides,
  }
}

function makeBuild(
  augments: AramAugmentGroups,
  overrides: Partial<AramChampionBuild> = {},
): AramChampionBuild {
  return {
    championId: 64,
    updatedAt: 1,
    winRate: 0.52,
    pickRate: 0.1,
    kda: 3.4,
    tier: 1,
    rank: 1,
    summonerSpells: [],
    starterItems: [],
    boots: [],
    coreItems: [],
    skillOrder: ['Q', 'W', 'E'],
    runeOptions: [],
    augments,
    augmentStatsSource: '测试数据',
    ...overrides,
  }
}

describe('SYNERGY_SETS 8 大核心羁绊数据集', () => {
  it('包含 8 套羁绊，字段完整且协同看点覆盖 2 件 / 3 件', () => {
    expect(SYNERGY_SETS.length).toBe(8)
    expect(SYNERGY_SETS.map((set) => set.id)).toEqual([
      'gold-rain',
      'dive-bomb',
      'stackosaurus',
      'archmage',
      'snowball',
      'bees',
      'crit-burst',
      'ultimate',
    ])
    for (const set of SYNERGY_SETS) {
      expect(set.name.trim().length).toBeGreaterThan(0)
      expect(set.shortName.trim().length).toBeGreaterThan(0)
      expect(set.archetype.trim().length).toBeGreaterThan(0)
      expect(set.summary.trim().length).toBeGreaterThan(0)
      expect(set.members.length).toBeGreaterThanOrEqual(6)
      expect(set.fits.length).toBeGreaterThan(0)
      expect(set.roles.length).toBeGreaterThan(0)
      expect(set.combos.map((combo) => combo.count)).toEqual([2, 3])
      expect(set.combos.every((combo) => combo.label.length > 0 && combo.text.length > 0)).toBe(
        true,
      )
    }
  })

  it('成员名称与任务给定核心成员一致（含跨流派共享的冰雪爆裂）', () => {
    const byId = new Map(SYNERGY_SETS.map((set) => [set.id, set]))
    expect(byId.get('gold-rain')?.members.map((m) => m.name)).toContain('夺金')
    expect(byId.get('dive-bomb')?.members.map((m) => m.name)).toEqual([
      '俯冲轰炸',
      '小丑学院',
      '灵魄炸弹',
      '冰雪爆裂',
      '罪恶快感',
      '罪恶快感！',
    ])
    expect(byId.get('stackosaurus')?.members.map((m) => m.name)).toContain('叠角龙')
    expect(byId.get('archmage')?.members.map((m) => m.name)).toContain('大法师')
    expect(byId.get('snowball')?.members.map((m) => m.name)).toContain('下雪天')
    expect(byId.get('bees')?.members.map((m) => m.name)).toContain('小蜜蜂！！！')
    expect(byId.get('crit-burst')?.members.map((m) => m.name)).toContain('珠光护手')
    expect(byId.get('ultimate')?.members.map((m) => m.name)).toContain('终极刷新')
    // 同一枚海克斯可以同时属于多个流派
    expect(byId.get('dive-bomb')?.members.some((m) => m.apiName === 'Snowbomb')).toBe(true)
    expect(byId.get('snowball')?.members.some((m) => m.apiName === 'Snowbomb')).toBe(true)
  })

  it('全部羁绊成员都有兜底简述，且预览词典能完整解析全部成员', () => {
    const previewCatalog = getPreviewAugments()
    const previewApiNames = new Set(previewCatalog.map((augment) => augment.apiName.toLowerCase()))
    for (const set of SYNERGY_SETS) {
      for (const member of set.members) {
        expect(
          AUGMENT_FALLBACK_SUMMARIES[member.apiName],
          `${member.apiName} 缺少兜底简述`,
        ).toBeTruthy()
        expect(
          previewApiNames.has(member.apiName.toLowerCase()),
          `${member.apiName} 未出现在预览词典`,
        ).toBe(true)
      }
      expect(resolveSynergyMembers(set, previewCatalog).length).toBe(set.members.length)
    }
  })
})

describe('synergiesForAugment 羁绊匹配', () => {
  it('按 apiName 大小写不敏感匹配', () => {
    const matched = synergiesForAugment({ apiName: 'aram_divebomber', name: '别称' })
    expect(matched.map((set) => set.id)).toEqual(['dive-bomb'])
  })

  it('apiName 未命中时回退到官方中文名', () => {
    const matched = synergiesForAugment({ apiName: 'Unknown_Api', name: '小丑学院' })
    expect(matched.map((set) => set.id)).toEqual(['dive-bomb'])
  })

  it('同一枚海克斯可匹配多个羁绊（Snowbomb）', () => {
    const matched = synergiesForAugment({ apiName: 'Snowbomb', name: '冰雪爆裂' })
    expect(matched.map((set) => set.id)).toEqual(['dive-bomb', 'snowball'])
  })

  it('未知海克斯或空值返回空数组', () => {
    expect(synergiesForAugment({ apiName: 'NotExists', name: '不存在' })).toEqual([])
    expect(synergiesForAugment(null)).toEqual([])
  })
})

describe('resolveSynergyMembers 成员解析', () => {
  it('按套装成员顺序返回词典中的真实海克斯，跳过缺失项', () => {
    const set = SYNERGY_SETS.find((item) => item.id === 'dive-bomb')
    expect(set).toBeTruthy()
    if (!set) return
    const catalog: AugmentRecord[] = [
      makeAugment({ id: 20, apiName: 'GetJinxed', name: '罪恶快感！', rarity: 'gold' }),
      makeAugment({ id: 10, apiName: 'ARAM_ClownCollege', name: '小丑学院', rarity: 'prismatic' }),
      makeAugment({ id: 30, apiName: 'ARAM_DiveBomber', name: '俯冲轰炸', rarity: 'gold' }),
    ]
    const resolved = resolveSynergyMembers(set, catalog)
    expect(resolved.map((augment) => augment.id)).toEqual([30, 10, 20])
  })

  it('apiName 不匹配时按官方中文名兜底，并去重同一 ID', () => {
    const set = SYNERGY_SETS.find((item) => item.id === 'ultimate')
    expect(set).toBeTruthy()
    if (!set) return
    const catalog: AugmentRecord[] = [
      makeAugment({ id: 1, apiName: 'Other_Api', name: '终极刷新', rarity: 'prismatic' }),
      makeAugment({ id: 2, apiName: 'UltimateAwakening', name: '终极唤醒', rarity: 'gold' }),
      makeAugment({ id: 2, apiName: 'UltimateAwakening', name: '终极唤醒', rarity: 'gold' }),
    ]
    const resolved = resolveSynergyMembers(set, catalog)
    expect(resolved.map((augment) => augment.id)).toEqual([1, 2])
  })
})

describe('isTrapAugment 与陷阱原因', () => {
  it('胜率低于 48% 直接判定陷阱', () => {
    expect(isTrapAugment(0.47, null)).toBe(true)
    expect(isTrapAugment(0.48, null)).toBe(false)
    expect(isTrapAugment(0.5, null)).toBe(false)
    expect(isTrapAugment(null, 0.55)).toBe(false)
    expect(isTrapAugment(undefined, 0.55)).toBe(false)
    expect(isTrapAugment(Number.NaN, 0.55)).toBe(false)
  })

  it('低于英雄均胜率 3.5% 及以上判定陷阱（含边界）', () => {
    expect(isTrapAugment(0.52, 0.555)).toBe(true)
    expect(isTrapAugment(0.52, 0.5551)).toBe(true)
    expect(isTrapAugment(0.52, 0.554)).toBe(false)
    expect(isTrapAugment(0.505, 0.54)).toBe(true)
    expect(isTrapAugment(0.5, undefined)).toBe(false)
  })

  it('describeTrapReason 给出低胜率或低于均值的明确原因', () => {
    const low = describeTrapReason(0.47, null)
    expect(low).toContain('陷阱预警')
    expect(low).toContain('47.0%')
    expect(low).toContain('48%')

    const under = describeTrapReason(0.52, 0.56)
    expect(under).toContain('陷阱预警')
    expect(under).toContain('4.0%')

    expect(describeTrapReason(0.56, 0.52)).toBeNull()
  })
})

describe('兜底描述与官方中文描述的优先级', () => {
  it('后端 description 非空时永远优先使用官方描述', () => {
    const resolved = resolveAugmentDescription({
      apiName: 'ARAM_DiveBomber',
      name: '俯冲轰炸',
      description: '官方完整效果：阵亡后爆炸。',
    })
    expect(resolved).toEqual({
      text: '官方完整效果：阵亡后爆炸。',
      source: 'official',
      sourceLabel: null,
    })
  })

  it('description 为空时使用 KIWI 经典简述并标注「模式简述」', () => {
    const resolved = resolveAugmentDescription({
      apiName: 'ARAM_DiveBomber',
      name: '俯冲轰炸',
      description: '   ',
    })
    expect(resolved.source).toBe('fallback')
    expect(resolved.sourceLabel).toBe('模式简述')
    expect(resolved.text).toBe(AUGMENT_FALLBACK_SUMMARIES.ARAM_DiveBomber)
  })

  it('getAugmentSummaryFallback 支持 apiName 与中文名双路径', () => {
    expect(getAugmentSummaryFallback({ apiName: 'BEES', name: '小蜜蜂！！！' })).toBe(
      AUGMENT_FALLBACK_SUMMARIES.BEES,
    )
    expect(getAugmentSummaryFallback({ apiName: 'Unknown', name: '叠角龙' })).toBe(
      AUGMENT_FALLBACK_SUMMARIES.ARAM_StackosaurusRex,
    )
    expect(getAugmentSummaryFallback({ apiName: 'Unknown', name: '未知海克斯' })).toBe('')
    expect(getAugmentSummaryFallback(null)).toBe('')
  })

  it('官方描述与兜底都缺失时退回「暂无效果描述」', () => {
    const resolved = resolveAugmentDescription({
      apiName: 'Unknown',
      name: '未知',
      description: '',
    })
    expect(resolved).toEqual({ text: '暂无效果描述', source: 'empty', sourceLabel: null })
  })
})

describe('formatWinRateDelta 相对英雄均胜率差值', () => {
  it('正负号与一位小数格式', () => {
    expect(formatWinRateDelta(0.046)).toBe('+4.6%')
    expect(formatWinRateDelta(-0.032)).toBe('-3.2%')
    expect(formatWinRateDelta(0)).toBe('0.0%')
    expect(formatWinRateDelta(null)).toBe('--')
    expect(formatWinRateDelta(undefined)).toBe('--')
    expect(formatWinRateDelta(Number.NaN)).toBe('--')
  })
})

describe('searchCompareCandidates 三选一候选搜索', () => {
  const archmage = makeAugment({
    id: 101,
    apiName: 'ARAM_Archmage',
    name: '大法师',
    description: '',
    rarity: 'prismatic',
    tags: ['急速'],
  })
  const ultimate = makeAugment({
    id: 102,
    apiName: 'ARAM_UltimateRevolution',
    name: '终极刷新',
    description: '官方描述',
    rarity: 'prismatic',
    tags: ['终极技能'],
  })
  const stack = makeAugment({
    id: 103,
    apiName: 'ARAM_StackosaurusRex',
    name: '叠角龙',
    description: '',
    rarity: 'prismatic',
    tags: ['成长'],
  })
  const goldrend = makeAugment({
    id: 104,
    apiName: 'Goldrend',
    name: '夺金',
    description: '',
    rarity: 'gold',
    tags: ['经济', '金币'],
  })
  const catalog = [archmage, ultimate, stack, goldrend]
  const build = makeBuild({
    silver: [],
    gold: [makeStat(goldrend, { winRate: 0.565, pickRate: 0.12 })],
    prismatic: [
      makeStat(archmage, { winRate: 0.555, pickRate: 0.2 }),
      makeStat(ultimate, { winRate: 0.545, pickRate: 0.18 }),
    ],
  })

  it('空关键词时返回当前英雄推荐（带胜率、按胜率排序）', () => {
    const results = searchCompareCandidates(build, catalog, '')
    expect(results.slice(0, 3).map((item) => item.augment.id)).toEqual([104, 101, 102])
    expect(results.every((item) => item.recommended)).toBe(true)
    expect(results[0]?.winRate).toBe(0.565)
  })

  it('支持官方中文名、拼音全拼与首字母搜索', () => {
    expect(searchCompareCandidates(build, catalog, '大法师')[0]?.augment.id).toBe(101)
    expect(searchCompareCandidates(build, catalog, 'dfs')[0]?.augment.id).toBe(101)
    expect(searchCompareCandidates(build, catalog, 'zjsx')[0]?.augment.id).toBe(102)
    expect(searchCompareCandidates(build, catalog, 'djl')[0]?.augment.id).toBe(103)
    expect(searchCompareCandidates(build, catalog, 'duojin')[0]?.augment.id).toBe(104)
  })

  it('关键词也能命中羁绊名与标签，且词典条目无英雄胜率', () => {
    const bySynergy = searchCompareCandidates(build, catalog, '金币雨')
    expect(bySynergy.some((item) => item.augment.id === 104)).toBe(true)
    const catalogOnly = searchCompareCandidates(build, catalog, '叠角龙')
    expect(catalogOnly[0]).toMatchObject({ recommended: false, winRate: null })
    expect(searchCompareCandidates(build, catalog, '不存在的海克斯')).toEqual([])
  })

  it('build 为空时仍可搜索全部词典', () => {
    const results = searchCompareCandidates(null, catalog, '大法师')
    expect(results.map((item) => item.augment.id)).toEqual([101])
    expect(results[0]?.recommended).toBe(false)
  })
})

describe('evaluateCompareSlots 三选一横向对比决策', () => {
  const diveBomber = makeAugment({
    id: 1,
    apiName: 'ARAM_DiveBomber',
    name: '俯冲轰炸',
    description: '',
    rarity: 'gold',
  })
  const clownCollege = makeAugment({
    id: 2,
    apiName: 'ARAM_ClownCollege',
    name: '小丑学院',
    description: '官方：缩短复活并强化阵亡自爆。',
    rarity: 'prismatic',
  })
  const getExcited = makeAugment({
    id: 3,
    apiName: 'ARAM_GetExcited',
    name: '罪恶快感',
    description: '',
    rarity: 'silver',
  })
  const trapAugment = makeAugment({
    id: 4,
    apiName: 'ARAM_TrapTest',
    name: '陷阱测试',
    description: '测试用低胜率海克斯。',
    rarity: 'silver',
  })
  const catalogOnly = makeAugment({
    id: 5,
    apiName: 'Unknown_Catalog',
    name: '词典海克斯',
    description: '词典条目描述。',
    rarity: 'silver',
  })

  const build = makeBuild(
    {
      silver: [
        makeStat(getExcited, { winRate: 0.52, pickRate: 0.06 }),
        makeStat(trapAugment, { winRate: 0.47, pickRate: 0.05 }),
      ],
      gold: [makeStat(diveBomber, { winRate: 0.565, pickRate: 0.12 })],
      prismatic: [makeStat(clownCollege, { winRate: 0.54, pickRate: 0.09 })],
    },
    { winRate: 0.52 },
  )

  it('2~3 个槽位自动排序并点亮推荐首选', () => {
    const evaluation = evaluateCompareSlots([diveBomber, clownCollege, null], build, [])
    expect(evaluation.filledCount).toBe(2)
    expect(evaluation.itemsBySlot.length).toBe(3)
    expect(evaluation.itemsBySlot[2]).toBeNull()
    expect(evaluation.orderedSlotIndexes).toEqual([0, 1])
    expect(evaluation.recommendedSlotIndex).toBe(0)
    expect(evaluation.items[0]).toMatchObject({
      slotIndex: 0,
      rank: 1,
      isTopPick: true,
      winRate: 0.565,
      championWinRate: 0.52,
      isTrap: false,
    })
    expect(evaluation.items[0]?.winRateDelta).toBeCloseTo(0.045, 10)
    expect(evaluation.items[0]?.winRateDeltaText).toBe('+4.5%')
    expect(evaluation.items[1]).toMatchObject({
      slotIndex: 1,
      rank: 2,
      isTopPick: false,
      winRateDeltaText: '+2.0%',
    })
    expect(evaluation.items[0]?.augment.id).toBe(1)
    // 兜底描述与官方描述来源正确
    expect(evaluation.items[0]?.description.source).toBe('fallback')
    expect(evaluation.items[0]?.description.sourceLabel).toBe('模式简述')
    expect(evaluation.items[1]?.description.source).toBe('official')
  })

  it('单个槽位不点亮推荐首选；空槽返回空结果', () => {
    const single = evaluateCompareSlots([diveBomber, null, null], build, [])
    expect(single.filledCount).toBe(1)
    expect(single.recommendedSlotIndex).toBeNull()
    expect(single.items[0]?.isTopPick).toBe(false)
    expect(single.items[0]?.rank).toBe(1)

    const empty = evaluateCompareSlots([null, null, null], build, [])
    expect(empty.filledCount).toBe(0)
    expect(empty.items).toEqual([])
    expect(empty.synergyHints).toEqual([])
    expect(empty.recommendedSlotIndex).toBeNull()
  })

  it('低胜率陷阱会被标记且排序低于正常推荐', () => {
    const low = evaluateCompareSlots([trapAugment, diveBomber, null], build, [])
    expect(low.recommendedSlotIndex).toBe(1)
    const lowItem = low.itemsBySlot[0]
    expect(lowItem?.isTrap).toBe(true)
    expect(lowItem?.trapReason).toContain('陷阱预警')
    expect(lowItem?.isTopPick).toBe(false)
    expect(lowItem?.winRateDeltaText).toBe('-5.0%')
    expect(low.itemsBySlot[1]?.isTopPick).toBe(true)
  })

  it('高于 48% 但低于英雄均胜率 3.5% 以上同样触发陷阱预警', () => {
    const highBaselineBuild = makeBuild(
      {
        silver: [],
        gold: [makeStat(diveBomber, { winRate: 0.5, pickRate: 0.1 })],
        prismatic: [makeStat(clownCollege, { winRate: 0.56, pickRate: 0.1 })],
      },
      { winRate: 0.55 },
    )
    const evaluation = evaluateCompareSlots([diveBomber, clownCollege, null], highBaselineBuild, [])
    const diveItem = evaluation.itemsBySlot[0]
    expect(diveItem?.winRate).toBe(0.5)
    expect(diveItem?.isTrap).toBe(true)
    expect(diveItem?.trapReason).toContain('平均胜率')
    expect(diveItem?.winRateDeltaText).toBe('-5.0%')
    expect(evaluation.recommendedSlotIndex).toBe(1)
  })

  it('同羁绊 2 个以上槽位输出协同提示', () => {
    const evaluation = evaluateCompareSlots([diveBomber, clownCollege, getExcited], build, [])
    expect(evaluation.synergyHints.length).toBe(1)
    expect(evaluation.synergyHints[0]?.synergy.id).toBe('dive-bomb')
    expect(evaluation.synergyHints[0]?.text).toBe(
      '协同提示：已选「俯冲轰炸」+「小丑学院」+「罪恶快感」可组成【俯冲炸弹】流派',
    )
    expect(evaluation.synergyHints[0]?.augments.map((augment) => augment.id)).toEqual([1, 2, 3])

    const pair = evaluateCompareSlots([diveBomber, clownCollege, null], build, [])
    expect(pair.synergyHints[0]?.text).toBe(
      '协同提示：已选「俯冲轰炸」+「小丑学院」可组成【俯冲炸弹】流派',
    )

    const noPair = evaluateCompareSlots([diveBomber, null, null], build, [])
    expect(noPair.synergyHints).toEqual([])

    // 即使词典条目没有胜率导致排序不同，协同提示仍按槽位顺序列出
    const unknownStats = evaluateCompareSlots(
      [diveBomber, clownCollege, null],
      makeBuild({ silver: [], gold: [], prismatic: [] }),
      [],
    )
    expect(unknownStats.synergyHints[0]?.text).toBe(
      '协同提示：已选「俯冲轰炸」+「小丑学院」可组成【俯冲炸弹】流派',
    )
  })

  it('词典里没有英雄胜率的条目排位靠后且不误报陷阱', () => {
    const evaluation = evaluateCompareSlots([catalogOnly, diveBomber, null], build, [catalogOnly])
    const catalogItem = evaluation.itemsBySlot[0]
    expect(catalogItem?.recommended).toBe(false)
    expect(catalogItem?.winRate).toBeNull()
    expect(catalogItem?.winRateDeltaText).toBe('--')
    expect(catalogItem?.isTrap).toBe(false)
    expect(catalogItem?.isTopPick).toBe(false)
    expect(catalogItem?.description.source).toBe('official')
    expect(evaluation.recommendedSlotIndex).toBe(1)
  })

  it('槽位记录缺少描述时从词典补全官方描述', () => {
    const catalogRecord = makeAugment({
      id: 1,
      apiName: 'ARAM_DiveBomber',
      name: '俯冲轰炸',
      description: '词典补全的官方中文描述。',
      rarity: 'gold',
    })
    const evaluation = evaluateCompareSlots([diveBomber, null, null], build, [catalogRecord])
    expect(evaluation.items[0]?.description).toEqual({
      text: '词典补全的官方中文描述。',
      source: 'official',
      sourceLabel: null,
    })
  })
})

describe('filterSynergySets 一图流搜索与筛选', () => {
  it('按羁绊名、海克斯名、流派标签与拼音过滤', () => {
    expect(filterSynergySets(SYNERGY_SETS, { query: '金币雨' }).map((s) => s.id)).toEqual([
      'gold-rain',
    ])
    expect(filterSynergySets(SYNERGY_SETS, { query: '大法师' }).map((s) => s.id)).toEqual([
      'archmage',
    ])
    expect(filterSynergySets(SYNERGY_SETS, { query: 'djl' }).map((s) => s.id)).toEqual([
      'stackosaurus',
    ])
    expect(filterSynergySets(SYNERGY_SETS, { query: 'zjsx' }).map((s) => s.id)).toEqual([
      'ultimate',
    ])
    expect(filterSynergySets(SYNERGY_SETS, { query: '不存在' })).toEqual([])
  })

  it('按适配定位筛选，并保持原有 8 套顺序', () => {
    const mage = filterSynergySets(SYNERGY_SETS, { role: 'MAGE' }).map((s) => s.id)
    expect(mage).toEqual(['gold-rain', 'archmage', 'snowball', 'crit-burst', 'ultimate'])
    const tank = filterSynergySets(SYNERGY_SETS, { role: 'TANK' }).map((s) => s.id)
    expect(tank).toEqual(['dive-bomb', 'stackosaurus', 'snowball', 'ultimate'])
  })

  it('关键词与定位可叠加筛选', () => {
    expect(
      filterSynergySets(SYNERGY_SETS, { query: '终极刷新', role: 'MAGE' }).map((s) => s.id),
    ).toEqual(['ultimate'])
    expect(filterSynergySets(SYNERGY_SETS, { query: '终极刷新', role: 'SUPPORT' })).toEqual([])
  })
})
