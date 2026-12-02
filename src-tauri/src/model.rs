use chrono::{DateTime, NaiveTime};
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Project {
    pub id: String,
    pub name: String,
    pub description: String,
    pub color: String,
    pub status: String,
    pub start_at: Option<String>,
    pub due_at: Option<String>,
    pub created_at: String,
    pub reminders_from: Option<String>,
}
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Task {
    pub id: String,
    pub project_id: Option<String>,
    pub parent_id: Option<String>,
    pub title: String,
    pub notes: String,
    pub start_at: Option<String>,
    pub due_at: Option<String>,
    pub priority: String,
    pub completed_at: Option<String>,
    pub created_at: String,
    pub updated_at: String,
    pub remind_start: bool,
    pub remind_due: bool,
    pub remind_before: u32,
    pub snoozed_until: Option<String>,
}
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Settings {
    pub close_to_tray: bool,
    pub autostart: bool,
    pub sound: bool,
    pub default_remind_before: u32,
    pub quiet_enabled: bool,
    pub quiet_start: String,
    pub quiet_end: String,
}
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Document {
    pub schema_version: u32,
    pub revision: u64,
    pub projects: Vec<Project>,
    pub tasks: Vec<Task>,
    pub settings: Settings,
}
impl Default for Document {
    fn default() -> Self {
        Self {
            schema_version: 1,
            revision: 0,
            projects: vec![],
            tasks: vec![],
            settings: Settings {
                close_to_tray: true,
                autostart: false,
                sound: true,
                default_remind_before: 15,
                quiet_enabled: false,
                quiet_start: "22:00".into(),
                quiet_end: "08:00".into(),
            },
        }
    }
}
pub fn millis(value: &str) -> Result<i64, String> {
    DateTime::parse_from_rfc3339(value)
        .map(|d| d.timestamp_millis())
        .map_err(|_| "无效的时间格式".to_string())
}
fn check_id(value: &str) -> Result<(), String> {
    if value.is_empty() || value.len() > 80 {
        Err("无效的数据 ID".into())
    } else {
        Ok(())
    }
}
fn check_range(start: &Option<String>, due: &Option<String>) -> Result<(), String> {
    let start = start.as_deref().map(millis).transpose()?;
    let due = due.as_deref().map(millis).transpose()?;
    if matches!((start, due), (Some(a), Some(b)) if b < a) {
        return Err("截止时间不能早于开始时间".into());
    }
    Ok(())
}
impl Document {
    pub fn validate(&self) -> Result<(), String> {
        if self.schema_version != 1 {
            return Err("不支持的备份版本".into());
        }
        if self.tasks.len() > 100_000 || self.projects.len() > 10_000 {
            return Err("数据条数超过限制".into());
        }
        if self.settings.default_remind_before > 10080 {
            return Err("提前提醒不能超过 7 天".into());
        }
        for time in [&self.settings.quiet_start, &self.settings.quiet_end] {
            if time.len() != 5 || NaiveTime::parse_from_str(time, "%H:%M").is_err() {
                return Err("免打扰时间格式错误".into());
            }
        }
        let mut projects = HashSet::new();
        for p in &self.projects {
            check_id(&p.id)?;
            if !projects.insert(p.id.as_str()) {
                return Err("项目 ID 重复".into());
            }
            if p.name.trim().is_empty()
                || p.name.chars().count() > 100
                || p.description.chars().count() > 5000
            {
                return Err("项目名称或描述不合法".into());
            }
            if !["active", "completed", "archived"].contains(&p.status.as_str())
                || !["violet", "blue", "green", "orange", "pink"].contains(&p.color.as_str())
            {
                return Err("项目状态或颜色不合法".into());
            }
            check_range(&p.start_at, &p.due_at)?;
            millis(&p.created_at)?;
            if let Some(ref value) = p.reminders_from {
                millis(value)?;
            }
        }
        let mut tasks = HashMap::new();
        for t in &self.tasks {
            check_id(&t.id)?;
            if tasks.insert(t.id.as_str(), t).is_some() {
                return Err("任务 ID 重复".into());
            }
            if t.title.trim().is_empty()
                || t.title.chars().count() > 200
                || t.notes.chars().count() > 20000
            {
                return Err("任务标题或备注不合法".into());
            }
            if !["low", "normal", "high"].contains(&t.priority.as_str()) || t.remind_before > 10080
            {
                return Err("优先级或提醒配置不合法".into());
            }
            if let Some(ref id) = t.project_id {
                if !projects.contains(id.as_str()) {
                    return Err("任务所属项目不存在".into());
                }
            }
            check_range(&t.start_at, &t.due_at)?;
            millis(&t.created_at)?;
            millis(&t.updated_at)?;
            if let Some(ref value) = t.completed_at {
                millis(value)?;
            }
            if let Some(ref value) = t.snoozed_until {
                millis(value)?;
            }
        }
        for t in &self.tasks {
            if let Some(ref parent_id) = t.parent_id {
                let parent = tasks
                    .get(parent_id.as_str())
                    .ok_or("子任务的主任务不存在")?;
                if parent.parent_id.is_some()
                    || parent.id == t.id
                    || parent.project_id != t.project_id
                {
                    return Err("无效的子任务层级或项目归属".into());
                }
                if parent.completed_at.is_some() && t.completed_at.is_none() {
                    return Err("已完成主任务包含未完成子任务".into());
                }
            }
        }
        Ok(())
    }
}
