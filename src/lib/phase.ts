import type { ClientStatus, CurrentSummoner, GameflowPhase } from '@/types/ipc'

/** 把 LCU 的十来个阶段归并成界面上的 5 个环节 */
export type Stage = 'idle' | 'queueing' | 'picking' | 'playing' | 'settling'

export type MascotMood = 'sleepy' | 'idle' | 'alert' | 'focused' | 'cheerful'

export const STAGES: ReadonlyArray<{ id: Stage; label: string }> = [
  { id: 'idle', label: '大厅' },
  { id: 'queueing', label: '匹配' },
  { id: 'picking', label: '选人' },
  { id: 'playing', label: '对局' },
  { id: 'settling', label: '结算' },
]

const STAGE_BY_PHASE: Record<string, Stage> = {
  None: 'idle',
  Lobby: 'idle',
  Matchmaking: 'queueing',
  ReadyCheck: 'queueing',
  ChampSelect: 'picking',
  GameStart: 'picking',
  InProgress: 'playing',
  Reconnect: 'playing',
  WaitingForStats: 'settling',
  PreEndOfGame: 'settling',
  EndOfGame: 'settling',
}

const PHASE_LABEL: Record<string, string> = {
  None: '空闲',
  Lobby: '在大厅',
  Matchmaking: '匹配中',
  ReadyCheck: '等待确认对局',
  ChampSelect: '选人中',
  GameStart: '即将进入对局',
  InProgress: '对局进行中',
  WaitingForStats: '等待战绩结算',
  PreEndOfGame: '对局结束',
  EndOfGame: '已返回大厅',
  Reconnect: '重新连接中',
}

/** 未知的阶段（Riot 新增的）归到大厅，不改变界面结构 */
export function stageOf(phase: GameflowPhase | null): Stage {
  return (phase && STAGE_BY_PHASE[phase]) || 'idle'
}

export function isInGame(phase: GameflowPhase | null): boolean {
  return phase === 'InProgress' || phase === 'Reconnect'
}

export function phaseLabel(phase: GameflowPhase | null): string {
  if (!phase) return '尚未同步'
  return PHASE_LABEL[phase] ?? phase
}

/** 看板娘的表情：由连接状态和游戏阶段共同决定 */
export function mascotMood(status: ClientStatus, phase: GameflowPhase | null): MascotMood {
  if (status !== 'connected') return 'sleepy'
  switch (stageOf(phase)) {
    case 'queueing':
      return 'alert'
    case 'picking':
    case 'playing':
      return 'focused'
    case 'settling':
      return 'cheerful'
    default:
      return 'idle'
  }
}

/** 看板娘的台词 */
export function mascotLine(status: ClientStatus, phase: GameflowPhase | null): string {
  switch (status) {
    case 'stopped':
      return '打开英雄联盟客户端后，我会自动连上它。'
    case 'connecting':
      return '找到客户端了，正在握手……'
    case 'disconnected':
      return '刚刚断开了，客户端重新就绪后我会再连一次。'
    case 'connected':
      break
  }
  switch (stageOf(phase)) {
    case 'queueing':
      return '正在排队。匹配成功我会提醒你，需要的话也可以帮你自动接受。'
    case 'picking':
      return '选人阶段。对面的底细我正在帮你查。'
    case 'playing':
      return '对局进行中，专注打，别看我了。'
    case 'settling':
      return '打完了。休息一下，看看这局的数据吧。'
    default:
      return '今天想玩点什么？排位还是来一把大乱斗？'
  }
}

/** 展示名：优先 `gameName#tagLine`，国服没有 tagLine 时退回 `displayName` */
export function summonerDisplayName(summoner: CurrentSummoner): string {
  const game = summoner.gameName?.trim()
  const tag = summoner.tagLine?.trim()
  if (game && tag) return `${game}#${tag}`
  return game || summoner.displayName?.trim() || '未知召唤师'
}

const TIER_LABEL: Record<string, string> = {
  IRON: '坚韧黑铁',
  BRONZE: '英勇黄铜',
  SILVER: '不屈白银',
  GOLD: '荣耀黄金',
  PLATINUM: '华贵铂金',
  EMERALD: '流光翡翠',
  DIAMOND: '璀璨钻石',
  MASTER: '超凡大师',
  GRANDMASTER: '傲世宗师',
  CHALLENGER: '最强王者',
}
const ROMAN_LABEL: Record<string, string> = { I: 'Ⅰ', II: 'Ⅱ', III: 'Ⅲ', IV: 'Ⅳ' }

/** 段位文案，例如 `流光翡翠 Ⅱ · 37 胜点`；未定级返回 null */
export function rankLabel(queue: { tier: string; division: string | null; leaguePoints: number } | null): string | null {
  if (!queue || queue.tier === '' || queue.tier === 'UNRANKED') return null
  const tier = TIER_LABEL[queue.tier] ?? queue.tier
  const division = (queue.division && ROMAN_LABEL[queue.division]) || queue.division
  return division ? `${tier} ${division} · ${queue.leaguePoints} 胜点` : `${tier} · ${queue.leaguePoints} 胜点`
}
