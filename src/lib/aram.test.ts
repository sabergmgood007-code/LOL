import { describe, expect, it } from 'vitest'

import {
  RARITY_META,
  ROLE_LABELS,
  aggregatePersonalAugmentStats,
  aramItemName,
  aramSpellName,
  buildPreviewChampionBuild,
  buildPreviewTierList,
  filterAndSortAramRanks,
  formatRate,
  getPreviewAugments,
  rankDelta,
  rarityLabel,
  runeNameOf,
  runeStyleNameOf,
  searchAugments,
  tierLabel,
  type PersonalMatchLike,
} from '@/lib/aram'
import { championById } from '@/lib/champions'
import type {
  AramAugmentGroups,
  AramChampionRank,
  AugmentRecord,
  ChampionAugmentStat,
} from '@/types/ipc'

function makeRank(overrides: Partial<AramChampionRank> = {}): AramChampionRank {
  return {
    championId: 103,
    tier: 1,
    rank: 1,
    rankPrevPatch: 1,
    winRate: 0.55,
    pickRate: 0.12,
    kda: 4.2,
    playCount: 1000,
    roles: ['MAGE'],
    ...overrides,
  }
}

function makeAugment(overrides: Partial<AugmentRecord> = {}): AugmentRecord {
  return {
    id: 1001,
    apiName: 'ARAM_Inventor',
    name: '发明家',
    description: '获得一件随机成装。',
    rarity: 'silver',
    iconUrl: 'https://example.com/augment.png',
    isAram: true,
    tags: ['装备'],
    ...overrides,
  }
}

function makeStat(
  augment: AugmentRecord,
  overrides: Partial<ChampionAugmentStat> = {},
): ChampionAugmentStat {
  return {
    augment,
    winRate: 0.56,
    pickRate: 0.12,
    playCount: 800,
    inAramPool: augment.isAram,
    ...overrides,
  }
}

describe('大乱斗常量与展示辅助', () => {
  it('ROLE_LABELS 覆盖六大定位', () => {
    expect(ROLE_LABELS).toEqual({
      MAGE: '法师',
      MARKSMAN: '射手',
      FIGHTER: '战士',
      ASSASSIN: '刺客',
      TANK: '坦克',
      SUPPORT: '辅助',
    })
  })

  it('RARITY_META 与稀有度文案', () => {
    expect(RARITY_META.silver.label).toBe('白银')
    expect(RARITY_META.gold.label).toBe('黄金')
    expect(RARITY_META.prismatic.label).toBe('棱彩')
    expect(rarityLabel('gold')).toBe('黄金')
    expect(rarityLabel('unknown')).toBe('unknown')
  })

  it('梯队 / 百分比 / 物品 / 符文 / 技能文案', () => {
    expect(tierLabel(1)).toBe('T1')
    expect(tierLabel(5)).toBe('T5')
    expect(tierLabel(0)).toBe('未定级')
    expect(formatRate(0.5634)).toBe('56.3%')
    expect(formatRate(null)).toBe('--')
    expect(formatRate(1, 0)).toBe('100%')
    expect(aramItemName(3020)).toBe('法师之靴')
    expect(aramItemName(99999)).toContain('99999')
    expect(aramSpellName(4)).toBe('闪现')
    expect(aramSpellName(32)).toBe('雪球')
    expect(runeNameOf(8229)).toBe('奥术彗星')
    expect(runeStyleNameOf(8200)).toBe('巫术')
  })
})

describe('rankDelta 版本排名升降', () => {
  it('正数上升、负数下降、0 持平', () => {
    expect(rankDelta(1, 3)).toBe(2)
    expect(rankDelta(10, 7)).toBe(-3)
    expect(rankDelta(5, 5)).toBe(0)
  })

  it('缺少上一版本或非法排名时返回 null', () => {
    expect(rankDelta(1, null)).toBeNull()
    expect(rankDelta(1, undefined)).toBeNull()
    expect(rankDelta(0, 10)).toBeNull()
    expect(rankDelta(-2, 3)).toBeNull()
    expect(rankDelta(Number.NaN, 3)).toBeNull()
    expect(rankDelta(1, 0)).toBeNull()
    expect(rankDelta(1, Number.POSITIVE_INFINITY)).toBeNull()
  })
})

