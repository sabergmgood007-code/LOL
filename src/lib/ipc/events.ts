import { listen, type Event, type UnlistenFn } from '@tauri-apps/api/event'
import type { ClientStatusEvent, CurrentSummoner, GameflowPhaseEvent } from '@/types/ipc'

/** 事件名与 Rust 侧 `companion_model::events` 的常量一一对应。 */
export const EVT_CLIENT_STATUS = 'client://status'
export const EVT_GAMEFLOW_PHASE = 'client://gameflow-phase'
export const EVT_SUMMONER = 'client://summoner'

export type EventHandler<T> = (payload: T) => void

function subscribe<T>(name: string, handler: EventHandler<T>): Promise<UnlistenFn> {
  return listen<T>(name, (event: Event<T>) => handler(event.payload))
}

export const clientEvents = {
  status: (handler: EventHandler<ClientStatusEvent>) => subscribe(EVT_CLIENT_STATUS, handler),
  phase: (handler: EventHandler<GameflowPhaseEvent>) => subscribe(EVT_GAMEFLOW_PHASE, handler),
  summoner: (handler: EventHandler<CurrentSummoner>) => subscribe(EVT_SUMMONER, handler),
}
