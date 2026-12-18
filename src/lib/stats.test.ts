import { describe, expect, it } from 'vitest'

import {
  buildEarlyPower,
  clamp,
  clampOpacity,
  computeLaneWinProb,
  filterMatches,
  formatClock,
  formatDuration,
  formatInteger,
  formatPercent,
  formatSigned,
  kdaRatio,
  summarizeMatches,
  winRatePercent,
  type MatchFilterable,
} from '@/lib/stats'

describe('clamp / clampOpacity', () => {
  it('把数值限制在区间内', () => {
    expect(clamp(5, 0, 10)).toBe(5)
    expect(clamp(-1, 0, 10)).toBe(0)
    expect(clamp(99, 0, 10)).toBe(10)
    expect(clamp(Number.NaN, 3, 10)).toBe(3)
  })

  it('UI 透明度只接受 70..100，非法值退回 100', () => {
    expect(clampOpacity(85)).toBe(85)
    expect(clampOpacity(0)).toBe(70)
    expect(clampOpacity(255)).toBe(100)
    expect(clampOpacity(79.6)).toBe(80)
    expect(clampOpacity(Number.NaN)).toBe(100)
  })
})

describe('winRatePercent / formatPercent', () => {
  it('按场次计算胜率并保留 1 位小数', () => {
    expect(winRatePercent(3, 4)).toBe(42.9)
    expect(winRatePercent(2, 0)).toBe(100)
    expect(winRatePercent(0, 3)).toBe(0)
  })

  it('没有场次或非法场次返回 null', () => {
    expect(winRatePercent(0, 0)).toBeNull()
    expect(winRatePercent(-1, 0)).toBeNull()
    expect(winRatePercent(Number.NaN, 3)).toBeNull()
  })

  it('格式化百分比，缺失值显示 --', () => {
    expect(formatPercent(58.6)).toBe('58.6%')
    expect(formatPercent(70, 0)).toBe('70%')
    expect(formatPercent(null)).toBe('--')
    expect(formatPercent(undefined, 2)).toBe('--')
  })
})

describe('kdaRatio', () => {
  it('按 (击杀 + 助攻) / max(死亡, 1) 计算', () => {
    expect(kdaRatio(12, 2, 9)).toBe(10.5)
    expect(kdaRatio(5, 0, 5)).toBe(10)
    expect(kdaRatio(0, 0, 0)).toBe(0)
  })
})

describe('formatDuration', () => {
  it('把秒数格式化为分:秒', () => {
    expect(formatDuration(0)).toBe('0:00')
    expect(formatDuration(135)).toBe('2:15')
    expect(formatDuration(1815)).toBe('30:15')
    expect(formatDuration(3599)).toBe('59:59')
  })

  it('超过一小时带小时段', () => {
    expect(formatDuration(3600)).toBe('1:00:00')
    expect(formatDuration(3725)).toBe('1:02:05')
  })

  it('负数、小数与非法值做兜底', () => {
    expect(formatDuration(-10)).toBe('0:00')
    expect(formatDuration(59.9)).toBe('0:59')
    expect(formatDuration(Number.NaN)).toBe('0:00')
  })
})

describe('formatClock', () => {
  it('始终补齐两位分钟与秒', () => {
    expect(formatClock(135)).toBe('02:15')
    expect(formatClock(0)).toBe('00:00')
    expect(formatClock(59)).toBe('00:59')
    expect(formatClock(300)).toBe('05:00')
    expect(formatClock(6000)).toBe('100:00')
  })

  it('负数与非法值兜底为 00:00', () => {
    expect(formatClock(-5)).toBe('00:00')
    expect(formatClock(Number.NaN)).toBe('00:00')
  })
})

describe('formatInteger / formatSigned', () => {
  it('整数带千分位', () => {
    expect(formatInteger(16200)).toBe('16,200')
    expect(formatInteger(0)).toBe('0')
    expect(formatInteger(Number.NaN)).toBe('0')
  })

  it('差值带正负号', () => {
    expect(formatSigned(1460)).toBe('+1,460')
    expect(formatSigned(-610)).toBe('-610')
    expect(formatSigned(0)).toBe('0')
    expect(formatSigned(Number.NaN)).toBe('0')
  })
})

