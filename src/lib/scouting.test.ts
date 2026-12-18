import { describe, expect, it } from 'vitest'

import {
  DEMO_SCOUTING,
  buildBoardPlayers,
  buildTeamBrief,
  demoMetricsOf,
  matchLiveMetrics,
  premadeToneOf,
  rankBadgeOf,
  resolveChampionInfo,
  resolvePlayerNote,
  scoreCapsuleText,
  scoutingQueueLabel,
  styleTagsOf,
  tierToneOf,
} from '@/lib/scouting'
import type {
  PlayerNote,
  PlayerSnapshot,
  RankedStats,
  ScoutedPlayer,
  ScoutingSnapshot,
} from '@/types/ipc'

const championOf = (championId: number) => resolveChampionInfo(championId, [])

function demoPlayer(name: string): ScoutedPlayer {
  const found = [...DEMO_SCOUTING.blueTeam, ...DEMO_SCOUTING.redTeam].find(
    (player) => player.summonerName === name,
  )
  if (!found) throw new Error(`示例数据缺少玩家 ${name}`)
  return found
}

function makeRanked(overrides: Partial<RankedStats['queueMap'][number]>): RankedStats {
  return {
    queueMap: [
      {
        queueType: 'RANKED_SOLO_5x5',
        tier: 'EMERALD',
        division: 'II',
        leaguePoints: 54,
        wins: 9,
        losses: 5,
        ...overrides,
      },
    ],
  }
}

describe('resolveChampionInfo', () => {
  it('优先使用后端英雄表，否则退回内置兜底表', () => {
    expect(
      resolveChampionInfo(103, [{ id: 103, alias: 'Ahri', name: '九尾妖狐' }]),
    ).toEqual({ alias: 'Ahri', name: '九尾妖狐' })
    expect(resolveChampionInfo(103, [])).toEqual({ alias: 'Ahri', name: '阿狸' })
  })

  it('未知英雄返回占位名称与空别名', () => {
    expect(resolveChampionInfo(9999, [])).toEqual({ alias: '', name: '英雄 #9999' })
  })
})

describe('rankBadgeOf', () => {
  it('单双排优先，其次灵活组排，未定级返回占位', () => {
    const solo = makeRanked({})
    const both: RankedStats = {
      queueMap: [
        ...solo.queueMap,
        { ...makeRanked({ tier: 'DIAMOND', division: 'I' }).queueMap[0]!, queueType: 'RANKED_FLEX_SR' },
      ],
    }
    const soloBadge = rankBadgeOf(both)
    expect(soloBadge.tier).toBe('emerald')
    expect(soloBadge.short).toBe('翡翠 Ⅱ')
    expect(soloBadge.emblem).toMatch(/emerald\.png$/)
    expect(soloBadge.emblemFallback).toMatch(/emerald\.svg$/)

    const flexOnly: RankedStats = {
      queueMap: [
        { ...solo.queueMap[0]!, tier: 'UNRANKED', division: null },
        { ...solo.queueMap[0]!, queueType: 'RANKED_FLEX_SR', tier: 'DIAMOND', division: 'I' },
      ],
    }
    expect(rankBadgeOf(flexOnly).short).toBe('钻石 Ⅰ')
    expect(rankBadgeOf(null)).toEqual({ tier: '', short: '未定级', emblem: '', emblemFallback: '' })
  })
})

describe('tierToneOf / scoreCapsuleText', () => {
  it('上等马/中等马/下等马/样本不足对应不同色调', () => {
    expect(tierToneOf('上等马')).toBe('upper')
    expect(tierToneOf('中等马')).toBe('middle')
    expect(tierToneOf('下等马')).toBe('lower')
    expect(tierToneOf('样本不足')).toBe('unknown')
    expect(tierToneOf('')).toBe('unknown')
  })

  it('评分胶囊展示 `78 · 上等马`，样本不足时不显示 0 分', () => {
    expect(scoreCapsuleText({ score: 78, tierLabel: '上等马' })).toBe('78 · 上等马')
    expect(scoreCapsuleText({ score: 0, tierLabel: '样本不足' })).toBe('样本不足')
    expect(scoreCapsuleText({ score: 0, tierLabel: '' })).toBe('样本不足')
  })
})

