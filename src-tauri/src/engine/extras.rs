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
fn backup(c: &Context, i: &Instance, world: &str) -> Result<()> {
    c.job.phase("Backing up local files");
    let folder = backup_dir(c, i)?;
    let stage = tempfile::tempdir_in(&folder)?;
    let from = if world.is_empty() {
        c.dir(i)?
    } else {
        safe(&c.dir(i)?.join("saves"), leaf(world)?)?
    };
    packs::copy_tree(&from, &stage.path().join("data"))?;
    fs::write(
        stage.path().join("record.json"),
        serde_json::to_vec(&json!({"world":world,"time":now(),"instance":i}))?,
    )?;
    let key = format!("{}-{}", now(), Uuid::new_v4());
    fs::rename(stage.path(), folder.join(&key))?;
    let entries = backups(c, i)?;
    for entry in entries
        .iter()
        .filter(|e| e["world"] == world)
        .skip(c.config.backups as usize)
    {
        let name = string(entry, "key")?;
        if key != name {
            fs::remove_dir_all(safe(&folder, leaf(name)?)?)?
        }
    }
    Ok(())
}
pub fn automatic(c: &Context, i: &Instance) -> Result<()> {
    if c.dir(i)?.join("saves").read_dir()?.next().is_some() {
        backup(c, i, "")?
    }
    Ok(())
}
fn backups(c: &Context, i: &Instance) -> Result<Vec<Value>> {
    let mut list = vec![];
    for f in fs::read_dir(backup_dir(c, i)?)?.flatten() {
        if !f.file_type()?.is_dir() {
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
fn analyze(log: &str) -> Vec<&'static str> {
    let l = log.to_lowercase();
    let mut hints = vec![];
    for (terms,hint) in [
        (&["outofmemoryerror","java heap space","could not reserve enough space"][..],"Check available RAM. Increase the instance heap for Java heap errors, or lower it when the JVM cannot reserve memory."),
        (&["unsupportedclassversionerror","unsupported class file","requires java","unrecognized vm option"],"Clear the Java override and custom JVM flags. Prepare again to use the manifest runtime."),
        (&["missing mandatory dependencies","requires version","mod resolution encountered","noclassdeffounderror","missing dependency"],"A dependency may be missing. Check the first named mod and its required loader and library versions."),
        (&["incompatible mod","duplicate mod","mixin apply failed","mod conflict","duplicate key"],"Disable recently changed mods or undo the last update. Check for duplicates and incompatible loaders."),
        (&["glfw error","opengl","pixel format not accelerated"],"Check the GPU driver and disable shaders before retrying.")
    ]{if terms.iter().any(|q|l.contains(q)){hints.push(hint)}}
    hints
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
            let mut log = tail(&c.root.join("logs").join(format!("{}.txt", i.id)));
            if log.is_empty() {
                log = tail(&dir.join("logs/latest.log"))
            }
            let crash = fs::read_dir(dir.join("crash-reports"))
                .into_iter()
                .flatten()
                .flatten()
                .filter(|e| {
                    e.file_type().is_ok_and(|f| f.is_file())
                        && e.path().extension().is_some_and(|e| e == "txt")
                })
                .max_by_key(|e| e.file_name())
                .map(|e| tail(&e.path()))
                .unwrap_or_default();
            return Ok(
                json!({"log":log,"crash":crash,"hints":analyze(&format!("{log}\n{crash}"))}),
            );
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
    fn redacts_credentials() {
        assert!(!redact("INFO --accessToken abcd1234").contains("abcd1234"));
        assert_eq!(analyze("java.lang.OutOfMemoryError").len(), 1)
    }
    #[test]
    fn packet_size_roundtrip() {
        for n in [0, 127, 128, 1024, 65535] {
            assert_eq!(number(&mut var(n).as_slice()).unwrap(), n as usize)
        }
    }
}
