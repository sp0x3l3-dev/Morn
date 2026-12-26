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

pub fn install(c: &Context, i: &mut Instance) -> Result<Value> {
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
        let install = Request {
            action: Action::Install,
            id: i.id.clone(),
            args: json!({"project":PROJECT,"version":"","world":""}),
        };
        content::run(c, i, &install)?;
    }
    c.job.check()?;
    Ok(json!(commit_pack(pending)?))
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
}
