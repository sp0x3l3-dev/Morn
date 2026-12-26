// Per-user local game servers. No network control plane, RCON or shell commands.
use super::*;
use std::{
    collections::{BTreeMap, VecDeque},
    io::{BufRead, BufReader, Write},
    net::TcpListener,
    process::{Command, Stdio},
    sync::mpsc,
    thread,
};

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Config {
    name: String,
    version: String,
    software: String,
    port: u16,
    ram: u32,
    players: u32,
    difficulty: String,
    mode: String,
    motd: String,
    seed: String,
    pvp: bool,
    whitelist: bool,
    flight: bool,
    view: u32,
    simulation: u32,
    spawn_protection: u32,
    backup: bool,
    interval: u32,
    task: String,
    message: String,
    accepted: bool,
}

impl Config {
    fn validate(&self) -> Result<()> {
        ensure!(
            self.accepted,
            "Review the Minecraft server EULA before creating a server."
        );
        ensure!(
            !self.name.trim().is_empty()
                && self.name.len() <= 90
                && self.motd.len() <= 200
                && self.seed.len() <= 120
                && self.message.len() <= 180,
            "Check the server name, seed, message and description."
        );
        for s in [&self.name, &self.motd, &self.seed, &self.message] {
            ensure!(
                !s.chars().any(char::is_control) && !s.contains('\\'),
                "Use single-line text without backslashes."
            );
        }
        identifier(&self.version)?;
        ensure!(
            matches!(self.software.as_str(), "Vanilla" | "Fabric" | "Paper"),
            "Unsupported server software."
        );
        ensure!(
            (1024..=65535).contains(&self.port)
                && (1024..=65536).contains(&self.ram)
                && (1..=200).contains(&self.players),
            "Choose a port above 1023, 1–64 GB of memory and 1–200 players."
        );
        ensure!(
            (3..=32).contains(&self.view)
                && (3..=32).contains(&self.simulation)
                && self.spawn_protection <= 128,
            "Check the world distances."
        );
        ensure!(
            matches!(
                self.mode.as_str(),
                "survival" | "creative" | "adventure" | "spectator"
            ) && matches!(
                self.difficulty.as_str(),
                "peaceful" | "easy" | "normal" | "hard"
            ),
            "Choose a valid mode and difficulty."
        );
        ensure!(
            matches!(
                self.task.as_str(),
                "save-all" | "restart" | "say" | "backup"
            ) && (self.interval == 0 || (5..=10080).contains(&self.interval)),
            "Schedules must run at least five minutes apart."
        );
        ensure!(
            self.interval == 0 || self.task != "say" || !self.message.trim().is_empty(),
            "Enter an announcement."
        );
        Ok(())
    }
    fn properties(&self) -> String {
        // Write a complete managed file. No user-controlled property keys.
        let mut text=format!("server-ip=127.0.0.1\nserver-port={}\nonline-mode=true\nenable-rcon=false\nenable-query=false\nmanagement-server-enabled=false\nenable-status=true\nlevel-name=world\n",self.port);
        for (key, value) in [
            ("motd", self.motd.clone()),
            ("level-seed", self.seed.clone()),
            ("gamemode", self.mode.clone()),
            ("difficulty", self.difficulty.clone()),
            ("max-players", self.players.to_string()),
            ("pvp", self.pvp.to_string()),
            ("white-list", self.whitelist.to_string()),
            ("enforce-whitelist", self.whitelist.to_string()),
            ("allow-flight", self.flight.to_string()),
            ("view-distance", self.view.to_string()),
            ("simulation-distance", self.simulation.to_string()),
            ("spawn-protection", self.spawn_protection.to_string()),
        ] {
            text.push_str(&format!("{key}={value}\n"));
        }
        text
    }
}

