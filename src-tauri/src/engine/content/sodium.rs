//! A Modrinth release pin can be narrower than Iris's Fabric requirement,
//! while Sodium Extra may require an exact version only inside its JAR.
//! Check the enabled files in staging before committing an install or sync.
use super::*;

pub(super) const SODIUM: &str = "AANobbMI";
pub(super) const IRIS: &str = "YL57xq9U";

pub(super) fn manifest(path: &Path) -> Result<Option<Value>> {
    let mut jar = zip::ZipArchive::new(fs::File::open(path)?)?;
    let file = match jar.by_name("fabric.mod.json") {
        Ok(file) => file,
        Err(zip::result::ZipError::FileNotFound) => return Ok(None),
        Err(error) => return Err(error.into()),
    };
    let bytes = net::data(file, 1 << 20)?;
    Ok(Some(serde_json::from_slice(&bytes)?))
}

// Only infer alternative versions from understood Fabric predicates.
// Unsupported expressions cannot authorize a replacement.
fn components(text: &str) -> Option<[u32; 3]> {
    let mut parts = text.split('.');
    let mut result = [0; 3];
    for slot in &mut result {
        let Some(part) = parts.next() else { break };
        *slot = part.parse().ok()?;
    }
    parts.next().is_none().then_some(result)
}

// Fabric X-ranges compare numeric components. Omitted components count as
// zero, so 26.3.x includes 26.3 itself, but never 26.30 or 26.4.
fn accepts_wildcard(range: &str, version: &str) -> Option<bool> {
    let mut prefix = range;
    while let Some((rest, "x" | "X" | "*")) = prefix.rsplit_once('.') {
        prefix = rest;
    }
    let number = |s: &str| s.parse::<i32>().ok().filter(|&n| n >= 0);
    let core = version.split('+').next()?;
    let core = if let Some((core, pre)) = core.split_once('-') {
        if !pre.is_empty()
            && pre.split('.').any(|part| {
                part.is_empty() || !part.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-')
            })
        {
            return Some(false);
        }
        core
    } else {
        core
    };
    let mut actual = core.split('.');
    let mut matches = true;
    for component in prefix.split('.') {
        let expected = number(component)?;
        matches &= number(actual.next().unwrap_or("0")) == Some(expected);
    }
    Some(matches && actual.all(|part| number(part).is_some()))
}

fn accepts_atom(atom: &str, version: &str) -> Option<bool> {
    if matches!(atom, "*" | "x" | "X") {
        return Some(true);
    }
    let op = [">=", "<=", ">", "<", "=", "^", "~"]
        .into_iter()
        .find(|op| atom.starts_with(op))
        .unwrap_or("");
    let rhs = &atom[op.len()..];
    if rhs == version {
        return Some(!matches!(op, ">" | "<"));
    }
    if op.is_empty() || op == "=" {
        if matches!(rhs.rsplit_once('.'), Some((_, "x" | "X" | "*"))) {
            return accepts_wildcard(rhs, version);
        }
        let start = rhs.as_bytes().first()?;
        if !start.is_ascii_digit() {
            return None;
        }
        if rhs.contains('+') || rhs.contains('-') {
            return Some(false);
        }
        let current = version.split('+').next()?;
        if let (Some(actual), Some(expected)) = (components(current), components(rhs)) {
            return Some(actual == expected);
        }
        return Some(current == rhs);
    }
    let current = components(version.split('+').next()?)?;
    let lower = rhs.split('+').next()?;
    let bound = components(lower.strip_suffix('-').unwrap_or(lower))?;
    Some(match op {
        "^" => current >= bound && current[0] == bound[0],
        "~" => current >= bound && current[..2] == bound[..2],
        ">=" => current >= bound,
        "<=" => current < bound || (current == bound && !lower.ends_with('-')),
        ">" => current > bound || (current == bound && lower.ends_with('-')),
        "<" => current < bound,
        _ => return None,
    })
}

pub(super) fn accepts(rule: &Value, version: &str) -> Option<bool> {
    if let Some(list) = rule.as_array() {
        let mut result = Some(false);
        for entry in list {
            match accepts(entry, version) {
                Some(true) => return Some(true),
                None => result = None,
                _ => {}
            }
        }
        return result;
    }
    let mut terms = rule.as_str()?.split_whitespace().peekable();
    terms.peek()?;
    let mut result = Some(true);
    for term in terms {
        match accepts_atom(term, version) {
            Some(false) => return Some(false),
            None => result = None,
            _ => {}
        }
    }
    result
}

