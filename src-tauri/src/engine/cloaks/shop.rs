//! Read only validated data from the Morn feed. A client can confirm a price but cannot set it.
use super::*;

const URL: &str = "https://raw.githubusercontent.com/sp0x3l3-dev/Morn/main/live/shop.json";
const BUNDLED: &[u8] = include_bytes!("../../../../live/shop.json");

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct Outfit {
    custom_id: String,
    name: String,
    description: String,
    back: bool,
    price: i64,
    group: String,
    slot: String,
    bone: String,
    boxes: Vec<[f64; 10]>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Feed {
    schema: u8,
    items: Vec<Outfit>,
}

fn parse(bytes: &[u8]) -> Result<Vec<Value>> {
    ensure!(bytes.len() <= 512 * 1024, "Oversized outfit feed");
    let feed: Feed = serde_json::from_slice(bytes)?;
    ensure!(
        feed.schema == 1 && (1..=32).contains(&feed.items.len()),
        "Invalid outfit feed"
    );
    let mut ids = std::collections::HashSet::new();
    let mut result = Vec::new();
    for item in feed.items {
        let id = Uuid::parse_str(&item.custom_id)?;
        validate_name(&item.name)?;
        validate_name(&item.description)?;
        ensure!(
            id.get_version_num() == 5
                && item.custom_id == id.to_string()
                && item.custom_id != creator::CAPE
                && ids.insert(id)
                && item.group == "Outfits"
                && item.slot == "outfit"
                && item.bone == "suit"
                && (1..=100_000).contains(&item.price)
                && (1..=256).contains(&item.boxes.len()),
            "Invalid outfit"
        );
        for b in &item.boxes {
            ensure!(
                b[..3].iter().all(|x| x.abs() <= 24.0)
                    && b[3..6].iter().all(|n| (0.05..=16.0).contains(n))
                    && (0.0..=16777215.0).contains(&b[6])
                    && (10.0..=22.0).contains(&b[7])
                    && b[8] == -1.0
                    && (0.0..=4.0).contains(&b[9])
                    && b[6..].iter().all(|n| n.fract() == 0.0),
                "Invalid outfit geometry"
            );
        }
        result.push(serde_json::to_value(item)?);
    }
    Ok(result)
}

pub(super) fn items(db: &Connection) -> Result<Vec<Value>> {
    let cached: Option<Vec<u8>> = db
        .query_row("SELECT data FROM outfit_feed WHERE id=1", [], |row| {
            row.get(0)
        })
        .optional()?;
    if let Some(offers) = cached.and_then(|raw| parse(&raw).ok()) {
        return Ok(offers);
    }
    parse(BUNDLED)
}

fn install(db: &Connection, bytes: &[u8]) -> Result<Vec<Value>> {
    let fresh = parse(bytes)?;
    for old in items(db)? {
        ensure!(
            fresh.iter().any(|new| new["customId"] == old["customId"]),
            "The feed cannot remove an existing unlock"
        );
    }
    db.execute(
        "INSERT INTO outfit_feed(id,data) VALUES(1,?1)
         ON CONFLICT(id) DO UPDATE SET data=excluded.data WHERE data!=excluded.data",
        [bytes],
    )?;
    Ok(fresh)
}

pub(super) fn refresh(c: &Context) -> Result<Vec<Value>> {
    let fetch = || -> Result<Vec<Value>> {
        ensure!(!c.offline, "Offline");
        let res = net::checked(c.http()?.get(URL).timeout(Duration::from_secs(6)).send())?;
        ensure!(res.url().as_str() == URL, "Unexpected shop origin");
        install(&c.db, &net::data(res, 512 * 1024)?)
    };
    fetch().or_else(|_| items(&c.db))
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

pub(super) fn buy(db: &Connection, profile: &str, key: &str, quoted: i64) -> Result<()> {
    let tx = db.unchecked_transaction()?;
    let cost = items(&tx)?
        .iter()
        .find(|item| item["customId"] == key)
        .and_then(|item| item["price"].as_i64())
        .filter(|cost| *cost > 0)
        .context("Unknown shop item")?;
    let id = Uuid::parse_str(profile)?;
    if id.simple().to_string() == auth::OWNER {
        return Ok(());
    }
    ensure!(cost == quoted, "The price changed. Review the new price.");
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
    let mut all = items(db)?;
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
    fn validate_live_changes_and_retain_last_good_prices() -> Result<()> {
        let db = Connection::open_in_memory()?;
        db.execute_batch(creator::SCHEMA)?;
        let mut data: Value = serde_json::from_slice(BUNDLED)?;
        data["items"][0]["price"] = json!(200);
        install(&db, &serde_json::to_vec(&data)?)?;
        data["items"][0]["boxes"][0][7] = json!(80);
        assert!(install(&db, &serde_json::to_vec(&data)?).is_err());
        assert_eq!(items(&db)?[0]["price"], 200);
        Ok(())
    }

    #[test]
    fn purchases_are_atomic_per_profile_and_never_debit_twice() -> Result<()> {
        let db = Connection::open_in_memory()?;
        db.execute_batch(creator::SCHEMA)?;
        let player = Uuid::new_v4();
        let profile = player.to_string();
        let other = Uuid::new_v4().to_string();
        let dir = tempfile::tempdir()?;
        let all = items(&db)?;
        let key = string(&all[0], "customId")?;
        let cost = all[0]["price"].as_i64().unwrap();
        assert!(buy(&db, &profile, "fake", cost).is_err());
        assert!(buy(&db, &profile, key, cost).is_err());
        assert!(!owned(&db, &profile, key)?);
        assert!(equip(dir.path(), &models(&db, &profile)?, &json!(key)).is_err());
        db.execute(
            "INSERT INTO creator_rewards(profile,last_day,points) VALUES (?1,1,?2)",
            params![profile, cost * 2],
        )?;
        assert!(buy(&db, &profile, key, cost - 1).is_err());
        buy(&db, &profile, key, cost)?;
        buy(&db, &player.simple().to_string(), key, cost)?;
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