describe('styleTagsOf', () => {
  it('把后端标签翻译为中文短标签，绝活可携带英雄名', () => {
    const tags = styleTagsOf(
      {
        tags: [
          { kind: 'hot_streak' },
          { kind: 'losing_streak' },
          { kind: 'one_trick', championId: 103 },
          { kind: 'aggressive' },
          { kind: 'steady' },
        ],
      },
      (id) => (id === 103 ? '阿狸' : null),
    )
    expect(tags.map((tag) => tag.label)).toEqual(['连胜中', '连败中', '绝活·阿狸', '激进', '稳健'])
  })

  it('缺少解析器时绝活只显示基础文案，空分析返回空数组', () => {
    expect(styleTagsOf({ tags: [{ kind: 'one_trick', championId: 103 }] })[0]?.label).toBe('绝活')
    expect(styleTagsOf(null)).toEqual([])
  })
})

describe('premadeToneOf', () => {
  it('A/B/C 映射到不同色板序号并循环', () => {
    expect(premadeToneOf('A')).toBe(0)
    expect(premadeToneOf('b')).toBe(1)
    expect(premadeToneOf('C')).toBe(2)
    expect(premadeToneOf('E')).toBe(0)
    expect(premadeToneOf(null)).toBe(0)
  })
})

describe('resolvePlayerNote', () => {
  it('无备注或空白备注返回空视图', () => {
    expect(resolvePlayerNote({ puuid: 'p', note: null }).note).toBeNull()
    expect(
      resolvePlayerNote({ puuid: 'p', note: { puuid: 'p', tag: ' ', note: '', updatedAt: 1 } }).note,
    ).toBeNull()
  })

  it('避坑备注渲染红色预警条文案', () => {
    const view = resolvePlayerNote(demoPlayer('暗裔剑魔'))
    expect(view.tone).toBe('danger')
    expect(view.text).toBe('避坑：上次一级送一血挂机')
    expect(view.alertText).toBe('⚠ 避坑：上次一级送一血挂机')
  })

  it('本地备注库优先于快照备注，并按标签情绪区分预警条', () => {
    const positive: PlayerNote = { puuid: 'p', tag: '大腿', note: '野区节奏好', updatedAt: 10 }
    const overridden = resolvePlayerNote(demoPlayer('暗裔剑魔'), () => positive)
    expect(overridden.note).toEqual(positive)
    expect(overridden.tone).toBe('positive')
    expect(overridden.alertText).toBe('★ 大腿：野区节奏好')

    const neutral = resolvePlayerNote({
      puuid: 'x',
      note: { puuid: 'x', tag: '代练', note: '', updatedAt: 1 },
    })
    expect(neutral.tone).toBe('neutral')
    expect(neutral.alertText).toBe('ℹ 代练')
  })

  it('标签为空时按正文关键词判断，避免误伤正常备注', () => {
    const blankTag = resolvePlayerNote({
      puuid: 'x',
      note: { puuid: 'x', tag: '', note: '演员挂机', updatedAt: 1 },
    })
    expect(blankTag.tone).toBe('danger')
    const positiveBody = resolvePlayerNote({
      puuid: 'x',
      note: { puuid: 'x', tag: '大腿', note: '从不坑', updatedAt: 1 },
    })
    expect(positiveBody.tone).toBe('positive')
  })
})

describe('matchLiveMetrics', () => {
  const livePlayers: PlayerSnapshot[] = [
    {
      side: 'blue',
      summonerName: 'Akari',
      championName: 'Ahri',
      kills: 3,
      deaths: 1,
      assists: 5,
      creepScore: 142,
      wardScore: 8,
      isDead: false,
      respawnsInSecs: null,
      kda: 8,
    },
  ]

  it('按同侧 + 去掉 #标签后的名字匹配局内数据', () => {
    const ahri = demoPlayer('Akari_Sora')
    const metrics = matchLiveMetrics({ ...ahri, summonerName: 'Akari#12345' }, livePlayers)
    expect(metrics).toEqual({
      kills: 3,
      deaths: 1,
      assists: 5,
      kda: 8,
      creepScore: 142,
      wardScore: 8,
      isDead: false,
      respawnsInSecs: null,
    })
  })

  it('阵营不符或没有局内快照时返回 null', () => {
    const ahri = demoPlayer('Akari_Sora')
    expect(matchLiveMetrics(ahri, null)).toBeNull()
    expect(matchLiveMetrics({ ...ahri, side: 'red' }, livePlayers)).toBeNull()
    expect(matchLiveMetrics({ ...ahri, summonerName: '陌生人' }, livePlayers)).toBeNull()
  })
})

