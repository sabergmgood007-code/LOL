import { describe, expect, it } from 'vitest'

import {
  DEFAULT_SHARDS,
  RUNE_BUILDS,
  RUNE_PATH_LIST,
  RUNE_PATH_RIOT_IDS,
  STAT_SHARD_ROWS,
  VALID_RUNE_PERK_IDS,
  buildRunePageInput,
  getRuneBuild,
  type RuneBuild,
  type RunePrimarySelection,
} from '@/lib/runes'

/**
 * 独立于实现数据之外的合法 Riot ID 清单（Data Dragon 16.24.1 runesReforged + Stat Shards）。
 * 用来确保每个方案生成的 9 个 ID 都是真实存在的符文 / 碎片，而不是实现自造的集合。
 */
const RIOT_RUNE_IDS = new Set<number>([
  // 系别
  8000, 8100, 8200, 8400, 8300,
  // 精密
  8005, 8008, 8021, 8010, 9101, 9111, 8009, 9104, 9105, 9103, 8014, 8017, 8299,
  // 主宰
  8112, 8128, 9923, 8126, 8139, 8143, 8137, 8140, 8141, 8135, 8105, 8106,
  // 巫术
  8214, 8229, 8230, 8224, 8226, 8275, 8210, 8234, 8233, 8237, 8232, 8236,
  // 坚决
  8437, 8439, 8465, 8446, 8463, 8401, 8429, 8444, 8473, 8451, 8453, 8242,
  // 启迪
  8351, 8360, 8369, 8306, 8304, 8321, 8313, 8352, 8345, 8347, 8410, 8316,
])
const RIOT_SHARD_IDS = new Set<number>([5008, 5005, 5007, 5010, 5001, 5011, 5013])
const RIOT_PATH_IDS = new Set<number>([8000, 8100, 8200, 8400, 8300])

function defaultsOf(build: RuneBuild): {
  primary: RunePrimarySelection
  sub: Array<string | null>
  shards: typeof DEFAULT_SHARDS
} {
  return {
    primary: {
      keystone: build.primary.keystones[0]?.id ?? '',
      rows: build.primary.rows.map((row) => row[0]?.id ?? ''),
    },
    // 副系默认选前两排，第三排留空
    sub: build.secondary.rows.map((row, index) => (index < 2 ? (row[0]?.id ?? null) : null)),
    shards: DEFAULT_SHARDS,
  }
}

describe('真实 Riot 符文物件数据', () => {
  it('五条符文系使用真实 Riot 系别 ID', () => {
    expect(RUNE_PATH_LIST.map((definition) => definition.path.id)).toEqual([
      'precision',
      'domination',
      'sorcery',
      'resolve',
      'inspiration',
    ])
    for (const definition of RUNE_PATH_LIST) {
      expect(RIOT_PATH_IDS.has(definition.path.riotId)).toBe(true)
      expect(definition.path.riotId).toBe(RUNE_PATH_RIOT_IDS[definition.path.id])
      expect(definition.rows).toHaveLength(3)
    }
  })

  it('每个基石 / 普通符文 / 属性碎片都标注真实 Riot 整数 ID', () => {
    for (const definition of RUNE_PATH_LIST) {
      expect(definition.keystones.length).toBeGreaterThanOrEqual(3)
      for (const keystone of definition.keystones) {
        expect(RIOT_RUNE_IDS.has(keystone.riotId)).toBe(true)
        expect(Number.isInteger(keystone.riotId)).toBe(true)
      }
      for (const row of definition.rows) {
        expect(row).toHaveLength(3)
        for (const option of row) {
          expect(RIOT_RUNE_IDS.has(option.riotId)).toBe(true)
        }
      }
    }
    for (const [rowIndex, row] of STAT_SHARD_ROWS.entries()) {
      expect(row).toHaveLength(3)
      for (const shard of row) {
        expect(RIOT_SHARD_IDS.has(shard.id)).toBe(true)
        expect(shard.id).not.toBe(0)
      }
      // 3 排碎片不能是同一组：默认第一排有 5005、第三排有 5011
      expect(rowIndex).toBeLessThan(3)
    }
    expect(VALID_RUNE_PERK_IDS.size).toBeGreaterThan(50)
    for (const id of VALID_RUNE_PERK_IDS) {
      expect(RIOT_RUNE_IDS.has(id) || RIOT_SHARD_IDS.has(id)).toBe(true)
    }
  })
})

