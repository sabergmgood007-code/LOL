import { describe, expect, it } from 'vitest'

import {
  buildCacheKey,
  buildPreviewChampionBuild,
  isPreviewBuild,
  normalizeAssignedPosition,
  positionLabel,
} from '@/lib/builds'
import { CHAMPIONS } from '@/lib/champions'
import { buildCustomRunePageInput } from '@/lib/runes'

function validateRuneOptions(build: ReturnType<typeof buildPreviewChampionBuild>): void {
  expect(build.runeOptions.length).toBeGreaterThanOrEqual(3)
  for (const option of build.runeOptions) {
    expect(option.selectedPerkIds).toHaveLength(9)
    const primaryPerks = option.selectedPerkIds.slice(0, 4)
    const secondaryPerks = option.selectedPerkIds.slice(4, 6)
    const shards = option.selectedPerkIds.slice(6, 9)
    const page = buildCustomRunePageInput(
      '测试',
      '预览示例',
      option.primaryStyleId,
      option.subStyleId,
      primaryPerks,
      secondaryPerks,
      shards,
    )
    expect(page.selectedPerkIds).toHaveLength(9)
  }
}

describe('英雄实时构筑展示辅助', () => {
  it('分路 / 选人原始分路归一化文案完整', () => {
    expect(positionLabel('TOP')).toBe('上单')
    expect(positionLabel('JUNGLE')).toBe('打野')
    expect(positionLabel('MID')).toBe('中单')
    expect(positionLabel('ADC')).toBe('下路')
    expect(positionLabel('SUPPORT')).toBe('辅助')
    expect(positionLabel('ARAM')).toBe('大乱斗')
    expect(positionLabel(null)).toBe('默认分路')
    expect(positionLabel('UNKNOWN')).toBe('UNKNOWN')

    expect(normalizeAssignedPosition('top')).toBe('TOP')
    expect(normalizeAssignedPosition('jungle')).toBe('JUNGLE')
    expect(normalizeAssignedPosition('middle')).toBe('MID')
    expect(normalizeAssignedPosition('mid')).toBe('MID')
    expect(normalizeAssignedPosition('bottom')).toBe('ADC')
    expect(normalizeAssignedPosition('utility')).toBe('SUPPORT')
    expect(normalizeAssignedPosition('support')).toBe('SUPPORT')
    expect(normalizeAssignedPosition('aram')).toBe('ARAM')
    expect(normalizeAssignedPosition('')).toBeNull()
    expect(normalizeAssignedPosition(null)).toBeNull()
    expect(normalizeAssignedPosition('not-a-role')).toBeNull()
  })

  it('缓存 key 按 championId + mode + position 归一，预览标识可判定', () => {
    expect(buildCacheKey(103, 'ranked', 'MID')).toBe('103:ranked:MID')
    expect(buildCacheKey(103, 'ranked', null)).toBe('103:ranked:AUTO')
    expect(buildCacheKey(103, 'aram', 'MID')).toBe('103:aram:ARAM')
    const preview = buildPreviewChampionBuild(103, 'ranked', 'MID')
    expect(isPreviewBuild(preview)).toBe(true)
    expect(isPreviewBuild(null)).toBe(false)
    expect(
      isPreviewBuild({
        ...preview,
        source: 'opgg-ranked',
      }),
    ).toBe(false)
  })
})

