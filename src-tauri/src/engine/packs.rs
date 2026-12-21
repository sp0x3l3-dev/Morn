use super::*;
use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
use flate2::{read::GzDecoder, write::GzEncoder, Compression};
use std::{
    collections::BTreeMap,
    io::{Read, Write},
};
use zip::{write::SimpleFileOptions, ZipArchive, ZipWriter};

pub fn walk(dir: &Path, prefix: &str, out: &mut Vec<String>) -> Result<()> {
    let start = if prefix.is_empty() {
        dir.to_owned()
    } else {
        safe(dir, prefix)?
    };
    if !start.exists() {
        return Ok(());
    }
    ensure!(!start.is_symlink(), "Cannot include linked folders");
    for child in fs::read_dir(start)? {
        let entry = child?;
        let name = entry
            .file_name()
            .into_string()
            .map_err(|_| anyhow!("Non-Unicode file name"))?;
        leaf(&name)?;
        let rel = if prefix.is_empty() {
            name
        } else {
            format!("{prefix}/{name}")
        };
        let kind = entry.file_type()?;
        if kind.is_dir() {
            walk(dir, &rel, out)?
        } else if kind.is_file() {
            out.push(rel)
        }
    }
    Ok(())
}
pub fn copy_tree(src: &Path, dest: &Path) -> Result<()> {
    ensure!(
        src.is_dir() && !src.is_symlink() && !dest.starts_with(src),
        "Invalid source or nested destination folder"
    );
    let mut files = vec![];
    walk(src, "", &mut files)?;
    directory(dest.into())?;
    for file in files {
        let target = safe(dest, &file)?;
        fs::create_dir_all(target.parent().unwrap())?;
        fs::copy(safe(src, &file)?, target)?;
    }
    Ok(())
}
fn dep(loader: &str) -> &'static str {
    match loader {
        "Forge" => "forge",
        "NeoForge" => "neoforge",
        "Fabric" => "fabric-loader",
        "Quilt" => "quilt-loader",
        _ => "minecraft",
    }
}
fn validate_entry(path: &str) -> Result<()> {
    let parts: Vec<_> = path.split('/').collect();
    ensure!(
        matches!(
            parts.as_slice(),
            ["mods" | "resourcepacks" | "shaderpacks", _]
                | ["config" | "defaultconfigs" | "kubejs" | "scripts", _, ..]
                | ["options.txt"]
        ),
        "Unsupported pack entry {path}"
    );
    for s in parts {
        leaf(s)?;
    }
    let ext = path
        .rsplit('.')
        .next()
        .unwrap_or_default()
        .to_ascii_lowercase();
    ensure!(
        !matches!(
            ext.as_str(),
            "exe" | "dll" | "bat" | "cmd" | "lnk" | "ps1" | "sh" | "com" | "vbs" | "scr"
        ),
        "Unsafe file type in pack"
    );
    Ok(())
}
fn output(app: &AppHandle, suggested: &str, ext: &str) -> Result<PathBuf> {
    let p = app
        .dialog()
        .file()
        .set_file_name(suggested)
        .add_filter("Modrinth modpack", &[ext])
        .blocking_save_file()
        .context("Export cancelled")?
        .into_path()
        .map_err(|_| anyhow!("Choose a local file"))?;
    ensure!(
        p.extension().is_some_and(|v| v.eq_ignore_ascii_case(ext)),
        "Use the .{ext} extension"
    );
    Ok(p)
}
pub fn export(c: &Context, i: &Instance, action: Action) -> Result<Value> {
    let dir = c.dir(i)?;
    let map = content::index(&dir)?;
    let mut files = vec![];
    for file in content::scan(&dir)? {
        if file.starts_with("saves/") || file.ends_with(".disabled") {
            continue;
        }
        ensure!(
            !file.to_ascii_lowercase().starts_with("mods/optifine_")
                && !file
                    .to_ascii_lowercase()
                    .starts_with("mods/preview_optifine_"),
            "Disable OptiFine before sharing. Each player needs their own local copy."
        );
        let path = safe(&dir, &file)?;
        let hash = net::digest(&path, 128)?;
        let url = if let Some(e) = map.values().find(|e| e.path == file && e.hash == hash) {
            e.url.clone()
        } else {
            let v=c.json(&format!("https://api.modrinth.com/v2/version_file/{hash}?algorithm=sha512"),86400).with_context(||format!("Cannot redistribute unrecognized file {file}. Disable it or install the Modrinth release."))?;
            let f = items(&v["files"])
                .iter()
                .find(|f| f["hashes"]["sha512"] == hash)
                .context("Unknown project file")?;
            string(f, "url")?.into()
        };
        ensure!(
            url.starts_with("https://cdn.modrinth.com/"),
            "Export requires a Modrinth CDN source"
        );
        files.push(json!({"path":file,"hashes":{"sha512":hash,"sha1":net::digest(&path,40)?},"downloads":[url],"fileSize":path.metadata()?.len(),"env":{"client":"required","server":"unsupported"}}))
    }
    let mut dependencies = json!({"minecraft":i.version});
    if i.loader != "Vanilla" {
        let loader = if i.loader_version.is_empty() {
            loaders::versions(c, &i.loader, &i.version)?[0]
                .as_str()
                .context("No compatible loader")?
                .to_owned()
        } else {
            i.loader_version.clone()
        };
        dependencies[dep(&i.loader)] = json!(loader)
    }
    let index = json!({"formatVersion":1,"game":"minecraft","versionId":"1.0.0","name":i.name,"files":files,"dependencies":dependencies});
    let data = serde_json::to_vec_pretty(&index)?;
    if matches!(action, Action::Share) {
        let mut gz = GzEncoder::new(Vec::new(), Compression::best());
        gz.write_all(&data)?;
        return Ok(json!(format!(
            "morn1.{}",
            URL_SAFE_NO_PAD.encode(gz.finish()?)
        )));
    }
    let dest = output(&c.app, "Morn.mrpack", "mrpack")?;
    let temp = tempfile::NamedTempFile::new_in(dest.parent().context("Choose a folder")?)?;
    let mut z = ZipWriter::new(temp.as_file());
    z.start_file("modrinth.index.json", SimpleFileOptions::default())?;
    z.write_all(&data)?;
    z.finish()?;
    temp.persist(dest)?;
    Ok(json!(true))
}
fn blank(name: &str, mc: &str) -> Instance {
    Instance {
        id: Uuid::new_v4().to_string(),
        name: name.to_owned(),
        version: mc.to_owned(),
        loader: "Vanilla".into(),
        automatic_backup: true,
        ..Default::default()
    }
}
// Old CDN links may use a URL-encoded release label (e.g. 1.1.1%2B1.17)
// instead of a version ID. Never turn that label into a path or API identifier.
fn version_id(
    component: &str,
    project: &str,
    hash: &str,
    lookup: impl FnOnce() -> Result<Value>,
) -> Option<String> {
    if component.len() == 8 && component.bytes().all(|b| b.is_ascii_alphanumeric()) {
        return Some(component.to_owned());
    }
    let release = lookup().ok()?;
    if release["project_id"] != project
        || !items(&release["files"])
            .iter()
            .any(|f| f["hashes"]["sha512"] == hash)
    {
        return None;
    }
    identifier(release["id"].as_str()?).ok().map(str::to_owned)
}

