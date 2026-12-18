import { nextTick, shallowRef, watch } from 'vue'

import { chartColors, type ChartColors } from '@/lib/echarts'
import { useThemeStore } from '@/stores/theme'

/**
 * 图表配色。`chartColors()` 读的是 `<html>` 上的 CSS 变量，
 * 所以切主题后要等 DOM 的 data-theme 生效（nextTick）再重新取一次。
 */
export function useChartColors() {
  const themeStore = useThemeStore()
  const colors = shallowRef<ChartColors>(chartColors())

  watch(
    () => themeStore.theme,
    async () => {
      await nextTick()
      colors.value = chartColors()
    },
    { flush: 'post' },
  )

  return colors
}
