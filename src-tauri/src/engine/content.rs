mod fabric;
pub(super) mod retarget;
mod sodium;
pub(super) fn fabric_manifest(path: &Path) -> Result<Option<Value>> {
    sodium::manifest(path)
}
use super::*;
use std::collections::{BTreeMap, HashSet, VecDeque};
const API: &str = "https://api.modrinth.com/v2";
fn ids(v: &Value) -> impl Iterator<Item = &str> {
    items(v).iter().filter_map(Value::as_str)
}
fn resolve_url(path: &str, pairs: &[(&str, &str)]) -> Result<String> {
    Ok(reqwest::Url::parse_with_params(&format!("{API}/{path}"), pairs)?.into())
}
pub fn discover(c: &Context, r: &Request) -> Result<Value> {
    let a = &r.args;
    if matches!(r.action, Action::Search) {
        let mut filters = vec![vec!["client_side!=unsupported".to_string()]];
        for (key, field) in [
            ("kind", "project_type"),
            ("loader", "categories"),
            ("version", "versions"),
            ("category", "categories"),
        ] {
            if let Some(v) = a[key].as_str().filter(|v| !v.is_empty()) {
                filters.push(vec![format!("{field}:{}", identifier(v)?)])
            }
        }
        let query = resolve_url(
            "search",
            &[
                ("query", a["query"].as_str().unwrap_or_default()),
                ("index", a["sort"].as_str().unwrap_or("relevance")),
                ("facets", &serde_json::to_string(&filters)?),
                ("limit", "18"),
                ("offset", &a["offset"].as_u64().unwrap_or(0).to_string()),
            ],
        )?;
        return c.json(&query, 120);
    }
    let project = identifier(string(a, "project")?)?;
    let mut p = c.json(&format!("{API}/project/{project}"), 600)?;
    let versions = if !r.id.is_empty() && p["project_type"] != "modpack" {
        matching(
            c,
            &c.instance(&r.id)?,
            string(&p, "id")?,
            string(&p, "project_type")?,
        )?
    } else {
        c.json(&format!("{API}/project/{project}/version"), 300)?
    };
    p["releases"] = if p["project_type"] == "modpack" {
        // Keep older pack releases selectable without sending every file list to the webview.
        json!(items(&versions)
            .iter()
            .filter(|v| items(&v["files"]).iter().any(is_pack))
            .map(|v| json!({
                "id":v["id"], "name":v["name"], "version_number":v["version_number"],
                "version_type":v["version_type"], "game_versions":v["game_versions"],
                "loaders":v["loaders"], "changelog":v["changelog"],
            }))
            .collect::<Vec<_>>())
    } else {
        json!(items(&versions)
            .iter()
            .map(|v| json!({
                "id":v["id"],"name":v["name"],"version_number":v["version_number"],
                "version_type":v["version_type"],"game_versions":v["game_versions"],
                "loaders":v["loaders"],"changelog":v["changelog"]
            }))
            .collect::<Vec<_>>())
    };
    Ok(p)
}
fn is_pack(file: &Value) -> bool {
    file["filename"]
        .as_str()
        .is_some_and(|name| name.to_ascii_lowercase().ends_with(".mrpack"))
}

fn pack_download(project: &Value, version: &Value, dest: PathBuf) -> Result<FileSpec> {
    let id = identifier(string(project, "id")?)?;
    let release = identifier(string(version, "id")?)?;
    ensure!(
        project["project_type"] == "modpack" && version["project_id"] == id,
        "Choose a release from the selected modpack"
    );
    let file = items(&version["files"])
        .iter()
        .filter(|f| is_pack(f))
        .max_by_key(|f| f["primary"] == true)
        .context("This release has no Modrinth pack")?;
    let url = string(file, "url")?;
    ensure!(
        url.starts_with(&format!(
            "https://cdn.modrinth.com/data/{id}/versions/{release}/"
        )),
        "Unexpected modpack download source"
    );
    let hash = string(&file["hashes"], "sha512")?;
    ensure!(hash.len() == 128, "Missing SHA-512 for this modpack");
    FileSpec::new(url, dest, hash, file["size"].as_u64().unwrap_or(0))
}

pub fn install_pack(c: &Context, args: &Value) -> Result<Value> {
    let project = identifier(string(args, "project")?)?;
    let release = identifier(string(args, "version")?)?;
    let p = c.json(&format!("{API}/project/{project}"), 600)?;
    let v = c.json(&format!("{API}/version/{release}"), 600)?;
    ensure!(
        p["id"] == project && v["id"] == release,
        "Modpack metadata changed. Refresh Discover."
    );
    let tmp = tempfile::tempdir_in(&c.root)?;
    let spec = pack_download(&p, &v, tmp.path().join("pack.mrpack"))?;
    let path = c.one(spec)?;
    packs::from_archive(c, &path)
}

fn compatible(i: &Instance, kind: &str) -> Vec<String> {
    match kind {
        "mod" => {
            let mut v = vec![i.loader.to_ascii_lowercase()];
            if i.loader == "Quilt" {
                v.push("fabric".into())
            }
            v
        }
        "datapack" => vec!["datapack".into()],
        "resourcepack" => vec!["minecraft".into()],
        _ => vec![],
    }
}
fn matching(c: &Context, i: &Instance, p: &str, kind: &str) -> Result<Value> {
    let project = identifier(p)?;
    let mut u = reqwest::Url::parse(&format!("{API}/project/{project}/version"))?;
    u.query_pairs_mut()
        .append_pair("game_versions", &json!([i.version]).to_string());
    let loaders = compatible(i, kind);
    if !loaders.is_empty() {
        u.query_pairs_mut()
            .append_pair("loaders", &json!(loaders).to_string());
    }
    let mut versions = c.json(u.as_str(), 180)?;
    let list = versions
        .as_array_mut()
        .context("Invalid Modrinth release list")?;
    list.retain(|v| eligible(v, i, project, kind, ""));
    list.sort_by(|a, b| {
        b["date_published"]
            .as_str()
            .cmp(&a["date_published"].as_str())
    });
    Ok(versions)
}