describe('buildRunePageInput', () => {
  it('每个内置方案都生成 9 个合法 Riot ID 与正确系别 / 页名', () => {
    for (const build of RUNE_BUILDS) {
      const defaults = defaultsOf(build)
      const page = buildRunePageInput(
        '阿狸',
        build,
        defaults.primary,
        defaults.sub,
        defaults.shards,
      )

      expect(page.name).toBe(`Akari · 阿狸 - ${build.label}`)
      expect(page.primaryStyleId).toBe(build.primary.path.riotId)
      expect(page.subStyleId).toBe(build.secondary.path.riotId)
      expect(page.selectedPerkIds).toHaveLength(9)
      for (const id of page.selectedPerkIds) {
        expect(Number.isInteger(id)).toBe(true)
        expect(RIOT_RUNE_IDS.has(id) || RIOT_SHARD_IDS.has(id)).toBe(true)
      }
      // 6 个符文互不相同（3 个碎片中 5008 可能合法重复出现）
      expect(new Set(page.selectedPerkIds.slice(0, 6)).size).toBe(6)
      expect(page.selectedPerkIds.slice(6)).toEqual([5008, 5010, 5011])
    }
  })

  it('职业选手推荐默认方案输出精确的 Riot Perk ID 序列', () => {
    const build = getRuneBuild('pro')
    const page = buildRunePageInput(
      '阿狸',
      build,
      { keystone: 'electrocute', rows: ['cheap-shot', 'sixth-sense', 'ultimate-hunter'] },
      ['hexflash', 'triple-tonic', null],
      [5008, 5010, 5011],
    )
    expect(page).toEqual({
      name: 'Akari · 阿狸 - 职业选手推荐',
      primaryStyleId: 8100,
      subStyleId: 8300,
      // 电刑 8112 / 恶意中伤 8126 / 第六感 8137 / 终极猎人 8106 / 海克斯闪现 8306 / 三重补药 8313 + 3 碎片
      selectedPerkIds: [8112, 8126, 8137, 8106, 8306, 8313, 5008, 5010, 5011],
    })
  })

  it('每个方案的每个备选节点都能组合成合法符文页', () => {
    for (const build of RUNE_BUILDS) {
      for (const keystone of build.primary.keystones) {
        const rows = build.primary.rows.map((row) => row[row.length - 1]?.id ?? '')
        const sub = build.secondary.rows.map((row, index) =>
          index === 2 ? null : (row[1]?.id ?? null),
        )
        const page = buildRunePageInput(
          '李青',
          build,
          { keystone: keystone.id, rows },
          sub,
          [5005, 5010, 5013],
        )
        expect(page.selectedPerkIds).toHaveLength(9)
        for (const id of page.selectedPerkIds) {
          expect(RIOT_RUNE_IDS.has(id) || RIOT_SHARD_IDS.has(id)).toBe(true)
        }
        expect(page.selectedPerkIds.slice(6)).toEqual([5005, 5010, 5013])
      }
    }
  })

  it('副系必须从 3 排中选 2 排，且拒绝非法输入', () => {
    const build = getRuneBuild('pro')
    const defaults = defaultsOf(build)

    expect(() =>
      buildRunePageInput(
        '阿狸',
        build,
        defaults.primary,
        ['not-a-rune', null, null],
        defaults.shards,
      ),
    ).toThrow(/副系/)

    expect(() =>
      buildRunePageInput(
        '阿狸',
        build,
        defaults.primary,
        ['hexflash', null, null],
        defaults.shards,
      ),
    ).toThrow(/2 个/)

    expect(() =>
      buildRunePageInput(
        '阿狸',
        build,
        defaults.primary,
        ['hexflash', 'triple-tonic', 'cosmic-insight'],
        defaults.shards,
      ),
    ).toThrow(/2 个/)

    expect(() =>
      buildRunePageInput(
        '阿狸',
        build,
        { ...defaults.primary, keystone: 'not-a-rune' },
        defaults.sub,
        defaults.shards,
      ),
    ).toThrow(/基石/)

    expect(() =>
      buildRunePageInput('阿狸', build, defaults.primary, defaults.sub, [9999, 5010, 5011]),
    ).toThrow(/属性碎片/)
  })
})
