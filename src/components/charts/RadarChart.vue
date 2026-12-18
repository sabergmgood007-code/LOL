<script setup lang="ts">
import { computed } from 'vue'
import type { EChartsOption } from 'echarts'
import VChart from 'vue-echarts'

import { useChartColors } from '@/composables/useChartColors'
import { RADAR_DIMENSIONS } from '@/lib/analysis'
import { withAlpha } from '@/lib/echarts'
import type { RadarScores } from '@/types/analysis'

const {
  scores,
  compare = null,
  label = '本局',
  compareLabel = '对比',
  height = 300,
} = defineProps<{
  /** 六个维度的得分，每项 0 ~ 100 */
  scores: RadarScores
  /** 可选的第二组数据，用于和上一阶段对比 */
  compare?: RadarScores | null
  label?: string
  compareLabel?: string
  /** 图表高度，单位像素 */
  height?: number
}>()

const colors = useChartColors()

function clamp(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.min(100, Math.max(0, value))
}

function valuesOf(source: RadarScores): number[] {
  return RADAR_DIMENSIONS.map((dimension) => clamp(source[dimension.key]))
}

const chartOption = computed<EChartsOption>(() => {
  const c = colors.value

  type RadarDatum = {
    name: string
    value: number[]
    symbolSize: number
    lineStyle: { color: string; width: number; type?: 'solid' | 'dashed' | 'dotted' }
    itemStyle: { color: string }
    areaStyle: { color: string }
  }

  const data: RadarDatum[] = [
    {
      name: label,
      value: valuesOf(scores),
      symbolSize: 4,
      lineStyle: { color: c.accent, width: 2, type: 'solid' },
      itemStyle: { color: c.accent },
      areaStyle: { color: withAlpha(c.accent, 0.18) },
    },
  ]

  if (compare) {
    data.push({
      name: compareLabel,
      value: valuesOf(compare),
      symbolSize: 4,
      lineStyle: { color: c.muted, width: 1.5, type: 'dashed' },
      itemStyle: { color: c.muted },
      areaStyle: { color: withAlpha(c.muted, 0.08) },
    })
  }

  return {
    animationDuration: 400,
    tooltip: {
      trigger: 'item',
      backgroundColor: c.surfaceStrong,
      borderColor: withAlpha(c.line, 1),
      textStyle: { color: c.ink, fontSize: 12 },
    },
    legend: compare
      ? {
          bottom: 0,
          icon: 'roundRect',
          itemWidth: 12,
          itemHeight: 8,
          textStyle: { color: c.muted, fontSize: 12 },
        }
      : undefined,
    radar: {
      indicator: RADAR_DIMENSIONS.map((dimension) => ({ name: dimension.label, max: 100 })),
      radius: compare ? '60%' : '66%',
      center: ['50%', compare ? '45%' : '50%'],
      splitNumber: 4,
      axisName: { color: c.muted, fontSize: 12 },
      axisLine: { lineStyle: { color: withAlpha(c.line, 1) } },
      splitLine: { lineStyle: { color: withAlpha(c.line, 1) } },
      splitArea: { areaStyle: { color: ['transparent'] } },
    },
    series: [{ type: 'radar', data }],
  }
})
</script>

<template>
  <div
    class="radar-chart"
    :style="{ height: `${height}px` }"
    role="img"
    :aria-label="compare ? `${label}与${compareLabel}的能力雷达图` : `${label}能力雷达图`"
  >
    <VChart class="radar-canvas" :option="chartOption" autoresize />
  </div>
</template>

<style scoped>
.radar-chart {
  width: 100%;
}

.radar-canvas {
  width: 100%;
  height: 100%;
}
</style>
