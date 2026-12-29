mod api;
mod skin;
mod store;
#[cfg(test)]
mod tests;
mod types;
mod vault;

use api::{Api, Poll};
use std::{
    sync::{Arc, Mutex},
    time::Duration,
};
pub(crate) use store::OWNER;
use store::{Attempt, Progress, Prompt, Store, View};
use tauri::{AppHandle, Emitter, Manager};
use tokio::{
    sync::oneshot,
    time::{sleep, timeout},
};
use types::*;

#[derive(Default)]
pub struct Accounts(Mutex<Option<Store>>);

fn bundled_client() -> Option<&'static str> {
    [
        option_env!("MORN_MICROSOFT_CLIENT_ID"),
        Some(include_str!("../../microsoft-client-id.txt")),
    ]
    .into_iter()
    .flatten()
    .map(str::trim)
    .find(|v| !v.is_empty() && *v != "YOUR_CLIENT_ID")
}

// All filesystem and credential-manager access happens on the blocking pool.
// Network waits do not hold this lock, so cancellation and logout stay available.
async fn with_store<T: Send + 'static>(
    app: &AppHandle,
    action: impl FnOnce(&mut Store) -> Result<T> + Send + 'static,
) -> Result<T> {
    let app = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<Accounts>();
        let mut lock = state.0.lock().map_err(|_| Issue::Storage)?;
        if lock.is_none() {
            let db = super::appearance::open(&app).map_err(|_| Issue::Storage)?;
            *lock = Some(Store::new(
                db,
                Box::new(vault::SystemVault),
                bundled_client(),
            )?);
        }
        action(lock.as_mut().ok_or(Issue::Storage)?)
    })
    .await
    .map_err(|_| Issue::Storage)?
}

fn changed(app: &AppHandle) {
    let _ = app.emit_to("main", "auth-changed", ());
}

#[tauri::command]
pub async fn auth_state(app: AppHandle) -> Result<View> {
    with_store(&app, |s| s.view()).await
}

fn report(app: &AppHandle, progress: &Mutex<Progress>, stage: Stage, prompt: Option<Prompt>) {
    if let Ok(mut data) = progress.lock() {
        *data = Progress { stage, prompt };
    }
    changed(app);
}

async fn authorize(
    app: &AppHandle,
    client: &str,
    progress: &Mutex<Progress>,
) -> Result<(Verified, Secret)> {
    let api = Api::new()?;
    let device = api.device(client).await?;
    let prompt = Prompt {
        user_code: device.user_code,
        verification_uri: device.verification_uri,
        expires_at: now() + device.expires_in,
    };
    report(app, progress, Stage::Waiting, Some(prompt));
    let mut interval = device.interval.unwrap_or(5).max(1);
    let microsoft = timeout(Duration::from_secs(device.expires_in), async {
        loop {
            sleep(Duration::from_secs(interval.min(3600))).await;
            match api.poll(client, &device.device_code).await {
                Ok(Poll::Granted(tokens)) => return Ok(tokens),
                Ok(Poll::Pending) => {}
                Ok(Poll::SlowDown) => interval = interval.saturating_add(5),
                Err(Issue::Network) => interval = interval.saturating_mul(2),
                Err(issue) => return Err(issue),
            }
        }
    })
    .await
    .map_err(|_| Issue::Expired)??;
    drop(device.device_code);
    let refresh = microsoft.refresh_token.ok_or(Issue::Scope)?;
    let verified = api
        .verify(&microsoft.access_token, |stage| {
            report(app, progress, stage, None)
        })
        .await?;
    report(app, progress, Stage::Saving, None);
    Ok((verified, refresh))
}

