//! 数据库迁移。只追加、不修改已发布过的迁移脚本。

use crate::db;
use companion_model::Result;
use rusqlite::Connection;

struct Migration {
    version: u32,
    name: &'static str,
    sql: &'static str,
}

const MIGRATIONS: &[Migration] = &[
    Migration {
        version: 1,
        name: "init",
        sql: SCHEMA_V1,
    },
    Migration {
        version: 2,
        name: "aram",
        sql: r#"
CREATE TABLE augments (
 id INTEGER PRIMARY KEY, api_name TEXT NOT NULL, name TEXT NOT NULL,
 description TEXT NOT NULL, rarity TEXT NOT NULL, icon_url TEXT NOT NULL,
 is_aram INTEGER NOT NULL, tags TEXT NOT NULL
);
CREATE TABLE meta_cache (
 cache_key TEXT PRIMARY KEY, payload TEXT NOT NULL, fetched_at INTEGER NOT NULL
);
"#,
    },
];

/// 按 `PRAGMA user_version` 找到当前位置，把之后的迁移逐个套上。
/// 每个迁移一个事务：要么完整生效，要么不留痕迹。
pub fn apply(conn: &mut Connection) -> Result<()> {
    let current: u32 = db(conn.query_row("PRAGMA user_version", [], |row| row.get(0)))?;
    for migration in MIGRATIONS.iter().filter(|m| m.version > current) {
        let tx = db(conn.transaction())?;
        db(tx.execute_batch(migration.sql))?;
        db(tx.pragma_update(None, "user_version", migration.version))?;
        db(tx.commit())?;
        tracing::info!(
            version = migration.version,
            name = migration.name,
            "applied migration"
        );
    }
    Ok(())
}

const SCHEMA_V1: &str = r#"
-- 通用键值设置，value 是 JSON
CREATE TABLE settings (
    key        TEXT PRIMARY KEY,
    value      TEXT NOT NULL,
    updated_at INTEGER NOT NULL
);

-- 玩家黑名单 / 备注，按 PUUID 主键
CREATE TABLE player_notes (
    puuid      TEXT PRIMARY KEY,
    tag        TEXT NOT NULL DEFAULT '',
    note       TEXT NOT NULL DEFAULT '',
    updated_at INTEGER NOT NULL
);

-- 战绩原始数据缓存：先查本地，未命中再请求接口
CREATE TABLE match_cache (
    puuid      TEXT NOT NULL,
    game_id    TEXT NOT NULL,
    payload    TEXT NOT NULL,
    fetched_at INTEGER NOT NULL,
    PRIMARY KEY (puuid, game_id)
) WITHOUT ROWID;

-- 英雄静态表
CREATE TABLE champions (
    id      INTEGER PRIMARY KEY,
    alias   TEXT NOT NULL,
    name    TEXT NOT NULL,
    version TEXT NOT NULL
);

-- 各类静态资源的本地版本号
CREATE TABLE asset_versions (
    kind       TEXT PRIMARY KEY,
    version    TEXT NOT NULL,
    updated_at INTEGER NOT NULL
);
"#;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn migrate_existing_v1() {
        let mut conn = Connection::open_in_memory().unwrap();
        conn.execute_batch(SCHEMA_V1).unwrap();
        conn.execute_batch("PRAGMA user_version=1; INSERT INTO settings VALUES ('old','true',1);")
            .unwrap();
        apply(&mut conn).unwrap();
        assert_eq!(
            conn.query_row("SELECT value FROM settings WHERE key='old'", [], |r| r
                .get::<_, String>(
                0
            ))
            .unwrap(),
            "true"
        );
        conn.execute_batch("SELECT * FROM augments; SELECT * FROM meta_cache;")
            .unwrap();
    }
    #[test]
    fn migration_versions_strictly_increase() {
        assert!(MIGRATIONS.iter().all(|m| !m.sql.trim().is_empty()));
        for pair in MIGRATIONS.windows(2) {
            assert!(
                pair[0].version < pair[1].version,
                "migration versions must increase"
            );
        }
    }

    #[test]
    fn migration_sets_user_version_and_is_not_reapplied() {
        let mut conn = Connection::open_in_memory().unwrap();
        apply(&mut conn).unwrap();
        let v: u32 = conn
            .query_row("PRAGMA user_version", [], |r| r.get(0))
            .unwrap();
        assert_eq!(v, MIGRATIONS.last().unwrap().version);
        // 再跑一次不应报错，也不应重建表（重建会清空数据）。
        conn.execute(
            "INSERT INTO settings (key, value, updated_at) VALUES ('k', '1', 0)",
            [],
        )
        .unwrap();
        apply(&mut conn).unwrap();
        let n: u32 = conn
            .query_row("SELECT count(*) FROM settings WHERE key = 'k'", [], |r| {
                r.get(0)
            })
            .unwrap();
        assert_eq!(n, 1);
    }
}
