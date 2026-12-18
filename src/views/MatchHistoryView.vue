<script setup lang="ts">
import { computed } from 'vue'

import RadarChart from '@/components/charts/RadarChart.vue'
import TrendChart from '@/components/charts/TrendChart.vue'
import AppIcon from '@/components/icons/AppIcon.vue'
import PageHeader from '@/components/layout/PageHeader.vue'
import type { RadarScores } from '@/types/analysis'

// ↓↓↓ 以下全部是示例数据：真实战绩数据源尚未接入，页面已明确标注 ↓↓↓
const SAMPLE_LABELS = [
  '12-08',
  '12-09',
  '12-10',
  '12-11',
  '12-12',
  '12-13',
  '12-14',
  '12-15',
  '12-16',
  '12-17',
]
const SAMPLE_KDA = [3.1, 4.2, 2.4, 5.6, 4.8, 3.9, 6.1, 4.4, 5.2, 4.9]
/** 最近 10 场的胜负：true = 胜 */
const SAMPLE_RECENT = [true, true, false, true, true, false, true, true, false, true]
const SAMPLE_RADAR: RadarScores = {
  offense: 78,
  survival: 62,
  farm: 84,
  vision: 55,
  teamwork: 71,
  consistency: 66,
}
const SAMPLE_PREVIOUS_RADAR: RadarScores = {
  offense: 66,
  survival: 70,
  farm: 72,
  vision: 61,
  teamwork: 64,
  consistency: 58,
}

const sampleTrendSeries = [{ name: '场均 KDA', values: SAMPLE_KDA }]

const sampleWins = computed(() => SAMPLE_RECENT.filter(Boolean).length)
const sampleWinRate = computed(() => Math.round((sampleWins.value / SAMPLE_RECENT.length) * 100))
const sampleAverageKda = computed(() => {
  const total = SAMPLE_KDA.reduce((sum, value) => sum + value, 0)
  return (total / SAMPLE_KDA.length).toFixed(1)
})
</script>

<template>
  <div class="matches">
    <PageHeader
      eyebrow="战绩"
      title="近期战绩"
      description="回看最近的对局表现、能力变化和近期趋势。真实战绩数据源尚未接入。"
    />

    <p class="sample-note" role="note">
      <AppIcon name="info" :size="16" />
      <span>
        当前页面展示的是<strong>示例数据</strong>，仅用于预览图表与布局，不代表你的真实战绩。
        等战绩数据源接入后，这里会替换为真实对局记录。
      </span>
    </p>

    <section class="panel summary" aria-label="近 10 场摘要（示例数据）">
      <dl class="summary-list">
        <div class="summary-item">
          <dt>近 10 场</dt>
          <dd class="summary-value">{{ SAMPLE_RECENT.length }}</dd>
        </div>
        <div class="summary-item">
          <dt>胜负</dt>
          <dd class="summary-value">
            <span class="is-win">{{ sampleWins }} 胜</span>
            <span class="summary-sep">/</span>
            <span class="is-loss">{{ SAMPLE_RECENT.length - sampleWins }} 负</span>
          </dd>
        </div>
        <div class="summary-item">
          <dt>胜率</dt>
          <dd class="summary-value">{{ sampleWinRate }}%</dd>
        </div>
        <div class="summary-item">
          <dt>场均 KDA</dt>
          <dd class="summary-value">{{ sampleAverageKda }}</dd>
        </div>
      </dl>
      <span class="sample-badge">示例数据</span>
    </section>

    <div class="matches-grid">
      <section class="panel chart-card">
        <header class="chart-card-head">
          <h2 class="chart-card-title">能力雷达</h2>
          <p class="chart-card-note">近 10 场 vs 再往前 10 场 · 示例数据</p>
        </header>
        <RadarChart
          :scores="SAMPLE_RADAR"
          :compare="SAMPLE_PREVIOUS_RADAR"
          label="近 10 场"
          compare-label="再往前 10 场"
          :height="280"
        />
      </section>

      <section class="panel chart-card">
        <header class="chart-card-head">
          <h2 class="chart-card-title">KDA 走势</h2>
          <p class="chart-card-note">最近 10 场场均 KDA · 示例数据</p>
        </header>
        <TrendChart :labels="SAMPLE_LABELS" :series="sampleTrendSeries" :height="280" />
      </section>
    </div>

    <section class="panel recent" aria-label="最近对局结果（示例数据）">
      <header class="chart-card-head">
        <h2 class="chart-card-title">最近结果</h2>
        <p class="chart-card-note">示例数据 · 从旧到新</p>
      </header>
      <ol class="recent-list">
        <li v-for="(win, index) in SAMPLE_RECENT" :key="index" class="recent-item">
          <span class="recent-dot" :class="win ? 'is-win' : 'is-loss'">{{
            win ? '胜' : '负'
          }}</span>
          <span class="recent-label">{{ SAMPLE_LABELS[index] ?? '' }}</span>
        </li>
      </ol>
    </section>
  </div>
</template>

<style scoped>
.sample-note {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin: 0 0 16px;
  padding: 10px 14px;
  border-radius: 10px;
  border: 1px solid color-mix(in srgb, var(--warn) 35%, transparent);
  background-color: color-mix(in srgb, var(--warn) 10%, transparent);
  font-size: 13px;
  line-height: 1.6;
  color: var(--ink);
}

.sample-note :deep(svg) {
  flex: none;
  margin-top: 2px;
  color: var(--warn);
}

.sample-note strong {
  font-weight: 600;
  color: var(--warn);
}

.summary {
  position: relative;
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 16px 20px;
  margin-bottom: 20px;
}

.summary-list {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
  flex: 1;
  gap: 12px 24px;
  margin: 0;
}

.summary-item dt {
  font-size: 12px;
  color: var(--muted);
}

.summary-value {
  display: flex;
  align-items: baseline;
  gap: 6px;
  margin: 2px 0 0;
  font-family: var(--font-num);
  font-size: 20px;
  font-weight: 600;
  color: var(--ink);
}

.summary-sep {
  color: var(--muted);
  font-weight: 400;
}

.is-win {
  color: var(--success);
}

.is-loss {
  color: var(--danger);
}

.sample-badge {
  flex: none;
  align-self: flex-start;
  padding: 2px 8px;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--warn) 40%, transparent);
  background-color: color-mix(in srgb, var(--warn) 12%, transparent);
  font-size: 12px;
  font-weight: 500;
  color: var(--warn);
}

.matches-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(320px, 1fr));
  gap: 20px;
  margin-bottom: 20px;
}

.chart-card {
  padding: 18px 20px 20px;
  min-width: 0;
}

.chart-card-head {
  margin-bottom: 8px;
}

.chart-card-title {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
  color: var(--ink);
}

.chart-card-note {
  margin: 2px 0 0;
  font-size: 12px;
  color: var(--muted);
}

.recent {
  padding: 18px 20px 20px;
}

.recent-list {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.recent-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
}

.recent-dot {
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  border-radius: 10px;
  font-size: 13px;
  font-weight: 600;
  border: 1px solid transparent;
}

.recent-dot.is-win {
  background-color: color-mix(in srgb, var(--success) 14%, transparent);
  border-color: color-mix(in srgb, var(--success) 35%, transparent);
}

.recent-dot.is-loss {
  background-color: color-mix(in srgb, var(--danger) 12%, transparent);
  border-color: color-mix(in srgb, var(--danger) 32%, transparent);
}

.recent-label {
  font-family: var(--font-num);
  font-size: 11px;
  color: var(--muted);
}
</style>
