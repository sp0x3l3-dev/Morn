//! The same public, data-only feed is downloaded for everyone. Matching happens
//! locally, after verifying the active Java profile. No profile is sent to GitHub.
mod cards;
pub(in crate::engine) mod sender;
use super::*;
use sha2::{Digest, Sha256};
use std::collections::{HashMap, HashSet};
use std::time::Instant;

const URL: &str = "https://raw.githubusercontent.com/sp0x3l3-dev/Morn/main/live/ledger.json";
const LIMIT: usize = 1 << 20;
const NEW_YEAR: &str = "new-year-2027";

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Feed {
    schema: u32,
    gifts: Vec<Gift>,
}

#[derive(Clone, Copy, Debug, Default, Deserialize, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
enum Kind {
    #[default]
    Give,
    Remove,
    Undo,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Eq)]
#[serde(deny_unknown_fields)]
pub(in crate::engine) struct Gift {
    id: String,
    target: String,
    coins: i32,
    #[serde(default)]
    kind: Kind,
    original: Option<String>,
    #[serde(skip)]
    card: Option<cards::Card>,
}

fn parse(bytes: &[u8]) -> Result<Vec<Gift>> {
    ensure!(bytes.len() <= LIMIT, "Gift list too large");
    let feed: Feed = serde_json::from_slice(bytes)?;
    ensure!(feed.schema == 2, "Unknown coin history format");
    let mut originals = HashMap::new();
    let mut reversed = HashSet::new();
    let mut ids = HashSet::new();
    for gift in &feed.gifts {
        ensure!(
            (1..=64).contains(&gift.id.len())
                && gift
                    .id
                    .bytes()
                    .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == b'-')
                && ids.insert(&gift.id)
                && gift.coins > 0,
            "Invalid or duplicate gift"
        );
        ensure!(
            gift.target == "all"
                || (gift.target.len() == 64
                    && gift
                        .target
                        .bytes()
                        .all(|c| c.is_ascii_hexdigit() && !c.is_ascii_uppercase())),
            "Invalid gift recipient"
        );
        match gift.kind {
            Kind::Give => {
                ensure!(gift.original.is_none(), "Unexpected gift reference");
                if gift.target != "all" {
                    originals.insert(&gift.id, (&gift.target, gift.coins));
                }
            }
            Kind::Remove => {
                ensure!(
                    gift.target != "all" && gift.original.is_none(),
                    "Invalid deduction"
                );
            }
            Kind::Undo => {
                let id = gift.original.as_ref().context("Missing original gift")?;
                ensure!(
                    originals.get(id) == Some(&(&gift.target, gift.coins)) && reversed.insert(id),
                    "Unknown, mismatched or already reversed gift"
                );
            }
        }
        if gift.id == NEW_YEAR {
            ensure!(
                gift.target == "all" && gift.coins == 50,
                "Unexpected New Year gift"
            );
        }
    }
    Ok(feed.gifts)
}

fn fetch(c: &Context) -> Result<Vec<Gift>> {
    let response = net::checked(c.http()?.get(URL).timeout(Duration::from_secs(5)).send())?;
    ensure!(response.url().as_str() == URL, "Unexpected gift origin");
    let mut gifts = parse(&net::data(response, LIMIT as u64)?)?;
    cards::load(c, &mut gifts)?;
    Ok(gifts)
}

struct Cache {
    checked: Instant,
    gifts: Arc<Vec<Gift>>,
}

// Several screens read the same balance. Keep network I/O outside SQLite
// transactions. A failed request or malformed feed cannot block daily rewards.
pub(in crate::engine) fn current(c: &Context) -> Arc<Vec<Gift>> {
    static CACHE: Mutex<Option<Cache>> = Mutex::new(None);
    let Ok(mut state) = CACHE.lock() else {
        return Arc::default();
    };
    if let Some(cache) = &*state {
        if cache.checked.elapsed() < Duration::from_secs(240) {
            return cache.gifts.clone();
        }
    }
    let gifts = Arc::new(fetch(c).unwrap_or_default());
    *state = Some(Cache {
        checked: Instant::now(),
        gifts: gifts.clone(),
    });
    gifts
}

