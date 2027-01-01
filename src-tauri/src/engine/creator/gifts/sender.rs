// Owner-only live gifts. No repository credentials are bundled or returned to the webview.
use super::*;
use base64::{engine::general_purpose::STANDARD, Engine};
use std::io::Write;
use std::process::{Command, Stdio};

const OWNER_ERROR: &str = "Sign in to the active Morn owner account to give coins.";

fn authorized(id: &str, active: bool, signed_in: bool, busy: bool) -> bool {
    active && signed_in && !busy && id == auth::OWNER
}

fn verify(c: &Context, requested: &str) -> Result<()> {
    let state = tauri::async_runtime::block_on(auth::auth_state(c.app.clone()))
        .map_err(|_| anyhow!(OWNER_ERROR))?;
    let valid = state.accounts.iter().any(|p| {
        let id = &p.profile.id;
        id == requested
            && authorized(
                id,
                p.active,
                p.signed_in,
                p.removing || p.needs_login || p.refreshing,
            )
    });
    ensure!(valid && state.progress.is_none(), OWNER_ERROR);
    Ok(())
}

fn input(args: &Value) -> Result<(&str, i32)> {
    let name = string(args, "name")?;
    ensure!(
        (1..=16).contains(&name.len())
            && name.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_'),
        "Enter a Minecraft Java username."
    );
    let coins = args["coins"]
        .as_i64()
        .and_then(|n| i32::try_from(n).ok())
        .filter(|n| *n > 0)
        .context("Enter a positive whole number up to 2,147,483,647.")?;
    Ok((name, coins))
}

fn profile(c: &Context, name: &str) -> Result<(String, Uuid)> {
    let http = c.http()?;
    for base in [
        "https://api.minecraftservices.com/minecraft/profile/lookup/name/",
        "https://api.mojang.com/users/profiles/minecraft/",
    ] {
        let url = format!("{base}{name}");
        let Ok(res) = http.get(&url).timeout(Duration::from_secs(8)).send() else {
            continue;
        };
        if !res.status().is_success() || res.url().as_str() != url {
            continue;
        }
        let user: Value = serde_json::from_slice(&net::data(res, 8192)?)?;
        let found = string(&user, "name")?;
        ensure!(found.eq_ignore_ascii_case(name), "Profile mismatch.");
        return Ok((found.into(), Uuid::parse_str(string(&user, "id")?)?));
    }
    bail!("Could not verify this Minecraft username. Check the name or try again.")
}

fn receipt(args: &Value) -> Result<Uuid> {
    let value = string(args, "receipt")?;
    let id = Uuid::parse_str(value)?;
    ensure!(
        id.simple().to_string() == value && id.get_version_num() == 4,
        "Invalid gift receipt."
    );
    Ok(id)
}

fn request(id: Uuid, to: Uuid, coins: i32) -> String {
    json!({"id":id.simple().to_string(), "target":recipient(to), "coins":coins}).to_string()
}

fn browser_url(id: Uuid, line: &str) -> Result<reqwest::Url> {
    let mut url = reqwest::Url::parse("https://github.com/sp0x3l3-dev/Morn/new/main/live/inbox")?;
    url.query_pairs_mut()
        .append_pair("filename", &format!("{}.json", id.simple()))
        .append_pair("value", line);
    Ok(url)
}

// Use a system installation only. Never run a shell, download a CLI or read a token.
fn cli() -> Option<Command> {
    #[cfg(windows)]
    let paths = [r"C:\Program Files\GitHub CLI\gh.exe"];
    #[cfg(target_os = "macos")]
    let paths = ["/opt/homebrew/bin/gh", "/usr/local/bin/gh"];
    #[cfg(not(any(windows, target_os = "macos")))]
    let paths = ["/usr/bin/gh", "/usr/local/bin/gh"];
    let path = paths.into_iter().find(|p| Path::new(p).is_file())?;
    let mut cmd = Command::new(path);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
    }
    cmd.args(["api", "--hostname", "github.com"])
        .env("GH_PROMPT_DISABLED", "1")
        .env("GH_NO_UPDATE_NOTIFIER", "1")
        .env_remove("GH_TOKEN")
        .env_remove("GITHUB_TOKEN")
        .stdin(Stdio::null())
        .stderr(Stdio::null());
    Some(cmd)
}