describe('computeLaneWinProb', () => {
  const strong = { kills: 14, deaths: 2, assists: 11, creepScore: 224, kda: 8.5 }
  const weak = { kills: 5, deaths: 8, assists: 5, creepScore: 150, kda: 1.25 }

  it('双方数据相同或接近时接近 50%', () => {
    expect(computeLaneWinProb(strong, strong)).toBe(50)
  })

  it('优势方概率高于 50，劣势方低于 50，且对称', () => {
    const blue = computeLaneWinProb(strong, weak)
    const red = computeLaneWinProb(weak, strong)
    expect(blue).toBeGreaterThan(50)
    expect(red).toBeLessThan(50)
    expect(blue + red).toBe(100)
  })

  it('极端数据也限制在 35..65 之间', () => {
    const monster = { kills: 40, deaths: 0, assists: 30, creepScore: 500, kda: 70 }
    const minion = { kills: 0, deaths: 20, assists: 0, creepScore: 10, kda: 0 }
    expect(computeLaneWinProb(monster, minion)).toBe(65)
    expect(computeLaneWinProb(minion, monster)).toBe(35)
  })
})

describe('buildEarlyPower', () => {
  const blue = { kills: 14, deaths: 2, assists: 11, creepScore: 224, kda: 8.5 }
  const red = { kills: 12, deaths: 4, assists: 9, creepScore: 218, kda: 3.6 }

  it('长度与刻度一致且数值非负', () => {
    const result = buildEarlyPower(blue, red)
    expect(result.labels).toEqual(['02:00', '03:30', '05:00', '06:30', '08:00'])
    expect(result.blue).toHaveLength(result.labels.length)
    expect(result.red).toHaveLength(result.labels.length)
    expect(result.blue.every((value) => value >= 0)).toBe(true)
    expect(result.red.every((value) => value >= 0)).toBe(true)
  })

  it('同一输入结果确定可复现', () => {
    expect(buildEarlyPower(blue, red)).toEqual(buildEarlyPower(blue, red))
  })

  it('整体趋势随时间增长', () => {
    const result = buildEarlyPower(blue, red)
    expect(result.blue.at(-1) ?? 0).toBeGreaterThan(result.blue[0] ?? 0)
    expect(result.red.at(-1) ?? 0).toBeGreaterThan(result.red[0] ?? 0)
  })

  it('兼容单刻度与空刻度', () => {
    expect(buildEarlyPower(blue, red, ['05:00']).blue).toHaveLength(1)
    expect(buildEarlyPower(blue, red, [])).toEqual({ labels: [], blue: [], red: [] })
  })
})

