use super::*;
use discord_rich_presence::{activity, DiscordIpc, DiscordIpcClient};
use tauri::{
    menu::{Menu, MenuItem},
    tray::TrayIconBuilder,
};
use tauri_plugin_notification::NotificationExt;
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
    menu.append(&MenuItem::with_id(
        app,
        "notes",
        "Open notes",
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
            "notes" => {
                let handle = app.clone();
                tauri::async_runtime::spawn(async move {
                    let _ = crate::notes::show_notes(handle, None).await;
                });
            }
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
pub fn open_channel() -> Result<(), String> {
    open::that("https://www.youtube.com/@sp0x3lMC")
        .map_err(|_| "Could not open the channel in your browser.".into())
}

#[tauri::command]
pub fn open_donation() -> Result<(), String> {
    open::that("https://sp0x3l3-dev.github.io/Morn/donate/")
        .map_err(|_| "Could not open Morn’s donation page in your browser.".into())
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

#[tauri::command]
pub fn open_minecraft_artwork(version: Option<String>) -> Result<(), String> {
    let page = match version {
        Some(version) => super::artwork::release_page(&version).ok_or("Invalid release")?,
        None => "https://www.minecraft.net/en-us/article/key-art-update".into(),
    };
    open::that(page).map_err(|_| "Could not open Minecraft.net in your browser.".into())
}
