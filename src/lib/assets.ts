/** 图片地址拼装。图片不经过后端下载，前端直接加载。 */
import type { CurrentSummoner } from '@/types/ipc'

const TENCENT_IMAGE_CDN = 'https://game.gtimg.cn/images/lol/act/img'

/** 国服召唤师头像 */
export function profileIconUrl(summoner: CurrentSummoner): string {
  return `${TENCENT_IMAGE_CDN}/profileicon/${summoner.profileIconId}.png`
}

/** 少数英雄在腾讯 CDN 上的文件名与 Data Dragon 别名不同，这里做映射 */
const CDN_ALIAS_OVERRIDES: Record<string, string> = {
  KaiSa: 'Kaisa',
}

/** 国服英雄头像，`championName` 是 Live Client 返回的英文别名（如 `Ahri`） */
export function championSquareUrl(championName: string): string {
  const alias = CDN_ALIAS_OVERRIDES[championName] ?? championName
  return `${TENCENT_IMAGE_CDN}/champion/${alias}.png`
}

/** 国服装备图标，`itemId` 是 Riot 的数字物品 ID（如 3089） */
export function itemIconUrl(itemId: number): string {
  return `${TENCENT_IMAGE_CDN}/item/${itemId}.png`
}

/** 国服召唤师技能图标，`spellKey` 是英文键名（如 `SummonerFlash`） */
export function spellIconUrl(spellKey: string): string {
  return `${TENCENT_IMAGE_CDN}/spell/${spellKey}.png`
}
