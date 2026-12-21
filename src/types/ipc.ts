/**
 * 与 Rust `companion-model` 一一对应的类型。
 * 修改任何一边的字段时，必须同步修改另一边（Rust 侧统一序列化为 camelCase）。
 */

export type ClientStatus = 'stopped' | 'connecting' | 'connected' | 'disconnected'

/** LCU `/lol-gameflow/v1/gameflow-phase` 的取值。Riot 新增的阶段会以原始字符串透传。 */
export type GameflowPhase =
  | 'None'
  | 'Lobby'
  | 'Matchmaking'
  | 'ReadyCheck'
  | 'ChampSelect'
  | 'GameStart'
  | 'InProgress'
  | 'WaitingForStats'
  | 'PreEndOfGame'
  | 'EndOfGame'
  | 'Reconnect'
  | (string & {})

/** LCU 里各种 id 字段时而是数字、时而是字符串，Rust 侧原样透传 */
export type JsonValue =
  string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue }

export interface CurrentSummoner {
  puuid: string | null
  gameName: string | null
  tagLine: string | null
  displayName: string | null
  summonerId: JsonValue | null
  accountId: JsonValue | null
  summonerLevel: number
  profileIconId: number
  xpSinceLastLevel: number | null
  xpUntilNextLevel: number | null
}

export interface RankedQueue {
  queueType: string
  tier: string
  division: string | null
  leaguePoints: number
  wins: number
  losses: number
}

export interface RankedStats {
  queueMap: RankedQueue[]
}

/** 应用启动或主动刷新时的完整快照 */
export interface ClientSnapshot {
  status: ClientStatus
  port: number | null
  phase: GameflowPhase | null
  summoner: CurrentSummoner | null
  ranked: RankedStats | null
}

export interface ClientStatusEvent {
  status: ClientStatus
  port: number | null
  changedAt: number
}

export interface GameflowPhaseEvent {
  phase: GameflowPhase
  changedAt: number
}

export interface AutoPickSettings {
  enabled: boolean
  championIds: number[]
  lockDelayMs: number
}

export interface AutoBanSettings {
  enabled: boolean
  championIds: number[]
  banDelayMs: number
}

export interface AramBenchSettings {
  enabled: boolean
  wishlistChampionIds: number[]
  grabDelayMs: number
}

export interface PostGameSettings {
  autoHonor: boolean
  autoPlayAgain: boolean
  autoRequeue: boolean
}

export interface AutomationSettings {
  autoAccept: boolean
  autoPick: AutoPickSettings
  autoBan: AutoBanSettings
  aramBench: AramBenchSettings
  postGame: PostGameSettings
  autoRunes: boolean
  jungleTimer: boolean
  autoSendFlashTime: boolean
  voiceBroadcast: boolean
  liveAssistant: boolean
}

/** 写入 LCU 的符文页输入（9 个真实 Riot Perk ID：6 符文 + 3 属性碎片） */
export interface RunePageInput {
  name: string
  primaryStyleId: number
  subStyleId: number
  /** 6 符文 + 3 属性碎片（共 9 个真实 Riot Perk ID） */
  selectedPerkIds: number[]
}

export interface AppliedRunePage {
  id: number
  name: string
  primaryStyleId: number
  subStyleId: number
  selectedPerkIds: number[]
  replacedPageId: number | null
}

export interface ChampSelectSummary {
  localChampionId: number
  localChampionLocked: boolean
  assignedPosition: string | null
  benchEnabled: boolean
  benchChampionIds: number[]
}

export interface MascotSettings {
  avatarId: string
  interactionFrequency: 'quiet' | 'normal' | 'active' | (string & {})
  /** 面板不透明度百分比，70..100，默认 100 */
  uiOpacity: number
}

export interface AppSettings {
  automation: AutomationSettings
  mascot: MascotSettings
}

export type Side = 'blue' | 'red'

export interface TeamSnapshot {
  side: Side
  kills: number
  baronKills: number
  dragonKills: number
  towerKills: number
  inhibitorKills: number
  riftHeraldKills: number
}

export interface PlayerSnapshot {
  side: Side
  summonerName: string
  championName: string
  kills: number
  deaths: number
  assists: number
  creepScore: number
  wardScore: number
  isDead: boolean
  respawnsInSecs: number | null
  kda: number
}

export interface LiveSnapshot {
  gameTimeSecs: number
  mapName: string
  gameMode: string
  teams: TeamSnapshot[]
  players: PlayerSnapshot[]
}

