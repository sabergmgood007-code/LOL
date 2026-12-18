<script setup lang="ts">
const {
  eyebrow,
  title,
  description = '',
} = defineProps<{
  /** 区块小标题 */
  eyebrow: string
  title: string
  description?: string
}>()
</script>

<template>
  <header class="page-head">
    <p v-if="eyebrow && eyebrow.trim() !== title.trim()" class="eyebrow">{{ eyebrow }}</p>
    <h1 class="page-title">{{ title }}</h1>
    <p v-if="description" class="page-sub">{{ description }}</p>
  </header>
</template>

<style scoped>
.page-head {
  margin-bottom: 14px;
}

.page-title {
  margin: 2px 0 0;
  font-size: 24px;
  font-weight: 600;
  line-height: 1.28;
  letter-spacing: -0.01em;
  color: var(--ink);
}

.page-sub {
  margin: 4px 0 0;
  max-width: 68ch;
  font-size: 13px;
  color: var(--muted);
}
</style>
