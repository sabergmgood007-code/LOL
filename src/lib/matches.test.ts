import { describe, expect, it } from 'vitest'

import {
  buildLiveTrend,
  computeMatchRadar,
  convertDemoMatch,
  convertMatchSummary,
  favoriteChampionsFromMatches,
  normalizeItems,
  playedAtInfo,
  queueMeta,
  runeStyleName,
  type ChampionInfo,
  type MatchRecord,
} from '@/lib/matches'
import { DEMO_MATCHES } from '@/lib/demo'
import type { MatchSummary } from '@/types/ipc'

const CHAMPIONS: Record<number, ChampionInfo> = {
  103: { alias: 'Ahri', name: '阿狸' },
  1: { alias: 'Annie', name: '安妮' },
  222: { alias: 'Jinx', name: '金克丝' },
}

const resolveChampion = (id: number): ChampionInfo | null => CHAMPIONS[id] ?? null

function makeSummary(overrides: Partial<MatchSummary> = {}): MatchSummary {
  return {
    gameId: 900001,
    gameCreation: new Date(2026, 11, 18, 9, 5).getTime(),
    gameDurationSecs: 1800,
    queueId: 2400,
    gameMode: 'ARAM',
    mapId: 12,
    championId: 103,
    spell1Id: 4,
    spell2Id: 14,
    win: true,
    kills: 12,
    deaths: 2,
    assists: 9,
    cs: 224,
    goldEarned: 16200,
    damageDealtToChampions: 22000,
    damageTaken: 15000,
    visionScore: 26,
    ccTimeSecs: 40,
    items: [6655, 3020, 3089, 3135, 4645, 3157, 3340],
    perkPrimaryStyle: 8100,
    perkSubStyle: 8400,
    ...overrides,
  }
}

function makeRecord(overrides: Partial<MatchRecord> = {}): MatchRecord {
  return {
    id: 'r1',
    gameId: 1,
    gameCreation: 1,
    playedAtText: '12-18 09:00',
    season: '2026',
    outcome: 'win',
    win: true,
    mvp: false,
    summonerName: 'Tester',
    championId: 103,
    championAlias: 'Ahri',
    championName: '阿狸',
    queueId: 420,
    mode: 'solo',
    modeLabel: '单双排位赛',
    queueLabel: '单双排位',
    durationSecs: 1800,
    kda: { kills: 8, deaths: 2, assists: 8 },
    kdaRatio: 8,
    cs: 200,
    csPerMin: 6.7,
    gold: 15000,
    damageShare: null,
    damageDealt: 18000,
    visionScore: 20,
    spells: [4, 14],
    runes: ['主宰', '启迪'],
    items: [0, 0, 0, 0, 0, 0, 0],
    radar: { offense: 50, survival: 50, farm: 50, vision: 50, consistency: 50, teamwork: 50 },
    economy: null,
    ...overrides,
  }
}

describe('queueMeta', () => {
  it.each([
    [420, 'solo', '单双排位赛'],
    [440, 'flex', '组队灵活'],
    [450, 'casual', '极地大乱斗'],
    [2400, 'casual', '海克斯大乱斗'],
    [1700, 'casual', '斗魂竞技场'],
    [400, 'casual', '匹配模式'],
    [430, 'casual', '匹配模式'],
    [490, 'casual', '匹配模式'],
  ] as const)('队列 %s 映射为 %s / %s', (queueId, category, label) => {
    const meta = queueMeta(queueId)
    expect(meta.queueId).toBe(queueId)
    expect(meta.category).toBe(category)
    expect(meta.label).toBe(label)
  })

  it('未知队列归入娱乐分类并保留原 ID', () => {
    const meta = queueMeta(9999)
    expect(meta.category).toBe('casual')
    expect(meta.label).toContain('9999')
    expect(meta.shortLabel).toBe('其他模式')
  })
})

