use super::*;
use std::io::Write;

const API: &str = "P7dR8mSH";

pub(super) fn configured(db: &Connection, value: &str) -> Result<Vec<String>> {
    let mut query =
        db.prepare("SELECT key FROM settings WHERE key GLOB 'morn-companion:*' AND value=?1")?;
    let rows = query.query_map([value], |row| row.get::<_, String>(0))?;
    Ok(rows
        .collect::<rusqlite::Result<Vec<_>>>()?
        .into_iter()
        .filter_map(|key| key.strip_prefix("morn-companion:").map(str::to_owned))
        .collect())
}

fn profile(version: &str) -> Option<([u32; 3], &'static str)> {
    match version {
        "1.21.11" => Some(([0, 18, 4], "0.141.")),
        "26.1" | "26.1.1" | "26.1.2" => Some(([0, 20, 1], "0.155.")),
        "26.2" => Some(([0, 20, 1], "0.161.")),
        "26.3" => Some(([0, 19, 5], "0.170.")),
        _ => None,
    }
}

pub(super) fn supported(i: &Instance) -> bool {
    let Some((minimum, _)) = profile(&i.version) else {
        return false;
    };
    if i.loader != "Fabric" {
        return false;
    }
    let loader = i
        .loader_version
        .split('.')
        .map(str::parse::<u32>)
        .collect::<Result<Vec<_>, _>>();
    i.loader_version.is_empty() || loader.is_ok_and(|v| v.as_slice() >= minimum.as_slice())
}

// Look inside the JAR, including manually installed copies. Do not install a
// second copy because a file has been renamed or is absent from the index.
fn components(dir: &Path) -> Result<std::collections::HashMap<String, String>> {
    let mut found = std::collections::HashMap::new();
    for path in content::scan(dir)? {
        if !path.starts_with("mods/") || !path.ends_with(".jar") {
            continue;
        }
        let Some(meta) = content::fabric_manifest(&safe(dir, &path)?)
            .with_context(|| format!("Cannot read {path}"))?
        else {
            continue;
        };
        let id = meta["id"].as_str().unwrap_or("");
        if matches!(id, "fabric-api" | "morn_companion") {
            ensure!(
                found
                    .insert(id.to_owned(), string(&meta, "version")?.to_owned())
                    .is_none(),
                "More than one {id} is enabled. Remove the duplicate in Content."
            );
        }
    }
    Ok(found)
}

fn compatible(version: &str, mods: &std::collections::HashMap<String, String>) -> Result<()> {
    let (_, api_prefix) = profile(version).context("Unsupported Companion version")?;
    ensure!(
        !mods.contains_key("morn_companion"),
        "Remove the extra Morn Companion JAR from mods first."
    );

    let api = mods
        .get("fabric-api")
        .context("Enable Fabric API in Content or disable Morn Companion in Skins → In game.")?;
    ensure!(
        if matches!(version, "26.1" | "26.1.1" | "26.1.2") {
            api == "0.155.5+26.1.2"
        } else if version == "26.2" {
            api == "0.161.2+26.2"
        } else if version == "1.21.11" {
            api.strip_prefix(api_prefix)
                .and_then(|s| s.strip_suffix("+1.21.11"))
                .and_then(|s| s.parse::<u32>().ok())
                .is_some_and(|patch| (4..=7).contains(&patch))
        } else {
            api.starts_with(api_prefix)
        },
        "Morn Companion needs a tested Fabric API for {version}. Found {api}."
    );
    Ok(())
}

fn wardrobe(db: &Connection) -> Result<Vec<u8>> {
    let mut rows = db.prepare(
        "SELECT body FROM skins WHERE length(body)<3145728 ORDER BY rowid DESC LIMIT 64",
    )?;
    let mut output = vec![];
    let mut total = 0;
    for row in rows.query_map([], |row| row.get::<_, String>(0))? {
        let Ok(skin) = serde_json::from_str::<Value>(&row?) else {
            continue;
        };
        let Some(variant @ ("classic" | "slim")) = skin["variant"].as_str() else {
            continue;
        };
        let Some(data) = skin["image"].as_str() else {
            continue;
        };
        if total + data.len() > 16 << 20 {
            continue;
        }
        let Ok(image) = skins::skin_from_uri(data, false) else {
            continue;
        };
        total += image.len();
        let name: String = skin["name"]
            .as_str()
            .unwrap_or("Skin")
            .chars()
            .take(64)
            .collect();
        output.push(json!({"name":name,"variant":variant,"image":image}));
    }
    Ok(serde_json::to_vec(&output)?)
}