#[tauri::command]
pub async fn begin_login(app: AppHandle) -> Result<()> {
    let (tx, rx) = oneshot::channel();
    let (client, id, progress) = with_store(&app, move |s| {
        if s.login.is_some() {
            return Err(Issue::Busy);
        }
        let client = s.client()?.ok_or(Issue::Configuration)?;
        let progress = Arc::new(Mutex::new(Progress {
            stage: Stage::Connecting,
            prompt: None,
        }));
        let id = s.ticket();
        s.error = None;
        s.login = Some(Attempt {
            id,
            progress: progress.clone(),
            cancel: tx,
        });
        Ok((client, id, progress))
    })
    .await?;
    changed(&app);
    tauri::async_runtime::spawn(async move {
        let outcome = tokio::select! {
            biased;
            _ = rx => return,
            result = authorize(&app, &client, &progress) => result,
        };
        let _ = with_store(&app, move |s| {
            if s.login.as_ref().map(|job| job.id) != Some(id) {
                return Ok(());
            }
            s.login = None;
            s.error = outcome
                .and_then(|(profile, token)| s.enroll(&client, profile, &token))
                .err();
            Ok(())
        })
        .await;
        changed(&app);
    });
    Ok(())
}

#[tauri::command]
pub async fn open_login_page(app: AppHandle) -> Result<()> {
    let url = with_store(&app, |s| {
        let current = s.login.as_ref().ok_or(Issue::Expired)?;
        let state = current.progress.lock().map_err(|_| Issue::Storage)?;
        let prompt = state.prompt.as_ref().ok_or(Issue::Expired)?;
        if prompt.expires_at <= now() || !api::microsoft_url(&prompt.verification_uri) {
            return Err(Issue::Expired);
        }
        Ok(prompt.verification_uri.clone())
    })
    .await?;
    tauri::async_runtime::spawn_blocking(move || open::that(url).map_err(|_| Issue::Browser))
        .await
        .map_err(|_| Issue::Browser)?
}

#[tauri::command]
pub async fn cancel_login(app: AppHandle) -> Result<()> {
    with_store(&app, |s| {
        s.cancel();
        Ok(())
    })
    .await?;
    changed(&app);
    Ok(())
}

async fn refresh(app: AppHandle, id: String, force: bool) -> Result<()> {
    let account = id.clone();
    let start = with_store(&app, move |s| s.begin_refresh(&account, force)).await;
    let (ticket, client, token) = match start {
        Ok(Some(job)) => job,
        Ok(None) => return Ok(()),
        Err(error) => {
            changed(&app);
            return Err(error);
        }
    };
    changed(&app);
    let result = async {
        let api = Api::new()?;
        let tokens = api.refresh(&client, token).await?;
        let next = tokens.refresh_token.ok_or(Issue::Reauthenticate)?;
        let account = id.clone();
        with_store(&app, move |s| s.rotate(&account, ticket, &next)).await?;
        // The Microsoft refresh succeeded. A rejection by a downstream Minecraft
        // endpoint invalidates its session, not the newly rotated Microsoft grant.
        api.verify(&tokens.access_token, |_| {})
            .await
            .map_err(|e| match e {
                Issue::Reauthenticate => Issue::Minecraft,
                other => other,
            })
    }
    .await;
    let done = with_store(&app, move |s| s.complete_refresh(&id, ticket, result)).await;
    changed(&app);
    done
}

#[tauri::command]
pub async fn select_account(app: AppHandle, account_id: String) -> Result<()> {
    let id = account_id.clone();
    with_store(&app, move |s| s.select(&id)).await?;
    changed(&app);
    tauri::async_runtime::spawn(refresh(app, account_id, false));
    Ok(())
}

#[tauri::command]
pub async fn refresh_account(app: AppHandle, account_id: String) -> Result<()> {
    refresh(app, account_id, true).await
}

#[tauri::command]
pub async fn logout_account(app: AppHandle, account_id: String) -> Result<()> {
    let result = with_store(&app, move |s| {
        s.cancel();
        s.logout(&account_id)
    })
    .await;
    changed(&app);
    result
}

#[tauri::command]
pub async fn logout_all(app: AppHandle) -> Result<()> {
    let result = with_store(&app, Store::logout_all).await;
    changed(&app);
    result
}

pub fn background(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        let restored = with_store(&app, |s| {
            for player in s.view()?.accounts {
                if player.removing {
                    let _ = s.logout(&player.profile.id);
                }
            }
            s.restore_owner()
        })
        .await;
        if restored == Ok(true) {
            changed(&app);
        }
        loop {
            let mut delay = 60;
            if let Ok(Some(id)) = with_store(&app, |s| s.active()).await {
                if id == OWNER {
                    delay = 20;
                }
                let _ = refresh(app.clone(), id, false).await;
            }
            sleep(Duration::from_secs(delay)).await;
        }
    });
}

