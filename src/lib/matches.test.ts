import { describe, expect, it } from 'vitest'

import {
  MATCH_PAGE_SIZE,
  buildLiveTrend,
  buildTeamComparison,
  canGoToPage,
  computeMatchRadar,
  computeMvpBadges,
  convertDemoMatch,
  convertMatchSummary,
  enrichMatchWithDetail,
  favoriteChampionsFromMatches,
  hasNextPage,
  isRemakeMatch,
  matchResultKind,
  matchResultLabel,
  normalizeItems,
  pageBounds,
  participantDisplayName,
  playedAtInfo,
  queueMeta,
  relativeTimeText,
  runeStyleName,
  type ChampionInfo,
  type MatchRecord,
} from '@/lib/matches'
import { DEMO_MATCHES } from '@/lib/demo'
import type {
  MatchDetail,
  MatchParticipantDetail,
  MatchSummary,
  MatchTeamDetail,
} from '@/types/ipc'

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
    remake: false,
    mvp: false,
    svp: false,
    summonerName: 'Tester',
    championId: 103,
    championAlias: 'Ahri',
    championName: '阿狸',
    champLevel: 18,
    teamId: 100,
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
    killParticipation: null,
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
    expect(record.remake).toBe(false)
    expect(record.svp).toBe(false)
    expect(record.champLevel).toBe(0)
    expect(record.teamId).toBe(0)
    expect(record.killParticipation).toBeNull()
  })

  it('时长不足 300 秒或提前投降识别为重开局，并读取 champLevel / teamId', () => {
    const short = convertMatchSummary(makeSummary({ gameDurationSecs: 240 }), resolveChampion)
    expect(short.remake).toBe(true)
    expect(matchResultKind(short)).toBe('remake')
    expect(matchResultLabel(short)).toBe('重开')

    const surrender = convertMatchSummary(
      makeSummary({ gameDurationSecs: 900, gameEndedInEarlySurrender: true }),
      resolveChampion,
    )
    expect(surrender.remake).toBe(true)

    const normal = convertMatchSummary(
      makeSummary({ champLevel: 16, teamId: 200 }),
      resolveChampion,
    )
    expect(normal.remake).toBe(false)
    expect(normal.champLevel).toBe(16)
    expect(normal.teamId).toBe(200)
    expect(matchResultKind(normal)).toBe('win')
    expect(matchResultLabel(normal)).toBe('胜利')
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
    // 示例数据的伤害占比统一为百分比口径
    expect(record.damageShare).toBeCloseTo(demo.damageShare * 100, 1)
    expect(record.killParticipation).toBeNull()
    expect(record.remake).toBe(false)
    expect(record.svp).toBe(false)
    expect(record.champLevel).toBe(18)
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

function makeTeam(
  teamId: number,
  win: boolean,
  overrides: Partial<MatchTeamDetail> = {},
): MatchTeamDetail {
  return {
    teamId,
    win,
    kills: 25,
    deaths: 15,
    assists: 60,
    goldEarned: 50000,
    totalDamageToChampions: 80000,
    towerKills: 8,
    dragonKills: 3,
    baronKills: 1,
    inhibitorKills: 2,
    ...overrides,
  }
}

function makeParticipant(
  participantId: number,
  overrides: Partial<MatchParticipantDetail> = {},
): MatchParticipantDetail {
  return {
    participantId,
    teamId: 100,
    puuid: `puuid-${participantId}`,
    gameName: `玩家${participantId}`,
    tagLine: '12345',
    summonerName: `玩家${participantId}`,
    profileIconId: 7152,
    championId: 103,
    champLevel: 18,
    spell1Id: 4,
    spell2Id: 14,
    win: true,
    kills: 5,
    deaths: 5,
    assists: 5,
    cs: 160,
    goldEarned: 10000,
    damageDealtToChampions: 15000,
    damageTaken: 16000,
    visionScore: 15,
    ccTimeSecs: 20,
    items: [6655, 3020, 0, 0, 0, 0, 3340],
    perkPrimaryStyle: 8100,
    perkSubStyle: 8400,
    killParticipation: 50,
    damageShare: 20,
    ...overrides,
  }
}

function makeDetail(overrides: Partial<MatchDetail> = {}): MatchDetail {
  const blue = [
    makeParticipant(1, {
      puuid: 'me',
      gameName: 'Current',
      tagLine: '0001',
      championId: 103,
      teamId: 100,
      win: true,
      kills: 12,
      deaths: 2,
      assists: 9,
      cs: 224,
      visionScore: 26,
      killParticipation: 71,
      damageShare: 33,
    }),
    ...[2, 3, 4, 5].map((id) =>
      makeParticipant(id, { teamId: 100, win: true, killParticipation: 50, damageShare: 16 }),
    ),
  ]
  const red = [
    makeParticipant(6, {
      puuid: 'opp',
      gameName: 'Opponent',
      tagLine: '9999',
      teamId: 200,
      win: false,
      kills: 9,
      deaths: 4,
      assists: 7,
      cs: 200,
      visionScore: 22,
      killParticipation: 66,
      damageShare: 28,
    }),
    ...[7, 8, 9, 10].map((id) =>
      makeParticipant(id, { teamId: 200, win: false, killParticipation: 45, damageShare: 15 }),
    ),
  ]
  return {
    gameId: 900001,
    gameCreation: 1,
    gameDurationSecs: 1800,
    queueId: 420,
    gameMode: 'CLASSIC',
    mapId: 11,
    gameEndedInEarlySurrender: false,
    teams: [
      makeTeam(100, true),
      makeTeam(200, false, {
        kills: 15,
        deaths: 25,
        assists: 40,
        goldEarned: 45000,
        totalDamageToChampions: 60000,
      }),
    ],
    participants: [...blue, ...red],
    ...overrides,
  }
}

describe('isRemakeMatch / matchResultKind / matchResultLabel', () => {
  it('时长不足 300 秒或提前投降视为重开', () => {
    expect(isRemakeMatch({ gameDurationSecs: 299 })).toBe(true)
    expect(isRemakeMatch({ gameDurationSecs: 300 })).toBe(false)
    expect(isRemakeMatch({ gameDurationSecs: 1200, gameEndedInEarlySurrender: true })).toBe(true)
    expect(isRemakeMatch({ gameDurationSecs: 1200, gameEndedInEarlySurrender: false })).toBe(false)
    expect(isRemakeMatch({ gameDurationSecs: 0 })).toBe(true)
  })

  it('重开局展示为中性「重开」，否则按胜负', () => {
    expect(matchResultKind({ outcome: 'win', remake: false })).toBe('win')
    expect(matchResultKind({ outcome: 'loss', remake: false })).toBe('loss')
    expect(matchResultKind({ outcome: 'win', remake: true })).toBe('remake')
    expect(matchResultLabel({ outcome: 'win', remake: true })).toBe('重开')
    expect(matchResultLabel({ outcome: 'loss', remake: false })).toBe('失败')
    expect(matchResultLabel({ outcome: 'win', remake: false })).toBe('胜利')
  })
})

describe('computeMvpBadges', () => {
  it('胜方最高分标 MVP，败方最高分标 SVP', () => {
    const result = computeMvpBadges(makeDetail())
    expect(result.mvpParticipantId).toBe(1)
    expect(result.svpParticipantId).toBe(6)
    expect(result.badges).toEqual({ 1: 'MVP', 6: 'SVP' })
  })

  it('重开局不标 MVP / SVP', () => {
    expect(computeMvpBadges(makeDetail({ gameDurationSecs: 220 }))).toEqual({
      mvpParticipantId: null,
      svpParticipantId: null,
      badges: {},
    })
    expect(computeMvpBadges(makeDetail({ gameEndedInEarlySurrender: true })).badges).toEqual({})
  })

  it('没有参赛者或缺少某一方时返回 null', () => {
    const empty = computeMvpBadges(makeDetail({ participants: [], teams: [] }))
    expect(empty.mvpParticipantId).toBeNull()
    expect(empty.svpParticipantId).toBeNull()
    expect(empty.badges).toEqual({})

    const onlyWinners = computeMvpBadges(
      makeDetail({ participants: makeDetail().participants.filter((p) => p.win) }),
    )
    expect(onlyWinners.mvpParticipantId).toBe(1)
    expect(onlyWinners.svpParticipantId).toBeNull()
  })

  it('同分时按 participantId 升序稳定取先者', () => {
    const twins = [
      makeParticipant(3, { win: true, kills: 10, deaths: 2, assists: 10 }),
      makeParticipant(2, { win: true, kills: 10, deaths: 2, assists: 10 }),
      makeParticipant(5, { win: false }),
    ]
    const result = computeMvpBadges(makeDetail({ participants: twins }))
    expect(result.mvpParticipantId).toBe(2)
    expect(result.svpParticipantId).toBe(5)
  })

  it('参团率 / 伤害占比 / 补刀 / 视野都会影响评分', () => {
    const base = {
      win: true,
      kills: 8,
      deaths: 3,
      assists: 8,
      cs: 200,
      visionScore: 20,
    }
    const candidateA = makeParticipant(1, {
      ...base,
      killParticipation: 80,
      damageShare: 40,
    })
    const candidateB = makeParticipant(2, {
      ...base,
      killParticipation: 40,
      damageShare: 15,
    })
    const loser = makeParticipant(6, { ...base, win: false })
    const result = computeMvpBadges(makeDetail({ participants: [candidateA, candidateB, loser] }))
    expect(result.mvpParticipantId).toBe(1)
  })
})

describe('participantDisplayName', () => {
  it('优先 GameName#TagLine，其次 summonerName，最后兜底', () => {
    expect(participantDisplayName({ gameName: '中华子弹头', tagLine: '18274', summonerName: 'x' })).toBe(
      '中华子弹头#18274',
    )
    expect(participantDisplayName({ gameName: '中华子弹头', tagLine: null, summonerName: 'x' })).toBe(
      '中华子弹头',
    )
    expect(participantDisplayName({ gameName: null, tagLine: null, summonerName: '旧版名字' })).toBe(
      '旧版名字',
    )
    expect(participantDisplayName({ gameName: '  ', tagLine: '1', summonerName: '  ' })).toBe(
      '未知召唤师',
    )
  })
})

describe('enrichMatchWithDetail', () => {
  it('按 puuid 定位当前玩家并反哺真实伤占、参团率、MVP 与等级', () => {
    const record = makeRecord({
      gameId: 900001,
      teamId: 100,
      championId: 103,
      damageShare: null,
      killParticipation: null,
      mvp: false,
      svp: false,
      champLevel: 0,
    })
    const enriched = enrichMatchWithDetail(record, makeDetail(), { puuid: 'me' })
    expect(enriched.damageShare).toBe(33)
    expect(enriched.killParticipation).toBe(71)
    expect(enriched.mvp).toBe(true)
    expect(enriched.svp).toBe(false)
    expect(enriched.champLevel).toBe(18)
  })

  it('查看的玩家是败方时点亮 SVP', () => {
    const record = makeRecord({
      gameId: 900001,
      outcome: 'loss',
      win: false,
      teamId: 200,
      championId: 103,
      damageShare: null,
      killParticipation: null,
      mvp: false,
      svp: false,
    })
    const enriched = enrichMatchWithDetail(record, makeDetail(), { puuid: 'opp' })
    expect(enriched.svp).toBe(true)
    expect(enriched.mvp).toBe(false)
    expect(enriched.damageShare).toBe(28)
    expect(enriched.killParticipation).toBe(66)
  })

  it('缺少 puuid 时按召唤师名或同队 + 同英雄兜底', () => {
    const byName = enrichMatchWithDetail(
      makeRecord({ gameId: 900001, damageShare: null, killParticipation: null }),
      makeDetail(),
      { puuid: null, summonerName: 'Opponent#9999' },
    )
    expect(byName.svp).toBe(true)
    expect(byName.damageShare).toBe(28)

    const byTeamChampion = enrichMatchWithDetail(
      makeRecord({
        gameId: 900001,
        teamId: 200,
        championId: 103,
        damageShare: null,
        killParticipation: null,
      }),
      makeDetail(),
      {},
    )
    // team 200 的每位队员在测试数据里都是 103 号英雄，取第一位（participantId 6）
    expect(byTeamChampion.killParticipation).toBe(66)
  })

  it('未加载详情时原样返回；重开详情清空 MVP / SVP 并标记重开', () => {
    const record = makeRecord({ mvp: true, svp: false })
    expect(enrichMatchWithDetail(record, null)).toBe(record)
    expect(enrichMatchWithDetail(record, undefined, { puuid: 'me' })).toBe(record)

    const remakeEnriched = enrichMatchWithDetail(
      makeRecord({ gameId: 900001, mvp: true, svp: true }),
      makeDetail({ gameDurationSecs: 180 }),
      { puuid: 'me' },
    )
    expect(remakeEnriched.remake).toBe(true)
    expect(remakeEnriched.mvp).toBe(false)
    expect(remakeEnriched.svp).toBe(false)
  })
})

describe('buildTeamComparison', () => {
  it('输出蓝红双方伤害 / 经济 / 击杀及占比', () => {
    const comparison = buildTeamComparison(makeDetail())
    expect(comparison).not.toBeNull()
    expect(comparison?.damage).toEqual({ blue: 80000, red: 60000, bluePct: 57, redPct: 43 })
    expect(comparison?.gold).toEqual({ blue: 50000, red: 45000, bluePct: 53, redPct: 47 })
    expect(comparison?.kills).toEqual({ blue: 25, red: 15, bluePct: 63, redPct: 37 })
  })

  it('缺少 team 汇总行时由参赛者数据兜底求和', () => {
    const detail = makeDetail({ teams: [] })
    const comparison = buildTeamComparison(detail)
    expect(comparison?.kills.blue).toBe(1 * 12 + 4 * 5)
    expect(comparison?.kills.red).toBe(9 + 4 * 5)
    expect(comparison?.gold.blue).toBe(10000 * 5)
  })

  it('空详情或全零数据走 50/50 兜底', () => {
    expect(buildTeamComparison(null)).toBeNull()
    expect(buildTeamComparison(undefined)).toBeNull()
    const zeros = buildTeamComparison(
      makeDetail({ teams: [], participants: [] }),
    )
    expect(zeros?.damage).toEqual({ blue: 0, red: 0, bluePct: 50, redPct: 50 })
  })
})

describe('分页边界', () => {
  it('pageBounds 按每页 20 条计算闭区间下标', () => {
    expect(MATCH_PAGE_SIZE).toBe(20)
    expect(pageBounds(1)).toEqual({ page: 1, begIndex: 0, endIndex: 19 })
    expect(pageBounds(2)).toEqual({ page: 2, begIndex: 20, endIndex: 39 })
    expect(pageBounds(3, 10)).toEqual({ page: 3, begIndex: 20, endIndex: 29 })
  })

  it('非法页号或页大小回退到安全值', () => {
    expect(pageBounds(0)).toEqual({ page: 1, begIndex: 0, endIndex: 19 })
    expect(pageBounds(-3)).toEqual({ page: 1, begIndex: 0, endIndex: 19 })
    expect(pageBounds(Number.NaN)).toEqual({ page: 1, begIndex: 0, endIndex: 19 })
    expect(pageBounds(2, 0)).toEqual({ page: 2, begIndex: 20, endIndex: 39 })
    expect(pageBounds(1.9)).toEqual({ page: 1, begIndex: 0, endIndex: 19 })
  })

  it('hasNextPage 仅在返回满 20 条时为真', () => {
    expect(hasNextPage(0)).toBe(false)
    expect(hasNextPage(19)).toBe(false)
    expect(hasNextPage(20)).toBe(true)
    expect(hasNextPage(21)).toBe(true)
    expect(hasNextPage(10, 10)).toBe(true)
  })

  it('canGoToPage 只允许逐页上一页 / 下一页', () => {
    expect(canGoToPage(1, 0, true)).toBe(false)
    expect(canGoToPage(1, 1, true)).toBe(false)
    expect(canGoToPage(1, 2, false)).toBe(false)
    expect(canGoToPage(1, 2, true)).toBe(true)
    expect(canGoToPage(2, 1, false)).toBe(true)
    expect(canGoToPage(2, 3, true)).toBe(true)
    expect(canGoToPage(2, 3, false)).toBe(false)
    expect(canGoToPage(2, 4, true)).toBe(false)
    expect(canGoToPage(2, 1.5, true)).toBe(false)
    expect(canGoToPage(0, 2, true)).toBe(true)
  })
})

describe('relativeTimeText', () => {
  const now = new Date(2026, 11, 18, 22, 0, 0).getTime()

  it('当天内显示分钟前 / 小时前 / 刚刚', () => {
    expect(relativeTimeText(new Date(2026, 11, 18, 20, 0).getTime(), now)).toBe('2小时前')
    expect(relativeTimeText(new Date(2026, 11, 18, 21, 30).getTime(), now)).toBe('30分钟前')
    expect(relativeTimeText(new Date(2026, 11, 18, 21, 59, 45).getTime(), now)).toBe('刚刚')
  })

  it('昨天显示「昨天 HH:mm」，一周内显示 N天前，更早显示日期', () => {
    expect(relativeTimeText(new Date(2026, 11, 17, 21, 33).getTime(), now)).toBe('昨天 21:33')
    expect(relativeTimeText(new Date(2026, 11, 15, 9, 5).getTime(), now)).toBe('3天前')
    expect(relativeTimeText(new Date(2026, 11, 8, 9, 5).getTime(), now)).toBe('12-08 09:05')
  })

  it('未来时间、非法值、秒级时间戳的兜底', () => {
    expect(relativeTimeText(new Date(2026, 11, 19, 9, 5).getTime(), now)).toBe('12-19 09:05')
    expect(relativeTimeText(0, now)).toBe('')
    expect(relativeTimeText(Number.NaN, now)).toBe('')
    const seconds = Math.floor(new Date(2026, 11, 18, 20, 0).getTime() / 1000)
    expect(relativeTimeText(seconds, now)).toBe('2小时前')
  })
})

describe('重开局不计入聚合统计', () => {
  it('常用英雄排行忽略重开局', () => {
    const matches = [
      makeRecord({ id: '1', championId: 103, outcome: 'win', remake: false, kdaRatio: 8 }),
      makeRecord({ id: '2', championId: 103, outcome: 'loss', remake: true, kdaRatio: 2 }),
      makeRecord({ id: '3', championId: 1, outcome: 'win', remake: false, kdaRatio: 5 }),
    ]
    const result = favoriteChampionsFromMatches(matches, resolveChampion)
    expect(result).toEqual([
      { alias: 'Ahri', name: '阿狸', winRate: 100, kda: 8, games: 1 },
      { alias: 'Annie', name: '安妮', winRate: 100, kda: 5, games: 1 },
    ])
  })

  it('近期趋势忽略重开局', () => {
    const trend = buildLiveTrend([
      makeRecord({ id: '3', playedAtText: '12-18 10:00', remake: true, kdaRatio: 1, csPerMin: 1 }),
      makeRecord({ id: '2', playedAtText: '12-17 21:30', remake: false, kdaRatio: 4, csPerMin: 7 }),
      makeRecord({ id: '1', playedAtText: '12-16 08:00', remake: false, kdaRatio: 6, csPerMin: 8 }),
    ])
    expect(trend.labels).toEqual(['12-16', '12-17'])
    expect(trend.series[0]?.values).toEqual([6, 4])
  })
})
