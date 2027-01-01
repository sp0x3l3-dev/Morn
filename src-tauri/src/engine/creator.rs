//! Free creator rewards. The active Java profile is checked by cloaks::run.
//! Dates, price and reward size are local launcher decisions, never IPC arguments.
use super::*;

pub(super) mod gifts;

pub(super) const CAPE: &str = "ff13ad04-d275-562d-9831-416b09745f2b";
const DAILY: i64 = 10;
const COST: i64 = 300;
// Minecraft Java profile IDs, independent of display names and saved skins.
const VIDAVAFK: &str = "9f1cea93549b4273b43848f3519dc371";

pub(super) const SCHEMA: &str = "CREATE TABLE IF NOT EXISTS creator_rewards(
    profile TEXT PRIMARY KEY,
    last_day INTEGER NOT NULL,
    points INTEGER NOT NULL CHECK(points >= 0),
    vidavafk INTEGER NOT NULL DEFAULT 0 CHECK(vidavafk IN (0,1))
);
CREATE TABLE IF NOT EXISTS outfit_feed(
    id INTEGER PRIMARY KEY CHECK(id=1),
    data BLOB NOT NULL
);
CREATE TABLE IF NOT EXISTS locker_purchases(
    profile TEXT NOT NULL,
    item TEXT NOT NULL,
    PRIMARY KEY(profile, item)
);
CREATE TABLE IF NOT EXISTS coin_receipts(
    profile TEXT NOT NULL,
    gift_id TEXT NOT NULL,
    coins INTEGER NOT NULL CHECK(coins > 0),
    PRIMARY KEY(profile, gift_id)
);
CREATE TABLE IF NOT EXISTS coin_adjustments(
    profile TEXT NOT NULL,
    receipt TEXT NOT NULL,
    original TEXT,
    requested INTEGER NOT NULL CHECK(requested > 0),
    removed INTEGER NOT NULL CHECK(removed >= 0 AND removed <= requested),
    PRIMARY KEY(profile, receipt),
    UNIQUE(profile, original)
);";

fn balance(db: &Connection, profile: &str) -> Result<(i64, bool)> {
    let id = Uuid::parse_str(profile)?;
    let key = id.to_string();
    let (points, purchased): (i64, bool) = db
        .query_row(
            "SELECT points, vidavafk FROM creator_rewards WHERE profile = ?1",
            [key],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()?
        .unwrap_or_default();
    let simple = id.simple().to_string();
    Ok((
        points,
        purchased || simple == auth::OWNER || simple == VIDAVAFK,
    ))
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
    // Never debit included profiles, even if they have saved enough coins.
    // Keep all permanent unlocks from earlier versions at their original price.
    if owns(db, profile)? {
        return status(db, profile);
    }
    // A concurrent request must not be able to debit the same unlock twice.
    let changed = db.execute(
        "UPDATE creator_rewards SET points = points - ?2, vidavafk = 1
         WHERE profile = ?1 AND vidavafk = 0 AND points >= ?2",
        params![key, COST],
    )?;
    ensure!(
        changed == 1 || owns(db, profile)?,
        "Earn more coins before unlocking this bundle."
    );
    status(db, profile)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn owner_access_follows_the_verified_profile_and_preserves_purchases() -> Result<()> {
        let db = Connection::open_in_memory()?;
        db.execute_batch(SCHEMA)?;
        let current = "3394d324-e640-4501-8768-65da3bba284e";
        let previous = "ee9f25a8-443d-46ab-893e-7906168659fe";
        assert_eq!(balance(&db, current)?, (0, true));
        assert_eq!(unlock(&db, current)?["points"], 0);
        assert_eq!(balance(&db, previous)?, (0, false));
        assert!(unlock(&db, previous).is_err());
        assert!(owns(&db, "_sp0x3I_").is_err());
        db.execute(
            "INSERT INTO creator_rewards(profile, last_day, points, vidavafk) VALUES (?1, 7, 20, 1)",
            [previous],
        )?;
        assert_eq!(balance(&db, previous)?, (20, true));
        Ok(())
    }

    #[test]
    fn included_accounts_keep_their_coins_and_prior_purchases_still_work() -> Result<()> {
        let db = Connection::open_in_memory()?;
        db.execute_batch(SCHEMA)?;
        // A collaboration grants this bundle only. Never give its creator the owner role.
        assert_ne!(VIDAVAFK, auth::OWNER);
        assert_eq!(VIDAVAFK, "9f1cea93549b4273b43848f3519dc371");
        assert!(owns(&db, "VidavAFK").is_err());
        for id in [auth::OWNER, VIDAVAFK] {
            let canonical = Uuid::parse_str(id)?.to_string();
            assert_eq!(balance(&db, id)?, (0, true));
            assert_eq!(unlock(&db, &canonical)?["owned"], true);
            for day in 0..31 {
                visit(&db, id, day * 86_400)?;
            }
            assert_eq!(unlock(&db, &canonical)?["points"], 310);
            assert_eq!(balance(&db, id)?, (310, true));
        }
        let other = Uuid::new_v4().to_string();
        assert_eq!(balance(&db, &other)?, (0, false));
        db.execute(
            "INSERT INTO creator_rewards(profile, last_day, points, vidavafk) VALUES (?1, 7, 20, 1)",
            [&other],
        )?;
        assert_eq!(unlock(&db, &other)?["points"], 20);
        assert_eq!(balance(&db, &other)?, (20, true));
        Ok(())
    }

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
        let first = visit(&db, &profile, 86_399)?;
        assert_eq!(first["points"], 10);
        assert_eq!(first["credited"], true);
        assert_eq!(first["cost"], 300);
        assert_eq!(
            visit(&db, &a.simple().to_string(), 86_399)?["credited"],
            false
        );
        visit(&db, &profile, 86_400)?;
        visit(&db, &profile, 0)?;
        assert_eq!(balance(&db, &profile)?, (20, false));
        for day in 5..32 {
            visit(&db, &profile, day * 86_400)?;
        }
        assert!(unlock(&db, &profile).is_err());
        assert_eq!(balance(&db, &profile)?, (290, false));
        assert_eq!(visit(&db, &profile, 32 * 86_400)?["points"], 300);
        assert_eq!(unlock(&db, &profile)?["points"], 0);
        drop(db);
        let db = Connection::open(file.path())?;
        for day in 33..39 {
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
