// Each change belongs to one instance. Only retain the values we actually edit.
use super::*;
use std::{collections::BTreeMap, io::Write};

const SAVED: &str = ".morn-graphics-v1.json";
type Options = BTreeMap<String, String>;

fn tuned(key: &str, value: &str) -> Option<&'static str> {
    match (key, value) {
        ("renderDistance", n) if matches!(n.parse::<u32>(), Ok(9..=32)) => Some("8"),
        ("particles", "0") => Some("1"),
        ("entityShadows", "true") | ("renderClouds", "true" | "fast") => Some("false"),
        ("renderClouds", "\"true\"" | "\"fast\"") => Some("\"false\""),
        _ => None,
    }
}

#[derive(Serialize)]
struct Change {
    key: String,
    from: String,
    to: String,
}

struct Plan {
    original: String,
    output: String,
    changes: Vec<Change>,
    restore: bool,
}

fn plan(dir: &Path) -> Result<Plan> {
    let path = safe(dir, "options.txt")?;
    let saved = safe(dir, SAVED)?;
    ensure!(
        path.is_file(),
        "Play this instance once and close Minecraft to create video settings."
    );
    let original = String::from_utf8(net::data(fs::File::open(path)?, 4 << 20)?)?;
    let restore = saved.try_exists()?;
    let previous: Options = if restore {
        ensure!(saved.is_file(), "Invalid graphics backup");
        let bytes = net::data(fs::File::open(saved)?, 4096)?;
        let values: Options = serde_json::from_slice(&bytes)?;
        ensure!(
            !values.is_empty() && values.iter().all(|(k, v)| tuned(k, v).is_some()),
            "Invalid graphics backup"
        );
        values
    } else {
        Options::new()
    };
    let mut output = String::with_capacity(original.len());
    let mut changes = Vec::new();
    let mut seen = std::collections::HashSet::new();
    for line in original.split_inclusive('\n') {
        let body = line.trim_end_matches(['\r', '\n']);
        let Some((key, value)) = body.split_once(':') else {
            output.push_str(line);
            continue;
        };
        let next = if restore {
            // If the player adjusted this setting in Minecraft, keep their new value.
            previous
                .get(key)
                .filter(|old| tuned(key, old) == Some(value))
                .map(String::as_str)
        } else {
            tuned(key, value)
        };
        if let Some(to) = next {
            ensure!(seen.insert(key), "Duplicate video setting in options.txt");
            output.push_str(key);
            output.push(':');
            output.push_str(to);
            output.push_str(&line[body.len()..]);
            changes.push(Change {
                key: key.into(),
                from: value.into(),
                to: to.into(),
            });
        } else {
            output.push_str(line);
        }
    }
    Ok(Plan {
        original,
        output,
        changes,
        restore,
    })
}

pub(super) fn preview(dir: &Path) -> Result<Value> {
    let p = plan(dir)?;
    Ok(json!({"restore":p.restore, "changes":p.changes}))
}

pub(super) fn apply(dir: &Path, expected: &Value) -> Result<Value> {
    let p = plan(dir)?;
    let restore = p.restore;
    ensure!(
        expected == &json!({"restore":restore, "changes":p.changes}),
        "Graphics settings changed. Refresh and try again."
    );
    let path = safe(dir, "options.txt")?;
    let saved = safe(dir, SAVED)?;
    if !p.changes.is_empty() {
        let mut file = tempfile::NamedTempFile::new_in(dir)?;
        file.write_all(p.output.as_bytes())?;
        file.as_file()
            .set_permissions(path.metadata()?.permissions())?;
        file.as_file().sync_all()?;
        ensure!(
            net::data(fs::File::open(&path)?, 4 << 20)? == p.original.as_bytes(),
            "Minecraft changed the settings. Close the game and try again."
        );
        if !restore {
            let before: Options = p
                .changes
                .iter()
                .map(|c| (c.key.clone(), c.from.clone()))
                .collect();
            let mut backup = tempfile::NamedTempFile::new_in(dir)?;
            serde_json::to_writer(&mut backup, &before)?;
            backup.as_file().sync_all()?;
            backup.persist_noclobber(&saved)?;
        }
        // Keep the restore point even if the atomic replacement fails.
        file.persist(path)?;
    }
    if restore {
        fs::remove_file(saved)?;
    }
    Ok(json!(p.changes.len()))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn commit(dir: &Path, restore: bool) -> Result<Value> {
        let mut expected = preview(dir)?;
        expected["restore"] = json!(restore);
        apply(dir, &expected)
    }

    #[test]
    fn rejects_stale_previews() -> Result<()> {
        let dir = tempfile::tempdir()?;
        let path = dir.path().join("options.txt");
        fs::write(&path, "renderDistance:12")?;
        let stale = preview(dir.path())?;
        fs::write(&path, "renderDistance:16")?;
        assert!(apply(dir.path(), &stale).is_err());
        assert_eq!(fs::read_to_string(&path)?, "renderDistance:16");
        assert!(!dir.path().join(SAVED).exists());
        Ok(())
    }

    #[test]
    fn boost_and_restore_keep_unchanged_fields_and_line_endings() -> Result<()> {
        let dir = tempfile::tempdir()?;
        let d = dir.path();
        let path = d.join("options.txt");
        assert!(preview(d).is_err());
        let initial = "version:4700\r\nrenderDistance:16\r\nparticles:0\r\nrenderClouds:\"fast\"\r\nentityShadows:true\r\nsimulationDistance:12\r\nkey_key.forward:key.keyboard.w";
        fs::write(&path, initial)?;
        assert_eq!(preview(d)?["changes"].as_array().unwrap().len(), 4);
        assert_eq!(commit(d, false)?, 4);
        assert!(commit(d, false).is_err());
        let after = fs::read_to_string(&path)?;
        assert!(after.contains(
            "renderDistance:8\r\nparticles:1\r\nrenderClouds:\"false\"\r\nentityShadows:false"
        ));
        assert_eq!(preview(d)?["restore"], true);
        assert_eq!(commit(d, true)?, 4);
        assert_eq!(fs::read_to_string(path)?, initial);
        assert!(!d.join(SAVED).exists());
        Ok(())
    }

    #[test]
    fn preserve_manual_edits_and_lower_settings() -> Result<()> {
        let dir = tempfile::tempdir()?;
        let path = dir.path().join("options.txt");
        fs::write(
            &path,
            "particles:2\nrenderDistance:6\nrenderClouds:true\nentityShadows:true\n",
        )?;
        assert_eq!(commit(dir.path(), false)?, 2);
        let changed = "particles:2\nrenderDistance:5\nrenderClouds:fast\nentityShadows:false\n";
        fs::write(&path, changed)?;
        assert_eq!(commit(dir.path(), true)?, 1);
        assert_eq!(fs::read_to_string(path)?, changed.replace("false", "true"));
        Ok(())
    }

    #[test]
    fn no_rewrites_for_unsupported_keys_or_invalid_backups() -> Result<()> {
        let dir = tempfile::tempdir()?;
        let path = dir.path().join("options.txt");
        let original = "renderDistance:6\nmaxFps:90\ncustom:key:value\nparticles:2";
        fs::write(&path, original)?;
        assert_eq!(commit(dir.path(), false)?, 0);
        let saved = dir.path().join(SAVED);
        assert!(!saved.exists());
        fs::write(&saved, r#"{"maxFps":"1000"}"#)?;
        assert!(commit(dir.path(), true).is_err());
        assert_eq!(fs::read_to_string(path)?, original);
        assert!(saved.exists());
        Ok(())
    }
}