describe('buildBoardPlayers', () => {
  const snapshot: ScoutingSnapshot = {
    ...DEMO_SCOUTING,
    blueTeam: [demoPlayer('Akari_Sora'), demoPlayer('暗裔剑魔')],
    redTeam: [demoPlayer('暗黑元首')],
  }

  const livePlayers: PlayerSnapshot[] = [
    {
      side: 'blue',
      summonerName: 'Akari',
      championName: 'Ahri',
      kills: 4,
      deaths: 1,
      assists: 6,
      creepScore: 150,
      wardScore: 9,
      isDead: false,
      respawnsInSecs: null,
      kda: 10,
    },
    {
      side: 'red',
      summonerName: '暗黑元首',
      championName: 'Syndra',
      kills: 2,
      deaths: 2,
      assists: 3,
      creepScore: 132,
      wardScore: 7,
      isDead: true,
      respawnsInSecs: 12,
      kda: 2.5,
    },
  ]

  it('合并选人情报、局内 KDA、开黑分组、标签与本地备注', () => {
    const customNote: PlayerNote = {
      puuid: 'demo-puuid-0001-aaaa-aaaa-000000000001',
      tag: '大腿',
      note: '其实会玩',
      updatedAt: 99,
    }
    const board = buildBoardPlayers(snapshot, {
      championOf,
      livePlayers,
      noteOf: (puuid) => (puuid === customNote.puuid ? customNote : null),
    })

    const ahri = board.blue[0]
    expect(ahri?.championAlias).toBe('Ahri')
    expect(ahri?.championName).toBe('阿狸')
    expect(ahri?.rankShort).toBe('翡翠 Ⅱ')
    expect(ahri?.rankTier).toBe('emerald')
    expect(ahri?.winRateText).toBe('64.3%')
    expect(ahri?.scoreText).toBe('86 · 上等马')
    expect(ahri?.tierTone).toBe('upper')
    expect(ahri?.premadeGroup).toBe('A')
    expect(ahri?.premadeTone).toBe(0)
    expect(ahri?.styleTags.map((tag) => tag.label)).toEqual(['连胜中', '绝活·阿狸'])
    expect(ahri?.recentResults).toHaveLength(5)
    expect(ahri?.live?.kills).toBe(4)
    expect(ahri?.kills).toBe(4)
    expect(ahri?.creepScore).toBe(150)
    expect(ahri?.kda).toBe(10)
    expect(ahri?.isSelf).toBe(true)

    const aatrox = board.blue[1]
    expect(aatrox?.noteView.note).toEqual(customNote)
    expect(aatrox?.noteView.tone).toBe('positive')
    expect(aatrox?.noteView.alertText).toBe('★ 大腿：其实会玩')

    const syndra = board.red[0]
    expect(syndra?.side).toBe('red')
    expect(syndra?.premadeGroup).toBe('B')
    expect(syndra?.premadeTone).toBe(1)
    expect(syndra?.styleTags.map((tag) => tag.label)).toEqual(['连胜中', '激进'])
    expect(syndra?.live?.isDead).toBe(true)
    expect(syndra?.live?.respawnsInSecs).toBe(12)
  })

  it('选人阶段没有局内快照时回退到近期 KDA，示例指标可覆盖', () => {
    const board = buildBoardPlayers(snapshot, { championOf })
    const ahri = board.blue[0]
    expect(ahri?.live).toBeNull()
    expect(ahri?.kills).toBe(0)
    expect(ahri?.kda).toBe(5.2)

    const preview = buildBoardPlayers(snapshot, { championOf, demoMetricsOf })
    expect(preview.blue[0]?.live?.kills).toBe(14)
    expect(preview.blue[0]?.kda).toBe(8.5)
  })
})

