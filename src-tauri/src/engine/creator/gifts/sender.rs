// Owner-only live gifts. No repository credentials are bundled or returned to the webview.
use super::*;
use base64::{engine::general_purpose::STANDARD, Engine};
use std::io::Write;
use std::process::{Command, Stdio};

const OWNER_ERROR: &str = "Sign in to the active Morn owner account to manage coins.";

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

fn username(args: &Value) -> Result<&str> {
    let name = string(args, "name")?;
    ensure!(
        (1..=16).contains(&name.len())
            && name.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_'),
        "Enter a Minecraft Java username."
    );
    Ok(name)
}

fn input(args: &Value) -> Result<(&str, i32)> {
    let name = username(args)?;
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

fn history(gifts: &[Gift], to: Uuid) -> Vec<&Gift> {
    let target = recipient(to);
    let reversed: HashSet<_> = gifts.iter().filter_map(|g| g.original.as_ref()).collect();
    gifts
        .iter()
        .rev()
        .filter(|g| g.kind == Kind::Give && g.target == target && !reversed.contains(&g.id))
        .collect()
}

fn validate_undo(gifts: &[Gift], to: Uuid, original: &str, coins: i32) -> Result<()> {
    ensure!(
        history(gifts, to)
            .iter()
            .any(|g| g.id == original && g.coins == coins),
        "This gift is unavailable or already reversed. Refresh the list."
    );
    Ok(())
}

#[derive(PartialEq, Eq)]
struct Review {
    id: Uuid,
    to: Uuid,
    coins: i32,
    mode: Kind,
    original: Option<String>,
}

// One reviewed operation per owner session. Bind the confirmation to the exact
// amount, target, action and original gift. Reopening GitHub reuses its ID.
static REVIEW: Mutex<Option<Review>> = Mutex::new(None);

impl Review {
    fn folder(&self) -> &'static str {
        match self.mode {
            Kind::Give => "inbox",
            _ => "adjustments",
        }
    }

    fn line(&self) -> String {
        let mut value = json!({
            "id":self.id.simple().to_string(), "target":recipient(self.to), "coins":self.coins
        });
        if self.mode != Kind::Give {
            value["kind"] = json!(self.mode);
        }
        if let Some(original) = &self.original {
            value["original"] = json!(original);
        }
        value.to_string()
    }

    fn published(&self, gifts: &[Gift]) -> bool {
        let target = recipient(self.to);
        let id = self.id.simple().to_string();
        gifts.iter().any(|g| {
            g.id == id
                && g.target == target
                && g.coins == self.coins
                && g.kind == self.mode
                && g.original == self.original
        })
    }
}

