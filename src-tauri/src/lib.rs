mod model;
mod reminders;
mod store;

use model::Document;
use store::Store;
use tauri::{Emitter, Manager};
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons};

#[tauri::command]
async fn load_state(app: tauri::AppHandle) -> Result<Document, String> {
    tauri::async_runtime::spawn_blocking(move || app.state::<Store>().load())
        .await
        .map_err(|e| e.to_string())?
}
#[tauri::command]
async fn save_state(
    app: tauri::AppHandle,
    document: Document,
    expected_revision: u64,
    is_restore: bool,
) -> Result<Document, String> {
    tauri::async_runtime::spawn_blocking(move || {
        app.state::<Store>()
            .save(document, expected_revision, is_restore)
    })
    .await
    .map_err(|e| e.to_string())?
}
#[tauri::command]
async fn export_backup(app: tauri::AppHandle, content: String) -> Result<bool, String> {
    let doc: Document = serde_json::from_str(&content).map_err(|e| e.to_string())?;
    doc.validate()?;
    tauri::async_runtime::spawn_blocking(move || {
        let file = app
            .dialog()
            .file()
            .add_filter("ToTask JSON backup", &["json"])
            .set_file_name(format!(
                "totask-backup-{}.json",
                chrono::Local::now().format("%Y-%m-%d")
            ))
            .blocking_save_file();
        let Some(file) = file else {
            return Ok(false);
        };
        let path = file.into_path().map_err(|e| e.to_string())?;
        // A failed write must not destroy the user's previous backup.
        let temporary = path.with_extension("json.tmp");
        std::fs::write(&temporary, content).map_err(|e| e.to_string())?;
        // Windows cannot atomically rename over an existing file; use a separate retained copy.
        if path.exists() {
            let previous = path.with_extension("json.previous");
            std::fs::copy(&path, previous).map_err(|e| e.to_string())?;
            #[cfg(target_os = "windows")]
            std::fs::remove_file(&path).map_err(|e| e.to_string())?;
        }
        std::fs::rename(temporary, path).map_err(|e| e.to_string())?;
        Ok(true)
    })
    .await
    .map_err(|e| e.to_string())?
}
fn show_main(app: &tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}
fn request_quit(app: &tauri::AppHandle) {
    let app = app.clone();
    app.clone()
        .dialog()
        .message("退出后，ToTask 将无法发送任务提醒。确定退出吗？")
        .title("退出 ToTask")
        .buttons(MessageDialogButtons::OkCancel)
        .show(move |confirmed| {
            if confirmed {
                app.exit(0);
            }
        });
}
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let application = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            show_main(app)
        }))
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_autostart::Builder::new().build())
        .invoke_handler(tauri::generate_handler![
            load_state,
            save_state,
            export_backup
        ])
        .setup(|app| {
            let directory = app.path().app_data_dir()?;
            std::fs::create_dir_all(&directory)?;
            let store =
                Store::open(&directory.join("totask.sqlite3")).map_err(std::io::Error::other)?;
            app.manage(store);
            use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
            let open = MenuItem::with_id(app, "open", "打开 ToTask", true, None::<&str>)?;
            let new = MenuItem::with_id(app, "new", "新建任务", true, None::<&str>)?;
            let separator = PredefinedMenuItem::separator(app)?;
            let quit = MenuItem::with_id(app, "quit", "退出（停止提醒）", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&open, &new, &separator, &quit])?;
            use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
            let mut tray = TrayIconBuilder::new()
                .tooltip("ToTask · 个人任务管理")
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "open" => show_main(app),
                    "new" => {
                        show_main(app);
                        let _ = app.emit("quick-create", ());
                    }
                    "quit" => request_quit(app),
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if matches!(
                        event,
                        TrayIconEvent::Click {
                            button: MouseButton::Left,
                            button_state: MouseButtonState::Up,
                            ..
                        }
                    ) {
                        show_main(tray.app_handle());
                    }
                });
            if let Some(icon) = app.default_window_icon() {
                tray = tray.icon(icon.clone());
            }
            tray.build(app)?;
            reminders::start(app.handle().clone());
            Ok(())
        })
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let close_to_tray = window
                    .state::<Store>()
                    .load()
                    .map(|d| d.settings.close_to_tray)
                    .unwrap_or(true);
                if close_to_tray {
                    let _ = window.hide();
                } else {
                    request_quit(window.app_handle());
                }
            }
        })
        .build(tauri::generate_context!())
        .expect("无法启动 ToTask，请检查应用数据目录权限");
    #[cfg(target_os = "macos")]
    let application = {
        let mut app = application;
        app.set_activation_policy(tauri::ActivationPolicy::Accessory);
        app
    };
    application.run(|app, event| {
        #[cfg(target_os = "macos")]
        if let tauri::RunEvent::Reopen { .. } = event {
            show_main(app);
        }
        #[cfg(not(target_os = "macos"))]
        {
            let _ = (app, event);
        }
    });
}
