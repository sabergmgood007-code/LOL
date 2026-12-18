import { listen, type Event, type UnlistenFn } from '@tauri-apps/api/event'
import type {
  ChampSelectSummary,
  ClientStatusEvent,
  CurrentSummoner,
  GameflowPhaseEvent,
  RankedStats,
} from '@/types/ipc'

/** 事件名与 Rust 侧 `companion_model::events` 的常量一一对应。 */
export const EVT_CLIENT_STATUS = 'client://status'
export const EVT_GAMEFLOW_PHASE = 'client://gameflow-phase'
export const EVT_SUMMONER = 'client://summoner'
export const EVT_CLIENT_RANKED = 'client:ranked'
export const EVT_CLIENT_CHAMP_SELECT = 'client:champ_select'

export type EventHandler<T> = (payload: T) => void

function subscribe<T>(name: string, handler: EventHandler<T>): Promise<UnlistenFn> {
  return listen<T>(name, (event: Event<T>) => handler(event.payload))
}

export const clientEvents = {
  status: (handler: EventHandler<ClientStatusEvent>) => subscribe(EVT_CLIENT_STATUS, handler),
  phase: (handler: EventHandler<GameflowPhaseEvent>) => subscribe(EVT_GAMEFLOW_PHASE, handler),
  summoner: (handler: EventHandler<CurrentSummoner>) => subscribe(EVT_SUMMONER, handler),
  ranked: (handler: (ranked: RankedStats) => void) =>
    listen<RankedStats>(EVT_CLIENT_RANKED, (event) => handler(event.payload)),
  champSelect: (handler: (summary: ChampSelectSummary | null) => void) =>
    listen<ChampSelectSummary | null>(EVT_CLIENT_CHAMP_SELECT, (event) => handler(event.payload)),
}