fn stage(db: Option<&Connection>, version: &str, temp: &Path, vm: &mut Vec<String>) -> Result<()> {
    use base64::{engine::general_purpose::STANDARD, Engine};
    let jar = temp.join("morn-companion.jar");
    let skins = temp.join("morn-skins.json");
    let path = jar
        .to_str()
        .context("Choose a Unicode launcher path for Morn Companion")?;
    let delimiter = if cfg!(windows) { ';' } else { ':' };
    ensure!(
        !path.contains(delimiter),
        "Choose a launcher folder without {delimiter} for Fabric."
    );
    ensure!(
        !vm.iter().any(|arg| arg.starts_with("-Dmorn.wardrobe=")),
        "Remove the custom morn.wardrobe JVM option first."
    );
    let encoded = match version {
        "1.21.11" => concat!(
            include_str!("../../companion-1.21.11-part1.b64"),
            include_str!("../../companion-1.21.11-part2.b64"),
            include_str!("../../companion-1.21.11-part3.b64"),
            include_str!("../../companion-1.21.11-part4.b64")
        ),
        "26.1" => concat!(
            include_str!("../../companion-26.1-part1.b64"),
            include_str!("../../companion-26.1-part2.b64"),
            include_str!("../../companion-26.1-part3.b64"),
            include_str!("../../companion-26.1-part4.b64")
        ),
        "26.1.1" => concat!(
            include_str!("../../companion-26.1.1-part1.b64"),
            include_str!("../../companion-26.1.1-part2.b64"),
            include_str!("../../companion-26.1.1-part3.b64"),
            include_str!("../../companion-26.1.1-part4.b64")
        ),
        "26.1.2" => concat!(
            include_str!("../../companion-26.1.2-part1.b64"),
            include_str!("../../companion-26.1.2-part2.b64"),
            include_str!("../../companion-26.1.2-part3.b64"),
            include_str!("../../companion-26.1.2-part4.b64")
        ),
        "26.2" => concat!(
            include_str!("../../companion-26.2-part1.b64"),
            include_str!("../../companion-26.2-part2.b64"),
            include_str!("../../companion-26.2-part3.b64"),
            include_str!("../../companion-26.2-part4.b64")
        ),
        "26.3" => concat!(
            include_str!("../../companion.b64"),
            include_str!("../../companion-part2.b64"),
            include_str!("../../companion-part3.b64"),
            include_str!("../../companion-part4.b64")
        ),
        _ => bail!("Unsupported Companion version"),
    };
    let bytes = STANDARD.decode(encoded.split_whitespace().collect::<String>())?;
    fs::write(&jar, bytes)?;
    // The full saved skin collection is only shared after explicit setup.
    if let Some(db) = db {
        fs::write(&skins, wardrobe(db)?)?;
    } else {
        fs::write(&skins, b"[]")?;
    }
    if let Some(value) = vm
        .iter_mut()
        .rev()
        .find(|v| v.starts_with("-Dfabric.addMods="))
    {
        if !value.ends_with('=') {
            value.push(delimiter);
        }
        value.push_str(path);
    } else {
        vm.push(format!("-Dfabric.addMods={path}"));
    }
    vm.push(format!("-Dmorn.wardrobe={}", skins.display()));
    Ok(())
}

pub(super) fn check(i: &Instance, game: &Path) -> Result<()> {
    ensure!(supported(i), "Choose a supported Fabric instance.");
    compatible(&i.version, &components(game)?)
}