fn owner_cli() -> Option<Command> {
    let user = cli()?.args(["user", "--jq", ".id"]).output().ok()?;
    if user.status.success() && String::from_utf8_lossy(&user.stdout).trim() == "280803293" {
        return cli();
    }
    None
}

fn publish(mut cmd: Command, id: Uuid, line: &str) -> Result<()> {
    let file = format!(
        "repos/sp0x3l3-dev/Morn/contents/live/inbox/{}.json",
        id.simple()
    );
    // Create only. Never supply a SHA, so retrying cannot replace a previous receipt.
    let body = json!({
        "message":format!("Request Morn gift {}", id.simple()),
        "branch":"main", "content":STANDARD.encode(line)
    });
    let mut child = cmd
        .args(["--method", "PUT", &file, "--input", "-", "--silent"])
        .stdin(Stdio::piped())
        .stdout(Stdio::null())
        .spawn()?;
    let sent = child
        .stdin
        .take()
        .context("Gift input unavailable")?
        .write_all(body.to_string().as_bytes());
    let status = child.wait()?;
    sent?;
    ensure!(status.success(), "Gift request unconfirmed.");
    Ok(())
}

pub(in crate::engine) fn run(c: &Context, r: &Request) -> Result<Value> {
    verify(c, &r.id)?;
    let a = &r.args;
    let step = string(a, "step")?;
    let (name, coins) = input(a)?;
    if step == "review" {
        let (name, id) = profile(c, name)?;
        verify(c, &r.id)?;
        return Ok(json!({
            "name":name, "uuid":id.to_string(), "coins":coins,
            "receipt":Uuid::new_v4().simple().to_string()
        }));
    }
    let id = receipt(a)?;
    let to = Uuid::parse_str(string(a, "uuid")?)?;
    if step == "status" {
        let gifts = fetch(c).map_err(|_| anyhow!("The live list is unavailable. Check again."))?;
        let published = gifts.iter().any(|gift| {
            gift.id == id.simple().to_string()
                && gift.coins == coins
                && gift.target == recipient(to)
        });
        return Ok(json!({"status":if published {"published"} else {"waiting"}}));
    }
    ensure!(step == "send" || step == "browser", "Unknown gift action.");
    let (_, current) = profile(c, name)?;
    ensure!(
        current == to,
        "The recipient changed. Review the gift again."
    );
    let line = request(id, to, coins);
    let direct = (step == "send").then(owner_cli).flatten();
    // A profile switch during either lookup must abort the submission.
    verify(c, &r.id)?;
    if let Some(cmd) = direct {
        let ok = publish(cmd, id, &line).is_ok();
        return Ok(json!({"status":if ok {"queued"} else {"uncertain"}}));
    }
    open::that(browser_url(id, &line)?.as_str()).context("Could not open GitHub.")?;
    Ok(json!({"status":"browser"}))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_active_verified_owner_can_send() {
        assert!(authorized(auth::OWNER, true, true, false));
        for id in ["_sp0x3I_", "9f1cea93549b4273b43848f3519dc371", ""] {
            assert!(!authorized(id, true, true, false));
        }
        assert!(!authorized(auth::OWNER, false, true, false));
        assert!(!authorized(auth::OWNER, true, false, false));
        assert!(!authorized(auth::OWNER, true, true, true));
    }

    #[test]
    fn reject_bad_amounts_names_and_receipts() {
        for v in [json!(0), json!(-1), json!(1.5), json!(2147483648_i64)] {
            assert!(input(&json!({"name":"River","coins":v})).is_err());
        }
        assert!(input(&json!({"name":"bad/name","coins":1})).is_err());
        assert!(receipt(&json!({"receipt":"../oops"})).is_err());
    }

    #[test]
    fn browser_and_direct_use_the_same_private_target_and_stable_receipt() -> Result<()> {
        let id = Uuid::new_v4();
        let to = Uuid::new_v4();
        let line = request(id, to, 25);
        let url = browser_url(id, &line)?;
        assert_eq!(url.host_str(), Some("github.com"));
        assert!(!url.as_str().contains(&to.simple().to_string()));
        let pairs: std::collections::HashMap<_, _> = url.query_pairs().collect();
        assert_eq!(pairs["filename"], format!("{}.json", id.simple()));
        assert_eq!(pairs["value"], line);
        let gift: Gift = serde_json::from_str(&line)?;
        assert_eq!(gift.id, id.simple().to_string());
        assert_eq!(gift.target, recipient(to));
        assert_eq!(gift.coins, 25);
        Ok(())
    }
}