describe('filterAndSortAramRanks 排行榜筛选与排序', () => {
  const ranks: AramChampionRank[] = [
    makeRank({ championId: 103, tier: 2, rank: 12, winRate: 0.53, pickRate: 0.18, kda: 4.1, roles: ['MAGE', 'ASSASSIN'] }),
    makeRank({ championId: 222, tier: 1, rank: 2, winRate: 0.57, pickRate: 0.24, kda: 5.2, roles: ['MARKSMAN'] }),
    makeRank({ championId: 64, tier: 1, rank: 1, winRate: 0.56, pickRate: 0.21, kda: 4.6, roles: ['FIGHTER'] }),
    makeRank({ championId: 16, tier: 5, rank: 160, winRate: 0.47, pickRate: 0.03, kda: 3.2, roles: ['SUPPORT'] }),
    makeRank({ championId: 81, tier: 3, rank: 60, winRate: 0.5, pickRate: 0.3, kda: 4.8, roles: ['MARKSMAN', 'MAGE'] }),
  ]

  it('中文名与英文 Alias 搜索（大小写不敏感）', () => {
    expect(filterAndSortAramRanks(ranks, { query: '金克丝' }).map((r) => r.championId)).toEqual([222])
    expect(filterAndSortAramRanks(ranks, { query: 'ezreal' }).map((r) => r.championId)).toEqual([81])
    expect(filterAndSortAramRanks(ranks, { query: '  ' }).length).toBe(5)
    expect(filterAndSortAramRanks(ranks, { query: '不存在' })).toEqual([])
  })

  it('支持自定义 championNameOf 解析器与字符串返回值', () => {
    const result = filterAndSortAramRanks(ranks, {
      query: '测试英雄',
      championNameOf: (id) => (id === 103 ? '测试英雄' : null),
    })
    expect(result.map((r) => r.championId)).toEqual([103])
    const aliasOnly = filterAndSortAramRanks(ranks, {
      query: 'ahri',
      championNameOf: (id) => (id === 103 ? { name: '阿狸', alias: 'Ahri' } : ''),
    })
    expect(aliasOnly.map((r) => r.championId)).toEqual([103])
  })

  it('T1–T5 梯队筛选与定位筛选', () => {
    expect(filterAndSortAramRanks(ranks, { tier: 1 }).map((r) => r.rank)).toEqual([1, 2])
    expect(filterAndSortAramRanks(ranks, { tier: 5 }).map((r) => r.championId)).toEqual([16])
    expect(filterAndSortAramRanks(ranks, { role: 'marksman' }).map((r) => r.championId).sort()).toEqual([81, 222].sort())
    expect(filterAndSortAramRanks(ranks, { role: 'MAGE', tier: 2 }).map((r) => r.championId)).toEqual([103])
    // tier = 0 / null 表示全部
    expect(filterAndSortAramRanks(ranks, { tier: 0 }).length).toBe(5)
    expect(filterAndSortAramRanks(ranks, { tier: null }).length).toBe(5)
  })

  it('综合梯队 / 胜率 / 登场率 / KDA 排序', () => {
    expect(filterAndSortAramRanks(ranks).map((r) => r.rank)).toEqual([1, 2, 12, 60, 160])
    expect(filterAndSortAramRanks(ranks, { sortBy: 'winRate' }).map((r) => r.championId)).toEqual([
      222, 64, 103, 81, 16,
    ])
    expect(filterAndSortAramRanks(ranks, { sortBy: 'pickRate' }).map((r) => r.championId)).toEqual([
      81, 222, 64, 103, 16,
    ])
    expect(filterAndSortAramRanks(ranks, { sortBy: 'kda' }).map((r) => r.championId)).toEqual([
      222, 81, 64, 103, 16,
    ])
  })

  it('不修改入参数组', () => {
    const source = [...ranks]
    filterAndSortAramRanks(source, { sortBy: 'kda', tier: 1 })
    expect(source.map((r) => r.championId)).toEqual(ranks.map((r) => r.championId))
  })
})

