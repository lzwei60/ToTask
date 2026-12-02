use crate::model::{millis, Document};
use chrono::{Local, NaiveTime};
use std::collections::HashMap;

#[derive(Debug, Clone)]
pub struct Reminder {
    pub key: String,
    pub task_id: String,
    pub title: String,
    pub project: String,
    pub kind: &'static str,
    pub at: i64,
}
pub fn candidates(doc: &Document) -> Vec<Reminder> {
    let projects: HashMap<_, _> = doc.projects.iter().map(|p| (p.id.as_str(), p)).collect();
    let mut result = vec![];
    for task in &doc.tasks {
        if task.completed_at.is_some() {
            continue;
        }
        let project = task.project_id.as_deref().and_then(|id| projects.get(id));
        if project.is_some_and(|p| p.status != "active") {
            continue;
        }
        let created = millis(&task.created_at).unwrap_or(i64::MAX);
        let resume = project
            .and_then(|p| p.reminders_from.as_deref())
            .and_then(|s| millis(s).ok())
            .unwrap_or(i64::MIN);
        let snooze = task.snoozed_until.as_deref().and_then(|s| millis(s).ok());
        let mut add = |kind: &'static str, value: &Option<String>, offset: i64| {
            if let Some(at) = value
                .as_deref()
                .and_then(|s| millis(s).ok())
                .map(|v| v - offset)
            {
                if at < created || at < resume {
                    return;
                }
                // A snooze replaces earlier pending notifications, not future scheduled deadlines.
                if kind != "稍后提醒" && snooze.is_some_and(|s| at <= s) {
                    return;
                }
                result.push(Reminder {
                    key: format!("{}|{}|{}", task.id, kind, at),
                    task_id: task.id.clone(),
                    title: task.title.clone(),
                    project: project.map(|p| p.name.clone()).unwrap_or_default(),
                    kind,
                    at,
                });
            }
        };
        if task.remind_start {
            add("开始提醒", &task.start_at, 0);
        }
        if task.remind_before > 0 {
            add("临期提醒", &task.due_at, task.remind_before as i64 * 60_000);
        }
        if task.remind_due {
            add("到期提醒", &task.due_at, 0);
        }
        add("稍后提醒", &task.snoozed_until, 0);
    }
    result
}
pub fn is_quiet(doc: &Document, time: NaiveTime) -> bool {
    if !doc.settings.quiet_enabled {
        return false;
    }
    let Ok(start) = NaiveTime::parse_from_str(&doc.settings.quiet_start, "%H:%M") else {
        return false;
    };
    let Ok(end) = NaiveTime::parse_from_str(&doc.settings.quiet_end, "%H:%M") else {
        return false;
    };
    if start < end {
        time >= start && time < end
    } else {
        time >= start || time < end
    }
}

