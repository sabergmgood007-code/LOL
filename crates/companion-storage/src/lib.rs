//! `companion-storage` —— 本地 SQLite 持久化层。
//!
//! 职责：建库、跑迁移、给其他模块提供类型化的读写方法。
//!
//! 连接用 `Mutex` 串行化。这里的查询都是毫秒级的本地读写，直接在同步代码里持锁即可；
//! 将来如果有批量导入这类重操作，由调用方放进阻塞线程再执行。

use std::path::Path;
use std::sync::{Mutex, MutexGuard};
use std::time::Duration;

use companion_model::{
    AppSettings, AssetVersion, AugmentRecord, ChampionRecord, Error, PlayerNote, Result,
    SETTINGS_KEY, asset_kind, now_ms,
};
use rusqlite::{Connection, OptionalExtension, params};
use serde::{Serialize, de::DeserializeOwned};

mod migrations;

/// 把 rusqlite 的错误统一转成 [`Error::Storage`]（保留原始信息）。
/// 两个类型都不在本 crate，无法直接写 `From` 实现，所以用这个辅助函数。
fn db<T>(result: rusqlite::Result<T>) -> Result<T> {
    result.map_err(|e| Error::Storage(e.to_string()))
}

pub struct Storage {
    conn: Mutex<Connection>,
}

impl Storage {
    /// 打开（或创建）数据库文件，并在需要时自动建好父目录、套用迁移。
    pub fn open(path: impl AsRef<Path>) -> Result<Self> {
        let path = path.as_ref();
        if let Some(parent) = path.parent()
            && !parent.as_os_str().is_empty()
            && !parent.exists()
        {
            std::fs::create_dir_all(parent)?;
        }
        Self::init(db(Connection::open(path))?)
    }

    /// 内存库：单元测试和不落盘的场景使用。
    pub fn open_in_memory() -> Result<Self> {
        Self::init(db(Connection::open_in_memory())?)
    }

    fn init(conn: Connection) -> Result<Self> {
        // WAL 让"后台任务写缓存"和"界面读设置"可以同时进行而不互相阻塞。
        // 该 PRAGMA 会返回一行当前模式，所以用 query_row 而不是 execute_batch。
        let _mode: String = db(conn.query_row("PRAGMA journal_mode = WAL", [], |row| row.get(0)))?;
        db(conn.execute_batch("PRAGMA foreign_keys = ON;"))?;
        db(conn.busy_timeout(Duration::from_secs(3)))?;
        let mut conn = conn;
        migrations::apply(&mut conn)?;
        Ok(Self {
            conn: Mutex::new(conn),
        })
    }

    /// 持锁期间拿到的连接归当前调用方独占。即使别的线程在持锁时 panic，也不让整个应用失去存储能力。
    fn lock(&self) -> MutexGuard<'_, Connection> {
        self.conn
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    // —— settings（JSON 值）——

    /// 读取一条 JSON 设置。键不存在返回 `None`；
    /// 键存在但 JSON 损坏则返回错误 —— 不静默当成默认值，避免悄悄覆盖用户数据。
    pub fn get_setting<T: DeserializeOwned>(&self, key: &str) -> Result<Option<T>> {
        let raw: Option<String> =
            self.query_optional("SELECT value FROM settings WHERE key = ?1", [key], |row| {
                row.get(0)
            })?;
        raw.map(|json| serde_json::from_str::<T>(&json).map_err(Error::from))
            .transpose()
    }

    pub fn set_setting<T: Serialize>(&self, key: &str, value: &T) -> Result<()> {
        let json = serde_json::to_string(value)?;
        db(self.lock().execute(
            "INSERT INTO settings (key, value, updated_at) VALUES (?1, ?2, ?3)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
            params![key, json, now_ms()],
        ))?;
        Ok(())
    }

    /// 应用设置；从未保存过时返回默认值。
    pub fn load_settings(&self) -> Result<AppSettings> {
        Ok(self
            .get_setting::<AppSettings>(SETTINGS_KEY)?
            .unwrap_or_default())
    }

