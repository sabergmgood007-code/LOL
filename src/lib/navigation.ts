import type { IconName } from '@/components/icons/paths'

export interface NavItem {
  to: string
  label: string
  icon: IconName
}

export const NAV_ITEMS: readonly NavItem[] = [
  { to: '/', label: '首页', icon: 'home' },
  { to: '/matches', label: '战绩', icon: 'chart' },
  { to: '/live', label: '局内', icon: 'crosshair' },
  { to: '/automation', label: '自动化', icon: 'sliders' },
]