fn eligible(v: &Value, i: &Instance, project: &str, kind: &str, pin: &str) -> bool {
    let loaders = compatible(i, kind);
    v["project_id"] == project
        && v["id"]
            .as_str()
            .is_some_and(|id| !id.is_empty() && (pin.is_empty() || id == pin))
        && ids(&v["game_versions"]).any(|version| version == i.version)
        && (loaders.is_empty() || ids(&v["loaders"]).any(|l| loaders.iter().any(|m| m == l)))
        && primary(v)
            .ok()
            .and_then(|f| f["filename"].as_str())
            .is_some_and(|name| {
                if kind == "mod" {
                    name.ends_with(".jar") || name.ends_with(".zip")
                } else {
                    name.ends_with(".zip")
                }
            })
}
fn best(v: &Value) -> Result<&Value> {
    items(v)
        .iter()
        .find(|item| item["version_type"] == "release")
        .or_else(|| items(v).first())
        .context("No compatible release for this loader and game version")
}
fn primary(v: &Value) -> Result<&Value> {
    let files = items(&v["files"]);
    files
        .iter()
        .find(|f| f["primary"] == true)
        .or_else(|| files.first())
        .context("Version has no downloadable file")
}
#[derive(Default, Serialize, Deserialize, Clone, PartialEq)]
pub struct Entry {
    pub project: String,
    pub version: String,
    #[serde(default)]
    pub number: String,
    pub path: String,
    pub kind: String,
    pub url: String,
    pub hash: String,
    pub locked: bool,
    pub requires: Vec<String>,
    #[serde(default)]
    pub pins: BTreeMap<String, String>,
    pub excludes: Vec<String>,
    #[serde(default)]
    pub excluded_versions: BTreeMap<String, Vec<String>>,
}
type Index = BTreeMap<String, Entry>;
pub fn index(dir: &Path) -> Result<Index> {
    let path = dir.join(".morn-content.json");
    if !path.exists() {
        return Ok(Index::new());
    }
    let entries: Index = read_metadata(&path)?;
    for e in entries.values() {
        validate_path(&e.path)?;
        identifier(&e.project)?;
        identifier(&e.version)?;
    }
    Ok(entries)
}
pub fn write(dir: &Path, map: &Index) -> Result<()> {
    let f = tempfile::NamedTempFile::new_in(dir)?;
    serde_json::to_writer(f.as_file(), map)?;
    f.persist(dir.join(".morn-content.json"))?;
    Ok(())
}
fn validate_path(path: &str) -> Result<()> {
    let list: Vec<_> = path.split('/').collect();
    ensure!(
        matches!(
            list.as_slice(),
            ["mods" | "resourcepacks" | "shaderpacks", _] | ["saves", _, "datapacks", _]
        ),
        "Choose a managed mod or pack file"
    );
    for part in list {
        leaf(part)?;
    }
    let name = path.trim_end_matches(".disabled");
    ensure!(
        name.ends_with(".jar") || name.ends_with(".zip"),
        "Unsupported mod file"
    );
    Ok(())
}
fn inspect(map: &Index) -> Result<()> {
    for e in map.values().filter(|e| !e.path.ends_with(".disabled")) {
        for (id, versions) in &e.excluded_versions {
            if let Some(other) = map
                .get(id)
                .filter(|m| !m.path.ends_with(".disabled") && versions.contains(&m.version))
            {
                bail!("{} conflicts with this version of {}", e.path, other.path);
            }
        }
        for (id, pin) in &e.pins {
            ensure!(
                map.get(id).is_some_and(|other| other.version == *pin),
                "{} requires a different build of {id}. Sync mods or check version locks.",
                e.path
            );
        }
        for id in &e.excludes {
            if let Some(other) = map.get(id).filter(|m| !m.path.ends_with(".disabled")) {
                bail!("{} conflicts with {}", e.path, other.path)
            }
        }
        for id in &e.requires {
            ensure!(
                map.get(id).is_some_and(|m| !m.path.ends_with(".disabled")),
                "{} needs project {id}. Enable the dependency first.",
                e.path
            )
        }
    }
    Ok(())
}
pub fn scan(dir: &Path) -> Result<Vec<String>> {
    let mut folders = vec!["mods".into(), "resourcepacks".into(), "shaderpacks".into()];
    for world in fs::read_dir(dir.join("saves"))
        .into_iter()
        .flatten()
        .flatten()
    {
        if world.file_type()?.is_dir() {
            folders.push(format!(
                "saves/{}/datapacks",
                world.file_name().to_string_lossy()
            ))
        }
    }
    let mut all = vec![];
    for folder in folders {
        for file in fs::read_dir(safe(dir, &folder)?)
            .into_iter()
            .flatten()
            .flatten()
        {
            let path = format!("{folder}/{}", file.file_name().to_string_lossy());
            if file.file_type()?.is_file() && validate_path(&path).is_ok() {
                all.push(path)
            }
        }
    }
    all.sort();
    Ok(all)
}
// Refresh the working index without writing over a concurrent install. A mod
// removed outside Morn no longer owns a project, a lock or an update slot.
// A manual toggle keeps its project metadata. Other content keeps diagnostics.
fn installed_index(dir: &Path) -> Result<Index> {
    let mut current = Index::new();
    for (key, mut entry) in index(dir)? {
        if entry.kind == "mod" && !safe(dir, &entry.path)?.try_exists()? {
            let other = entry
                .path
                .strip_suffix(".disabled")
                .map(str::to_owned)
                .unwrap_or_else(|| format!("{}.disabled", entry.path));
            if !safe(dir, &other)?.try_exists()? {
                continue;
            }
            entry.path = other;
        }
        current.insert(key, entry);
    }
    Ok(current)
}

