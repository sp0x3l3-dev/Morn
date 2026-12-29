use super::*;
use regex::Regex;
use std::{
    collections::{HashMap, HashSet},
    io::{BufRead, BufReader},
    process::{Command, Stdio},
    thread,
};

#[cfg(debug_assertions)]
pub(super) mod demo;
pub(super) enum Mode {
    Prepare,
    Play,
    Offline,
    #[cfg(debug_assertions)]
    Demo(PathBuf),
}

const MANIFEST: &str = "https://piston-meta.mojang.com/mc/game/version_manifest_v2.json";
const SEP: &str = if cfg!(windows) { ";" } else { ":" };
fn os() -> &'static str {
    match std::env::consts::OS {
        "macos" => "osx",
        other => other,
    }
}
pub fn versions(c: &Context) -> Result<Value> {
    let m = c.json(MANIFEST, 900)?;
    let list: Vec<_> = items(&m["versions"])
        .iter()
        .filter(|e| e["type"] == "release" || e["type"] == "snapshot")
        .map(|e| json!({"id":e["id"],"type":e["type"]}))
        .collect();
    ensure!(!list.is_empty(), "No game versions available");
    Ok(json!(list))
}
pub(super) fn metadata(c: &Context, version: &str) -> Result<Value> {
    let manifest = c.json(MANIFEST, 900)?;
    let v = items(&manifest["versions"])
        .iter()
        .find(|item| item["id"] == version)
        .context("Version absent from Mojang's manifest")?;
    let p = c.root.join(format!("versions/{version}/{version}.json"));
    let m = read_json(&c.one(FileSpec::moj(v, p)?)?)?;
    ensure!(
        m["id"] == version && m["downloads"]["client"].is_object(),
        "This version has no official client"
    );
    Ok(m)
}
fn allowed(rules: &Value, quick: &str) -> bool {
    let mut yes = rules.is_null();
    for rule in items(rules) {
        let target = &rule["os"];
        if target["name"].as_str().is_some_and(|o| o != os()) {
            continue;
        }
        if let Some(arch) = target["arch"].as_str() {
            if !(arch == std::env::consts::ARCH || arch == "amd64" && cfg!(target_arch = "x86_64"))
            {
                continue;
            }
        }
        if let Some(pat) = target["version"].as_str() {
            let version = if cfg!(windows) { "10.0" } else { "" };
            if !Regex::new(pat).is_ok_and(|r| r.is_match(version)) {
                continue;
            }
        }
        if let Some(features) = rule["features"].as_object() {
            if !features.iter().all(|(k, v)| {
                v.as_bool()
                    == Some(match k.as_str() {
                        "has_quick_plays_support" => !quick.is_empty(),
                        "is_quick_play_singleplayer" => quick.starts_with("world:"),
                        "is_quick_play_multiplayer" => quick.starts_with("server:"),
                        _ => false,
                    })
            }) {
                continue;
            }
        }
        yes = rule["action"] == "allow"
    }
    yes
}
fn args(raw: &Value, quick: &str) -> Vec<String> {
    let mut args = vec![];
    for entry in items(raw) {
        if let Some(v) = entry.as_str() {
            args.push(v.to_owned())
        } else if allowed(&entry["rules"], quick) {
            if let Some(s) = entry["value"].as_str() {
                args.push(s.to_owned())
            } else {
                args.extend(
                    items(&entry["value"])
                        .iter()
                        .filter_map(Value::as_str)
                        .map(str::to_owned),
                )
            }
        }
    }
    args
}
fn apply(args: &mut [String], vars: &HashMap<&str, String>) -> Result<()> {
    let pattern = Regex::new(r"\$\{([^}]+)\}")?;
    for arg in args {
        for cap in pattern.captures_iter(arg) {
            ensure!(
                vars.contains_key(&cap[1]),
                "Unknown launch argument {}",
                &cap[1]
            )
        }
        *arg = pattern
            .replace_all(arg, |c: &regex::Captures| vars[&c[1]].clone())
            .into_owned();
    }
    Ok(())
}
#[derive(Deserialize)]
struct AssetIndex {
    objects: HashMap<String, Asset>,
    #[serde(default, rename = "virtual")]
    virtual_files: bool,
    #[serde(default)]
    map_to_resources: bool,
}
#[derive(Deserialize)]
struct Asset {
    hash: String,
    #[serde(default)]
    size: u64,
}
fn assets(c: &Context, v: &Value, game: &Path) -> Result<()> {
    let index = &v["assetIndex"];
    let id = leaf(string(index, "id")?)?;
    let root = c.root.join("assets");
    let p = c.one(FileSpec::moj(
        index,
        root.join(format!("indexes/{id}.json")),
    )?)?;
    let index: AssetIndex = read_metadata(&p).context("Invalid asset index")?;
    let mut queue = Vec::with_capacity(index.objects.len());
    let mut copies = vec![];
    let objects = root.join("objects");
    for (path, item) in &index.objects {
        let h = &item.hash;
        ensure!(
            h.len() == 40 && h.bytes().all(|b| b.is_ascii_hexdigit()),
            "Invalid asset hash"
        );
        let key = format!("{}/{h}", &h[..2]);
        let target = objects.join(&key);
        let mut file = FileSpec::new(
            &format!("https://resources.download.minecraft.net/{key}"),
            target,
            h,
            item.size,
        )?;
        file.media = path.ends_with(".ogg") || path.ends_with(".png");
        if index.virtual_files {
            copies.push((
                file.path.clone(),
                safe(&root.join("virtual").join(id), path)?,
            ))
        }
        if index.map_to_resources {
            copies.push((file.path.clone(), safe(&game.join("resources"), path)?))
        }
        queue.push(file);
    }
    drop(index);
    c.download("Verifying assets", queue)?;
    for (src, dst) in copies {
        fs::create_dir_all(dst.parent().unwrap())?;
        fs::copy(src, dst)?;
    }
    Ok(())
}

