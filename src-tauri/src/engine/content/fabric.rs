//! Compare the actual Fabric files in the proposed installation. Only verified
//! builds with understood predicates are eligible for automatic replacement.
use super::*;

struct Mod {
    project: Option<String>,
    file: String,
    meta: Value,
}
type Mods = BTreeMap<String, Mod>;

fn add(mods: &mut Mods, project: Option<String>, file: &str, path: &Path) -> Result<()> {
    let Some(meta) = sodium::manifest(path).with_context(|| format!("Cannot read {file}"))? else {
        return Ok(());
    };
    if meta["environment"] == "server" {
        return Ok(());
    }
    let id = string(&meta, "id")?.to_owned();
    if let Some(other) = mods.get(&id) {
        bail!(
            "Both {} and {file} contain {id}. Keep one copy and try again.",
            other.file
        );
    }
    mods.insert(
        id,
        Mod {
            project,
            file: file.into(),
            meta,
        },
    );
    Ok(())
}

fn read(dir: &Path, stage: &Path, map: &Index, full: bool) -> Result<Mods> {
    let mut mods = Mods::new();
    for e in map
        .values()
        .filter(|e| e.kind == "mod" && e.path.ends_with(".jar"))
    {
        add(
            &mut mods,
            Some(e.project.clone()),
            &e.path,
            &sodium::installed(dir, stage, e)?,
        )?;
    }
    if !full {
        // Ignore old managed files about to be replaced. Remaining local files
        // can constrain the new build but must never be replaced automatically.
        let old = index(dir)?;
        for path in scan(dir)?
            .into_iter()
            .filter(|p| p.starts_with("mods/") && p.ends_with(".jar"))
        {
            if !old.values().any(|e| e.path == path) {
                add(&mut mods, None, &path, &safe(dir, &path)?)?;
            }
        }
    }
    Ok(mods)
}

fn violation(mods: &Mods, id: &str, version: &str, strict: bool) -> Option<String> {
    for source in mods.values() {
        for (field, required) in [("depends", true), ("breaks", false)] {
            let rule = &source.meta[field][id];
            if rule.is_null() {
                continue;
            }
            let accepted = sodium::accepts(rule, version);
            if accepted == Some(!required) || (strict && accepted.is_none()) {
                return Some(format!(
                    "{} {} {id} {rule}. Selected {id} is {version}.",
                    source.file,
                    if required {
                        "requires"
                    } else {
                        "conflicts with"
                    }
                ));
            }
        }
    }
    None
}

fn problem(mods: &Mods, i: &Instance) -> Result<Option<(String, String)>> {
    for (id, version) in [
        ("minecraft", &i.version),
        ("fabricloader", &i.loader_version),
    ] {
        if !version.is_empty() {
            if let Some(reason) = violation(mods, id, version, false) {
                bail!("{reason} Check the instance version.")
            }
        }
    }
    for (id, m) in mods {
        if let Some(reason) = violation(mods, id, string(&m.meta, "version")?, false) {
            return Ok(Some((id.clone(), reason)));
        }
    }
    Ok(None)
}

