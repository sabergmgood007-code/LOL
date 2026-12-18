import { createRouter, createWebHashHistory, type RouteRecordRaw } from 'vue-router'

import HomeView from '@/views/HomeView.vue'

declare module 'vue-router' {
  interface RouteMeta {
    title: string
  }
}

const routes: RouteRecordRaw[] = [
  { path: '/', name: 'home', component: HomeView, meta: { title: '概览' } },
  {
    path: '/matches',
    name: 'matches',
    // 除首页外的页面按需加载
    component: () => import('@/views/MatchHistoryView.vue'),
    meta: { title: '战绩' },
  },
  {
    path: '/live',
    name: 'live',
    component: () => import('@/views/LiveAnalysisView.vue'),
    meta: { title: '局内对位' },
  },
  {
    path: '/automation',
    name: 'automation',
    component: () => import('@/views/AutomationView.vue'),
    meta: { title: '自动化' },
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