fn java_path(root: &Path) -> Option<PathBuf> {
    let exe = if cfg!(windows) {
        "bin/java.exe"
    } else {
        "bin/java"
    };
    for file in fs::read_dir(root).ok()?.flatten() {
        for suffix in ["", "Contents/Home"] {
            let path = file.path().join(suffix).join(exe);
            if path.is_file() {
                return Some(path);
            }
        }
    }
    None
}
fn runtime_platform() -> (&'static str, &'static str) {
    let os = match os() {
        "osx" => "mac",
        o => o,
    };
    let arch = match std::env::consts::ARCH {
        "x86_64" => "x64",
        "x86" => "x32",
        a => a,
    };
    (os, arch)
}
fn runtime_folder(root: &Path, major: u64) -> PathBuf {
    let (os, arch) = runtime_platform();
    root.join("runtime")
        .join(format!("temurin-{major}-{os}-{arch}"))
}
pub(super) fn runtime(
    c: &Context,
    i: &Instance,
    major: u64,
    managed_only: bool,
) -> Result<PathBuf> {
    let configured = if i.java.is_empty() {
        &c.config.java
    } else {
        &i.java
    };
    if !managed_only && !configured.is_empty() {
        let path = PathBuf::from(configured);
        ensure!(
            path.is_absolute() && path.is_file(),
            "Select an absolute path to the Java executable"
        );
        return Ok(path);
    }
    let (os, arch) = runtime_platform();
    let runtimes = directory(c.root.join("runtime"))?;
    let folder = runtime_folder(&c.root, major);
    if let Some(path) = java_path(&folder) {
        return Ok(path);
    }
    ensure!(
        !c.offline,
        "Managed Java is missing. Prepare this instance while connected first."
    );
    c.job.phase(&format!("Resolving Java {major}"));
    let mut archive = None;
    for kind in ["jre", "jdk"] {
        let url=format!("https://api.adoptium.net/v3/assets/latest/{major}/hotspot?architecture={arch}&image_type={kind}&os={os}");
        let result = c.json(&url, 7200);
        if let Ok(data) = result {
            let package = &data[0]["binary"]["package"];
            if package.is_object() {
                archive = Some(package.clone());
                break;
            }
        }
    }
    let info = archive.with_context(|| {
        format!(
            "No Adoptium build available. Install Java {major} and set the executable in Options."
        )
    })?;
    let path = c.one(FileSpec::new(
        string(&info, "link")?,
        runtimes.join(leaf(string(&info, "name")?)?),
        string(&info, "checksum")?,
        info["size"].as_u64().unwrap_or_default(),
    )?)?;
    c.job.phase("Extracting Java");
    let tmp = tempfile::tempdir_in(&runtimes)?;
    let file = fs::File::open(&path)?;
    if os == "windows" {
        zip::ZipArchive::new(file)?.extract(tmp.path())?
    } else {
        tar::Archive::new(flate2::read::GzDecoder::new(file)).unpack(tmp.path())?
    }
    ensure!(
        java_path(tmp.path()).is_some(),
        "Java package has no executable"
    );
    fs::rename(tmp.path(), &folder)?;
    let _ = fs::remove_file(path);
    java_path(&folder).context("Java installation failed")
}