fn recipient(id: Uuid) -> String {
    let input = format!("morn-coins-v1:{}", id.simple());
    format!("{:x}", Sha256::digest(input.as_bytes()))
}

pub(in crate::engine) fn receive(
    db: &Connection,
    profile: &str,
    seconds: i64,
    gifts: &[Gift],
) -> Result<Value> {
    let id = Uuid::parse_str(profile)?;
    let key = id.to_string();
    let target = recipient(id);
    let tx = db.unchecked_transaction()?;
    let mut result = visit(&tx, &key, seconds)?;
    let initial = balance(&tx, &key)?.0;
    let mut points = initial;
    let mut coins = 0_i64;
    let mut removed = 0_i64;
    let mut new_year = 0;
    let mut cards = Vec::new();
    let cancelled: HashSet<&str> = gifts
        .iter()
        .filter(|g| g.target == target && g.kind == Kind::Undo)
        .filter_map(|g| g.original.as_deref())
        .collect();
    let mut unclaimed = HashSet::new();
    // Apply events in published order. An offline deduction cannot take a later
    // gift. Consume both receipts for an unclaimed, cancelled gift without ever
    // making its value available. Reuse the pre-0.9.43 positive receipts.
    for gift in gifts {
        if gift.target != "all" && gift.target != target {
            continue;
        }
        let amount = i64::from(gift.coins);
        if gift.kind == Kind::Give {
            let fresh = tx
                .prepare_cached(
                    "INSERT INTO coin_receipts(profile, gift_id, coins) VALUES (?1, ?2, ?3)
                 ON CONFLICT(profile, gift_id) DO NOTHING",
                )?
                .execute(params![key, gift.id, gift.coins])?;
            if fresh == 0 {
                continue;
            }
            if cancelled.contains(gift.id.as_str()) {
                unclaimed.insert(gift.id.as_str());
                continue;
            }
            points += amount;
            ensure!(
                points <= 9_007_199_254_740_991,
                "Coin balance limit reached"
            );
            coins += amount;
            if let Some(card) = &gift.card {
                cards.push(json!({"coins":gift.coins,"design":card}));
            }
            if gift.id == NEW_YEAR {
                new_year = gift.coins;
            }
            continue;
        }

        let mut debit = amount.min(points);
        if let Some(original) = &gift.original {
            let paid: Option<i64> = tx
                .query_row(
                    "SELECT coins FROM coin_receipts WHERE profile = ?1 AND gift_id = ?2",
                    params![key, original],
                    |row| row.get(0),
                )
                .optional()?;
            if paid != Some(amount) || unclaimed.contains(original.as_str()) {
                debit = 0;
            }
        }
        let fresh = tx
            .prepare_cached(
                "INSERT INTO coin_adjustments(profile, receipt, original, requested, removed)
             VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT DO NOTHING",
            )?
            .execute(params![key, gift.id, gift.original, amount, debit])?;
        if fresh == 1 {
            points -= debit;
            removed += debit;
        }
    }
    if points != initial {
        tx.execute(
            "UPDATE creator_rewards SET points = ?2 WHERE profile = ?1",
            params![key, points],
        )?;
        result["points"] = json!(points);
    }
    if coins > 0 {
        result["gift"] = json!({"coins": coins, "newYear": new_year});
        if !cards.is_empty() {
            result["gift"]["cards"] = json!(cards);
        }
    }
    if removed > 0 {
        result["removed"] = json!(removed);
    }
    tx.commit()?;
    Ok(result)
}

#[cfg(test)]
mod tests {
    use super::*;

    const PLAYER: &str = "00112233445546778899aabbccddeeff";
    const TARGET: &str = "4c5ca893a6193fde3c2bebbd16ad272794790078277b96b50e3ef735e88dbe45";