fn modrinth(c: &Context, manifest: &Value, target: &Path) -> Result<Instance> {
    ensure!(
        manifest["formatVersion"] == 1 && manifest["game"] == "minecraft",
        "Unsupported pack format"
    );
    let versions = &manifest["dependencies"];
    let mut i = blank(string(manifest, "name")?, string(versions, "minecraft")?);
    for loader in ["Fabric", "Forge", "NeoForge", "Quilt"] {
        if let Some(v) = versions[dep(loader)].as_str() {
            ensure!(i.loader == "Vanilla", "Conflicting pack loaders");
            i.loader = loader.into();
            i.loader_version = identifier(v)?.into()
        }
    }
    i.validate()?;
    let mut queue = vec![];
    let mut map = BTreeMap::new();
    for entry in items(&manifest["files"]) {
        if entry["env"]["client"] == "unsupported" {
            continue;
        }
        let rel = string(entry, "path")?;
        validate_entry(rel)?;
        let url = items(&entry["downloads"])
            .iter()
            .filter_map(Value::as_str)
            .find(|s| s.starts_with("https://cdn.modrinth.com/data/"))
            .context("Only Modrinth CDN files are supported for automatic pack installs")?;
        let hash = string(&entry["hashes"], "sha512")?;
        queue.push(FileSpec::new(
            url,
            safe(target, rel)?,
            hash,
            entry["fileSize"].as_u64().unwrap_or_default(),
        )?);
        let parts: Vec<_> = url.split('/').collect();
        if parts.len() >= 8
            && parts[5] == "versions"
            && matches!(
                rel.split('/').next(),
                Some("mods" | "shaderpacks" | "resourcepacks")
            )
        {
            let project = identifier(parts[4])?.to_string();
            let Some(version) = version_id(parts[6], &project, hash, || {
                c.json(
                    &format!("https://api.modrinth.com/v2/version_file/{hash}?algorithm=sha512"),
                    86400,
                )
            }) else {
                // The verified file remains in the queue. Only update tracking needs the API ID.
                continue;
            };
            let kind = if rel.starts_with("mods/") {
                "mod"
            } else if rel.starts_with("shaderpacks/") {
                "shader"
            } else {
                "resourcepack"
            };
            map.insert(
                project.clone(),
                content::Entry {
                    project,
                    version,
                    kind: kind.into(),
                    url: url.into(),
                    hash: hash.into(),
                    path: rel.into(),
                    ..Default::default()
                },
            );
        }
    }
    c.download("Installing modpack", queue)?;
    content::write(target, &map)?;
    Ok(i)
}
fn curse(c: &Context, m: &Value, target: &Path) -> Result<Instance> {
    let mc = &m["minecraft"];
    let mut i = blank(string(m, "name")?, string(mc, "version")?);
    let loaders = items(&mc["modLoaders"]);
    if let Some(l) = loaders
        .iter()
        .find(|x| x["primary"] == true)
        .or(loaders.first())
    {
        let (loader, v) = string(l, "id")?
            .split_once('-')
            .context("Invalid pack loader")?;
        i.loader = match loader.to_ascii_lowercase().as_str() {
            "forge" => "Forge",
            "fabric" => "Fabric",
            "quilt" => "Quilt",
            "neoforge" => "NeoForge",
            _ => bail!("Unknown pack loader"),
        }
        .into();
        i.loader_version = v.into()
    }
    i.validate()?;
    let mut files = vec![];
    for f in items(&m["files"]).iter().filter(|f| f["required"] != false) {
        let key = std::env::var("CURSEFORGE_API_KEY").context(
            "CurseForge downloads require your own CURSEFORGE_API_KEY in the environment",
        )?;
        let id = f["projectID"]
            .as_u64()
            .context("Invalid CurseForge project")?;
        let file = f["fileID"].as_u64().context("Invalid CurseForge file")?;
        let res = net::checked(
            c.http()?
                .get(format!(
                    "https://api.curseforge.com/v1/mods/{id}/files/{file}"
                ))
                .header("x-api-key", key)
                .send(),
        )?;
        let v: Value = res.json()?;
        let a = &v["data"];
        let url = a["downloadUrl"]
            .as_str()
            .context("The author does not permit third-party downloads for a required file")?;
        let hash = items(&a["hashes"])
            .iter()
            .find(|e| e["algo"] == 1)
            .context("Missing CurseForge SHA-1")?;
        let name = leaf(string(a, "fileName")?)?;
        let folder = if name.ends_with(".jar") {
            "mods"
        } else {
            "resourcepacks"
        };
        files.push(FileSpec::new(
            url,
            target.join(folder).join(name),
            string(hash, "value")?,
            a["fileLength"].as_u64().unwrap_or_default(),
        )?)
    }
    c.download("Installing CurseForge pack", files)?;
    Ok(i)
}
fn suggest_name(requested: &str, existing: &[Instance]) -> String {
    let names: std::collections::HashSet<_> = existing
        .iter()
        .map(|i| i.name.trim().to_lowercase())
        .collect();
    let requested = requested.trim();
    if !names.contains(&requested.to_lowercase()) {
        return requested.to_owned();
    }
    let base = requested
        .strip_suffix(')')
        .and_then(|s| s.rsplit_once(" ("))
        .filter(|(base, n)| !base.is_empty() && n.parse::<usize>().is_ok_and(|v| v >= 2))
        .map_or(requested, |(base, _)| base);
    for number in 2usize.. {
        let suffix = format!(" ({number})");
        let mut end = base.len().min(120 - suffix.len());
        while !base.is_char_boundary(end) {
            end -= 1;
        }
        let name = format!("{}{suffix}", base[..end].trim_end());
        if !names.contains(&name.to_lowercase()) {
            return name;
        }
    }
    unreachable!()
}