fn library_key(name: &str) -> String {
    let parts: Vec<_> = name.split(':').collect();
    if parts.len() < 3 {
        return name.to_string();
    }
    format!("{}:{}:{}", parts[0], parts[1], parts.get(3).unwrap_or(&""))
}
fn libraries(
    c: &Context,
    base: &Value,
    extra: &Value,
    natives: &Path,
    client: &Path,
) -> Result<String> {
    let root = directory(c.root.join("libraries"))?;
    let mut queue = vec![];
    let mut paths = vec![];
    let mut extracts = vec![];
    let mut seen = HashSet::new();
    for lib in items(&extra["libraries"])
        .iter()
        .chain(items(&base["libraries"]))
    {
        if !allowed(&lib["rules"], "") {
            continue;
        }
        let name = string(lib, "name")?;
        if !seen.insert(library_key(name)) {
            continue;
        }
        let a = &lib["downloads"]["artifact"];
        if a.is_object() {
            let target = safe(&root, string(a, "path")?)?;
            if a["url"] != "" {
                queue.push(FileSpec::moj(a, target.clone())?)
            } else {
                ensure!(target.is_file(), "Installer did not create {name}")
            }
            paths.push(target)
        } else if lib["downloads"].is_null() {
            let file = loaders::maven(c, &root, lib)?;
            paths.push(file.path.clone());
            queue.push(file)
        }
        if let Some(native) = lib["natives"][os()].as_str() {
            let key = native.replace(
                "${arch}",
                if cfg!(target_pointer_width = "64") {
                    "64"
                } else {
                    "32"
                },
            );
            let obj = &lib["downloads"]["classifiers"][&key];
            let target = safe(&root, string(obj, "path")?)?;
            queue.push(FileSpec::moj(obj, target.clone())?);
            extracts.push(target)
        }
    }
    c.download("Verifying libraries and natives", queue)?;
    for file in extracts {
        let mut archive = zip::ZipArchive::new(fs::File::open(file)?)?;
        for index in 0..archive.len() {
            let mut f = archive.by_index(index)?;
            let name = f.name().to_owned();
            if f.is_dir() || name.starts_with("META-INF/") {
                continue;
            }
            let path = safe(natives, &name)?;
            fs::create_dir_all(path.parent().unwrap())?;
            std::io::copy(&mut f, &mut fs::File::create(path)?)?;
        }
    }
    paths.push(client.into());
    Ok(paths
        .iter()
        .map(|p| p.to_string_lossy())
        .collect::<Vec<_>>()
        .join(SEP))
}

