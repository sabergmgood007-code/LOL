//! LCU 当前召唤师战绩响应，外层分页和内层对局数组均名为 games。
use companion_model::MatchSummary;
use serde::Deserialize;

#[derive(Deserialize)]
pub(super) struct History {
    games: Page,
}

#[derive(Default, Deserialize)]
#[serde(default, rename_all = "camelCase")]
struct Page {
    games: Vec<Game>,
}

#[derive(Default, Deserialize)]
#[serde(default, rename_all = "camelCase")]
struct Game {
    game_id: i64,
    game_creation: i64,
    game_duration: u64,
    queue_id: i32,
    game_mode: String,
    map_id: i32,
    participants: Vec<Participant>,
}

#[derive(Default, Deserialize)]
#[serde(default, rename_all = "camelCase")]
struct Participant {
    champion_id: i64,
    spell1_id: i32,
    spell2_id: i32,
    stats: Stats,
}

#[derive(Default, Deserialize)]
#[serde(default, rename_all = "camelCase")]
struct Stats {
    win: bool,
    kills: u32,
    deaths: u32,
    assists: u32,
    total_minions_killed: u32,
    neutral_minions_killed: u32,
    gold_earned: u32,
    total_damage_dealt_to_champions: u32,
    total_damage_taken: u32,
    vision_score: u32,
    #[serde(rename = "timeCCingOthers")]
    cc_time: u32,
    item0: i32,
    item1: i32,
    item2: i32,
    item3: i32,
    item4: i32,
    item5: i32,
    item6: i32,
    perk_primary_style: i32,
    perk_sub_style: i32,
}

impl History {
    pub(super) fn summaries(self) -> Vec<MatchSummary> {
        let mut matches: Vec<_> = self
            .games
            .games
            .into_iter()
            .filter_map(Game::summary)
            .collect();
        matches.sort_by_key(|game| std::cmp::Reverse(game.game_creation));
        matches
    }
}

impl Game {
    fn summary(self) -> Option<MatchSummary> {
        // current-summoner 接口将本人放在首位，缺少参赛者的记录不能当作败局。
        let player = self.participants.into_iter().next()?;
        let stats = player.stats;
        Some(MatchSummary {
            game_id: self.game_id,
            game_creation: self.game_creation,
            game_duration_secs: self.game_duration,
            queue_id: self.queue_id,
            game_mode: self.game_mode,
            map_id: self.map_id,
            champion_id: player.champion_id,
            spell1_id: player.spell1_id,
            spell2_id: player.spell2_id,
            win: stats.win,
            kills: stats.kills,
            deaths: stats.deaths,
            assists: stats.assists,
            cs: stats
                .total_minions_killed
                .saturating_add(stats.neutral_minions_killed),
            gold_earned: stats.gold_earned,
            damage_dealt_to_champions: stats.total_damage_dealt_to_champions,
            damage_taken: stats.total_damage_taken,
            vision_score: stats.vision_score,
            cc_time_secs: stats.cc_time,
            items: vec![
                stats.item0,
                stats.item1,
                stats.item2,
                stats.item3,
                stats.item4,
                stats.item5,
                stats.item6,
            ],
            perk_primary_style: stats.perk_primary_style,
            perk_sub_style: stats.perk_sub_style,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn kiwi_and_partial_games_are_sorted_and_mapped() {
        let data: History = serde_json::from_value(serde_json::json!({"games":{"games":[
            {"gameCreation":1,"participants":[{"stats":{"kills":1}}]},
            {"gameCreation":3,"participants":[]},
            {"gameId":123,"gameCreation":2,"gameDuration":901,"queueId":2400,"gameMode":"KIWI","mapId":30,
             "participants":[{"championId":103,"spell1Id":4,"spell2Id":7,"stats":{
                "win":true,"kills":6,"deaths":2,"assists":8,"totalMinionsKilled":50,"neutralMinionsKilled":7,
                "timeCCingOthers":9,"totalDamageDealtToChampions":1234,"totalDamageTaken":4321,
                "goldEarned":4567,"visionScore":8,"perkPrimaryStyle":8000,"perkSubStyle":8100,
                "item0":228002,"item6":3363
             }}]}
        ]}})).unwrap();
        let games = data.summaries();
        assert_eq!(games.len(), 2);
        assert_eq!(games[1].items, vec![0; 7]);
        let game = &games[0];
        assert_eq!(
            (game.game_id, game.queue_id, game.game_mode.as_str()),
            (123, 2400, "KIWI")
        );
        assert_eq!(game.items, [228002, 0, 0, 0, 0, 0, 3363]);
        assert_eq!(
            (game.cs, game.cc_time_secs, game.game_duration_secs),
            (57, 9, 901)
        );
        assert_eq!(
            (game.damage_taken, game.damage_dealt_to_champions),
            (4321, 1234)
        );
        let json = serde_json::to_value(game).unwrap();
        assert_eq!(json["spell1Id"], 4);
        assert_eq!(json["perkSubStyle"], 8100);
    }
}