struct Rule {
    file: String,
    predicate: Value,
    conflict: bool,
}
impl Rule {
    fn permits(&self, version: &str) -> Option<bool> {
        accepts(&self.predicate, version).map(|b| b != self.conflict)
    }
}

pub(super) fn installed(dir: &Path, stage: &Path, entry: &Entry) -> Result<PathBuf> {
    let path = safe(stage, &entry.path)?;
    if path.is_file() {
        Ok(path)
    } else {
        safe(dir, &entry.path)
    }
}

fn requirements(dir: &Path, stage: &Path, map: &Index) -> Result<Vec<Rule>> {
    let mut rules = Vec::new();
    for e in map
        .values()
        .filter(|e| e.kind == "mod" && e.project != SODIUM && e.path.ends_with(".jar"))
    {
        let file = installed(dir, stage, e)?;
        let meta = manifest(&file)
            .with_context(|| format!("Cannot inspect Fabric metadata in {}", e.path))?;
        let Some(m) = meta else {
            continue;
        };
        for (field, conflict) in [("depends", false), ("breaks", true)] {
            let predicate = &m[field]["sodium"];
            if !predicate.is_null() {
                rules.push(Rule {
                    file: e.path.clone(),
                    predicate: predicate.clone(),
                    conflict,
                });
            }
        }
    }
    Ok(rules)
}

fn sodium_version(path: &Path) -> Result<String> {
    let m = manifest(path)?.context("Sodium is missing its Fabric metadata")?;
    ensure!(m["id"] == "sodium", "Unexpected mod in the Sodium file");
    Ok(string(&m, "version")?.into())
}

fn choose<'a>(
    versions: &'a Value,
    rules: &[Rule],
    target: &Instance,
) -> Option<(&'a str, &'a str)> {
    items(versions)
        .iter()
        .filter_map(|v| {
            if v["project_id"] != SODIUM
                || !ids(&v["game_versions"]).any(|g| g == target.version)
                || !ids(&v["loaders"]).any(|l| l == "fabric")
            {
                return None;
            }
            let name = string(primary(v).ok()?, "filename").ok()?;
            let ver = name.strip_prefix("sodium-fabric-")?.strip_suffix(".jar")?;
            if !rules.iter().all(|rule| rule.permits(ver) == Some(true)) {
                return None;
            }
            Some((string(v, "id").ok()?, ver, v["version_type"] != "release"))
        })
        .min_by_key(|c| c.2)
        .map(|(id, ver, _)| (id, ver))
}

pub(super) fn reconcile(
    c: &Context,
    i: &Instance,
    dir: &Path,
    stage: &Path,
    map: &mut Index,
    explicit: bool,
) -> Result<()> {
    c.job.check()?;
    reconcile_with(
        i,
        dir,
        stage,
        map,
        explicit,
        || matching(c, i, SODIUM, "mod"),
        |id, map| {
            c.job.check()?;
            let files = resolve(
                c,
                i,
                VecDeque::from([(SODIUM.into(), id.into(), "mod".into())]),
                map,
                stage,
                "",
            )?;
            c.download("Matching Sodium to enabled mods", files)
        },
    )
}

