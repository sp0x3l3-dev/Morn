//! Fixed-price local unlocks. IPC provides an item ID, never a price or model.
use super::*;

pub(super) fn items() -> Result<Vec<Value>> {
    Ok(serde_json::from_str(include_str!(
        "../../../../companion/shop.json"
    ))?)
}

fn owned(db: &Connection, profile: &str, key: &str) -> Result<bool> {
    let id = Uuid::parse_str(profile)?;
    if id.simple().to_string() == auth::OWNER {
        return Ok(true);
    }
    Ok(db.query_row(
        "SELECT EXISTS(SELECT 1 FROM locker_purchases WHERE profile=?1 AND item=?2)",
        params![id.to_string(), key],
        |row| row.get(0),
    )?)
}

pub(super) fn buy(db: &Connection, profile: &str, key: &str) -> Result<()> {
    let cost = items()?
        .iter()
        .find(|item| item["customId"] == key)
        .and_then(|item| item["price"].as_i64())
        .filter(|cost| *cost > 0)
        .context("Unknown shop item")?;
    let id = Uuid::parse_str(profile)?;
    if id.simple().to_string() == auth::OWNER {
        return Ok(());
    }
    let tx = db.unchecked_transaction()?;
    let inserted = tx.execute(
        "INSERT OR IGNORE INTO locker_purchases(profile, item) VALUES (?1, ?2)",
        params![id.to_string(), key],
    )?;
    if inserted == 1 {
        let debited = tx.execute(
            "UPDATE creator_rewards SET points = points - ?2 WHERE profile = ?1 AND points >= ?2",
            params![id.to_string(), cost],
        )?;
        ensure!(debited == 1, "You need more Morn coins.");
    }
    tx.commit()?;
    Ok(())
}

pub(super) fn models(db: &Connection, profile: &str) -> Result<Vec<Value>> {
    let mut all = items()?;
    for item in &mut all {
        let key = string(item, "customId")?;
        let locked = !owned(db, profile, key)?;
        item["remoteOnly"] = json!(locked);
    }
    Ok(all)
}

fn unlocked(items: &[Value], key: &str) -> bool {
    items
        .iter()
        .any(|item| item["customId"] == key && item["remoteOnly"] == false)
}

pub(super) fn equip(dir: &Path, items: &[Value], selection: &Value) -> Result<()> {
    let key = if selection.is_null() {
        ""
    } else {
        let key = selection.as_str().context("Invalid item")?;
        ensure!(unlocked(items, key), "Unlock this item first.");
        key
    };
    atomic(dir, "shop.txt", key.as_bytes())
}

pub(super) fn describe(dir: &Path, items: &[Value], mut result: Value) -> Result<Value> {
    let key = read_selection(dir, "shop.txt")?;
    result["shopEquipped"] = json!(key.filter(|id| unlocked(items, id)));
    result["shopOwned"] = items
        .iter()
        .filter(|item| item["remoteOnly"] == false)
        .map(|item| item["customId"].clone())
        .collect::<Vec<_>>()
        .into();
    Ok(result)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn purchases_are_atomic_per_profile_and_never_debit_twice() -> Result<()> {
        let db = Connection::open_in_memory()?;
        db.execute_batch(creator::SCHEMA)?;
        let player = Uuid::new_v4();
        let profile = player.to_string();
        let other = Uuid::new_v4().to_string();
        let dir = tempfile::tempdir()?;
        let all = items()?;
        let key = string(&all[0], "customId")?;
        let cost = all[0]["price"].as_i64().unwrap();
        assert!(buy(&db, &profile, "fake").is_err());
        assert!(buy(&db, &profile, key).is_err());
        assert!(!owned(&db, &profile, key)?);
        assert!(equip(dir.path(), &models(&db, &profile)?, &json!(key)).is_err());
        db.execute(
            "INSERT INTO creator_rewards(profile,last_day,points) VALUES (?1,1,?2)",
            params![profile, cost * 2],
        )?;
        buy(&db, &profile, key)?;
        buy(&db, &player.simple().to_string(), key)?;
        let points: i64 = db.query_row("SELECT points FROM creator_rewards", [], |r| r.get(0))?;
        assert_eq!(points, cost);
        assert!(!owned(&db, &other, key)?);
        assert!(owned(&db, auth::OWNER, key)?);
        let purchased = models(&db, &profile)?;
        equip(dir.path(), &purchased, &json!(key))?;
        let state = describe(dir.path(), &purchased, json!({}))?;
        assert_eq!(state["shopEquipped"], key);
        assert_eq!(state["shopOwned"], json!([key]));
        equip(dir.path(), &purchased, &Value::Null)?;
        assert_eq!(read_selection(dir.path(), "shop.txt")?, None);
        Ok(())
    }
}