pub(super) fn reconcile(
    c: &Context,
    i: &Instance,
    dir: &Path,
    stage: &Path,
    map: &mut Index,
    explicit: Option<&str>,
    full: bool,
) -> Result<()> {
    if i.loader != "Fabric" {
        return Ok(());
    }
    let mut attempted = HashSet::new();
    let selected = explicit.and_then(|key| map.get(key)).cloned();
    for _ in 0..24 {
        c.job.check()?;
        inspect(map)?;
        if let Some(pin) = &selected {
            ensure!(
                map.get(&pin.project)
                    .is_some_and(|e| e.version == pin.version),
                "Another mod needs a different release of {}. Check its requirements.",
                pin.path
            );
        }
        let mods = read(dir, stage, map, full)?;
        let Some((id, reason)) = problem(&mods, i)? else {
            return Ok(());
        };
        let project = mods[&id].project.as_ref().with_context(|| {
            format!("{reason} Replace the local file manually or use Sync mods.")
        })?;
        let current = &map[project];
        ensure!(
            !current.locked && Some(project.as_str()) != explicit,
            "{reason} Unlock the mod or select a compatible version."
        );
        ensure!(
            !map.values()
                .any(|e| e.path.ends_with(".jar") && e.pins.contains_key(project)),
            "{reason} Another mod pins the selected release."
        );
        ensure!(
            attempted.insert((id.clone(), current.version.clone())),
            "{reason} No consistent group of builds was found."
        );
        let versions = matching(c, i, project, "mod")?;
        let mut choices: Vec<_> = items(&versions)
            .iter()
            .filter(|v| v["id"] != current.version)
            .collect();
        choices.sort_by_key(|v| {
            let label = v["version_number"].as_str().unwrap_or("");
            (
                violation(&mods, &id, label, true).is_some(),
                v["version_type"] != "release",
            )
        });
        let scratch = tempfile::tempdir_in(&c.root)?;
        let mut match_id = None;
        for (n, v) in choices.into_iter().take(16).enumerate() {
            c.job.check()?;
            let file = primary(v)?;
            let url = string(file, "url")?;
            if !url.starts_with("https://cdn.modrinth.com/")
                || !string(file, "filename")?.ends_with(".jar")
            {
                continue;
            }
            let path = scratch.path().join(format!("{n}.jar"));
            let hash = string(&file["hashes"], "sha512")?;
            ensure!(hash.len() == 128, "Missing mod checksum");
            c.download(
                &format!("Checking {id}"),
                vec![FileSpec::new(
                    url,
                    path.clone(),
                    hash,
                    file["size"].as_u64().unwrap_or(0),
                )?],
            )?;
            let Some(m) = sodium::manifest(&path)? else {
                continue;
            };
            if m["id"] == id && violation(&mods, &id, string(&m, "version")?, true).is_none() {
                match_id = Some(string(v, "id")?.to_owned());
                break;
            }
        }
        let candidate=match_id.with_context(||format!("{reason} No compatible replacement found among the checked builds. No changes applied."))?;
        let previous = current.path.clone();
        let files = resolve(
            c,
            i,
            VecDeque::from([(project.clone(), candidate, "mod".into())]),
            map,
            stage,
            "",
        )?;
        c.download("Verifying dependency changes", files)?;
        let stale = safe(stage, &previous)?;
        if stale.is_file() && !map.values().any(|e| e.path == previous) {
            fs::remove_file(stale)?;
        }
    }
    bail!("The dependency choices did not settle. No changes applied.")
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn alternate_current_allows_emotecraft_on_base_26_3() -> Result<()> {
        let mut game = Instance {
            version: "26.3".into(),
            loader: "Fabric".into(),
            loader_version: "0.20.1".into(),
            ..Default::default()
        };
        let mut mods = Mods::new();
        let dir = tempfile::tempdir()?;
        for (file, meta) in [
            (
                "alternate-current-mc26.3-1.9.0.jar",
                json!({
                    "id": "alternate-current", "version": "1.9.0",
                    "depends": {"minecraft": "26.3.x"}
                }),
            ),
            (
                "emotecraft.jar",
                json!({
                    "id": "emotecraft", "version": "3.6.0-b.build.182",
                    "depends": {"minecraft": ">=26.1", "fabricloader": ">=0.19.5"}
                }),
            ),
        ] {
            let path = dir.path().join(file);
            let mut archive = zip::ZipWriter::new(fs::File::create(&path)?);
            archive.start_file("fabric.mod.json", zip::write::SimpleFileOptions::default())?;
            serde_json::to_writer(&mut archive, &meta)?;
            archive.finish()?;
            add(&mut mods, None, file, &path)?;
        }
        assert!(problem(&mods, &game)?.is_none());
        game.version = "26.4".into();
        let error = problem(&mods, &game).unwrap_err().to_string();
        assert!(error.contains("alternate-current") && error.contains("26.3.x"));
        game.version = "26.3".into();
        mods.get_mut("emotecraft").unwrap().meta["breaks"] = json!({"minecraft":"26.3.*"});
        assert!(problem(&mods, &game)
            .unwrap_err()
            .to_string()
            .contains("conflicts with"));
        Ok(())
    }

    #[test]
    fn verifies_addons_version_ranges_and_breaks_for_any_mod() -> Result<()> {
        let mut mods = Mods::new();
        let game = Instance {
            version: "1.21.11".into(),
            loader: "Fabric".into(),
            ..Default::default()
        };
        mods.insert(
            "library".into(),
            Mod {
                project: None,
                file: "lib.jar".into(),
                meta: json!({"version":"1.4.0"}),
            },
        );
        mods.insert("addon".into(),Mod{project:None,file:"addon.jar".into(),meta:json!({
        "version":"3.1","depends":{"library":">=1.5 <2.0","minecraft":"1.21.x"},"breaks":{"library":"1.6.1"}
    })});
        assert_eq!(problem(&mods, &game)?.unwrap().0, "library");
        assert!(violation(&mods, "library", "1.6.1", true).is_some());
        assert!(violation(&mods, "library", "1.6.2", true).is_none());
        mods.get_mut("library").unwrap().meta["version"] = json!("1.6.2");
        assert!(problem(&mods, &game)?.is_none());
        assert!(problem(
            &mods,
            &Instance {
                version: "1.20.4".into(),
                ..game
            }
        )
        .is_err());
        Ok(())
    }
}
