//! The same public, data-only feed is downloaded for everyone. Matching happens
//! locally, after verifying the active Java profile. No profile is sent to GitHub.
pub(in crate::engine) mod sender;
use super::*;
use sha2::{Digest, Sha256};
use std::{collections::HashSet, time::Instant};

const URL: &str = "https://raw.githubusercontent.com/sp0x3l3-dev/Morn/main/live/coins.json";
const LIMIT: usize = 1 << 20;
const NEW_YEAR: &str = "new-year-2027";

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Feed {
    schema: u32,
    gifts: Vec<Gift>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(in crate::engine) struct Gift {
    id: String,
    target: String,
    coins: i32,
}

fn parse(bytes: &[u8]) -> Result<Vec<Gift>> {
    ensure!(bytes.len() <= LIMIT, "Gift list too large");
    let feed: Feed = serde_json::from_slice(bytes)?;
    ensure!(feed.schema == 1, "Unknown gift format");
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
    parse(&net::data(response, LIMIT as u64)?)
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
    let mut coins = 0_i64;
    let mut new_year = 0;
    {
        let mut insert = tx.prepare_cached(
            "INSERT INTO coin_receipts(profile, gift_id, coins) VALUES (?1, ?2, ?3)
             ON CONFLICT(profile, gift_id) DO NOTHING",
        )?;
        for gift in gifts {
            if gift.target != "all" && gift.target != target {
                continue;
            }
            if insert.execute(params![key, gift.id, gift.coins])? == 1 {
                coins += i64::from(gift.coins);
                if gift.id == NEW_YEAR {
                    new_year = gift.coins;
                }
            }
        }
    }
    if coins > 0 {
        let changed = tx.execute(
            "UPDATE creator_rewards SET points = points + ?2
             WHERE profile = ?1 AND points <= 9007199254740991 - ?2",
            params![key, coins],
        )?;
        ensure!(changed == 1, "Coin balance limit reached");
        result["points"] = json!(balance(&tx, &key)?.0);
        result["gift"] = json!({"coins": coins, "newYear": new_year});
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
        parse(include_bytes!("../../../../live/coins.json"))?;
        let mut gifts = vec![Gift {
            id: NEW_YEAR.into(),
            target: "all".into(),
            coins: 50,
        }];
        gifts.push(Gift {
            id: "thank-you".into(),
            target: TARGET.into(),
            coins: 250,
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
            let input = json!({"schema":1,"gifts":[valid, bad]}).to_string();
            assert!(parse(input.as_bytes()).is_err());
        }
        assert!(parse(&vec![0; LIMIT + 1]).is_err());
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
        let gifts = parse(br#"{"schema":1,"gifts":[{"id":"test","target":"all","coins":7}]}"#)?;
        assert!(receive(&db, PLAYER, 0, &gifts).is_err());
        db.execute_batch("DROP TRIGGER fail_credit")?;
        assert_eq!(receive(&db, PLAYER, 0, &gifts)?["points"], 17);
        Ok(())
    }
}
