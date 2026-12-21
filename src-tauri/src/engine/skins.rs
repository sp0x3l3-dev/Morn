use super::*;
use base64::{engine::general_purpose::STANDARD, Engine};
use reqwest::blocking::multipart;
const PROFILE: &str = "https://api.minecraftservices.com/minecraft/profile";
fn image(bytes: &[u8], skin: bool) -> Result<String> {
    ensure!(bytes.len() <= 2 << 20, "Choose a PNG under 2 MB");
    let mut decoder = png::Decoder::new(std::io::Cursor::new(bytes));
    decoder.set_limits(png::Limits { bytes: 8 << 20 });
    let mut reader = decoder.read_info()?;
    let (w, h) = reader.info().size();
    if skin {
        ensure!(
            w == 64 && (h == 32 || h == 64),
            "Choose a 64×64 or 64×32 Minecraft skin"
        )
    } else {
        ensure!(w <= 512 && h <= 512, "Icons must be 512×512 or smaller")
    }
    let size = reader.output_buffer_size().context("Invalid PNG size")?;
    ensure!(size <= 8 << 20, "Icon is too large");
    reader.next_frame(&mut vec![0; size])?;
    Ok(format!("data:image/png;base64,{}", STANDARD.encode(bytes)))
}
pub fn icon(path: &Path) -> Result<String> {
    image(&net::data(fs::File::open(path)?, 2 << 20)?, false)
}
fn by_name(c: &Context, name: &str) -> Result<(Vec<u8>, String)> {
    ensure!(
        (1..=16).contains(&name.len())
            && name.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_'),
        "Invalid player name"
    );
    let user = c.json(
        &format!("https://api.mojang.com/users/profiles/minecraft/{name}"),
        600,
    )?;
    let uuid = Uuid::parse_str(string(&user, "id")?)?.simple();
    by_uuid(c, &uuid.to_string())
}
fn by_uuid(c: &Context, uuid: &str) -> Result<(Vec<u8>, String)> {
    let uuid = Uuid::parse_str(uuid)?.simple();
    let info = c.json(
        &format!("https://sessionserver.mojang.com/session/minecraft/profile/{uuid}"),
        180,
    )?;
    let textures = items(&info["properties"])
        .iter()
        .find(|v| v["name"] == "textures")
        .context("No public skin")?;
    let meta: Value = serde_json::from_slice(&STANDARD.decode(string(textures, "value")?)?)?;
    let skin = &meta["textures"]["SKIN"];
    let url = auth::texture(string(skin, "url")?).context("Unrecognized skin service")?;
    let variant = if skin["metadata"]["model"] == "slim" {
        "slim"
    } else {
        "classic"
    };
    Ok((c.get(&url, 86400)?, variant.into()))
}
fn arm_type(variant: Option<&str>) -> &'static str {
    if variant.is_some_and(|v| v.eq_ignore_ascii_case("slim")) {
        "slim"
    } else {
        "classic"
    }
}

fn preview_png(bytes: &[u8], cape: bool) -> Result<String> {
    if cape {
        let mut decoder = png::Decoder::new(std::io::Cursor::new(bytes));
        decoder.set_limits(png::Limits { bytes: 2 << 20 });
        let reader = decoder.read_info()?;
        let (w, h) = reader.info().size();
        ensure!(
            w <= 512 && h <= 512 && (w == h * 2 || w * 17 == h * 22 || w * 11 == h * 23),
            "Unsupported cape dimensions"
        );
    }
    image(bytes, !cape)
}

// Resolve texture URLs from the verified account, never from WebView input.
// The texture host receives no account credentials, even during a refresh.
fn preview(c: &Context, r: &Request) -> Result<Value> {
    let accounts = tauri::async_runtime::block_on(auth::auth_state(c.app.clone()))
        .map_err(|_| anyhow!("Could not read your Minecraft profile."))?;
    let profile = accounts
        .accounts
        .into_iter()
        .find(|p| p.active && p.signed_in && !p.removing && p.profile.id == r.id)
        .context("The active player changed. Reopen Skins.")?
        .profile;
    let kind = string(&r.args, "kind")?;
    let (data, variant) = match kind {
        "skin" => {
            if let Some(skin) = profile.skins.iter().find(|s| s.active) {
                let url = auth::texture(&skin.url).context("Unrecognized Minecraft skin URL")?;
                (
                    c.get(&url, 604800)?,
                    arm_type(skin.variant.as_deref()).to_owned(),
                )
            } else {
                by_uuid(c, &profile.id).context(
                    "Minecraft returned no skin. Refresh the profile or choose a saved skin.",
                )?
            }
        }
        "cape" => {
            let id = string(&r.args, "texture")?;
            let cape = profile
                .capes
                .iter()
                .find(|cape| cape.id == id)
                .context("This cape isn't on the current account.")?;
            let url = auth::texture(&cape.url).context("Unrecognized Minecraft cape URL")?;
            (c.get(&url, 604800)?, String::new())
        }
        _ => bail!("Unknown profile texture"),
    };
    Ok(
        json!({"image":preview_png(&data,kind=="cape")?, "variant":(kind=="skin").then_some(variant)}),
    )
}

