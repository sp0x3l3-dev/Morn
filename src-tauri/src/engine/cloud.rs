//! Full-library recovery in the user's own OneDrive folder, not Morn telemetry.
use super::*;
use std::io::{Read, Write};
use zip::{write::SimpleFileOptions, CompressionMethod, ZipArchive, ZipWriter};

#[derive(Serialize, Deserialize)]
struct Record {
    instance: Instance,
    archived: bool,
    companion: bool,
}

#[derive(Serialize, Deserialize)]
struct Manifest {
    schema: u32,
    account: String,
    created: i64,
    instances: Vec<Record>,
}

fn cloud_root() -> Option<PathBuf> {
    ["OneDriveConsumer", "OneDrive"]
        .into_iter()
        .filter_map(std::env::var_os)
        .map(PathBuf::from)
        .find(|p| p.is_absolute() && p.is_dir())
}

fn profile_dir(root: &Path, local: &Path, account: &str) -> Result<PathBuf> {
    let id = Uuid::parse_str(account)?.simple().to_string();
    let root = root.canonicalize()?;
    let local = local.canonicalize()?;
    ensure!(
        !root.starts_with(&local) && !local.starts_with(&root),
        "Choose a launcher folder outside OneDrive before enabling full backups"
    );
    safe(&root, &format!("MornBackups/{id}"))
}

fn setting(account: &str) -> String {
    format!("morn-cloud-backup:{account}")
}

fn enabled(c: &Context, account: &str) -> Result<bool> {
    Ok(c.db.query_row(
        "SELECT EXISTS(SELECT 1 FROM settings WHERE key=?1 AND value='1')",
        [setting(account)],
        |r| r.get(0),
    )?)
}

fn archives(folder: &Path) -> Result<Vec<PathBuf>> {
    if !folder.exists() {
        return Ok(vec![]);
    }
    let mut files = vec![];
    for entry in fs::read_dir(folder)? {
        let entry = entry?;
        let name = entry.file_name().to_string_lossy().into_owned();
        if entry.file_type()?.is_file() && valid_archive_name(&name) {
            files.push(entry.path());
        }
    }
    files.sort_unstable();
    files.reverse();
    Ok(files)
}

fn valid_archive_name(name: &str) -> bool {
    let Some((stamp, id)) = name.strip_suffix(".zip").and_then(|s| s.split_once('-')) else {
        return false;
    };
    stamp.len() == 16 && stamp.bytes().all(|b| b.is_ascii_digit()) && Uuid::parse_str(id).is_ok()
}

fn records(c: &Context) -> Result<Vec<Record>> {
    let companions = companion::enabled(&c.db)?;
    let mut stmt = c.db.prepare(
        "SELECT id,body,EXISTS(SELECT 1 FROM archived_instances a WHERE a.id=i.id) FROM instances i",
    )?;
    let rows = stmt.query_map([], |r| {
        Ok((
            r.get::<_, String>(0)?,
            r.get::<_, String>(1)?,
            r.get::<_, bool>(2)?,
        ))
    })?;
    let mut result = vec![];
    for row in rows {
        let (id, body, archived) = row?;
        let instance: Instance = serde_json::from_str(&body)?;
        ensure!(instance.id == id, "Invalid instance record");
        Uuid::parse_str(&id)?;
        instance.validate()?;
        result.push(Record {
            instance,
            archived,
            companion: companions.contains(&id),
        });
    }
    Ok(result)
}

fn copy_checked(
    check: &impl Fn() -> Result<()>,
    source: &mut impl Read,
    dest: &mut impl Write,
) -> Result<()> {
    let mut buffer = vec![0; 256 * 1024];
    loop {
        check()?;
        let n = source.read(&mut buffer)?;
        if n == 0 {
            return Ok(());
        }
        dest.write_all(&buffer[..n])?;
    }
}

fn ordinary(path: &Path) -> Result<fs::FileType> {
    let metadata = fs::symlink_metadata(path)?;
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        ensure!(
            metadata.file_attributes() & 0x400 == 0,
            "Linked instance path"
        );
    }
    ensure!(!metadata.file_type().is_symlink(), "Linked instance path");
    Ok(metadata.file_type())
}

