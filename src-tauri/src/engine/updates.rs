use super::*;
use tauri_plugin_updater::UpdaterExt;

const CHANNEL: Option<&str> = option_env!("MORN_UPDATE_CHANNEL");
const REPO: Option<&str> = option_env!("MORN_REPOSITORY");
const PUBLIC_KEY: &str = include_str!("../../update-public-key.txt");

pub(crate) fn enabled() -> bool {
    matches!(CHANNEL, Some("preview" | "stable")) && REPO.is_some()
}

#[derive(Deserialize)]
struct Release {
    tag_name: String,
    draft: bool,
    prerelease: bool,
    assets: Vec<Asset>,
}

#[derive(Deserialize)]
struct Asset {
    name: String,
}

fn version_parts(version: &str) -> Option<[u32; 3]> {
    let mut pieces = version.split('.');
    let mut result = [0; 3];
    for value in &mut result {
        let piece = pieces.next()?;
        *value = piece.parse().ok()?;
        if piece != value.to_string() {
            return None;
        }
    }
    pieces.next().is_none().then_some(result)
}

fn latest(releases: &[Release], preview: bool) -> Option<(&str, &str)> {
    releases
        .iter()
        .filter_map(|release| {
            if release.draft || !release.assets.iter().any(|a| a.name == "latest.json") {
                return None;
            }
            let tag = release.tag_name.as_str();
            let (version, sequence) = if release.prerelease {
                if !preview {
                    return None;
                }
                let (v, n) = tag.strip_prefix("preview-")?.split_once('-')?;
                if !n.bytes().all(|c| c.is_ascii_digit()) {
                    return None;
                }
                (v, n.parse::<u64>().ok()?)
            } else {
                (tag.strip_prefix('v')?, 0)
            };
            Some((
                (version_parts(version)?, !release.prerelease, sequence),
                tag,
                version,
            ))
        })
        .max_by_key(|r| r.0)
        .map(|(_, tag, version)| (tag, version))
}

fn check_choice(wanted: Option<&str>, available: Option<&str>) -> Result<()> {
    ensure!(
        wanted.is_none() || wanted == available,
        "The available update changed. Check again before installing."
    );
    Ok(())
}

async fn find(app: &AppHandle) -> Result<Option<tauri_plugin_updater::Update>> {
    ensure!(
        enabled(),
        "Updates are available in published builds of Morn."
    );
    let repo = REPO.context("Missing release repository")?;
    ensure!(
        repo.split('/').count() == 2
            && repo.split('/').all(|s| !s.is_empty()
                && s.bytes()
                    .all(|b| b.is_ascii_alphanumeric() || b"-_.".contains(&b))),
        "Invalid release repository"
    );
    // GitHub's /latest endpoint excludes pre-releases. Use only published Morn
    // tags with manifests, then construct the URL from the built-in repository.
    let response = reqwest::Client::builder()
        .https_only(true)
        .user_agent(concat!(
            "Morn/",
            env!("CARGO_PKG_VERSION"),
            " desktop updater"
        ))
        .timeout(Duration::from_secs(18))
        .build()?
        .get(format!(
            "https://api.github.com/repos/{repo}/releases?per_page=30"
        ))
        .send()
        .await
        .context("Could not reach GitHub. Check your connection and try again.")?;
    if matches!(response.status().as_u16(), 403 | 429) {
        bail!("GitHub has limited update checks. Try again later.");
    }
    ensure!(
        response.status().is_success(),
        "GitHub could not return the Morn release list."
    );
    let releases = response
        .json::<Vec<Release>>()
        .await
        .context("Could not read the release list.")?;
    let (tag, version) = latest(&releases, CHANNEL == Some("preview"))
        .context("No signed releases are available yet. Try again later.")?;
    let root = format!("https://github.com/{repo}/releases/download/{tag}/");
    let updater = app
        .updater_builder()
        .pubkey(PUBLIC_KEY.trim())
        .endpoints(vec![format!("{root}latest.json").parse()?])?
        .timeout(Duration::from_secs(25))
        .build()?;
    let update = updater
        .check()
        .await
        .context("Could not read the signed update information.")?;
    if let Some(update) = &update {
        ensure!(
            update.version == version
                && update
                    .download_url
                    .as_str()
                    .starts_with(&format!("{root}Morn-{version}-")),
            "The installer does not match the published Morn version."
        );
    }
    Ok(update)
}

