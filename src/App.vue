<script setup lang="ts">
import { onMounted } from 'vue'

import AppSidebar from '@/components/layout/AppSidebar.vue'
import AppTitleBar from '@/components/layout/AppTitleBar.vue'
import { useClientStore } from '@/stores/client'

const clientStore = useClientStore()

onMounted(() => {
  // 订阅客户端事件并拉取初始快照；重复调用不会重复订阅
  void clientStore.bootstrap()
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
/* 左上角一点主题色的环境光：让半透明面板有东西可透，读起来才是"毛玻璃" */
.app-shell {
  display: flex;
  flex-direction: column;
  height: 100%;
  background:
    radial-gradient(900px 520px at 12% -8%, var(--glow), transparent 70%),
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
  padding: 24px 28px 32px;
  overflow-y: auto;
  /* 外壳（标题栏、侧栏）禁止选中文字，内容区恢复 */
  user-select: text;
}
</style>
