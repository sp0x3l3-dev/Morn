use super::*;
use base64::{engine::general_purpose::STANDARD, Engine};
use sha1::{Digest, Sha1};
use std::io::Write;

// Vanilla Java Edition asset indexes 5 (Cherry Grove) and 29 (game icons).
// Only hashes and lengths ship with Morn. Never take an arbitrary URL or path.
type Asset = (&'static str, usize);
const SUNSET: Asset = ("f228a4964175f885b334033c5e5cf12bf62421d0", 498983);
const GROVE: Asset = ("29ef924f1bb2a66ec35aa032ca8ab59431a2ebf6", 588909);
const GRASS: Asset = ("b62ca8ec10d07e6bf5ac8dae0c8c1d2e6a1e3356", 9101);
const DIRT: Asset = ("958d57021d8009de55d6e9e19957a72545e3c30c", 9083);
const MOON: Asset = ("af28e43df0b60875348cecd1c1f65e2325b54204", 625075);
const AUTUMN: Asset = ("4e260704b88f2cd57fbc05abcd1a4264df733f91", 650997);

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
pub(super) fn get(c: &Context, kind: &str) -> Result<Value> {
    let asset = match kind {
        "sunset" => SUNSET,
        "grove" => GROVE,
        "grass" => GRASS,
        "dirt" => DIRT,
        _ => bail!("Unknown artwork"),
    };
    let result = load(c, asset).or_else(|e| {
        if asset == SUNSET {
            cached(&c.root, AUTUMN).or_else(|_| cached(&c.root, MOON))
        } else if asset == DIRT {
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