fn reconcile_with(
    i: &Instance,
    dir: &Path,
    stage: &Path,
    map: &mut Index,
    explicit: bool,
    releases: impl FnOnce() -> Result<Value>,
    replace: impl FnOnce(&str, &mut Index) -> Result<()>,
) -> Result<()> {
    if i.loader != "Fabric" {
        return Ok(());
    }
    let Some(current) = map.get(SODIUM).filter(|e| e.path.ends_with(".jar")) else {
        return Ok(());
    };
    let version = sodium_version(&installed(dir, stage, current)?)?;
    let rules = requirements(dir, stage, map)?;
    let Some(blocker) = rules.iter().find(|r| r.permits(&version) == Some(false)) else {
        return Ok(());
    };
    let why = format!(
        "{} {} Sodium {}. Selected Sodium is {version}.",
        blocker.file,
        if blocker.conflict {
            "conflicts with"
        } else {
            "requires"
        },
        blocker.predicate
    );
    ensure!(
        !current.locked,
        "{why} Unlock Sodium in Content and choose Sync mods."
    );
    ensure!(
        !explicit,
        "{why} Choose a compatible build or use Sync mods."
    );
    let original = current.path.clone();
    let versions = releases()?;
    let (id,expected)=choose(&versions,&rules,i)
        .with_context(||format!("{why} No single verified build matches the enabled mods. Check their versions and locks."))?;
    replace(id, map)?;
    let entry = map
        .get(SODIUM)
        .context("Sodium metadata changed during sync")?;
    ensure!(
        entry.version == id,
        "Unexpected Sodium release. Retry the sync."
    );
    let actual = sodium_version(&safe(stage, &entry.path)?)?;
    ensure!(
        actual == expected
            && requirements(dir, stage, map)?
                .iter()
                .all(|r| r.permits(&actual) == Some(true)),
        "{why} Replacement failed its Fabric compatibility check."
    );
    if original != entry.path {
        let stale = safe(stage, &original)?;
        if stale.exists() {
            fs::remove_file(stale)?;
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    fn fixture() -> Value {
        let files=["0.9.5","0.9.4","0.9.3"].into_iter().map(|v|json!({
            "id":format!("build-{v}"),"project_id":SODIUM,"game_versions":["26.3"],"loaders":["fabric"],
            "version_type":"release","files":[{"filename":format!("sodium-fabric-{v}+mc26.3.jar")}]
        })).collect::<Vec<_>>();
        json!(files)
    }
    fn rule(predicate: Value) -> Rule {
        Rule {
            file: "extra.jar".into(),
            predicate,
            conflict: false,
        }
    }
    fn game() -> Instance {
        Instance {
            version: "26.3".into(),
            loader: "Fabric".into(),
            ..Default::default()
        }
    }
    #[test]
    fn understands_common_fabric_ranges_without_guessing_snapshots() {
        assert_eq!(accepts(&json!("~1.21.3"), "1.21.11"), Some(true));
        assert_eq!(accepts(&json!("~1.21.3"), "1.22.0"), Some(false));
        assert_eq!(accepts(&json!("^0.14.0"), "0.18.3"), Some(true));
        assert_eq!(accepts(&json!("^1.2.3"), "2.0"), Some(false));
        assert_eq!(accepts(&json!("1.21.X"), "1.21.11"), Some(true));
        assert_eq!(accepts(&json!("26.3"), "26.3.0"), Some(true));
        assert_eq!(accepts(&json!("^1.21.3"), "25w12a"), None);
    }

    #[test]
    fn fabric_wildcards_accept_base_versions_and_respect_component_boundaries() {
        for rule in ["26.3.x", "26.3.X", "26.3.*", "=26.3.x", "26.3.x.*"] {
            let rule = json!(rule);
            for version in [
                "26.3",
                "26.3.0",
                "26.3.12",
                "26.3.2.4",
                "26.03",
                "26.3-rc.1",
                "26.3+build.2",
            ] {
                assert_eq!(accepts(&rule, version), Some(true), "{rule} vs {version}");
            }
            for version in ["26", "26.2.9", "26.4", "26.30.1", "27.3", "26.3.bad"] {
                assert_eq!(accepts(&rule, version), Some(false), "{rule} vs {version}");
            }
        }
        assert_eq!(accepts(&json!("26.x"), "26"), Some(true));
        assert_eq!(accepts(&json!("26.0.x"), "26"), Some(true));
        assert_eq!(accepts(&json!("1.21.x"), "1.21"), Some(true));
        assert_eq!(accepts(&json!(["26.3.x", "26.4.x"]), "26.4"), Some(true));
        assert_eq!(accepts(&json!("26.3.x >=26.3.1"), "26.3"), Some(false));
        assert_eq!(accepts(&json!("26.x.3.*"), "26.3"), None);
        assert_eq!(accepts(&json!("beta.x"), "26.3"), None);
    }
    #[test]
    fn exact_sodium_extra_requirement_and_iris_minimum_are_both_enforced() {
        let set = fixture();
        let rules = [rule(json!("0.9.4+mc26.3")), rule(json!([">=0.9.3-"]))];
        assert_eq!(rules[0].permits("0.9.3+mc26.3"), Some(false));
        assert_eq!(
            choose(&set, &rules, &game()),
            Some(("build-0.9.4", "0.9.4+mc26.3"))
        );
        assert_eq!(
            choose(&set, &[rule(json!("0.9.3+mc26.3"))], &game()),
            Some(("build-0.9.3", "0.9.3+mc26.3"))
        );
    }
    #[test]
    fn conflicts_and_unrecognized_constraints_cannot_authorize_a_swap() {
        let set = fixture();
        for requirement in [
            json!("0.9.3+mc26.3"),
            json!("not-a-predicate"),
            json!([">=0.9.5"]),
        ] {
            assert!(choose(
                &set,
                &[rule(json!("0.9.4+mc26.3")), rule(requirement)],
                &game()
            )
            .is_none());
        }
        assert_eq!(accepts(&json!(["0.8.x"]), "0.8.15+mc1.21.11"), Some(true));
        assert_eq!(
            accepts(&json!(">=0.9.3- <0.9.5"), "0.9.4+mc26.3"),
            Some(true)
        );
        assert_eq!(
            accepts(&json!("0.9.4+mc26.3"), "0.9.4-beta.1+mc26.3"),
            Some(false)
        );
    }
    #[test]
    fn only_enabled_jars_constrain_the_selected_sodium_version() -> Result<()> {
        use std::io::Write;
        let dir = tempfile::tempdir()?;
        let stage = tempfile::tempdir()?;
        directory(stage.path().join("mods"))?;
        let mut jar = zip::ZipWriter::new(fs::File::create(stage.path().join("mods/extra.jar"))?);
        jar.start_file("fabric.mod.json", zip::write::SimpleFileOptions::default())?;
        jar.write_all(br#"{"id":"sodium-extra","depends":{"sodium":"0.9.4+mc26.3"}}"#)?;
        jar.finish()?;
        let mut map = Index::from([(
            "extra".into(),
            Entry {
                kind: "mod".into(),
                project: "extra".into(),
                path: "mods/extra.jar".into(),
                ..Default::default()
            },
        )]);
        let rules = requirements(dir.path(), stage.path(), &map)?;
        assert_eq!(
            choose(&fixture(), &rules, &game()).unwrap().1,
            "0.9.4+mc26.3"
        );
        map.get_mut("extra").unwrap().path.push_str(".disabled");
        assert!(requirements(dir.path(), stage.path(), &map)?.is_empty());
        Ok(())
    }

    fn jar(stage: &Path, name: &str, meta: Value) -> Result<()> {
        use std::io::Write;
        let mut archive = zip::ZipWriter::new(fs::File::create(safe(stage, name)?)?);
        archive.start_file("fabric.mod.json", zip::write::SimpleFileOptions::default())?;
        archive.write_all(&serde_json::to_vec(&meta)?)?;
        archive.finish()?;
        Ok(())
    }

    #[test]
    fn staged_repair_rechecks_the_real_jar_and_respects_locks() -> Result<()> {
        let tmp = tempfile::tempdir()?;
        let dir = directory(tmp.path().join("live"))?;
        let stage = directory(tmp.path().join("staging"))?;
        directory(dir.join("mods"))?;
        directory(stage.join("mods"))?;
        let mut map = Index::new();
        for (id, path, meta) in [
            (
                SODIUM,
                "mods/old.jar",
                json!({"id":"sodium","version":"0.9.3+mc26.3"}),
            ),
            (
                IRIS,
                "mods/iris.jar",
                json!({"id":"iris","depends":{"sodium":[">=0.9.3-"]}}),
            ),
            (
                "PtjYWJkn",
                "mods/extra.jar",
                json!({"id":"sodium-extra","depends":{"sodium":"0.9.4+mc26.3"}}),
            ),
        ] {
            jar(&stage, path, meta)?;
            map.insert(
                id.to_owned(),
                Entry {
                    project: id.into(),
                    path: path.into(),
                    kind: "mod".into(),
                    ..Default::default()
                },
            );
        }
        let replace = |id: &str, map: &mut Index| {
            assert_eq!(id, "build-0.9.4");
            let e = map.get_mut(SODIUM).unwrap();
            e.path = "mods/new.jar".into();
            e.version = id.into();
            Ok(())
        };
        for (locked, explicit) in [(true, false), (false, true)] {
            map.get_mut(SODIUM).unwrap().locked = locked;
            let err = reconcile_with(
                &game(),
                &dir,
                &stage,
                &mut map,
                explicit,
                || panic!("must not fetch"),
                replace,
            )
            .unwrap_err();
            assert!(err.to_string().contains("mods/extra.jar"));
        }
        jar(
            &stage,
            "mods/new.jar",
            json!({"id":"sodium","version":"0.9.5+mc26.3"}),
        )?;
        assert!(reconcile_with(
            &game(),
            &dir,
            &stage,
            &mut map.clone(),
            false,
            || Ok(fixture()),
            replace
        )
        .is_err());
        assert!(stage.join("mods/old.jar").exists());
        jar(
            &stage,
            "mods/new.jar",
            json!({"id":"sodium","version":"0.9.4+mc26.3"}),
        )?;
        reconcile_with(
            &game(),
            &dir,
            &stage,
            &mut map,
            false,
            || Ok(fixture()),
            replace,
        )?;
        assert!(!stage.join("mods/old.jar").exists());
        assert_eq!(map[SODIUM].version, "build-0.9.4");
        assert!(fs::read_dir(dir.join("mods"))?.next().is_none());
        Ok(())
    }
}
