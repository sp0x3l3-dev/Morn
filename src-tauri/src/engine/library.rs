use super::*;

const STARTERS: [(&str, &str, &str); 3] = [
    ("Survival", "Fabric", "1.21.11"),
    ("PvP Practice", "Vanilla", "1.21.11"),
    ("Modded Test", "NeoForge", "1.21.1"),
];

fn unused(path: &Path) -> Result<bool> {
    let mut count = 0;
    for item in fs::read_dir(path)? {
        let entry = item?;
        if !entry.file_type()?.is_dir()
            || !matches!(
                entry.file_name().to_str(),
                Some("mods" | "resourcepacks" | "shaderpacks" | "saves" | "config")
            )
            || fs::read_dir(entry.path())?.next().is_some()
        {
            return Ok(false);
        }
        count += 1;
    }
    Ok(count == 5)
}

// Older versions created the three folders together, but used random UUIDs.
// A version edit can change a row's SQLite rowid. In that case also require
// two original siblings and a matching folder creation time.
pub(super) fn migrate(db: &Connection, root: &Path) -> Result<()> {
    let pending: bool = db.query_row(
        "SELECT EXISTS(SELECT 1 FROM settings WHERE key='starter.v1' AND value='1')
         AND NOT EXISTS(SELECT 1 FROM settings WHERE key='starter.retired')",
        [],
        |r| r.get(0),
    )?;
    if !pending {
        return Ok(());
    }
    let tx = db.unchecked_transaction()?;
    if tx.execute(
        "INSERT OR IGNORE INTO settings VALUES('starter.retired','1')",
        [],
    )? == 0
    {
        return Ok(());
    }
    let mut candidates = Vec::new();
    let mut stmt = tx.prepare("SELECT rowid,id,body FROM instances")?;
    let mut rows = stmt.query([])?;
    while let Some(row) = rows.next()? {
        let i: Instance = serde_json::from_str(&row.get::<_, String>(2)?)?;
        let Some(slot) = STARTERS
            .iter()
            .position(|&(n, l, _)| i.name == n && i.loader == l)
        else {
            continue;
        };
        if i.id != row.get::<_, String>(1)? || Uuid::parse_str(&i.id).is_err() {
            continue;
        }
        let original = row.get::<_, i64>(0)? == slot as i64 + 1 && i.version == STARTERS[slot].2;
        let Ok(folder) = safe(root, &format!("instances/{}", i.id)) else {
            continue;
        };
        let created = folder.metadata().and_then(|s| s.created()).ok();
        candidates.push((i, slot, original, created, folder));
    }
    drop(rows);
    drop(stmt);
    for (i, slot, original, created, folder) in &candidates {
        if candidates
            .iter()
            .filter(|(_, s, _, _, _)| s == slot)
            .count()
            != 1
        {
            continue;
        }
        let siblings = candidates
            .iter()
            .filter(|(_, s, anchor, time, _)| {
                *anchor
                    && s != slot
                    && created.zip(*time).is_some_and(|(a, b)| {
                        a.max(b)
                            .duration_since(a.min(b))
                            .is_ok_and(|age| age <= Duration::from_secs(2))
                    })
            })
            .count();
        if (*original && siblings == 0) || (!original && siblings != 2) {
            continue;
        }
        let empty = Instance {
            id: i.id.clone(),
            name: i.name.clone(),
            loader: i.loader.clone(),
            version: i.version.clone(),
            automatic_backup: true,
            ..Default::default()
        };
        if i != &empty || !unused(folder).unwrap_or(false) {
            continue;
        }
        tx.execute(
            "INSERT OR IGNORE INTO archived_instances(id) VALUES(?1)",
            [&i.id],
        )?;
    }
    tx.commit()?;
    Ok(())
}

pub(super) fn archived(db: &Connection) -> Result<Vec<Value>> {
    let mut stmt = db.prepare(
        "SELECT body FROM instances JOIN archived_instances USING(id) ORDER BY instances.rowid",
    )?;
    let mut items = vec![];
    let mut rows = stmt.query([])?;
    while let Some(row) = rows.next()? {
        let i: Instance = serde_json::from_str(&row.get::<_, String>(0)?)?;
        items.push(json!({"id":i.id,"name":i.name,"loader":i.loader,"version":i.version}));
    }
    Ok(items)
}