pub fn start(app: tauri::AppHandle) {
    use crate::store::Store;
    use rusqlite::params;
    use std::{collections::HashSet, time::Duration};
    use tauri::Manager;
    use tauri_plugin_notification::NotificationExt;
    std::thread::spawn(move || loop {
        let store = app.state::<Store>();
        let now = chrono::Utc::now().timestamp_millis();
        let mut wait = 30_000u64; // Bounded wake-up also catches sleep/resume and system-clock changes.
        let process = || -> Result<u64, String> {
            // Keep the SQLite mutex while selecting and claiming deliveries. Concurrent edits
            // cannot slip between the validity check and native notification submission.
            let mut connection = store.connection.lock().map_err(|_| "数据库锁异常")?;
            let doc = Store::read(&connection)?;
            if is_quiet(&doc, Local::now().time()) {
                return Ok(30_000);
            }
            let all = candidates(&doc);
            let delivered: HashSet<String> = {
                let mut statement = connection
                    .prepare("SELECT key FROM reminder_deliveries WHERE delivered_at >= ?1")
                    .map_err(|e| e.to_string())?;
                let rows = statement
                    .query_map([now - 8 * 86_400_000], |r| r.get(0))
                    .map_err(|e| e.to_string())?;
                rows.collect::<Result<_, _>>().map_err(|e| e.to_string())?
            };
            let pending: Vec<_> = all
                .into_iter()
                .filter(|r| !delivered.contains(&r.key))
                .collect();
            let next = pending
                .iter()
                .filter(|r| r.at > now)
                .map(|r| (r.at - now) as u64)
                .min()
                .unwrap_or(30_000)
                .min(30_000);
            // Only the last 24h is meaningful for catch-up notifications.
            let ready: Vec<_> = pending
                .into_iter()
                .filter(|r| r.at <= now && r.at >= now - 86_400_000)
                .collect();
            if ready.is_empty() {
                return Ok(next.max(100));
            }
            let unique: HashSet<_> = ready.iter().map(|r| &r.task_id).collect();
            let first = ready.last().ok_or("提醒状态异常")?;
            let (title, body) = if unique.len() == 1 {
                let name = if first.project.is_empty() {
                    first.title.clone()
                } else {
                    format!("{} · {}", first.project, first.title)
                };
                (
                    name,
                    format!(
                        "{} · {}\n打开 ToTask 查看或安排稍后提醒。",
                        first.kind,
                        Local
                            .timestamp_millis_opt(first.at)
                            .single()
                            .map(|d| d.format("%m月%d日 %H:%M").to_string())
                            .unwrap_or_default()
                    ),
                )
            } else {
                (
                    format!("你有 {} 项任务需要关注", unique.len()),
                    "有任务已开始、即将截止或已到期，打开 ToTask 查看。".to_string(),
                )
            };
            let tx = connection.transaction().map_err(|e| e.to_string())?;
            // Claim before the external side effect for at-most-once submission across crashes.
            // A crash in the small claim→show gap can lose this one reminder (documented).
            for reminder in &ready {
                tx.execute(
                    "INSERT OR IGNORE INTO reminder_deliveries(key, delivered_at) VALUES(?1, ?2)",
                    params![reminder.key, now],
                )
                .map_err(|e| e.to_string())?;
            }
            tx.commit().map_err(|e| e.to_string())?;
            let mut notification = app.notification().builder().title(title).body(body);
            #[cfg(target_os = "macos")]
            if doc.settings.sound {
                notification = notification.sound("default");
            }
            // The Windows toast sound follows system notification settings.
            #[cfg(not(target_os = "macos"))]
            {
                let _ = doc.settings.sound;
            }
            if let Err(error) = notification.show() {
                for reminder in &ready {
                    let _ = connection.execute(
                        "DELETE FROM reminder_deliveries WHERE key=?1",
                        [&reminder.key],
                    );
                }
                return Err(error.to_string());
            }
            connection
                .execute(
                    "DELETE FROM reminder_deliveries WHERE delivered_at < ?1",
                    [now - 8 * 86_400_000],
                )
                .map_err(|e| e.to_string())?;
            Ok(next.max(100))
        };
        match process() {
            Ok(next) => wait = next,
            Err(_) => { /* Retry without logging personal task contents. */ }
        }
        if let Ok(wake) = store.wake.0.lock() {
            if let Ok((mut wake, _)) =
                store
                    .wake
                    .1
                    .wait_timeout_while(wake, Duration::from_millis(wait), |flag| !*flag)
            {
                *wake = false;
            }
        };
    });
}
use chrono::TimeZone;

