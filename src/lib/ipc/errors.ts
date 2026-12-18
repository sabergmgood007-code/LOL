import type { IpcError } from '@/types/ipc'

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
  return { code: 'INTERNAL_ERROR', message: error instanceof Error ? error.message : String(error) }
}
