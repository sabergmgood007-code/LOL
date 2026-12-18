// 与 create-vue（Vue 官方脚手架）当前的推荐配置保持一致
import { globalIgnores } from 'eslint/config'
import skipFormatting from 'eslint-config-prettier/flat'
import { defineConfigWithVueTs, vueTsConfigs } from '@vue/eslint-config-typescript'
import pluginVue from 'eslint-plugin-vue'

export default defineConfigWithVueTs(
  {
    name: 'app/files-to-lint',
    files: ['**/*.{vue,ts,mts,tsx}'],
  },

  globalIgnores(['**/dist/**', '**/src-tauri/**', '**/target/**']),

  // 规则集说明：
  // flat/recommended  代码风格类规则全部关闭，只保留会导致 bug 的规则
  // recommended       @typescript-eslint 推荐规则（不依赖类型信息，速度快）
  // skipFormatting    格式问题全部交给 Prettier
  ...pluginVue.configs['flat/recommended'],
  vueTsConfigs.recommended,
  skipFormatting,
)
