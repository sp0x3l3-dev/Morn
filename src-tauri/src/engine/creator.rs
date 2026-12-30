//! Free creator rewards. The active Java profile is checked by cloaks::run.
//! Dates, price and reward size are local launcher decisions, never IPC arguments.
use super::*;

pub(super) const CAPE: &str = "ff13ad04-d275-562d-9831-416b09745f2b";
const DAILY: i64 = 10;
const COST: i64 = 50;

pub(super) const SCHEMA: &str = "CREATE TABLE IF NOT EXISTS creator_rewards(
    profile TEXT PRIMARY KEY,
    last_day INTEGER NOT NULL,
    points INTEGER NOT NULL CHECK(points >= 0),
    vidavafk INTEGER NOT NULL DEFAULT 0 CHECK(vidavafk IN (0,1))
);";

fn balance(db: &Connection, profile: &str) -> Result<(i64, bool)> {
    let key = Uuid::parse_str(profile)?.to_string();
    Ok(db
        .query_row(
            "SELECT points, vidavafk FROM creator_rewards WHERE profile = ?1",
            [key],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()?
        .unwrap_or_default())
}

pub(super) fn owns(db: &Connection, profile: &str) -> Result<bool> {
    Ok(balance(db, profile)?.1)
}

fn status(db: &Connection, profile: &str) -> Result<Value> {
    let (points, owned) = balance(db, profile)?;
    Ok(json!({
        "points": points, "owned": owned, "daily": DAILY, "cost": COST, "id": CAPE
    }))
}

pub(super) fn visit(db: &Connection, profile: &str, seconds: i64) -> Result<Value> {
    let key = Uuid::parse_str(profile)?.to_string();
    // At most one credit per UTC day even with concurrent windows, repeat
    // logins or a clock rollback. Skipped days award nothing and cost nothing.
    let credited = db.execute(
        "INSERT INTO creator_rewards(profile, last_day, points) VALUES (?1, ?2, ?3)
         ON CONFLICT(profile) DO UPDATE SET
            last_day = excluded.last_day, points = points + excluded.points
         WHERE excluded.last_day > creator_rewards.last_day",
        params![key, seconds.div_euclid(86_400), DAILY],
    )?;
    let mut result = status(db, profile)?;
    result["credited"] = json!(credited == 1);
    Ok(result)
}

pub(super) fn unlock(db: &Connection, profile: &str) -> Result<Value> {
    let key = Uuid::parse_str(profile)?.to_string();
    // The debit and the permanent unlock must succeed together. A retried
    // request for an already-owned cape returns its current balance.
    let changed = db.execute(
        "UPDATE creator_rewards SET points = points - ?2, vidavafk = 1
         WHERE profile = ?1 AND vidavafk = 0 AND points >= ?2",
        params![key, COST],
    )?;
    ensure!(
        changed == 1 || owns(db, profile)?,
        "Earn more points before unlocking this cape."
    );
    status(db, profile)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn visits_and_unlocks_are_account_scoped_and_idempotent() -> Result<()> {
        let file = tempfile::NamedTempFile::new()?;
        let db = Connection::open(file.path())?;
        db.execute_batch(SCHEMA)?;
        let a = Uuid::new_v4();
        let profile = a.to_string();
        let other = Uuid::new_v4().to_string();
        assert!(visit(&db, "guest", 0).is_err());
        assert!(unlock(&db, &profile).is_err());
        assert_eq!(visit(&db, &profile, 86_399)?["points"], 10);
        visit(&db, &a.simple().to_string(), 86_399)?;
        visit(&db, &profile, 86_400)?;
        visit(&db, &profile, 0)?;
        assert_eq!(balance(&db, &profile)?, (20, false));
        visit(&db, &profile, 5 * 86_400)?;
        visit(&db, &profile, 6 * 86_400)?;
        assert!(unlock(&db, &profile).is_err());
        assert_eq!(balance(&db, &profile)?, (40, false));
        visit(&db, &profile, 7 * 86_400)?;
        assert_eq!(unlock(&db, &profile)?["points"], 0);
        drop(db);
        let db = Connection::open(file.path())?;
        for day in 8..14 {
            visit(&db, &profile, day * 86_400)?;
        }
        assert_eq!(unlock(&db, &profile)?["points"], 60);
        assert!(owns(&db, &profile)?);
        assert_eq!(balance(&db, &other)?, (0, false));
        assert_eq!(visit(&db, &other, 86_400)?["points"], 10);
        assert!(unlock(&db, &other).is_err());
        Ok(())
    }
}
