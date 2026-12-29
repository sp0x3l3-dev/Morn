// Spotify is optional. Morn never asks for a client secret or shares its game session.
use anyhow::{anyhow, bail, ensure, Context, Result};
use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
use reqwest::{blocking::Client, redirect::Policy, Url};
use serde::Deserialize;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::{
    fs,
    io::{BufRead, BufReader, Read, Write},
    net::TcpListener,
    path::PathBuf,
    sync::{Arc, Mutex},
    time::{Duration, Instant},
};
use tauri::{AppHandle, Manager};
use uuid::Uuid;
use zeroize::Zeroizing;

const REDIRECT: &str = "http://127.0.0.1:43821/callback";
#[derive(Default)]
pub struct Spotify(Mutex<Option<Arc<Zeroizing<String>>>>);

#[derive(Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub enum Operation {
    BrowserLogin,
    DeveloperDashboard,
    Configure,
    Connect,
    Disconnect,
    Search,
    Play,
    Pause,
    Open,
    Status,
}

fn valid_client_id(id: &str) -> bool {
    id.len() == 32 && id.bytes().all(|x| x.is_ascii_hexdigit())
}

fn config_path(app: &AppHandle) -> Result<PathBuf> {
    Ok(app
        .path()
        .app_local_data_dir()?
        .join("spotify-client-id.txt"))
}

fn client_id(app: &AppHandle) -> Result<(String, bool)> {
    let bundled = option_env!("MORN_SPOTIFY_CLIENT_ID")
        .unwrap_or_default()
        .trim();
    if valid_client_id(bundled) {
        return Ok((bundled.to_owned(), false));
    }
    match fs::read_to_string(config_path(app)?) {
        Ok(value) => {
            let value = value.trim();
            Ok((
                if valid_client_id(value) {
                    value.to_owned()
                } else {
                    String::new()
                },
                true,
            ))
        }
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok((String::new(), false)),
        Err(e) => Err(e.into()),
    }
}

fn save_client_id(app: &AppHandle, value: &str) -> Result<()> {
    ensure!(
        valid_client_id(value),
        "Enter the 32-character Client ID, not the client secret."
    );
    let path = config_path(app)?;
    let parent = path.parent().context("Spotify settings folder not found")?;
    fs::create_dir_all(parent)?;
    let mut temp = tempfile::NamedTempFile::new_in(parent)?;
    temp.write_all(value.as_bytes())?;
    temp.as_file().sync_all()?;
    temp.persist(path)?;
    Ok(())
}

fn track(value: &str) -> bool {
    value.len() == 22 && value.bytes().all(|c| c.is_ascii_alphanumeric())
}

fn callback(line: &str, state: &str) -> Option<String> {
    let path = line
        .strip_prefix("GET /callback?")?
        .split_ascii_whitespace()
        .next()?;
    let mut url = Url::parse(REDIRECT).ok()?;
    url.set_query(Some(path));
    let get = |name: &str| {
        url.query_pairs()
            .find(|(k, _)| k == name)
            .map(|(_, v)| v.to_string())
    };
    (get("state")? == state).then(|| get("code").unwrap_or_default())
}

fn login(client: &Client, id: &str) -> Result<String> {
    ensure!(
        valid_client_id(id),
        "Set up a Spotify Client ID in Morn first."
    );
    let socket = TcpListener::bind("127.0.0.1:43821")
        .context("Spotify sign-in is already in progress or the local port is busy.")?;
    socket.set_nonblocking(true)?;
    let state = Uuid::new_v4().simple().to_string();
    let verifier = Zeroizing::new(format!(
        "{}{}",
        Uuid::new_v4().simple(),
        Uuid::new_v4().simple()
    ));
    let challenge = URL_SAFE_NO_PAD.encode(Sha256::digest(verifier.as_bytes()));
    let mut url = Url::parse("https://accounts.spotify.com/authorize")?;
    url.query_pairs_mut().extend_pairs([
        ("client_id", id),
        ("response_type", "code"),
        ("redirect_uri", REDIRECT),
        ("state", &state),
        ("scope", "user-modify-playback-state"),
        ("code_challenge_method", "S256"),
        ("code_challenge", &challenge),
    ]);
    open::that(url.as_str()).map_err(|_| anyhow!("Could not open Spotify sign-in."))?;
    let start = Instant::now();
    let code = loop {
        ensure!(
            start.elapsed() < Duration::from_secs(150),
            "Spotify sign-in timed out."
        );
        match socket.accept() {
            Err(e) if e.kind() == std::io::ErrorKind::WouldBlock => {
                std::thread::sleep(Duration::from_millis(100))
            }
            Err(_) => bail!("Spotify callback failed."),
            Ok((mut stream, _)) => {
                stream.set_read_timeout(Some(Duration::from_secs(2)))?;
                stream.set_write_timeout(Some(Duration::from_secs(2)))?;
                let mut line = String::new();
                let mut request = BufReader::new((&stream).take(16384));
                if request.read_line(&mut line).is_err() {
                    continue;
                }
                let Some(code) = callback(&line, &state) else {
                    continue;
                };
                let _=stream.write_all(b"HTTP/1.1 200 OK\r\nContent-Type: text/plain\r\nConnection: close\r\nCache-Control: no-store\r\n\r\nReturn to Morn to check Spotify sign-in.");
                ensure!(!code.is_empty(), "Spotify authorization was declined.");
                break Zeroizing::new(code);
            }
        }
    };
    let response: Value = client
        .post("https://accounts.spotify.com/api/token")
        .form(&[
            ("client_id", id),
            ("grant_type", "authorization_code"),
            ("code", code.as_str()),
            ("redirect_uri", REDIRECT),
            ("code_verifier", verifier.as_str()),
        ])
        .send()
        .and_then(|r| r.error_for_status())
        .and_then(|r| r.json())
        .map_err(|_| anyhow!("Spotify could not connect. Try again in your browser."))?;
    Ok(response["access_token"]
        .as_str()
        .context("Spotify did not return a session.")?
        .to_owned())
}