describe('filterMatches', () => {
  const matches: MatchFilterable[] = [
    {
      championAlias: 'Ahri',
      championName: '阿狸',
      summonerName: 'Akari_Sora',
      mode: 'solo',
      modeLabel: '排位单双',
      season: 'S15',
      outcome: 'win',
    },
    {
      championAlias: 'Lux',
      championName: '拉克丝',
      summonerName: 'Akari_Sora',
      mode: 'aram',
      modeLabel: '大乱斗',
      season: 'S15',
      outcome: 'loss',
    },
    {
      championAlias: 'Ezreal',
      championName: '伊泽瑞尔',
      summonerName: 'OtherPlayer',
      mode: 'flex',
      modeLabel: '组队灵活',
      season: 'S14',
      outcome: 'win',
    },
  ]

  it('空筛选条件返回全部', () => {
    expect(filterMatches(matches, { query: '  ', mode: null, season: null })).toHaveLength(3)
  })

  it('按模式过滤', () => {
    const result = filterMatches(matches, { query: '', mode: 'aram', season: null })
    expect(result.map((item) => item.championAlias)).toEqual(['Lux'])
  })

  it('按赛季过滤', () => {
    const result = filterMatches(matches, { query: '', mode: null, season: 'S14' })
    expect(result.map((item) => item.championAlias)).toEqual(['Ezreal'])
  })

  it('关键词大小写不敏感，可匹配中英文英雄名与召唤师名', () => {
    expect(
      filterMatches(matches, { query: 'AHRI', mode: null, season: null }).map((m) => m.championAlias),
    ).toEqual(['Ahri'])
    expect(
      filterMatches(matches, { query: '拉克丝', mode: null, season: null }).map((m) => m.mode),
    ).toEqual(['aram'])
    expect(
      filterMatches(matches, { query: 'otherplayer', mode: null, season: null }).map(
        (m) => m.season,
      ),
    ).toEqual(['S14'])
  })

  it('可匹配胜负关键词', () => {
    expect(filterMatches(matches, { query: '失败', mode: null, season: null })).toHaveLength(1)
    expect(filterMatches(matches, { query: '胜利', mode: null, season: null })).toHaveLength(2)
  })

  it('多个条件同时生效，无匹配返回空数组', () => {
    expect(filterMatches(matches, { query: '胜利', mode: 'aram', season: null })).toEqual([])
  })

  it('重开局可用「重开」关键词搜到，且不再按胜负关键词匹配', () => {
    const withRemake: MatchFilterable[] = [
      ...matches,
      {
        championAlias: 'Yasuo',
        championName: '亚索',
        summonerName: 'Akari_Sora',
        mode: 'solo',
        modeLabel: '单双排位赛',
        season: 'S15',
        outcome: 'win',
        remake: true,
      },
    ]
    expect(
      filterMatches(withRemake, { query: '重开', mode: null, season: null }).map(
        (item) => item.championAlias,
      ),
    ).toEqual(['Yasuo'])
    expect(
      filterMatches(withRemake, { query: '胜利', mode: null, season: null }).map(
        (item) => item.championAlias,
      ),
    ).toEqual(['Ahri', 'Ezreal'])
  })
})

describe('summarizeMatches', () => {
  it('统计胜负、胜率与平均 KDA', () => {
    const summary = summarizeMatches([
      { outcome: 'win', kda: { kills: 12, deaths: 2, assists: 9 } },
      { outcome: 'loss', kda: { kills: 6, deaths: 7, assists: 4 } },
      { outcome: 'win', kda: { kills: 9, deaths: 3, assists: 11 } },
    ])
    expect(summary.count).toBe(3)
    expect(summary.wins).toBe(2)
    expect(summary.losses).toBe(1)
    expect(summary.remakes).toBe(0)
    expect(summary.winRate).toBe(66.7)
    expect(summary.avgKda).toBe(6.2)
  })

  it('空列表返回 null 指标', () => {
    expect(summarizeMatches([])).toEqual({
      count: 0,
      wins: 0,
      losses: 0,
      remakes: 0,
      winRate: null,
      avgKda: null,
    })
  })

  it('死亡为 0 的场次不会出现除零', () => {
    const summary = summarizeMatches([{ outcome: 'win', kda: { kills: 5, deaths: 0, assists: 5 } }])
    expect(summary.avgKda).toBe(10)
  })

  it('重开局不计入胜率分子分母与平均 KDA', () => {
    const summary = summarizeMatches([
      { outcome: 'win', kda: { kills: 10, deaths: 2, assists: 10 } },
      { outcome: 'loss', kda: { kills: 2, deaths: 6, assists: 4 } },
      { outcome: 'win', remake: true, kda: { kills: 0, deaths: 1, assists: 0 } },
    ])
    expect(summary.count).toBe(2)
    expect(summary.wins).toBe(1)
    expect(summary.losses).toBe(1)
    expect(summary.remakes).toBe(1)
    expect(summary.winRate).toBe(50)
    expect(summary.avgKda).toBe(5.5)
  })

  it('全是重开局时胜率与平均 KDA 为 null', () => {
    const summary = summarizeMatches([
      { outcome: 'win', remake: true, kda: { kills: 0, deaths: 1, assists: 0 } },
      { outcome: 'loss', remake: true, kda: { kills: 1, deaths: 0, assists: 0 } },
    ])
    expect(summary).toEqual({
      count: 0,
      wins: 0,
      losses: 0,
      remakes: 2,
      winRate: null,
      avgKda: null,
    })
  })
})