describe('runeStyleName', () => {
  it('映射五条符文系', () => {
    expect(runeStyleName(8000)).toBe('精密')
    expect(runeStyleName(8100)).toBe('主宰')
    expect(runeStyleName(8200)).toBe('巫术')
    expect(runeStyleName(8300)).toBe('坚决')
    expect(runeStyleName(8400)).toBe('启迪')
  })

  it('未知/零值有兜底文案', () => {
    expect(runeStyleName(0)).toBe('未知')
    expect(runeStyleName(1234)).toContain('1234')
  })
})

describe('normalizeItems', () => {
  it('补齐为 7 槽数组并保留饰品槽', () => {
    expect(normalizeItems([6655, 3020, 3089, 3135, 4645, 3157, 3340])).toEqual([
      6655, 3020, 3089, 3135, 4645, 3157, 3340,
    ])
  })

  it('不足 7 槽补 0，超过 7 槽截断', () => {
    expect(normalizeItems([1001, 1002])).toEqual([1001, 1002, 0, 0, 0, 0, 0])
    expect(normalizeItems([1, 2, 3, 4, 5, 6, 7, 8])).toEqual([1, 2, 3, 4, 5, 6, 7])
  })

  it('空值、负数、小数与非法数字都视为空槽', () => {
    expect(normalizeItems([-1, 0, Number.NaN, 228002.9, Number.POSITIVE_INFINITY])).toEqual([
      0, 0, 0, 228002, 0, 0, 0,
    ])
    expect(normalizeItems(null)).toEqual([0, 0, 0, 0, 0, 0, 0])
    expect(normalizeItems(undefined)).toEqual([0, 0, 0, 0, 0, 0, 0])
  })
})

describe('playedAtInfo', () => {
  it('毫秒时间戳格式化为 MM-DD HH:mm 并给出年份赛季', () => {
    const ms = new Date(2026, 11, 18, 9, 5).getTime()
    expect(playedAtInfo(ms)).toEqual({ text: '12-18 09:05', season: '2026' })
  })

  it('秒级时间戳自动换算', () => {
    const ms = new Date(2025, 0, 2, 3, 4).getTime()
    expect(playedAtInfo(Math.floor(ms / 1000))).toEqual({ text: '01-02 03:04', season: '2025' })
  })

  it('非法或零时间戳返回空文本与兜底赛季', () => {
    expect(playedAtInfo(0)).toEqual({ text: '', season: '当前赛季' })
    expect(playedAtInfo(Number.NaN)).toEqual({ text: '', season: '当前赛季' })
    expect(playedAtInfo(-1)).toEqual({ text: '', season: '当前赛季' })
  })
})

describe('computeMatchRadar', () => {
  it('各项得分都在 0..100 且为整数', () => {
    const radar = computeMatchRadar(makeSummary())
    for (const value of Object.values(radar)) {
      expect(Number.isInteger(value)).toBe(true)
      expect(value).toBeGreaterThanOrEqual(0)
      expect(value).toBeLessThanOrEqual(100)
    }
  })

  it('表现更好的对局在对应维度更高', () => {
    const weak = computeMatchRadar(
      makeSummary({
        kills: 1,
        deaths: 9,
        assists: 1,
        cs: 60,
        damageDealtToChampions: 4000,
        damageTaken: 9000,
        visionScore: 4,
        ccTimeSecs: 2,
      }),
    )
    const strong = computeMatchRadar(makeSummary())
    expect(strong.offense).toBeGreaterThan(weak.offense)
    expect(strong.farm).toBeGreaterThan(weak.farm)
    expect(strong.vision).toBeGreaterThan(weak.vision)
    expect(strong.consistency).toBeGreaterThan(weak.consistency)
    expect(strong.teamwork).toBeGreaterThan(weak.teamwork)
    expect(strong.survival).toBeGreaterThan(weak.survival)
  })

  it('时长为 0 或非法数据不会产生 NaN', () => {
    const radar = computeMatchRadar({
      ...makeSummary(),
      gameDurationSecs: 0,
      damageDealtToChampions: Number.NaN,
    })
    for (const value of Object.values(radar)) {
      expect(Number.isFinite(value)).toBe(true)
    }
  })

  it('极端数据被限制在 0..100', () => {
    const monster = computeMatchRadar(
      makeSummary({
        kills: 40,
        deaths: 0,
        assists: 50,
        cs: 600,
        damageDealtToChampions: 120000,
        damageTaken: 90000,
        visionScore: 120,
        ccTimeSecs: 500,
      }),
    )
    for (const value of Object.values(monster)) {
      expect(value).toBeGreaterThanOrEqual(0)
      expect(value).toBeLessThanOrEqual(100)
    }
    expect(monster.offense).toBe(100)
    expect(monster.farm).toBe(100)
  })
})