#[derive(Default, Serialize)]
#[serde(rename_all = "camelCase")]
struct Stats {
    state: String,
    started: i64,
    heap: u64,
    disk: u64,
    players: Vec<String>,
    lines: VecDeque<String>,
    next: i64,
}
impl Stats {
    fn line(&mut self, raw: &str) {
        if raw.contains("[gc]") {
            if let Some((_, after)) = raw.split_once("->") {
                if let Some(mb) = after.split('M').next().and_then(|s| s.parse().ok()) {
                    self.heap = mb;
                }
            }
            return;
        }
        let text = raw.split_once("]: ").map_or(raw, |(_, tail)| tail);
        if text.starts_with("Done (") && self.state == "Starting" {
            self.state = "Online".into();
        }
        for suffix in [" joined the game", " left the game"] {
            if let Some(name) = text.strip_suffix(suffix) {
                if valid_player(name) {
                    self.players.retain(|n| n != name);
                    if suffix.contains("joined") {
                        self.players.push(name.into());
                    }
                }
            }
        }
        if self.lines.len() >= 300 {
            self.lines.pop_front();
        }
        self.lines
            .push_back(extras::redact(raw).chars().take(1600).collect());
    }
}
fn valid_player(name: &str) -> bool {
    (1..=16).contains(&name.len()) && name.bytes().all(|c| c == b'_' || c.is_ascii_alphanumeric())
}
enum Signal {
    Stop,
    Restart,
    Line(String),
}
struct Session {
    tx: mpsc::Sender<Signal>,
    view: Arc<Mutex<Stats>>,
    alive: AtomicBool,
}
#[derive(Default)]
pub(super) struct Fleet {
    sessions: Mutex<BTreeMap<String, Arc<Session>>>,
    changing: Mutex<()>,
    exiting: Arc<AtomicBool>,
}
impl Fleet {
    pub(super) fn busy(&self) -> bool {
        self.sessions
            .lock()
            .unwrap()
            .values()
            .any(|s| s.alive.load(Ordering::Acquire))
    }
}
pub fn shutdown(work: &Work) {
    let fleet = &work.hosts;
    fleet.exiting.store(true, Ordering::Release);
    for s in fleet.sessions.lock().unwrap().values() {
        let _ = s.tx.send(Signal::Stop);
    }
    // Let the server flush world data. Never kill a Java process by name.
    for _ in 0..600 {
        if !fleet.busy() {
            break;
        }
        thread::sleep(Duration::from_millis(100));
    }
}
fn atomic(path: &Path, bytes: &[u8]) -> Result<()> {
    let mut f = tempfile::NamedTempFile::new_in(path.parent().context("Invalid location")?)?;
    f.write_all(bytes)?;
    f.as_file_mut().sync_all()?;
    f.persist(path)?;
    Ok(())
}
fn disk(path: &Path) -> u64 {
    let mut total = 0;
    if let Ok(entries) = fs::read_dir(path) {
        for e in entries.flatten() {
            if let Ok(kind) = e.file_type() {
                if kind.is_dir() {
                    total += disk(&e.path())
                } else if kind.is_file() {
                    total += e.metadata().map(|m| m.len()).unwrap_or(0)
                }
            }
        }
    }
    total
}
fn snapshots(root: &Path) -> Result<Vec<String>> {
    let dir = directory(safe(root, "backups")?)?;
    let mut ids = vec![];
    for child in fs::read_dir(dir)? {
        let e = child?;
        let name = e.file_name().to_string_lossy().to_string();
        if e.file_type()?.is_dir() && name.starts_with("world-") && identifier(&name).is_ok() {
            ids.push(name)
        }
    }
    ids.sort_by(|a, b| b.cmp(a));
    Ok(ids)
}
fn snapshot(root: &Path, auto: bool) -> Result<()> {
    let game = safe(root, "game")?;
    ensure!(
        safe(&game, "world/level.dat")?.is_file(),
        "There is no saved world to back up yet."
    );
    let dir = directory(safe(root, "backups")?)?;
    let tmp = tempfile::tempdir_in(&dir)?;
    for part in ["world", "world_nether", "world_the_end"] {
        let src = safe(&game, part)?;
        if src.is_dir() {
            packs::copy_tree(&src, &tmp.path().join(part))?;
        }
    }
    let kind = if auto { "auto" } else { "manual" };
    fs::rename(
        tmp.path(),
        dir.join(format!("world-{}-{kind}-{}", now(), Uuid::new_v4())),
    )?;
    if auto {
        for id in snapshots(root)?
            .into_iter()
            .filter(|s| s.contains("-auto-"))
            .skip(5)
        {
            fs::remove_dir_all(safe(&dir, &id)?)?;
        }
    }
    Ok(())
}
// Copy and validate everything before switching worlds. Keep a manual restore point.
fn replace_world(root: &Path, source: Option<&Path>, single: bool) -> Result<()> {
    let game = safe(root, "game")?;
    let stage = tempfile::tempdir_in(root)?;
    let prior = tempfile::tempdir_in(root)?;
    if let Some(src) = source {
        for part in ["world", "world_nether", "world_the_end"] {
            let folder = if single {
                src.to_owned()
            } else {
                safe(src, part)?
            };
            if folder.is_dir() {
                packs::copy_tree(&folder, &stage.path().join(part))?;
            }
            if single {
                break;
            }
        }
        ensure!(
            stage.path().join("world/level.dat").is_file(),
            "Select a saved Java world."
        );
    }
    if safe(&game, "world")?.exists() {
        snapshot(root, false)?;
    }
    let mut removed = vec![];
    let mut added = vec![];
    let result = (|| -> Result<()> {
        for part in ["world", "world_nether", "world_the_end"] {
            let dest = safe(&game, part)?;
            if dest.exists() {
                fs::rename(&dest, prior.path().join(part))?;
                removed.push(part);
            }
            let src = stage.path().join(part);
            if src.exists() {
                fs::rename(src, dest)?;
                added.push(part);
            }
        }
        Ok(())
    })();
    if let Err(err) = result {
        for p in added {
            let _ = fs::rename(game.join(p), stage.path().join(p));
        }
        let held = prior.keep();
        for p in removed {
            let _ = fs::rename(held.join(p), game.join(p));
        }
        bail!("World switch failed. Previous files were retained. {err}");
    }
    Ok(())
}