#[cfg(test)]
mod tests {
    use super::*;
    fn fixture() -> Document {
        serde_json::from_value(serde_json::json!({
            "schemaVersion": 1, "revision": 0, "projects": [{
                "id":"p", "name":"Project", "description":"", "color":"violet", "status":"active",
                "startAt":null,"dueAt":null,"createdAt":"2026-12-01T00:00:00Z","remindersFrom":null
            }], "tasks": [{
                "id":"t", "projectId":"p", "parentId":null, "title":"Task", "notes":"", "priority":"normal",
                "startAt":"2026-12-02T01:00:00Z","dueAt":"2026-12-02T03:00:00Z",
                "completedAt":null,"createdAt":"2026-12-01T00:00:00Z","updatedAt":"2026-12-01T00:00:00Z",
                "remindStart":true,"remindDue":true,"remindBefore":15,"snoozedUntil":null
            }], "settings": Document::default().settings
        })).unwrap()
    }
    #[test]
    fn generates_three_distinct_notification_plans() {
        let events = candidates(&fixture());
        assert_eq!(events.len(), 3);
        assert_eq!(events[1].at, millis("2026-12-02T02:45:00Z").unwrap());
        assert_ne!(events[0].key, events[1].key);
    }
    #[test]
    fn completed_tasks_have_no_notifications() {
        let mut doc = fixture();
        doc.tasks[0].completed_at = Some("2026-12-02T00:00:00Z".into());
        assert!(candidates(&doc).is_empty());
    }
    #[test]
    fn archived_and_completed_projects_pause_notifications() {
        for state in ["archived", "completed"] {
            let mut doc = fixture();
            doc.projects[0].status = state.into();
            assert!(candidates(&doc).is_empty());
        }
    }
    #[test]
    fn restoring_project_does_not_replay_past_plans() {
        let mut doc = fixture();
        doc.projects[0].reminders_from = Some("2026-12-02T02:50:00Z".into());
        let events = candidates(&doc);
        assert_eq!(events.len(), 1);
        assert_eq!(events[0].kind, "到期提醒");
    }
    #[test]
    fn does_not_backfill_advance_notice_before_task_creation() {
        let mut doc = fixture();
        doc.tasks[0].created_at = "2026-12-02T02:55:00Z".into();
        let events = candidates(&doc);
        assert_eq!(events.len(), 1);
        assert_eq!(events[0].kind, "到期提醒");
    }
    #[test]
    fn snooze_replaces_earlier_plans_without_removing_future_deadline() {
        let mut doc = fixture();
        doc.tasks[0].snoozed_until = Some("2026-12-02T02:50:00Z".into());
        let events = candidates(&doc);
        assert_eq!(events.len(), 2);
        assert!(events.iter().any(|r| r.kind == "到期提醒"));
        assert!(events.iter().any(|r| r.kind == "稍后提醒"));
    }
    #[test]
    fn changed_schedule_generates_new_deduplication_key() {
        let mut doc = fixture();
        let old = candidates(&doc);
        doc.tasks[0].due_at = Some("2026-12-03T03:00:00Z".into());
        assert_ne!(old[2].key, candidates(&doc)[2].key);
    }
    #[test]
    fn quiet_period_supports_daytime_and_all_day() {
        let mut doc = fixture();
        doc.settings.quiet_enabled = true;
        doc.settings.quiet_start = "10:00".into();
        doc.settings.quiet_end = "12:00".into();
        assert!(is_quiet(&doc, NaiveTime::from_hms_opt(11, 0, 0).unwrap()));
        assert!(!is_quiet(&doc, NaiveTime::from_hms_opt(12, 0, 0).unwrap()));
        doc.settings.quiet_end = "10:00".into();
        assert!(is_quiet(&doc, NaiveTime::from_hms_opt(3, 0, 0).unwrap()));
    }
    #[test]
    fn quiet_period_crosses_midnight() {
        let mut doc = Document::default();
        doc.settings.quiet_enabled = true;
        assert!(is_quiet(&doc, NaiveTime::from_hms_opt(23, 0, 0).unwrap()));
        assert!(is_quiet(&doc, NaiveTime::from_hms_opt(7, 59, 0).unwrap()));
        assert!(!is_quiet(&doc, NaiveTime::from_hms_opt(8, 0, 0).unwrap()));
    }
    #[test]
    fn empty_document_has_no_reminders() {
        assert!(candidates(&Document::default()).is_empty());
    }
}
