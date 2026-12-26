//! A version change re-resolves the whole mod graph, in either direction.
//! Only the final, verified plan may touch the instance or its database row.
use super::*;

type Hashes = BTreeMap<String, String>;

fn hashes(dir: &Path) -> Result<Hashes> {
    let mut files = Hashes::new();
    for file in fs::read_dir(safe(dir, "mods")?)? {
        let file = file?;
        let path = format!(
            "mods/{}",
            file.file_name()
                .into_string()
                .map_err(|_| anyhow!("Invalid mod filename"))?
        );
        let lower = path.to_ascii_lowercase();
        let base = lower.strip_suffix(".disabled").unwrap_or(&lower);
        if !base.ends_with(".jar") && !base.ends_with(".zip") {
            continue;
        }
        ensure!(
            file.file_type()?.is_file(),
            "Expected a regular file at {path}"
        );
        let digest = net::digest(&safe(dir, &path)?, 128)?;
        files.insert(path, digest);
    }
    Ok(files)
}

fn identify(
    files: &Hashes,
    tracked: &Index,
    lookup: impl Fn(&[&str]) -> Result<Value>,
) -> Result<Index> {
    let mut roots = Index::new();
    let mut unknown = Vec::new();
    for (project, entry) in tracked.iter().filter(|(_, e)| e.path.starts_with("mods/")) {
        ensure!(
            entry.project == *project && entry.kind == "mod",
            "Invalid project for {}",
            entry.path
        );
        ensure!(
            files
                .get(&entry.path)
                .is_some_and(|h| h.eq_ignore_ascii_case(&entry.hash)),
            "{} was removed or changed outside Morn. Restore the original file before syncing.",
            entry.path
        );
        roots.insert(project.clone(), entry.clone());
    }
    for (path, hash) in files {
        if !roots.values().any(|e| e.path == *path) {
            unknown.push((path, hash));
        }
    }
    for group in unknown.chunks(100) {
        let batch = group.iter().map(|(_, h)| h.as_str()).collect::<Vec<_>>();
        let found = lookup(&batch)?;
        for &(path, hash) in group {
            let v = &found[hash.as_str()];
            ensure!(items(&v["files"]).iter().any(|f| f["hashes"]["sha512"] == *hash),
                "Modrinth could not identify {path}. Move it out of mods or replace it with a recognized build and retry.");
            let project = identifier(string(v, "project_id")?)?.to_owned();
            ensure!(
                !roots.contains_key(&project),
                "Duplicate mod at {path}. Keep one copy."
            );
            roots.insert(
                project.clone(),
                Entry {
                    project,
                    version: identifier(string(v, "id")?)?.to_owned(),
                    path: path.clone(),
                    kind: "mod".into(),
                    hash: hash.clone(),
                    ..Default::default()
                },
            );
        }
    }
    ensure!(
        roots.len() == files.len(),
        "Multiple projects point to the same mod file"
    );
    Ok(roots)
}

fn pin(pins: &mut BTreeMap<String, String>, project: &str, version: &str) -> Result<()> {
    let chosen = pins
        .entry(project.to_owned())
        .or_insert_with(|| version.to_owned());
    ensure!(
        chosen == version,
        "Conflicting required versions of {project}. Check mod locks and dependencies."
    );
    Ok(())
}

