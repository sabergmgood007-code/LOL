/**
 * 英雄优先队列的纯函数工具（自动选人 / 自动禁用 / 大乱斗心愿单共用）。
 * 队列顺序即优先级：索引 0 最高。
 */

/** 把任意输入清洗成去重后的有限整数 ID 列表，保持原有顺序。非法项丢弃。 */
export function sanitizePriorityIds(raw: unknown): number[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<number>()
  const result: number[] = []
  for (const item of raw) {
    if (typeof item !== 'number' || !Number.isFinite(item)) continue
    const id = Math.trunc(item)
    if (id <= 0 || seen.has(id)) continue
    seen.add(id)
    result.push(id)
  }
  return result
}

/** 把英雄加入队列末尾；已存在或非法 ID 时原样返回副本 */
export function addPriorityId(ids: readonly number[], championId: number): number[] {
  const next = sanitizePriorityIds(ids)
  if (!Number.isInteger(championId) || championId <= 0) return next
  if (next.includes(championId)) return next
  next.push(championId)
  return next
}

/** 从队列移除指定英雄；不存在时原样返回副本 */
export function removePriorityId(ids: readonly number[], championId: number): number[] {
  return sanitizePriorityIds(ids).filter((id) => id !== championId)
}

/** 上移 / 下移一个英雄；已在边界或不存在时返回原顺序的副本 */
export function movePriorityId(
  ids: readonly number[],
  championId: number,
  direction: 'up' | 'down',
): number[] {
  const next = sanitizePriorityIds(ids)
  const index = next.indexOf(championId)
  if (index === -1) return next
  const target = direction === 'up' ? index - 1 : index + 1
  if (target < 0 || target >= next.length) return next
  const current = next[index]
  const other = next[target]
  if (current === undefined || other === undefined) return next
  next[index] = other
  next[target] = current
  return next
}