fn server_command(c: &Context, cfg: &Config, root: &Path) -> Result<Command> {
    cfg.validate()?;
    let game = directory(safe(root, "game")?)?;
    let mc = &cfg.version;
    let meta = game::metadata(c, mc)?;
    let major = meta["javaVersion"]["majorVersion"]
        .as_u64()
        .context("No Java version metadata.")?;
    ensure!(
        major >= 17 && meta["type"] == "release",
        "Choose a Java Edition release from 1.18 onwards."
    );
    let java = game::runtime(c, &Instance::default(), major, true)?;
    let mut cmd = game::process(&java);
    cmd.current_dir(&game)
        .arg("-Xms512M")
        .arg(format!("-Xmx{}M", cfg.ram))
        .arg("-Xlog:gc");
    let jar = safe(&game, "server.jar")?;
    let lock_path = safe(root, "software.json")?;
    let mut lock = if lock_path.exists() {
        read_json(&lock_path)?
    } else {
        json!({})
    };
    if lock["software"] != cfg.software || lock["version"] != *mc {
        lock = json!({"software":cfg.software,"version":mc});
    }
    if cfg.software == "Paper" {
        let builds = c.json(
            &format!("https://fill.papermc.io/v3/projects/paper/versions/{mc}/builds"),
            3600,
        )?;
        let build = items(&builds)
            .iter()
            .find(|v| {
                v["channel"] == "STABLE" && (lock["build"].is_null() || lock["build"] == v["id"])
            })
            .context("No stable Paper build for this release. Try a different game version.")?;
        let data = &build["downloads"]["server:default"];
        let url = string(data, "url")?;
        ensure!(
            url.starts_with("https://fill-data.papermc.io/"),
            "Unexpected Paper download location."
        );
        c.one(FileSpec::new(
            url,
            jar.clone(),
            string(&data["checksums"], "sha256")?,
            data["size"].as_u64().unwrap_or(0),
        )?)?;
        lock["build"] = build["id"].clone();
    } else {
        c.one(FileSpec::moj(&meta["downloads"]["server"], jar.clone())?)?;
    }
    if cfg.software == "Fabric" {
        let base = format!("https://meta.fabricmc.net/v2/versions/loader/{mc}");
        if lock["loader"].is_null() {
            let versions = c.json(&base, 3600)?;
            let entry = items(&versions)
                .iter()
                .find(|v| v["loader"]["stable"] == true)
                .context("No stable Fabric release found.")?;
            lock["loader"] = entry["loader"]["version"].clone();
        }
        let loader = identifier(string(&lock, "loader")?)?;
        let profile = c.json(&format!("{base}/{loader}/server/json"), 86400)?;
        let mut files = Vec::new();
        let mut paths = Vec::new();
        let libs = directory(safe(root, "loader")?)?;
        for lib in items(&profile["libraries"]) {
            let spec = loaders::maven(c, &libs, lib)?;
            paths.push(spec.path.clone());
            files.push(spec);
        }
        paths.push(jar.clone());
        c.download("Fabric server libraries", files)?;
        cmd.arg(format!("-Dfabric.gameJarPath={}", jar.display()))
            .arg("-cp")
            .arg(std::env::join_paths(paths)?)
            .arg("net.fabricmc.loader.impl.launch.knot.KnotServer");
    } else {
        cmd.arg("-jar").arg("server.jar");
    }
    cmd.arg("nogui")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    atomic(&lock_path, &serde_json::to_vec(&lock)?)?;
    Ok(cmd)
}