    pub fn save_settings(&self, settings: &AppSettings) -> Result<()> {
        self.set_setting(SETTINGS_KEY, settings)
    }

    // —— asset_versions ——

    pub fn asset_versions(&self) -> Result<Vec<AssetVersion>> {
        let conn = self.lock();
        let mut stmt =
            db(conn.prepare("SELECT kind, version, updated_at FROM asset_versions ORDER BY kind"))?;
        let rows = db(stmt.query_map([], asset_version_from_row))?;
        rows.map(db).collect()
    }

    pub fn asset_version(&self, kind: &str) -> Result<Option<String>> {
        self.query_optional(
            "SELECT version FROM asset_versions WHERE kind = ?1",
            [kind],
            |row| row.get(0),
        )
    }

    pub fn set_asset_version(&self, kind: &str, version: &str) -> Result<()> {
        db(self.lock().execute(
            "INSERT INTO asset_versions (kind, version, updated_at) VALUES (?1, ?2, ?3)
             ON CONFLICT(kind) DO UPDATE SET version = excluded.version, updated_at = excluded.updated_at",
            params![kind, version, now_ms()],
        ))?;
        Ok(())
    }

    pub fn replace_augments(&self, records: &[AugmentRecord]) -> Result<()> {
        let mut conn = self.lock();
        let tx = db(conn.transaction())?;
        db(tx.execute("DELETE FROM augments", []))?;
        {
            let mut stmt=db(tx.prepare("INSERT INTO augments (id,api_name,name,description,rarity,icon_url,is_aram,tags) VALUES (?,?,?,?,?,?,?,?)"))?;
            for a in records {
                db(stmt.execute(params![
                    a.id,
                    a.api_name,
                    a.name,
                    a.description,
                    a.rarity,
                    a.icon_url,
                    a.is_aram,
                    serde_json::to_string(&a.tags)?
                ]))?;
            }
        }
        db(tx.execute("INSERT OR REPLACE INTO asset_versions(kind,version,updated_at) VALUES ('augment','latest',?)",[now_ms()]))?;
        db(tx.commit())
    }

    pub fn list_augments(&self, aram_only: bool) -> Result<Vec<AugmentRecord>> {
        let conn = self.lock();
        let mut stmt=db(conn.prepare("SELECT id,api_name,name,description,rarity,icon_url,is_aram,tags FROM augments WHERE NOT ? OR is_aram ORDER BY id"))?;
        let mut rows = db(stmt.query([aram_only]))?;
        let mut records = Vec::new();
        while let Some(r) = db(rows.next())? {
            records.push(AugmentRecord {
                id: db(r.get(0))?,
                api_name: db(r.get(1))?,
                name: db(r.get(2))?,
                description: db(r.get(3))?,
                rarity: db(r.get(4))?,
                icon_url: db(r.get(5))?,
                is_aram: db(r.get(6))?,
                tags: serde_json::from_str(&db(r.get::<_, String>(7))?)?,
            });
        }
        Ok(records)
    }