describe('浏览器预览构筑（非 Tauri 兜底）', () => {
  it('按英雄定位生成差异化符文 / 出装 / 技能加点', () => {
    const ahri = buildPreviewChampionBuild(103, 'ranked') // 法师
    const leeSin = buildPreviewChampionBuild(64, 'ranked') // 战士 / 打野
    const jinx = buildPreviewChampionBuild(222, 'ranked') // 射手
    const zed = buildPreviewChampionBuild(238, 'ranked') // 刺客
    const malphite = buildPreviewChampionBuild(54, 'ranked') // 坦克
    const soraka = buildPreviewChampionBuild(16, 'ranked') // 辅助

    // 默认分路符合英雄真实定位
    expect(ahri.position).toBe('MID')
    expect(ahri.availablePositions).toEqual(['MID', 'SUPPORT'])
    expect(leeSin.position).toBe('JUNGLE')
    expect(leeSin.availablePositions).toEqual(['JUNGLE', 'TOP'])
    expect(jinx.position).toBe('ADC')
    expect(jinx.availablePositions).toEqual(['ADC'])
    expect(soraka.position).toBe('SUPPORT')

    // 基石 / 主系按定位明显区分
    expect(ahri.runeOptions[0]?.selectedPerkIds[0]).toBe(8229) // 奥术彗星
    expect(jinx.runeOptions[0]?.selectedPerkIds[0]).toBe(8008) // 致命节奏
    expect(leeSin.runeOptions[0]?.selectedPerkIds[0]).toBe(8010) // 征服者
    expect(zed.runeOptions[0]?.selectedPerkIds[0]).toBe(8112) // 电刑
    expect(malphite.runeOptions[0]?.selectedPerkIds[0]).toBe(8439) // 余震
    expect(soraka.runeOptions[0]?.selectedPerkIds[0]).toBe(8214) // 召唤：艾黎

    // 不是所有英雄千篇一律
    const signatures = new Set(
      [ahri, leeSin, jinx, zed, malphite, soraka].map((build) =>
        JSON.stringify([
          build.runeOptions[0]?.primaryStyleId,
          build.runeOptions[0]?.selectedPerkIds.slice(0, 6),
          build.coreItems[0]?.ids,
          build.summonerSpells[0]?.ids,
        ]),
      ),
    )
    expect(signatures.size).toBe(6)

    // 每个英雄都有召唤师技能、出门装、鞋子、核心三件套与 1..15 级加点
    for (const build of [ahri, leeSin, jinx, zed, malphite, soraka]) {
      expect(build.summonerSpells.length).toBeGreaterThan(0)
      expect(build.starterItems.length).toBeGreaterThan(0)
      expect(build.boots.length).toBeGreaterThan(0)
      expect(build.coreItems.length).toBeGreaterThan(0)
      expect(build.skillOrder).toHaveLength(3)
      expect(build.skillLevelOrder).toHaveLength(15)
      expect(build.winRate).toBeGreaterThan(0)
      expect(build.winRate).toBeLessThan(1)
      expect(build.pickRate).toBeGreaterThan(0)
      expect(build.tier).toBeGreaterThanOrEqual(1)
      expect(build.tier).toBeLessThanOrEqual(5)
      validateRuneOptions(build)
    }
  })

  it('指定分路 / 大乱斗模式生成对应构筑，非法分路回落到默认分路', () => {
    const ahriSupport = buildPreviewChampionBuild(103, 'ranked', 'SUPPORT')
    expect(ahriSupport.position).toBe('SUPPORT')
    expect(ahriSupport.summonerSpells[0]?.ids).toEqual([4, 14])

    const ahriFallback = buildPreviewChampionBuild(103, 'ranked', 'TOP')
    expect(ahriFallback.position).toBe('MID')

    const aram = buildPreviewChampionBuild(103, 'aram', 'MID')
    expect(aram.mode).toBe('aram')
    expect(aram.position).toBe('ARAM')
    expect(aram.availablePositions).toEqual(['ARAM'])
    expect(aram.source).toBe('preview-aram')
    expect(aram.summonerSpells[0]?.ids).toEqual([4, 32])
    validateRuneOptions(aram)
  })

  it('全部 173 位英雄的预览符文方案都是 9 枚合法 Riot Perk ID', () => {
    for (const champion of CHAMPIONS) {
      const ranked = buildPreviewChampionBuild(champion.id, 'ranked')
      expect(ranked.availablePositions.length).toBeGreaterThan(0)
      validateRuneOptions(ranked)
    }
  })
})
