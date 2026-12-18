use super::LcuClient;
use companion_model::{Error, Result};
use serde::{Deserialize, Deserializer};

fn nullable<'de, T: Deserialize<'de> + Default, D: Deserializer<'de>>(
    d: D,
) -> std::result::Result<T, D::Error> {
    Ok(Option::<T>::deserialize(d)?.unwrap_or_default())
}

#[derive(Debug, Default, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct GameflowSession {
    #[serde(deserialize_with = "nullable")]
    pub phase: String,
    #[serde(deserialize_with = "nullable")]
    pub game_data: GameData,
}

#[derive(Debug, Default, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct GameData {
    #[serde(deserialize_with = "nullable")]
    pub queue: Queue,
    #[serde(deserialize_with = "nullable")]
    pub team_one: Vec<Member>,
    #[serde(deserialize_with = "nullable")]
    pub team_two: Vec<Member>,
}

#[derive(Debug, Default, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Queue {
    #[serde(deserialize_with = "nullable")]
    pub id: i32,
    #[serde(deserialize_with = "nullable")]
    pub game_mode: String,
}

#[derive(Debug, Default, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Member {
    #[serde(deserialize_with = "nullable")]
    pub puuid: String,
    #[serde(deserialize_with = "nullable")]
    pub summoner_name: String,
    #[serde(deserialize_with = "nullable", alias = "gameName")]
    pub riot_id_game_name: String,
    #[serde(deserialize_with = "nullable", alias = "tagLine")]
    pub riot_id_tag_line: String,
    #[serde(deserialize_with = "nullable")]
    pub champion_id: i64,
    #[serde(deserialize_with = "nullable")]
    pub profile_icon_id: u64,
    #[serde(deserialize_with = "nullable")]
    pub selected_position: Option<String>,
}

impl LcuClient {
    pub async fn gameflow_session(&self) -> Result<GameflowSession> {
        self.get_json("/lol-gameflow/v1/session").await
    }

    pub async fn send_champ_select_message(&self, message: &str) -> Result<()> {
        #[derive(Deserialize)]
        struct Conversation {
            id: Option<String>,
            r#type: Option<String>,
        }
        let conversations: Vec<Conversation> = self.get_json("/lol-chat/v1/conversations").await?;
        let id = conversations
            .into_iter()
            .filter(|c| c.r#type.as_deref() == Some("championSelect"))
            .filter_map(|c| c.id)
            .find(|id| !id.trim().is_empty())
            .ok_or_else(|| Error::LcuRequest("未找到选人聊天会话".into()))?;
        let mut url = reqwest::Url::parse("https://localhost/lol-chat/v1/conversations").unwrap();
        url.path_segments_mut().unwrap().push(&id).push("messages");
        self.post_json(url.path(), &serde_json::json!({"body":message}))
            .await
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn gameflow_session_fields() {
        let session:GameflowSession=serde_json::from_value(serde_json::json!({"phase":"InProgress","gameData":{"queue":{"id":420,"gameMode":"CLASSIC"},"teamOne":[{"puuid":"p","summonerName":null,"riotIdGameName":"玩家","riotIdTagLine":"国服","profileIconId":8,"championId":99,"selectedPosition":"middle"}],"teamTwo":null}})).unwrap();
        assert_eq!(session.phase, "InProgress");
        let data = session.game_data;
        assert_eq!(
            (data.queue.id, data.queue.game_mode.as_str()),
            (420, "CLASSIC")
        );
        let m = &data.team_one[0];
        assert_eq!(
            (&*m.puuid, &*m.riot_id_game_name, &*m.riot_id_tag_line),
            ("p", "玩家", "国服")
        );
        assert_eq!(
            (
                m.champion_id,
                m.profile_icon_id,
                m.selected_position.as_deref()
            ),
            (99, 8, Some("middle"))
        );
        assert!(data.team_two.is_empty());
        assert!(
            serde_json::from_str::<GameflowSession>("{}")
                .unwrap()
                .game_data
                .team_one
                .is_empty()
        );
    }
}
