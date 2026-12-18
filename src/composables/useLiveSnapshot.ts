import { computed, onBeforeUnmount, shallowRef, watch } from 'vue'

import { liveCommands } from '@/lib/ipc/commands'
import { toIpcError } from '@/lib/ipc/errors'
import { useClientStore } from '@/stores/client'
import type { IpcError, LiveSnapshot } from '@/types/ipc'

/** 局内数据的轮询间隔。Live Client API 的刷新频率本来就不高，5 秒足够。 */
const POLL_INTERVAL_MS = 5000

/**
 * 局内实时快照的轮询。
 *
 * 只在客户端处于对局阶段时轮询：进入对局立刻拉一次，之后每 5 秒一次；
 * 离开对局或组件卸载时清掉定时器，并把在途请求的结果作废，
 * 避免重复轮询和"组件已经卸载、状态还在更新"。
 */
export function useLiveSnapshot() {
  const clientStore = useClientStore()

  const snapshot = shallowRef<LiveSnapshot | null>(null)
  const error = shallowRef<IpcError | null>(null)
  const loading = shallowRef(false)

  const inGame = computed(() => clientStore.inGame)

  let timer: ReturnType<typeof setInterval> | null = null
  // 每次发起/取消请求都自增；只有和当前值一致的结果才允许写回状态
  let requestSeq = 0
  let disposed = false

  function stopPolling() {
    if (timer !== null) {
      clearInterval(timer)
      timer = null
    }
    // 让所有在途请求的结果失效
    requestSeq += 1
  }

  async function fetchOnce() {
    if (disposed || !clientStore.inGame) return

    const seq = ++requestSeq
    loading.value = true
    try {
      const next = await liveCommands.snapshot()
      if (disposed || seq !== requestSeq) return
      snapshot.value = next
      error.value = null
    } catch (cause) {
      if (disposed || seq !== requestSeq) return
      // 对局刚开始时 Live Client API 可能还没就绪；保留上一帧，只记录提示
      error.value = toIpcError(cause)
    } finally {
      if (!disposed && seq === requestSeq) loading.value = false
    }
  }

  function startPolling() {
    stopPolling()
    if (disposed) return
    void fetchOnce()
    timer = setInterval(() => {
      void fetchOnce()
    }, POLL_INTERVAL_MS)
  }

  watch(
    inGame,
    (playing) => {
      if (playing) {
        startPolling()
        return
      }
      stopPolling()
      snapshot.value = null
      error.value = null
      loading.value = false
    },
    { immediate: true },
  )

  onBeforeUnmount(() => {
    disposed = true
    stopPolling()
  })

  return { snapshot, error, loading, inGame, refresh: fetchOnce }
}
