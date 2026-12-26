use super::*;

pub const SCHEMA: &str = "CREATE TABLE IF NOT EXISTS play_sessions (
    instance TEXT NOT NULL, name TEXT NOT NULL, version TEXT NOT NULL, loader TEXT NOT NULL,
    started INTEGER NOT NULL, seconds INTEGER NOT NULL CHECK(seconds >= 0),
    outcome TEXT NOT NULL CHECK(outcome IN ('closed', 'crash', 'stopped'))
);";

fn enabled(db: &Connection) -> Result<bool> {
    Ok(db.query_row(
        "SELECT NOT EXISTS(SELECT 1 FROM settings WHERE key='pause-activity' AND value='1')",
        [],
        |r| r.get(0),
    )?)
}

pub fn record(db: &Connection, i: &Instance, seconds: u64, outcome: &str) -> Result<()> {
    if enabled(db)? {
        db.execute(
            "INSERT INTO play_sessions(instance,name,version,loader,started,seconds,outcome)
             VALUES(?1,?2,?3,?4,?5,?6,?7)",
            params![
                i.id,
                i.name,
                i.version,
                i.loader,
                i.last_played,
                seconds,
                outcome
            ],
        )?;
    }
    Ok(())
}

pub fn read(db: &Connection) -> Result<Value> {
    let mut query = db.prepare(
        "SELECT rowid,instance,name,version,loader,started,seconds,outcome
         FROM play_sessions ORDER BY rowid DESC",
    )?;
    let sessions = query
        .query_map([], |r| {
            Ok(json!({
                "id": r.get::<_,i64>(0)?,
                "instance": r.get::<_,String>(1)?,
                "name": r.get::<_,String>(2)?,
                "version": r.get::<_,String>(3)?,
                "loader": r.get::<_,String>(4)?,
                "start": r.get::<_,i64>(5)?,
                "seconds": r.get::<_,i64>(6)?,
                "outcome": r.get::<_,String>(7)?
            }))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(json!({"enabled":enabled(db)?, "sessions":sessions}))
}

pub fn configure(db: &Connection, args: &Value) -> Result<()> {
    if args["clear"] == true {
        db.execute("DELETE FROM play_sessions", [])?;
    } else {
        let on = args["enabled"]
            .as_bool()
            .context("Choose whether to record sessions")?;
        db.execute(
            "INSERT OR REPLACE INTO settings(key,value) VALUES('pause-activity',?1)",
            [if on { "0" } else { "1" }],
        )?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sessions_preserve_the_launch_details_but_not_launch_arguments() -> Result<()> {
        let db = Connection::open_in_memory()?;
        db.execute_batch("CREATE TABLE settings(key TEXT PRIMARY KEY,value TEXT);")?;
        db.execute_batch(SCHEMA)?;
        db.execute_batch(SCHEMA)?;
        let mut i = Instance {
            id: "abc".into(),
            name: "PVP".into(),
            loader: "Fabric".into(),
            version: "1.21".into(),
            last_played: 100,
            quick: "server:private".into(),
            env: "private".into(),
            ..Default::default()
        };
        record(&db, &i, 123, "closed")?;
        i.version = "1.22".into();
        record(&db, &i, 5, "crash")?;
        configure(&db, &json!({"enabled":false}))?;
        record(&db, &i, 55, "stopped")?;
        let data = read(&db)?;
        assert_eq!(items(&data["sessions"]).len(), 2);
        assert_eq!(data["sessions"][1]["version"], "1.21");
        assert_eq!(data["sessions"][0]["outcome"], "crash");
        assert_eq!(data["sessions"][1]["seconds"], 123);
        assert!(!data.to_string().contains("private"));
        assert!(configure(&db, &json!({})).is_err());
        configure(&db, &json!({"clear":true}))?;
        assert!(items(&read(&db)?["sessions"]).is_empty());
        assert!(!enabled(&db)?);
        configure(&db, &json!({"enabled":true}))?;
        record(&db, &i, 55, "stopped")?;
        assert_eq!(read(&db)?["sessions"][0]["outcome"], "stopped");
        Ok(())
    }
}