fn watch(
    stream: impl std::io::Read + Send + 'static,
    view: Arc<Mutex<Stats>>,
) -> thread::JoinHandle<()> {
    thread::spawn(move || {
        let mut input = BufReader::new(stream);
        let mut bytes = vec![];
        while let Ok(n) = input.read_until(b'\n', &mut bytes) {
            if n == 0 {
                break;
            }
            let line = String::from_utf8_lossy(&bytes);
            view.lock().unwrap().line(line.trim_end());
            bytes.clear();
        }
    })
}
fn supervise(
    mut cmd: Command,
    cfg: Config,
    root: PathBuf,
    session: &Session,
    rx: mpsc::Receiver<Signal>,
    exiting: Arc<AtomicBool>,
) -> Result<()> {
    let game = safe(&root, "game")?;
    let state = &session.view;
    loop {
        if exiting.load(Ordering::Acquire) {
            return Ok(());
        }
        let port = TcpListener::bind(("127.0.0.1", cfg.port))
            .context("This local port is busy. Pick another port in Settings.")?;
        atomic(
            &safe(&game, "server.properties")?,
            cfg.properties().as_bytes(),
        )?;
        atomic(&safe(&game, "eula.txt")?, b"eula=true\n")?;
        let mut restart = false;
        let mut backup = false;
        let mut stopping = false;
        let mut ready = false;
        let mut measure = 0;
        let mut next = 0;
        {
            let mut view = state.lock().unwrap();
            view.state = "Starting".into();
            view.started = now();
            view.heap = 0;
            view.next = 0;
            view.players.clear();
            view.line("Morn · Starting a local server on 127.0.0.1");
        }
        drop(port);
        let mut child = cmd.spawn().context("Java could not start the server")?;
        let stdout = watch(child.stdout.take().unwrap(), state.clone());
        let stderr = watch(child.stderr.take().unwrap(), state.clone());
        let mut input = child.stdin.take().unwrap();
        let exit = loop {
            let signal = rx.recv_timeout(Duration::from_millis(240)).ok();
            let time = now();
            let mut send = None;
            let mut stop = false;
            if time >= measure {
                let bytes = disk(&game);
                state.lock().unwrap().disk = bytes;
                measure = time + 45;
            }
            if !ready && state.lock().unwrap().state == "Online" {
                ready = true;
                if cfg.interval > 0 {
                    next = time + i64::from(cfg.interval) * 60;
                }
            }
            if ready && !stopping && next > 0 && time >= next {
                match cfg.task.as_str() {
                    "say" => send = Some(format!("say {}", cfg.message)),
                    "restart" | "backup" => {
                        stop = true;
                        restart = true;
                        backup = cfg.task == "backup";
                    }
                    _ => send = Some("save-all flush".into()),
                }
                next = time + i64::from(cfg.interval) * 60;
            }
            if let Some(sig) = signal {
                match sig {
                    Signal::Stop => {
                        stop = true;
                        restart = false;
                    }
                    Signal::Restart => {
                        stop = true;
                        restart = true;
                    }
                    Signal::Line(line) if !stopping => send = Some(line),
                    _ => {}
                }
            }
            if exiting.load(Ordering::Acquire) {
                stop = true;
                restart = false;
            }
            if stop && !stopping {
                stopping = true;
                next = 0;
                state.lock().unwrap().state = "Stopping".into();
                send = Some("stop".into());
            }
            state.lock().unwrap().next = next;
            if let Some(line) = send {
                if writeln!(input, "{line}")
                    .and_then(|_| input.flush())
                    .is_err()
                {
                    state
                        .lock()
                        .unwrap()
                        .line("The server console closed before the command was delivered.");
                }
            }
            if let Some(status) = child.try_wait()? {
                break status;
            }
        };
        let _ = stdout.join();
        let _ = stderr.join();
        ensure!(
            exit.success() && (ready || stopping),
            "Java exited ({exit}). Check the first error in Console."
        );
        if (backup || cfg.backup) && safe(&game, "world/level.dat")?.exists() {
            state.lock().unwrap().state = "Backing up".into();
            snapshot(&root, true)?;
            state.lock().unwrap().line("Morn · World backup complete");
        }
        if !restart || exiting.load(Ordering::Acquire) {
            return Ok(());
        }
    }
}
fn launch(c: &Context, fleet: &Fleet, id: &str, cfg: Config, root: PathBuf) -> Result<()> {
    let cmd = server_command(c, &cfg, &root)?;
    c.job.check()?;
    let (tx, rx) = mpsc::channel();
    let session = Arc::new(Session {
        tx,
        view: Arc::new(Mutex::new(Stats {
            state: "Starting".into(),
            ..Default::default()
        })),
        alive: AtomicBool::new(true),
    });
    let exiting = fleet.exiting.clone();
    let mut sessions = fleet.sessions.lock().unwrap();
    ensure!(!exiting.load(Ordering::Acquire), "Morn is closing.");
    sessions.insert(id.to_owned(), session.clone());
    thread::spawn(move || {
        let outcome = supervise(cmd, cfg, root, &session, rx, exiting);
        let mut view = session.view.lock().unwrap();
        view.players.clear();
        view.next = 0;
        view.started = 0;
        view.heap = 0;
        if let Err(e) = outcome {
            view.line(&format!("Morn · {e:#}"));
            view.state = "Error".into();
        } else {
            view.line("Morn · Server stopped");
            view.state = "Offline".into();
        }
        session.alive.store(false, Ordering::Release);
    });
    Ok(())
}
fn config_file(game: &Path, path: &str) -> Result<PathBuf> {
    ensure!(
        path.starts_with("config/")
            || path.starts_with("plugins/")
            || path.starts_with("logs/")
            || matches!(path, "spigot.yml" | "bukkit.yml" | "commands.yml"),
        "Choose a server configuration or log."
    );
    let file = safe(game, path)?;
    ensure!(
        matches!(
            file.extension().and_then(|s| s.to_str()),
            Some("yml" | "yaml" | "toml" | "json" | "json5" | "txt" | "log" | "properties")
        ) && file.is_file(),
        "Only existing server text files are available."
    );
    Ok(file)
}
fn browse(game: &Path) -> Result<Value> {
    let mut list = vec![];
    for prefix in ["config", "plugins", "logs", "mods"] {
        packs::walk(game, prefix, &mut list)?;
    }
    list.extend(["spigot.yml", "bukkit.yml", "commands.yml"].map(str::to_owned));
    list.retain(|s| {
        config_file(game, s).is_ok() || s.ends_with(".jar") || s.ends_with(".jar.disabled")
    });
    list.sort();
    Ok(json!(list))
}
fn addons(c: &Context, cfg: &Config, game: &Path, a: &Value, install: bool) -> Result<Value> {
    ensure!(
        cfg.software != "Vanilla",
        "Use Fabric or Paper for add-ons."
    );
    let loader = if cfg.software == "Paper" {
        "paper"
    } else {
        "fabric"
    };
    let base = "https://api.modrinth.com/v2";
    if !install {
        let q = a["query"]
            .as_str()
            .unwrap_or("")
            .chars()
            .take(90)
            .collect::<String>();
        let facets = json!([
            [format!("versions:{}", cfg.version)],
            [format!("categories:{loader}")],
            ["server_side:required", "server_side:optional"]
        ])
        .to_string();
        let url = reqwest::Url::parse_with_params(
            &format!("{base}/search"),
            [("facets", facets.as_str()), ("query", &q), ("limit", "16")],
        )?;
        return Ok(c.json(url.as_str(), 180)?["hits"].clone());
    }
    let requested = identifier(string(a, "project")?)?;
    let folder = directory(safe(
        game,
        if loader == "paper" { "plugins" } else { "mods" },
    )?)?;
    let versions = json!([cfg.version]).to_string();
    let loaders = json!([loader]).to_string();
    let mut queue = vec![(requested.to_string(), None::<String>)];
    let mut resolved = BTreeMap::new();
    let mut files = vec![];
    let mut pending = vec![];
    let stage = tempfile::tempdir_in(&folder)?;
    while let Some((project, pin)) = queue.pop() {
        if let Some(selected) = resolved.get(&project) {
            ensure!(
                pin.as_ref().is_none_or(|id| id == selected),
                "Conflicting add-on requirements."
            );
            continue;
        }
        ensure!(resolved.len() < 50, "Too many dependencies.");
        let info = c.json(&format!("{base}/project/{}", identifier(&project)?), 1800)?;
        ensure!(
            info["server_side"] != "unsupported",
            "A dependency is client-only."
        );
        let url = reqwest::Url::parse_with_params(
            &format!("{base}/project/{project}/version"),
            [("game_versions", &versions), ("loaders", &loaders)],
        )?;
        let builds = c.json(url.as_str(), 600)?;
        let build = items(&builds)
            .iter()
            .find(|v| match &pin {
                Some(id) => v["id"] == *id,
                None => v["version_type"] == "release",
            })
            .context("No matching release for this server.")?;
        resolved.insert(project.clone(), string(build, "id")?.to_string());
        for dep in items(&build["dependencies"])
            .iter()
            .filter(|v| v["dependency_type"] == "required")
        {
            queue.push((
                string(dep, "project_id")?.to_string(),
                dep["version_id"].as_str().map(str::to_string),
            ));
        }
        let available = items(&build["files"]);
        let file = available
            .iter()
            .find(|f| f["primary"] == true)
            .or(available.first())
            .context("Missing download")?;
        let name = leaf(string(file, "filename")?)?;
        ensure!(
            name.ends_with(".jar") && string(file, "url")?.starts_with("https://cdn.modrinth.com/"),
            "Only Modrinth JARs can be installed."
        );
        let dest = safe(&folder, name)?;
        let hash = string(&file["hashes"], "sha512")?;
        if dest.exists() {
            ensure!(
                net::digest(&dest, 128)? == hash,
                "An existing JAR uses this file name."
            );
            continue;
        }
        for version in items(&builds) {
            for old in items(&version["files"]) {
                let prev = leaf(string(old, "filename")?)?;
                ensure!(
                    !safe(&folder, prev)?.exists()
                        && !safe(&folder, &format!("{prev}.disabled"))?.exists(),
                    "A different or disabled build is installed. Review Files first."
                );
            }
        }
        let from = stage.path().join(name);
        files.push(FileSpec::new(
            string(file, "url")?,
            from.clone(),
            hash,
            file["size"].as_u64().unwrap_or(0),
        )?);
        pending.push((from, dest));
    }
    if !files.is_empty() {
        c.download("Server add-ons", files)?;
    }
    let mut added = Vec::new();
    for (from, dest) in pending {
        if let Err(err) = fs::hard_link(&from, &dest) {
            for path in added {
                let _ = fs::remove_file(path);
            }
            bail!("Install rolled back. {err}");
        }
        added.push(dest);
    }
    Ok(json!(added.len()))
}

