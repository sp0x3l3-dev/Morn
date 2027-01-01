//! Fixed-origin, data-only cosmetics. The last complete, validated feed is
//! kept away from private imports and can be staged without network access.
use super::*;

const URL: &str = "https://raw.githubusercontent.com/sp0x3l3-dev/Morn/main/live/catalog.json";
const MAX_BYTES: usize = 4 << 20;
const CACHE: &str = "catalog-v1.json";

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Feed {
    schema: u32,
    items: Vec<Item>,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Item {
    id: String,
    name: String,
    creator: bool,
    image: String,
    model: Option<Model>,
}
#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct Model {
    fps: u32,
    parts: Vec<Part>,
}
#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct Part {
    name: String,
    light: bool,
    data: String,
    faces: String,
    track: String,
}
impl Model {
    fn validate(&self) -> Result<()> {
        ensure!(
            (1..=60).contains(&self.fps) && (1..=32).contains(&self.parts.len()),
            "Invalid pet"
        );
        let mut total = 0;
        for part in &self.parts {
            validate_name(&part.name)?;
            let vertices = STANDARD.decode(&part.data)?;
            let faces = STANDARD.decode(&part.faces)?;
            let track = STANDARD.decode(&part.track)?;
            let count = vertices.len() / 12;
            total += faces.len() / 8;
            ensure!(
                (1..=16384).contains(&count)
                    && vertices.len().is_multiple_of(12)
                    && !faces.is_empty()
                    && faces.len().is_multiple_of(8)
                    && total <= 12000
                    && (24..=24 * 600).contains(&track.len())
                    && track.len().is_multiple_of(24)
                    && faces
                        .as_chunks::<2>()
                        .0
                        .iter()
                        .all(|n| usize::from(u16::from_le_bytes(*n)) < count),
                "Invalid pet geometry or animation"
            );
        }
        Ok(())
    }
}

#[derive(Default)]
pub(super) struct Catalog {
    pub(super) capes: Vec<Cloak>,
    pub(super) pets: Vec<Pet>,
    pub(super) creators: std::collections::HashSet<String>,
}

pub(super) struct Pet {
    pub(super) id: String,
    pub(super) name: String,
    pub(super) thumb: Vec<u8>,
    model: Model,
}
impl Pet {
    pub(super) fn data(&self) -> Result<Vec<u8>> {
        Ok(serde_json::to_vec(&self.model)?)
    }
}

fn parse(bytes: &[u8]) -> Result<Catalog> {
    ensure!(bytes.len() <= MAX_BYTES, "Catalog too large");
    let feed: Feed = serde_json::from_slice(bytes)?;
    ensure!(
        feed.schema == 1 && feed.items.len() <= 32,
        "Unsupported catalog"
    );
    let mut ids = std::collections::HashSet::new();
    let mut catalog = Catalog::default();
    let reserved = shop::items()?;
    for item in feed.items {
        validate_name(&item.name)?;
        let id = Uuid::parse_str(&item.id)?;
        // Live IDs use a different UUID version from local imports (v4).
        ensure!(
            id.get_version_num() == 5
                && id.to_string() == item.id
                && item.id != creator::CAPE
                && !reserved.iter().any(|entry| entry["customId"] == item.id)
                && ids.insert(id),
            "Invalid live ID"
        );
        if item.creator {
            catalog.creators.insert(item.id.clone());
        }
        let raw = STANDARD.decode(item.image)?;
        if let Some(model) = item.model {
            model.validate()?;
            let (thumb, _) = decode_image(&raw, ImageUse::Icon)?;
            catalog.pets.push(Pet {
                id: item.id,
                name: item.name,
                thumb,
                model,
            });
        } else {
            let (atlas, preview) = png_data(&raw)?;
            catalog.capes.push(Cloak {
                id: item.id,
                name: item.name,
                atlas: STANDARD.encode(atlas),
                preview,
            });
        }
    }
    Ok(catalog)
}

fn folder_for(c: &Context) -> Result<PathBuf> {
    safe(&c.app.path().app_local_data_dir()?, "live-cosmetics")
}

fn read_cache(dir: &Path) -> Result<Vec<u8>> {
    net::data(fs::File::open(safe(dir, CACHE)?)?, MAX_BYTES as u64)
}

pub(super) fn cached(c: &Context) -> Catalog {
    folder_for(c)
        .and_then(|dir| read_cache(&dir))
        .and_then(|bytes| parse(&bytes))
        .unwrap_or_default()
}

fn install(dir: &Path, raw: &[u8]) -> Result<Catalog> {
    let verified = parse(raw)?;
    if read_cache(dir).ok().as_deref() != Some(raw) {
        atomic(dir, CACHE, raw)?;
    }
    Ok(verified)
}