describe('searchAugments 海克斯 3 选 1 极速搜索', () => {
  const recA = makeAugment({ id: 1, apiName: 'ARAM_MagicMissile', name: '魔法飞弹', description: '造成额外魔法伤害', rarity: 'silver', tags: ['魔法'] })
  const recB = makeAugment({ id: 2, apiName: 'ARAM_Inventor', name: '发明家', description: '获得随机成装', rarity: 'gold', tags: ['装备'] })
  const recNonAram = makeAugment({ id: 3, apiName: 'Arena_Steel', name: '钢铁壁垒', description: '护盾提升双抗', rarity: 'gold', isAram: false, tags: ['防御'] })
  const groups: AramAugmentGroups = {
    silver: [makeStat(recA, { winRate: 0.58, pickRate: 0.2 })],
    gold: [
      makeStat(recB, { winRate: 0.6, pickRate: 0.16 }),
      makeStat(recNonAram, { winRate: 0.61, pickRate: 0.1, inAramPool: false }),
    ],
    prismatic: [],
  }
  const catalog: AugmentRecord[] = [
    recA,
    recB,
    recNonAram,
    makeAugment({ id: 4, apiName: 'ARAM_InventorMaster', name: '发明大师', description: '强化装备效果', rarity: 'prismatic', tags: ['装备'] }),
    makeAugment({ id: 5, apiName: 'ARAM_FrostTouch', name: '冰霜之触', description: '减速并造成魔法伤害', rarity: 'silver', tags: ['魔法'] }),
    makeAugment({ id: 6, apiName: 'Arena_EternalEmber', name: '不灭余烬', description: '阵亡后继续灼烧', rarity: 'silver', isAram: false, tags: ['生存'] }),
  ]

  it('无关键词时优先列出该英雄有胜率数据的推荐条目（按胜率排序）', () => {
    const results = searchAugments(groups, catalog, '', 'all', false)
    expect(results.map((r) => r.augment.id)).toEqual([3, 2, 1])
    expect(results.every((r) => r.recommended)).toBe(true)
    expect(results.every((r) => r.winRate !== null)).toBe(true)
  })

  it('关键词搜索优先推荐，并从词典补充额外匹配的 ARAM_* 池条目', () => {
    const results = searchAugments(groups, catalog, '发明', 'all', true)
    expect(results.map((r) => r.augment.id)).toEqual([2, 4])
    expect(results[0]?.recommended).toBe(true)
    expect(results[0]?.winRate).toBe(0.6)
    expect(results[1]?.recommended).toBe(false)
    expect(results[1]?.winRate).toBeNull()
    expect(results[1]?.inAramPool).toBe(true)
  })

  it('稀有度筛选与仅看大乱斗池开关', () => {
    expect(searchAugments(groups, catalog, '发明', 'silver', true)).toEqual([])
    expect(searchAugments(groups, catalog, '发明', 'gold', false).map((r) => r.augment.id)).toEqual([2])
    expect(searchAugments(groups, catalog, '护盾', 'gold', true)).toEqual([])
    expect(searchAugments(groups, catalog, '护盾', 'gold', false).map((r) => r.augment.id)).toEqual([3])
    expect(searchAugments(groups, catalog, '魔法', 'silver', true).map((r) => r.augment.id)).toEqual([1, 5])
    expect(searchAugments(groups, catalog, '灼烧', 'silver', true)).toEqual([])
    expect(searchAugments(groups, catalog, '灼烧', 'silver', false).map((r) => r.augment.id)).toEqual([6])
  })

  it('没有推荐条目时可用关键词从词典浏览（受限于大乱斗池开关）', () => {
    const empty: AramAugmentGroups = { silver: [], gold: [], prismatic: [] }
    expect(
      searchAugments(empty, catalog, '', 'all', true)
        .map((r) => r.augment.id)
        .sort((x, y) => x - y),
    ).toEqual([1, 2, 4, 5])
    expect(searchAugments(empty, catalog, '壁垒', 'all', true)).toEqual([])
    expect(searchAugments(empty, catalog, '壁垒', 'all', false).map((r) => r.augment.id)).toEqual([3])
  })
})

