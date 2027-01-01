mod activity;
mod artwork;
mod cloud;
pub(crate) use cloud::background as cloud_background;
mod cloaks;
mod companion;
mod content;
mod creator;
mod extras;
mod game;
mod graphics;
mod host;
pub use host::shutdown;
mod library;
mod loaders;
mod media;
mod net;
mod packs;
mod session;
pub mod shell;
mod skins;
pub mod updates;
use super::{appearance, auth};
use anyhow::{anyhow, bail, ensure, Context as _, Result};
use net::FileSpec;
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    fs,
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc, Mutex,
    },
    time::{Duration, SystemTime, UNIX_EPOCH},
};
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_dialog::DialogExt;
use uuid::Uuid;

fn now() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs() as i64
}
fn string<'a>(v: &'a Value, k: &str) -> Result<&'a str> {
    v[k].as_str()
        .filter(|s| !s.is_empty())
        .with_context(|| format!("Missing {k}"))
}
fn items(v: &Value) -> &[Value] {
    v.as_array().map_or(&[], Vec::as_slice)
}
fn leaf(s: &str) -> Result<&str> {
    ensure!(
        !s.trim().is_empty()
            && s.len() <= 250
            && !s.contains(['/', '\\', ':', '\0', '*', '?', '"', '<', '>', '|'])
            && !s.ends_with(['.', ' '])
            && !s.chars().any(char::is_control),
        "Invalid file name"
    );
    let name = s
        .split('.')
        .next()
        .unwrap_or("")
        .trim()
        .to_ascii_uppercase();
    ensure!(
        !matches!(name.as_str(), "CON" | "PRN" | "AUX" | "NUL")
            && !(name.len() == 4
                && (name.starts_with("COM") || name.starts_with("LPT"))
                && name.as_bytes()[3].is_ascii_digit()),
        "Reserved file name"
    );
    Ok(s)
}
fn identifier(s: &str) -> Result<&str> {
    leaf(s)?;
    ensure!(
        s.bytes()
            .all(|c| c.is_ascii_alphanumeric() || b"-_.+".contains(&c)),
        "Invalid identifier"
    );
    Ok(s)
}
fn safe(root: &Path, path: &str) -> Result<PathBuf> {
    let mut p = root.to_owned();
    for piece in path.split('/') {
        p.push(leaf(piece)?);
        ensure!(
            !p.is_symlink(),
            "Symlinks are not permitted in managed paths"
        )
    }
    Ok(p)
}
fn directory(p: PathBuf) -> Result<PathBuf> {
    ensure!(!p.is_symlink(), "Cannot use a linked folder");
    fs::create_dir_all(&p)?;
    Ok(p)
}
fn read_metadata<T: serde::de::DeserializeOwned>(path: &Path) -> Result<T> {
    let bytes = net::data(fs::File::open(path)?, 64 << 20)?;
    Ok(serde_json::from_slice(&bytes)?)
}
fn read_json(p: &Path) -> Result<Value> {
    read_metadata(p)
}
fn pick(app: &AppHandle, extensions: &[&str]) -> Result<PathBuf> {
    let path = app
        .dialog()
        .file()
        .add_filter("Choose file", extensions)
        .blocking_pick_file()
        .context("Selection cancelled")?
        .into_path()
        .map_err(|_| anyhow!("Choose a local file"))?;
    ensure!(
        path.extension()
            .is_some_and(|x| extensions.iter().any(|ext| x.eq_ignore_ascii_case(ext))),
        "Unsupported file extension"
    );
    Ok(path)
}

