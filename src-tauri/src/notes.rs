use std::sync::Mutex;
use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindowBuilder};

#[derive(Default)]
pub struct Playing(Mutex<Option<String>>);

#[tauri::command]
pub async fn show_notes(app: AppHandle, instance: Option<String>) -> Result<(), String> {
    let game = app
        .state::<Playing>()
        .0
        .lock()
        .map_err(|_| "Cannot read the active game.")?
        .clone();
    let id = instance.or(game).unwrap_or_else(|| "general".to_owned());
    if id != "general" && uuid::Uuid::parse_str(&id).is_err() {
        return Err("Select a valid Minecraft instance.".into());
    }
    let label = format!("notes-{id}");
    if let Some(window) = app.get_webview_window(&label) {
        window.show().map_err(|_| "Cannot show notes.")?;
        let _ = window.unminimize();
        return window
            .set_focus()
            .map_err(|_| "Select Notes in your taskbar.".into());
    }
    WebviewWindowBuilder::new(&app, label, WebviewUrl::App("index.html".into()))
        .title("Morn · Notes")
        .inner_size(374., 408.)
        .min_inner_size(285., 210.)
        .always_on_top(true)
        .build()
        .map(|_| ())
        .map_err(|_| "Could not open Notes. Try again in windowed mode.".into())
}

pub struct GameNotes {
    app: AppHandle,
    #[cfg(windows)]
    stop: std::sync::mpsc::Sender<()>,
}
impl Drop for GameNotes {
    fn drop(&mut self) {
        if let Ok(mut slot) = self.app.state::<Playing>().0.lock() {
            *slot = None;
        }
        #[cfg(windows)]
        let _ = self.stop.send(());
    }
}

pub fn attach(app: &AppHandle, id: &str) -> GameNotes {
    if let Ok(mut slot) = app.state::<Playing>().0.lock() {
        *slot = Some(id.into());
    }
    #[cfg(windows)]
    let stop = shortcut(app.clone(), id.into());
    GameNotes {
        app: app.clone(),
        #[cfg(windows)]
        stop,
    }
}

// A thread-local hotkey exists only while an actual game is running.
// This never injects code into Java or reads other keystrokes.
#[cfg(windows)]
fn shortcut(app: AppHandle, id: String) -> std::sync::mpsc::Sender<()> {
    use std::{ptr::null_mut, sync::mpsc, time::Duration};
    use tauri::Emitter;
    use windows_sys::Win32::UI::{
        Input::KeyboardAndMouse::{
            RegisterHotKey, UnregisterHotKey, MOD_CONTROL, MOD_NOREPEAT, MOD_SHIFT,
        },
        WindowsAndMessaging::{PeekMessageW, MSG, PM_REMOVE, WM_HOTKEY},
    };
    let (stop, rx) = mpsc::channel();
    std::thread::spawn(move || {
        // SAFETY: no HWND, the message queue and registration are owned by this thread.
        if unsafe {
            RegisterHotKey(
                null_mut(),
                1,
                MOD_CONTROL | MOD_SHIFT | MOD_NOREPEAT,
                u32::from(b'N'),
            )
        } == 0
        {
            let _ = app.emit("morn-notes-unavailable", ());
            return;
        }
        let mut msg = MSG::default();
        while matches!(
            rx.recv_timeout(Duration::from_millis(100)),
            Err(mpsc::RecvTimeoutError::Timeout)
        ) {
            // SAFETY: msg is a valid writable MSG and the filter only reads hotkey events.
            if unsafe { PeekMessageW(&mut msg, null_mut(), WM_HOTKEY, WM_HOTKEY, PM_REMOVE) } != 0
                && msg.wParam == 1
            {
                let _ = tauri::async_runtime::block_on(show_notes(app.clone(), Some(id.clone())));
            }
        }
        // SAFETY: unregister the same id on the registering thread.
        unsafe {
            UnregisterHotKey(null_mut(), 1);
        }
    });
    stop
}
