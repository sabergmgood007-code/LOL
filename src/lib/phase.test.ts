import { describe, expect, it } from 'vitest'

import {
  STAGES,
  isInGame,
  mascotLine,
  mascotMood,
  phaseLabel,
  rankLabel,
  stageOf,
  summonerDisplayName,
} from '@/lib/phase'
import type { CurrentSummoner, GameflowPhase } from '@/types/ipc'

function makeSummoner(overrides: Partial<CurrentSummoner> = {}): CurrentSummoner {
  return {
    puuid: 'puuid-test',
    gameName: null,
    tagLine: null,
    displayName: null,
    summonerId: null,
    accountId: null,
    summonerLevel: 1,
    profileIconId: 0,
    xpSinceLastLevel: null,
    xpUntilNextLevel: null,
    ...overrides,
  }
}

describe('STAGES', () => {
  it('按对局顺序给出 5 个环节', () => {
    expect(STAGES.map((stage) => stage.id)).toEqual([
      'idle',
      'queueing',
      'picking',
      'playing',
      'settling',
    ])
  })

  it('每个环节都有中文标签', () => {
    expect(STAGES.map((stage) => stage.label)).toEqual(['大厅', '匹配', '选人', '对局', '结算'])
  })
})

describe('stageOf', () => {
  it.each<[GameflowPhase, string]>([
    ['None', 'idle'],
    ['Lobby', 'idle'],
    ['Matchmaking', 'queueing'],
    ['ReadyCheck', 'queueing'],
    ['ChampSelect', 'picking'],
    ['GameStart', 'picking'],
    ['InProgress', 'playing'],
    ['Reconnect', 'playing'],
    ['WaitingForStats', 'settling'],
    ['PreEndOfGame', 'settling'],
    ['EndOfGame', 'settling'],
  ])('%s 归入 %s', (phase, expected) => {
    expect(stageOf(phase)).toBe(expected)
  })

  it('未知阶段（Riot 新增的）退回大厅', () => {
    expect(stageOf('SomeFuturePhase')).toBe('idle')
  })

  it('null 或空字符串退回大厅', () => {
    expect(stageOf(null)).toBe('idle')
    expect(stageOf('')).toBe('idle')
  })
})

describe('isInGame', () => {
  it.each<GameflowPhase>(['InProgress', 'Reconnect'])('%s 视为对局中', (phase) => {
    expect(isInGame(phase)).toBe(true)
  })

  it.each<GameflowPhase | null>([
    null,
    'None',
    'Lobby',
    'Matchmaking',
    'ReadyCheck',
    'ChampSelect',
    'GameStart',
    'WaitingForStats',
    'EndOfGame',
    'UnknownPhase',
    '',
  ])('%s 不视为对局中', (phase) => {
    expect(isInGame(phase)).toBe(false)
  })
})

describe('phaseLabel', () => {
  it.each<[GameflowPhase, string]>([
    ['None', '空闲'],
    ['Lobby', '在大厅'],
    ['Matchmaking', '匹配中'],
    ['ReadyCheck', '等待确认对局'],
    ['ChampSelect', '选人中'],
    ['GameStart', '即将进入对局'],
    ['InProgress', '对局进行中'],
    ['WaitingForStats', '等待战绩结算'],
    ['PreEndOfGame', '对局结束'],
    ['EndOfGame', '已返回大厅'],
    ['Reconnect', '重新连接中'],
  ])('%s 显示为「%s」', (phase, expected) => {
    expect(phaseLabel(phase)).toBe(expected)
  })

  it('尚未同步（null）时给出提示', () => {
    expect(phaseLabel(null)).toBe('尚未同步')
  })

  it('未知阶段原样透传', () => {
    expect(phaseLabel('NewRiotPhase')).toBe('NewRiotPhase')
  })
})

describe('mascotMood', () => {
  it('未连接客户端时一律犯困，即使阶段还停在旧的对局里', () => {
    expect(mascotMood('stopped', 'InProgress')).toBe('sleepy')
    expect(mascotMood('connecting', 'ChampSelect')).toBe('sleepy')
    expect(mascotMood('disconnected', 'InProgress')).toBe('sleepy')
  })

  it('已连接时随阶段切换表情', () => {
    expect(mascotMood('connected', null)).toBe('idle')
    expect(mascotMood('connected', 'Lobby')).toBe('idle')
    expect(mascotMood('connected', 'Matchmaking')).toBe('alert')
    expect(mascotMood('connected', 'ReadyCheck')).toBe('alert')
    expect(mascotMood('connected', 'ChampSelect')).toBe('focused')
    expect(mascotMood('connected', 'InProgress')).toBe('focused')
    expect(mascotMood('connected', 'Reconnect')).toBe('focused')
    expect(mascotMood('connected', 'WaitingForStats')).toBe('cheerful')
    expect(mascotMood('connected', 'EndOfGame')).toBe('cheerful')
  })

  it('已连接但阶段未知时退回 idle', () => {
    expect(mascotMood('connected', 'SomeFuturePhase')).toBe('idle')
  })
})