describe('buildTeamBrief', () => {
  it('输出单行队友简报，包含评级、标签、开黑分组与避坑标记', () => {
    const brief = buildTeamBrief(DEMO_SCOUTING, championOf)
    expect(brief).not.toContain('\n')
    expect(brief).toContain('[选人情报] 我方：')
    expect(brief).toContain('亚托克斯44分下等马(连败/避坑)')
    expect(brief).toContain('阿狸86分上等马(连胜/绝活/A组)')
    expect(brief).toContain('敌方重点：辛德拉82分上等马(连胜/激进/B组)')
    expect(brief).toContain('佛耶戈64分中等马(绝活/B组)')
  })

  it('自己处于红色方时交换我方与敌方', () => {
    const brief = buildTeamBrief({ ...DEMO_SCOUTING, selfSide: 'red' }, championOf)
    expect(brief).toMatch(/我方：贾克斯38分下等马/)
    expect(brief).toContain('敌方重点：阿狸86分上等马(连胜/绝活/A组)')
  })

  it('本地备注库的大腿标记会写进简报，空快照返回空串', () => {
    const brief = buildTeamBrief(DEMO_SCOUTING, championOf, (puuid) =>
      puuid === 'demo-puuid-0004-aaaa-aaaa-000000000004'
        ? { puuid, tag: '大腿', note: '稳定carry', updatedAt: 1 }
        : null,
    )
    expect(brief).toContain('卢锡安76分上等马(激进/大腿)')
    const empty: ScoutingSnapshot = {
      stage: 'idle',
      queueId: 0,
      gameMode: '',
      selfSide: 'blue',
      blueTeam: [],
      redTeam: [],
      computedInMs: 0,
    }
    expect(buildTeamBrief(empty, championOf)).toBe('')
  })
})

describe('DEMO_SCOUTING 示例情报', () => {
  it('双方各 5 人，含开黑分组 A/B、三档评级、标签与避坑备注', () => {
    expect(DEMO_SCOUTING.blueTeam).toHaveLength(5)
    expect(DEMO_SCOUTING.redTeam).toHaveLength(5)
    const players = [...DEMO_SCOUTING.blueTeam, ...DEMO_SCOUTING.redTeam]
    expect(players.some((player) => player.premadeGroup === 'A')).toBe(true)
    expect(players.some((player) => player.premadeGroup === 'B')).toBe(true)
    const tiers = new Set(players.map((player) => player.tierLabel))
    expect(tiers).toEqual(new Set(['上等马', '中等马', '下等马']))
    const kinds = new Set(players.flatMap((player) => player.analysis.tags.map((tag) => tag.kind)))
    for (const kind of ['hot_streak', 'losing_streak', 'one_trick', 'aggressive', 'steady']) {
      expect(kinds.has(kind as never)).toBe(true)
    }
    const dangerous = players.filter((player) => resolvePlayerNote(player).tone === 'danger')
    expect(dangerous).toHaveLength(1)
    expect(dangerous[0]?.note?.tag).toBe('避坑')
  })

  it('示例局内指标可按英雄别名取出', () => {
    expect(demoMetricsOf('blue', 'Ahri')).toMatchObject({ kills: 14, deaths: 2, assists: 11 })
    expect(demoMetricsOf('red', 'Syndra')).toMatchObject({ kda: 3.6 })
    expect(demoMetricsOf('blue', 'Unknown')).toBeNull()
  })
})

describe('scoutingQueueLabel', () => {
  it('常见队列映射为中文，未知队列退回 gameMode', () => {
    expect(scoutingQueueLabel(420, 'CLASSIC')).toBe('单双排位')
    expect(scoutingQueueLabel(450, 'ARAM')).toBe('极地大乱斗')
    expect(scoutingQueueLabel(9999, 'CLASSIC')).toBe('经典模式')
    expect(scoutingQueueLabel(9999, 'ARAM')).toBe('极地大乱斗')
    expect(scoutingQueueLabel(9999, 'URF')).toBe('URF')
    expect(scoutingQueueLabel(9999, '')).toBe('未知模式')
  })
})
