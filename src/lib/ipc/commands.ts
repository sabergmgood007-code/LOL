import { invoke } from '@tauri-apps/api/core'
import type {
  AppSettings,
  AppliedRunePage,
  AramBalanceMap,
  AramChampionBuild,
  AramTierList,
  AssetVersion,
  AugmentRecord,
  BuildMode,
  ChampionBuild,
  ChampionRecord,
  ChampSelectSummary,
  ClientSnapshot,
  LiveSnapshot,
  MatchDetail,
  MatchSummary,
  PlayerNote,
  RunePageInput,
  ScoutingSnapshot,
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
  sendChampSelectMessage: (message: string) =>
    invoke<void>('client_send_champ_select_message', { message }),
  applyRunePage: (page: RunePageInput) =>
    invoke<AppliedRunePage>('client_apply_rune_page', { page }),
  champSelect: () => invoke<ChampSelectSummary | null>('client_get_champ_select'),
  swapBenchChampion: (championId: number) =>
    invoke<void>('client_swap_bench_champion', { championId }),
}

export const settingsCommands = {
  get: () => invoke<AppSettings>('settings_get'),
  update: (settings: AppSettings) => invoke<AppSettings>('settings_update', { settings }),
}

export const liveCommands = {
  snapshot: () => invoke<LiveSnapshot>('live_get_snapshot'),
  scouting: () => invoke<ScoutingSnapshot>('live_get_scouting'),
}

export const notesCommands = {
  list: () => invoke<PlayerNote[]>('notes_list'),
  getBatch: (puuids: string[]) => invoke<PlayerNote[]>('notes_get_batch', { puuids }),
  upsert: (puuid: string, tag: string, note: string) =>
    invoke<PlayerNote>('notes_upsert', { puuid, tag, note }),
  delete: (puuid: string) => invoke<void>('notes_delete', { puuid }),
}

export const assetsCommands = {
  versions: () => invoke<AssetVersion[]>('assets_get_versions'),
  listChampions: () => invoke<ChampionRecord[]>('assets_list_champions'),
  syncChampions: () => invoke<SyncReport>('assets_sync_champions'),
}

export const championCommands = {
  build: (params: {
    championId: number
    mode?: BuildMode
    position?: string | null
    forceRefresh?: boolean
  }) => invoke<ChampionBuild>('champion_get_build', params),
}

export const aramCommands = {
  tierList: (forceRefresh = false) => invoke<AramTierList>('aram_get_tier_list', { forceRefresh }),
  championBuild: (championId: number, forceRefresh = false) =>
    invoke<AramChampionBuild>('aram_get_champion_build', { championId, forceRefresh }),
  listAugments: (aramOnly = true) => invoke<AugmentRecord[]>('aram_list_augments', { aramOnly }),
  syncAugments: () => invoke<SyncReport>('aram_sync_augments'),
  balanceMap: (forceRefresh = false) =>
    invoke<AramBalanceMap>('aram_get_balance_map', { forceRefresh }),
}