// Called after the active Minecraft account has been verified for online Play.
// Missing preference means automatic. Never install a mod or replace a dependency here.
fn prepare_companion(
    db: &Connection,
    i: &Instance,
    game: &Path,
    temp: &Path,
    vm: &mut Vec<String>,
) -> Result<Option<bool>> {
    if !supported(i) {
        return Ok(None);
    }
    let preference: Option<String> = db
        .query_row(
            "SELECT value FROM settings WHERE key=?1",
            [format!("morn-companion:{}", i.id)],
            |row| row.get(0),
        )
        .optional()?;
    let manual = match preference.as_deref() {
        Some("1") => true,
        Some(_) => return Ok(None),
        None => false,
    };
    if manual {
        check(i, game)?;
    } else if vm.iter().any(|s| {
        s.starts_with("-Dfabric.addMods=")
            || s.starts_with("-Dmorn.wardrobe=")
            || s.starts_with("-Dmorn.customCloakSelection=")
    }) || check(i, game).is_err()
    {
        return Ok(None);
    }
    if let Err(error) = stage(manual.then_some(db), &i.version, temp, vm) {
        if manual {
            return Err(error);
        }
        return Ok(None);
    }
    Ok(Some(manual))
}

pub(super) fn launch(
    c: &Context,
    i: &Instance,
    account: &str,
    game: &Path,
    temp: &Path,
    vm: &mut Vec<String>,
) -> Result<()> {
    let mut staged = vm.clone();
    let Some(manual) = prepare_companion(&c.db, i, game, temp, &mut staged)? else {
        return Ok(());
    };
    match cloaks::stage(c, account, temp, &mut staged, manual) {
        Ok(()) => *vm = staged,
        Err(e) if manual => return Err(e),
        Err(_) => {} // A damaged local collection must not break automatic launches.
    }
    Ok(())
}

fn install_project(c: &Context, i: &mut Instance, project: &str) -> Result<()> {
    let install = Request {
        action: Action::Install,
        id: i.id.clone(),
        args: json!({"project":project,"version":"","world":""}),
    };
    content::run(c, i, &install)?;
    Ok(())
}

