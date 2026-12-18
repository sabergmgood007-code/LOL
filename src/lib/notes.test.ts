import { describe, expect, it } from 'vitest'

import {
  filterNotes,
  formatNoteAlert,
  indexNotes,
  normalizeNotes,
  noteSentiment,
  shortPuuid,
  sortNotesDesc,
} from '@/lib/notes'
import type { PlayerNote } from '@/types/ipc'

function makeNote(overrides: Partial<PlayerNote> = {}): PlayerNote {
  return {
    puuid: 'puuid-0001',
    tag: '避坑',
    note: '上次一级送一血挂机',
    updatedAt: 1_700_000_000_000,
    ...overrides,
  }
}

describe('noteSentiment', () => {
  it.each(['避坑', '演员/挂机', '消极玩家', '大坑', '黑名单', '摆烂', '送人头'])(
    '负面标签 %s 判为 danger',
    (tag) => {
      expect(noteSentiment(tag)).toBe('danger')
    },
  )

  it.each(['大腿', '高手', '绝活哥', '开黑好友', 'carry', 'C位', 'C', '稳定carry'])(
    '正面标签 %s 判为 positive',
    (tag) => {
      expect(noteSentiment(tag)).toBe('positive')
    },
  )

  it.each(['', '   ', '普通', '代练', 'ADC', 'toxic'])('其他标签 %s 判为 neutral', (tag) => {
    expect(noteSentiment(tag)).toBe('neutral')
  })

  it('同时包含负面与正面时优先判为 danger', () => {
    expect(noteSentiment('坑C')).toBe('danger')
    expect(noteSentiment('挂机演员')).toBe('danger')
  })
})

describe('formatNoteAlert', () => {
  it('同时有标签和备注时用中文冒号拼接', () => {
    expect(formatNoteAlert({ tag: '避坑', note: '上次一级送一血挂机' })).toBe(
      '避坑：上次一级送一血挂机',
    )
  })

  it('缺一侧时只展示存在的内容', () => {
    expect(formatNoteAlert({ tag: '大腿', note: '  ' })).toBe('大腿')
    expect(formatNoteAlert({ tag: '', note: '会开团' })).toBe('会开团')
    expect(formatNoteAlert({ tag: '', note: '' })).toBe('已标记')
  })
})

describe('shortPuuid', () => {
  it('长 PUUID 保留前 8 位与后 4 位', () => {
    expect(shortPuuid('12345678-1234-5678-9abc-def012345678')).toBe('12345678…5678')
  })

  it('短串原样返回，空串给占位符', () => {
    expect(shortPuuid('demo-blue')).toBe('demo-blue')
    expect(shortPuuid('')).toBe('—')
    expect(shortPuuid('   ')).toBe('—')
  })
})

describe('normalizeNotes / sortNotesDesc / indexNotes', () => {
  it('过滤非法条目并按 updatedAt 降序排列', () => {
    const normalized = normalizeNotes([
      { puuid: 'b', tag: '中等马', note: '', updatedAt: 100 },
      null,
      { puuid: '', tag: '空', note: '', updatedAt: 300 },
      { puuid: 'a', tag: 123, note: '旧数据', updatedAt: 200 },
      { puuid: 'c', tag: '新', note: '最新', updatedAt: 400 },
    ])
    expect(normalized.map((note) => note.puuid)).toEqual(['c', 'a', 'b'])
    expect(normalized[1]).toEqual({ puuid: 'a', tag: '', note: '旧数据', updatedAt: 200 })
  })

  it('非数组输入返回空列表', () => {
    expect(normalizeNotes(null)).toEqual([])
    expect(normalizeNotes({})).toEqual([])
  })

  it('排序不修改原数组，并能建立 PUUID 索引', () => {
    const source = [makeNote({ puuid: 'a', updatedAt: 1 }), makeNote({ puuid: 'b', updatedAt: 2 })]
    const sorted = sortNotesDesc(source)
    expect(sorted.map((note) => note.puuid)).toEqual(['b', 'a'])
    expect(source.map((note) => note.puuid)).toEqual(['a', 'b'])
    const indexed = indexNotes(sorted)
    expect(indexed.b?.updatedAt).toBe(2)
    expect(indexed.missing).toBeUndefined()
  })
})

describe('filterNotes', () => {
  const notes = [
    makeNote({ puuid: 'aaa-111', tag: '避坑', note: '一级送一血挂机' }),
    makeNote({ puuid: 'bbb-222', tag: '大腿', note: '野区节奏好' }),
    makeNote({ puuid: 'ccc-333', tag: '开黑好友', note: '周末一起排' }),
  ]

  it('空查询返回全部', () => {
    expect(filterNotes(notes, '  ')).toHaveLength(3)
  })

  it('可按标签、备注与 PUUID 搜索且忽略大小写', () => {
    expect(filterNotes(notes, '避坑').map((note) => note.puuid)).toEqual(['aaa-111'])
    expect(filterNotes(notes, '节奏').map((note) => note.puuid)).toEqual(['bbb-222'])
    expect(filterNotes(notes, 'CCC').map((note) => note.puuid)).toEqual(['ccc-333'])
  })
})
