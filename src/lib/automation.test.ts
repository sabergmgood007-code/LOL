import { describe, expect, it } from 'vitest'

import { CHAMPIONS, championByAlias, championById, searchChampions } from '@/lib/champions'
import {
  addPriorityId,
  movePriorityId,
  removePriorityId,
  sanitizePriorityIds,
} from '@/lib/priority'

describe('英雄优先队列工具函数（自动选人 / 自动禁用 / 大乱斗心愿单）', () => {
  it('sanitizePriorityIds 过滤非法值并去重保序', () => {
    expect(sanitizePriorityIds([103, 64, 'x', NaN, 103, -1, 0, 12.9, Infinity])).toEqual([
      103, 64, 12,
    ])
    expect(sanitizePriorityIds(undefined)).toEqual([])
    expect(sanitizePriorityIds('103')).toEqual([])
  })

  it('addPriorityId 追加到末尾且不重复', () => {
    expect(addPriorityId([103], 64)).toEqual([103, 64])
    expect(addPriorityId([103, 64], 103)).toEqual([103, 64])
    expect(addPriorityId([103], 0)).toEqual([103])
    expect(addPriorityId([103], 64.5)).toEqual([103])
    // 不修改入参
    const source = [103]
    addPriorityId(source, 64)
    expect(source).toEqual([103])
  })

  it('removePriorityId 移除指定英雄且不影响其他项', () => {
    expect(removePriorityId([103, 64, 81], 64)).toEqual([103, 81])
    expect(removePriorityId([103, 64], 999)).toEqual([103, 64])
    expect(removePriorityId([103, 64], 103)).toEqual([64])
  })

  it('movePriorityId 支持上移 / 下移并在边界保持不变', () => {
    const ids = [103, 64, 81]
    expect(movePriorityId(ids, 64, 'up')).toEqual([64, 103, 81])
    expect(movePriorityId(ids, 64, 'down')).toEqual([103, 81, 64])
    expect(movePriorityId(ids, 103, 'up')).toEqual([103, 64, 81])
    expect(movePriorityId(ids, 81, 'down')).toEqual([103, 64, 81])
    expect(movePriorityId(ids, 999, 'up')).toEqual([103, 64, 81])
    expect(ids).toEqual([103, 64, 81])
  })
})

describe('173 位真实英雄静态索引', () => {
  it('覆盖全部 Data Dragon 英雄且可中英文搜索', () => {
    expect(CHAMPIONS).toHaveLength(173)
    expect(new Set(CHAMPIONS.map((champion) => champion.id)).size).toBe(173)
    expect(championById(103)).toMatchObject({ alias: 'Ahri', name: '阿狸' })
    expect(championById(64)).toMatchObject({ alias: 'LeeSin', name: '盲僧' })
    expect(championByAlias('ahri')).toMatchObject({ id: 103, name: '阿狸' })
    expect(searchChampions('阿狸').map((champion) => champion.alias)).toContain('Ahri')
    expect(searchChampions('leesin').map((champion) => champion.id)).toContain(64)
    expect(searchChampions('劫').some((champion) => champion.alias === 'Zed')).toBe(true)
  })
})