pub(crate) struct LaunchIdentity {
    pub name: String,
    pub id: String,
    pub token: Secret,
    pub client: String,
    pub xuid: String,
}

pub(crate) async fn identity(app: &AppHandle) -> std::result::Result<LaunchIdentity, String> {
    use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
    let error =
        || "Sign in to a verified Java Edition account under Accounts, then retry.".to_owned();
    let active = with_store(app, |s| s.active())
        .await
        .map_err(|_| error())?
        .ok_or_else(error)?;
    refresh(app.clone(), active.clone(), false)
        .await
        .map_err(|_| error())?;
    // A startup refresh might already own the ticket. Join it instead of showing
    // a sign-in prompt while the vault and Xbox Live requests are still running.
    timeout(Duration::from_secs(45), async {
        loop {
            let id = active.clone();
            let waiting = with_store(app, move |s| {
                Ok(s.refreshing.contains_key(&id)
                    && !s.sessions.get(&id).is_some_and(|v| v.valid_for(45)))
            })
            .await?;
            if !waiting {
                return Ok::<(), Issue>(());
            }
            sleep(Duration::from_millis(150)).await;
        }
    })
    .await
    .map_err(|_| "Account refresh is taking longer than usual. Retry in a moment.".to_string())?
    .map_err(|_| error())?;
    let selected = active.clone();
    if with_store(app, move |s| {
        Ok(!s.sessions.get(&selected).is_some_and(|v| v.valid_for(45))
            && matches!(
                s.issues.get(&selected),
                Some(
                    Issue::Network
                        | Issue::Service
                        | Issue::Vault
                        | Issue::RateLimited
                        | Issue::Minecraft
                )
            ))
    })
    .await
    .unwrap_or(false)
    {
        return Err("Your account is saved. Check your connection or unlock your keychain, then retry Refresh under Accounts.".to_string());
    }
    with_store(app, move |s| {
        let view = s.view()?;
        let player = view
            .accounts
            .into_iter()
            .find(|p| p.active && p.signed_in && p.profile.id == active)
            .ok_or(Issue::Reauthenticate)?;
        let session = s
            .sessions
            .get(&active)
            .filter(|v| v.valid_for(45))
            .ok_or(Issue::Reauthenticate)?;
        let xuid = session
            .access
            .0
            .split('.')
            .nth(1)
            .and_then(|raw| URL_SAFE_NO_PAD.decode(raw).ok())
            .and_then(|raw| serde_json::from_slice::<serde_json::Value>(&raw).ok())
            .and_then(|claims| {
                claims
                    .get("xuid")
                    .or_else(|| claims.get("xid"))
                    .and_then(|x| {
                        x.as_str()
                            .map(str::to_owned)
                            .or_else(|| x.as_u64().map(|i| i.to_string()))
                    })
            })
            .unwrap_or_default();
        Ok(LaunchIdentity {
            name: player.profile.name,
            id: active,
            token: Secret(session.access.0.clone()),
            client: view.client_id.ok_or(Issue::Configuration)?,
            xuid,
        })
    })
    .await
    .map_err(|_| error())
}

// No refresh or fabricated identity: offline play only uses an unexpired
// Minecraft session that already passed the ownership and profile checks.
pub(crate) async fn offline_identity(
    app: &AppHandle,
) -> std::result::Result<LaunchIdentity, String> {
    with_store(app, |s| {
        let (profile, client, token) = s.offline_session()?;
        Ok(LaunchIdentity {
            name: profile.name,
            id: profile.id,
            token,
            client,
            xuid: String::new(),
        })
    })
    .await
    .map_err(|_| "Offline play needs a saved, unexpired verified Minecraft session. Sign in or refresh once while connected.".into())
}

pub(crate) async fn reload_active(app: &AppHandle) -> std::result::Result<(), String> {
    let id = with_store(app, |s| s.active())
        .await
        .map_err(|_| "Cannot access accounts")?
        .ok_or("Sign in first")?;
    refresh(app.clone(), id, true)
        .await
        .map_err(|_| "Cannot refresh the account".into())
}

pub(crate) fn texture(url: &str) -> Option<String> {
    skin::texture_url(url)
}
