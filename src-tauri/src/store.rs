use crate::model::Document;
use rusqlite::{params, Connection};
use std::{
    path::Path,
    sync::{Condvar, Mutex},
};

pub struct Store {
    pub connection: Mutex<Connection>,
    pub wake: (Mutex<bool>, Condvar),
}
impl Store {
    pub fn open(path: &Path) -> Result<Self, String> {
        let connection = Connection::open(path).map_err(|e| e.to_string())?;
        let version: i64 = connection
            .query_row("PRAGMA user_version", [], |r| r.get(0))
            .map_err(|e| e.to_string())?;
        if version > 1 {
            return Err("数据库由更新版本的 ToTask 创建，请升级应用后重试".into());
        }
        connection
            .busy_timeout(std::time::Duration::from_secs(5))
            .map_err(|e| e.to_string())?;
        connection.execute_batch("PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA foreign_keys=ON;
            CREATE TABLE IF NOT EXISTS app_state (id INTEGER PRIMARY KEY CHECK(id=1), document TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS reminder_deliveries (key TEXT PRIMARY KEY, delivered_at INTEGER NOT NULL);
            CREATE TABLE IF NOT EXISTS restore_backups (id INTEGER PRIMARY KEY AUTOINCREMENT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, document TEXT NOT NULL);
            PRAGMA user_version=1;").map_err(|e| e.to_string())?;
        connection
            .execute(
                "INSERT OR IGNORE INTO app_state(id, document) VALUES(1, ?1)",
                [serde_json::to_string(&Document::default()).map_err(|e| e.to_string())?],
            )
            .map_err(|e| e.to_string())?;
        Ok(Self {
            connection: Mutex::new(connection),
            wake: (Mutex::new(false), Condvar::new()),
        })
    }
    pub fn load(&self) -> Result<Document, String> {
        let connection = self.connection.lock().map_err(|_| "数据库锁异常")?;
        Self::read(&connection)
    }
    pub fn read(connection: &Connection) -> Result<Document, String> {
        let text: String = connection
            .query_row("SELECT document FROM app_state WHERE id=1", [], |r| {
                r.get(0)
            })
            .map_err(|e| e.to_string())?;
        let doc: Document = serde_json::from_str(&text).map_err(|e| e.to_string())?;
        doc.validate()?;
        Ok(doc)
    }
    pub fn save(
        &self,
        mut document: Document,
        expected_revision: u64,
        restore: bool,
    ) -> Result<Document, String> {
        document.validate()?;
        let mut connection = self.connection.lock().map_err(|_| "数据库锁异常")?;
        let tx = connection.transaction().map_err(|e| e.to_string())?;
        let old = Self::read(&tx)?;
        if old.revision != expected_revision || document.revision != expected_revision {
            return Err("数据已更新，请重新打开应用后重试".into());
        }
        if restore {
            document.settings.autostart = old.settings.autostart;
            tx.execute(
                "INSERT INTO restore_backups(document) VALUES(?1)",
                [serde_json::to_string(&old).map_err(|e| e.to_string())?],
            )
            .map_err(|e| e.to_string())?;
            tx.execute("DELETE FROM restore_backups WHERE id NOT IN (SELECT id FROM restore_backups ORDER BY id DESC LIMIT 10)", []).map_err(|e| e.to_string())?;
            // Restored notification plans start now, never replay an entire backup's history.
            let now = chrono::Utc::now().to_rfc3339();
            for project in &mut document.projects {
                project.reminders_from = Some(now.clone());
            }
            tx.execute("DELETE FROM reminder_deliveries", [])
                .map_err(|e| e.to_string())?;
            // Inbox tasks have no project resume boundary; record all historical events as handled.
            let now_ms = chrono::Utc::now().timestamp_millis();
            for reminder in crate::reminders::candidates(&document) {
                if reminder.at <= now_ms {
                    tx.execute("INSERT OR IGNORE INTO reminder_deliveries(key, delivered_at) VALUES(?1, ?2)", params![reminder.key, now_ms]).map_err(|e| e.to_string())?;
                }
            }
        }
        document.revision = old.revision.checked_add(1).ok_or("数据版本溢出")?;
        tx.execute(
            "UPDATE app_state SET document=?1 WHERE id=1",
            [serde_json::to_string(&document).map_err(|e| e.to_string())?],
        )
        .map_err(|e| e.to_string())?;
        tx.commit().map_err(|e| e.to_string())?;
        drop(connection);
        if let Ok(mut wake) = self.wake.0.lock() {
            *wake = true;
            self.wake.1.notify_one();
        }
        Ok(document)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn store() -> Store {
        Store::open(Path::new(":memory:")).unwrap()
    }
    #[test]
    fn saves_and_increments_revision() {
        let s = store();
        let saved = s.save(Document::default(), 0, false).unwrap();
        assert_eq!(saved.revision, 1);
        assert_eq!(s.load().unwrap().revision, 1);
    }
    #[test]
    fn stale_writer_cannot_overwrite() {
        let s = store();
        s.save(Document::default(), 0, false).unwrap();
        assert!(s.save(Document::default(), 0, false).is_err());
        assert_eq!(s.load().unwrap().revision, 1);
    }
    #[test]
    fn invalid_document_preserves_previous_data() {
        let s = store();
        let mut doc = Document::default();
        doc.schema_version = 2;
        assert!(s.save(doc, 0, false).is_err());
        assert_eq!(s.load().unwrap().schema_version, 1);
    }
    #[test]
    fn restore_keeps_a_transactional_backup() {
        let s = store();
        s.save(Document::default(), 0, true).unwrap();
        let count: i64 = s
            .connection
            .lock()
            .unwrap()
            .query_row("SELECT count(*) FROM restore_backups", [], |r| r.get(0))
            .unwrap();
        assert_eq!(count, 1);
    }
    #[test]
    fn restore_retains_only_ten_backups() {
        let s = store();
        let mut doc = Document::default();
        for _ in 0..12 {
            let rev = doc.revision;
            doc = s.save(doc, rev, true).unwrap();
        }
        let count: i64 = s
            .connection
            .lock()
            .unwrap()
            .query_row("SELECT count(*) FROM restore_backups", [], |r| r.get(0))
            .unwrap();
        assert_eq!(count, 10);
    }
}
