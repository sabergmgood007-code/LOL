import { createRouter, createWebHashHistory, type RouteRecordRaw } from 'vue-router'

import HomeView from '@/views/HomeView.vue'

declare module 'vue-router' {
  interface RouteMeta {
    title: string
  }
}

const routes: RouteRecordRaw[] = [
  { path: '/', name: 'home', component: HomeView, meta: { title: '首页' } },
  {
    path: '/matches',
    name: 'matches',
    // 除首页外的页面按需加载
    component: () => import('@/views/MatchHistoryView.vue'),
    meta: { title: '战绩查询' },
  },
  {
    path: '/live',
    name: 'live',
    component: () => import('@/views/LiveAnalysisView.vue'),
    meta: { title: '对局分析' },
  },
  {
    path: '/aram',
    name: 'aram',
    component: () => import('@/views/AramTierView.vue'),
    meta: { title: '大乱斗榜' },
  },
  {
    path: '/champions',
    name: 'champions',
    component: () => import('@/views/ChampionsView.vue'),
    meta: { title: '英雄数据' },
  },
  {
    path: '/runes',
    name: 'runes',
    component: () => import('@/views/RunesView.vue'),
    meta: { title: '符文配置' },
  },
  {
    path: '/automation',
    name: 'automation',
    component: () => import('@/views/AutomationView.vue'),
    meta: { title: '自动工具' },
  },
  {
    path: '/settings',
    name: 'settings',
    component: () => import('@/views/SettingsView.vue'),
    meta: { title: '系统设置' },
  },
  // 认不出的地址回到首页
  { path: '/:pathMatch(.*)*', redirect: '/' },
]

// hash 模式：生产环境的页面由 tauri:// 协议直接提供，没有服务器可以接住 history 模式的回退请求
export const router = createRouter({
  history: createWebHashHistory(),
  routes,
})

export default router