pub(super) fn run(c: &Context, r: &Request) -> Result<Value> {
    let work = c.app.state::<Work>();
    let fleet = &work.hosts;
    let a = &r.args;
    let op = string(a, "op")?;
    let base = directory(c.app.path().app_local_data_dir()?.join("local-servers"))?;
    if op == "eula" {
        open::that("https://www.minecraft.net/en-us/eula")?;
        return Ok(Value::Null);
    }
    if op == "list" {
        let mut list = vec![];
        for child in fs::read_dir(&base)? {
            let e = child?;
            let id = e.file_name().to_string_lossy().to_string();
            if !e.file_type()?.is_dir() || Uuid::parse_str(&id).is_err() {
                continue;
            }
            let cfg: Config = read_metadata(&safe(&e.path(), "host.json")?)?;
            let sessions = fleet.sessions.lock().unwrap();
            let mut stats = json!({"state":"Offline","players":[],"lines":[],"disk":0,"heap":0,"started":0,"next":0});
            if let Some(session) = sessions.get(&id) {
                stats = serde_json::to_value(&*session.view.lock().unwrap())?;
                if id != r.id {
                    stats["lines"] = json!([]);
                }
            }
            list.push(json!({"id":id,"config":cfg,"stats":stats}));
        }
        list.sort_by_key(|v| v["config"]["name"].as_str().unwrap_or("").to_lowercase());
        return Ok(json!(list));
    }
    let _lock = if matches!(
        op,
        "stop"
            | "command"
            | "restart"
            | "search"
            | "read"
            | "files"
            | "backups"
            | "worlds"
            | "folder"
    ) {
        None
    } else {
        Some(
            fleet
                .changing
                .try_lock()
                .map_err(|_| anyhow!("Another server task is running."))?,
        )
    };
    if op == "create" {
        let cfg: Config = serde_json::from_value(a["config"].clone())?;
        cfg.validate()?;
        let tmp = tempfile::tempdir_in(&base)?;
        fs::create_dir(tmp.path().join("game"))?;
        atomic(&tmp.path().join("host.json"), &serde_json::to_vec(&cfg)?)?;
        let id = Uuid::new_v4().to_string();
        fs::rename(tmp.path(), base.join(&id))?;
        return Ok(json!(id));
    }
    let id = Uuid::parse_str(&r.id)?.to_string();
    let root = safe(&base, &id)?;
    let game = safe(&root, "game")?;
    let config = safe(&root, "host.json")?;
    let cfg: Config = read_metadata(&config)?;
    cfg.validate()?;
    let session = fleet.sessions.lock().unwrap().get(&id).cloned();
    let alive = session.filter(|s| s.alive.load(Ordering::Acquire));
    match op {
        "command" | "restart" | "stop" => {
            let session = alive.context("This server is offline.")?;
            let signal = match op {
                "stop" => Signal::Stop,
                "restart" => Signal::Restart,
                _ => {
                    let line = string(a, "line")?.trim().trim_start_matches('/');
                    ensure!(
                        !line.is_empty()
                            && line.len() <= 512
                            && !line.chars().any(char::is_control),
                        "Send one console command at a time."
                    );
                    ensure!(
                        session.view.lock().unwrap().state == "Online",
                        "Wait until the server is online."
                    );
                    Signal::Line(line.into())
                }
            };
            session.tx.send(signal)?;
            return Ok(Value::Null);
        }
        "folder" => {
            open::that(game)?;
            return Ok(Value::Null);
        }
        "search" => return addons(c, &cfg, &game, a, false),
        "files" => return browse(&game),
        "backups" => return Ok(json!(snapshots(&root)?)),
        "worlds" => {
            let mut worlds = vec![];
            for i in all(&c.db)?.iter().filter(|i| i.version == cfg.version) {
                let saves = safe(&c.dir(i)?, "saves")?;
                for world in fs::read_dir(&saves).into_iter().flatten().flatten() {
                    let name = world.file_name().to_string_lossy().to_string();
                    if world.file_type()?.is_dir()
                        && safe(&saves, &format!("{name}/level.dat"))?.is_file()
                    {
                        worlds.push(json!({"instance":i.id,"name":name,"label":i.name}));
                    }
                }
            }
            return Ok(json!(worlds));
        }
        "read" => {
            let path = config_file(&game, string(a, "path")?)?;
            let data = net::data(fs::File::open(path)?, 512 << 10)?;
            let text = String::from_utf8(data)?;
            return Ok(json!(if string(a, "path")?.starts_with("logs/") {
                text.lines()
                    .map(extras::redact)
                    .collect::<Vec<_>>()
                    .join("\n")
            } else {
                text
            }));
        }
        _ => ensure!(alive.is_none(), "Stop this server before making changes."),
    }
    match op {
        "start" => launch(c, fleet, &id, cfg, root)?,
        "save" => {
            let new: Config = serde_json::from_value(a["config"].clone())?;
            new.validate()?;
            ensure!(
                cfg.software == new.software && cfg.version == new.version,
                "Use a separate server for a different game version or loader."
            );
            atomic(&config, &serde_json::to_vec(&new)?)?;
        }
        "install" => return addons(c, &cfg, &game, a, true),
        "backup" => snapshot(&root, false)?,
        "restore" => {
            let name = string(a, "backup")?;
            ensure!(
                snapshots(&root)?.iter().any(|s| s == name),
                "Backup missing."
            );
            replace_world(
                &root,
                Some(&safe(&root, &format!("backups/{name}"))?),
                false,
            )?;
        }
        "reset" => replace_world(&root, None, false)?,
        "import" => {
            let i = c.instance(string(a, "instance")?)?;
            ensure!(
                i.version == cfg.version,
                "Choose a world from this game version."
            );
            let src = safe(&c.dir(&i)?, &format!("saves/{}", leaf(string(a, "name")?)?))?;
            replace_world(&root, Some(&src), true)?;
        }
        "write" => {
            let path = string(a, "path")?;
            ensure!(!path.starts_with("logs/"), "Logs are read only.");
            let dest = config_file(&game, path)?;
            let value = a["text"].as_str().context("Missing text")?;
            ensure!(value.len() <= 512 << 10, "Configuration too large.");
            atomic(&dest, value.as_bytes())?;
        }
        "toggle" => {
            let file = string(a, "path")?;
            let (prefix, name) = file.split_once('/').context("Invalid file")?;
            leaf(name)?;
            ensure!(
                matches!(prefix, "plugins" | "mods")
                    && (name.ends_with(".jar") || name.ends_with(".jar.disabled")),
                "Choose a server JAR."
            );
            let target = if let Some(old) = file.strip_suffix(".disabled") {
                old.to_string()
            } else {
                format!("{file}.disabled")
            };
            ensure!(
                !safe(&game, &target)?.exists(),
                "A file already exists there."
            );
            fs::rename(safe(&game, file)?, safe(&game, &target)?)?;
        }
        "archive" => {
            let trash = directory(safe(&base, "archive")?)?;
            fs::rename(root, trash.join(&id))?;
        }
        _ => bail!("Unknown local server action"),
    }
    Ok(Value::Null)
}