fn work(app: AppHandle, action: Operation, value: String) -> Result<Value> {
    let session = app.state::<Spotify>();
    let lock = || {
        session
            .0
            .lock()
            .map_err(|_| anyhow!("Reopen Morn to reconnect Spotify."))
    };
    let (configured, custom) = client_id(&app)?;
    ensure!(value.len() <= 400, "Use a shorter song or artist name.");
    if action == Operation::DeveloperDashboard {
        open::that("https://developer.spotify.com/dashboard")
            .map_err(|_| anyhow!("Could not open Spotify Developer Dashboard."))?;
        return Ok(Value::Null);
    }
    if action == Operation::Configure {
        ensure!(
            custom || configured.is_empty(),
            "This build uses Morn's registered Spotify app."
        );
        if value.trim().is_empty() {
            match fs::remove_file(config_path(&app)?) {
                Ok(()) => (),
                Err(e) if e.kind() == std::io::ErrorKind::NotFound => (),
                Err(e) => return Err(e.into()),
            }
        } else {
            save_client_id(&app, value.trim())?;
        }
        *lock()? = None;
        return Ok(Value::Null);
    }
    if action == Operation::BrowserLogin {
        open::that(
            "https://accounts.spotify.com/en/login?continue=https%3A%2F%2Fopen.spotify.com%2F",
        )
        .map_err(|_| anyhow!("Could not open Spotify sign-in in the default browser."))?;
        return Ok(Value::Null);
    }
    if action == Operation::Open {
        let mut url = Url::parse("https://open.spotify.com/")?;
        let mut path = url.path_segments_mut().unwrap();
        if let Some(id) = value.strip_prefix("track:") {
            ensure!(track(id), "Invalid track link.");
            path.push("track").push(id);
        } else {
            path.push("search").push(&value);
        }
        drop(path);
        open::that(url.as_str()).map_err(|_| anyhow!("Could not open Spotify."))?;
        return Ok(Value::Null);
    }
    let client = Client::builder()
        .user_agent(concat!("Morn/", env!("CARGO_PKG_VERSION")))
        .https_only(true)
        .redirect(Policy::none())
        .timeout(Duration::from_secs(15))
        .build()?;
    match action {
        Operation::Status => {
            return Ok(
                json!({"connected":lock()?.is_some(),"configured":!configured.is_empty(),"custom":custom,"redirectUri":REDIRECT}),
            )
        }
        Operation::Connect => {
            let access = login(&client, &configured)?;
            ensure!(
                client_id(&app)?.0 == configured,
                "Spotify configuration changed. Connect again."
            );
            *lock()? = Some(Arc::new(Zeroizing::new(access)));
            return Ok(Value::Null);
        }
        Operation::Disconnect => {
            *lock()? = None;
            return Ok(Value::Null);
        }
        _ => (),
    }
    let token = lock()?
        .clone()
        .context("Connect Spotify to search and play in Morn.")?;
    let req = match action {
        Operation::Search => client.get("https://api.spotify.com/v1/search").query(&[
            ("q", value.as_str()),
            ("type", "track"),
            ("limit", "8"),
        ]),
        Operation::Play => {
            ensure!(track(&value), "Choose a valid Spotify track.");
            client
                .put("https://api.spotify.com/v1/me/player/play")
                .json(&json!({"uris":[format!("spotify:track:{value}")]}))
        }
        Operation::Pause => client
            .put("https://api.spotify.com/v1/me/player/pause")
            .body(""),
        _ => unreachable!(),
    };
    let reply = req
        .bearer_auth(token.as_str())
        .send()
        .map_err(|_| anyhow!("Cannot reach Spotify."))?;
    match reply.status().as_u16() {
        401 => {
            *lock()? = None;
            bail!("Spotify session expired. Reconnect to continue.")
        }
        403 => bail!("Spotify denied this action. Check app access and Premium for playback."),
        404 => bail!("Open Spotify and play a song to activate a device first."),
        429 => bail!("Spotify is busy. Please wait before retrying."),
        200..=299 => (),
        _ => bail!("Spotify could not finish that action."),
    }
    if action != Operation::Search {
        return Ok(Value::Null);
    }
    let data: Value = reply
        .json()
        .map_err(|_| anyhow!("Invalid Spotify response."))?;
    let mut out = vec![];
    for item in data["tracks"]["items"]
        .as_array()
        .context("No Spotify results.")?
    {
        if let Some(id) = item["id"].as_str().filter(|s| track(s)) {
            out.push(json!({"id":id,"name":item["name"],"artist": item["artists"][0]["name"]}));
        }
    }
    Ok(json!(out))
}

#[tauri::command]
pub async fn spotify(app: AppHandle, action: Operation, value: String) -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move || work(app, action, value))
        .await
        .map_err(|_| "Spotify task stopped.".to_owned())?
        .map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn checks_spotify_state_and_song_ids() {
        let line = "GET /callback?state=matching&code=accepted HTTP/1.1";
        assert_eq!(callback(line, "matching").as_deref(), Some("accepted"));
        assert!(callback(line, "wrong").is_none());
        assert!(callback("GET /?code=accepted HTTP/1.1", "matching").is_none());
        assert!(valid_client_id("0123456789abcdef0123456789abcdef"));
        assert!(!valid_client_id("abc"));
        assert!(!valid_client_id("zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz"));
        assert!(track("1234567890ABCDEFGHIJKL"));
        assert!(!track("https://example.com"));
    }
}