pub fn install(c: &Context, i: &mut Instance, args: &Value) -> Result<Value> {
    let key = format!("morn-companion:{}", i.id);
    if args["disable"] == true {
        c.db.execute(
            "INSERT OR REPLACE INTO settings(key,value) VALUES (?1,'0')",
            [key],
        )?;
        return Ok(json!(0));
    }
    ensure!(
        supported(i),
        "Choose Fabric 1.21.11, 26.1–26.1.2, 26.2 or 26.3 with a compatible loader."
    );
    let dir = c.dir(i)?;
    let mods = components(&dir)?;
    ensure!(
        !mods.contains_key("morn_companion"),
        "Disable the standalone Morn Companion JAR in Content first."
    );
    if !mods.contains_key("fabric-api") {
        ensure!(
            !content::index(&dir)?.contains_key(API),
            "Enable or repair Fabric API in Content first."
        );
        install_project(c, i, API)?;
    }
    compatible(&i.version, &components(&dir)?)?;
    c.job.check()?;
    c.db.execute(
        "INSERT OR REPLACE INTO settings(key,value) VALUES (?1,'1')",
        [key],
    )?;
    Ok(json!(1))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn automatic_companion_requires_compatible_mods_and_respects_off() -> Result<()> {
        let db = Connection::open_in_memory()?;
        db.execute_batch("CREATE TABLE settings(key TEXT PRIMARY KEY,value TEXT);")?;
        let i = Instance {
            id: "auto".into(),
            loader: "Fabric".into(),
            loader_version: "0.20.1".into(),
            version: "26.3".into(),
            ..Default::default()
        };
        let temp = tempfile::tempdir()?;
        let dir = temp.path();
        let mods = dir.join("mods");
        fs::create_dir(&mods)?;
        let jar = |name: &str, id: &str, version: &str| -> Result<()> {
            let mut zip = zip::ZipWriter::new(fs::File::create(mods.join(name))?);
            zip.start_file("fabric.mod.json", zip::write::SimpleFileOptions::default())?;
            serde_json::to_writer(&mut zip, &json!({"id":id,"version":version}))?;
            zip.finish()?;
            Ok(())
        };
        let mut vm = vec![];
        let prepare = |vm: &mut Vec<String>| prepare_companion(&db, &i, dir, dir, vm);
        assert_eq!(prepare(&mut vm)?, None);
        jar("api.jar", "fabric-api", "0.161.2+26.2")?;
        assert_eq!(prepare(&mut vm)?, None);
        jar("api.jar", "fabric-api", "0.170.0+26.3")?;
        jar("renamed.jar", "morn_companion", "1")?;
        assert_eq!(prepare(&mut vm)?, None);
        fs::remove_file(mods.join("renamed.jar"))?;
        assert_eq!(prepare(&mut vec!["-Dfabric.addMods=x".into()])?, None);
        assert!(vm.is_empty());
        assert_eq!(prepare(&mut vm)?, Some(false));
        assert_eq!(vm.len(), 2);
        assert_eq!(fs::read(dir.join("morn-skins.json"))?, b"[]");
        db.execute("INSERT INTO settings VALUES('morn-companion:auto','0')", [])?;
        assert_eq!(configured(&db, "0")?, vec!["auto"]);
        assert_eq!(prepare(&mut vec![])?, None);
        Ok(())
    }

    #[test]
    fn only_fabric_api_is_required() {
        let mut mods =
            std::collections::HashMap::from([("fabric-api".into(), "0.170.0+26.3".into())]);
        assert!(compatible("26.3", &mods).is_ok());
        mods.insert("morn_companion".into(), "manual".into());
        assert!(compatible("26.3", &mods).is_err());
    }

    #[test]
    fn exact_26_2_variant_is_selected() -> Result<()> {
        let mut i = Instance {
            version: "26.2".into(),
            loader: "Fabric".into(),
            loader_version: "0.20.1".into(),
            ..Default::default()
        };
        assert!(supported(&i));
        i.loader_version = "0.19.5".into();
        assert!(!supported(&i));
        i.loader_version = "0.20.1".into();
        let mods = std::collections::HashMap::from([("fabric-api".into(), "0.161.2+26.2".into())]);
        assert!(compatible("26.2", &mods).is_ok());
        assert!(compatible("26.3", &mods).is_err());
        let db = Connection::open_in_memory()?;
        db.execute_batch("CREATE TABLE skins(id TEXT PRIMARY KEY,body TEXT);")?;
        let temp = tempfile::tempdir()?;
        stage(Some(&db), "26.2", temp.path(), &mut vec![])?;
        let mut jar =
            zip::ZipArchive::new(fs::File::open(temp.path().join("morn-companion.jar"))?)?;
        let meta: Value = serde_json::from_reader(jar.by_name("fabric.mod.json")?)?;
        assert_eq!(meta["depends"]["minecraft"], "26.2");
        i.version = "26.4".into();
        assert!(!supported(&i));
        Ok(())
    }

    #[test]
    fn embedded_companions_leave_minecraft_hud_and_buttons_alone() -> Result<()> {
        let db = Connection::open_in_memory()?;
        db.execute_batch("CREATE TABLE skins(id TEXT PRIMARY KEY,body TEXT);")?;
        let temp = tempfile::tempdir()?;
        for version in ["1.21.11", "26.1", "26.1.1", "26.1.2", "26.2", "26.3"] {
            stage(Some(&db), version, temp.path(), &mut vec![])?;
            let mut jar =
                zip::ZipArchive::new(fs::File::open(temp.path().join("morn-companion.jar"))?)?;
            let config: Value = serde_json::from_reader(jar.by_name("morn.mixins.json")?)?;
            let hooks = config["client"]
                .as_array()
                .context("Missing client hooks")?;
            for name in ["HudMixin", "ButtonMixin"] {
                assert!(!hooks.iter().any(|hook| hook == name), "{version} {name}");
                assert!(jar
                    .by_name(&format!("app/morn/hooks/{name}.class"))
                    .is_err());
            }
            for name in [
                "SkinMixin",
                "WingsMixin",
                "CapeMixin",
                "LandscapeMixin",
                "SkyMixin",
            ] {
                assert!(hooks.iter().any(|hook| hook == name), "{version} {name}");
            }
        }
        Ok(())
    }

    #[test]
    fn exact_26_1_variants_are_selected() -> Result<()> {
        let db = Connection::open_in_memory()?;
        db.execute_batch("CREATE TABLE skins(id TEXT PRIMARY KEY,body TEXT);")?;
        let temp = tempfile::tempdir()?;
        for version in ["26.1", "26.1.1", "26.1.2"] {
            let i = Instance {
                version: version.into(),
                loader: "Fabric".into(),
                loader_version: "0.20.1".into(),
                ..Default::default()
            };
            assert!(supported(&i));
            let mods =
                std::collections::HashMap::from([("fabric-api".into(), "0.155.5+26.1.2".into())]);
            assert!(compatible(version, &mods).is_ok());
            assert!(compatible("26.2", &mods).is_err());
            stage(Some(&db), version, temp.path(), &mut vec![])?;
            let mut jar =
                zip::ZipArchive::new(fs::File::open(temp.path().join("morn-companion.jar"))?)?;
            let meta: Value = serde_json::from_reader(jar.by_name("fabric.mod.json")?)?;
            assert_eq!(meta["depends"]["minecraft"], version);
            assert!(jar.by_name("app/morn/client/Morn.class")?.size() > 0);
        }
        Ok(())
    }

    #[test]
    fn exact_1_21_11_variant_is_selected() -> Result<()> {
        let mut i = Instance {
            version: "1.21.11".into(),
            loader: "Fabric".into(),
            loader_version: "0.18.4".into(),
            ..Default::default()
        };
        assert!(supported(&i));
        i.loader_version = "0.18.3".into();
        assert!(!supported(&i));
        i.loader_version = "0.20.1".into();
        assert!(supported(&i));
        i.version = "1.21.10".into();
        assert!(!supported(&i));
        let mods =
            std::collections::HashMap::from([("fabric-api".into(), "0.141.7+1.21.11".into())]);
        assert!(compatible("1.21.11", &mods).is_ok());
        assert!(compatible("26.3", &mods).is_err());
        let db = Connection::open_in_memory()?;
        db.execute_batch("CREATE TABLE skins(id TEXT PRIMARY KEY,body TEXT);")?;
        let temp = tempfile::tempdir()?;
        stage(Some(&db), "1.21.11", temp.path(), &mut vec![])?;
        let mut jar =
            zip::ZipArchive::new(fs::File::open(temp.path().join("morn-companion.jar"))?)?;
        let meta: Value = serde_json::from_reader(jar.by_name("fabric.mod.json")?)?;
        assert_eq!(meta["depends"]["minecraft"], "1.21.11");
        assert_eq!(meta["depends"]["java"], ">=21");
        assert_eq!(meta["depends"]["fabricloader"], ">=0.18.4");
        assert!(jar.by_name("app/morn/client/Morn.class")?.size() > 0);
        Ok(())
    }

    #[test]
    fn explicit_setup_and_unsupported_games_keep_their_existing_behavior() -> Result<()> {
        let db = Connection::open_in_memory()?;
        db.execute_batch(
            "CREATE TABLE settings(key TEXT PRIMARY KEY,value TEXT);
        CREATE TABLE skins(id TEXT PRIMARY KEY,body TEXT);
        INSERT INTO settings VALUES('morn-companion:chosen','1');
        INSERT INTO skins VALUES('broken','{}');",
        )?;
        let mut i = Instance {
            id: "other".into(),
            loader: "Fabric".into(),
            version: "26.3".into(),
            ..Default::default()
        };
        let temp = tempfile::tempdir()?;
        let dir = temp.path();
        let mut vm = vec![];
        prepare_companion(&db, &i, dir, dir, &mut vm)?;
        i.id = "chosen".into();
        i.version = "26.4".into();
        prepare_companion(&db, &i, dir, dir, &mut vm)?;
        i.version = "26.3".into();
        i.loader = "Quilt".into();
        prepare_companion(&db, &i, dir, dir, &mut vm)?;
        assert!(vm.is_empty());
        i.loader = "Fabric".into();
        assert!(prepare_companion(&db, &i, dir, dir, &mut vm).is_err());
        let mut vm = vec!["-Dfabric.addMods=another.jar".to_string()];
        stage(Some(&db), "26.3", dir, &mut vm)?;
        assert!(vm[0].starts_with("-Dfabric.addMods=another.jar"));
        assert!(vm[0].ends_with("morn-companion.jar"));
        assert_eq!(vm.len(), 2);
        assert_eq!(fs::read(dir.join("morn-skins.json"))?, b"[]");
        let mut jar = zip::ZipArchive::new(fs::File::open(dir.join("morn-companion.jar"))?)?;
        let meta: Value = serde_json::from_reader(jar.by_name("fabric.mod.json")?)?;
        assert_eq!(meta["id"], "morn_companion");
        assert_eq!(meta["depends"]["minecraft"], "26.3");
        assert!(meta["depends"].get("emotecraft").is_none());
        assert!(jar.by_name("assets/morn/dances.json").is_err());
        assert!(jar.by_name("app/morn/client/Emotes.class").is_err());
        assert!(jar.by_name("assets/morn/emote-shop.json").is_err());
        assert!(jar.by_name("assets/morn/sounds/moon_bounce.ogg").is_err());
        for file in [
            "app/morn/client/Morn.class",
            "app/morn/hooks/LandscapeMixin.class",
            "assets/morn/textures/cloth16.png",
            "assets/morn/textures/cloth17.png",
        ] {
            assert!(jar.by_name(file)?.size() > 0);
        }
        Ok(())
    }
}