// Pins can be discovered after their project. Recompute from the roots until
// both dependencies and pins agree, dropping dependencies of discarded builds.
pub(super) fn plan(
    target: &Instance,
    roots: &Index,
    mut fetch: impl FnMut(&str, &str) -> Result<Value>,
    project_of: impl Fn(&str) -> Result<String>,
) -> Result<Index> {
    let mut locks = BTreeMap::new();
    for entry in roots.values().filter(|e| e.locked) {
        pin(&mut locks, &entry.project, &entry.version)?;
    }
    let mut pins = locks.clone();
    let mut cache = BTreeMap::new();
    let loaders = compatible(target, "mod");
    for _ in 0..32 {
        let mut required = locks.clone();
        let mut queue: VecDeque<_> = roots.keys().cloned().collect();
        let mut next = Index::new();
        while let Some(id) = queue.pop_front() {
            if next.contains_key(&id) {
                continue;
            }
            ensure!(next.len() < 1000, "Too many mods or dependencies to sync");
            let old = roots.get(&id);
            let label = old.map_or(id.as_str(), |e| e.path.as_str());
            let disabled = old.is_some_and(|e| e.path.ends_with(".disabled"));
            let locked = locks.contains_key(&id);
            let wanted = required
                .get(&id)
                .or_else(|| pins.get(&id))
                .cloned()
                .unwrap_or_default();
            let key = (id.clone(), wanted.clone());
            if let std::collections::btree_map::Entry::Vacant(slot) = cache.entry(key.clone()) {
                let v = fetch(&id, &wanted).with_context(|| {
                    let hint = if locked {
                        ". Unlock this mod in Content to allow another build"
                    } else {
                        ""
                    };
                    if let Some(parent) = next
                        .values()
                        .find(|e| !e.path.ends_with(".disabled") && e.requires.contains(&id))
                    {
                        return format!("Cannot sync a dependency of {}{hint}", parent.path);
                    }
                    format!(
                        "Cannot sync {label} for {} {}{hint}",
                        target.loader, target.version
                    )
                })?;
                slot.insert(v);
            }
            let v = &cache[&key];
            let version = identifier(string(v, "id")?)?.to_owned();
            ensure!(
                v["project_id"] == id
                    && (wanted.is_empty() || wanted == version)
                    && ids(&v["game_versions"]).any(|mc| mc == target.version)
                    && ids(&v["loaders"]).any(|loader| loaders.iter().any(|s| s == loader)),
                "No compatible build of {label} for {} {}. Check version locks.",
                target.loader,
                target.version
            );
            let f = primary(v)?;
            let name = leaf(string(f, "filename")?)?;
            let path = format!("mods/{name}{}", if disabled { ".disabled" } else { "" });
            validate_path(&path)?;
            ensure!(
                name.ends_with(".jar") || name.ends_with(".zip"),
                "Invalid mod filename {name}"
            );
            let url = string(f, "url")?;
            let hash = string(&f["hashes"], "sha512")?.to_ascii_lowercase();
            ensure!(
                url.starts_with("https://cdn.modrinth.com/")
                    && hash.len() == 128
                    && hash.bytes().all(|b| b.is_ascii_hexdigit()),
                "Invalid download metadata for {name}"
            );
            let mut entry = Entry {
                project: id.clone(),
                version,
                number: v["version_number"].as_str().unwrap_or_default().into(),
                path,
                kind: "mod".into(),
                url: url.into(),
                hash,
                locked,
                ..Default::default()
            };
            for dep in items(&v["dependencies"]) {
                let needs = dep["dependency_type"] == "required";
                if !needs && dep["dependency_type"] != "incompatible" {
                    continue;
                }
                let build = dep["version_id"].as_str().unwrap_or_default();
                let project = match dep["project_id"].as_str() {
                    Some(p) => identifier(p)?.to_owned(),
                    None if !build.is_empty() => project_of(identifier(build)?)?,
                    _ => bail!("{name} lists an external dependency that Morn cannot verify"),
                };
                if needs {
                    entry.requires.push(project.clone());
                    // Iris may advertise a recommended Sodium release while
                    // allowing several builds in the shipped Fabric manifest.
                    // Respect exact requirements from other dependents first.
                    let recommendation = target.loader == "Fabric"
                        && id == sodium::IRIS
                        && project == sodium::SODIUM;
                    if !build.is_empty() && !recommendation {
                        let build = identifier(build)?;
                        entry.pins.insert(project.clone(), build.to_owned());
                        if !disabled {
                            pin(&mut required, &project, build)?;
                        }
                    }
                    if !disabled {
                        queue.push_back(project);
                    }
                } else if !build.is_empty() {
                    entry
                        .excluded_versions
                        .entry(project)
                        .or_default()
                        .push(identifier(build)?.to_owned());
                } else {
                    entry.excludes.push(project);
                }
            }
            next.insert(id, entry);
        }
        if required != pins {
            pins = required;
            continue;
        }
        let mut names = HashSet::new();
        for e in next.values() {
            ensure!(
                names.insert(e.path.trim_end_matches(".disabled").to_ascii_lowercase()),
                "Two projects use {}",
                e.path
            );
        }
        inspect(&next)?;
        return Ok(next);
    }
    bail!("The mod dependencies require incompatible versions. No files changed.")
}

#[derive(Serialize, Deserialize)]
struct SyncPoint {
    version: String,
    loader: String,
    build: String,
    before: Hashes,
    after: Hashes,
}