#[derive(Clone, Debug, PartialEq, Deserialize, Serialize, Default)]
#[serde(default, rename_all = "camelCase", deny_unknown_fields)]
struct Instance {
    id: String,
    name: String,
    version: String,
    loader: String,
    loader_version: String,
    group: String,
    pinned: bool,
    icon: String,
    ram: u32,
    java: String,
    jvm: String,
    env: String,
    pre: String,
    post: String,
    quick: String,
    profile: String,
    last_played: i64,
    mod_count: usize,
    automatic_backup: bool,
}
impl Instance {
    fn validate(&self) -> Result<()> {
        ensure!(
            !self.name.trim().is_empty() && self.name.len() <= 120,
            "Enter a name of 1–120 bytes"
        );
        identifier(&self.version)?;
        ensure!(
            matches!(
                self.loader.as_str(),
                "Vanilla" | "Fabric" | "Quilt" | "Forge" | "NeoForge"
            ),
            "Unknown loader"
        );
        if !self.loader_version.is_empty() {
            identifier(&self.loader_version)?;
        }
        ensure!(
            self.ram == 0 || (512..=65536).contains(&self.ram),
            "Choose between 512 and 65536 MB"
        );
        Ok(())
    }
}
#[derive(Clone, Serialize, Deserialize)]
#[serde(default, deny_unknown_fields, rename_all = "camelCase")]
struct Settings {
    root: String,
    ram: u32,
    java: String,
    jvm: String,
    proxy: String,
    language: String,
    reduced: bool,
    discord: bool,
    tray: bool,
    notifications: bool,
    backups: u32,
    servers: Vec<String>,
}
impl Default for Settings {
    fn default() -> Self {
        Self {
            root: String::new(),
            ram: 4096,
            java: String::new(),
            jvm: String::new(),
            proxy: String::new(),
            language: "en".into(),
            reduced: false,
            discord: false,
            tray: false,
            notifications: true,
            backups: 5,
            servers: vec![],
        }
    }
}
#[derive(Serialize, Default, Clone)]
struct Metrics {
    key: String,
    label: String,
    done: u64,
    total: u64,
    paused: bool,
    preparation: Option<Preparation>,
    transfer: Option<Transfer>,
}
#[derive(Serialize, Clone)]
struct Preparation {
    instance: String,
    step: &'static str,
    completed: usize,
    total: usize,
}
#[derive(Serialize, Clone)]
struct Transfer {
    received: u64,
    expected: Option<u64>,
    speed: u64,
}
#[derive(Default)]
pub struct Work {
    game: session::Slot,
    hosts: host::Fleet,
    gate: Arc<tokio::sync::Mutex<()>>,
    current: Mutex<Option<Arc<Job>>>,
    waiting: Mutex<Vec<(String, String)>>,
    pub tray: AtomicBool,
    media: media::MediaChecks,
    network: Mutex<Option<(String, reqwest::blocking::Client)>>,
}
struct Job {
    app: AppHandle,
    paused: AtomicBool,
    stop: Arc<AtomicBool>,
    metrics: Mutex<Metrics>,
    key: String,
    automatic_cloud: bool,
}
impl Job {
    fn check(&self) -> Result<()> {
        loop {
            ensure!(!self.stop.load(Ordering::Relaxed), "Operation cancelled");
            if self.automatic_cloud {
                ensure!(
                    self.app.state::<Work>().waiting.lock().unwrap().is_empty(),
                    "Foreground operation has priority"
                );
            }
            if !self.paused.load(Ordering::Relaxed) {
                return Ok(());
            }
            std::thread::sleep(Duration::from_millis(160));
        }
    }
    fn update(&self, change: impl FnOnce(&mut Metrics)) {
        let mut m = self.metrics.lock().unwrap();
        change(&mut m);
        m.key.clone_from(&self.key);
        m.paused = self.paused.load(Ordering::Relaxed);
        let _ = self.app.emit("morn-progress", &*m);
    }
    fn progress(&self, label: &str, done: u64, total: u64, transfer: Option<Transfer>) {
        self.update(|m| {
            m.label = label.into();
            m.done = done;
            m.total = total;
            m.transfer = transfer;
        });
    }
    fn phase(&self, s: &str) {
        self.progress(s, 0, 0, None)
    }
    fn prepare(&self, i: &Instance, completed: usize) -> Result<()> {
        const STEPS: [&str; 7] = [
            "Version metadata",
            "Java runtime",
            "Game client",
            "Assets",
            "Mod loader",
            "Libraries and natives",
            "Launch options",
        ];
        self.check()?;
        let step = STEPS[completed];
        self.update(|m| {
            *m = Metrics {
                label: step.into(),
                preparation: Some(Preparation {
                    instance: i.name.clone(),
                    step,
                    completed,
                    total: STEPS.len(),
                }),
                ..Default::default()
            };
        });
        Ok(())
    }
    fn prepared(&self) -> Result<()> {
        self.check()?;
        self.update(|m| {
            if let Some(p) = &mut m.preparation {
                p.completed = p.total;
                p.step = "Ready";
            }
            m.label = "Ready".into();
        });
        Ok(())
    }
    fn finish_preparation(&self) {
        self.update(|m| {
            *m = Metrics {
                label: "Starting Minecraft".into(),
                ..Default::default()
            };
        });
    }
}
struct Context {
    app: AppHandle,
    db: Connection,
    root: PathBuf,
    config: Settings,
    job: Arc<Job>,
    offline: bool,
}
fn database(app: &AppHandle) -> Result<Connection> {
    let db = appearance::open(app).map_err(anyhow::Error::msg)?;
    db.execute_batch(
        "CREATE TABLE IF NOT EXISTS instances(id TEXT PRIMARY KEY, body TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS archived_instances(id TEXT PRIMARY KEY);
    CREATE TABLE IF NOT EXISTS web_cache(url TEXT PRIMARY KEY, stamp INTEGER,bytes BLOB);
    CREATE TABLE IF NOT EXISTS history(stamp INTEGER,label TEXT, result TEXT);
    CREATE TABLE IF NOT EXISTS skins(id TEXT PRIMARY KEY,body TEXT);
    CREATE TABLE IF NOT EXISTS logs(instance TEXT,line TEXT);",
    )?;
    db.execute_batch(activity::SCHEMA)?;
    db.execute_batch(creator::SCHEMA)?;
    Ok(db)
}
fn settings(db: &Connection) -> Result<Settings> {
    let raw: Option<String> = db
        .query_row("SELECT value FROM settings WHERE key='launcher'", [], |r| {
            r.get(0)
        })
        .optional()?;
    Ok(raw
        .as_deref()
        .map(serde_json::from_str)
        .transpose()?
        .unwrap_or_default())
}
fn all(db: &Connection) -> Result<Vec<Instance>> {
    let mut stmt = db.prepare("SELECT body FROM instances WHERE id NOT IN (SELECT id FROM archived_instances) ORDER BY rowid")?;
    let rows = stmt.query_map([], |r| r.get::<_, String>(0))?;
    let mut list: Vec<Instance> = rows
        .map(|r| Ok(serde_json::from_str(&r?)?))
        .collect::<Result<_>>()?;
    list.sort_by_key(|i| std::cmp::Reverse((i.pinned, i.last_played)));
    Ok(list)
}
impl Context {
    fn new(app: AppHandle, job: Arc<Job>) -> Result<Self> {
        let db = database(&app)?;
        let config = settings(&db)?;
        let root = directory(if config.root.is_empty() {
            app.path().app_local_data_dir()?.join("launcher")
        } else {
            PathBuf::from(&config.root)
        })?;
        library::migrate(&db, &root)?;
        Ok(Self {
            app,
            db,
            root,
            job,
            config,
            offline: false,
        })
    }
    fn instance(&self, id: &str) -> Result<Instance> {
        Uuid::parse_str(id)?;
        let s: String = self
            .db
            .query_row("SELECT body FROM instances WHERE id=?1 AND id NOT IN (SELECT id FROM archived_instances)", [id], |r| r.get(0))
            .context("Select an instance first")?;
        let instance: Instance = serde_json::from_str(&s)?;
        ensure!(instance.id == id, "Invalid instance record");
        instance.validate()?;
        Ok(instance)
    }
    fn dir(&self, i: &Instance) -> Result<PathBuf> {
        Uuid::parse_str(&i.id)?;
        safe(&self.root, &format!("instances/{}", i.id))
    }
    fn save(&self, i: &Instance) -> Result<()> {
        i.validate()?;
        let home = directory(self.dir(i)?)?;
        for path in ["mods", "resourcepacks", "shaderpacks", "saves", "config"] {
            directory(safe(&home, path)?)?;
        }
        self.db.execute(
            "INSERT OR REPLACE INTO instances VALUES(?1,?2)",
            params![i.id, serde_json::to_string(i)?],
        )?;
        Ok(())
    }
    fn configure(&self, mut s: Settings) -> Result<()> {
        s.root = self.config.root.clone();
        ensure!(
            (512..=65536).contains(&s.ram) && (1..=30).contains(&s.backups),
            "Check memory and backup retention"
        );
        if !s.proxy.is_empty() {
            let u = reqwest::Url::parse(&s.proxy)?;
            ensure!(
                u.username().is_empty()
                    && u.password().is_none()
                    && matches!(u.scheme(), "http" | "https" | "socks5" | "socks5h"),
                "Use a proxy URL without credentials"
            );
            net::client(&s.proxy)?;
        }
        self.write_settings(&s)
    }
    fn write_settings(&self, s: &Settings) -> Result<()> {
        self.db.execute(
            "INSERT OR REPLACE INTO settings VALUES('launcher',?1)",
            [serde_json::to_string(s)?],
        )?;
        if s.tray && self.app.tray_by_id("morn").is_none() {
            bail!("The system tray could not start on this desktop.")
        }
        Ok(())
    }
    fn dashboard(&self) -> Result<Value> {
        let mut entries = all(&self.db)?;
        for i in &mut entries {
            i.mod_count = fs::read_dir(self.dir(i)?.join("mods"))
                .into_iter()
                .flatten()
                .flatten()
                .filter(|f| f.path().extension().is_some_and(|e| e == "jar"))
                .count();
        }
        let history=self.db.prepare("SELECT stamp,label,result FROM history ORDER BY rowid DESC LIMIT 50")?.query_map([],|r|Ok(json!({"time":r.get::<_,i64>(0)?,"label":r.get::<_,String>(1)?,"result":r.get::<_,String>(2)?})))?.collect::<rusqlite::Result<Vec<_>>>()?;
        let work = self.app.state::<Work>();
        let queue = work.waiting.lock().unwrap().clone();
        let metrics = work
            .current
            .lock()
            .unwrap()
            .as_ref()
            .map(|j| (j.key.clone(), j.metrics.lock().unwrap().clone()));
        Ok(
            json!({"instances":entries,"companions":companion::configured(&self.db,"1")?,"companionDisabled":companion::configured(&self.db,"0")?,"archived":library::archived(&self.db)?,"settings":self.config,"root":self.root,"history":history,"queue":queue,"job":metrics,"game":work.game.status(),"discordConfigured":option_env!("MORN_DISCORD_ID").is_some(),"support":option_env!("MORN_REPOSITORY").is_some(),"launcherVersion":env!("CARGO_PKG_VERSION"),"updater":updates::enabled()}),
        )
    }
}
#[derive(Deserialize, Debug, Copy, Clone)]
#[serde(rename_all = "camelCase")]
pub enum Action {
    Dashboard,
    Host,
    Activity,
    SetActivity,
    Artwork,
    Archive,
    Unarchive,
    Versions,
    Loaders,
    Create,
    Edit,
    Delete,
    Clone,
    Icon,
    Folder,
    Launch,
    OfflineLaunch,
    #[cfg(debug_assertions)]
    DemoLaunch,
    Prepare,
    Settings,
    MoveFolder,
    Search,
    Project,
    Install,
    InstallPack,
    ImportOptifine,
    Content,
    InstalledMods,
    ProjectIcons,
    Toggle,
    Lock,
    Remove,
    Updates,
    Update,
    Rollback,
    Performance,
    Graphics,
    TuneGraphics,
    Export,
    Import,
    Share,
    Receive,
    Worlds,
    Backup,
    Restore,
    CloudStatus,
    CloudEnable,
    CloudBackup,
    CloudRestore,
    Logs,
    Ping,
    Skins,
    SkinTexture,
    LiveCosmetics,
    OwnerGift,
    DailyPoints,
    UnlockVidavCape,
    CustomCloaks,
    ImportCloak,
    EquipCloak,
    DeleteCloak,
    SkinFile,
    SkinDesign,
    SetCompanion,
    CompanionStatus,
    Locker,
    SaveLocker,
    SkinFind,
    SkinApply,
    SkinDelete,
    Cape,
    SaveSkin,
}
#[derive(Deserialize)]
pub struct Request {
    action: Action,
    #[serde(default)]
    id: String,
    #[serde(default)]
    args: Value,
}
impl Context {
    fn run(&self, r: &Request) -> Result<Value> {
        use Action::*;
        let a = &r.args;
        match r.action {
            Host => return host::run(self, r),
            Dashboard => return self.dashboard(),
            CloudStatus | CloudEnable | CloudBackup | CloudRestore => return cloud::run(self, r),
            Activity => return activity::read(&self.db),
            SetActivity => activity::configure(&self.db, a)?,
            Artwork => return artwork::get(self, string(a, "kind")?),
            Archive | Unarchive => {
                library::set_archived(&self.db, &r.id, matches!(r.action, Archive))?
            }
            Versions => return game::versions(self),
            Loaders => return loaders::versions(self, string(a, "loader")?, string(a, "version")?),
            Settings => self.configure(serde_json::from_value(a.clone())?)?,
            MoveFolder => return extras::move_root(self),
            Ping => return extras::ping(string(a, "server")?),
            Search | Project => return content::discover(self, r),
            InstalledMods | ProjectIcons => {
                let dir = self.dir(&self.instance(&r.id)?)?;
                return content::metadata(self, &dir, r.action);
            }
            Skins | SkinTexture | SkinFile | SkinDesign | SkinFind | SkinApply | SkinDelete
            | Cape | SaveSkin => return skins::run(self, r),
            LiveCosmetics => return cloaks::live::refresh(self),
            OwnerGift => return creator::gifts::sender::run(self, r),
            DailyPoints | UnlockVidavCape | CustomCloaks | ImportCloak | EquipCloak
            | DeleteCloak => return cloaks::run(self, r),
            InstallPack => return content::install_pack(self, a),
            ImportOptifine => return packs::optifine(self, a),
            Import | Receive => return packs::import(self, r),
            Create | Edit => {
                let mut i: Instance = serde_json::from_value(a.clone())?;
                if matches!(r.action, Create) {
                    i.id = Uuid::new_v4().to_string();
                    i.last_played = 0;
                    i.icon.clear()
                } else {
                    let old = self.instance(&r.id)?;
                    i.id.clone_from(&old.id);
                    i.last_played = old.last_played;
                    i.icon.clone_from(&old.icon);
                    if old.version != i.version
                        || old.loader != i.loader
                        || old.loader_version != i.loader_version
                    {
                        content::retarget::sync(self, &old, &i)?;
                        return Ok(json!(i.id));
                    }
                }
                self.save(&i)?;
                return Ok(json!(i.id));
            }
            _ => {
                let mut i = self.instance(&r.id)?;
                let dir = self.dir(&i)?;
                match r.action {
                    Delete => {
                        let trash =
                            directory(self.root.join("trash"))?.join(format!("{}-{}", now(), i.id));
                        if dir.exists() {
                            fs::rename(&dir, &trash)?;
                        }
                        if let Err(e) = self
                            .db
                            .execute("DELETE FROM instances WHERE id=?1", [&i.id])
                        {
                            let _ = fs::rename(&trash, &dir);
                            return Err(e.into());
                        }
                    }
                    Clone => {
                        i.id = Uuid::new_v4().to_string();
                        i.name.push_str(" copy");
                        i.last_played = 0;
                        i.pinned = false;
                        packs::copy_tree(&dir, &self.dir(&i)?)?;
                        self.save(&i)?;
                        return Ok(json!(i.id));
                    }
                    Icon => {
                        i.icon = skins::icon(&pick(&self.app, &["png"])?)?;
                        self.save(&i)?;
                    }
                    CompanionStatus => {
                        companion::check(&i, &dir)?;
                        return Ok(json!(true));
                    }
                    Locker => return companion::locker(&dir, None),
                    SaveLocker => return companion::locker(&dir, Some(a)),
                    SetCompanion => return companion::install(self, &mut i, a),
                    Folder => open::that(dir)?,
                    Graphics => return graphics::preview(&dir),
                    TuneGraphics => return graphics::apply(&dir, a),
                    Launch => return game::start(self, &mut i, game::Mode::Play, a),
                    OfflineLaunch => return game::start(self, &mut i, game::Mode::Offline, a),
                    Prepare => return game::start(self, &mut i, game::Mode::Prepare, a),
                    #[cfg(debug_assertions)]
                    DemoLaunch => return game::demo::run(self, &i, a),
                    Export | Share => return packs::export(self, &i, r.action),
                    Worlds | Backup | Restore | Logs => return extras::run(self, &i, r),
                    Install | Content | Toggle | Lock | Remove | Updates | Update | Rollback
                    | Performance => return content::run(self, &mut i, r),
                    _ => unreachable!(),
                }
            }
        }
        Ok(Value::Null)
    }
}