pub(super) fn locker(game: &Path, save: Option<&Value>) -> Result<Value> {
    let path = safe(game, "config/morn/studio.json")?;
    let file;
    let fit = if let Some(value) = save {
        value
    } else if path.is_file() {
        file = serde_json::from_slice(&net::data(fs::File::open(&path)?, 4096)?)?;
        &file
    } else {
        file = json!({"gear": [],"wheel":[0,1,2,3,4,5,96,88]});
        &file
    };
    let wheel: [usize; 8] = serde_json::from_value(fit["wheel"].clone())?;
    let mut gear: Vec<usize> = serde_json::from_value(fit["gear"].clone())?;
    ensure!(wheel.iter().all(|&n| n < 176), "Invalid wheel slot.");
    let items: Vec<Value> = serde_json::from_str(include_str!("../../../companion/locker.json"))?;
    // Old outfit files may contain retired IDs; keep the two remaining slots.
    if save.is_none() {
        gear.retain(|&n| items.get(n).is_none_or(|item| item["group"] != "Retired"));
    }
    let mut occupied = std::collections::HashSet::new();
    for &n in &gear {
        ensure!(
            n != 37 && (n == 36 || items.get(n).is_some_and(|item| item["group"] == "Cloaks")),
            "Invalid locker item."
        );
        let slot = items
            .get(n)
            .and_then(|item| item["slot"].as_str())
            .context("Invalid locker item.")?;
        ensure!(occupied.insert(slot), "Pick one item per slot.");
    }
    let pins: [Option<String>; 8] = if fit["pins"].is_null() {
        Default::default()
    } else {
        serde_json::from_value(fit["pins"].clone())?
    };
    for id in pins.iter().flatten() {
        ensure!(
            Uuid::parse_str(id)?.to_string() == *id,
            "Invalid saved slot."
        );
    }
    let banner = fit["banner"].as_bool().unwrap_or(false);
    let clean = json!({"wheel":wheel,"gear":gear,"pins":pins,"banner":banner});
    if save.is_some() {
        let dir = directory(safe(game, "config/morn")?)?;
        let mut tmp = tempfile::NamedTempFile::new_in(dir)?;
        tmp.write_all(&serde_json::to_vec(&clean)?)?;
        tmp.as_file().sync_all()?;
        tmp.persist(path)?;
    }
    Ok(clean)
}

#[test]
fn saved_locker_migrates_retired_gear_and_rejects_new_retired_items() -> Result<()> {
    let dir = tempfile::tempdir()?;
    let mut fit = locker(dir.path(), None)?;
    fit["gear"] = json!([0, 36]);
    locker(dir.path(), Some(&fit))?;
    let mut invalid = fit.clone();
    for gear in [
        json!([0, 14]),
        json!([0, 42]),
        json!([37]),
        json!([90]),
        json!([1008]),
    ] {
        invalid["gear"] = gear;
        assert!(locker(dir.path(), Some(&invalid)).is_err());
    }
    invalid["gear"] = json!([]);
    invalid["wheel"][4] = json!(176);
    assert!(locker(dir.path(), Some(&invalid)).is_err());
    let mut old = fit.clone();
    old["gear"] = json!([0, 14, 32, 36]);
    fs::write(
        dir.path().join("config/morn/studio.json"),
        serde_json::to_vec(&old)?,
    )?;
    assert_eq!(locker(dir.path(), None)?, fit);
    Ok(())
}
