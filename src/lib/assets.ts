/** 图片地址拼装。头像、装备、召唤师技能优先走 Data Dragon，失败时回退腾讯 CDN。 */
import type { CurrentSummoner } from '@/types/ipc'

const DDRAGON_CDN = 'https://ddragon.leagueoflegends.com/cdn'
const TENCENT_IMAGE_CDN = 'https://game.gtimg.cn/images/lol/act/img'
const CDRAGON_BASE = 'https://raw.communitydragon.org/latest/plugins'

const VALID_RANK_TIERS = new Set([
  'iron',
  'bronze',
  'silver',
  'gold',
  'platinum',
  'emerald',
  'diamond',
  'master',
  'grandmaster',
  'challenger',
])

/** 官方带翼段位徽章（CommunityDragon），未定级或未知段位返回空串 */
export function rankEmblemUrl(tier: string): string {
  const key = tier.trim().toLowerCase()
  if (!VALID_RANK_TIERS.has(key)) return ''
  return `${CDRAGON_BASE}/rcp-fe-lol-shared-components/global/default/${key}.png`
}

/** 官方迷你段位徽章 SVG 二级回退地址 */
export function rankEmblemFallbackUrl(tier: string): string {
  const key = tier.trim().toLowerCase()
  if (!VALID_RANK_TIERS.has(key)) return ''
  return `${CDRAGON_BASE}/rcp-fe-lol-static-assets/global/default/images/ranked-mini-crests/${key}.svg`
}

/** 后端资源版本尚未就绪（或浏览器预览）时使用的 Data Dragon 兜底版本 */
export const DEFAULT_DDRAGON_VERSION = '16.24.1'

function resolveVersion(version?: string | null): string {
  const trimmed = version?.trim()
  return trimmed ? trimmed : DEFAULT_DDRAGON_VERSION
}

/** 召唤师头像（Data Dragon；部分新头像 ID 在腾讯旧 CDN 上会 404） */
export function profileIconUrl(summoner: CurrentSummoner, version?: string | null): string {
  return `${DDRAGON_CDN}/${resolveVersion(version)}/img/profileicon/${summoner.profileIconId}.png`
}

/** 召唤师头像的腾讯 CDN 二级回退地址 */
export function profileIconFallbackUrl(summoner: CurrentSummoner): string {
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

/** 装备图标（Data Dragon） */
export function itemIconUrl(itemId: number, version?: string | null): string {
  return `${DDRAGON_CDN}/${resolveVersion(version)}/img/item/${itemId}.png`
}

/** 装备图标的腾讯 CDN 二级回退地址 */
export function itemIconFallbackUrl(itemId: number): string {
  return `${TENCENT_IMAGE_CDN}/item/${itemId}.png`
}

const SPELL_KEY_BY_ID: Record<number, string> = {
  1: 'SummonerBoost',
  3: 'SummonerExhaust',
  4: 'SummonerFlash',
  6: 'SummonerHaste',
  7: 'SummonerHeal',
  11: 'SummonerSmite',
  12: 'SummonerTeleport',
  13: 'SummonerMana',
  14: 'SummonerDot',
  21: 'SummonerBarrier',
  32: 'SummonerSnowball',
  39: 'SummonerSnowball',
}

const SPELL_ID_BY_KEY: Record<string, number> = {
  SummonerFlash: 4,
  SummonerDot: 14,
  SummonerTeleport: 12,
  SummonerMana: 13,
  SummonerHeal: 7,
  SummonerBarrier: 21,
  SummonerExhaust: 3,
  SummonerSmite: 11,
  SummonerGhost: 6,
  SummonerCleanse: 1,
  SummonerBoost: 1,
  SummonerHaste: 6,
  SummonerSnowball: 32,
}

/** 召唤师技能数字 ID → Data Dragon 文件名键（未知 ID 返回 null） */
export function spellKeyById(spellId: number): string | null {
  return SPELL_KEY_BY_ID[spellId] ?? null
}

/** 召唤师技能英文键 → 数字 ID（未知键返回 0） */
export function spellIdForKey(spellKey: string): number {
  return SPELL_ID_BY_KEY[spellKey] ?? 0
}

/** 召唤师技能图标（按数字 ID，Data Dragon） */
export function spellIconUrlById(spellId: number, version?: string | null): string {
  const key = SPELL_KEY_BY_ID[spellId]
  if (!key) return ''
  return `${DDRAGON_CDN}/${resolveVersion(version)}/img/spell/${key}.png`
}

/** 召唤师技能图标的腾讯 CDN 二级回退地址 */
export function spellIconFallbackUrlById(spellId: number): string {
  const key = SPELL_KEY_BY_ID[spellId]
  return key ? `${TENCENT_IMAGE_CDN}/spell/${key}.png` : ''
}

/** 召唤师技能图标（按英文键名，腾讯 CDN；用于符文方案/示例数据） */
export function spellIconUrl(spellKey: string): string {
  return `${TENCENT_IMAGE_CDN}/spell/${spellKey}.png`
}

/**
 * 图片 @error 二级回退：主地址（Data Dragon）→ `data-fallback`（腾讯 CDN）→ placeholder（如看板娘头像），
 * 都没有时隐藏破图，让容器露出优雅空槽。
 *
 * 模板用法：`<img :src="primary" :data-fallback="fallback" @error="handleImageError($event, placeholder)" />`
 */
export function handleImageError(event: Event, placeholder?: string): void {
  const target = event.target
  if (!(target instanceof HTMLImageElement)) return
  const current = target.getAttribute('src') ?? ''
  const fallback = target.dataset.fallback
  if (fallback && fallback !== current) {
    target.dataset.fallback = ''
    target.src = fallback
    return
  }
  if (placeholder && current !== placeholder) {
    target.src = placeholder
    return
  }
  target.style.visibility = 'hidden'
}
