/** 图片地址拼装。图片不经过后端下载，前端直接加载。 */
import type { CurrentSummoner } from '@/types/ipc'

const TENCENT_IMAGE_CDN = 'https://game.gtimg.cn/images/lol/act/img'

/** 国服召唤师头像 */
export function profileIconUrl(summoner: CurrentSummoner): string {
  return `${TENCENT_IMAGE_CDN}/profileicon/${summoner.profileIconId}.png`
}

/** 国服英雄头像，`championName` 是 Live Client 返回的英文别名（如 `Ahri`） */
export function championSquareUrl(championName: string): string {
  return `${TENCENT_IMAGE_CDN}/champion/${championName}.png`
}