fn add_folder(
    check: &impl Fn() -> Result<()>,
    zip: &mut ZipWriter<&mut fs::File>,
    path: &Path,
    prefix: &str,
) -> Result<()> {
    ensure!(
        ordinary(path)?.is_dir(),
        "Missing or linked instance folder"
    );
    let options = SimpleFileOptions::default()
        .compression_method(CompressionMethod::Deflated)
        .large_file(true);
    zip.add_directory(format!("{prefix}/"), options)?;
    for item in fs::read_dir(path)? {
        check()?;
        let item = item?;
        let name = item.file_name();
        let name = leaf(name.to_str().context("Non-UTF-8 instance file name")?)?;
        let relative = format!("{prefix}/{name}");
        let kind = ordinary(&item.path())?;
        if kind.is_dir() {
            add_folder(check, zip, &item.path(), &relative)?;
        } else if kind.is_file() {
            zip.start_file(relative, options)?;
            copy_checked(check, &mut fs::File::open(item.path())?, zip)?;
        } else {
            bail!("Linked or special instance files cannot be backed up safely");
        }
    }
    Ok(())
}

fn read_manifest(zip: &mut ZipArchive<fs::File>, account: &str) -> Result<Manifest> {
    let mut entry = zip.by_name("manifest.json")?;
    ensure!(entry.size() <= 64 << 20, "Backup manifest is too large");
    let manifest: Manifest = serde_json::from_reader(&mut entry)?;
    ensure!(
        manifest.schema == 1 && manifest.account == account,
        "Backup belongs to a different profile or version"
    );
    let mut ids = std::collections::HashSet::new();
    for record in &manifest.instances {
        Uuid::parse_str(&record.instance.id)?;
        record.instance.validate()?;
        ensure!(ids.insert(&record.instance.id), "Duplicate instance");
    }
    Ok(manifest)
}

fn backup(c: &Context, folder: &Path, account: &str) -> Result<Value> {
    ensure!(enabled(c, account)?, "Enable backups first");
    let instances = records(c)?;
    ensure!(!instances.is_empty(), "No instances to back up");
    directory(folder.to_owned())?;
    let manifest = Manifest {
        schema: 1,
        account: account.to_owned(),
        created: now(),
        instances,
    };
    let filename = format!("{:016}-{}.zip", manifest.created, Uuid::new_v4());
    let mut temp = tempfile::Builder::new()
        .prefix(".morn-upload-")
        .suffix(".part")
        .tempfile_in(folder)?;
    {
        let mut zip = ZipWriter::new(temp.as_file_mut());
        zip.start_file("manifest.json", SimpleFileOptions::default())?;
        serde_json::to_writer(&mut zip, &manifest)?;
        for (index, record) in manifest.instances.iter().enumerate() {
            c.job.progress(
                "Backing up instances",
                index as u64,
                manifest.instances.len() as u64,
                None,
            );
            let i = &record.instance;
            add_folder(
                &|| c.job.check(),
                &mut zip,
                &c.dir(i)?,
                &format!("instances/{}", i.id),
            )?;
        }
        zip.finish()?;
    }
    temp.as_file().sync_all()?;
    c.job.check()?;
    temp.persist_noclobber(folder.join(&filename))?;
    // Keep two complete generations. Never remove a previous backup on failure.
    for old in archives(folder)?.into_iter().skip(2) {
        let _ = fs::remove_file(old);
    }
    Ok(json!({"count":manifest.instances.len(),"created":manifest.created}))
}

fn entry_path(name: &str) -> Result<(String, String)> {
    let mut parts = name.trim_end_matches('/').split('/');
    ensure!(parts.next() == Some("instances"), "Unexpected backup entry");
    let id = parts.next().context("Missing instance ID")?;
    Uuid::parse_str(id)?;
    let rest = parts
        .map(|part| {
            ensure!(!matches!(part, "." | ".."), "Invalid backup path");
            leaf(part)
        })
        .collect::<Result<Vec<_>>>()?
        .join("/");
    Ok((id.to_owned(), rest))
}