#[derive(Serialize, Clone)]
struct Progress {
    received: u64,
    total: Option<u64>,
    installing: bool,
}

async fn perform(app: &AppHandle, expected: Option<&str>) -> Result<String> {
    let candidate = find(app).await?;
    check_choice(expected, candidate.as_ref().map(|u| u.version.as_str()))?;
    let Some(mut update) = candidate else {
        return Ok(String::new());
    };
    if expected.is_none() {
        return Ok(update.version);
    }
    let work = app.state::<Work>();
    let _guard = work
        .gate
        .try_lock()
        .context("Close Minecraft and wait for other tasks before installing.")?;
    ensure!(
        work.waiting.lock().unwrap().is_empty(),
        "Wait for the download queue to finish first."
    );
    ensure!(
        !work.hosts.busy(),
        "Stop your local servers before updating Morn."
    );
    update.timeout = Some(Duration::from_secs(600));
    let mut received = 0u64;
    let mut last = std::time::Instant::now();
    let package = update
        .download(
            |size, total| {
                received += size as u64;
                if last.elapsed().as_millis() >= 100 || total == Some(received) {
                    let _ = app.emit(
                        "morn-update",
                        Progress {
                            received,
                            total,
                            installing: false,
                        },
                    );
                    last = std::time::Instant::now();
                }
            },
            || {},
        )
        .await
        .context(
            "Download or signature verification failed. The installed version is unchanged.",
        )?;
    let _ = app.emit(
        "morn-update",
        Progress {
            received,
            total: Some(received),
            installing: true,
        },
    );
    // Tauri re-verifies the signed version and artifact before installing.
    tauri::async_runtime::spawn_blocking(move || update.install(package))
        .await?
        .context("Morn could not apply the update. Close other copies of Morn and try again.")?;
    app.restart()
}

#[tauri::command]
pub async fn check_update(app: AppHandle, expected: Option<String>) -> Result<String, String> {
    perform(&app, expected.as_deref())
        .await
        .map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    fn release(tag: &str) -> Release {
        Release {
            tag_name: tag.into(),
            draft: false,
            prerelease: tag.starts_with("preview-"),
            assets: vec![Asset {
                name: "latest.json".into(),
            }],
        }
    }
    #[test]
    fn channel_and_version_order_are_explicit() {
        let list = [
            release("preview-0.9.10-3"),
            release("preview-0.9.10-12"),
            release("v0.9.2"),
            release("preview-0.9.3-99"),
        ];
        assert_eq!(latest(&list, true), Some(("preview-0.9.10-12", "0.9.10")));
        assert_eq!(latest(&list, false), Some(("v0.9.2", "0.9.2")));
        assert_eq!(
            latest(&[release("v0.9.1"), release("preview-0.9.1-4")], true),
            Some(("v0.9.1", "0.9.1"))
        );
    }
    #[test]
    fn drafts_old_previews_and_unexpected_tags_are_skipped() {
        let mut draft = release("v2.0.0");
        draft.draft = true;
        let mut old = release("preview-0.9.0-2");
        old.assets.clear();
        assert!(latest(
            &[
                draft,
                old,
                release("preview-0.9.1-x"),
                release("v1.2.3/path"),
                release("v2.1"),
                release("v1.2.03")
            ],
            true
        )
        .is_none());
    }
    #[test]
    fn a_new_release_requires_fresh_confirmation() {
        assert!(check_choice(None, Some("0.9.2")).is_ok());
        assert!(check_choice(Some("0.9.2"), Some("0.9.2")).is_ok());
        assert!(check_choice(Some("0.9.2"), Some("0.9.3")).is_err());
        assert!(check_choice(Some("0.9.2"), None).is_err());
    }
}
