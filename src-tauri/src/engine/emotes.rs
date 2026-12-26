use super::*;
use std::io::Write;

const PROJECT: &str = "pZ2wrerK";
#[derive(Deserialize)]
struct Dance {
    name: String,
    slug: String,
    // Tick, right and left arm pitch/roll, head pitch/yaw and both leg pitches.
    poses: Vec<[i32; 9]>,
}
fn files() -> Result<Vec<(String, Vec<u8>)>> {
    let catalog: Vec<Dance> = serde_json::from_str(include_str!("../../emotes.json"))?;
    let mut output = Vec::with_capacity(catalog.len());
    for (index, dance) in catalog.into_iter().enumerate() {
        let end = dance.poses.last().context("Emote has no poses")?[0];
        let mut moves = Vec::new();
        for [tick, rp, rr, lp, lr, hp, hy, right, left] in dance.poses {
            for (part, pitch, roll, yaw) in [
                ("rightArm", rp, rr, 0),
                ("leftArm", lp, lr, 0),
                ("head", hp, 0, hy),
                ("rightLeg", right, 0, 0),
                ("leftLeg", left, 0, 0),
            ] {
                moves.push(json!({
                    "tick": tick, "easing": "EASEINOUTQUAD", "turn": 0,
                    (part): {"pitch": pitch, "roll": roll, "yaw": yaw}
                }));
            }
        }
        let data = json!({
            "version": 2,
            "name": format!("Morn · {}", dance.name),
            "author": "sp0x3l",
            "description": "Morn emotes",
            "uuid": format!("6711aa47-ddd3-48b8-8358-927f58bb{index:04x}"),
            "emote": {
                "degrees": true, "isLoop": true, "beginTick": 0, "endTick": end,
                "returnTick": 0, "stopTick": end + 5, "previewTick": end / 2, "moves": moves
            }
        });
        let filename = format!("morn-{}.json", identifier(&dance.slug)?);
        output.push((filename, serde_json::to_vec(&data)?));
    }
    Ok(output)
}

type Pending = Vec<(tempfile::NamedTempFile, PathBuf)>;

fn prepare_pack(game: &Path) -> Result<Pending> {
    let path = directory(safe(game, "emotes")?)?;
    let mut pending = Vec::new();
    for (name, bytes) in files()? {
        let file = safe(&path, &name)?;
        if file.try_exists()? {
            ensure!(
                fs::metadata(&file)?.len() == bytes.len() as u64 && fs::read(&file)? == bytes,
                "{name} has been customized. Rename it before adding the Morn pack."
            );
            continue;
        }
        let mut tmp = tempfile::NamedTempFile::new_in(&path)?;
        tmp.write_all(&bytes)?;
        pending.push((tmp, file));
    }
    Ok(pending)
}

fn commit_pack(pending: Pending) -> Result<usize> {
    let mut added = Vec::new();
    for (tmp, destination) in pending {
        if let Err(e) = tmp.persist_noclobber(&destination) {
            for file in added {
                let _ = fs::remove_file(file);
            }
            return Err(e.error.into());
        }
        added.push(destination);
    }
    Ok(added.len())
}

const API: &str = "P7dR8mSH";
const ANIMATOR: &str = "ha1mEyJS";

pub(super) fn enabled(db: &Connection) -> Result<Vec<String>> {
    let mut query =
        db.prepare("SELECT key FROM settings WHERE key GLOB 'morn-companion:*' AND value='1'")?;
    let rows = query.query_map([], |row| row.get::<_, String>(0))?;
    Ok(rows
        .collect::<rusqlite::Result<Vec<_>>>()?
        .into_iter()
        .filter_map(|key| key.strip_prefix("morn-companion:").map(str::to_owned))
        .collect())
}

