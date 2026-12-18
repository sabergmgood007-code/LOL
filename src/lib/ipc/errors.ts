import type { IpcError } from '@/types/ipc'

/** 是否运行在 Tauri 桌面外壳里；浏览器直接预览时没有 `__TAURI_INTERNALS__` */
function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window
}

/**
 * Rust 命令抛出的错误会被 Tauri 反序列化成 `{ code, message }`；
 * 其余情况（IPC 层本身的问题、在浏览器里直接打开等）统一包成 INTERNAL_ERROR。
 */
export function toIpcError(error: unknown): IpcError {
  if (typeof error === 'object' && error !== null && 'code' in error && 'message' in error) {
    const { code, message } = error as { code: unknown; message: unknown }
    if (typeof code === 'string' && typeof message === 'string') {
      return { code, message }
    }
  }
  // 浏览器预览没有 Tauri 注入的 IPC，底层报错会是 transformCallback / invoke 之类的内部信息，
  // 统一换成用户看得懂的提示，界面仍按"后端不可用"的回退逻辑优雅降级
  if (!isTauriRuntime()) {
    return { code: 'INTERNAL_ERROR', message: '浏览器预览模式：未运行在桌面客户端中，本地服务不可用' }
  }
  return { code: 'INTERNAL_ERROR', message: error instanceof Error ? error.message : String(error) }
}
