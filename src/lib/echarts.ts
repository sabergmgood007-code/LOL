import { GridComponent, LegendComponent, RadarComponent, TooltipComponent } from 'echarts/components'
import { LineChart, RadarChart } from 'echarts/charts'
import { use } from 'echarts/core'
import { CanvasRenderer } from 'echarts/renderers'

// 按需引入：只打包用到的图表与组件
use([CanvasRenderer, RadarChart, LineChart, GridComponent, TooltipComponent, LegendComponent, RadarComponent])

export interface ChartColors {
  ink: string
  muted: string
  line: string
  accent: string
  accentInk: string
  surfaceStrong: string
  /** 第二条曲线色（靛蓝系） */
  series2: string
  info: string
  success: string
  danger: string
  teamBlue: string
  teamRed: string
}

/** 从当前主题的 CSS 变量里取图表配色；切换主题后重新调用即可拿到新配色 */
export function chartColors(): ChartColors {
  const styles = getComputedStyle(document.documentElement)
  const read = (name: string) => styles.getPropertyValue(name).trim()
  return {
    ink: read('--ink'),
    muted: read('--muted'),
    line: read('--line'),
    accent: read('--accent'),
    accentInk: read('--accent-ink'),
    surfaceStrong: read('--surface-strong'),
    series2: read('--chart-2'),
    info: read('--info'),
    success: read('--success'),
    danger: read('--danger'),
    teamBlue: read('--team-blue'),
    teamRed: read('--team-red'),
  }
}

type Rgb = { r: number; g: number; b: number; a: number }

function parseHex(color: string): Rgb | null {
  const match = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color.trim())
  if (!match) return null
  const hex = match[1] ?? ''
  const [r, g, b] =
    hex.length === 3
      ? hex.split('').map((channel) => channel + channel)
      : [hex.slice(0, 2), hex.slice(2, 4), hex.slice(4, 6)]
  const toByte = (channel: string | undefined) => Number.parseInt(channel ?? '0', 16)
  return { r: toByte(r), g: toByte(g), b: toByte(b), a: 1 }
}

/** 主题里的 `--line` 是 `rgb(52 37 44 / 0.1)` 这种新语法，zrender 认不出来，这里统一转成 rgba() */
function parseRgb(color: string): Rgb | null {
  const match = /^rgba?\(([^)]+)\)$/i.exec(color.trim())
  if (!match) return null
  const [r, g, b, a] = (match[1] ?? '').split(/[\s,/]+/).filter(Boolean)
  if (r === undefined || g === undefined || b === undefined) return null
  const alpha = a === undefined ? 1 : Number.parseFloat(a)
  return {
    r: Number.parseFloat(r),
    g: Number.parseFloat(g),
    b: Number.parseFloat(b),
    a: Number.isFinite(alpha) ? alpha : 1,
  }
}

/**
 * 给主题色加上透明度，供 ECharts 的填充、网格线使用。
 * 颜色本身仍是 CSS 变量里的值，切主题时随 `chartColors()` 一起更新。
 */
export function withAlpha(color: string, alpha: number): string {
  const hex = parseHex(color)
  if (hex) return `rgba(${hex.r}, ${hex.g}, ${hex.b}, ${alpha})`

  const rgb = parseRgb(color)
  if (rgb) return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${alpha * rgb.a})`

  // 认不出的格式（比如 color-mix）原样交给 ECharts
  return color
}