fn browser_url(review: &Review) -> Result<reqwest::Url> {
    let id = review.id;
    let line = review.line();
    let mut url = reqwest::Url::parse("https://github.com/sp0x3l3-dev/Morn/new/main/live/")?
        .join(review.folder())?;
    url.query_pairs_mut()
        .append_pair("filename", &format!("{}.json", id.simple()))
        .append_pair("value", &line);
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

fn publish(mut cmd: Command, review: &Review) -> Result<()> {
    let id = review.id;
    let line = review.line();
    let file = format!(
        "repos/sp0x3l3-dev/Morn/contents/live/{}/{}.json",
        review.folder(),
        id.simple()
    );
    // Create only. Never supply a SHA, so retrying cannot replace a previous receipt.
    let body = json!({
        "message":format!("Request Morn coin change {}", id.simple()),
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
    if step == "history" {
        let (name, to) = profile(c, username(a)?)?;
        let gifts = fetch(c)?;
        verify(c, &r.id)?;
        let choices: Vec<_> = history(&gifts, to)
            .into_iter()
            .map(|g| json!({"id":g.id,"coins":g.coins}))
            .collect();
        return Ok(json!({"name":name, "uuid":to.to_string(), "choices":choices}));
    }
    let (name, coins) = input(a)?;
    let mode: Kind = serde_json::from_value(a["mode"].clone())?;
    let original = if mode == Kind::Undo {
        Some(string(a, "original")?.to_owned())
    } else {
        ensure!(a["original"].is_null(), "Unexpected gift reference.");
        None
    };
    if step == "review" {
        let (name, to) = profile(c, name)?;
        if let Some(ref gift) = original {
            validate_undo(&fetch(c)?, to, gift, coins)?;
        }
        verify(c, &r.id)?;
        let id = Uuid::new_v4();
        let result = json!({
            "name":name, "uuid":to.to_string(), "coins":coins,
            "receipt":id.simple().to_string(), "mode":mode, "original":original
        });
        *REVIEW.lock().unwrap() = Some(Review {
            id,
            to,
            coins,
            mode,
            original,
        });
        return Ok(result);
    }
    let review = Review {
        id: receipt(a)?,
        to: Uuid::parse_str(string(a, "uuid")?)?,
        coins,
        mode,
        original,
    };
    if step == "status" {
        let gifts = fetch(c).map_err(|_| anyhow!("The live list is unavailable. Check again."))?;
        return Ok(json!({"status":if review.published(&gifts) {"published"} else {"waiting"}}));
    }
    ensure!(step == "send" || step == "browser", "Unknown coin action.");
    ensure!(
        a["confirmed"] == true && REVIEW.lock().unwrap().as_ref() == Some(&review),
        "Review and confirm this exact change first."
    );
    let (_, current) = profile(c, name)?;
    ensure!(current == review.to, "Player changed. Review again.");
    if let Some(ref gift) = review.original {
        let gifts = fetch(c)?;
        if review.published(&gifts) {
            return Ok(json!({"status":"published"}));
        }
        validate_undo(&gifts, current, gift, coins)?;
    }
    let direct = (step == "send").then(owner_cli).flatten();
    // A profile switch during either lookup must abort the submission.
    verify(c, &r.id)?;
    if let Some(cmd) = direct {
        let ok = publish(cmd, &review).is_ok();
        return Ok(json!({"status":if ok {"queued"} else {"uncertain"}}));
    }
    open::that(browser_url(&review)?.as_str()).context("Could not open GitHub.")?;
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
    fn history_is_player_specific_and_excludes_undone_or_global_gifts() -> Result<()> {
        let to = Uuid::new_v4();
        let other = Uuid::new_v4();
        let target = recipient(to);
        let change = Review {
            id: Uuid::new_v4(),
            to,
            coins: 45,
            mode: Kind::Undo,
            original: Some("test".into()),
        };
        let mut gifts = vec![
            json!({"id":"public","target":"all","coins":50}),
            json!({"id":"test","target":target,"coins":45}),
            json!({"id":"other","target":recipient(other),"coins":23}),
        ];
        let read = |list: &[Value]| parse(json!({"schema":2,"gifts":list}).to_string().as_bytes());
        let live = read(&gifts)?;
        assert_eq!(history(&live, to).len(), 1);
        assert!(validate_undo(&live, to, "test", 45).is_ok());
        assert!(validate_undo(&live, to, "test", 46).is_err());
        assert!(validate_undo(&live, other, "test", 45).is_err());
        assert!(validate_undo(&live, to, "public", 50).is_err());
        assert_eq!(
            browser_url(&change)?.path(),
            "/sp0x3l3-dev/Morn/new/main/live/adjustments"
        );
        assert!(!change.published(&live));
        gifts.push(serde_json::from_str(&change.line())?);
        let live = read(&gifts)?;
        assert!(change.published(&live));
        assert!(history(&live, to).is_empty());
        assert!(validate_undo(&live, to, "test", 45).is_err());
        Ok(())
    }

    #[test]
    fn browser_and_direct_use_the_same_private_target_and_stable_receipt() -> Result<()> {
        let id = Uuid::new_v4();
        let to = Uuid::new_v4();
        let review = Review {
            id,
            to,
            coins: 25,
            mode: Kind::Give,
            original: None,
        };
        let line = review.line();
        let url = browser_url(&review)?;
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