pub(super) fn metadata(c: &Context, dir: &Path, action: Action) -> Result<Value> {
    let map = installed_index(dir)?;
    match action {
        Action::InstalledMods => installed_mods(dir, &map),
        Action::ProjectIcons => project_icons(c, dir, &map),
        _ => bail!("Unknown metadata request"),
    }
}

// Discover only needs identity and version. Avoid hashing the entire mods folder
// on each visit and never count stale index entries as downloaded.
fn installed_mods(dir: &Path, map: &Index) -> Result<Value> {
    let mut found = BTreeMap::new();
    for entry in map.values().filter(|entry| entry.kind == "mod") {
        if safe(dir, &entry.path)?.is_file() {
            let status = json!({
                "version": entry.version,
                "disabled": entry.path.ends_with(".disabled"),
                "locked": entry.locked,
            });
            found.insert(&entry.project, status);
        }
    }
    Ok(json!(found))
}

// Icons are optional. Keep metadata requests separate from the local inventory,
// batch by project ID and allow the existing offline cache to serve each batch.
fn project_icons(c: &Context, dir: &Path, map: &Index) -> Result<Value> {
    let mut projects = Vec::new();
    for e in map.values() {
        if safe(dir, &e.path)?.is_file() {
            projects.push(e.project.as_str());
        }
    }
    projects.sort_unstable();
    projects.dedup();
    let mut icons = BTreeMap::new();
    for batch in projects.chunks(50) {
        let url = resolve_url("projects", &[("ids", &serde_json::to_string(batch)?)])?;
        let Ok(response) = c.json(&url, 86400) else {
            break;
        };
        for project in items(&response) {
            let Some(id) = project["id"].as_str() else {
                continue;
            };
            let Some(icon) = project["icon_url"].as_str() else {
                continue;
            };
            let trusted = icon.starts_with("https://cdn.modrinth.com/")
                || icon.starts_with("https://cdn-raw.modrinth.com/");
            if batch.contains(&id) && trusted {
                icons.insert(id.to_owned(), icon.to_owned());
            }
        }
    }
    Ok(json!(icons))
}

fn inventory(dir: &Path, map: &Index) -> Result<Value> {
    let paths = scan(dir)?;
    let mut list = vec![];
    let mut hashes = HashSet::new();
    let mut warnings = vec![];
    if let Err(e) = inspect(map) {
        warnings.push(e.to_string())
    }
    for p in paths {
        let entry = map.values().find(|e| e.path == p);
        let h = net::digest(&safe(dir, &p)?, 40)?;
        if !hashes.insert(h) {
            warnings.push(format!("Duplicate file · {p}"))
        }
        let number = entry
            .map(|e| e.number.clone())
            .filter(|s| !s.is_empty())
            .or_else(|| {
                if !p.trim_end_matches(".disabled").ends_with(".jar") {
                    return None;
                }
                sodium::manifest(&safe(dir, &p).ok()?)
                    .ok()
                    .flatten()?
                    .get("version")?
                    .as_str()
                    .map(str::to_owned)
            });
        list.push(json!({"path":p,"project":entry.map(|e|&e.project),"version":number,"locked":entry.is_some_and(|e|e.locked)}));
    }
    for e in map.values().filter(|e| e.kind != "mod") {
        if !safe(dir, &e.path)?.try_exists()? {
            warnings.push(format!("Missing file · {}", e.path))
        }
    }
    Ok(json!({"files":list,"warnings":warnings}))
}
// A universal release may list dependencies for all its loaders together.
// Exclude only edges demonstrably meant for another supported loader. An
// absent game build, a conflicting pin, or unknown metadata is not an exemption.
fn loader_dependencies(
    v: &mut Value,
    targets: &[String],
    mut metadata: impl FnMut(&str) -> Result<Value>,
) -> Result<()> {
    let supported: HashSet<String> = ids(&v["loaders"])
        .filter(|l| matches!(*l, "fabric" | "quilt" | "forge" | "neoforge"))
        .map(str::to_owned)
        .collect();
    if !targets.iter().any(|l| supported.contains(l))
        || supported.iter().all(|l| targets.contains(l))
    {
        return Ok(());
    }
    let Some(deps) = v.get_mut("dependencies").and_then(Value::as_array_mut) else {
        return Ok(());
    };
    let mut keep = Vec::with_capacity(deps.len());
    for mut dep in std::mem::take(deps) {
        if dep["dependency_type"] == "required" || dep["dependency_type"] == "incompatible" {
            if dep["project_id"].as_str().is_none() {
                if let Some(pin) = dep["version_id"].as_str() {
                    let pinned = metadata(&format!("version/{}", identifier(pin)?))?;
                    ensure!(
                        pinned["id"] == pin,
                        "Dependency version changed. Retry the sync."
                    );
                    dep["project_id"] = json!(string(&pinned, "project_id")?);
                }
            }
            if let Some(id) = dep["project_id"].as_str() {
                let project = metadata(&format!("project/{}", identifier(id)?))?;
                ensure!(
                    project["id"] == id,
                    "Dependency project changed. Retry the sync."
                );
                let mut matches_target = false;
                let mut matches_other = false;
                for loader in ids(&project["loaders"]) {
                    if targets.iter().any(|t| t == loader) {
                        matches_target = true;
                    } else if supported.contains(loader) {
                        matches_other = true;
                    }
                }
                if matches_other && !matches_target {
                    continue;
                }
            }
        }
        keep.push(dep);
    }
    *deps = keep;
    Ok(())
}