pub(super) fn set_archived(db: &Connection, id: &str, hidden: bool) -> Result<()> {
    Uuid::parse_str(id)?;
    let statement = if hidden {
        "INSERT OR IGNORE INTO archived_instances SELECT id FROM instances WHERE id=?1"
    } else {
        "DELETE FROM archived_instances WHERE id=?1"
    };
    ensure!(
        db.execute(statement, [id])? == 1,
        "The instance is no longer available in this list."
    );
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn fixture() -> (Connection, tempfile::TempDir, Vec<Instance>) {
        let db = Connection::open_in_memory().unwrap();
        db.execute_batch(
            "CREATE TABLE settings(key TEXT PRIMARY KEY, value TEXT);
            CREATE TABLE instances(id TEXT PRIMARY KEY,body TEXT);
            CREATE TABLE archived_instances(id TEXT PRIMARY KEY);
            INSERT INTO settings VALUES ('starter.v1','1');",
        )
        .unwrap();
        let dir = tempfile::tempdir().unwrap();
        let mut instances = vec![];
        for (name, loader, version) in STARTERS.into_iter().chain([
            ("PVP", "Fabric", "1.21.11"),
            ("My vanilla", "Vanilla", "1.21.11"),
        ]) {
            let i = Instance {
                id: Uuid::new_v4().to_string(),
                name: name.into(),
                loader: loader.into(),
                version: version.into(),
                automatic_backup: true,
                ..Default::default()
            };
            db.execute(
                "INSERT INTO instances VALUES(?1,?2)",
                params![i.id, serde_json::to_string(&i).unwrap()],
            )
            .unwrap();
            for sub in ["mods", "config", "saves", "resourcepacks", "shaderpacks"] {
                fs::create_dir_all(dir.path().join("instances").join(&i.id).join(sub)).unwrap();
            }
            instances.push(i);
        }
        (db, dir, instances)
    }

    #[test]
    fn migration_is_reversible_and_never_runs_twice() {
        let (db, dir, list) = fixture();
        migrate(&db, dir.path()).unwrap();
        assert_eq!(all(&db).unwrap(), list[3..]);
        assert_eq!(archived(&db).unwrap().len(), 3);
        for i in &list[..3] {
            assert!(dir.path().join("instances").join(&i.id).is_dir());
            set_archived(&db, &i.id, false).unwrap();
        }
        migrate(&db, dir.path()).unwrap();
        assert_eq!(all(&db).unwrap(), list);
    }

    #[test]
    fn version_only_edit_can_be_identified_by_the_original_siblings() {
        let (db, dir, mut list) = fixture();
        list[0].version = "26.3".into();
        db.execute(
            "INSERT OR REPLACE INTO instances VALUES(?1,?2)",
            params![list[0].id, serde_json::to_string(&list[0]).unwrap()],
        )
        .unwrap();
        migrate(&db, dir.path()).unwrap();
        let has_times = dir.path().metadata().unwrap().created().is_ok();
        assert_eq!(archived(&db).unwrap().len(), if has_times { 3 } else { 0 });
        assert!(all(&db).unwrap().contains(&list[3]));
    }

    #[test]
    fn existing_play_files_and_custom_settings_survive() {
        let (db, dir, mut list) = fixture();
        let save = dir
            .path()
            .join("instances")
            .join(&list[0].id)
            .join("saves")
            .join("world");
        fs::write(&save, b"keep").unwrap();
        list[1].last_played = 1;
        list[2].pinned = true;
        for item in &list[1..3] {
            db.execute(
                "UPDATE instances SET body=?1 WHERE id=?2",
                params![serde_json::to_string(item).unwrap(), item.id],
            )
            .unwrap();
        }
        migrate(&db, dir.path()).unwrap();
        assert!(archived(&db).unwrap().is_empty());
        set_archived(&db, &list[0].id, true).unwrap();
        assert!(!all(&db).unwrap().contains(&list[0]));
        set_archived(&db, &list[0].id, false).unwrap();
        assert!(all(&db).unwrap().contains(&list[0]));
        assert_eq!(fs::read(&save).unwrap(), b"keep");
    }

    #[test]
    fn a_reused_name_and_slot_alone_do_not_establish_provenance() {
        let (db, dir, list) = fixture();
        db.execute("DELETE FROM instances WHERE rowid IN (2,3)", [])
            .unwrap();
        migrate(&db, dir.path()).unwrap();
        assert!(archived(&db).unwrap().is_empty());
        assert!(all(&db).unwrap().contains(&list[0]));
    }

    #[test]
    fn matching_names_without_legacy_marker_are_never_archived() {
        let (db, dir, list) = fixture();
        db.execute("DELETE FROM settings", []).unwrap();
        migrate(&db, dir.path()).unwrap();
        assert_eq!(all(&db).unwrap(), list);
    }
}