export interface ChampionRecord {
  id: number
  alias: string
  name: string
}

export interface AssetVersion {
  kind: string
  version: string
  updatedAt: number
}

export interface SyncReport {
  kind: string
  fromVersion: string | null
  toVersion: string
  records: number
  updated: boolean
}

/** LCU 真实战绩摘要（`client_get_match_history` 返回），与 Rust `companion-model` 的 camelCase 字段一致 */
export interface MatchSummary {
  gameId: number
  gameCreation: number
  gameDurationSecs: number
  queueId: number
  gameMode: string
  mapId: number
  championId: number
  spell1Id: number
  spell2Id: number
  win: boolean
  kills: number
  deaths: number
  assists: number
  cs: number
  goldEarned: number
  damageDealtToChampions: number
  damageTaken: number
  visionScore: number
  ccTimeSecs: number
  items: number[]
  perkPrimaryStyle: number
  perkSubStyle: number
  champLevel?: number
  teamId?: number
  gameEndedInEarlySurrender?: boolean
  /** 海克斯大乱斗等模式选过的强化符文 ID（LCU playerAugment1..6 非零值） */
  augments?: number[]
}

export interface MatchTeamDetail {
  teamId: number
  win: boolean
  kills: number
  deaths: number
  assists: number
  goldEarned: number
  totalDamageToChampions: number
  towerKills: number
  dragonKills: number
  baronKills: number
  inhibitorKills: number
}

export interface MatchParticipantDetail {
  participantId: number
  teamId: number
  puuid: string | null
  gameName: string | null
  tagLine: string | null
  summonerName: string | null
  profileIconId: number
  championId: number
  champLevel: number
  spell1Id: number
  spell2Id: number
  win: boolean
  kills: number
  deaths: number
  assists: number
  cs: number
  goldEarned: number
  damageDealtToChampions: number
  damageTaken: number
  visionScore: number
  ccTimeSecs: number
  items: number[]
  perkPrimaryStyle: number
  perkSubStyle: number
  /** 0..100 */
  killParticipation: number
  /** 0..100 */
  damageShare: number
  /** 该玩家本局选过的强化符文 ID（LCU playerAugment1..6 非零值） */
  augments?: number[]
}

export interface MatchDetail {
  gameId: number
  gameCreation: number
  gameDurationSecs: number
  queueId: number
  gameMode: string
  mapId: number
  gameEndedInEarlySurrender: boolean
  teams: MatchTeamDetail[]
  participants: MatchParticipantDetail[]
}

export interface SummonerProfile {
  summoner: CurrentSummoner
  ranked: RankedStats | null
}

/** 玩家本地备注（与 Rust `companion-model::PlayerNote` 一致） */
export interface PlayerNote {
  puuid: string
  tag: string
  note: string
  updatedAt: number
}

export type TagKind = 'hot_streak' | 'losing_streak' | 'one_trick' | 'aggressive' | 'steady'

export interface PlayerTag {
  kind: TagKind
  championId?: number
}

export interface ChampionPick {
  championId: number
  games: number
  wins: number
}

export interface PlayerAnalysis {
  puuid: string
  displayName: string | null
  games: number
  wins: number
  winRate: number
  kda: number
  currentStreak: number
  tags: PlayerTag[]
  championPicks: ChampionPick[]
  radar: {
    offense: number
    survival: number
    farm: number
    vision: number
    teamwork: number
    consistency: number
  }
  recentResults: boolean[]
}

export interface ScoutedPlayer {
  puuid: string
  summonerName: string
  profileIconId: number
  side: 'blue' | 'red'
  championId: number
  assignedPosition: string | null
  isSelf: boolean
  ranked: RankedStats | null
  analysis: PlayerAnalysis
  score: number
  tierLabel: string
  premadeGroup: string | null
  note: PlayerNote | null
  historyUnavailable: boolean
}

export interface ScoutingSnapshot {
  stage: 'champ_select' | 'in_game' | 'idle'
  queueId: number
  gameMode: string
  selfSide: 'blue' | 'red'
  blueTeam: ScoutedPlayer[]
  redTeam: ScoutedPlayer[]
  computedInMs: number
}

// —— 大乱斗胜率排行榜与海克斯强化符文（与 Rust companion-model 一致，全部 camelCase） ——