fn release(c: &Context, i: &Instance, project: &str, pin: &str, kind: &str) -> Result<Value> {
    let mut v = if pin.is_empty() {
        let choices = matching(c, i, project, kind)?;
        if items(&choices).is_empty() {
            let name = c
                .json(&format!("{API}/project/{project}"), 600)
                .ok()
                .and_then(|p| p["title"].as_str().map(str::to_owned))
                .unwrap_or_else(|| project.to_owned());
            bail!(
                "{name} has no matching release for {} {}",
                i.loader,
                i.version
            );
        }
        best(&choices)?.clone()
    } else {
        c.json(&format!("{API}/version/{}", identifier(pin)?), 600)?
    };
    let targets = compatible(i, kind);
    ensure!(
        eligible(&v,i,project,kind,pin),
        "Release does not match {project} for {} {}. Refresh the project and choose a compatible build.", i.loader,i.version
    );
    if kind == "mod" {
        let name = v["name"].as_str().unwrap_or(project).to_owned();
        loader_dependencies(&mut v, &targets, |path| {
            c.job.check()?;
            c.json(&format!("{API}/{path}"), 600)
        })
        .with_context(|| format!("Could not check loader dependencies for {name}"))?;
    }
    Ok(v)
}
type Plan = (String, String, String);
// A one-click install uses the same dependency planner as a version switch.
// Traverse just the new projects and their dependencies. An explicit selection
// is a constraint for this operation, never a permanent lock.
fn add_mods(
    instance: &Instance,
    requests: VecDeque<Plan>,
    installed: &Index,
    mut fetch: impl FnMut(&str, &str) -> Result<Value>,
    project_of: impl Fn(&str) -> Result<String>,
) -> Result<Index> {
    let mut roots = Index::new();
    for (id, selected, _) in requests {
        let mut base = installed.get(&id).cloned().unwrap_or_else(|| Entry {
            project: id.clone(),
            path: id.clone(),
            kind: "mod".into(),
            ..Default::default()
        });
        ensure!(
            base.kind == "mod",
            "{id} is installed as another content type"
        );
        if !selected.is_empty() {
            ensure!(
                !base.locked || selected == base.version,
                "Unlock {} to change versions.",
                base.path
            );
            base.locked = true;
            base.version = selected;
        }
        roots.insert(id, base);
    }
    let mut added = retarget::plan(
        instance,
        &roots,
        |id, required| {
            let previous = installed.get(id);
            if let Some(e) = previous {
                ensure!(e.kind == "mod", "{id} is installed as another content type");
                ensure!(
                    roots.contains_key(id) || !e.path.ends_with(".disabled"),
                    "Enable {} before installing its dependent mods.",
                    e.path
                );
            }
            let mut wanted = required;
            if let Some(e) = previous.filter(|e| e.locked) {
                ensure!(
                    required.is_empty() || required == e.version,
                    "Unlock {} before changing its version.",
                    e.path
                );
                wanted = &e.version;
            }
            // Preserve constraints on libraries held by other enabled projects.
            if wanted.is_empty() {
                if let Some(pinned) = installed
                    .values()
                    .filter(|e| !roots.contains_key(&e.project) && !e.path.ends_with(".disabled"))
                    .find_map(|e| e.pins.get(id))
                {
                    wanted = pinned;
                }
            }
            let result = fetch(id, wanted)?;
            ensure!(
                wanted.is_empty() || result["id"] == wanted,
                "Unexpected release for {id}"
            );
            Ok(result)
        },
        project_of,
    )?;
    for (id, entry) in &mut added {
        entry.locked = installed.get(id).is_some_and(|e| e.locked);
        ensure!(
            !installed.iter().any(|(other, old)| other != id
                && old
                    .path
                    .trim_end_matches(".disabled")
                    .eq_ignore_ascii_case(entry.path.trim_end_matches(".disabled"))),
            "Two projects use {}",
            entry.path
        );
    }
    Ok(added)
}

fn resolve_mods(
    c: &Context,
    i: &Instance,
    requests: VecDeque<Plan>,
    map: &mut Index,
    stage: &Path,
) -> Result<Vec<FileSpec>> {
    let dir = c.dir(i)?;
    let direct: HashSet<_> = requests.iter().map(|p| p.0.clone()).collect();
    let added = add_mods(
        i,
        requests,
        map,
        |id, pin| {
            c.job.check()?;
            // Reuse compatible dependencies, including metadata for their own
            // dependencies. An older game or loader may need another release.
            if pin.is_empty() && !direct.contains(id) {
                if let Some(prior) = map.get(id) {
                    let current = c.json(
                        &format!("{API}/version/{}", identifier(&prior.version)?),
                        600,
                    )?;
                    if eligible(&current, i, id, "mod", &prior.version) {
                        return release(c, i, id, &prior.version, "mod");
                    }
                }
            }
            release(c, i, id, pin, "mod")
        },
        |pin| {
            let metadata = c.json(&format!("{API}/version/{pin}"), 600)?;
            ensure!(
                metadata["id"] == pin,
                "The dependency release changed. Retry the install."
            );
            Ok(identifier(string(&metadata, "project_id")?)?.to_owned())
        },
    )?;
    let mut files = Vec::new();
    for (id, entry) in added {
        c.job.check()?;
        let mut reuse = false;
        if let Some(prior) = map.get(&id) {
            let local = sodium::installed(&dir, stage, prior)?;
            if local.is_file() {
                ensure!(
                    net::digest(&local, prior.hash.len())?.eq_ignore_ascii_case(&prior.hash),
                    "{} was changed outside Morn. Restore the original file before updating it.",
                    prior.path
                );
                reuse = entry.path == prior.path && entry.hash.eq_ignore_ascii_case(&prior.hash);
            }
        }
        if !reuse {
            files.push(FileSpec::new(
                &entry.url,
                safe(stage, &entry.path)?,
                &entry.hash,
                0,
            )?);
        }
        map.insert(id, entry);
    }
    Ok(files)
}