pub fn process(exe: &Path) -> Command {
    let mut c = Command::new(exe);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        c.creation_flags(0x08000000);
    }
    c.stdin(Stdio::null());
    c
}
fn hook(line: &str, dir: &Path) -> Result<()> {
    if line.trim().is_empty() {
        return Ok(());
    }
    let parts = shell_words::split(line)?;
    let path = Path::new(parts.first().context("Missing hook executable")?);
    ensure!(
        path.is_absolute(),
        "Use an absolute executable path in the launch hook"
    );
    ensure!(
        process(path)
            .args(&parts[1..])
            .current_dir(dir)
            .status()?
            .success(),
        "Launch hook returned an error"
    );
    Ok(())
}
fn pathstr(p: &Path) -> String {
    p.to_string_lossy().into_owned()
}
fn account(c: &Context) -> Result<auth::LaunchIdentity> {
    if c.offline {
        tauri::async_runtime::block_on(auth::offline_identity(&c.app)).map_err(anyhow::Error::msg)
    } else {
        tauri::async_runtime::block_on(auth::identity(&c.app)).map_err(anyhow::Error::msg)
    }
}
fn offline_supported(version: &str) -> bool {
    let parts: Vec<_> = version.split('.').map(str::parse::<u32>).collect();
    if !matches!(parts.len(), 2 | 3) || parts.iter().any(|part| part.is_err()) {
        return false;
    }
    let major = *parts[0].as_ref().unwrap();
    let minor = *parts[1].as_ref().unwrap();
    (major == 1 && minor >= 21) || major == 26
}
fn offline_quick(a: &Value) -> Result<&str> {
    let quick = a["quick"].as_str().unwrap_or("");
    ensure!(
        quick.is_empty() || (quick.starts_with("world:") && quick.len() > 6),
        "Offline play only supports singleplayer worlds"
    );
    Ok(quick)
}
fn offline_flags(args: &mut Vec<String>) -> Result<()> {
    ensure!(
        !args.iter().any(|arg| matches!(
            arg.as_str(),
            "--server" | "--port" | "--quickPlayMultiplayer" | "--quickPlayRealms"
        )),
        "Offline play cannot join a multiplayer server or Realm"
    );
    for flag in ["--disableMultiplayer", "--disableChat"] {
        if !args.iter().any(|a| a == flag) {
            args.push(flag.into());
        }
    }
    Ok(())
}
pub(super) fn start(c: &Context, i: &mut Instance, mode: Mode, a: &Value) -> Result<Value> {
    let play = !matches!(mode, Mode::Prepare);
    let offline = matches!(mode, Mode::Offline);
    if offline {
        ensure!(
            i.loader == "Vanilla" && offline_supported(&i.version),
            "Offline play supports Vanilla 1.21+ releases and 26.x releases only."
        );
        offline_quick(a)?;
    }
    let (game, isolated) = match &mode {
        Mode::Prepare | Mode::Play | Mode::Offline => (c.dir(i)?, false),
        #[cfg(debug_assertions)]
        Mode::Demo(path) => (path.clone(), true),
    };
    let expected = if play { account(c)?.id } else { String::new() };
    c.job.prepare(i, 0)?;
    let base = metadata(c, &i.version)?;
    let major = base["javaVersion"]["majorVersion"].as_u64().unwrap_or(8);
    c.job.prepare(i, 1)?;
    let java = runtime(c, i, major, isolated || offline)?;
    c.job.prepare(i, 2)?;
    let client = c.one(FileSpec::moj(
        &base["downloads"]["client"],
        c.root.join(format!("versions/{0}/{0}.jar", i.version)),
    )?)?;
    c.job.prepare(i, 3)?;
    if !play || isolated {
        c.app.state::<Work>().media.clear();
    }
    assets(c, &base, &game)?;
    c.job.prepare(i, 4)?;
    let extra = loaders::profile(c, i, &java)?;
    c.job.prepare(i, 5)?;
    let native_dir = tempfile::tempdir_in(directory(c.root.join("natives"))?)?;
    let cp = libraries(c, &base, &extra, native_dir.path(), &client)?;
    c.job.prepare(i, 6)?;
    let mut memory = if i.ram == 0 { c.config.ram } else { i.ram };
    if i.profile == "Low-end PC" {
        memory = memory.min(2048)
    }
    let mut vm = vec![format!("-Xmx{memory}M")];
    if i.profile == "Max FPS" {
        vm.extend(["-XX:+UseG1GC".into(), "-XX:MaxGCPauseMillis=50".into()])
    }
    if i.profile == "Balanced" {
        vm.push("-XX:+UseG1GC".into())
    }
    if !isolated && !offline {
        for line in [&c.config.jvm, &i.jvm] {
            vm.extend(shell_words::split(line).context("Check quotes in JVM arguments")?)
        }
    }
    let quick = if offline {
        offline_quick(a)?
    } else {
        a["quick"].as_str().unwrap_or(&i.quick)
    };
    let target = quick.split_once(':').map_or("", |(_, s)| s);
    if !quick.is_empty() {
        ensure!(
            !target.is_empty() && (quick.starts_with("world:") || quick.starts_with("server:")),
            "Choose a world or server for Quick Play"
        )
    }
    let mut game_args = if base["arguments"].is_object() {
        vm.extend(args(&base["arguments"]["jvm"], quick));
        args(&base["arguments"]["game"], quick)
    } else {
        vm.extend([
            "-Djava.library.path=$NATIVES".replace("$NATIVES", &pathstr(native_dir.path())),
            "-cp".into(),
            cp.clone(),
        ]);
        shell_words::split(string(&base, "minecraftArguments")?)?
    };
    vm.extend(args(&extra["arguments"]["jvm"], quick));
    game_args.extend(args(&extra["arguments"]["game"], quick));
    if !quick.is_empty() {
        ensure!(
            game_args
                .iter()
                .any(|s| s == "--quickPlaySingleplayer" || s == "--quickPlayMultiplayer"),
            "This game version does not support that Quick Play option"
        )
    }
    let version = extra["id"].as_str().unwrap_or(&i.version);
    let index = string(&base["assetIndex"], "id")?;
    let mut vars = HashMap::from([
        ("version_name", version.into()),
        ("version_type", "release".into()),
        ("game_directory", pathstr(&game)),
        ("assets_root", pathstr(&c.root.join("assets"))),
        ("assets_index_name", index.into()),
        (
            "game_assets",
            pathstr(&c.root.join("assets/virtual").join(index)),
        ),
        ("natives_directory", pathstr(native_dir.path())),
        ("launcher_name", "Morn".into()),
        ("launcher_version", env!("CARGO_PKG_VERSION").into()),
        ("classpath", cp),
        ("classpath_separator", SEP.into()),
        ("library_directory", pathstr(&c.root.join("libraries"))),
        ("quickPlayPath", pathstr(&game.join("quickPlay.json"))),
        ("quickPlaySingleplayer", target.into()),
        ("quickPlayMultiplayer", target.into()),
        ("user_type", "msa".into()),
        ("user_properties", "{}".into()),
        ("auth_session", String::new()),
    ]);
    apply(&mut vm, &vars)?;
    ensure!(!game_args.is_empty(), "Missing launch arguments");
    let main = extra["mainClass"]
        .as_str()
        .unwrap_or(string(&base, "mainClass")?);
    #[cfg(debug_assertions)]
    if isolated {
        game_args = demo::arguments(&base)?;
    }
    if offline {
        offline_flags(&mut game_args)?;
    }
    c.job.prepared()?;
    if !play {
        return Ok(json!({"java":major,"version":version,"main":main}));
    }
    c.job.finish_preparation();
    c.job.check()?;
    if !offline {
        hook(&i.pre, &game)?;
    }
    let auth = account(c)?;
    ensure!(auth.id == expected, "Account changed. Start Play again.");
    vars.insert("auth_player_name", auth.name);
    vars.insert("auth_uuid", auth.id.clone());
    vars.insert("auth_access_token", auth.token.0.clone());
    vars.insert(
        "auth_session",
        format!("token:{}:{}", auth.token.0, auth.id),
    );
    vars.insert("clientid", auth.client);
    vars.insert("auth_xuid", auth.xuid);
    apply(&mut game_args, &vars)?;
    if !isolated && !offline {
        companion::prepare_companion(&c.db, i, &game, native_dir.path(), &mut vm)?;
        cloaks::stage(c, &auth.id, native_dir.path(), &mut vm)?;
    }
    let mut command = process(&java);
    if offline {
        for key in [
            "JAVA_TOOL_OPTIONS",
            "_JAVA_OPTIONS",
            "JDK_JAVA_OPTIONS",
            "CLASSPATH",
        ] {
            command.env_remove(key);
        }
    }
    if major >= 9 && cfg!(windows) && vm.iter().map(String::len).sum::<usize>() > 18000 {
        let f = native_dir.path().join("jvm.args");
        let body = vm
            .iter()
            .map(|v| format!("\"{}\"", v.replace('\\', "\\\\").replace('"', "\\\"")))
            .collect::<Vec<_>>()
            .join("\n");
        fs::write(&f, body)?;
        command.arg(format!("@{}", f.display()));
    } else {
        command.args(vm);
    }
    for line in i.env.lines().filter(|s| !offline && !s.trim().is_empty()) {
        let (key, val) = line
            .split_once('=')
            .context("Environment entries must use NAME=value")?;
        ensure!(
            !key.is_empty() && key.chars().all(|c| c.is_ascii_alphanumeric() || c == '_'),
            "Invalid environment variable name"
        );
        command.env(key, val);
    }
    c.job.check()?;
    let log = if isolated {
        game.join("console.txt")
    } else {
        directory(c.root.join("logs"))?.join(format!("{}.txt", i.id))
    };
    let mut writer = std::io::BufWriter::new(fs::File::create(&log)?);
    let started = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis();
    if !isolated {
        c.db.execute(
            "INSERT OR REPLACE INTO settings(key,value) VALUES(?1,?2)",
            params![format!("last-run:{}", i.id), started.to_string()],
        )?;
    }
    let mut child = command
        .current_dir(&game)
        .arg(main)
        .args(&game_args)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .context("Java could not start. Check your Java executable and memory settings")?;
    let session_clock = std::time::Instant::now();
    drop(command);
    drop(game_args);
    drop(vars);
    if !isolated {
        i.last_played = now();
        let _ = c.save(i);
    }
    let _ = c.app.emit("morn-game-start", &i.id);
    let notes = (!isolated).then(|| crate::notes::attach(&c.app, &i.id));
    c.job.phase("Playing");
    let _presence = if isolated {
        None
    } else {
        shell::presence(&c.config, &i.name)
    };
    let (tx, rx) = std::sync::mpsc::sync_channel::<String>(1024);
    for pipe in [
        Box::new(child.stdout.take().unwrap()) as Box<dyn std::io::Read + Send>,
        Box::new(child.stderr.take().unwrap()),
    ] {
        let output = tx.clone();
        thread::spawn(move || {
            for s in BufReader::new(pipe).lines().map_while(Result::ok) {
                if output.send(s).is_err() {
                    break;
                }
            }
        });
    }
    drop(tx);
    use std::io::Write;
    let mut exited = None;
    let mut total = 0usize;
    // A modded launch can print thousands of lines. Keep disk recording independent
    // of WebView activity and cap the number of IPC messages in a burst.
    let mut pending = Vec::with_capacity(64);
    let mut last_send = std::time::Instant::now();
    let send = |lines: &mut Vec<String>| {
        if !lines.is_empty() {
            let _ = c.app.emit("morn-log", json!({"id":i.id,"lines":lines}));
            lines.clear();
        }
    };
    loop {
        if c.job.stop.load(Ordering::Relaxed) && exited.is_none() {
            let _ = child.kill();
        }
        match rx.recv_timeout(Duration::from_millis(100)) {
            Ok(line) => {
                let line = extras::redact(&line.replace(&auth.token.0, "[redacted]"));
                if total < 32 << 20 {
                    let _ = writeln!(writer, "{line}");
                    total += line.len()
                }
                pending.push(line);
            }
            Err(std::sync::mpsc::RecvTimeoutError::Disconnected) => break,
            Err(_) => {
                let _ = writer.flush();
                if exited.is_some() {
                    break;
                }
            }
        }
        if !pending.is_empty()
            && (pending.len() >= 64 || last_send.elapsed() >= Duration::from_millis(80))
        {
            send(&mut pending);
            last_send = std::time::Instant::now();
        }
        if exited.is_none() {
            exited = child.try_wait()?;
        }
    }
    send(&mut pending);
    while exited.is_none() {
        if c.job.stop.load(Ordering::Relaxed) {
            let _ = child.kill();
        }
        thread::sleep(Duration::from_millis(200));
        exited = child.try_wait()?;
    }
    let _ = writer.flush();
    drop(notes);
    let status = exited.unwrap();
    let duration = session_clock.elapsed().as_secs();
    let stopped = c.job.stop.load(Ordering::Relaxed);
    let mut outcome = if stopped { "stopped" } else { "closed" };
    if !isolated && !stopped {
        let report = extras::report(&game, &log, started);
        if !status.success()
            || report["crash"]
                .as_str()
                .is_some_and(|text| !text.is_empty())
        {
            outcome = "crash";
            let _=c.app.emit("morn-crash",json!({"name":i.name,"id":i.id,"status":status.to_string(),"hints":report["hints"]}));
        }
    }
    if !isolated && activity::record(&c.db, i, duration, outcome).is_err() {
        let _ = c.app.emit("morn-session-error", ());
    }
    if !offline {
        hook(&i.post, &game)?;
    }
    ensure!(
        !c.job.stop.load(Ordering::Relaxed),
        "Minecraft stopped by request."
    );
    ensure!(
        status.success(),
        "Minecraft closed with {status}. Open the instance Logs tab for the crash analysis."
    );
    Ok(Value::Null)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn offline_mode_rejects_servers_and_uses_client_restrictions() {
        assert!(offline_supported("1.21.11"));
        assert!(offline_supported("26.3"));
        for v in ["1.20.6", "26.3-pre1", "26w01a", "26", "foo"] {
            assert!(!offline_supported(v));
        }
        assert!(offline_quick(&json!({"quick":"server:example"})).is_err());
        assert_eq!(
            offline_quick(&json!({"quick":"world:My world"})).unwrap(),
            "world:My world"
        );
        let mut args = vec!["--username".into(), "player".into()];
        offline_flags(&mut args).unwrap();
        assert!(args.contains(&"--disableMultiplayer".into()));
        assert!(args.contains(&"--disableChat".into()));
        args.push("--quickPlayMultiplayer".into());
        assert!(offline_flags(&mut args).is_err());
    }
    #[test]
    fn platform_rules_and_game_flags() {
        let value = json!([{"rules":[{"action":"allow","features":{"is_demo_user":true}}],"value":"--demo"},{"rules":[{"action":"allow","features":{"is_quick_play_multiplayer":true}}],"value":["--quickPlayMultiplayer","${quickPlayMultiplayer}"]}]);
        assert!(args(&value, "").is_empty());
        assert_eq!(args(&value, "server:localhost").len(), 2);
        assert!(!allowed(
            &json!([{"action":"allow"},{"action":"disallow","os":{"name":os()}}]),
            ""
        ))
    }
    #[test]
    fn paths_stay_one_argument() {
        let mut argv = vec!["--gameDir".into(), "${game_directory}".into()];
        apply(
            &mut argv,
            &HashMap::from([("game_directory", "C:/a b/game".into())]),
        )
        .unwrap();
        assert_eq!(argv, ["--gameDir", "C:/a b/game"]);
        assert_ne!(library_key("a:b:1:natives-windows"), library_key("a:b:1"));
    }
    #[test]
    fn large_asset_index() {
        let scratch = tempfile::tempdir().unwrap();
        let path = scratch.path().join("index.json");
        let entries: serde_json::Map<_, _> = (0..6000)
            .map(|i| {
                (
                    format!("minecraft/sounds/test/{i}.ogg"),
                    json!({"hash":format!("{i:040x}"),"size":i+1}),
                )
            })
            .collect();
        let data = serde_json::to_vec(&json!({"objects":entries, "virtual":true})).unwrap();
        fs::write(&path, &data).unwrap();
        let index: AssetIndex = read_metadata(&path).unwrap();
        assert_eq!(index.objects.len(), 6000);
        assert_eq!(index.objects["minecraft/sounds/test/513.ogg"].size, 514);
        assert!(index.virtual_files && !index.map_to_resources);
        if std::env::var_os("MORN_BENCH_INDEX").is_some() {
            use std::time::Instant;
            let mut old = vec![];
            let mut new = vec![];
            for _ in 0..9 {
                let start = Instant::now();
                let previous: Value =
                    serde_json::from_reader(fs::File::open(&path).unwrap()).unwrap();
                old.push(start.elapsed().as_micros());
                let start = Instant::now();
                let next: AssetIndex = read_metadata(&path).unwrap();
                new.push(start.elapsed().as_micros());
                assert_eq!(
                    next.objects.len(),
                    previous["objects"].as_object().unwrap().len()
                );
            }
            old.sort_unstable();
            new.sort_unstable();
            println!(
                "{} bytes, 6000 objects, 9 runs, median old {} us, new {} us",
                data.len(),
                old[4],
                new[4]
            );
        }
    }
}