    pub fn get_meta_cache(&self, key: &str) -> Result<Option<(String, i64)>> {
        self.query_optional(
            "SELECT payload,fetched_at FROM meta_cache WHERE cache_key=?",
            [key],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
    }

    pub fn set_meta_cache(&self, key: &str, payload: &str) -> Result<()> {
        db(self.lock().execute(
            "INSERT OR REPLACE INTO meta_cache(cache_key,payload,fetched_at) VALUES (?,?,?)",
            params![key, payload, now_ms()],
        ))?;
        Ok(())
    }

    // —— champions ——

    /// 整表替换英雄静态表，并在同一个事务里记录数据版本：两者要么同时生效，要么都不生效。
    pub fn replace_champions(&self, version: &str, records: &[ChampionRecord]) -> Result<()> {
        let mut conn = self.lock();
        let tx = db(conn.transaction())?;
        db(tx.execute("DELETE FROM champions", []))?;
        {
            let mut stmt = db(tx.prepare(
                "INSERT INTO champions (id, alias, name, version) VALUES (?1, ?2, ?3, ?4)",
            ))?;
            for record in records {
                db(stmt.execute(params![record.id, record.alias, record.name, version]))?;
            }
        }
        db(tx.execute(
            "INSERT INTO asset_versions (kind, version, updated_at) VALUES (?1, ?2, ?3)
             ON CONFLICT(kind) DO UPDATE SET version = excluded.version, updated_at = excluded.updated_at",
            params![asset_kind::CHAMPION, version, now_ms()],
        ))?;
        db(tx.commit())?;
        Ok(())
    }

    pub fn champions(&self) -> Result<Vec<ChampionRecord>> {
        let conn = self.lock();
        let mut stmt = db(conn.prepare("SELECT id, alias, name FROM champions ORDER BY id"))?;
        let rows = db(stmt.query_map([], champion_from_row))?;
        rows.map(db).collect()
    }

    pub fn champion(&self, id: i64) -> Result<Option<ChampionRecord>> {
        self.query_optional(
            "SELECT id, alias, name FROM champions WHERE id = ?1",
            [id],
            champion_from_row,
        )
    }

    // —— player_notes ——

    pub fn player_note(&self, puuid: &str) -> Result<Option<PlayerNote>> {
        self.query_optional(
            "SELECT puuid, tag, note, updated_at FROM player_notes WHERE puuid = ?1",
            [puuid],
            Self::read_note,
        )
    }
    fn read_note(row: &rusqlite::Row<'_>) -> rusqlite::Result<PlayerNote> {
        Ok(PlayerNote {
            puuid: row.get(0)?,
            tag: row.get(1)?,
            note: row.get(2)?,
            updated_at: row.get(3)?,
        })
    }
    pub fn list_notes(&self) -> Result<Vec<PlayerNote>> {
        let conn = self.lock();
        let mut stmt = db(conn.prepare(
            "SELECT puuid,tag,note,updated_at FROM player_notes ORDER BY updated_at DESC,puuid",
        ))?;
        db(db(stmt.query_map([], Self::read_note))?.collect())
    }
    pub fn get_notes_batch(&self, puuids: &[String]) -> Result<Vec<PlayerNote>> {
        if puuids.is_empty() {
            return Ok(vec![]);
        }
        let ids = serde_json::to_string(puuids)?;
        let conn = self.lock();
        let mut stmt=db(conn.prepare("SELECT puuid,tag,note,updated_at FROM player_notes WHERE puuid IN (SELECT value FROM json_each(?1)) ORDER BY puuid"))?;
        db(db(stmt.query_map([ids], Self::read_note))?.collect())
    }
    pub fn delete_note(&self, puuid: &str) -> Result<()> {
        db(self
            .lock()
            .execute("DELETE FROM player_notes WHERE puuid=?1", [puuid.trim()]))?;
        Ok(())
    }
    pub fn set_player_note(&self, puuid: &str, tag: &str, note: &str) -> Result<()> {
        self.upsert_note(puuid, tag, note).map(drop)
    }
    pub fn upsert_note(&self, puuid: &str, tag: &str, note: &str) -> Result<PlayerNote> {
        let puuid = puuid.trim();
        if puuid.is_empty() {
            return Err(Error::Parse("PUUID 不能为空".into()));
        }
        db(self.lock().query_row(
            "INSERT INTO player_notes(puuid,tag,note,updated_at) VALUES (?1,?2,?3,?4)
ON CONFLICT(puuid) DO UPDATE SET tag=excluded.tag,note=excluded.note,updated_at=excluded.updated_at
RETURNING puuid,tag,note,updated_at",
            params![puuid, tag.trim(), note.trim(), now_ms()],
            Self::read_note,
        ))
    }

    // —— match_cache ——

    /// 取缓存的原始对局 JSON；没有则返回 `None`，由调用方去请求接口。
    pub fn match_cache_get(&self, puuid: &str, game_id: &str) -> Result<Option<String>> {
        self.query_optional(
            "SELECT payload FROM match_cache WHERE puuid = ?1 AND game_id = ?2",
            params![puuid, game_id],
            |row| row.get(0),
        )
    }

    pub fn match_cache_put(&self, puuid: &str, game_id: &str, payload_json: &str) -> Result<()> {
        db(self.lock().execute(
            "INSERT INTO match_cache (puuid, game_id, payload, fetched_at) VALUES (?1, ?2, ?3, ?4)
             ON CONFLICT(puuid, game_id) DO UPDATE SET payload = excluded.payload, fetched_at = excluded.fetched_at",
            params![puuid, game_id, payload_json, now_ms()],
        ))?;
        Ok(())
    }

    /// 执行至多返回一行的查询；没有匹配行时返回 `None`。
    fn query_optional<T>(
        &self,
        sql: &str,
        params: impl rusqlite::Params,
        map: fn(&rusqlite::Row<'_>) -> rusqlite::Result<T>,
    ) -> Result<Option<T>> {
        db(self.lock().query_row(sql, params, map).optional())
    }

    /// 需要自己写 SQL 时使用（只读、读写都可以），连接已处于锁保护之下。
    pub fn with_conn<T>(&self, f: impl FnOnce(&Connection) -> rusqlite::Result<T>) -> Result<T> {
        let conn = self.lock();
        db(f(&conn))
    }
}

fn asset_version_from_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<AssetVersion> {
    Ok(AssetVersion {
        kind: row.get(0)?,
        version: row.get(1)?,
        updated_at: row.get(2)?,
    })
}

fn champion_from_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<ChampionRecord> {
    Ok(ChampionRecord {
        id: row.get(0)?,
        alias: row.get(1)?,
        name: row.get(2)?,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn temp_db_path(tag: &str) -> PathBuf {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        std::env::temp_dir().join(format!(
            "companion-storage-{tag}-{}-{nanos}.sqlite",
            std::process::id()
        ))
    }

    fn remove_db(path: &Path) {
        for suffix in ["", "-wal", "-shm"] {
            let _ = std::fs::remove_file(PathBuf::from(path).with_file_name(format!(
                "{}{suffix}",
                path.file_name().unwrap().to_string_lossy()
            )));
        }
    }

    #[derive(Debug, Clone, PartialEq, serde::Serialize, serde::Deserialize)]
    struct WindowState {
        width: u32,
        theme: String,
    }

    #[test]
    fn aram_storage() {
        let s = Storage::open_in_memory().unwrap();
        let a = AugmentRecord {
            id: 1,
            is_aram: true,
            tags: vec!["伤害".into()],
            ..Default::default()
        };
        s.replace_augments(&[a.clone(), AugmentRecord::default()])
            .unwrap();
        assert_eq!(s.list_augments(false).unwrap().len(), 2);
        assert_eq!(s.list_augments(true).unwrap(), [a]);
        assert!(s.get_meta_cache("k").unwrap().is_none());
        s.set_meta_cache("k", "a").unwrap();
        s.set_meta_cache("k", "b").unwrap();
        let (payload, time) = s.get_meta_cache("k").unwrap().unwrap();
        assert_eq!(payload, "b");
        assert!(time > 0);
    }
    #[test]
    fn settings_round_trip_and_missing_key() {
        let storage = Storage::open_in_memory().unwrap();
        assert_eq!(storage.load_settings().unwrap(), AppSettings::default());

        let state = WindowState {
            width: 1120,
            theme: "sakura".into(),
        };
        storage.set_setting("ui.window", &state).unwrap();
        assert_eq!(
            storage.get_setting::<WindowState>("ui.window").unwrap(),
            Some(state)
        );
        assert_eq!(storage.get_setting::<WindowState>("ui.nope").unwrap(), None);
    }

    #[test]
    fn app_settings_persist() {
        let storage = Storage::open_in_memory().unwrap();
        let settings = AppSettings {
            automation: companion_model::AutomationSettings {
                auto_accept: true,
                auto_runes: true,
                ..Default::default()
            },
            mascot: companion_model::MascotSettings {
                ui_opacity: 87,
                ..Default::default()
            },
        };
        storage.save_settings(&settings).unwrap();
        assert_eq!(storage.load_settings().unwrap(), settings);
    }

    #[test]
    fn corrupt_setting_json_is_an_error_not_a_default() {
        let storage = Storage::open_in_memory().unwrap();
        storage
            .set_setting("broken", &"not json for a struct")
            .unwrap();
        let err = storage.get_setting::<WindowState>("broken").unwrap_err();
        assert_eq!(err.code(), "PARSE_ERROR");
    }

    #[test]
    fn champions_replace_and_version_in_one_transaction() {
        let storage = Storage::open_in_memory().unwrap();
        assert_eq!(storage.asset_version(asset_kind::CHAMPION).unwrap(), None);

        let records = vec![
            ChampionRecord {
                id: 103,
                alias: "Ahri".into(),
                name: "阿狸".into(),
            },
            ChampionRecord {
                id: 64,
                alias: "LeeSin".into(),
                name: "盲僧".into(),
            },
        ];
        storage.replace_champions("15.24.1", &records).unwrap();
        assert_eq!(storage.champions().unwrap()[0].id, 64, "ordered by id");
        assert_eq!(storage.champion(103).unwrap(), Some(records[0].clone()));
        assert_eq!(
            storage
                .asset_version(asset_kind::CHAMPION)
                .unwrap()
                .as_deref(),
            Some("15.24.1")
        );

        // 重新同步后旧数据被整体替换
        storage.replace_champions("15.25.1", &records[..1]).unwrap();
        assert_eq!(storage.champions().unwrap().len(), 1);
        assert_eq!(storage.champion(64).unwrap(), None);
    }

    #[test]
    fn notes_crud_and_batch() {
        let db = Storage::open_in_memory().unwrap();
        assert!(db.upsert_note(" ", "", "").is_err());
        assert!(db.get_notes_batch(&[]).unwrap().is_empty());
        db.upsert_note("a", "", "").unwrap();
        db.upsert_note("b", "", "").unwrap();
        db.lock()
            .execute("UPDATE player_notes SET updated_at=0", [])
            .unwrap();
        let saved = db.upsert_note(" b ", " 好 ", " 队友 ").unwrap();
        assert_eq!(
            (&*saved.puuid, &*saved.tag, &*saved.note),
            ("b", "好", "队友")
        );
        let all = db.list_notes().unwrap();
        assert_eq!(all.len(), 2);
        assert_eq!(all[0], saved);
        assert_eq!(
            db.get_notes_batch(&["b".into(), "missing".into(), "b".into()])
                .unwrap(),
            vec![saved]
        );
        db.delete_note("b").unwrap();
        assert!(db.player_note("b").unwrap().is_none());
    }
    #[test]
    fn notes_and_match_cache_round_trip() {
        let storage = Storage::open_in_memory().unwrap();
        assert_eq!(storage.player_note("p1").unwrap(), None);
        storage
            .set_player_note("p1", "高手", "打野节奏很好")
            .unwrap();
        let note = storage.player_note("p1").unwrap().unwrap();
        assert_eq!(
            (note.tag.as_str(), note.note.as_str()),
            ("高手", "打野节奏很好")
        );

        assert_eq!(storage.match_cache_get("p1", "g1").unwrap(), None);
        storage.match_cache_put("p1", "g1", "{\"a\":1}").unwrap();
        storage.match_cache_put("p1", "g1", "{\"a\":2}").unwrap();
        assert_eq!(
            storage.match_cache_get("p1", "g1").unwrap().as_deref(),
            Some("{\"a\":2}")
        );
    }

    #[test]
    fn file_database_survives_reopen_without_losing_data() {
        let path = temp_db_path("reopen");
        remove_db(&path);
        {
            let storage = Storage::open(&path).unwrap();
            storage
                .set_setting(
                    "ui.window",
                    &WindowState {
                        width: 800,
                        theme: "mint".into(),
                    },
                )
                .unwrap();
        }
        let storage = Storage::open(&path).unwrap();
        assert_eq!(
            storage
                .get_setting::<WindowState>("ui.window")
                .unwrap()
                .unwrap()
                .width,
            800
        );
        remove_db(&path);
    }
}