    #[test]
    fn public_and_private_gifts_stack_once_without_changing_daily_rewards() -> Result<()> {
        let id = Uuid::parse_str(PLAYER)?;
        assert_eq!(recipient(id), TARGET);
        let file = tempfile::NamedTempFile::new()?;
        let db = Connection::open(file.path())?;
        db.execute_batch(SCHEMA)?;
        parse(include_bytes!("../../../../live/ledger.json"))?;
        let mut gifts = vec![Gift {
            id: NEW_YEAR.into(),
            target: "all".into(),
            coins: 50,
            kind: Kind::Give,
            original: None,
            card: None,
        }];
        gifts.push(Gift {
            id: "thank-you".into(),
            target: TARGET.into(),
            coins: 250,
            kind: Kind::Give,
            original: None,
            card: None,
        });
        let first = receive(&db, PLAYER, 0, &gifts)?;
        assert_eq!(first["points"], 310);
        assert_eq!(first["credited"], true);
        assert_eq!(first["gift"], json!({"coins": 300, "newYear": 50}));
        assert_eq!(unlock(&db, PLAYER)?["points"], 10);
        drop(db);
        let db = Connection::open(file.path())?;
        let replay = receive(&db, &id.to_string(), 0, &gifts)?;
        assert_eq!(replay["points"], 10);
        assert_eq!(replay["owned"], true);
        assert_eq!(replay["credited"], false);
        assert!(replay["gift"].is_null());
        assert_eq!(receive(&db, PLAYER, 86400, &gifts)?["points"], 20);
        let other = Uuid::new_v4().to_string();
        assert_eq!(receive(&db, &other, 0, &[])?["points"], 10);
        let late = receive(&db, &other, 0, &gifts)?;
        assert_eq!(late["points"], 60);
        assert_eq!(late["credited"], false);
        assert_eq!(late["gift"]["coins"], 50);
        Ok(())
    }

    #[test]
    fn invalid_feeds_are_rejected_as_a_whole() {
        let valid = json!({"id":"one","target":"all","coins":1});
        for bad in [
            valid.clone(),
            json!({"id":"two","target":"all","coins":0}),
            json!({"id":"two","target":"all","coins":-5}),
            json!({"id":"two","target":"all","coins":2147483648_i64}),
            json!({"id":"two","target":"username","coins":2}),
            json!({"id":NEW_YEAR,"target":"all","coins":5}),
            json!({"id":"two","target":"all","coins":2,"url":"https://example.org"}),
        ] {
            let input = json!({"schema":2,"gifts":[valid, bad]}).to_string();
            assert!(parse(input.as_bytes()).is_err());
        }
        assert!(parse(&vec![0; LIMIT + 1]).is_err());
    }

    fn sample(events: Value) -> Result<Vec<Gift>> {
        parse(&serde_json::to_vec(&json!({"schema":2, "gifts":events}))?)
    }

    #[test]
    fn undo_uses_original_receipts_and_never_debits_unclaimed_gifts() -> Result<()> {
        let gifts = sample(json!([
            {"id":"a", "target":TARGET, "coins":100},
            {"id":"b", "target":TARGET, "coins":100, "kind":"undo", "original":"a"}
        ]))?;
        let db = Connection::open_in_memory()?;
        db.execute_batch(SCHEMA)?;
        assert_eq!(receive(&db, PLAYER, 0, &gifts[..1])?["points"], 110);
        let result = receive(&db, PLAYER, 0, &gifts)?;
        assert_eq!(result["points"], 10);
        assert_eq!(result["removed"], 100);
        assert_eq!(receive(&db, PLAYER, 86400, &gifts)?["points"], 20);
        let fresh = Connection::open_in_memory()?;
        fresh.execute_batch(SCHEMA)?;
        let result = receive(&fresh, PLAYER, 0, &gifts)?;
        assert_eq!(result["points"], 10);
        assert!(result["gift"].is_null() && result["removed"].is_null());
        assert_eq!(receive(&fresh, PLAYER, 0, &gifts[..1])?["points"], 10);
        Ok(())
    }

