/// <reference types="vitest/config" />
import { fileURLToPath, URL } from 'node:url'
import process from 'node:process'

import tailwindcss from '@tailwindcss/vite'
import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'

const host = process.env.TAURI_DEV_HOST

// https://vite.dev/config/
export default defineConfig(() => ({
  plugins: [vue(), tailwindcss()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },

  clearScreen: false,
  // 以下配置只在 `tauri dev` / `tauri build` 时起作用
  server: {
    // tauri expects a fixed port, fail if that port is not available
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host
      ? {
          protocol: 'ws',
          host,
          port: 1421,
        }
      : undefined,
    watch: {
      // Rust 目录的变更由 `tauri dev` 自己监听（见 tauri.conf.json 的 additionalWatchFolders）
      ignored: ['**/src-tauri/**'],
    },
  },

  build: {
    rolldownOptions: {
      output: {
        // Vite 8 底层是 Rolldown：manualChunks 已废弃，改用 codeSplitting.groups 手动分包。
        // ECharts 整条依赖链会超过 500 kB 的 chunk 告警线，这里拆成渲染引擎 / Vue 绑定 / 图表核心三块。
        // 它们只被懒加载的战绩页引用，不影响首页和其他路由的初始加载体积。
        codeSplitting: {
          groups: [
            {
              name: 'zrender',
              test: /node_modules[\\/]zrender[\\/]/,
              priority: 30,
            },
            {
              name: 'vue-echarts',
              test: /node_modules[\\/]vue-echarts[\\/]/,
              priority: 25,
              // 只收 vue-echarts 自己的模块：默认的递归收集会把 vue 运行时一起吞进这个懒加载 chunk
              includeDependenciesRecursively: false,
            },
            {
              name: 'echarts',
              test: /node_modules[\\/]echarts[\\/]/,
              priority: 20,
            },
          ],
        },
      },
    },
  },

  // Vitest：只测纯 TS 逻辑，不需要 DOM 环境
  test: {
    environment: 'node',
  },
}))
