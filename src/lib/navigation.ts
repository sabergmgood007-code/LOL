import type { IconName } from '@/components/icons/paths'

export interface NavItem {
  to: string
  label: string
  icon: IconName
}

export const NAV_ITEMS: readonly NavItem[] = [
  { to: '/', label: '首页', icon: 'home' },
  { to: '/matches', label: '战绩查询', icon: 'trophy' },
  { to: '/live', label: '对局分析', icon: 'pulse' },
  { to: '/aram', label: '大乱斗榜', icon: 'snowflake' },
  { to: '/champions', label: '英雄数据', icon: 'helmet' },
  { to: '/runes', label: '符文配置', icon: 'flame' },
  { to: '/automation', label: '自动工具', icon: 'wrench' },
  { to: '/settings', label: '系统设置', icon: 'settings' },
]
