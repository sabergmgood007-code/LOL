import type { IconName } from '@/components/icons/paths'

export type ThemeId = 'sakura' | 'mint' | 'dark'

export interface ThemeDefinition {
  id: ThemeId
  label: string
  icon: IconName
}

export const THEMES: readonly ThemeDefinition[] = [
  { id: 'sakura', label: '樱花粉', icon: 'blossom' },
  { id: 'mint', label: '薄荷青', icon: 'leaf' },
  { id: 'dark', label: '深色', icon: 'moon' },
]

export function isThemeId(value: unknown): value is ThemeId {
  return THEMES.some((theme) => theme.id === value)
}