// All three directories are inside the launcher root. Moving the old files
// first avoids a second copy and allows exact restoration after a failed save.
fn swap(
    dir: &Path,
    stage: &Path,
    backup: &Path,
    before: &Hashes,
    after: &Hashes,
    save: impl FnOnce() -> Result<()>,
) -> Result<()> {
    let original = index(dir)?;
    let replacement = index(stage)?;
    ensure!(
        hashes(stage)? == *after,
        "A staged mod changed. Retry the sync."
    );
    ensure!(
        hashes(dir)? == *before,
        "Mods changed during sync. Refresh Content and retry."
    );
    directory(safe(backup, "mods")?)?;
    write(backup, &original)?;
    let mut moved = Vec::new();
    let mut installed = Vec::new();
    let change = (|| -> Result<()> {
        for rel in before.keys() {
            let src = safe(dir, rel)?;
            let dst = safe(backup, rel)?;
            ensure!(!dst.try_exists()?, "Backup destination already exists");
            fs::rename(&src, &dst)
                .with_context(|| format!("Close Minecraft and any program using {rel}"))?;
            moved.push((src, dst));
        }
        for rel in after.keys() {
            let src = safe(stage, rel)?;
            let dst = safe(dir, rel)?;
            ensure!(!dst.try_exists()?, "A file already exists at {rel}");
            fs::rename(&src, &dst)?;
            installed.push((src, dst));
        }
        write(dir, &replacement)?;
        save()
    })();
    if let Err(error) = change {
        let mut failed = false;
        for (src, dst) in installed.into_iter().rev().chain(moved.into_iter().rev()) {
            failed |= fs::rename(dst, src).is_err();
        }
        if write(dir, &original).is_err() || failed {
            bail!(
                "Restore incomplete. Keep the recovery files at {}. {error:#}",
                backup.display()
            );
        }
        return Err(error);
    }
    Ok(())
}

fn recovery_files(dir: &Path) -> bool {
    match fs::read_dir(dir.join("mods")) {
        Ok(mut files) => files.next().is_some(),
        Err(e) => e.kind() != std::io::ErrorKind::NotFound,
    }
}

pub(in crate::engine) fn sync(c: &Context, old: &Instance, target: &Instance) -> Result<()> {
    target.validate()?;
    let dir = c.dir(old)?;
    c.job.phase("Checking installed mods");
    let original = index(&dir)?;
    let before = hashes(&dir)?;
    if target.loader == "Vanilla" {
        ensure!(
            before.is_empty(),
            "Vanilla cannot load mods. Choose a mod loader or move the mods out first."
        );
    } else {
        let available = loaders::versions(c, &target.loader, &target.version)?;
        ensure!(
            ids(&available).any(|v| target.loader_version.is_empty() || v == target.loader_version),
            "No matching {} loader build for Minecraft {}",
            target.loader,
            target.version
        );
    }
    let roots = identify(&before, &original, |batch| {
        c.job.check()?;
        let response = net::checked(
            c.http()?
                .post(format!("{API}/version_files"))
                .json(&json!({"hashes":batch,"algorithm":"sha512"}))
                .timeout(Duration::from_secs(45))
                .send(),
        )?;
        Ok(serde_json::from_slice(&net::data(response, 32 << 20)?)?)
    })?;
    let mut count = 0;
    let mods = plan(
        target,
        &roots,
        |id, pin| {
            c.job.check()?;
            c.job.progress(
                "Matching mods",
                count,
                (roots.len() as u64).max(count + 1),
                None,
            );
            count += 1;
            release(c, target, id, pin, "mod")
        },
        |pin| {
            let v = c.json(&format!("{API}/version/{pin}"), 600)?;
            Ok(identifier(string(&v, "project_id")?)?.to_owned())
        },
    )?;
    let temp = tempfile::tempdir_in(&c.root)?;
    let stage = temp.path();
    directory(stage.join("mods"))?;
    let mut managed = original.clone();
    managed.retain(|_, e| !e.path.starts_with("mods/"));
    let mut downloads = Vec::new();
    for (id, e) in mods {
        c.job.check()?;
        ensure!(
            !managed.contains_key(&id),
            "Project {id} is installed as another content type"
        );
        let path = safe(stage, &e.path)?;
        if let Some(source) = roots
            .get(&id)
            .filter(|s| s.hash.eq_ignore_ascii_case(&e.hash))
        {
            let local = safe(&dir, &source.path)?;
            fs::copy(local, &path)?;
        } else {
            downloads.push(FileSpec::new(&e.url, path, &e.hash, 0)?);
        }
        managed.insert(id, e);
    }
    inspect(&managed)?;
    if !downloads.is_empty() {
        c.download("Verifying compatible mods", downloads)?;
    }
    sodium::reconcile(c, target, &dir, stage, &mut managed, false)?;
    fabric::reconcile(c, target, &dir, stage, &mut managed, None, true)?;
    let after = managed
        .values()
        .filter(|e| e.kind == "mod")
        .map(|e| (e.path.clone(), e.hash.clone()))
        .collect();
    write(stage, &managed)?;
    c.job.phase("Applying mod versions");
    c.job.check()?;
    ensure!(
        index(&dir)? == original,
        "Content changed. Retry the version change."
    );
    let point = SyncPoint {
        version: old.version.clone(),
        loader: old.loader.clone(),
        build: old.loader_version.clone(),
        before,
        after,
    };
    let parent = directory(safe(&c.root, "rollback")?)?;
    let rollback = safe(&parent, &old.id)?;
    let previous = tempfile::tempdir_in(&parent)?;
    let prior = previous.path().join("previous");
    let fresh = directory(previous.path().join("fresh"))?;
    fs::write(fresh.join("sync.json"), serde_json::to_vec(&point)?)?;
    if rollback.try_exists()? {
        fs::rename(&rollback, &prior)?;
    }
    let result = (|| {
        fs::rename(fresh, &rollback)?;
        swap(&dir, stage, &rollback, &point.before, &point.after, || {
            c.job.check()?;
            c.save(target)
        })
    })();
    if result.is_err() {
        if recovery_files(&rollback) {
            let _ = previous.keep();
            return result;
        }
        if rollback.exists() {
            fs::remove_dir_all(&rollback)?;
        }
        if prior.exists() {
            fs::rename(prior, &rollback)?;
        }
    }
    result
}

