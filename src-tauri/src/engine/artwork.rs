use super::*;
use base64::{engine::general_purpose::STANDARD, Engine};
use sha1::{Digest, Sha1};
use std::io::Write;

// Vanilla Java Edition asset indexes, including 29 for the game icons.
// Only hashes and lengths ship with Morn. Never take an arbitrary URL or path.
type Asset = (&'static str, usize);
// Adjacent horizontal faces from the same vanilla panorama. Only verified pairs
// are presented, so a missing download cannot splice two worlds together.
const SCENES: [[Asset; 2]; 7] = [
    // Cherry grove, index 5
    [
        ("29ef924f1bb2a66ec35aa032ca8ab59431a2ebf6", 588909),
        ("f228a4964175f885b334033c5e5cf12bf62421d0", 498983),
    ],
    // Mountains at sunset, index 1.18
    [
        ("a28ba83aece09a472178699d706f7aa5747f25bf", 700054),
        ("166d2109d4ba5a5c713fa31df0f07018220449a8", 879297),
    ],
    // Autumn forest, index 34
    [
        ("a9368ad23ea1b7517cc2fdf5b3d73cec45a045db", 784924),
        ("4e260704b88f2cd57fbc05abcd1a4264df733f91", 650997),
    ],
    // Copper village, index 27
    [
        ("5964341a814ba251ab15e4a8c986d045ecb8e799", 479931),
        ("dbc44494bd40cd75914a9f58a7ad8a6244dc6759", 605437),
    ],
    // Mangroves, index 3
    [
        ("70ae9c314c2c280af94a08c2403801e120ee4b3c", 699799),
        ("e956e0986b597ec1b7d1db720dc8aec3a0642630", 841529),
    ],
    // High valley, index 26
    [
        ("e3e856304400d0c4da3e41cf4954491e0c337e03", 1118683),
        ("89e4e7c845d442d308a6194488de8bd3397f0791", 964088),
    ],
    // Desert blooms, index 24
    [
        ("4c91acd1304382c9815c9cda9be936a8f1add659", 347099),
        ("fe231871707578f0e122d0d7c85f467d04c8bb30", 219678),
    ],
];
const GRASS: Asset = ("b62ca8ec10d07e6bf5ac8dae0c8c1d2e6a1e3356", 9101);
const DIRT: Asset = ("958d57021d8009de55d6e9e19957a72545e3c30c", 9083);
fn checked_image(bytes: &[u8], (hash, size): Asset) -> Result<String> {
    ensure!(
        bytes.len() == size
            && bytes.starts_with(b"\x89PNG\r\n\x1a\n")
            && format!("{:x}", Sha1::digest(bytes)) == hash,
        "Invalid Minecraft image"
    );
    Ok(format!("data:image/png;base64,{}", STANDARD.encode(bytes)))
}
fn cached(root: &Path, asset: Asset) -> Result<String> {
    let (hash, size) = asset;
    let path = safe(root, &format!("assets/objects/{}/{hash}", &hash[..2]))?;
    ensure!(path.is_file(), "Missing Minecraft image");
    checked_image(&net::data(fs::File::open(path)?, size as u64)?, asset)
}
fn load(c: &Context, asset: Asset) -> Result<String> {
    if let Ok(found) = cached(&c.root, asset) {
        return Ok(found);
    }
    let (hash, size) = asset;
    let key = format!("{}/{hash}", &hash[..2]);
    let response = net::checked(
        c.http()?
            .get(format!("https://resources.download.minecraft.net/{key}"))
            .timeout(Duration::from_secs(10))
            .send(),
    )?;
    let bytes = net::data(response, size as u64)?;
    let result = checked_image(&bytes, asset)?;
    // The game downloader can be working in parallel. Replace only complete
    // files, never truncate a resource in use or block Play on image caching.
    if let Ok(dir) = safe(&c.root, &format!("assets/objects/{}", &hash[..2])).and_then(directory) {
        if let Ok(mut tmp) = tempfile::NamedTempFile::new_in(&dir) {
            if tmp.write_all(&bytes).is_ok() {
                let _ = tmp.persist(dir.join(hash));
            }
        }
    }
    Ok(result)
}

const RELEASE_SITE: &str = "https://www.minecraft.net/en-us/article/";

pub(super) fn release_page(version: &str) -> Option<String> {
    let parts: Vec<_> = version.split('.').collect();
    if !(2..=3).contains(&parts.len())
        || parts.iter().any(|part| {
            part.is_empty() || part.len() > 4 || !part.bytes().all(|b| b.is_ascii_digit())
        })
    {
        return None;
    }
    Some(format!(
        "{RELEASE_SITE}minecraft-java-edition-{}",
        parts.join("-")
    ))
}

// Link to the article's public preview image. Never copy it into the installer.
// Parse only metadata; do not execute or render HTML from the external page.
fn release_image(html: &str, page: &str) -> Option<String> {
    let tags = regex::Regex::new(r#"(?is)<meta\b[^>]*>"#).ok()?;
    let property = regex::Regex::new(r#"(?i)\b(?:property|name)\s*=\s*["']og:image["']"#).ok()?;
    let content = regex::Regex::new(r#"(?is)\bcontent\s*=\s*(?:"([^"]*)"|'([^']*)')"#).ok()?;
    let base = reqwest::Url::parse(page).ok()?;
    for tag in tags.find_iter(html) {
        if !property.is_match(tag.as_str()) {
            continue;
        }
        if let Some(m) = content.captures(tag.as_str()) {
            let value = m
                .get(1)
                .or_else(|| m.get(2))?
                .as_str()
                .replace("&amp;", "&");
            let Ok(url) = base.join(&value) else {
                continue;
            };
            if url.scheme() == "https"
                && matches!(
                    url.host_str(),
                    Some("www.minecraft.net" | "minecraft.net" | "launchercontent.mojang.com")
                )
                && url.username().is_empty()
                && url.password().is_none()
                && url.port().is_none()
                && (url.path().starts_with("/content/dam/") || url.path().starts_with("/images/"))
            {
                return Some(url.to_string());
            }
        }
    }
    None
}

fn release_preview(c: &Context, version: &str) -> Result<Value> {
    let page = release_page(version).context("Invalid Minecraft release")?;
    let html = c.get(&page, 86400)?;
    let html = std::str::from_utf8(&html)?;
    let image = release_image(html, &page).context("No official release preview")?;
    Ok(Value::String(image))
}

pub(super) fn get(c: &Context, kind: &str) -> Result<Value> {
    if let Some(version) = kind.strip_prefix("release-") {
        return release_preview(c, version);
    }
    let asset = match kind {
        "sunset" => SCENES[0][1],
        "grove" => SCENES[0][0],
        name if name.starts_with("scene-") => {
            let (index, side) = name[6..].split_once('-').context("Scene format")?;
            let pair = SCENES
                .get(index.parse::<usize>()?)
                .context("Unknown scene")?;
            match side {
                "left" => pair[0],
                "right" => pair[1],
                _ => bail!("Unknown scene side"),
            }
        }
        "grass" => GRASS,
        "dirt" => DIRT,
        _ => bail!("Unknown artwork"),
    };
    let result = load(c, asset).or_else(|e| {
        if asset == DIRT {
            cached(&c.root, GRASS)
        } else {
            Err(e)
        }
    })?;
    Ok(Value::String(result))
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn release_preview_only_uses_https_official_images() {
        let page = release_page("26.3").expect("Release page");
        assert!(page.ends_with("minecraft-java-edition-26-3"));
        assert!(release_page("../secret").is_none());
        assert!(release_page("26.3-snapshot-1").is_none());
        assert_eq!(
            release_image(
                r#"<meta content="/content/dam/minecraftnet/cover.jpg" property="og:image">"#,
                &page
            ),
            Some("https://www.minecraft.net/content/dam/minecraftnet/cover.jpg".into())
        );
        for value in [
            "http://www.minecraft.net/content/dam/cover.jpg",
            "https://www.minecraft.net.evil.example/content/dam/cover.jpg",
            "https://evil.example/images/cover.jpg",
        ] {
            let html = format!(r#"<meta property="og:image" content="{value}">"#);
            assert!(release_image(&html, &page).is_none());
        }
    }

    #[test]
    fn scene_faces_have_distinct_pinned_ids() {
        let mut ids = std::collections::HashSet::new();
        for &(hash, size) in SCENES.iter().flatten() {
            assert!(ids.insert(hash) && hash.len() == 40 && size > 0 && size < 4_194_304);
        }
        assert_eq!(ids.len(), 14);
    }
    #[test]
    fn corrupt_images_are_not_displayed() {
        let bytes = include_bytes!("../../icons/32x32.png");
        assert!(checked_image(bytes, (GRASS.0, bytes.len())).is_err());
        assert!(checked_image(&bytes[..12], GRASS).is_err());
        let temp = tempfile::tempdir().unwrap();
        let path = temp.path().join("assets/objects/b6");
        fs::create_dir_all(&path).unwrap();
        fs::write(path.join(GRASS.0), vec![0; GRASS.1]).unwrap();
        assert!(cached(temp.path(), GRASS).is_err());
    }
}