fn extract_missing(
    zip: &mut ZipArchive<fs::File>,
    manifest: &Manifest,
    stage: &Path,
    missing: &std::collections::HashSet<String>,
    check: &impl Fn() -> Result<()>,
) -> Result<()> {
    let mut seen = std::collections::HashSet::new();
    for index in 0..zip.len() {
        check()?;
        let mut entry = zip.by_index(index)?;
        if entry.name() == "manifest.json" {
            continue;
        }
        let (id, relative) = entry_path(entry.name())?;
        ensure!(
            manifest.instances.iter().any(|r| r.instance.id == id),
            "Unknown instance in backup"
        );
        if !missing.contains(&id) {
            continue;
        }
        let target = if relative.is_empty() {
            stage.join(&id)
        } else {
            safe(&stage.join(&id), &relative)?
        };
        ensure!(
            entry
                .unix_mode()
                .is_none_or(|mode| mode & 0o170000 != 0o120000),
            "Linked backup entries are not allowed"
        );
        if entry.is_dir() {
            directory(target)?;
            seen.insert(id);
        } else {
            directory(target.parent().context("Invalid path")?.to_owned())?;
            let mut out = fs::OpenOptions::new()
                .write(true)
                .create_new(true)
                .open(target)?;
            copy_checked(check, &mut entry, &mut out)?;
        }
    }
    ensure!(
        missing.is_subset(&seen),
        "Backup is missing an instance folder"
    );
    Ok(())
}

fn restore(c: &Context, folder: &Path, account: &str, file: &str) -> Result<Value> {
    ensure!(valid_archive_name(file), "Invalid backup name");
    let mut zip = ZipArchive::new(fs::File::open(safe(folder, file)?)?)?;
    let manifest = read_manifest(&mut zip, account)?;
    let root = directory(safe(&c.root, "instances")?)?;
    let stage = tempfile::Builder::new()
        .prefix(".morn-restore-")
        .tempdir_in(&root)?;
    let mut missing = std::collections::HashSet::new();
    for record in &manifest.instances {
        let i = &record.instance;
        let exists: bool = c.db.query_row(
            "SELECT EXISTS(SELECT 1 FROM instances WHERE id=?1)",
            [&i.id],
            |r| r.get(0),
        )?;
        if !exists && !c.dir(i)?.exists() {
            missing.insert(i.id.clone());
        }
    }
    extract_missing(&mut zip, &manifest, stage.path(), &missing, &|| {
        c.job.check()
    })?;
    c.job.check()?;
    let tx = c.db.unchecked_transaction()?;
    let mut moved = vec![];
    let result = (|| -> Result<()> {
        for record in &manifest.instances {
            let i = &record.instance;
            if !missing.contains(&i.id) {
                continue;
            }
            let dest = c.dir(i)?;
            ensure!(!dest.exists(), "An instance folder already exists");
            fs::rename(stage.path().join(&i.id), &dest)?;
            moved.push(dest);
            tx.execute(
                "INSERT INTO instances VALUES(?1,?2)",
                params![i.id, serde_json::to_string(i)?],
            )?;
            if record.archived {
                tx.execute("INSERT INTO archived_instances VALUES(?1)", [&i.id])?;
            }
            if record.companion {
                tx.execute(
                    "INSERT OR REPLACE INTO settings(key,value) VALUES(?1,'1')",
                    [format!("morn-companion:{}", i.id)],
                )?;
            }
        }
        tx.commit()?;
        Ok(())
    })();
    if let Err(error) = result {
        for path in moved {
            let _ = fs::remove_dir_all(path);
        }
        return Err(error);
    }
    Ok(json!({"restored":missing.len(),"skipped":manifest.instances.len()-missing.len()}))
}