fn resolve(
    c: &Context,
    i: &Instance,
    mut queue: VecDeque<Plan>,
    map: &mut Index,
    stage: &Path,
    world: &str,
) -> Result<Vec<FileSpec>> {
    let (mods, other): (VecDeque<_>, VecDeque<_>) = queue.into_iter().partition(|p| p.2 == "mod");
    queue = other;
    let mut downloads = if mods.is_empty() {
        Vec::new()
    } else {
        resolve_mods(c, i, mods, map, stage)?
    };
    let mut visited = HashSet::new();
    while let Some((p, pin, kind)) = queue.pop_front() {
        c.job.check()?;
        ensure!(visited.len() < 500, "Dependency graph is too large");
        if visited.contains(&p) {
            ensure!(
                pin.is_empty() || map[&p].version == pin,
                "Two releases require different versions of {p}"
            );
            continue;
        }
        let v = release(c, i, &p, &pin, &kind)?;
        let project = identifier(string(&v, "project_id")?)?.to_owned();
        let version = identifier(string(&v, "id")?)?.to_owned();
        if !visited.insert(project.clone()) {
            ensure!(
                map[&project].version == version,
                "Conflicting versions of {p}"
            );
            continue;
        }
        let file = primary(&v)?;
        let name = leaf(string(file, "filename")?)?;
        let folder = match kind.as_str() {
            "resourcepack" => "resourcepacks".to_string(),
            "shader" => "shaderpacks".into(),
            "datapack" => format!("saves/{}/datapacks", leaf(world)?),
            "mod" => "mods".into(),
            _ => bail!("Unsupported content category"),
        };
        let path = format!("{folder}/{name}");
        validate_path(&path)?;
        let previous = map.get(&project);
        if previous.is_some_and(|e| e.locked && e.version != version) {
            bail!("Unlock {name} before updating this dependency")
        }
        ensure!(
            !map.values()
                .any(|e| e.path.eq_ignore_ascii_case(&path) && e.project != project),
            "Two projects use {path}"
        );
        let mut next = Entry {
            project: project.clone(),
            number: v["version_number"].as_str().unwrap_or_default().into(),
            version,
            path: path.clone(),
            kind,
            url: string(file, "url")?.into(),
            hash: string(&file["hashes"], "sha512")?.into(),
            locked: previous.is_some_and(|e| e.locked),
            ..Default::default()
        };
        for dep in items(&v["dependencies"]) {
            let required = dep["dependency_type"] == "required";
            if !required && dep["dependency_type"] != "incompatible" {
                continue;
            }
            let pin = dep["version_id"].as_str().unwrap_or_default();
            let id = if let Some(p) = dep["project_id"].as_str() {
                p.into()
            } else if !pin.is_empty() {
                string(
                    &c.json(&format!("{API}/version/{}", identifier(pin)?), 600)?,
                    "project_id",
                )?
                .to_owned()
            } else {
                bail!("An external dependency is required by {name}. See its project page.")
            };
            if required {
                next.requires.push(id.clone());
                let iris_sodium =
                    i.loader == "Fabric" && project == sodium::IRIS && id == sodium::SODIUM;
                if !pin.is_empty() && !iris_sodium {
                    next.pins.insert(id.clone(), pin.to_owned());
                }
                // Iris publishes a recommended Sodium build as a pin. When
                // Sodium is already selected, check Iris's actual Fabric
                // requirement against the staged set before replacing files.
                if iris_sodium
                    && (map.get(&id).is_some_and(|e| !e.path.ends_with(".disabled"))
                        || queue.iter().any(|q| q.0 == id))
                {
                    continue;
                }
                if let Some(e) = map.get(&id) {
                    ensure!(
                        !e.path.ends_with(".disabled"),
                        "{name} requires {}. Enable it before installing.",
                        e.path
                    );
                    if pin.is_empty() || e.version == pin {
                        let local = safe(&c.dir(i)?, &e.path)?;
                        if local.is_file()
                            && net::digest(&local, 128)?.eq_ignore_ascii_case(&e.hash)
                        {
                            let current =
                                c.json(&format!("{API}/version/{}", identifier(&e.version)?), 600)?;
                            if eligible(&current, i, &id, "mod", &e.version)
                                && items(&current["files"]).iter().any(|file| {
                                    file["hashes"]["sha512"]
                                        .as_str()
                                        .is_some_and(|hash| hash.eq_ignore_ascii_case(&e.hash))
                                })
                            {
                                continue;
                            }
                        }
                    }
                }
                queue.push_back((id, pin.to_owned(), "mod".into()));
            } else if !pin.is_empty() {
                next.excluded_versions
                    .entry(id)
                    .or_default()
                    .push(identifier(pin)?.to_owned());
            } else {
                next.excludes.push(id)
            }
        }
        ensure!(
            next.url.starts_with("https://cdn.modrinth.com/"),
            "Unrecognized Modrinth download host"
        );
        downloads.push(FileSpec::new(
            &next.url,
            safe(stage, &path)?,
            &next.hash,
            file["size"].as_u64().unwrap_or(0),
        )?);
        map.insert(project, next);
    }
    inspect(map)?;
    Ok(downloads)
}
fn mirror(from: &Path, to: &Path) -> Result<()> {
    for rel in scan(to)? {
        fs::remove_file(safe(to, &rel)?)?;
    }
    for rel in scan(from)? {
        let target = safe(to, &rel)?;
        fs::create_dir_all(target.parent().unwrap())?;
        fs::copy(safe(from, &rel)?, target)?;
    }
    write(to, &index(from)?)
}
fn checkpoint(c: &Context, dir: &Path, id: &str) -> Result<PathBuf> {
    let parent = directory(c.root.join("rollback"))?;
    let tmp = tempfile::tempdir_in(&parent)?;
    mirror(dir, tmp.path())?;
    let rollback = parent.join(id);
    if rollback.exists() {
        fs::remove_dir_all(&rollback)?;
    }
    fs::rename(tmp.path(), &rollback)?;
    Ok(rollback)
}
fn changes(c: &Context, i: &Instance, map: &Index) -> Result<Vec<Plan>> {
    let mut updates = vec![];
    for entry in map
        .values()
        .filter(|e| !e.locked && !e.path.ends_with(".disabled"))
    {
        let result = matching(c, i, &entry.project, &entry.kind)?;
        if let Ok(latest) = best(&result) {
            if latest["id"] != entry.version {
                let previous = items(&result).iter().find(|v| v["id"] == entry.version);
                if previous.is_some_and(|old| {
                    old["date_published"].as_str() > latest["date_published"].as_str()
                }) {
                    continue;
                }
                updates.push((
                    entry.project.clone(),
                    string(latest, "id")?.into(),
                    entry.kind.clone(),
                ))
            }
        }
    }
    Ok(updates)
}
pub fn run(c: &Context, i: &mut Instance, r: &Request) -> Result<Value> {
    let dir = c.dir(i)?;
    let mut map = installed_index(&dir)?;
    let a = &r.args;
    match r.action {
        Action::Content => return inventory(&dir, &map),
        Action::Updates => return Ok(json!(changes(c, i, &map)?)),
        Action::Update if a["syncMods"] == true => {
            retarget::sync(c, i, i)?;
            return Ok(json!(index(&dir)?
                .values()
                .filter(|e| e.kind == "mod")
                .count()));
        }
        Action::Rollback => {
            let rollback = safe(&c.root, &format!("rollback/{}", i.id))?;
            if rollback.join("sync.json").exists() {
                retarget::undo(c, i, &rollback)?;
                return Ok(Value::Null);
            }
            ensure!(
                rollback.join(".morn-content.json").exists(),
                "No saved changes to undo"
            );
            let tmp = tempfile::tempdir_in(&c.root)?;
            mirror(&dir, tmp.path())?;
            if let Err(e) = mirror(&rollback, &dir) {
                mirror(tmp.path(), &dir)?;
                return Err(e);
            }
            fs::remove_dir_all(rollback)?;
            return Ok(Value::Null);
        }
        Action::Lock | Action::Remove | Action::Toggle => {
            let p = string(a, "path")?;
            validate_path(p)?;
            let file = safe(&dir, p)?;
            if matches!(r.action, Action::Remove) && p.starts_with("mods/") && !file.try_exists()? {
                write(&dir, &map)?;
                return Ok(Value::Null);
            }
            ensure!(file.is_file(), "File missing");
            let next = if let Some(s) = p.strip_suffix(".disabled") {
                s.to_owned()
            } else {
                format!("{p}.disabled")
            };
            if matches!(r.action, Action::Lock) {
                let item = map
                    .values_mut()
                    .find(|e| e.path == p)
                    .context("Only managed projects can be locked")?;
                item.locked = !item.locked;
                write(&dir, &map)?;
                return Ok(Value::Null);
            }
            if matches!(r.action, Action::Remove) {
                map.retain(|_, e| e.path != p)
            } else if let Some(e) = map.values_mut().find(|e| e.path == p) {
                e.path = next.clone()
            }
            inspect(&map)?;
            let rollback = checkpoint(c, &dir, &i.id)?;
            let result = (|| -> Result<()> {
                if matches!(r.action, Action::Remove) {
                    fs::remove_file(file)?
                } else {
                    let target = safe(&dir, &next)?;
                    ensure!(!target.exists(), "Destination exists");
                    fs::rename(file, target)?
                }
                write(&dir, &map)
            })();
            if let Err(e) = result {
                mirror(&rollback, &dir)?;
                return Err(e);
            }
            return Ok(Value::Null);
        }
        _ => {}
    }
    let mut world = a["world"].as_str().unwrap_or_default().to_owned();
    let plan = match r.action {
        Action::Update => changes(c, i, &map)?
            .into_iter()
            .map(|(id, version, kind)| {
                // "Update all" is an automatic choice. A required exact dependency
                // takes priority over the suggested latest version.
                let version = if kind == "mod" {
                    String::new()
                } else {
                    version
                };
                (id, version, kind)
            })
            .collect(),
        Action::Performance => {
            let mode = string(a, "mode")?;
            ensure!(
                matches!(mode, "Balanced" | "Max FPS" | "Low-end PC"),
                "Choose a performance profile"
            );
            ensure!(
                matches!(i.loader.as_str(), "Fabric" | "Quilt" | "NeoForge"),
                "Performance profiles require Fabric, Quilt or NeoForge"
            );
            let mut ids = vec!["sodium", "lithium"];
            if mode != "Balanced" {
                ids.push("ferrite-core")
            }
            if mode == "Max FPS" {
                ids.push("entityculling")
            }
            ids.into_iter()
                .map(|p| {
                    let project = c.json(&format!("{API}/project/{p}"), 600)?;
                    Ok((
                        identifier(string(&project, "id")?)?.to_owned(),
                        String::new(),
                        "mod".to_owned(),
                    ))
                })
                .collect::<Result<Vec<_>>>()?
        }
        _ => {
            let project = identifier(string(a, "project")?)?;
            let p = c.json(&format!("{API}/project/{project}"), 600)?;
            let kind = string(&p, "project_type")?;
            let version = a["version"].as_str().unwrap_or_default();
            ensure!(
                kind != "modpack",
                "Install a modpack as a separate instance"
            );
            // The selected instance may have changed since the last webview read.
            if matches!(r.action, Action::Install) && kind == "mod" {
                if let Some(e) = map.get(string(&p, "id")?) {
                    let same = version.is_empty() || version == e.version;
                    if same && safe(&dir, &e.path)?.is_file() {
                        bail!("Added to {}", i.name)
                    }
                }
            }
            if kind == "datapack" {
                ensure!(
                    !world.is_empty()
                        && safe(&dir.join("saves"), &world)?
                            .join("level.dat")
                            .is_file(),
                    "Choose an existing world"
                )
            }
            vec![(
                identifier(string(&p, "id")?)?.to_owned(),
                version.into(),
                kind.into(),
            )]
        }
    };
    if plan.is_empty() {
        return Ok(json!(0));
    }
    let stage = tempfile::tempdir_in(&c.root)?;
    let old = map.clone();
    if world.is_empty() {
        if let Some(e) = old.values().find(|e| e.kind == "datapack") {
            world = e.path.split('/').nth(1).unwrap_or_default().into()
        }
    }
    let explicit = if matches!(r.action, Action::Install)
        && a["version"].as_str().is_some_and(|s| !s.is_empty())
    {
        plan.first().map(|v| v.0.clone())
    } else {
        None
    };
    let files = resolve(c, i, plan.into(), &mut map, stage.path(), &world)?;
    let count = files.len();
    c.download("Installing content", files)?;
    if map
        .values()
        .any(|e| e.kind == "mod" && stage.path().join(&e.path).is_file())
    {
        sodium::reconcile(
            c,
            i,
            &dir,
            stage.path(),
            &mut map,
            explicit.as_deref() == Some(sodium::SODIUM),
        )?;
        fabric::reconcile(
            c,
            i,
            &dir,
            stage.path(),
            &mut map,
            explicit.as_deref(),
            false,
        )?;
    }
    c.job.check()?;
    let rollback = checkpoint(c, &dir, &i.id)?;
    let commit = (|| -> Result<()> {
        for (id, e) in &old {
            if map.get(id).is_some_and(|n| n.path != e.path) {
                let p = safe(&dir, &e.path)?;
                if p.exists() {
                    fs::remove_file(p)?
                }
            }
        }
        for e in map.values() {
            let src = safe(stage.path(), &e.path)?;
            if !src.exists() {
                continue;
            }
            let dst = safe(&dir, &e.path)?;
            ensure!(
                !dst.exists() || old.values().any(|o| o.path == e.path),
                "Unmanaged file already exists at {}",
                e.path
            );
            fs::create_dir_all(dst.parent().unwrap())?;
            if dst.exists() {
                fs::remove_file(&dst)?;
            }
            fs::rename(src, dst)?;
        }
        write(&dir, &map)?;
        if matches!(r.action, Action::Performance) {
            i.profile = string(a, "mode")?.into();
            c.save(i)?
        }
        Ok(())
    })();
    if let Err(e) = commit {
        mirror(&rollback, &dir)?;
        return Err(e);
    }
    Ok(json!(count))
}