fn commit(c: &Context, mut i: Instance, stage: tempfile::TempDir) -> Result<Value> {
    i.validate()?;
    c.job.check()?;
    let suggested = suggest_name(&i.name, &all(&c.db)?);
    if suggested != i.name.trim() {
        let accepted = c
            .app
            .dialog()
            .message(format!(
                "An instance named “{}” already exists. Import a separate copy as “{suggested}”?",
                i.name
            ))
            .title("Choose an instance name")
            .buttons(tauri_plugin_dialog::MessageDialogButtons::OkCancelCustom(
                "Import copy".into(),
                "Cancel".into(),
            ))
            .blocking_show();
        ensure!(accepted, "Import cancelled");
    }
    c.job.check()?;
    i.name = suggested;
    let path = c.dir(&i)?;
    fs::create_dir_all(path.parent().unwrap())?;
    fs::rename(stage.path(), &path)?;
    if let Err(e) = c.save(&i) {
        let _ = fs::remove_dir_all(path);
        return Err(e);
    }
    Ok(json!(i.id))
}
pub fn from_archive(c: &Context, path: &Path) -> Result<Value> {
    let tmp = tempfile::tempdir_in(&c.root)?;
    let mut z = ZipArchive::new(fs::File::open(path)?)?;
    let mr = z.file_names().any(|n| n == "modrinth.index.json");
    let name = if mr {
        "modrinth.index.json"
    } else {
        "manifest.json"
    };
    let manifest: Value = serde_json::from_slice(&net::data(
        z.by_name(name).context("Missing pack manifest")?,
        16 << 20,
    )?)?;
    let i = if mr {
        modrinth(c, &manifest, tmp.path())?
    } else {
        curse(c, &manifest, tmp.path())?
    };
    let mut max = 2u64 << 30;
    let ov = manifest["overrides"].as_str().unwrap_or("overrides");
    for prefix in [format!("{}/", leaf(ov)?), "client-overrides/".to_string()] {
        for idx in 0..z.len() {
            let mut f = z.by_index(idx)?;
            if f.is_dir() {
                continue;
            }
            let Some(rel) = f.name().strip_prefix(&prefix) else {
                continue;
            };
            validate_entry(rel)?;
            let dest = safe(tmp.path(), rel)?;
            fs::create_dir_all(dest.parent().unwrap())?;
            ensure!(f.size() <= max, "Pack overrides are too large");
            let n = std::io::copy(&mut f.by_ref().take(max + 1), &mut fs::File::create(dest)?)?;
            max = max.checked_sub(n).context("Archive too large")?;
        }
    }
    commit(c, i, tmp)
}
fn stage_optifine(
    path: &Path,
    stage: &Path,
    mc: &str,
    loader: &str,
    build: &str,
) -> Result<Instance> {
    identifier(mc)?;
    identifier(build)?;
    ensure!(
        matches!(loader, "Forge" | "NeoForge"),
        "Select Forge or NeoForge for this OptiFine build"
    );
    let name = leaf(
        path.file_name()
            .and_then(|f| f.to_str())
            .context("Invalid OptiFine filename")?,
    )?;
    let label = name.strip_prefix("preview_").unwrap_or(name);
    ensure!(
        label.starts_with(&format!("OptiFine_{mc}_HD_U_")) && label.ends_with(".jar"),
        "Choose an original OptiFine HD U JAR for Minecraft {mc}. Check the version and filename."
    );
    ensure!(
        path.is_file() && !path.is_symlink() && path.metadata()?.len() <= 64 << 20,
        "Choose a local OptiFine JAR up to 64 MB"
    );
    let dest = directory(stage.join("mods"))?.join(name);
    fs::copy(path, &dest)?;
    let jar = ZipArchive::new(fs::File::open(dest)?).context("Cannot read this OptiFine JAR")?;
    ensure!(
        jar.file_names().any(|n| matches!(
            n,
            "optifine/Installer.class"
                | "optifine/OptiFineTransformationService.class"
                | "net/optifine/Config.class"
        )),
        "This file does not contain the expected OptiFine classes"
    );
    let mut i = blank(&format!("OptiFine {mc}"), mc);
    i.loader = loader.into();
    i.loader_version = build.into();
    i.validate()?;
    Ok(i)
}

