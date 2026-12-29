use super::*;
use std::io::Write;

const API: &str = "P7dR8mSH";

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

fn stage(db: &Connection, version: &str, temp: &Path, vm: &mut Vec<String>) -> Result<()> {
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
    compatible(&i.version, &components(game)?)?;
    stage(db, &i.version, temp, vm)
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
        stage(&db, "26.2", temp.path(), &mut vec![])?;
        let mut jar =
            zip::ZipArchive::new(fs::File::open(temp.path().join("morn-companion.jar"))?)?;
        let meta: Value = serde_json::from_reader(jar.by_name("fabric.mod.json")?)?;
        assert_eq!(meta["depends"]["minecraft"], "26.2");
        i.version = "26.4".into();
        assert!(!supported(&i));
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
            stage(&db, version, temp.path(), &mut vec![])?;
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
        stage(&db, "1.21.11", temp.path(), &mut vec![])?;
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
        stage(&db, "26.3", dir, &mut vm)?;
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
        for file in [
            "app/morn/client/Morn.class",
            "app/morn/client/EmoteMotion.class",
            "app/morn/client/Emotes.class",
            "app/morn/hooks/EmoteModelMixin.class",
            "assets/morn/sounds.json",
            "assets/morn/sounds/moon_bounce.ogg",
            "app/morn/hooks/HudMixin.class",
            "app/morn/hooks/ButtonMixin.class",
            "app/morn/hooks/LandscapeMixin.class",
            "assets/morn/forms.bin",
            "assets/morn/textures/cloth16.png",
            "assets/morn/textures/cloth17.png",
            "assets/morn/emote-shop.json",
            "app/morn/client/EmoteShop.class",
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
    let gear: Vec<usize> = serde_json::from_value(fit["gear"].clone())?;
    ensure!(wheel.iter().all(|&n| n < 176), "Invalid wheel slot.");
    let items: Vec<Value> = serde_json::from_str(include_str!("../../../companion/locker.json"))?;
    let mut occupied = std::collections::HashSet::new();
    for &n in &gear {
        ensure!(n != 37, "Invalid locker item.");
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
    fit["gear"] = json!([42, 43, 44, 48, 46, 47, 49, 22, 33]);
    locker(dir.path(), Some(&fit))?;
    assert_eq!(locker(dir.path(), None)?, fit);
    invalid = fit.clone();
    invalid["gear"] = json!([90]);
    assert!(locker(dir.path(), Some(&invalid)).is_err());
    invalid["gear"] = json!([42, 45]);
    assert!(locker(dir.path(), Some(&invalid)).is_err());
    Ok(())
}
// Stable catalogue IDs. Purchases are local to one Minecraft profile and instance.
// Prices never come from the webview. The engine's job gate serialises writes with play.
const SHOP_START: usize = 38;
const PRICES: [u64; 4] = [50, 75, 100, 150];
const SHOP_END: usize = SHOP_START + PRICES.len();

#[derive(serde::Deserialize)]
struct EmoteOffer {
    id: usize,
    price: u64,
}

fn wallet(game: &Path, profile: Uuid, buy: Option<usize>) -> Result<Value> {
    let path = safe(game, &format!("config/morn/{profile}.json"))?;
    let mut record: Value = if path.try_exists()? {
        serde_json::from_slice(&net::data(fs::File::open(&path)?, 16384)?)?
    } else {
        json!({})
    };
    ensure!(record.is_object(), "Invalid Morn wallet");
    let number = |name: &str, default: u64| -> Result<u64> {
        record.get(name).map_or(Ok(default), |value| {
            value.as_u64().context("Invalid Morn wallet")
        })
    };
    let mut coins = number("coins", 50)?;
    let mut owned = number("shopUnlocks", 0)?;
    let mut emote_owned = number("emoteUnlocks", 0)?;
    let offers: Vec<EmoteOffer> =
        serde_json::from_str(include_str!("../../../companion/emote-shop.json"))?;
    ensure!(
        coins <= 999999 && owned <= i32::MAX as u64 && emote_owned < (1u64 << offers.len()),
        "Invalid Morn wallet"
    );
    if profile.simple().to_string() == auth::OWNER {
        owned |= (1 << PRICES.len()) - 1;
    }
    if let Some(item) = buy {
        let (price, index, emote) = if let Some((index, offer)) = offers
            .iter()
            .enumerate()
            .find(|(_, offer)| offer.id == item)
        {
            (offer.price, index, true)
        } else {
            let index = item.checked_sub(SHOP_START).context("Unknown shop item")?;
            (
                *PRICES.get(index).context("Unknown shop item")?,
                index,
                false,
            )
        };
        let unlocks = if emote { &mut emote_owned } else { &mut owned };
        let bit = 1u64 << index;
        if *unlocks & bit == 0 {
            coins = coins
                .checked_sub(price)
                .context("You need more coins for this item.")?;
            *unlocks |= bit;
            record["coins"] = json!(coins);
            record["shopUnlocks"] = json!(owned);
            record["emoteUnlocks"] = json!(emote_owned);
            let data = serde_json::to_vec(&record)?;
            ensure!(data.len() <= 16384, "Wallet too large");
            let mut tmp = tempfile::NamedTempFile::new_in(directory(safe(game, "config/morn")?)?)?;
            tmp.write_all(&data)?;
            tmp.as_file().sync_all()?;
            tmp.persist(path)?;
        }
    }
    Ok(json!({"coins":coins,"owned":owned,"prices":PRICES,"emoteOwned":emote_owned}))
}

pub(super) fn shop(c: &Context, game: &Path, args: &Value, buy: bool) -> Result<Value> {
    let view = tauri::async_runtime::block_on(auth::auth_state(c.app.clone()))
        .map_err(|_| anyhow!("Cannot read accounts"))?;
    let player = view
        .accounts
        .into_iter()
        .find(|p| p.active && p.signed_in && !p.removing)
        .context("Sign in to your Minecraft profile first.")?;
    ensure!(
        args["account"] == player.profile.id,
        "Account changed. Reopen the shop."
    );
    let item = if buy {
        Some(serde_json::from_value::<usize>(args["item"].clone())?)
    } else {
        None
    };
    wallet(game, Uuid::parse_str(&player.profile.id)?, item)
}

pub(super) fn save_outfit(c: &Context, game: &Path, args: &Value) -> Result<Value> {
    let gear: Vec<usize> = serde_json::from_value(args["gear"].clone())?;
    if gear.iter().any(|&n| (SHOP_START..SHOP_END).contains(&n)) {
        let owned = shop(c, game, args, false)?["owned"]
            .as_u64()
            .context("Invalid wallet")?;
        for id in gear
            .into_iter()
            .filter(|&n| (SHOP_START..SHOP_END).contains(&n))
        {
            let index = id - SHOP_START;
            ensure!(
                index < PRICES.len() && owned & (1 << index) != 0,
                "Unlock this item in the shop first."
            );
        }
    }
    locker(game, Some(args))
}

#[test]
fn purchases_are_atomic_idempotent_and_profile_bound() -> Result<()> {
    let tmp = tempfile::tempdir()?;
    let root = tmp.path();
    let a = Uuid::new_v4();
    let b = Uuid::new_v4();
    let path = directory(root.join("config/morn"))?.join(format!("{a}.json"));
    let initial = wallet(root, a, None)?;
    assert_eq!(initial["coins"], 50);
    assert!(!path.exists());
    fs::write(
        &path,
        br#"{"coins":230,"active":29,"hideBadge":true,"colours":2}"#,
    )?;
    let once = wallet(root, a, Some(40))?;
    assert_eq!(once["coins"], 130);
    assert_eq!(once["owned"], 4);
    assert_eq!(wallet(root, a, Some(40))?, once);
    assert_eq!(wallet(root, b, None)?, initial);
    assert!(wallet(root, a, Some(37)).is_err());
    assert!(wallet(root, a, Some(41)).is_err());
    assert!(wallet(root, a, Some(42)).is_err());
    assert_eq!(wallet(root, a, None)?, once);
    let record: Value = serde_json::from_slice(&fs::read(&path)?)?;
    assert_eq!(record["hideBadge"], true);
    assert_eq!(record["active"], 29);
    assert_eq!(record["colours"], 2);
    let owner = wallet(root, Uuid::parse_str(auth::OWNER)?, Some(41))?;
    assert_eq!(owner["owned"], 15);
    assert_eq!(owner["coins"], 50);
    fs::write(&path, b"broken")?;
    assert!(wallet(root, a, Some(38)).is_err());
    assert_eq!(fs::read(&path)?, b"broken");
    Ok(())
}

#[test]
fn premium_emotes_share_coins_but_not_cosmetic_unlocks() -> Result<()> {
    let tmp = tempfile::tempdir()?;
    let root = tmp.path();
    let a = Uuid::new_v4();
    let b = Uuid::new_v4();
    let path = directory(root.join("config/morn"))?.join(format!("{a}.json"));
    fs::write(&path, br#"{"coins":300,"shopUnlocks":5,"active":29}"#)?;
    assert!(wallet(root, b, Some(1008)).is_err());
    let first = wallet(root, a, Some(1008))?;
    assert_eq!(first["coins"], 200);
    assert_eq!(first["emoteOwned"], 1);
    assert_eq!(first["owned"], 5);
    assert_eq!(wallet(root, a, Some(1008))?, first);
    let second = wallet(root, a, Some(1011))?;
    assert_eq!(second["coins"], 0);
    assert_eq!(second["emoteOwned"], 9);
    for id in [1007, 1009, 1036, 42] {
        assert!(wallet(root, a, Some(id)).is_err());
    }
    assert_eq!(wallet(root, a, None)?, second);
    assert_eq!(wallet(root, b, None)?["emoteOwned"], 0);
    fs::write(&path, br#"{"coins":300,"emoteUnlocks":9}"#)?;
    let finale = wallet(root, a, Some(1035))?;
    assert_eq!(finale["coins"], 0);
    assert_eq!(finale["emoteOwned"], (1u64 << 27) | 9);
    assert_eq!(wallet(root, a, Some(1035))?, finale);
    assert!(wallet(root, Uuid::parse_str(auth::OWNER)?, Some(1008)).is_err());
    Ok(())
}