fn fetch(c: &Context) -> Result<Catalog> {
    ensure!(!c.offline, "Offline");
    let response = net::checked(c.http()?.get(URL).timeout(Duration::from_secs(8)).send())?;
    ensure!(response.url().as_str() == URL, "Unexpected catalog origin");
    let bytes = net::data(response, MAX_BYTES as u64)?;
    install(&folder_for(c)?, &bytes)
}

pub(in crate::engine) fn refresh(c: &Context) -> Result<Value> {
    let (catalog, offline) = match fetch(c) {
        Ok(fresh) => (fresh, false),
        Err(_) => (cached(c), true),
    };
    let mut items = Vec::new();
    for cape in catalog.capes {
        items.push(json!({"id":cape.id, "name":cape.name, "image":cape.preview,
            "creator":catalog.creators.contains(&cape.id), "model":null}));
    }
    for pet in catalog.pets {
        items.push(json!({"id":pet.id, "name":pet.name, "model":pet.model,
            "creator":catalog.creators.contains(&pet.id),
            "image":format!("data:image/png;base64,{}", STANDARD.encode(pet.thumb))}));
    }
    Ok(json!({"items":items,"offline":offline}))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Read;

    #[test]
    fn catalog_is_data_only_and_invalid_replacements_preserve_the_cache() -> Result<()> {
        parse(include_bytes!("../../../../live/catalog.json"))?;
        let temp = tempfile::tempdir()?;
        let cape = json!({"id":"d56b52fc-3b65-52da-9103-70855aef16fc","name":"Example","creator":false,
            "image":STANDARD.encode(include_bytes!("../../../../src/art/vidavafk.png"))});
        let raw = serde_json::to_vec(&json!({"schema":1, "items":[cape]}))?;
        assert_eq!(install(temp.path(), &raw)?.capes.len(), 1);
        for bad in [
            json!({"schema":1,"items":[cape,cape]}),
            json!({"schema":2,"items":[]}),
            json!({"schema":1,"items":[],"url":"https://example.org"}),
            json!({"schema":1,"items":[{"name":"bad","id":"../file","image":"AA==","creator":true}]}),
        ] {
            assert!(install(temp.path(), &serde_json::to_vec(&bad)?).is_err());
        }
        for (key, val) in [
            ("id", creator::CAPE),
            ("image", "AA=="),
            ("script", "run"),
            ("name", ""),
        ] {
            let mut bad = cape.clone();
            bad[key] = json!(val);
            assert!(install(
                temp.path(),
                &serde_json::to_vec(&json!({"schema":1,"items":[bad]}))?
            )
            .is_err());
        }
        assert_eq!(read_cache(temp.path())?, raw);
        let empty = install(temp.path(), br#"{"schema":1,"items":[]}"#)?;
        assert!(empty.capes.is_empty());
        Ok(())
    }

    #[test]
    fn valid_mesh_and_cape_stage_as_resources_and_out_of_range_indices_fail() -> Result<()> {
        let model: Value =
            serde_json::from_slice(include_bytes!("../../../../companion/firefly-cat.json"))?;
        let mut feed = json!({"schema":1,"items":[
            {"id":"d56b52fc-3b65-52da-9103-70855aef16fc","name":"Example","creator":true,
            "image":STANDARD.encode(include_bytes!("../../../../src/art/vidavafk.png"))},
            {"id":"8e0f94ec-399c-557f-a7c4-394808a0a792","name":"Head pet","creator":false,
            "image":STANDARD.encode(include_bytes!("../../../../src/art/vidav-cat.png")), "model":model}
        ]});
        let mut catalog = parse(&serde_json::to_vec(&feed)?)?;
        let capes = std::mem::take(&mut catalog.capes);
        let temp = tempfile::tempdir()?;
        let jar = temp.path().join("example.jar");
        let mut writer = ZipWriter::new(fs::File::create(&jar)?);
        writer.start_file("assets/morn/locker.json", SimpleFileOptions::default())?;
        writer.write_all(b"[]")?;
        writer.finish()?;
        patch_jar(&jar, &capes, &catalog, vec![])?;
        let mut zip = ZipArchive::new(fs::File::open(jar)?)?;
        let mut body = String::new();
        zip.by_name("assets/morn/locker.json")?
            .read_to_string(&mut body)?;
        let items: Vec<Value> = serde_json::from_str(&body)?;
        assert_eq!(items.len(), 2);
        assert_eq!(items[0]["creatorCape"], true);
        assert_eq!(items[0]["moonGlow"], false);
        assert_eq!(items[1]["slot"], "headPet");
        assert!(zip
            .by_name("assets/morn/pet-8e0f94ec-399c-557f-a7c4-394808a0a792.json")
            .is_ok());
        assert!(zip.by_name("assets/morn/firefly-cat.json").is_err());
        feed["items"][1]["model"]["parts"][0]["faces"] = json!(STANDARD.encode([255u8; 8]));
        assert!(parse(&serde_json::to_vec(&feed)?).is_err());
        Ok(())
    }
}
