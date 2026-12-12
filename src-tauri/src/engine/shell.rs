use super::*;
use discord_rich_presence::{activity, DiscordIpc, DiscordIpcClient};
use tauri::{
    menu::{Menu, MenuItem},
    tray::TrayIconBuilder,
};
use tauri_plugin_notification::NotificationExt;
use tauri_plugin_updater::UpdaterExt;
pub fn show(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
    }
}
fn menu(app: &AppHandle, mut entries: Vec<Instance>) -> Result<Menu<tauri::Wry>> {
    let menu = Menu::new(app)?;
    menu.append(&MenuItem::with_id(
        app,
        "show",
        "Open Morn",
        true,
        None::<&str>,
    )?)?;
    entries.sort_by_key(|i| std::cmp::Reverse(i.last_played));
    for i in entries.into_iter().filter(|i| i.last_played > 0).take(5) {
        menu.append(&MenuItem::with_id(
            app,
            format!("play-{}", i.id),
            format!("Play {}", i.name),
            true,
            None::<&str>,
        )?)?;
    }
    menu.append(&MenuItem::with_id(
        app,
        "quit",
        "Quit Morn",
        true,
        None::<&str>,
    )?)?;
    Ok(menu)
}
pub fn refresh_menu(app: &AppHandle) {
    let handle = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        if let Some(tray) = handle.tray_by_id("morn") {
            if let Ok(db) = database(&handle) {
                if let Ok(settings) = settings(&db) {
                    handle
                        .state::<Work>()
                        .tray
                        .store(settings.tray, Ordering::Relaxed);
                    let _ = tray.set_visible(settings.tray);
                }
                if let Ok(menu) = all(&db).and_then(|entries| menu(&handle, entries)) {
                    let _ = tray.set_menu(Some(menu));
                }
            }
        }
    });
}
pub fn setup(app: &AppHandle) -> Result<()> {
    let icon = tauri::image::Image::from_bytes(include_bytes!("../../icons/32x32.png"))?;
    let tray = TrayIconBuilder::with_id("morn")
        .tooltip("Morn")
        .icon(icon)
        .menu(&menu(app, vec![])?)
        .on_menu_event(|app, e| match e.id.as_ref() {
            "quit" => app.exit(0),
            "show" => show(app),
            s => {
                if let Some(id) = s.strip_prefix("play-") {
                    show(app);
                    let _ = app.emit("tray-play", id);
                }
            }
        })
        .build(app)?;
    let _ = tray.set_visible(false);
    refresh_menu(app);
    Ok(())
}
pub fn notify(app: &AppHandle, body: &str) {
    let _ = app.notification().builder().title("Morn").body(body).show();
}
pub(super) fn presence(config: &Settings, name: &str) -> Option<DiscordIpcClient> {
    if !config.discord {
        return None;
    }
    let id = option_env!("MORN_DISCORD_ID")?;
    let mut ipc = DiscordIpcClient::new(id);
    ipc.connect().ok()?;
    ipc.set_activity(
        activity::Activity::new()
            .details("Minecraft Java Edition")
            .state(name),
    )
    .ok()?;
    Some(ipc)
}
#[tauri::command]
pub async fn check_update(app: AppHandle, install: bool) -> Result<String, String> {
    let result = async {
        let key = option_env!("MORN_UPDATER_PUBLIC_KEY")
            .context("This build has no updater signing key")?;
        let url = option_env!("MORN_UPDATER_URL").context("This build has no release channel")?;
        ensure!(url.starts_with("https://github.com/"), "Invalid update URL");
        let updater = app
            .updater_builder()
            .pubkey(key.trim())
            .endpoints(vec![url.parse()?])?
            .build()?;
        let Some(update) = updater.check().await? else {
            return Ok(String::new());
        };
        if install {
            let work = app.state::<Work>();
            let _lock = work
                .gate
                .try_lock()
                .context("Wait for the current operation to finish first")?;
            update.download_and_install(|_, _| {}, || {}).await?;
            app.restart()
        }
        Ok::<String, anyhow::Error>(update.version)
    }
    .await;
    result.map_err(|e| e.to_string())
}
#[tauri::command]
pub fn open_support() -> Result<(), String> {
    let repo = option_env!("MORN_REPOSITORY")
        .ok_or("This build is not connected to a GitHub repository.")?;
    if !repo
        .bytes()
        .all(|b| b.is_ascii_alphanumeric() || b"-_./".contains(&b))
    {
        return Err("Invalid repository".into());
    }
    open::that(format!("https://github.com/{repo}/issues/new"))
        .map_err(|_| "Could not open GitHub.".into())
}