pub(super) fn undo(c: &Context, current: &Instance, rollback: &Path) -> Result<()> {
    let point: SyncPoint = read_metadata(&safe(rollback, "sync.json")?)?;
    let dir = c.dir(current)?;
    let mut old = current.clone();
    old.version = point.version;
    old.loader = point.loader;
    old.loader_version = point.build;
    old.validate()?;
    let tmp = tempfile::tempdir_in(&c.root)?;
    c.job.check()?;
    if let Err(e) = swap(
        &dir,
        rollback,
        tmp.path(),
        &point.after,
        &point.before,
        || c.save(&old),
    ) {
        if recovery_files(tmp.path()) {
            let _ = tmp.keep();
        }
        return Err(e);
    }
    fs::remove_dir_all(rollback)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn game(mc: &str) -> Instance {
        Instance {
            version: mc.into(),
            loader: "Fabric".into(),
            ..Default::default()
        }
    }
    fn root(id: &str, version: &str) -> Entry {
        Entry {
            project: id.into(),
            version: version.into(),
            kind: "mod".into(),
            path: format!("mods/{id}.jar"),
            ..Default::default()
        }
    }
    fn build(id: &str, version: &str, mc: &str) -> Value {
        let name = format!("{id}-{version}.jar");
        json!({"id":version,"project_id":id,"game_versions":[mc],"loaders":["fabric"],"version_type":"release",
            "files":[{"filename":name,"url":format!("https://cdn.modrinth.com/{name}"),"hashes":{"sha512":"a".repeat(128)}}]})
    }
    fn by_project(_: &str) -> Result<String> {
        bail!("Unexpected dependency lookup")
    }

    #[test]
    fn upgrades_and_downgrades_cover_disabled_mods_and_leave_them_disabled() {
        for (old, new) in [("1.20.1", "1.21.1"), ("1.21.1", "1.20.1")] {
            let mut off = root("b", old);
            off.path.push_str(".disabled");
            let roots = Index::from([("a".into(), root("a", old)), ("b".into(), off)]);
            let changed = plan(
                &game(new),
                &roots,
                |id, pin| {
                    assert!(pin.is_empty());
                    Ok(build(id, new, new))
                },
                by_project,
            )
            .unwrap();
            assert_eq!(changed.len(), 2);
            assert_eq!(changed["a"].version, new);
            assert_eq!(changed["b"].path, format!("mods/b-{new}.jar.disabled"));
        }
    }

    #[test]
    fn fails_closed_on_missing_release_wrong_game_loader_or_project() {
        let roots = Index::from([("a".into(), root("a", "first"))]);
        let mut wrong = build("a", "new", "1.21");
        wrong["loaders"] = json!(["forge"]);
        for candidate in [
            Value::Null,
            wrong,
            build("a", "new", "1.22"),
            build("other", "new", "1.21"),
        ] {
            assert!(plan(
                &game("1.21"),
                &roots,
                |_, _| Ok(candidate.clone()),
                by_project
            )
            .is_err());
        }
        let err = plan(
            &game("1.21"),
            &roots,
            |_, _| bail!("No matching version"),
            by_project,
        )
        .err()
        .unwrap();
        assert!(err.to_string().contains("mods/a.jar"));
    }

    #[test]
    fn missing_dependency_names_the_requesting_jar() {
        let roots = Index::from([("screen".into(), root("screen", "old"))]);
        let error = plan(
            &game("26.3"),
            &roots,
            |id, _| {
                if id == "missing" {
                    bail!("Example library has no matching release for Fabric 26.3");
                }
                let mut v = build(id, "new", "26.3");
                v["dependencies"] = json!([{"project_id":"missing","dependency_type":"required"}]);
                Ok(v)
            },
            by_project,
        )
        .err()
        .unwrap();
        let message = format!("{error:#}");
        assert!(message.contains("mods/screen-new.jar") && message.contains("Example library"));
    }

    #[test]
    fn exact_pins_override_earlier_choices_and_pull_transitive_dependencies() {
        let mut roots = Index::from([
            ("a".into(), root("a", "old")),
            ("b".into(), root("b", "old")),
        ]);
        let resolver = |id: &str, pin: &str| {
            let mut v = build(id, if pin.is_empty() { "latest" } else { pin }, "1.21");
            if id == "b" {
                v["dependencies"] =
                    json!([{"project_id":"a","version_id":"pinned","dependency_type":"required"}]);
            }
            if id == "a" {
                v["dependencies"] = json!([{"project_id":if pin.is_empty(){"discard"}else{"extra"},"dependency_type":"required"}]);
            }
            Ok(v)
        };
        let result = plan(&game("1.21"), &roots, resolver, by_project).unwrap();
        assert_eq!(result["a"].version, "pinned");
        assert!(result.contains_key("extra") && !result.contains_key("discard"));
        roots.get_mut("a").unwrap().locked = true;
        assert!(plan(&game("1.21"), &roots, resolver, by_project).is_err());
        let locked = plan(
            &game("1.21"),
            &roots,
            |id, pin| Ok(build(id, if pin.is_empty() { "new" } else { pin }, "1.21")),
            by_project,
        )
        .unwrap();
        assert!(locked["a"].locked && locked["a"].version == "old");
    }

    #[test]
    fn direct_install_replans_late_dependencies_and_respects_manual_choices() -> Result<()> {
        let mc = game("1.21");
        let direct =
            |selected: &str| VecDeque::from([("top".into(), selected.into(), "mod".into())]);
        let fetch = |id: &str, pin: &str| {
            let mut v = build(id, if pin.is_empty() { "latest" } else { pin }, "1.21");
            v["dependencies"] = match id {
                "top" => json!([
                    {"project_id":"lib","dependency_type":"required"},
                    {"project_id":"addon","dependency_type":"required"}
                ]),
                "lib" => {
                    json!([{"project_id":if pin=="older" {"needed"} else {"unused"},"dependency_type":"required"}])
                }
                "addon" => {
                    json!([{"project_id":"lib","version_id":"older","dependency_type":"required"}])
                }
                _ => json!([]),
            };
            Ok(v)
        };
        let mut installed = Index::from([("lib".into(), root("lib", "latest"))]);
        let result = add_mods(&mc, direct("choice"), &installed, fetch, by_project)?;
        assert_eq!(result["top"].version, "choice");
        assert!(!result["top"].locked);
        assert_eq!(result["lib"].version, "older");
        assert!(result.contains_key("needed") && !result.contains_key("unused"));
        assert_eq!(installed["lib"].version, "latest");
        installed.get_mut("lib").unwrap().locked = true;
        assert!(add_mods(&mc, direct(""), &installed, fetch, by_project).is_err());
        installed.get_mut("lib").unwrap().locked = false;
        installed.get_mut("lib").unwrap().path.push_str(".disabled");
        assert!(add_mods(&mc, direct(""), &installed, fetch, by_project).is_err());
        Ok(())
    }

    #[test]
    fn a_conflict_with_one_release_does_not_ban_the_entire_project() -> Result<()> {
        let roots = Index::from([
            ("a".into(), root("a", "old")),
            ("b".into(), root("b", "old")),
        ]);
        for ver in ["old", "new"] {
            let outcome = plan(
                &game("1.21"),
                &roots,
                |id, _| {
                    let mut v = build(id, ver, "1.21");
                    if id == "a" {
                        v["dependencies"] = json!([{"project_id":"b","version_id":"old","dependency_type":"incompatible"}]);
                    }
                    Ok(v)
                },
                by_project,
            );
            assert_eq!(outcome.is_ok(), ver == "new");
        }
        Ok(())
    }

    #[test]
    fn conflicts_disabled_requirements_and_duplicate_paths_stop_sync() {
        for kind in ["incompatible", "required", "collision"] {
            let mut b = root("b", "old");
            if kind == "required" {
                b.path.push_str(".disabled");
            }
            let roots = Index::from([("a".into(), root("a", "old")), ("b".into(), b)]);
            let p = plan(
                &game("1.21"),
                &roots,
                |id, _| {
                    let mut v = build(id, "new", "1.21");
                    if id == "a" {
                        v["dependencies"] = json!([{"dependency_type":kind,"project_id":"b"}]);
                    }
                    if kind == "collision" {
                        v["files"][0]["filename"] = json!("same.jar");
                    }
                    Ok(v)
                },
                by_project,
            );
            assert!(p.is_err());
        }
    }

    #[test]
    fn local_files_must_match_a_returned_hash() {
        let mut files = Hashes::from([("mods/local.jar".into(), "a".repeat(128))]);
        let lookup = |batch: &[&str]| Ok(json!({(batch[0]):build("project","first","1.20")}));
        let roots = identify(&files, &Index::new(), lookup).unwrap();
        assert_eq!(roots["project"].path, "mods/local.jar");
        files.insert("mods/local.jar".into(), "b".repeat(128));
        assert!(identify(&files, &Index::new(), lookup).is_err());
        assert!(identify(&files, &roots, lookup).is_err());
    }

    #[test]
    fn swap_failure_restores_files_and_index_then_undo_reverses_a_successful_switch() -> Result<()>
    {
        let temp = tempfile::tempdir()?;
        let dir = temp.path().join("instance");
        let stage = temp.path().join("stage");
        let backup = temp.path().join("backup");
        directory(dir.join("mods"))?;
        directory(stage.join("mods"))?;
        directory(dir.join("saves/world"))?;
        fs::write(dir.join("mods/a.jar"), b"original")?;
        fs::write(dir.join("mods/custom.txt"), b"config")?;
        fs::write(dir.join("saves/world/level.dat"), b"save")?;
        fs::write(stage.join("mods/b.jar"), b"new")?;
        write(&dir, &Index::from([("a".into(), root("a", "first"))]))?;
        write(&stage, &Index::from([("b".into(), root("b", "second"))]))?;
        let old = hashes(&dir)?;
        let new = hashes(&stage)?;
        assert!(swap(&dir, &stage, &backup, &old, &new, || bail!(
            "database failed"
        ))
        .is_err());
        assert_eq!(hashes(&dir)?, old);
        assert!(index(&dir)?.contains_key("a"));
        swap(&dir, &stage, &backup, &old, &new, || Ok(()))?;
        assert_eq!(hashes(&dir)?, new);
        assert!(index(&dir)?.contains_key("b"));
        fs::write(dir.join("mods/added.jar"), b"manual")?;
        assert!(swap(&dir, &backup, &stage, &new, &old, || Ok(())).is_err());
        fs::remove_file(dir.join("mods/added.jar"))?;
        swap(&dir, &backup, &stage, &new, &old, || Ok(()))?;
        assert_eq!(hashes(&dir)?, old);
        assert!(index(&dir)?.contains_key("a"));
        assert_eq!(fs::read(dir.join("mods/custom.txt"))?, b"config");
        assert_eq!(fs::read(dir.join("saves/world/level.dat"))?, b"save");
        Ok(())
    }
}