describe('convertMatchSummary', () => {
  it('把 LCU 战绩摘要转换成统一战绩记录', () => {
    const record = convertMatchSummary(makeSummary(), resolveChampion, '伍壹叁玖捌肆玖拾#76530')
    expect(record.id).toBe('900001')
    expect(record.gameId).toBe(900001)
    expect(record.outcome).toBe('win')
    expect(record.win).toBe(true)
    expect(record.mvp).toBe(false)
    expect(record.summonerName).toBe('伍壹叁玖捌肆玖拾#76530')
    expect(record.championId).toBe(103)
    expect(record.championAlias).toBe('Ahri')
    expect(record.championName).toBe('阿狸')
    expect(record.queueId).toBe(2400)
    expect(record.mode).toBe('casual')
    expect(record.modeLabel).toBe('海克斯大乱斗')
    expect(record.durationSecs).toBe(1800)
    expect(record.kda).toEqual({ kills: 12, deaths: 2, assists: 9 })
    expect(record.kdaRatio).toBe(10.5)
    expect(record.cs).toBe(224)
    expect(record.csPerMin).toBe(7.5)
    expect(record.gold).toBe(16200)
    expect(record.damageShare).toBeNull()
    expect(record.damageDealt).toBe(22000)
    expect(record.visionScore).toBe(26)
    expect(record.spells).toEqual([4, 14])
    expect(record.runes).toEqual(['主宰', '启迪'])
    expect(record.items).toEqual([6655, 3020, 3089, 3135, 4645, 3157, 3340])
    expect(record.economy).toBeNull()
    expect(record.playedAtText).toBe('12-18 09:05')
    expect(record.season).toBe('2026')
  })

  it('失败对局与未知英雄有兜底文案', () => {
    const record = convertMatchSummary(
      makeSummary({ win: false, championId: 9999, queueId: 420 }),
      resolveChampion,
    )
    expect(record.outcome).toBe('loss')
    expect(record.mode).toBe('solo')
    expect(record.modeLabel).toBe('单双排位赛')
    expect(record.championAlias).toBe('')
    expect(record.championName).toContain('9999')
    expect(record.summonerName).toBe('')
  })

  it('游戏时长为 0 时分均补刀不会除零', () => {
    const record = convertMatchSummary(makeSummary({ gameDurationSecs: 0, cs: 10 }), resolveChampion)
    expect(Number.isFinite(record.csPerMin)).toBe(true)
    expect(record.csPerMin).toBe(10)
  })
})

describe('convertDemoMatch', () => {
  it('示例战绩保留 MVP、分时经济差并换算技能 ID 与队列分类', () => {
    const demo = DEMO_MATCHES[3]
    expect(demo).toBeDefined()
    if (!demo) return
    const record = convertDemoMatch(demo)
    expect(record.id).toBe(demo.id)
    expect(record.mvp).toBe(demo.mvp)
    expect(record.mode).toBe('casual')
    expect(record.queueId).toBe(450)
    expect(record.modeLabel).toBe('极地大乱斗')
    expect(record.spells).toEqual([4, 14])
    expect(record.items).toHaveLength(7)
    expect(record.items[6]).toBe(demo.trinket)
    expect(record.economy).toEqual(demo.economy)
    expect(record.damageShare).toBe(demo.damageShare)
  })

  it('排位单双与组队灵活的示例战绩映射到对应分类', () => {
    const solo = DEMO_MATCHES.find((match) => match.mode === 'solo')
    const flex = DEMO_MATCHES.find((match) => match.mode === 'flex')
    expect(solo && convertDemoMatch(solo).mode).toBe('solo')
    expect(flex && convertDemoMatch(flex).mode).toBe('flex')
  })
})