pub fn optifine(c: &Context, a: &Value) -> Result<Value> {
    let mc = string(a, "version")?;
    let loader = string(a, "loader")?;
    let build = string(a, "loaderVersion")?;
    ensure!(
        matches!(loader, "Forge" | "NeoForge"),
        "Select a supported OptiFine loader"
    );
    let releases = loaders::versions(c, loader, mc)?;
    ensure!(
        items(&releases).iter().any(|v| v == build),
        "Loader build not found for Minecraft {mc}"
    );
    let path = pick(&c.app, &["jar"])?;
    let tmp = tempfile::tempdir_in(&c.root)?;
    let i = stage_optifine(&path, tmp.path(), mc, loader, build)?;
    commit(c, i, tmp)
}

pub fn import(c: &Context, r: &Request) -> Result<Value> {
    let a = &r.args;
    if matches!(r.action, Action::Receive) {
        let s = string(a, "code")?
            .trim()
            .strip_prefix("morn1.")
            .context("Invalid Morn code")?;
        ensure!(s.len() < 4 << 20, "Code too large");
        let bytes = URL_SAFE_NO_PAD.decode(s)?;
        let manifest =
            serde_json::from_slice(&net::data(GzDecoder::new(bytes.as_slice()), 16 << 20)?)?;
        let stage = tempfile::tempdir_in(&c.root)?;
        let i = modrinth(c, &manifest, stage.path())?;
        return commit(c, i, stage);
    }
    let mode = string(a, "mode")?;
    if mode == "pack" {
        return from_archive(c, &pick(&c.app, &["mrpack", "zip"])?);
    }
    let folder = c
        .app
        .dialog()
        .file()
        .blocking_pick_folder()
        .context("Import cancelled")?
        .into_path()
        .map_err(|_| anyhow!("Select a local folder"))?;
    let name = folder
        .file_name()
        .context("Select an instance folder")?
        .to_string_lossy();
    let mut i = blank(&name, a["version"].as_str().unwrap_or_default());
    let src = if mode == "prism" {
        let config = read_json(&folder.join("mmc-pack.json"))?;
        for component in items(&config["components"]) {
            let v = string(component, "version")?;
            let loader = match component["uid"].as_str() {
                Some("net.minecraft") => {
                    i.version = v.into();
                    continue;
                }
                Some("net.fabricmc.fabric-loader") => "Fabric",
                Some("org.quiltmc.quilt-loader") => "Quilt",
                Some("net.minecraftforge") => "Forge",
                Some("net.neoforged") => "NeoForge",
                _ => continue,
            };
            i.loader = loader.into();
            i.loader_version = v.into()
        }
        if folder.join(".minecraft").is_dir() {
            folder.join(".minecraft")
        } else {
            folder.join("minecraft")
        }
    } else {
        folder
    };
    i.validate()?;
    ensure!(src.is_dir(), "No game folder found");
    let tmp = tempfile::tempdir_in(&c.root)?;
    for name in [
        "mods",
        "saves",
        "config",
        "resourcepacks",
        "shaderpacks",
        "screenshots",
    ] {
        if src.join(name).is_dir() {
            copy_tree(&src.join(name), &tmp.path().join(name))?
        }
    }
    for name in ["options.txt", "servers.dat"] {
        if src.join(name).is_file() {
            fs::copy(safe(&src, name)?, tmp.path().join(name))?;
        }
    }
    commit(c, i, tmp)
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn legacy_cdn_links_use_a_verified_version_id() {
        let h = "a".repeat(128);
        let lookup = || {
            Ok(json!({"id":"1234567a","project_id":"sGmHWmeL","files":[{"hashes":{"sha512":h}}]}))
        };
        let label = "1.1.1%2B1.17";
        assert_eq!(
            version_id(label, "sGmHWmeL", &h, lookup).as_deref(),
            Some("1234567a")
        );
        assert!(version_id(label, "other", &h, lookup).is_none());
        assert!(version_id(label, "sGmHWmeL", "bad", lookup).is_none());
        assert_eq!(
            version_id("a1234567", "p", &h, || panic!()).as_deref(),
            Some("a1234567")
        );
    }
    #[test]
    fn optifine_import_is_local_pinned_and_version_checked() {
        let root = tempfile::tempdir().unwrap();
        let src = root.path().join("OptiFine_1.21.11_HD_U_J9.jar");
        let stage = root.path().join("stage");
        let mut jar = ZipWriter::new(fs::File::create(&src).unwrap());
        jar.start_file("optifine/Installer.class", SimpleFileOptions::default())
            .unwrap();
        jar.finish().unwrap();
        let stage_mod = |mc, loader| stage_optifine(&src, &stage, mc, loader, "61.0.8");
        assert!(stage_mod("1.21.1", "Forge").is_err());
        assert!(stage_mod("1.21.11", "Fabric").is_err());
        let i = stage_mod("1.21.11", "Forge").unwrap();
        assert_eq!(i.loader_version, "61.0.8");
        assert_eq!(
            fs::read(&src).unwrap(),
            fs::read(stage.join("mods").join(src.file_name().unwrap())).unwrap()
        );
        fs::write(&src, b"not a jar").unwrap();
        assert!(stage_mod("1.21.11", "Forge").is_err());
    }
    #[test]
    fn import_suggestions_handle_case_numbering_and_utf8() {
        let mut list = vec![blank("Survival", "1.21"), blank("Survival (3)", "1.21")];
        assert_eq!(suggest_name(" survival ", &list), "survival (2)");
        assert_eq!(suggest_name("Survival (3)", &list), "Survival (2)");
        assert_eq!(suggest_name("Fresh", &list), "Fresh");
        let long = "界".repeat(40);
        list.push(blank(&long, "1.21"));
        let suggested = suggest_name(&long, &list);
        assert!(suggested.len() <= 120 && suggested.ends_with(" (2)"));
    }
    #[test]
    fn pack_paths_exclude_credentials_and_traversal() {
        for name in [
            "../accounts",
            "mods/../foo",
            "mods/a.exe",
            "launcher_profiles.json",
            "../.morn-content.json",
            "config/C:\\file",
        ] {
            assert!(validate_entry(name).is_err())
        }
        assert!(validate_entry("config/sodium/options.json").is_ok())
    }
}