pub fn run(c: &Context, r: &Request) -> Result<Value> {
    use Action::*;
    let a = &r.args;
    match r.action {
        SkinTexture => return preview(c, r),
        Skins => {
            let mut stmt = c.db.prepare("SELECT body FROM skins ORDER BY rowid DESC")?;
            let list = stmt
                .query_map([], |r| r.get::<_, String>(0))?
                .map(|row| Ok(serde_json::from_str::<Value>(&row?)?))
                .collect::<Result<Vec<_>>>()?;
            return Ok(json!(list));
        }
        SkinFile | SkinFind => {
            let name = string(a, "name")?;
            ensure!(name.len() <= 60, "Skin name too long");
            let (bytes, variant) = if matches!(r.action, SkinFind) {
                by_name(c, name)?
            } else {
                let file = pick(&c.app, &["png"])?;
                (
                    net::data(fs::File::open(file)?, 2 << 20)?,
                    string(a, "variant")?.to_owned(),
                )
            };
            ensure!(
                matches!(variant.as_str(), "slim" | "classic"),
                "Choose Classic or Slim"
            );
            let id = Uuid::new_v4().to_string();
            let rec = json!({"id":id,"name":name,"tags":a["tags"].as_str().unwrap_or(""),"variant":variant,"image":image(&bytes,true)?});
            c.db.execute(
                "INSERT INTO skins VALUES(?1,?2)",
                params![id, serde_json::to_string(&rec)?],
            )?;
            return Ok(json!(id));
        }
        SkinDelete => {
            c.db.execute("DELETE FROM skins WHERE id=?1", [string(a, "skin")?])?;
        }
        SaveSkin => {
            let id = string(a, "skin")?;
            c.db.execute(
                "UPDATE skins SET body=json_set(body,'$.tags',?1,'$.name',?2) WHERE id=?3",
                params![a["tags"].as_str().unwrap_or(""), string(a, "name")?, id],
            )?;
        }
        SkinApply | Cape => {
            let auth = tauri::async_runtime::block_on(auth::identity(&c.app))
                .map_err(anyhow::Error::msg)?;
            ensure!(
                a["account"] == auth.id,
                "Active player changed. Reopen Skins."
            );
            let http = reqwest::blocking::Client::builder()
                .https_only(true)
                .timeout(Duration::from_secs(30))
                .redirect(reqwest::redirect::Policy::none())
                .build()?;
            let request = if matches!(r.action, Cape) {
                let url = format!("{PROFILE}/capes/active");
                if let Some(id) = a["cape"].as_str() {
                    http.put(url)
                        .json(&json!({"capeId":Uuid::parse_str(id)?.to_string()}))
                } else {
                    http.delete(url)
                }
            } else {
                let raw: String = c.db.query_row(
                    "SELECT body FROM skins WHERE id=?1",
                    [string(a, "skin")?],
                    |r| r.get(0),
                )?;
                let s: Value = serde_json::from_str(&raw)?;
                let data = STANDARD.decode(
                    string(&s, "image")?
                        .split_once(',')
                        .context("Invalid image")?
                        .1,
                )?;
                let part = multipart::Part::bytes(data)
                    .file_name("skin.png")
                    .mime_str("image/png")?;
                let form = multipart::Form::new()
                    .text("variant", string(&s, "variant")?.to_owned())
                    .part("file", part);
                http.post(format!("{PROFILE}/skins")).multipart(form)
            };
            net::checked(request.bearer_auth(&auth.token.0).send())?;
            tauri::async_runtime::block_on(auth::reload_active(&c.app))
                .map_err(anyhow::Error::msg)?;
        }
        _ => unreachable!(),
    }
    Ok(Value::Null)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn texture(w: u32, h: u32) -> Vec<u8> {
        let mut png = Vec::new();
        {
            let mut encoder = png::Encoder::new(&mut png, w, h);
            encoder.set_color(png::ColorType::Rgba);
            encoder.set_depth(png::BitDepth::Eight);
            let mut writer = encoder.write_header().unwrap();
            writer
                .write_image_data(&vec![255; (w * h * 4) as usize])
                .unwrap();
        }
        png
    }
    #[test]
    fn minecraft_variants_are_normalized() {
        assert_eq!(arm_type(Some("SLIM")), "slim");
        assert_eq!(arm_type(Some("slim")), "slim");
        assert_eq!(arm_type(Some("CLASSIC")), "classic");
        assert_eq!(arm_type(None), "classic");
    }
    #[test]
    fn validates_player_and_cape_textures_independently() {
        for dims in [(64, 32), (64, 64)] {
            assert!(preview_png(&texture(dims.0, dims.1), false).is_ok());
        }
        for dims in [(64, 32), (22, 17), (46, 22)] {
            assert!(preview_png(&texture(dims.0, dims.1), true).is_ok());
        }
        assert!(preview_png(&texture(64, 64), true).is_err());
        assert!(preview_png(&texture(22, 17), false).is_err());
        assert!(preview_png(&texture(514, 257), true).is_err());
        assert!(preview_png(b"broken", false).is_err());
    }
}