describe('favoriteChampionsFromMatches', () => {
  it('按英雄聚合场次、胜率与平均 KDA，并按场次降序', () => {
    const matches: MatchRecord[] = [
      makeRecord({ id: '1', championId: 103, outcome: 'win', kdaRatio: 10 }),
      makeRecord({ id: '2', championId: 103, outcome: 'loss', kdaRatio: 4 }),
      makeRecord({ id: '3', championId: 1, outcome: 'win', kdaRatio: 6 }),
      makeRecord({ id: '4', championId: 222, outcome: 'win', kdaRatio: 8 }),
      makeRecord({ id: '5', championId: 1, outcome: 'win', kdaRatio: 4 }),
      makeRecord({ id: '6', championId: 103, outcome: 'win', kdaRatio: 7 }),
    ]
    const result = favoriteChampionsFromMatches(matches, resolveChampion)
    expect(result).toHaveLength(3)
    expect(result[0]).toMatchObject({ alias: 'Ahri', name: '阿狸', games: 3, kda: 7 })
    expect(result[0]?.winRate).toBeCloseTo(66.7, 1)
    expect(result[1]).toMatchObject({ alias: 'Annie', name: '安妮', games: 2, winRate: 100, kda: 5 })
    expect(result[2]).toMatchObject({ alias: 'Jinx', name: '金克丝', games: 1, winRate: 100 })
  })

  it('支持 limit 与未知英雄兜底', () => {
    const matches = [makeRecord({ championId: 8888 })]
    const result = favoriteChampionsFromMatches(matches, resolveChampion, 1)
    expect(result).toEqual([
      { alias: '', name: '英雄 #8888', winRate: 100, kda: 8, games: 1 },
    ])
  })

  it('空列表返回空数组', () => {
    expect(favoriteChampionsFromMatches([], resolveChampion)).toEqual([])
  })
})

describe('buildLiveTrend', () => {
  const newestFirst = [
    makeRecord({ id: '3', playedAtText: '12-18 10:00', kdaRatio: 9, csPerMin: 8 }),
    makeRecord({ id: '2', playedAtText: '12-17 21:30', kdaRatio: 3.25, csPerMin: 6.5 }),
    makeRecord({ id: '1', playedAtText: '12-16 08:00', kdaRatio: 5, csPerMin: 5.1 }),
  ]

  it('反转成从旧到新的时间顺序并输出 KDA / 分均补刀两条曲线', () => {
    const trend = buildLiveTrend(newestFirst)
    expect(trend.labels).toEqual(['12-16', '12-17', '12-18'])
    expect(trend.series).toEqual([
      { name: 'KDA', values: [5, 3.25, 9] },
      { name: '分均补刀', values: [5.1, 6.5, 8] },
    ])
    expect(trend.suffix).toBe('')
    expect(trend.decimals).toBe(1)
  })

  it('超过 maxPoints 只取最近几场', () => {
    const trend = buildLiveTrend(newestFirst, 2)
    expect(trend.labels).toEqual(['12-17', '12-18'])
    expect(trend.series[0]?.values).toEqual([3.25, 9])
  })

  it('空列表与缺失时间的兜底', () => {
    expect(buildLiveTrend([])).toEqual({
      labels: [],
      series: [
        { name: 'KDA', values: [] },
        { name: '分均补刀', values: [] },
      ],
      suffix: '',
      decimals: 1,
    })
    const trend = buildLiveTrend([makeRecord({ playedAtText: '' })])
    expect(trend.labels).toEqual(['第1场'])
  })
})