/** 海克斯大乱斗英雄平衡修正（倍率类字段 1 为基准，abilityHaste 为加减值，0 为基准） */
export interface AramBalanceModifier {
  dmgDealt?: number | null
  dmgTaken?: number | null
  healing?: number | null
  shielding?: number | null
  abilityHaste?: number | null
  tenacity?: number | null
  attackSpeed?: number | null
  movementSpeed?: number | null
  energyRegen?: number | null
  manaRegen?: number | null
}

/** 当前版本全英雄大乱斗平衡修正表（key 为英雄 ID 或 Alias 字符串） */
export interface AramBalanceMap {
  patch: string | null
  updatedAt: number
  source: string
  champions: Record<string, AramBalanceModifier>
}

export interface AramChampionRank {
  championId: number
  /** 1..5，0 表示未知 */
  tier: number
  rank: number
  rankPrevPatch: number | null
  /** 0..1 */
  winRate: number
  /** 0..1 */
  pickRate: number
  kda: number
  playCount: number
  roles: string[]
  balance?: AramBalanceModifier | null
}

export interface AramTierList {
  updatedAt: number
  source: string
  champions: AramChampionRank[]
  balancePatch?: string | null
}

export type AugmentRarity = 'silver' | 'gold' | 'prismatic' | (string & {})

export interface AugmentRecord {
  id: number
  apiName: string
  name: string
  description: string
  rarity: AugmentRarity
  iconUrl: string
  isAram: boolean
  tags: string[]
}

export interface AramItemOption {
  ids: number[]
  /** 0..1 */
  winRate: number
  /** 0..1 */
  pickRate: number
  playCount: number
}

export interface AramRuneOption {
  primaryStyleId: number
  subStyleId: number
  /** 9 个真实 Riot Perk ID */
  selectedPerkIds: number[]
  /** 0..1 */
  winRate: number
  /** 0..1 */
  pickRate: number
  playCount: number
}

// —— 英雄实时构筑（召唤师峡谷 / 大乱斗通用，与 Rust `champion_get_build` 一致） ——

export type BuildMode = 'ranked' | 'aram'

export interface ChampionBuild {
  championId: number
  mode: BuildMode | (string & {})
  position: string
  availablePositions: string[]
  updatedAt: number
  source: string
  /** 0..1 */
  winRate: number
  /** 0..1 */
  pickRate: number
  kda: number
  tier: number
  rank: number
  summonerSpells: AramItemOption[]
  starterItems: AramItemOption[]
  boots: AramItemOption[]
  coreItems: AramItemOption[]
  /** 主副加点顺序，如 ["Q", "W", "E"] */
  skillOrder: string[]
  /** 1..15 级逐级加点顺序 */
  skillLevelOrder: string[]
  runeOptions: AramRuneOption[]
}

export interface ChampionAugmentStat {
  augment: AugmentRecord
  /** 0..1 */
  winRate: number
  /** 0..1 */
  pickRate: number
  playCount: number
  inAramPool: boolean
}

export interface AramAugmentGroups {
  silver: ChampionAugmentStat[]
  gold: ChampionAugmentStat[]
  prismatic: ChampionAugmentStat[]
}

export interface AramChampionBuild {
  championId: number
  updatedAt: number
  /** 0..1 */
  winRate: number
  /** 0..1 */
  pickRate: number
  kda: number
  tier: number
  rank: number
  summonerSpells: AramItemOption[]
  starterItems: AramItemOption[]
  boots: AramItemOption[]
  coreItems: AramItemOption[]
  skillOrder: string[]
  runeOptions: AramRuneOption[]
  augments: AramAugmentGroups
  augmentStatsSource: string
  balance?: AramBalanceModifier | null
  balancePatch?: string | null
}

/** 与 Rust `companion_model::Error::code()` 保持一致；未知错误码按 INTERNAL_ERROR 兜底。 */
export type ErrorCode =
  | 'CLIENT_NOT_RUNNING'
  | 'CLIENT_NOT_CONNECTED'
  | 'CONNECTION_LOST'
  | 'LCU_REQUEST_FAILED'
  | 'LCU_HTTP_ERROR'
  | 'LIVE_REQUEST_FAILED'
  | 'PARSE_ERROR'
  | 'STORAGE_ERROR'
  | 'ASSET_ERROR'
  | 'NOT_IMPLEMENTED'
  | 'INTERNAL_ERROR'

export interface IpcError {
  code: ErrorCode | (string & {})
  message: string
}
