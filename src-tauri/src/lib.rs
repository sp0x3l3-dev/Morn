use tauri::Manager;
mod appearance;
mod auth;
mod engine;
mod music;
mod notes;

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            engine::shell::show(app)
        }))
        .plugin(tauri_plugin_notification::init())
        .manage(engine::Work::default())
        .manage(music::Spotify::default())
        .manage(notes::Playing::default())
        .on_window_event(|window, event| {
            if window.label() != "main" {
                return;
            }
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                if window
                    .state::<engine::Work>()
                    .tray
                    .load(std::sync::atomic::Ordering::Relaxed)
                    && window.app_handle().tray_by_id("morn").is_some()
                    && window.hide().is_ok()
                {
                    api.prevent_close();
                }
            }
        })
        .plugin(tauri_plugin_dialog::init())
        .manage(auth::Accounts::default())
        .setup(|app| {
            if engine::updates::enabled() {
                app.handle()
                    .plugin(tauri_plugin_updater::Builder::new().build())?;
            }
            let _ = engine::shell::setup(app.handle());
            auth::background(app.handle().clone());
            engine::cloud_background(app.handle().clone());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            notes::show_notes,
            music::spotify,
            appearance::read_appearance,
            appearance::save_appearance,
            engine::operate,
            engine::control_job,
            engine::updates::check_update,
            engine::shell::open_support,
            engine::shell::open_donation,
            engine::shell::open_minecraft_artwork,
            auth::auth_state,
            engine::shell::open_channel,
            auth::begin_login,
            auth::open_login_page,
            auth::cancel_login,
            auth::select_account,
            auth::refresh_account,
            auth::logout_account,
            auth::logout_all
        ])
        .build(tauri::generate_context!())
        .expect("Morn could not start its desktop window")
        .run(|app, event| {
            if matches!(event, tauri::RunEvent::Exit) {
                engine::shutdown(&app.state::<engine::Work>());
            }
        });
}