#[cfg(test)]
mod tests {
    use super::*;
    fn test_config() -> Config {
        serde_json::from_value(json!({"name":"Local","software":"Vanilla","version":"26.3","port":25565,"ram":2048,"players":10,"difficulty":"normal","mode":"survival","motd":"Morn","seed":"","pvp":true,"whitelist":false,"flight":false,"view":10,"simulation":8,"spawnProtection":16,"backup":true,"interval":0,"task":"save-all","message":"","accepted":true})).unwrap()
    }
    #[test]
    fn local_only_and_explicit_consent() -> Result<()> {
        let mut cfg = test_config();
        cfg.validate()?;
        let text = cfg.properties();
        for line in [
            "server-ip=127.0.0.1",
            "online-mode=true",
            "enable-rcon=false",
            "management-server-enabled=false",
            "enable-query=false",
        ] {
            assert!(text.lines().any(|v| v == line));
        }
        cfg.accepted = false;
        assert!(cfg.validate().is_err());
        cfg.accepted = true;
        cfg.seed = "1\nserver-ip=".into();
        assert!(cfg.validate().is_err());
        cfg.seed = "\\u000a".into();
        assert!(cfg.validate().is_err());
        Ok(())
    }
    #[test]
    fn console_filters_and_tracks_users() {
        let mut view = Stats {
            state: "Starting".into(),
            ..Default::default()
        };
        view.line("[09:15:00] [Server thread/INFO]: Done (2.63s)! For help, type help");
        assert_eq!(view.state, "Online");
        view.line("[09:15:00] [Server thread/INFO]: _sp0x3l_ joined the game");
        view.line("[09:15:01] [Server thread/INFO]: <Guest> Fake joined the game");
        assert_eq!(view.players, vec!["_sp0x3l_"]);
        view.line("[09:15:02] [Server thread/INFO]: _sp0x3l_ left the game");
        assert!(view.players.is_empty());
        view.line("[12.454s][info][gc] GC(0) Pause Young 232M->56M(512M)");
        assert_eq!(view.heap, 56);
        view.line("--accessToken private_example");
        assert!(!view.lines.back().unwrap().contains("private_example"));
        for _ in 0..320 {
            view.line("output");
        }
        assert_eq!(view.lines.len(), 300);
    }
    #[test]
    fn retain_manual_world_on_restore_and_failed_import() -> Result<()> {
        let tmp = tempfile::tempdir()?;
        let root = tmp.path();
        let file = root.join("game/world/level.dat");
        fs::create_dir_all(file.parent().unwrap())?;
        fs::write(&file, b"saved")?;
        snapshot(root, false)?;
        let key = snapshots(root)?[0].clone();
        fs::write(&file, b"current")?;
        assert!(replace_world(root, Some(&root.join("missing")), true).is_err());
        assert_eq!(fs::read(&file)?, b"current");
        replace_world(root, Some(&root.join("backups").join(key)), false)?;
        assert_eq!(fs::read(&file)?, b"saved");
        for _ in 0..7 {
            snapshot(root, true)?;
        }
        assert_eq!(snapshots(root)?.len(), 7);
        let mut seen = false;
        for id in snapshots(root)? {
            if fs::read(root.join("backups").join(id).join("world/level.dat"))? == b"current" {
                seen = true;
            }
        }
        assert!(seen);
        Ok(())
    }
    #[test]
    fn editor_stays_in_the_server_folder() -> Result<()> {
        let tmp = tempfile::tempdir()?;
        let dir = tmp.path();
        fs::create_dir(dir.join("config"))?;
        fs::write(dir.join("config/game.toml"), b"test")?;
        fs::write(dir.join("server.properties"), b"test")?;
        assert!(config_file(dir, "config/game.toml").is_ok());
        for invalid in [
            "config/../server.properties",
            "server.properties",
            "logs/../host.json",
            "../token",
            "mods/a.jar",
        ] {
            assert!(config_file(dir, invalid).is_err());
        }
        Ok(())
    }
    #[cfg(unix)]
    #[test]
    fn supervisor_writes_commands_and_waits_for_a_clean_stop() -> Result<()> {
        let tmp = tempfile::tempdir()?;
        let root = tmp.path().to_owned();
        let dir = directory(root.join("game"))?;
        let mut cfg = test_config();
        cfg.port = TcpListener::bind(("127.0.0.1", 0))?.local_addr()?.port();
        let (tx, rx) = mpsc::channel();
        let session = Arc::new(Session {
            tx,
            view: Arc::default(),
            alive: AtomicBool::new(true),
        });
        let mut cmd = Command::new("sh");
        cmd.current_dir(&dir).arg("-c").arg("echo 'Done (1s)!'; read -r op; echo \"$op\" > saved.txt; read -r end; test \"$end\" = stop")
            .stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped());
        let worker = session.clone();
        let thread = thread::spawn(move || supervise(cmd, cfg, root, &worker, rx, Arc::default()));
        for _ in 0..100 {
            if session.view.lock().unwrap().state == "Online" {
                break;
            }
            thread::sleep(Duration::from_millis(25));
        }
        session.tx.send(Signal::Line("list".into()))?;
        session.tx.send(Signal::Stop)?;
        thread.join().unwrap()?;
        assert_eq!(fs::read_to_string(dir.join("saved.txt"))?.trim(), "list");
        Ok(())
    }
}
