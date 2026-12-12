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
pub fn run(c: &Context, r: &Request) -> Result<Value> {
    use Action::*;
    let a = &r.args;
    match r.action {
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