    #[test]
    fn zero_floor_preserves_later_gifts_and_other_profiles_across_restarts() -> Result<()> {
        let gifts = sample(json!([
            {"id":"a", "target":TARGET, "coins":300},
            {"id":"b", "target":TARGET, "coins":300, "kind":"undo", "original":"a"},
            {"id":"c", "target":TARGET, "coins":500, "kind":"remove"},
            {"id":"d", "target":TARGET, "coins":27},
            {"id":"e", "target":TARGET, "coins":8, "kind":"remove"}
        ]))?;
        let file = tempfile::NamedTempFile::new()?;
        let db = Connection::open(file.path())?;
        db.execute_batch(SCHEMA)?;
        receive(&db, PLAYER, 0, &gifts[..1])?;
        assert_eq!(unlock(&db, PLAYER)?["points"], 10);
        let result = receive(&db, PLAYER, 0, &gifts)?;
        assert_eq!(result["removed"], 18);
        assert_eq!(result["points"], 19);
        assert_eq!(result["owned"], true);
        drop(db);
        let db = Connection::open(file.path())?;
        let replay = receive(&db, PLAYER, 86400, &gifts)?;
        assert_eq!(replay["points"], 29);
        assert!(replay["removed"].is_null());
        let other = Uuid::new_v4().to_string();
        assert_eq!(receive(&db, &other, 0, &gifts)?["points"], 10);
        Ok(())
    }

    #[test]
    fn reject_blanket_debits_forged_undo_and_repeat_undo() {
        let credit = json!({"id":"a","target":TARGET,"coins":7});
        let undo = json!({"id":"b","target":TARGET,"kind":"undo","original":"a","coins":7});
        for bad in [
            json!({"id":"r","kind":"remove","target":"all","coins":7}),
            json!({"id":"r","kind":"remove","target":TARGET,"coins":0}),
            json!({"id":"r","kind":"undo","target":TARGET,"original":"a","coins":8}),
            json!({"id":"r","kind":"undo","target":"0".repeat(64),"original":"a","coins":7}),
            json!({"id":"r","kind":"undo","target":TARGET,"original":"missing","coins":7}),
        ] {
            assert!(sample(json!([credit, bad])).is_err());
        }
        let mut duplicate = undo.clone();
        duplicate["id"] = json!("c");
        assert!(sample(json!([credit, undo, duplicate])).is_err());
        assert!(sample(json!([undo, credit])).is_err());
    }

    #[test]
    fn failed_deduction_does_not_consume_the_receipt() -> Result<()> {
        let db = Connection::open_in_memory()?;
        db.execute_batch(SCHEMA)?;
        visit(&db, PLAYER, 0)?;
        db.execute_batch(
            "CREATE TRIGGER fail BEFORE UPDATE OF points ON creator_rewards
             BEGIN SELECT RAISE(ABORT, 'test'); END;",
        )?;
        let change = sample(json!([{"id":"r","kind":"remove","target":TARGET,"coins":12}]))?;
        assert!(receive(&db, PLAYER, 0, &change).is_err());
        db.execute_batch("DROP TRIGGER fail")?;
        assert_eq!(receive(&db, PLAYER, 0, &change)?["points"], 0);
        assert_eq!(receive(&db, PLAYER, 86400, &change)?["points"], 10);
        Ok(())
    }

    #[test]
    fn a_failed_credit_does_not_consume_the_receipt() -> Result<()> {
        let db = Connection::open_in_memory()?;
        db.execute_batch(SCHEMA)?;
        visit(&db, PLAYER, 0)?;
        db.execute_batch(
            "CREATE TRIGGER fail_credit BEFORE UPDATE OF points ON creator_rewards
             BEGIN SELECT RAISE(ABORT, 'test'); END;",
        )?;
        let gifts = parse(br#"{"schema":2,"gifts":[{"id":"test","target":"all","coins":7}]}"#)?;
        assert!(receive(&db, PLAYER, 0, &gifts).is_err());
        db.execute_batch("DROP TRIGGER fail_credit")?;
        assert_eq!(receive(&db, PLAYER, 0, &gifts)?["points"], 17);
        Ok(())
    }
}
