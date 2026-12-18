<script setup lang="ts">
import { computed } from 'vue'

import { tierLabel } from '@/lib/aram'

const { tier, size = 'md' } = defineProps<{
  tier: number
  size?: 'sm' | 'md' | 'lg'
}>()

const label = computed(() => tierLabel(tier))
const tierClass = computed(() => {
  const value = Number.isFinite(tier) ? Math.trunc(tier) : 0
  return value >= 1 && value <= 5 ? `is-t${value}` : 'is-unknown'
})
</script>

<template>
  <span
    class="tier-badge"
    :class="[tierClass, `is-${size}`]"
    :title="`大乱斗梯队 ${label}`"
    :data-tier="tier"
  >
    {{ label }}
  </span>
</template>

<style scoped>
.tier-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  border: 1px solid var(--line);
  border-radius: 999px;
  font-family: var(--font-num);
  font-weight: 700;
  letter-spacing: 0.02em;
  line-height: 1;
  white-space: nowrap;
}

.tier-badge.is-sm {
  min-width: 30px;
  height: 19px;
  padding: 0 7px;
  font-size: 10px;
}

.tier-badge.is-md {
  min-width: 36px;
  height: 23px;
  padding: 0 9px;
  font-size: 12px;
}

.tier-badge.is-lg {
  min-width: 42px;
  height: 27px;
  padding: 0 11px;
  font-size: 13px;
}

/* T1：醒目主题色 + 金色描边 */
.tier-badge.is-t1 {
  border-color: color-mix(in srgb, var(--warn) 55%, var(--accent));
  background: linear-gradient(
    135deg,
    var(--accent-strong),
    color-mix(in srgb, var(--accent-strong) 55%, #e0a12e)
  );
  color: var(--on-accent);
  box-shadow: 0 4px 12px -8px color-mix(in srgb, var(--accent-strong) 70%, transparent);
}

/* T2：翡翠青 */
.tier-badge.is-t2 {
  border-color: color-mix(in srgb, var(--success) 42%, transparent);
  background-color: color-mix(in srgb, var(--success) 14%, transparent);
  color: var(--success);
}

/* T3：钴蓝 */
.tier-badge.is-t3 {
  border-color: color-mix(in srgb, var(--info) 42%, transparent);
  background-color: color-mix(in srgb, var(--info) 13%, transparent);
  color: var(--info);
}

/* T4 / T5 / 未知：中性灰 */
.tier-badge.is-t4,
.tier-badge.is-t5,
.tier-badge.is-unknown {
  border-color: var(--line);
  background-color: color-mix(in srgb, var(--muted) 11%, transparent);
  color: var(--muted);
}

.tier-badge.is-t5 {
  background-color: color-mix(in srgb, var(--muted) 7%, transparent);
}
</style>