fn supported(i: &Instance) -> bool {
    if i.loader != "Fabric" || i.version != "26.3" {
        return false;
    }
    let loader = i
        .loader_version
        .split('.')
        .map(str::parse::<u32>)
        .collect::<Result<Vec<_>, _>>();
    i.loader_version.is_empty() || loader.is_ok_and(|v| v.as_slice() >= &[0, 19, 5])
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
        if matches!(
            id,
            "fabric-api" | "emotecraft" | "player_animation_library" | "morn_companion"
        ) {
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

fn compatible(mods: &std::collections::HashMap<String, String>) -> Result<()> {
    ensure!(
        !mods.contains_key("morn_companion"),
        "Remove the extra Morn Companion JAR from mods first."
    );
    for (id, version) in [
        ("fabric-api", "0.170."),
        ("emotecraft", "3.6."),
        ("player_animation_library", "1.3."),
    ] {
        let actual = mods.get(id).with_context(|| {
            format!("Enable {id} in Content or disable Morn Companion in Skins → Emotes.")
        })?;
        ensure!(actual.starts_with(version), "Morn Companion needs {id} {version}x. Found {actual}. Disable the companion in Skins → Emotes to play without it.");
    }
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

fn stage(db: &Connection, temp: &Path, vm: &mut Vec<String>) -> Result<()> {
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
    let bytes = STANDARD.decode(
        concat!(
            include_str!("../../companion.b64"),
            include_str!("../../companion-part2.b64")
        )
        .split_whitespace()
        .collect::<String>(),
    )?;
    fs::write(&jar, bytes)?;
    fs::write(&skins, wardrobe(db)?)?;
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

pub(super) fn prepare_companion(
    db: &Connection,
    i: &Instance,
    game: &Path,
    temp: &Path,
    vm: &mut Vec<String>,
) -> Result<()> {
    if !supported(i) || !enabled(db)?.contains(&i.id) {
        return Ok(());
    }
    compatible(&components(game)?)?;
    stage(db, temp, vm)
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
        c.db.execute("DELETE FROM settings WHERE key=?1", [key])?;
        return Ok(json!(0));
    }
    let companion = args["companion"] == true;
    ensure!(
        !companion || supported(i),
        "Choose Fabric 26.3 with loader 0.19.5 or later."
    );
    ensure!(i.loader != "Vanilla", "Emotes need a modded instance.");
    let dir = c.dir(i)?;
    // Validate the whole pack before installing dependencies. Conflicting
    // custom files can stop this operation without changing installed mods.
    let pending = prepare_pack(&dir)?;
    let map = content::index(&dir)?;
    if let Some(e) = map.get(PROJECT) {
        ensure!(
            e.kind == "mod" && e.path.ends_with(".jar"),
            "Enable Emotecraft in Content first."
        );
        let jar = safe(&dir, &e.path)?;
        ensure!(
            jar.is_file() && net::digest(&jar, 128)?.eq_ignore_ascii_case(&e.hash),
            "Repair Emotecraft in Content first."
        );
    } else {
        let local = content::scan(&dir)?
            .into_iter()
            .any(|p| p.to_lowercase().starts_with("mods/emotecraft") && p.ends_with(".jar"));
        ensure!(
            !local,
            "A local Emotecraft file is already installed. Use Sync mods to identify it first."
        );
        install_project(c, i, PROJECT)?;
    }
    if companion {
        for (id, project) in [("fabric-api", API), ("player_animation_library", ANIMATOR)] {
            if !components(&dir)?.contains_key(id) {
                ensure!(
                    !content::index(&dir)?.contains_key(project),
                    "Enable or repair {id} in Content first."
                );
                install_project(c, i, project)?;
            }
        }
        compatible(&components(&dir)?)?;
    }
    c.job.check()?;
    let count = commit_pack(pending)?;
    if companion {
        c.db.execute(
            "INSERT OR REPLACE INTO settings(key,value) VALUES (?1,'1')",
            [key],
        )?;
    }
    Ok(json!(count))
}

#[cfg(test)]
mod tests {
    use super::*;
    fn write_pack(game: &Path) -> Result<usize> {
        commit_pack(prepare_pack(game)?)
    }

    #[test]
    fn creates_eight_readable_emotes_without_overwriting_custom_files() -> Result<()> {
        let dir = tempfile::tempdir()?;
        assert_eq!(write_pack(dir.path())?, 8);
        assert_eq!(write_pack(dir.path())?, 0);
        let mut ids = std::collections::HashSet::new();
        for (name, _) in files()? {
            let value = read_json(&dir.path().join("emotes").join(name))?;
            assert!(ids.insert(Uuid::parse_str(string(&value, "uuid")?)?));
            let motion = &value["emote"];
            let keys = items(&motion["moves"]);
            assert!(keys.len() >= 15);
            assert_eq!(keys.last().unwrap()["tick"], motion["endTick"]);
            assert!(keys
                .windows(2)
                .all(|pair| pair[0]["tick"].as_i64() <= pair[1]["tick"].as_i64()));
        }
        let first = dir.path().join("emotes/morn-salute.json");
        fs::remove_file(&first)?;
        let edited = dir.path().join("emotes/morn-cheer.json");
        fs::write(&edited, b"edited")?;
        assert!(write_pack(dir.path()).is_err());
        assert!(!first.exists());
        assert_eq!(fs::read(edited)?, b"edited");
        Ok(())
    }

    #[test]
    fn companion_runs_only_for_opted_in_supported_games() -> Result<()> {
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
        stage(&db, dir, &mut vm)?;
        assert!(vm[0].starts_with("-Dfabric.addMods=another.jar"));
        assert!(vm[0].ends_with("morn-companion.jar"));
        assert_eq!(vm.len(), 2);
        assert_eq!(fs::read(dir.join("morn-skins.json"))?, b"[]");
        let mut jar = zip::ZipArchive::new(fs::File::open(dir.join("morn-companion.jar"))?)?;
        let meta: Value = serde_json::from_reader(jar.by_name("fabric.mod.json")?)?;
        assert_eq!(meta["id"], "morn_companion");
        assert_eq!(meta["depends"]["minecraft"], "26.3");
        for file in [
            "app/morn/client/Morn.class",
            "app/morn/hooks/MotionMixin.class",
            "assets/morn/forms.bin",
            "assets/morn/bonus1.json",
            "assets/morn/tracks.json",
            "assets/morn/sounds.json",
            "assets/morn/sounds/pulse.ogg",
            "assets/morn/sounds/groove.ogg",
            "assets/morn/sounds/drums.ogg",
            "assets/morn/sounds/keys.ogg",
            "assets/morn/textures/cloth16.png",
            "assets/morn/textures/cloth17.png",
        ] {
            assert!(jar.by_name(file)?.size() > 0);
        }
        Ok(())
    }
}

// The companion snapshots the live registry. The index is a display cache,
// never a source of paths, audio, animation code, or persistent slot numbers.
fn installed_emotes(game: &Path) -> Result<Vec<Value>> {
    #[derive(Deserialize)]
    struct Entry {
        id: String,
        name: String,
    }
    let path = safe(game, "config/morn/installed-emotes.json")?;
    let bytes = net::data(fs::File::open(path)?, 4 << 20)?;
    let entries: Vec<Entry> = serde_json::from_slice(&bytes)?;
    let mut seen = std::collections::HashSet::new();
    let mut out = Vec::new();
    for entry in entries {
        let Ok(id) = Uuid::parse_str(&entry.id) else {
            continue;
        };
        let name = entry.name.trim();
        if !name.is_empty()
            && name.chars().count() <= 72
            && !name.chars().any(char::is_control)
            && seen.insert(id)
        {
            out.push(json!({"id":id.to_string(),"name":name}));
        }
    }
    Ok(out)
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
    let gear: Vec<usize> = serde_json::from_value(fit["gear"].clone())?;
    ensure!(wheel.iter().all(|&n| n < 176), "Invalid wheel slot.");
    let mut occupied = std::collections::HashSet::new();
    for n in &gear {
        let slot = match n {
            0..=13 | 30 | 31 => "back",
            14..=21 => "band",
            22..=29 => "mask",
            32 => "wings",
            33 => "neck",
            34..=36 => "pet",
            _ => bail!("Invalid locker item."),
        };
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
            "Invalid Emotecraft slot."
        );
    }
    let banner = fit["banner"].as_bool().unwrap_or(false);
    let mut clean = json!({"wheel":wheel,"gear":gear,"pins":pins,"banner":banner});
    if save.is_some() {
        let dir = directory(safe(game, "config/morn")?)?;
        let mut tmp = tempfile::NamedTempFile::new_in(dir)?;
        tmp.write_all(&serde_json::to_vec(&clean)?)?;
        tmp.as_file().sync_all()?;
        tmp.persist(path)?;
    }
    clean["installed"] = json!(installed_emotes(game).unwrap_or_default());
    Ok(clean)
}

#[test]
fn installed_emotes_are_optional_and_local_to_the_instance() -> Result<()> {
    let dir = tempfile::tempdir()?;
    let game = dir.path();
    let cfg = directory(game.join("config/morn"))?;
    let path = cfg.join("installed-emotes.json");
    let id = Uuid::new_v4().to_string();
    let imported = json!({"id":id,"name":"Turn"});
    fs::write(
        &path,
        serde_json::to_vec(&json!([imported,imported,{"id":"bad","name":"ignore"}]))?,
    )?;
    let mut fit = locker(game, None)?;
    assert_eq!(fit["installed"], json!([imported]));
    fit["pins"][3] = json!(id);
    fit["banner"] = json!(true);
    locker(game, Some(&fit))?;
    assert_eq!(locker(game, None)?, fit);
    assert!(read_json(&cfg.join("studio.json"))?
        .get("installed")
        .is_none());
    fs::write(path, b"incomplete")?;
    let mut empty = locker(game, None)?;
    assert_eq!(empty["installed"], json!([]));
    assert_eq!(empty["pins"][3], id);
    empty["pins"][3] = json!("invalid");
    assert!(locker(game, Some(&empty)).is_err());
    Ok(())
}

#[test]
fn saved_locker_rejects_conflicts_and_preserves_the_previous_outfit() -> Result<()> {
    let dir = tempfile::tempdir()?;
    let mut fit = locker(dir.path(), None)?;
    fit["gear"] = json!([0, 14, 22, 32, 33, 36]);
    locker(dir.path(), Some(&fit))?;
    let mut invalid = fit.clone();
    invalid["gear"] = json!([0, 31]);
    assert!(locker(dir.path(), Some(&invalid)).is_err());
    invalid["gear"] = json!([37]);
    assert!(locker(dir.path(), Some(&invalid)).is_err());
    invalid["gear"] = json!([]);
    invalid["wheel"][4] = json!(176);
    assert!(locker(dir.path(), Some(&invalid)).is_err());
    assert_eq!(locker(dir.path(), None)?, fit);
    Ok(())
}
