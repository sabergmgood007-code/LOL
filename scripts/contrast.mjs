// 主题色板 WCAG 对比度校验。
// 直接解析 src/assets/styles/main.css 的三套主题令牌，色值只有一份来源，改主题后重跑即可。
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const CSS_PATH = fileURLToPath(new URL('../src/assets/styles/main.css', import.meta.url))

/** 主题在 main.css 里的顺序与显示名 */
const THEMES = [
  { id: 'sakura', label: '樱花粉' },
  { id: 'mint', label: '薄荷青' },
  { id: 'dark', label: '深色' },
]

const hex = (h) => {
  h = h.replace('#', '')
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16))
}
const rgb = (c) =>
  c.map((v) => {
    v /= 255
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  })
const lum = (c) => {
  const [r, g, b] = rgb(c)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const ratio = (a, b) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p)
  return (x + 0.05) / (y + 0.05)
}
const over = (fg, a, bg) => fg.map((v, i) => Math.round(v * a + bg[i] * (1 - a)))
const toHex = (c) => '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('')
const f = (n) => n.toFixed(2)
const ok = (n, min) => (n >= min ? 'ok ' : 'LOW')

/** 把 `:root { ... }` 与 `:root[data-theme='x'] { ... }` 里的自定义属性解析出来 */
function parseThemeVars(css) {
  const blocks = new Map()
  const pattern = /:root(?:\[data-theme=['"]([^'"]+)['"]\])?\s*\{([^}]*)\}/g
  for (const match of css.matchAll(pattern)) {
    const id = match[1] ?? 'sakura'
    const vars = {}
    for (const declaration of (match[2] ?? '').split(';')) {
      const separator = declaration.indexOf(':')
      if (separator === -1) continue
      const name = declaration.slice(0, separator).trim()
      const value = declaration.slice(separator + 1).trim()
      if (name.startsWith('--')) vars[name.slice(2)] = value
    }
    blocks.set(id, vars)
  }
  return blocks
}

/** 解析 main.css 里的 `rgb(255 255 255 / 0.68)` 形式，返回十六进制底色和透明度 */
function parseSurface(value) {
  const match = /^rgba?\(([^)]+)\)$/i.exec(value.trim())
  if (!match) return null
  const [colorPart, alphaPart] = (match[1] ?? '').split('/')
  const channels = (colorPart ?? '')
    .trim()
    .split(/[\s,]+/)
    .filter(Boolean)
    .map(Number)
  if (channels.length !== 3 || channels.some((v) => !Number.isFinite(v))) return null
  const alpha = alphaPart === undefined ? 1 : Number.parseFloat(alphaPart)
  if (!Number.isFinite(alpha)) return null
  const clamped = channels.map((v) => Math.min(255, Math.max(0, Math.round(v))))
  return { hex: toHex(clamped), alpha }
}

/**
 * 把主题令牌组装成校验表需要的结构。
 * 子主题会继承 `:root` 的令牌（例如薄荷青没有重定义 --success），所以这里先并入默认主题。
 */
function resolveThemes(css) {
  const blocks = parseThemeVars(css)
  const base = blocks.get('sakura')
  if (!base) throw new Error('main.css 里没有找到默认主题 :root { ... }')

  const resolved = {}
  for (const { id, label } of THEMES) {
    const own = blocks.get(id)
    if (!own) throw new Error(`main.css 里缺少主题 --${id} 的令牌块`)

    // 与 CSS 层叠一致：默认 :root 打底，主题块覆盖；后者在前
    const vars = { ...base, ...own }
    const pick = (name) => {
      const value = vars[name]
      if (!value) throw new Error(`主题 ${id} 缺少令牌 --${name}`)
      return value
    }
    const surface = parseSurface(pick('surface'))
    if (!surface) throw new Error(`主题 ${id} 的 --surface 无法解析：${pick('surface')}`)

    resolved[`${id} ${label}`] = {
      bg: pick('bg'),
      surface: [surface.hex, surface.alpha],
      ink: pick('ink'),
      muted: pick('muted'),
      accent: pick('accent'),
      accentInk: pick('accent-ink'),
      accentStrong: pick('accent-strong'),
      onAccent: pick('on-accent'),
      success: pick('success'),
      warn: pick('warn'),
      danger: pick('danger'),
      info: pick('info'),
      track: pick('track'),
      knob: pick('knob'),
    }
  }
  return resolved
}

const themes = resolveThemes(readFileSync(CSS_PATH, 'utf8'))

/** [说明, 前景, 背景, 最低对比度]。背景可以是十六进制字符串，也可以是已经合成好的 RGB 数组。 */
const PAIRS = [
  ['ink/bg', (t) => t.ink, (t, bg) => bg, 4.5],
  ['ink/surface', (t) => t.ink, (t, bg, sf) => sf, 4.5],
  ['muted/bg', (t) => t.muted, (t, bg) => bg, 4.5],
  ['muted/surface', (t) => t.muted, (t, bg, sf) => sf, 4.5],
  ['accentInk/bg', (t) => t.accentInk, (t, bg) => bg, 4.5],
  ['accentInk/surface', (t) => t.accentInk, (t, bg, sf) => sf, 4.5],
  ['onAccent/accentStrong', (t) => t.onAccent, (t) => t.accentStrong, 4.5],
  ['onAccent/accent', (t) => t.onAccent, (t) => t.accent, 3],
  ['accent/surface', (t) => t.accent, (t, bg, sf) => sf, 3],
  ['success/surface', (t) => t.success, (t, bg, sf) => sf, 4.5],
  ['warn/surface', (t) => t.warn, (t, bg, sf) => sf, 4.5],
  ['danger/surface', (t) => t.danger, (t, bg, sf) => sf, 4.5],
  ['info/surface', (t) => t.info, (t, bg, sf) => sf, 4.5],
  ['track/surface', (t) => t.track, (t, bg, sf) => sf, 3],
  ['knob/track', (t) => t.knob, (t) => t.track, 3],
]

let total = 0
let failed = 0

for (const [name, t] of Object.entries(themes)) {
  const bg = hex(t.bg)
  const sf = over(hex(t.surface[0]), t.surface[1], bg)
  console.log(`== ${name}  surface=${toHex(sf)} ==`)
  for (const [label, fgOf, bgOf, min] of PAIRS) {
    total += 1
    const c = (x) => (typeof x === 'string' ? hex(x) : x)
    const r = ratio(c(fgOf(t)), c(bgOf(t, bg, sf)))
    const passed = r >= min
    if (!passed) failed += 1
    console.log(`  ${label.padEnd(24)} ${f(r).padStart(6)}  (min ${min}) ${ok(r, min)}`)
  }
}

console.log('')
if (failed > 0) {
  console.error(`对比度校验失败：${failed}/${total} 项低于 WCAG 最低要求`)
  process.exitCode = 1
} else {
  console.log(`对比度校验通过：${total}/${total} 项满足 WCAG 最低要求`)
}
