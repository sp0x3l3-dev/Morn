// Decoration is separate from the ledger so older clients still receive credits.
// Only a fixed set of local artwork, effects and plain text can be displayed.
use super::*;

const CARDS: &str = "https://raw.githubusercontent.com/sp0x3l3-dev/Morn/main/live/cards.json";

#[derive(Clone, Debug, Deserialize, Serialize, PartialEq, Eq)]
#[serde(deny_unknown_fields)]
pub(super) struct Card {
    title: String,
    message: String,
    sender: String,
    background: String,
    accent: String,
    art: String,
    effect: String,
    motion: String,
    font: String,
    border: String,
    speed: String,
}

fn color(value: &str) -> bool {
    value.len() == 7 && value.starts_with('#') && value[1..].bytes().all(|b| b.is_ascii_hexdigit())
}

impl Card {
    pub(super) fn validate(&self) -> Result<()> {
        for (text, max) in [(&self.title, 36), (&self.message, 120), (&self.sender, 24)] {
            ensure!(
                text.chars().count() <= max && !text.chars().any(char::is_control),
                "Keep the gift text within the limit and on one line."
            );
        }
        ensure!(!self.title.trim().is_empty(), "Enter a gift title.");
        ensure!(
            color(&self.background) && color(&self.accent),
            "Choose valid gift colours."
        );
        ensure!(
            matches!(
                self.art.as_str(),
                "present" | "coin" | "heart" | "star" | "crown" | "rocket" | "gem" | "cake"
            ) && matches!(
                self.effect.as_str(),
                "fireworks" | "confetti" | "snow" | "stars" | "coins" | "none"
            ) && matches!(
                self.motion.as_str(),
                "pop" | "bounce" | "float" | "spin" | "still"
            ) && matches!(self.font.as_str(), "bold" | "arcade" | "classic")
                && matches!(
                    self.border.as_str(),
                    "simple" | "neon" | "ticket" | "double"
                )
                && matches!(self.speed.as_str(), "slow" | "normal" | "fast"),
            "Unsupported gift design."
        );
        Ok(())
    }
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Catalog {
    schema: u32,
    cards: HashMap<String, Card>,
}

fn decorate(gifts: &mut Vec<Gift>, bytes: &[u8]) -> Result<()> {
    let catalog: Catalog = serde_json::from_slice(bytes)?;
    ensure!(catalog.schema == 1, "Unknown gift card schema");
    // A stale CDN response must not consume a new receipt before its card arrives.
    for (index, gift) in gifts.iter_mut().enumerate() {
        if gift.kind != Kind::Give || gift.target != "all" || !gift.id.starts_with("event-") {
            continue;
        }
        let Some(card) = catalog.cards.get(&gift.id) else {
            gifts.truncate(index);
            break;
        };
        card.validate()?;
        gift.card = Some(card.clone());
    }
    Ok(())
}

pub(super) fn load(c: &Context, gifts: &mut Vec<Gift>) -> Result<()> {
    if gifts
        .iter()
        .any(|g| g.target == "all" && g.id.starts_with("event-"))
    {
        let response = net::checked(c.http()?.get(CARDS).timeout(Duration::from_secs(5)).send())?;
        ensure!(
            response.url().as_str() == CARDS,
            "Unexpected gift card origin"
        );
        decorate(gifts, &net::data(response, 4 << 20)?)?;
    }
    Ok(())
}

#[cfg(test)]
pub(super) fn example() -> Value {
    json!({
        "title":"Happy New Year!", "message":"Welcome, {player}!", "sender":"Morn",
        "background":"#20143f", "accent":"#ffc655", "art":"present", "effect":"fireworks",
        "motion":"pop", "font":"bold", "border":"neon", "speed":"normal"
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn design_cannot_change_coins_load_urls_or_choose_untrusted_styles() -> Result<()> {
        let card: Card = serde_json::from_value(example())?;
        card.validate()?;
        for (field, value) in [
            ("art", "https://example.org/"),
            ("accent", "url(external)"),
            ("motion", "flash"),
            ("title", " "),
            ("message", "two\nlines"),
        ] {
            let mut bad = example();
            bad[field] = json!(value);
            let card: Card = serde_json::from_value(bad)?;
            assert!(card.validate().is_err());
        }
        let mut bad = example();
        bad["coins"] = json!(900);
        assert!(serde_json::from_value::<Card>(bad).is_err());
        Ok(())
    }

    #[test]
    fn everyone_gets_each_card_once_including_multiple_offline_events() -> Result<()> {
        let feed = json!({"schema":2,"gifts":[
            {"id":"event-a","target":"all","coins":41},
            {"id":"event-b","target":"all","coins":9}
        ]});
        let mut gifts = parse(feed.to_string().as_bytes())?;
        let mut stale = gifts.clone();
        decorate(&mut stale, br#"{"schema":1,"cards":{}}"#)?;
        assert!(stale.is_empty());
        let cards = json!({"schema":1,"cards":{"event-a":example(),"event-b":example()}});
        decorate(&mut gifts, cards.to_string().as_bytes())?;
        let db = Connection::open_in_memory()?;
        db.execute_batch(SCHEMA)?;
        for _ in 0..2 {
            let key = Uuid::new_v4().to_string();
            let result = receive(&db, &key, 0, &gifts)?;
            assert_eq!(result["points"], 60);
            assert_eq!(result["gift"]["cards"][0]["coins"], 41);
            assert_eq!(result["gift"]["cards"][1]["design"], example());
            assert!(receive(&db, &key, 0, &gifts)?["gift"].is_null());
        }
        Ok(())
    }
}
