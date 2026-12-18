//! `companion-voice` —— 语音模块的事件映射。
//!
//! 目前只负责"什么事件该播哪句语音"这条纯规则；音频解码与播放后端（候选 `rodio`）
//! 还没接入，等有了语音素材再加 [`VoiceCue::audio_path`] 真正指向的文件。

use companion_model::GameflowPhase;

/// 一条语音提示。`id` 同时是语音素材的文件名（不含扩展名）和前端的展示键。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum VoiceCue {
    /// 匹配成功，等待确认
    GameFound,
    /// 进入选人
    ChampSelectStart,
    /// 对局开始
    GameStart,
}

impl VoiceCue {
    pub fn id(&self) -> &'static str {
        match self {
            Self::GameFound => "game_found",
            Self::ChampSelectStart => "champ_select_start",
            Self::GameStart => "game_start",
        }
    }

    /// 素材的相对路径（`assets/voice/` 下），素材到位前仅作约定。
    pub fn audio_path(&self) -> String {
        format!("assets/voice/{}.mp3", self.id())
    }

    /// 阶段变化时应该播报的语音；`prev` 为 `None` 表示应用刚启动时的首个阶段，不播报。
    pub fn from_phase_change(prev: Option<&GameflowPhase>, next: &GameflowPhase) -> Option<Self> {
        let prev = prev?;
        if prev == next {
            return None;
        }
        match next {
            GameflowPhase::ReadyCheck => Some(Self::GameFound),
            GameflowPhase::ChampSelect => Some(Self::ChampSelectStart),
            GameflowPhase::InProgress => Some(Self::GameStart),
            _ => None,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn phase_transitions_map_to_cues() {
        let lobby = GameflowPhase::Lobby;
        assert_eq!(
            VoiceCue::from_phase_change(Some(&lobby), &GameflowPhase::ReadyCheck),
            Some(VoiceCue::GameFound)
        );
        assert_eq!(
            VoiceCue::from_phase_change(Some(&lobby), &GameflowPhase::ChampSelect),
            Some(VoiceCue::ChampSelectStart)
        );
        assert_eq!(
            VoiceCue::from_phase_change(Some(&lobby), &GameflowPhase::InProgress),
            Some(VoiceCue::GameStart)
        );
        assert_eq!(
            VoiceCue::from_phase_change(Some(&lobby), &GameflowPhase::EndOfGame),
            None
        );
    }

    #[test]
    fn first_observed_phase_and_no_op_changes_stay_silent() {
        assert_eq!(
            VoiceCue::from_phase_change(None, &GameflowPhase::ReadyCheck),
            None
        );
        assert_eq!(
            VoiceCue::from_phase_change(Some(&GameflowPhase::Lobby), &GameflowPhase::Lobby),
            None
        );
    }

    #[test]
    fn cue_ids_are_stable_file_names() {
        assert_eq!(
            VoiceCue::GameFound.audio_path(),
            "assets/voice/game_found.mp3"
        );
    }
}