#[tauri::command]
pub fn control_job(app: AppHandle, key: String, control: String) -> Result<(), String> {
    let w = app.state::<Work>();
    if control == "stopGame" {
        w.game.stop(&key)?;
        let _ = app.emit("morn-activity", ());
        return Ok(());
    }
    let lock = w.current.lock().unwrap();
    let j = lock
        .as_ref()
        .filter(|job| job.key == key)
        .ok_or("This operation has finished.")?;
    match control.as_str() {
        "pause" => j.paused.store(true, Ordering::Relaxed),
        "resume" => j.paused.store(false, Ordering::Relaxed),
        "cancel" => j.stop.store(true, Ordering::Relaxed),
        _ => return Err("Unknown control".into()),
    }
    j.update(|_| {});
    Ok(())
}

#[tauri::command]
pub async fn operate(app: AppHandle, request: Request) -> Result<Value, String> {
    use Action::*;
    let is_game = matches!(request.action, Launch | OfflineLaunch);
    #[cfg(debug_assertions)]
    let preview = matches!(request.action, DemoLaunch) && request.args["dryRun"] == true;
    #[cfg(debug_assertions)]
    let is_game = is_game || (matches!(request.action, DemoLaunch) && !preview);
    if (is_game
        || matches!(
            request.action,
            SaveLocker | ImportCloak | EquipCloak | DeleteCloak | UnlockVidavCape
        ))
        && app
            .state::<Work>()
            .current
            .lock()
            .unwrap()
            .as_ref()
            .is_some_and(|j| j.metrics.lock().unwrap().label == "Playing")
    {
        if !is_game {
            return Err("Close Minecraft before changing the locker or unlocking a cape.".into());
        }
        return Err("Close the running game before starting another instance.".into());
    }
    let cloud_action = matches!(
        request.action,
        CloudStatus | CloudEnable | CloudBackup | CloudRestore
    );
    if cloud_action {
        let state = auth::auth_state(app.clone())
            .await
            .map_err(|_| "Cannot verify account")?;
        if !state
            .accounts
            .iter()
            .any(|p| p.active && p.signed_in && p.profile.id == request.id)
        {
            return Err("Sign in to the intended Minecraft account first.".into());
        }
    }
    let live_host = matches!(request.action, Host)
        && !matches!(
            request.args["op"].as_str(),
            Some("start" | "import" | "install")
        );
    let fast = live_host
        || matches!(
            request.action,
            Dashboard
                | CloudStatus
                | Activity
                | Artwork
                | Versions
                | Loaders
                | Search
                | Project
                | Content
                | InstalledMods
                | ProjectIcons
                | Graphics
                | Worlds
                | Logs
                | Ping
                | CompanionStatus
                | Locker
                | Skins
                | SkinTexture
                | LiveCosmetics
                | OwnerGift
                | DailyPoints
                | CustomCloaks
                | Folder
                | Share
                | Updates
        );
    #[cfg(debug_assertions)]
    let fast = fast || preview;
    let work = app.state::<Work>();
    let key = Uuid::new_v4().to_string();
    let label = match request.action {
        Receive => "Import code".to_owned(),
        #[cfg(debug_assertions)]
        DemoLaunch => "DEV ONLY · Demo".to_owned(),
        action => format!("{action:?}"),
    };
    let job = Arc::new(Job {
        app: app.clone(),
        key: key.clone(),
        paused: AtomicBool::new(false),
        stop: Arc::new(AtomicBool::new(false)),
        metrics: Mutex::new(Metrics::default()),
        automatic_cloud: false,
    });
    let session = if is_game {
        Some(work.game.begin(&request.id, &key, job.stop.clone())?)
    } else {
        None
    };
    let guard = if fast {
        None
    } else {
        work.waiting
            .lock()
            .unwrap()
            .push((key.clone(), label.clone()));
        let _ = app.emit("morn-activity", ());
        let gate = work.gate.clone().lock_owned();
        let guard = if let Some(lease) = &session {
            tokio::select! {
                biased;
                _ = lease.cancelled() => None,
                guard = gate => Some(guard),
            }
        } else {
            Some(gate.await)
        };
        work.waiting.lock().unwrap().retain(|(k, _)| *k != key);
        let Some(guard) = guard else {
            drop(session);
            let _ = app.emit("morn-activity", ());
            return Ok(Value::Null);
        };
        *work.current.lock().unwrap() = Some(job.clone());
        job.phase(&label);
        let _ = app.emit("morn-activity", ());
        Some(guard)
    };
    if cloud_action && !fast {
        let verified = auth::auth_state(app.clone()).await.is_ok_and(|state| {
            state
                .accounts
                .iter()
                .any(|p| p.active && p.signed_in && p.profile.id == request.id)
        });
        if !verified {
            finish_job(&app);
            return Err("Account changed before backup or restore started.".into());
        }
    }
    let game_stop = is_game.then(|| job.stop.clone());
    let handle = app.clone();
    let output = tauri::async_runtime::spawn_blocking(move || -> Result<_> {
        let mut ctx = Context::new(handle, job)?;
        ctx.offline = matches!(request.action, OfflineLaunch);
        if is_game {
            ctx.job.check()?;
        }
        let target = if is_game || matches!(request.action, Prepare) {
            Some(ctx.instance(&request.id)?)
        } else {
            None
        };
        let result = ctx.run(&request);
        if !fast {
            let label = match &target {
                Some(i) => format!("{label} · {}", i.name),
                None => label,
            };
            let status = match &result {
                Ok(_) => "Complete".to_owned(),
                Err(e) => format!("{e:#}"),
            };
            ctx.record(&label, &status);
            if is_game && ctx.config.notifications {
                shell::notify(
                    &ctx.app,
                    if result.is_ok() {
                        "Game closed"
                    } else {
                        "Launch stopped. See Logs in Morn."
                    },
                );
            }
        }
        let value = result?;
        let snapshot = target
            .filter(|i| should_snapshot(request.action, i, ctx.job.stop.load(Ordering::Relaxed)));
        Ok((value, snapshot.map(|instance| (ctx, instance))))
    })
    .await
    .map_err(|_| "Background task stopped".to_owned())
    .and_then(|res| res.map_err(|e| format!("{e:#}")));

    // The same job may be reused for a background snapshot. Retire its Stop
    // control first so a late click cannot cancel the backup.
    drop(session);
    if !fast {
        shell::refresh_menu(&app);
    }
    if game_stop.is_some_and(|stop| stop.load(Ordering::Relaxed)) {
        finish_job(&app);
        return Ok(Value::Null);
    }
    match (output, guard) {
        (Ok((value, Some((ctx, mut instance)))), Some(guard)) => {
            // Transfer the write gate before resolving Play. Readers stay available.
            // A new foreground job preempts the snapshot between chunks.
            ctx.job.phase("Background backup");
            let _ = app.emit("morn-state", ());
            tauri::async_runtime::spawn_blocking(move || {
                let mut cleanup = Vec::new();
                let result = ctx.instance(&instance.id).and_then(|updated| {
                    instance = updated;
                    extras::automatic(&ctx, &instance, &mut cleanup)
                });
                let label = format!("Automatic backup · {}", instance.name);
                match result {
                    Ok(Some(status)) => ctx.record(&label, status),
                    Ok(None) => (),
                    Err(e) => {
                        ctx.record(&label, &format!("{e:#}"));
                        let _ = ctx.app.emit(
                            "morn-backup-error",
                            format!(
                                "Backup of {} failed. Check Downloads & activity.",
                                instance.name
                            ),
                        );
                    }
                }
                finish_job(&ctx.app);
                drop(guard);
                // Large partial copies and retired backups are already hidden.
                drop(cleanup);
            });
            Ok(value)
        }
        (result, guard) => {
            if guard.is_some() {
                finish_job(&app);
            }
            result.map(|(value, _)| value)
        }
    }
}