describe('mascotLine', () => {
  it('按连接状态给出台词', () => {
    expect(mascotLine('stopped', 'Lobby')).toContain('客户端')
    expect(mascotLine('connecting', 'Lobby')).toContain('握手')
    expect(mascotLine('disconnected', 'Lobby')).toContain('断开')
  })

  it('连接后按环节给出台词，不沿用连接状态的提示', () => {
    const lines = [
      mascotLine('connected', 'Matchmaking'),
      mascotLine('connected', 'ChampSelect'),
      mascotLine('connected', 'InProgress'),
      mascotLine('connected', 'WaitingForStats'),
      mascotLine('connected', 'Lobby'),
    ]
    expect(lines[0]).toContain('排队')
    expect(lines[1]).toContain('选人')
    expect(lines[2]).toContain('对局')
    expect(lines[3]).toContain('打完')
    expect(lines[4]).toContain('玩点什么')
  })

  it('未知阶段与 null 都使用大厅台词', () => {
    expect(mascotLine('connected', null)).toBe(mascotLine('connected', 'Lobby'))
    expect(mascotLine('connected', 'UnknownPhase')).toBe(mascotLine('connected', 'Lobby'))
  })
})

describe('summonerDisplayName', () => {
  it('优先展示 gameName#tagLine', () => {
    expect(summonerDisplayName(makeSummoner({ gameName: '峡谷旅人', tagLine: '12345' }))).toBe(
      '峡谷旅人#12345',
    )
  })

  it('去掉名字和标签两侧的空白', () => {
    expect(summonerDisplayName(makeSummoner({ gameName: '  峡谷旅人 ', tagLine: ' 12345 ' }))).toBe(
      '峡谷旅人#12345',
    )
  })

  it('没有 gameName 时退回 displayName', () => {
    expect(
      summonerDisplayName(
        makeSummoner({ gameName: null, tagLine: '12345', displayName: '老玩家' }),
      ),
    ).toBe('老玩家')
  })

  it('只有 displayName 时使用 displayName', () => {
    expect(summonerDisplayName(makeSummoner({ displayName: '老玩家' }))).toBe('老玩家')
  })

  it('只有 gameName 时直接使用 gameName，不拼 #', () => {
    expect(summonerDisplayName(makeSummoner({ gameName: '峡谷旅人', displayName: '老玩家' }))).toBe(
      '峡谷旅人',
    )
  })

  it('空白字符串不算有效名字', () => {
    expect(
      summonerDisplayName(makeSummoner({ gameName: '   ', tagLine: '123', displayName: '  ' })),
    ).toBe('未知召唤师')
  })

  it('所有名字字段都为空时给出占位文案', () => {
    expect(summonerDisplayName(makeSummoner())).toBe('未知召唤师')
  })
})

describe('rankLabel', () => {
  it('未定级（null）返回 null', () => {
    expect(rankLabel(null)).toBeNull()
  })

  it('UNRANKED 或空 tier 返回 null', () => {
    expect(rankLabel({ tier: 'UNRANKED', division: null, leaguePoints: 0 })).toBeNull()
    expect(rankLabel({ tier: '', division: null, leaguePoints: 0 })).toBeNull()
  })

  it('有段位和小段时同时显示罗马数字与胜点', () => {
    expect(rankLabel({ tier: 'EMERALD', division: 'II', leaguePoints: 37 })).toBe(
      '流光翡翠 Ⅱ · 37 胜点',
    )
  })

  it('大师及以上没有小段时只显示段位与胜点', () => {
    expect(rankLabel({ tier: 'MASTER', division: null, leaguePoints: 512 })).toBe(
      '超凡大师 · 512 胜点',
    )
    expect(rankLabel({ tier: 'CHALLENGER', division: '', leaguePoints: 1200 })).toBe(
      '最强王者 · 1200 胜点',
    )
  })

  it('0 胜点正常显示', () => {
    expect(rankLabel({ tier: 'GOLD', division: 'IV', leaguePoints: 0 })).toBe('荣耀黄金 Ⅳ · 0 胜点')
  })

  it('未知段位或小段原样透传', () => {
    expect(rankLabel({ tier: 'MYTHIC', division: 'VII', leaguePoints: 10 })).toBe(
      'MYTHIC VII · 10 胜点',
    )
  })
})
