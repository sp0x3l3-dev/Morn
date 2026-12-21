use super::*;
use regex::Regex;
use std::{
    io::{Read, Seek, SeekFrom, Write},
    net::{TcpStream, ToSocketAddrs},
    sync::OnceLock,
    time::Instant,
};

pub fn move_root(c: &Context) -> Result<Value> {
    let parent = c
        .app
        .dialog()
        .file()
        .blocking_pick_folder()
        .context("Folder selection cancelled")?
        .into_path()
        .map_err(|_| anyhow!("Choose a local folder"))?
        .canonicalize()?;
    let old = c.root.canonicalize()?;
    ensure!(
        !parent.starts_with(&old),
        "Choose a folder outside the current launcher folder"
    );
    let next = parent.join("MornData");
    ensure!(!next.exists(), "That folder already contains MornData");
    let stage = tempfile::tempdir_in(&parent)?;
    c.job.phase("Copying launcher data");
    packs::copy_tree(&old, stage.path())?;
    fs::rename(stage.path(), &next)?;
    let mut config = c.config.clone();
    config.root = next.to_string_lossy().into_owned();
    c.write_settings(&config)?;
    Ok(json!(next))
}
fn backup_dir(c: &Context, i: &Instance) -> Result<PathBuf> {
    directory(c.root.join("backups").join(&i.id))
}
// A foreground operation must never wait for an entire world or mod archive.
fn copy_snapshot(
    src: &Path,
    dest: &Path,
    buffer: &mut [u8],
    yield_now: &impl Fn() -> bool,
) -> Result<bool> {
    ensure!(
        src.is_dir() && !src.is_symlink(),
        "Invalid or linked backup source"
    );
    fs::create_dir(dest)?;
    for entry in fs::read_dir(src)? {
        if yield_now() {
            return Ok(false);
        }
        let entry = entry?;
        let kind = entry.file_type()?;
        let name = entry
            .file_name()
            .into_string()
            .map_err(|_| anyhow!("Non-Unicode file name"))?;
        let target = dest.join(leaf(&name)?);
        if kind.is_dir() {
            if !copy_snapshot(&entry.path(), &target, buffer, yield_now)? {
                return Ok(false);
            }
        } else if kind.is_file() {
            let mut source = fs::File::open(entry.path())?;
            let mut output = fs::File::create_new(target)?;
            loop {
                if yield_now() {
                    return Ok(false);
                }
                let n = source.read(buffer)?;
                if n == 0 {
                    break;
                }
                output.write_all(&buffer[..n])?;
            }
            output.flush()?;
            output.set_permissions(source.metadata()?.permissions())?;
        } else {
            bail!("Cannot back up a linked or special file: {name}");
        }
    }
    Ok(!yield_now())
}

fn snapshot(
    c: &Context,
    i: &Instance,
    world: &str,
    background: bool,
    cleanup: &mut Vec<tempfile::TempDir>,
) -> Result<bool> {
    let folder = backup_dir(c, i)?;
    let stage = tempfile::Builder::new()
        .prefix(".partial-")
        .tempdir_in(&folder)?;
    let from = if world.is_empty() {
        c.dir(i)?
    } else {
        safe(&c.dir(i)?.join("saves"), leaf(world)?)?
    };
    let work = c.app.state::<Work>();
    let interrupted = || {
        c.job.stop.load(Ordering::Relaxed)
            || (background && !work.waiting.lock().unwrap().is_empty())
    };
    let saved = copy_snapshot(
        &from,
        &stage.path().join("data"),
        &mut vec![0; 256 * 1024],
        &interrupted,
    );
    if !matches!(saved, Ok(true)) || interrupted() {
        cleanup.push(stage);
        saved?;
        return Ok(false);
    }
    fs::write(
        stage.path().join("record.json"),
        serde_json::to_vec(&json!({"world":world,"time":now(),"instance":i}))?,
    )?;
    let key = format!("{}-{}", now(), Uuid::new_v4());
    fs::rename(stage.path(), folder.join(&key))?;
    // Retire only complete older snapshots after the new copy is published.
    for entry in backups(c, i)?
        .iter()
        .filter(|e| e["world"] == world && e["key"] != key)
        .skip(c.config.backups.saturating_sub(1) as usize)
    {
        let old = safe(&folder, leaf(string(entry, "key")?)?)?;
        let retired = tempfile::Builder::new()
            .prefix(".retired-")
            .tempdir_in(&folder)?;
        fs::rename(old, retired.path().join("data"))?;
        cleanup.push(retired);
    }
    Ok(true)
}