describe('aggregatePersonalAugmentStats 个人海克斯实绩', () => {
  const a = makeAugment({ id: 10, name: '发明家' })
  const b = makeAugment({ id: 20, name: '魔法飞弹' })
  const c = makeAugment({ id: 30, name: '处决者' })
  const augmentById = new Map<number, AugmentRecord>([
    [a.id, a],
    [b.id, b],
    [c.id, c],
  ])
  const matches: PersonalMatchLike[] = [
    { championId: 103, outcome: 'win', augments: [10, 20] },
    { championId: 103, outcome: 'loss', augments: [10, 20] },
    { championId: 81, win: true, augments: [10, 30] },
    // 重开局排除
    { championId: 103, outcome: 'win', remake: true, augments: [10, 30] },
    // 没有海克斯 / 未知 ID 忽略
    { championId: 103, outcome: 'win', augments: [] },
    { championId: 103, outcome: 'win', augments: [999, 10, 10] },
  ]

  it('汇总全部英雄并排除重开局、未知词典与对局内重复 ID', () => {
    const stats = aggregatePersonalAugmentStats(matches, augmentById)
    expect(stats.map((s) => [s.augment.id, s.games, s.wins])).toEqual([
      [10, 4, 3],
      [20, 2, 1],
      [30, 1, 1],
    ])
    expect(stats[0]?.winRate).toBe(0.75)
    expect(stats[2]?.winRate).toBe(1)
  })

  it('按当前英雄过滤', () => {
    const stats = aggregatePersonalAugmentStats(matches, augmentById, 103)
    expect(stats.map((s) => [s.augment.id, s.games, s.wins])).toEqual([
      [10, 3, 2],
      [20, 2, 1],
    ])
  })

  it('支持普通对象词典与空输入', () => {
    const record = { 10: a, 20: b }
    expect(aggregatePersonalAugmentStats(matches, record, 103).length).toBe(2)
    expect(aggregatePersonalAugmentStats([], augmentById)).toEqual([])
    expect(aggregatePersonalAugmentStats(matches, new Map())).toEqual([])
  })
})

