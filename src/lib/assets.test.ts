import { describe, expect, it } from 'vitest'

import {
  DEFAULT_DDRAGON_VERSION,
  itemIconFallbackUrl,
  itemIconUrl,
  profileIconFallbackUrl,
  profileIconUrl,
  spellIconFallbackUrlById,
  spellIconUrlById,
  spellIdForKey,
  spellKeyById,
} from '@/lib/assets'
import type { CurrentSummoner } from '@/types/ipc'

const summoner: CurrentSummoner = {
  puuid: null,
  gameName: '伍壹叁玖捌肆玖拾',
  tagLine: '76530',
  displayName: null,
  summonerId: null,
  accountId: null,
  summonerLevel: 348,
  profileIconId: 7152,
  xpSinceLastLevel: null,
  xpUntilNextLevel: null,
}

describe('Data Dragon 图片地址', () => {
  it('默认版本为 16.24.1', () => {
    expect(DEFAULT_DDRAGON_VERSION).toBe('16.24.1')
  })

  it('头像优先使用 Data Dragon，缺省版本走默认版本', () => {
    expect(profileIconUrl(summoner)).toBe(
      'https://ddragon.leagueoflegends.com/cdn/16.24.1/img/profileicon/7152.png',
    )
    expect(profileIconUrl(summoner, '15.1.1')).toBe(
      'https://ddragon.leagueoflegends.com/cdn/15.1.1/img/profileicon/7152.png',
    )
    expect(profileIconUrl(summoner, '')).toBe(
      'https://ddragon.leagueoflegends.com/cdn/16.24.1/img/profileicon/7152.png',
    )
    expect(profileIconUrl(summoner, null)).toBe(
      'https://ddragon.leagueoflegends.com/cdn/16.24.1/img/profileicon/7152.png',
    )
  })

  it('头像腾讯 CDN 二级回退地址保持不变', () => {
    expect(profileIconFallbackUrl(summoner)).toBe(
      'https://game.gtimg.cn/images/lol/act/img/profileicon/7152.png',
    )
  })

  it('装备图标优先使用 Data Dragon，并保留腾讯回退地址', () => {
    expect(itemIconUrl(3089)).toBe(
      'https://ddragon.leagueoflegends.com/cdn/16.24.1/img/item/3089.png',
    )
    expect(itemIconUrl(228002, '16.24.1')).toBe(
      'https://ddragon.leagueoflegends.com/cdn/16.24.1/img/item/228002.png',
    )
    expect(itemIconFallbackUrl(228002)).toBe(
      'https://game.gtimg.cn/images/lol/act/img/item/228002.png',
    )
  })
})

describe('召唤师技能 ID 映射', () => {
  it.each([
    [1, 'SummonerBoost'],
    [3, 'SummonerExhaust'],
    [4, 'SummonerFlash'],
    [6, 'SummonerHaste'],
    [7, 'SummonerHeal'],
    [11, 'SummonerSmite'],
    [12, 'SummonerTeleport'],
    [13, 'SummonerMana'],
    [14, 'SummonerDot'],
    [21, 'SummonerBarrier'],
    [32, 'SummonerSnowball'],
    [39, 'SummonerSnowball'],
  ] as const)('%s → %s', (spellId, key) => {
    expect(spellKeyById(spellId)).toBe(key)
    expect(spellIconUrlById(spellId)).toBe(
      `https://ddragon.leagueoflegends.com/cdn/16.24.1/img/spell/${key}.png`,
    )
    expect(spellIconUrlById(spellId, '15.2.1')).toBe(
      `https://ddragon.leagueoflegends.com/cdn/15.2.1/img/spell/${key}.png`,
    )
    expect(spellIconFallbackUrlById(spellId)).toBe(
      `https://game.gtimg.cn/images/lol/act/img/spell/${key}.png`,
    )
  })

  it('未知技能 ID 返回空地址', () => {
    expect(spellKeyById(999)).toBeNull()
    expect(spellIconUrlById(999)).toBe('')
    expect(spellIconFallbackUrlById(999)).toBe('')
  })

  it('英文键映射回数字 ID（示例数据换算）', () => {
    expect(spellIdForKey('SummonerFlash')).toBe(4)
    expect(spellIdForKey('SummonerDot')).toBe(14)
    expect(spellIdForKey('SummonerTeleport')).toBe(12)
    expect(spellIdForKey('SummonerMana')).toBe(13)
    expect(spellIdForKey('SummonerHeal')).toBe(7)
    expect(spellIdForKey('UnknownSpell')).toBe(0)
  })
})