fn backup(c: &Context, i: &Instance, world: &str) -> Result<()> {
    c.job.phase("Backing up local files");
    ensure!(
        snapshot(c, i, world, false, &mut Vec::new())?,
        "Backup cancelled"
    );
    Ok(())
}

pub fn automatic(
    c: &Context,
    i: &Instance,
    cleanup: &mut Vec<tempfile::TempDir>,
) -> Result<Option<&'static str>> {
    if safe(&c.dir(i)?, "saves")?
        .read_dir()?
        .next()
        .transpose()?
        .is_none()
    {
        return Ok(None);
    }
    Ok(Some(if snapshot(c, i, "", true, cleanup)? {
        "Complete"
    } else {
        "Skipped to make way for another task or cancelled. Previous backups kept."
    }))
}
fn backups(c: &Context, i: &Instance) -> Result<Vec<Value>> {
    let mut list = vec![];
    for f in fs::read_dir(backup_dir(c, i)?)?.flatten() {
        if !f.file_type()?.is_dir() || f.file_name().to_string_lossy().starts_with('.') {
            continue;
        }
        if let Ok(meta) = read_json(&f.path().join("record.json")) {
            list.push(json!({"key":f.file_name().to_string_lossy(),"world":meta["world"],"time":meta["time"]}))
        }
    }
    list.sort_by_key(|e| std::cmp::Reverse(e["time"].as_i64().unwrap_or(0)));
    Ok(list)
}
fn restore(c: &Context, i: &Instance, key: &str) -> Result<()> {
    let source = safe(&backup_dir(c, i)?, leaf(key)?)?;
    let meta = read_json(&source.join("record.json"))?;
    ensure!(
        meta["instance"]["id"] == i.id,
        "Backup belongs to another instance"
    );
    let world = meta["world"].as_str().context("Invalid backup")?;
    let target = if world.is_empty() {
        c.dir(i)?
    } else {
        safe(&c.dir(i)?.join("saves"), leaf(world)?)?
    };
    let parent = target.parent().context("Cannot restore here")?;
    let stage = tempfile::tempdir_in(parent)?;
    packs::copy_tree(&source.join("data"), stage.path())?;
    let trash = directory(c.root.join("trash"))?.join(Uuid::new_v4().to_string());
    if target.exists() {
        fs::rename(&target, &trash)?;
    }
    if let Err(e) = fs::rename(stage.path(), &target) {
        let _ = fs::rename(trash, target);
        return Err(e.into());
    }
    if world.is_empty() {
        let mut original: Instance = serde_json::from_value(meta["instance"].clone())?;
        original.pre = i.pre.clone();
        original.post = i.post.clone();
        original.env = i.env.clone();
        original.jvm = i.jvm.clone();
        original.java = i.java.clone();
        c.save(&original)?;
    }
    Ok(())
}
pub fn redact(s: &str) -> String {
    static RE: OnceLock<Regex> = OnceLock::new();
    let re=RE.get_or_init(||Regex::new(r#"(?i)(?:--?accessToken|access_token|refresh_token|authorization|bearer|identityToken|client_secret|auth_session)[\s"':=,]+[^\s",]+(?:\s+[a-zA-Z0-9_.-]{30,})?|eyJ[A-Za-z0-9_.-]{40,}"#).unwrap());
    re.replace_all(s, "[redacted]").chars().take(6000).collect()
}
fn tail(p: &Path) -> String {
    let Ok(mut f) = fs::File::open(p) else {
        return String::new();
    };
    let mut text = vec![];
    let _ = f.seek(SeekFrom::End(-524288));
    let _ = f.take(524288).read_to_end(&mut text);
    String::from_utf8_lossy(&text)
        .lines()
        .map(redact)
        .collect::<Vec<_>>()
        .join("\n")
}
fn analyze(log: &str) -> Vec<Value> {
    let rules = [
        ("Out of memory", &["outofmemoryerror","java heap space","gc overhead limit exceeded"][..],"Close other apps. Increase Memory for this instance if your PC has spare RAM."),
        ("Java could not reserve RAM", &["could not reserve enough space","invalid maximum heap size"],"Lower Memory for this instance and check your Java path."),
        ("Java version or arguments", &["unsupportedclassversionerror","unsupported class file major","requires java ","unrecognized vm option","unrecognized option:"],"Clear the Java override and extra JVM arguments. Use Prepare to get the right runtime."),
        ("Missing dependency", &["missing mandatory dependencies","missing or unsupported mandatory dependencies","which is missing","not installed!","noclassdeffounderror","missing dependency","classnotfoundexception"],"Check the named mod in Content and install the matching library for this loader and Minecraft version."),
        ("Mod conflict", &["incompatible mods found","incompatible mod set","duplicate mods","duplicate mod id","mixin apply failed","mixintransformererror","mod resolution encountered","mod conflict","incompatible with"],"Check the named mods for duplicates or incompatible versions. Undo the latest update or disable the suspect mod and try again."),
        ("Graphics initialization failed", &["glfw error 655","opengl error","failed to create window","pixel format not accelerated","does not appear to support opengl"],"Disable shaders and check the graphics driver before trying again."),
        ("Storage is full", &["no space left on device","not enough space on the disk"],"Free space on the drive holding this instance before retrying."),
        ("Native Java crash", &["a fatal error has been detected by the java runtime","exc_access_violation","exception_access_violation"],"Check the problematic frame in the JVM report. Try the managed Java runtime without native mods."),
    ];
    let mut hints = vec![];
    let mut seen = [false; 8];
    for line in log.lines() {
        let lower = line.to_ascii_lowercase();
        for (n, (title, terms, fix)) in rules.iter().enumerate() {
            if !seen[n] && terms.iter().any(|q| lower.contains(q)) {
                seen[n] = true;
                hints.push(json!({"title":title,"fix":fix,"line":redact(line).chars().take(360).collect::<String>()}));
            }
        }
    }
    hints
}

fn modified(path: &Path) -> u128 {
    fs::symlink_metadata(path)
        .ok()
        .filter(|m| m.is_file())
        .and_then(|m| m.modified().ok())
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|t| t.as_millis())
        .unwrap_or_default()
}
pub(super) fn report(dir: &Path, console: &Path, started: u128) -> Value {
    let mut log = tail(console);
    let latest = dir.join("logs/latest.log");
    if modified(&latest) >= started && modified(&latest) > 0 {
        let detail = tail(&latest);
        if !detail.is_empty() && detail != log {
            if !log.is_empty() {
                log.push_str("\n--- Minecraft latest.log ---\n");
            }
            log.push_str(&detail);
        }
    }
    let crash = fs::read_dir(dir.join("crash-reports"))
        .into_iter()
        .flatten()
        .flatten()
        .filter(|e| e.path().extension().is_some_and(|e| e == "txt"))
        .map(|e| (modified(&e.path()), e.path()))
        .filter(|(stamp, _)| *stamp >= started && *stamp > 0)
        .max_by_key(|(stamp, _)| *stamp)
        .map(|(_, path)| tail(&path))
        .unwrap_or_default();
    let hints = analyze(&format!("{crash}\n{log}"));
    json!({"log":log,"crash":crash,"hints":hints})
}
pub fn run(c: &Context, i: &Instance, r: &Request) -> Result<Value> {
    let dir = c.dir(i)?;
    match r.action {
        Action::Backup => backup(c, i, r.args["world"].as_str().unwrap_or(""))?,
        Action::Restore => restore(c, i, string(&r.args, "key")?)?,
        Action::Worlds => {
            let mut list = vec![];
            for f in fs::read_dir(safe(&dir, "saves")?)?.flatten() {
                if f.file_type()?.is_dir() && f.path().join("level.dat").is_file() {
                    list.push(f.file_name().to_string_lossy().to_string())
                }
            }
            return Ok(json!({"worlds":list,"backups":backups(c,i)?}));
        }
        Action::Logs => {
            let console = c.root.join("logs").join(format!("{}.txt", i.id));
            let started =
                c.db.query_row(
                    "SELECT value FROM settings WHERE key=?1",
                    [format!("last-run:{}", i.id)],
                    |row| row.get::<_, String>(0),
                )
                .optional()?
                .and_then(|s| s.parse().ok())
                .unwrap_or_else(|| (i.last_played.max(0) as u128) * 1000);
            return Ok(report(&dir, &console, started));
        }
        _ => unreachable!(),
    }
    Ok(Value::Null)
}

fn var(mut n: u32) -> Vec<u8> {
    let mut b = vec![];
    while n >= 128 {
        b.push((n as u8) | 128);
        n >>= 7
    }
    b.push(n as u8);
    b
}
fn number(stream: &mut impl Read) -> Result<usize> {
    let mut n = 0usize;
    for shift in [0, 7, 14, 21, 28] {
        let mut b = [0];
        stream.read_exact(&mut b)?;
        n |= ((b[0] & 127) as usize) << shift;
        if b[0] < 128 {
            return Ok(n);
        }
    }
    bail!("Invalid server response")
}
fn motd(v: &Value) -> String {
    if let Some(text) = v.as_str() {
        return text.to_owned();
    }
    let mut s = v["text"].as_str().unwrap_or_default().to_string();
    for child in items(&v["extra"]) {
        s.push_str(&motd(child))
    }
    s
}
pub fn ping(target: &str) -> Result<Value> {
    let (host, port) = if let Some((h, p)) = target.rsplit_once(':') {
        (h, p.parse::<u16>()?)
    } else {
        (target, 25565)
    };
    ensure!(
        host.len() <= 253
            && !host.is_empty()
            && host
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || b".-_".contains(&b)),
        "Enter a server hostname and optional port"
    );
    let timeout = Duration::from_secs(4);
    let address = (host, port)
        .to_socket_addrs()?
        .next()
        .context("Host not found")?;
    let start = Instant::now();
    let mut stream = TcpStream::connect_timeout(&address, timeout)?;
    stream.set_read_timeout(Some(timeout))?;
    stream.set_write_timeout(Some(timeout))?;
    let mut hello = vec![0];
    hello.extend(var(767));
    hello.extend(var(host.len() as u32));
    hello.extend(host.as_bytes());
    hello.extend(port.to_be_bytes());
    hello.push(1);
    stream.write_all(&var(hello.len() as u32))?;
    stream.write_all(&hello)?;
    stream.write_all(&[1, 0])?;
    let length = number(&mut stream)?;
    ensure!(
        length <= 1 << 20 && number(&mut stream)? == 0,
        "Bad status packet"
    );
    let len = number(&mut stream)?;
    ensure!(len < length, "Invalid server message");
    let mut body = vec![0; len];
    stream.read_exact(&mut body)?;
    let response: Value = serde_json::from_slice(&body)?;
    Ok(
        json!({"ms":start.elapsed().as_millis(),"online":response["players"]["online"],"max":response["players"]["max"],"motd":motd(&response["description"])}),
    )
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn backup_yields_mid_file_and_leaves_original_untouched() {
        let root = tempfile::tempdir().unwrap();
        let src = root.path().join("play");
        let dest = root.path().join("staged");
        fs::create_dir_all(src.join("saves")).unwrap();
        let original = vec![42; 8192];
        fs::write(src.join("saves/level.dat"), &original).unwrap();
        let calls = std::cell::Cell::new(0);
        let stop = || {
            calls.set(calls.get() + 1);
            calls.get() >= 6
        };
        assert!(!copy_snapshot(&src, &dest, &mut [0; 1024], &stop).unwrap());
        assert!(dest.join("saves/level.dat").metadata().unwrap().len() < 8192);
        assert!(!dest.join("record.json").exists());
        assert_eq!(fs::read(src.join("saves/level.dat")).unwrap(), original);
        let full = root.path().join("full");
        assert!(copy_snapshot(&src, &full, &mut [0; 1024], &|| false).unwrap());
        assert_eq!(fs::read(full.join("saves/level.dat")).unwrap(), original);
    }
    #[test]
    fn redacts_credentials() {
        assert!(!redact("INFO --accessToken abcd1234").contains("abcd1234"));
        assert_eq!(analyze("java.lang.OutOfMemoryError").len(), 1)
    }
    #[test]
    fn only_current_session_errors_are_reported() {
        let tmp = tempfile::tempdir().unwrap();
        let root = tmp.path();
        let log = root.join("console.txt");
        fs::write(&log, "OpenGL 4.6 initialized").unwrap();
        fs::create_dir(root.join("crash-reports")).unwrap();
        fs::create_dir(root.join("logs")).unwrap();
        let file = root.join("crash-reports/error.txt");
        fs::write(&file, "OutOfMemoryError").unwrap();
        let latest = root.join("logs/latest.log");
        fs::write(latest, "GLFW error 65542").unwrap();
        let data = report(root, &log, 0);
        assert_eq!(data["hints"].as_array().unwrap().len(), 2);
        let stale = report(root, &log, u128::MAX);
        assert_eq!(stale["crash"], "");
        assert_eq!(stale["hints"], json!([]));
        let matches =
            analyze("Mixin apply failed for Widget --accessToken secret\nMixin apply failed");
        assert_eq!(matches.len(), 1);
        assert!(!matches[0].to_string().contains("secret"));
        assert!(matches[0]["line"].as_str().unwrap().contains("Widget"));
    }
    #[test]
    fn packet_size_roundtrip() {
        for n in [0, 127, 128, 1024, 65535] {
            assert_eq!(number(&mut var(n).as_slice()).unwrap(), n as usize)
        }
    }
}