describe('预览兜底数据', () => {
  it('173 位英雄榜单字段完整、排名唯一、梯队合法', () => {
    const list = buildPreviewTierList()
    expect(list.source).toContain('预览示例')
    expect(list.champions.length).toBe(173)
    expect(new Set(list.champions.map((r) => r.championId)).size).toBe(173)
    expect(new Set(list.champions.map((r) => r.rank)).size).toBe(173)
    expect(list.champions.every((r) => r.tier >= 1 && r.tier <= 5)).toBe(true)
    expect(list.champions.every((r) => r.winRate > 0.4 && r.winRate < 0.65)).toBe(true)
    expect(list.champions.every((r) => r.roles.length > 0)).toBe(true)
    expect(list.champions[0]?.rank).toBe(1)
    expect(list.champions[0]?.winRate).toBeGreaterThanOrEqual(list.champions[172]?.winRate ?? 0)
  })

  it('英雄榜单能按中文名与 Alias 搜索真实中文英雄', () => {
    const list = buildPreviewTierList()
    const ahri = list.champions.find((r) => r.championId === 103)
    expect(ahri).toBeTruthy()
    const byName = filterAndSortAramRanks(list.champions, { query: '阿狸' })
    expect(byName.map((r) => r.championId)).toEqual([103])
    const byAlias = filterAndSortAramRanks(list.champions, { query: 'ahri' })
    expect(byAlias.map((r) => r.championId)).toEqual([103])
  })

  it('预览海克斯词典包含银 / 金 / 棱彩与大乱斗池标记', () => {
    const catalog = getPreviewAugments()
    expect(catalog.length).toBeGreaterThanOrEqual(20)
    expect(new Set(catalog.map((a) => a.rarity))).toEqual(new Set(['silver', 'gold', 'prismatic']))
    expect(catalog.some((a) => a.isAram && a.apiName.startsWith('ARAM_'))).toBe(true)
    expect(catalog.some((a) => !a.isAram)).toBe(true)
    expect(catalog.every((a) => a.iconUrl.length > 0 && a.name.length > 0)).toBe(true)
  })

  it('预览单英雄构筑包含海克斯分组、9 枚符文、出装与技能加点', () => {
    const build = buildPreviewChampionBuild(103)
    expect(build.championId).toBe(103)
    expect(build.augmentStatsSource).toContain('预览示例')
    expect(build.augments.silver.length).toBeGreaterThan(0)
    expect(build.augments.gold.length).toBeGreaterThan(0)
    expect(build.augments.prismatic.length).toBeGreaterThan(0)
    expect(build.summonerSpells[0]?.ids).toContain(4)
    expect(build.starterItems.length).toBeGreaterThan(0)
    expect(build.boots.length).toBeGreaterThan(0)
    expect(build.coreItems.every((item) => item.ids.length === 3)).toBe(true)
    expect(build.skillOrder).toEqual(['Q', 'W', 'E'])
    expect(build.runeOptions.length).toBeGreaterThan(0)
    expect(build.runeOptions[0]?.selectedPerkIds.length).toBe(9)
    // 相同英雄两次返回同一缓存结果
    expect(buildPreviewChampionBuild(103)).toBe(build)
  })

  it('预览构筑搜索“发明 / 魔法 / 处决”能同时命中推荐与词典补充条目', () => {
    const catalog = getPreviewAugments()
    const build = buildPreviewChampionBuild(103)
    for (const keyword of ['发明', '魔法', '处决']) {
      const results = searchAugments(build.augments, catalog, keyword, 'all', true)
      expect(results.length).toBeGreaterThan(0)
    }
    const firstRecommended = build.augments.gold[0] ?? build.augments.silver[0]
    expect(firstRecommended).toBeTruthy()
    const recommendedResults = searchAugments(
      build.augments,
      catalog,
      firstRecommended?.augment.name ?? '',
      'all',
      true,
    )
    expect(
      recommendedResults.some(
        (item) => item.augment.id === firstRecommended?.augment.id && item.recommended,
      ),
    ).toBe(true)
    const recommendedIds = new Set(
      [
        ...build.augments.silver,
        ...build.augments.gold,
        ...build.augments.prismatic,
      ].map((stat) => stat.augment.id),
    )
    const extraPoolAugment = catalog.find(
      (augment) => augment.isAram && !recommendedIds.has(augment.id),
    )
    expect(extraPoolAugment).toBeTruthy()
    const extraResults = searchAugments(
      build.augments,
      catalog,
      extraPoolAugment?.name ?? '',
      'all',
      true,
    )
    expect(
      extraResults.some(
        (item) => item.augment.id === extraPoolAugment?.id && !item.recommended,
      ),
    ).toBe(true)
  })

  it('预览英雄信息与静态 173 英雄表对齐', () => {
    const list = buildPreviewTierList()
    expect(list.champions.every((r) => championById(r.championId) !== undefined)).toBe(true)
  })
})