pub(super) fn run(c: &Context, r: &Request) -> Result<Value> {
    let account = Uuid::parse_str(&r.id)?.simple().to_string();
    let root = cloud_root();
    let active = enabled(c, &account)?;
    if matches!(r.action, Action::CloudEnable) && r.args["enabled"] == false {
        c.db.execute("DELETE FROM settings WHERE key=?1", [setting(&account)])?;
        return Ok(Value::Null);
    }
    let Some(root) = root else {
        if matches!(r.action, Action::CloudStatus) {
            return Ok(json!({"available":false,"enabled":active,"snapshots":[]}));
        }
        bail!("Set up OneDrive and let it sync before using instance recovery");
    };
    let folder = profile_dir(&root, &c.root, &account)?;
    match r.action {
        Action::CloudStatus => {
            let snapshots: Vec<_> = archives(&folder)?
                .iter()
                .filter_map(|p| {
                    let name = p.file_name()?.to_str()?;
                    let stamp = name.split('-').next()?.parse::<i64>().ok()?;
                    Some(json!({"name":name,"created":stamp}))
                })
                .collect();
            Ok(json!({"available":true,"enabled":active,"folder":folder,"snapshots":snapshots}))
        }
        Action::CloudEnable => {
            ensure!(r.args["enabled"] == true, "Consent is required");
            c.db.execute(
                "INSERT OR REPLACE INTO settings(key,value) VALUES(?1,'1')",
                [setting(&account)],
            )?;
            Ok(Value::Null)
        }
        Action::CloudBackup => backup(c, &folder, &account),
        Action::CloudRestore => restore(c, &folder, &account, string(&r.args, "file")?),
        _ => bail!("Unknown backup action"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn saves_all_files_and_metadata_in_two_instances() -> Result<()> {
        let temp = tempfile::tempdir()?;
        let a = Uuid::new_v4().to_string();
        let b = Uuid::new_v4().to_string();
        let account = Uuid::new_v4().simple().to_string();
        let mut records = vec![];
        let mut file = tempfile::tempfile()?;
        {
            let mut zip = ZipWriter::new(&mut file);
            for (id, archived) in [(&a, false), (&b, true)] {
                let folder = directory(temp.path().join(id))?;
                for relative in ["mods", "saves", "resourcepacks", "config", "shaderpacks"] {
                    let sub = directory(folder.join(relative))?;
                    fs::write(sub.join("data.bin"), relative.as_bytes())?;
                }
                fs::write(folder.join("options.txt"), b"renderDistance:16")?;
                add_folder(&|| Ok(()), &mut zip, &folder, &format!("instances/{id}"))?;
                records.push(Record {
                    instance: Instance {
                        id: id.clone(),
                        name: "Recovery test".into(),
                        version: "26.3".into(),
                        loader: "Fabric".into(),
                        ram: 4096,
                        ..Instance::default()
                    },
                    archived,
                    companion: !archived,
                });
            }
            zip.start_file("manifest.json", SimpleFileOptions::default())?;
            serde_json::to_writer(
                &mut zip,
                &Manifest {
                    schema: 1,
                    account: account.clone(),
                    created: 1,
                    instances: records,
                },
            )?;
            zip.finish()?;
        }
        let mut zip = ZipArchive::new(file)?;
        let manifest = read_manifest(&mut zip, &account)?;
        assert_eq!(manifest.instances.len(), 2);
        assert!(manifest.instances[1].archived);
        assert!(manifest.instances[0].companion);
        assert_eq!(manifest.instances[0].instance.ram, 4096);
        assert!(read_manifest(&mut zip, "wrong-account").is_err());
        let restored = tempfile::tempdir()?;
        let missing = [a.clone(), b.clone()].into_iter().collect();
        extract_missing(&mut zip, &manifest, restored.path(), &missing, &|| Ok(()))?;
        for id in [&a, &b] {
            for relative in ["mods", "saves", "resourcepacks", "config", "shaderpacks"] {
                let mut bytes = vec![];
                zip.by_name(&format!("instances/{id}/{relative}/data.bin"))?
                    .read_to_end(&mut bytes)?;
                assert_eq!(bytes, relative.as_bytes());
                assert_eq!(
                    fs::read(restored.path().join(id).join(relative).join("data.bin"))?,
                    bytes
                );
            }
            let mut options = String::new();
            zip.by_name(&format!("instances/{id}/options.txt"))?
                .read_to_string(&mut options)?;
            assert_eq!(options, "renderDistance:16");
            assert_eq!(
                fs::read_to_string(restored.path().join(id).join("options.txt"))?,
                options
            );
        }
        Ok(())
    }

    #[test]
    fn rejects_unsafe_archive_paths() {
        let id = Uuid::new_v4();
        assert!(entry_path(&format!("instances/{id}/mods/test.jar")).is_ok());
        assert!(entry_path(&format!("instances/{id}/../escape")).is_err());
        assert!(entry_path(&format!("instances/{id}/C:/escape")).is_err());
        assert!(entry_path(&format!("instances/{id}/mods\\escape")).is_err());
        assert!(entry_path("manifest.json").is_err());
        assert!(valid_archive_name(&format!("0000001234567890-{id}.zip")));
        assert!(!valid_archive_name("../other.zip"));
    }
}
