import type { IconName } from '@/components/icons/paths'

export type ThemeId = 'sakura' | 'mint' | 'dark'

export interface ThemeDefinition {
  id: ThemeId
  label: string
  /** 设置页 / 色块切换器里的短说明 */
  description: string
  /** 仅用于主题预览色块的示意色，不参与正文配色 */
  swatch: string
  icon: IconName
}

export const THEMES: readonly ThemeDefinition[] = [
  {
    id: 'sakura',
    label: '樱花粉',
    description: '柔和清透浅粉白',
    swatch: '#e8538a',
    icon: 'blossom',
  },
  {
    id: 'mint',
    label: '薄荷青',
    description: '清爽护眼薄荷绿',
    swatch: '#17a17d',
    icon: 'leaf',
  },
  {
    id: 'dark',
    label: '深色',
    description: '低亮度深紫灰',
    swatch: '#1f1d29',
    icon: 'moon',
  },
]

export function isThemeId(value: unknown): value is ThemeId {
  return THEMES.some((theme) => theme.id === value)
}
