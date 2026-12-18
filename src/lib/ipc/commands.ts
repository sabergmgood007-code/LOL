import { invoke } from '@tauri-apps/api/core'
import type {
  AppSettings,
  AssetVersion,
  ChampionRecord,
  ClientSnapshot,
  LiveSnapshot,
  MatchDetail,
  MatchSummary,
  SummonerProfile,
  SyncReport,
} from '@/types/ipc'

/**
 * 命令名与 Rust 侧 `#[tauri::command]` 的函数名一一对应。
 * 界面代码只经由这里的具名函数调用，不直接写命令字符串。
 */
export const clientCommands = {
  snapshot: () => invoke<ClientSnapshot>('client_get_snapshot'),
  refresh: () => invoke<ClientSnapshot>('client_refresh'),
  acceptReadyCheck: () => invoke<void>('client_accept_ready_check'),
  matchHistory: (count = 20) => invoke<MatchSummary[]>('client_get_match_history', { count }),
  lookupSummoner: (query: string) => invoke<SummonerProfile>('client_lookup_summoner', { query }),
  summonerMatches: (params: { puuid?: string | null; begIndex?: number; endIndex?: number }) =>
    invoke<MatchSummary[]>('client_get_summoner_matches', params),
  matchDetail: (gameId: number) => invoke<MatchDetail>('client_get_match_detail', { gameId }),
}

export const settingsCommands = {
  get: () => invoke<AppSettings>('settings_get'),
  update: (settings: AppSettings) => invoke<AppSettings>('settings_update', { settings }),
}

export const liveCommands = {
  snapshot: () => invoke<LiveSnapshot>('live_get_snapshot'),
}

export const assetsCommands = {
  versions: () => invoke<AssetVersion[]>('assets_get_versions'),
  listChampions: () => invoke<ChampionRecord[]>('assets_list_champions'),
  syncChampions: () => invoke<SyncReport>('assets_sync_champions'),
}
