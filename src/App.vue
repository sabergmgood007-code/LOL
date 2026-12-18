<script setup lang="ts">
import { onMounted, watch } from 'vue'
import { useRoute } from 'vue-router'

import AppSidebar from '@/components/layout/AppSidebar.vue'
import AppTitleBar from '@/components/layout/AppTitleBar.vue'
import { useAutomationStore } from '@/stores/automation'
import { useClientStore } from '@/stores/client'

const clientStore = useClientStore()
const automationStore = useAutomationStore()
const route = useRoute()

watch(
  () => route.meta.title,
  (title) => {
    document.title = title ? `${title} · League Akari` : 'League Akari · 英雄联盟桌面助手'
  },
  { immediate: true },
)

onMounted(() => {
  // 订阅客户端事件并拉取初始快照；重复调用不会重复订阅
  void clientStore.bootstrap()
  // 全局设置（UI 透明度、自动化开关）启动时加载一次，重复调用由 store 去重
  void automationStore.ensureLoaded()
})
</script>

<template>
  <div class="app-shell">
    <AppTitleBar />
    <div class="app-body">
      <AppSidebar />
      <main class="app-main">
        <RouterView />
      </main>
    </div>
  </div>
</template>

<style scoped>
/* 环境光 + 主题底色：让半透明面板有东西可透，读起来才是"毛玻璃" */
.app-shell {
  display: flex;
  flex-direction: column;
  height: 100%;
  background:
    radial-gradient(1000px 560px at 8% -12%, var(--glow), transparent 66%),
    radial-gradient(
      820px 520px at 102% -6%,
      color-mix(in srgb, var(--chart-2) 11%, transparent),
      transparent 70%
    ),
    var(--bg);
}

.app-body {
  display: flex;
  flex: 1;
  min-height: 0;
}

.app-main {
  flex: 1;
  min-width: 0;
  padding: 8px 24px 28px;
  overflow-y: auto;
  overflow-x: hidden;
  /* 外壳（标题栏、侧栏）禁止选中文字，内容区恢复 */
  user-select: text;
}
</style>