fn should_snapshot(action: Action, instance: &Instance, stopped: bool) -> bool {
    matches!(action, Action::Launch | Action::OfflineLaunch)
        && instance.automatic_backup
        && !stopped
}

fn finish_job(app: &AppHandle) {
    *app.state::<Work>().current.lock().unwrap() = None;
    let _ = app.emit("morn-state", ());
}

impl Context {
    fn record(&self, label: &str, result: &str) {
        let _ = self.db.execute(
            "INSERT INTO history VALUES(?1,?2,?3)",
            params![now(), label, result],
        );
        let _ = self.db.execute("DELETE FROM history WHERE rowid NOT IN(SELECT rowid FROM history ORDER BY rowid DESC LIMIT 200)",[]);
    }
}

#[cfg(test)]
mod contracts {
    use super::*;
    #[test]
    fn background_backups_only_follow_normal_play() {
        let mut i = Instance {
            automatic_backup: true,
            ..Default::default()
        };
        assert!(should_snapshot(Action::Launch, &i, false));
        assert!(!should_snapshot(Action::Launch, &i, true));
        assert!(should_snapshot(Action::OfflineLaunch, &i, false));
        assert!(!should_snapshot(Action::Prepare, &i, false));
        #[cfg(debug_assertions)]
        assert!(!should_snapshot(Action::DemoLaunch, &i, false));
        i.automatic_backup = false;
        assert!(!should_snapshot(Action::Launch, &i, false));
    }
    #[test]
    fn dev_action_is_gated_at_deserialization() {
        let request = json!({"action":"demoLaunch","args":{"dryRun":true}});
        assert_eq!(
            serde_json::from_value::<Request>(request).is_ok(),
            cfg!(debug_assertions)
        );
    }
    #[test]
    fn serializes_the_instance_form() {
        let form = json!({"id":"","name":"Small world","version":"1.21.11","loader":"Vanilla","loaderVersion":"","group":"","icon":"","ram":2048,"java":"","jvm":"","env":"","pre":"","post":"","quick":"","profile":"","automaticBackup":true,"lastPlayed":0,"modCount":0,"pinned":true});
        let item: Instance = serde_json::from_value(form.clone()).unwrap();
        item.validate().unwrap();
        assert_eq!(serde_json::to_value(item).unwrap(), form);
    }
    #[test]
    fn endpoint_names_are_accepted() {
        for op in [
            "dashboard",
            "host",
            "activity",
            "setActivity",
            "skinDesign",
            "locker",
            "saveLocker",
            "ownerGift",
            "dailyPoints",
            "unlockVidavCape",
            "setCompanion",
            "companionStatus",
            "artwork",
            "archive",
            "unarchive",
            "versions",
            "loaders",
            "create",
            "edit",
            "delete",
            "clone",
            "icon",
            "folder",
            "launch",
            "offlineLaunch",
            "prepare",
            "settings",
            "moveFolder",
            "search",
            "project",
            "install",
            "installPack",
            "importOptifine",
            "content",
            "toggle",
            "lock",
            "remove",
            "updates",
            "update",
            "rollback",
            "performance",
            "graphics",
            "tuneGraphics",
            "export",
            "import",
            "share",
            "receive",
            "worlds",
            "backup",
            "restore",
            "cloudStatus",
            "cloudEnable",
            "cloudBackup",
            "cloudRestore",
            "logs",
            "ping",
            "skins",
            "skinTexture",
            "skinFile",
            "skinFind",
            "skinApply",
            "skinDelete",
            "cape",
            "saveSkin",
        ] {
            serde_json::from_value::<Request>(json!({"action":op,"id":"","args":{}})).unwrap();
        }
    }
    #[test]
    fn commands_never_accept_path_identifiers_as_instances() {
        let value: Instance =
            serde_json::from_value(json!({"name":"Test","version":"../1.0","loader":"Fabric"}))
                .unwrap();
        assert!(value.validate().is_err())
    }
}
