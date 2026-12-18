<script setup lang="ts">
import { computed } from 'vue'
import type { EChartsOption, LineSeriesOption } from 'echarts'
import VChart from 'vue-echarts'

import { useChartColors } from '@/composables/useChartColors'
import { withAlpha } from '@/lib/echarts'

const {
  labels,
  series,
  height = 260,
  decimals = 1,
  suffix = '',
  min = undefined,
  max = undefined,
} = defineProps<{
  /** 横轴刻度，与每条曲线的取值一一对应 */
  labels: string[]
  /** 一条或多条曲线；颜色由主题自动分配 */
  series: ReadonlyArray<{ name: string; values: number[] }>
  height?: number
  /** 数值保留的小数位 */
  decimals?: number
  /** 数值后缀，例如 `%` */
  suffix?: string
  min?: number
  max?: number
}>()

const colors = useChartColors()

const hasData = computed(() => labels.length > 0 && series.some((item) => item.values.length > 0))

function formatValue(value: number): string {
  return Number.isFinite(value) ? value.toFixed(decimals) : '—'
}

const chartOption = computed<EChartsOption>(() => {
  const c = colors.value
  // 主题里没有专门的图表色板：强调色打头，其余用文字色系兜底，保证三套主题都有对比度
  const palette = [c.accent, c.accentInk, c.muted]

  const lineSeries: LineSeriesOption[] = series.map((item, index) => {
    const color = palette[index % palette.length] ?? c.accent
    return {
      name: item.name,
      type: 'line',
      data: item.values,
      smooth: 0.3,
      symbol: 'circle',
      symbolSize: 6,
      showSymbol: item.values.length <= 12,
      lineStyle: { color, width: 2 },
      itemStyle: { color },
      areaStyle: { color: withAlpha(color, 0.1) },
      emphasis: { focus: 'series' },
    }
  })

  return {
    animationDuration: 400,
    grid: {
      left: 4,
      right: 12,
      top: series.length > 1 ? 34 : 16,
      bottom: 4,
      containLabel: true,
    },
    tooltip: {
      trigger: 'axis',
      backgroundColor: c.surfaceStrong,
      borderColor: withAlpha(c.line, 1),
      textStyle: { color: c.ink, fontSize: 12 },
      valueFormatter: (value) => `${formatValue(Number(value))}${suffix}`,
    },
    legend:
      series.length > 1
        ? {
            top: 0,
            right: 0,
            icon: 'roundRect',
            itemWidth: 12,
            itemHeight: 8,
            textStyle: { color: c.muted, fontSize: 12 },
          }
        : undefined,
    xAxis: {
      type: 'category',
      data: labels,
      boundaryGap: false,
      axisLine: { lineStyle: { color: withAlpha(c.line, 1) } },
      axisTick: { show: false },
      axisLabel: { color: c.muted, fontSize: 11, hideOverlap: true },
    },
    yAxis: {
      type: 'value',
      min,
      max,
      scale: true,
      splitLine: { lineStyle: { color: withAlpha(c.line, 1), type: 'dashed' as const } },
      axisLabel: {
        color: c.muted,
        fontSize: 11,
        formatter: (value: number) => formatValue(value),
      },
    },
    series: lineSeries,
  }
})
</script>

<template>
  <div
    class="trend-chart"
    :style="{ height: `${height}px` }"
    role="img"
    :aria-label="`${series.map((item) => item.name).join('、')}趋势图`"
  >
    <VChart v-if="hasData" class="trend-canvas" :option="chartOption" autoresize />
    <p v-else class="trend-empty">暂无可展示的数据</p>
  </div>
</template>

<style scoped>
.trend-chart {
  width: 100%;
}

.trend-canvas {
  width: 100%;
  height: 100%;
}

.trend-empty {
  display: grid;
  place-items: center;
  height: 100%;
  margin: 0;
  font-size: 13px;
  color: var(--muted);
}
</style>