#[test]
fn discover_tracks_existing_mods_even_when_disabled() -> Result<()> {
    let root = tempfile::tempdir()?;
    let dir = root.path();
    fs::create_dir(dir.join("mods"))?;
    fs::write(dir.join("mods/a.jar.disabled"), b"mod")?;
    let entry = Entry {
        project: "abc".into(),
        version: "release".into(),
        locked: true,
        path: "mods/a.jar.disabled".into(),
        kind: "mod".into(),
        ..Default::default()
    };
    let map = Index::from([(entry.project.clone(), entry)]);
    let expected = json!({"abc":{"version":"release","disabled":true,"locked":true}});
    assert_eq!(installed_mods(dir, &map)?, expected);
    let other = tempfile::tempdir()?;
    assert_eq!(installed_mods(other.path(), &map)?, json!({}));
    fs::remove_file(dir.join("mods/a.jar.disabled"))?;
    assert_eq!(installed_mods(dir, &map)?, json!({}));
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn deleted_mod_is_absent_from_content_and_discover() -> Result<()> {
        let root = tempfile::tempdir()?;
        let dir = root.path();
        fs::create_dir(dir.join("mods"))?;
        let entry = Entry {
            project: "old".into(),
            version: "oldversion".into(),
            kind: "mod".into(),
            path: "mods/old.jar".into(),
            locked: true,
            ..Default::default()
        };
        write(dir, &Index::from([(entry.project.clone(), entry)]))?;
        let disabled = dir.join("mods/old.jar.disabled");
        fs::write(&disabled, b"mod")?;
        let current = installed_index(dir)?;
        assert_eq!(installed_mods(dir, &current)?["old"]["disabled"], true);
        fs::remove_file(disabled)?;
        let current = installed_index(dir)?;
        assert!(current.is_empty());
        assert_eq!(inventory(dir, &current)?["warnings"], json!([]));
        assert_eq!(installed_mods(dir, &current)?, json!({}));
        assert!(index(dir)?.contains_key("old"));
        Ok(())
    }

    #[test]
    fn pinned_release_checks_project_file_game_and_loader() {
        let instance = Instance {
            loader: "Fabric".into(),
            version: "26.3".into(),
            ..Default::default()
        };
        let version = json!({"project_id":"p","id":"v","game_versions":["26.3"],"loaders":["fabric"],"files":[{"filename":"mod.jar"}]});
        assert!(eligible(&version, &instance, "p", "mod", "v"));
        assert!(!eligible(&version, &instance, "different", "mod", "v"));
        assert!(!eligible(&version, &instance, "p", "mod", "wrong"));
        for (key, value) in [
            ("game_versions", json!(["26.2"])),
            ("loaders", json!(["neoforge"])),
            ("files", json!([{"filename":"readme.txt"}])),
        ] {
            let mut changed = version.clone();
            changed[key] = value;
            assert!(!eligible(&changed, &instance, "p", "mod", "v"));
        }
    }
    #[test]
    fn universal_jar_only_requires_libraries_for_the_selected_loader() -> Result<()> {
        // Zoomify 2.17.2 for 26.3 declares both Kotlin libraries on one release.
        let zoom = json!({"loaders":["fabric","neoforge"], "dependencies":[
            {"project_id":"1vrSzlao","dependency_type":"required"},
            {"project_id":"Ha28R6CL","dependency_type":"required"},
            {"project_id":"1eAoo2KR","dependency_type":"required"},
            {"project_id":"mOgUt4GM","dependency_type":"optional"},
            {"project_id":"P7dR8mSH","dependency_type":"required"}
        ]});
        for (target, expected) in [
            ("Fabric", vec!["Ha28R6CL", "1eAoo2KR", "P7dR8mSH"]),
            ("Quilt", vec!["Ha28R6CL", "1eAoo2KR", "P7dR8mSH"]),
            ("NeoForge", vec!["1vrSzlao", "1eAoo2KR"]),
        ] {
            let instance = Instance {
                loader: target.into(),
                ..Default::default()
            };
            let mut v = zoom.clone();
            loader_dependencies(&mut v, &compatible(&instance, "mod"), |path| {
                let id = path.strip_prefix("project/").unwrap();
                let loaders = match id {
                    "1vrSzlao" => vec!["forge", "neoforge"],
                    "Ha28R6CL" | "P7dR8mSH" => vec!["fabric"],
                    "1eAoo2KR" => vec!["neoforge", "fabric", "quilt", "forge"],
                    _ => panic!("Optional projects do not need a lookup"),
                };
                Ok(json!({"id":id,"loaders":loaders}))
            })?;
            let required: Vec<_> = items(&v["dependencies"])
                .iter()
                .filter(|d| d["dependency_type"] == "required")
                .map(|d| d["project_id"].as_str().unwrap())
                .collect();
            assert_eq!(required, expected);
        }
        Ok(())
    }

    #[test]
    fn unknown_or_unrelated_loader_metadata_does_not_drop_a_requirement() -> Result<()> {
        let base = json!({"loaders":["fabric","neoforge"],"dependencies":[
            {"project_id":"unknown","dependency_type":"required"},
            {"project_id":"other","dependency_type":"required"},
            {"project_id":"common","version_id":"pinned","dependency_type":"required"}
        ]});
        let mut v = base.clone();
        loader_dependencies(&mut v, &["fabric".into()], |path| match path {
            "project/unknown" => Ok(json!({"id":"unknown"})),
            "project/other" => Ok(json!({"id":"other","loaders":["forge"]})),
            "project/common" => Ok(json!({"id":"common","loaders":["fabric","neoforge"]})),
            _ => bail!("Unexpected metadata lookup"),
        })?;
        assert_eq!(v, base);
        assert!(loader_dependencies(&mut v, &["fabric".into()], |_| bail!("offline")).is_err());
        let mut single = base.clone();
        single["loaders"] = json!(["fabric"]);
        loader_dependencies(&mut single, &["fabric".into()], |_| {
            bail!("unnecessary lookup")
        })?;
        assert_eq!(single["dependencies"], base["dependencies"]);
        Ok(())
    }

    #[test]
    fn version_only_dependencies_are_scoped_without_losing_pins() -> Result<()> {
        let mut v = json!({"loaders":["fabric","neoforge"],"dependencies":[
            {"version_id":"pinned","dependency_type":"required"},
            {"project_id":"other","dependency_type":"incompatible"}
        ]});
        loader_dependencies(&mut v, &["fabric".into()], |path| match path {
            "version/pinned" => Ok(json!({"id":"pinned","project_id":"library"})),
            "project/library" => Ok(json!({"id":"library","loaders":["fabric"]})),
            "project/other" => Ok(json!({"id":"other","loaders":["neoforge"]})),
            _ => bail!("Unexpected metadata lookup"),
        })?;
        assert_eq!(
            v["dependencies"],
            json!([
                {"version_id":"pinned","project_id":"library","dependency_type":"required"}
            ])
        );
        Ok(())
    }
    #[test]
    fn pack_install_checks_project_extension_origin_and_hash() {
        let p = json!({"id":"1KVo5zza","project_type":"modpack"});
        let v = json!({"id":"K0lc692U","project_id":"1KVo5zza","files":[
            {"primary":true,"filename":"notes.txt"},
            {"filename":"optimized.mrpack","url":"https://cdn.modrinth.com/data/1KVo5zza/versions/K0lc692U/optimized.mrpack","hashes":{"sha512":"b".repeat(128)},"size":9045}
        ]});
        let download = |v: &Value| pack_download(&p, v, "pack.mrpack".into());
        assert_eq!(download(&v).unwrap().size, 9045);
        for (at, bad) in [
            ("/project_id", "other"),
            ("/files/1/filename", "pack.jar"),
            ("/files/1/url", "https://example.org/pack.mrpack"),
            ("/files/1/hashes/sha512", "broken"),
        ] {
            let mut invalid = v.clone();
            *invalid.pointer_mut(at).unwrap() = json!(bad);
            assert!(download(&invalid).is_err());
        }
    }
    #[test]
    fn dependencies_and_conflicts() {
        let mut m = Index::new();
        m.insert(
            "a".into(),
            Entry {
                requires: vec!["b".into()],
                ..Default::default()
            },
        );
        assert!(inspect(&m).is_err());
        m.insert("b".into(), Entry::default());
        assert!(inspect(&m).is_ok());
        m.get_mut("b").unwrap().excludes.push("a".into());
        assert!(inspect(&m).is_err());
    }
    #[test]
    fn no_path_escape() {
        for bad in [
            "mods/../x.jar",
            "mods/CON.jar/other",
            "mods/a:b.jar",
            "config/a.jar",
            "saves/../datapacks/x.zip",
        ] {
            assert!(validate_path(bad).is_err())
        }
    }
}
