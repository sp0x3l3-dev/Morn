//! Account-private custom cloak library. Textures are injected only into the
//! temporary Companion JAR for the verified Minecraft profile, not a resource pack.
use super::*;
use base64::{engine::general_purpose::STANDARD, Engine};
use std::io::Write;
use zip::{write::SimpleFileOptions, ZipArchive, ZipWriter};

pub(super) mod live;
mod shop;

const LIMIT: usize = 16;
const WIDTH: u32 = 80;
const HEIGHT: u32 = 128;
const FRAMES: u32 = 16;
const MAX_FILE: usize = 2 << 20;

#[derive(Serialize, Deserialize)]
struct Design {
    schema: u32,
    name: String,
    atlas: String,
}
#[derive(Serialize, Deserialize)]
struct Cloak {
    id: String,
    name: String,
    atlas: String,
    preview: String,
}

fn folder(root: &Path, account: &str) -> Result<PathBuf> {
    safe(
        root,
        &format!("custom-cloaks/{}", Uuid::parse_str(account)?),
    )
}

fn load(dir: &Path) -> Result<Vec<Cloak>> {
    let path = safe(dir, "collection.json")?;
    if !path.exists() {
        return Ok(vec![]);
    }
    let list: Vec<Cloak> = serde_json::from_slice(&net::data(
        fs::File::open(path)?,
        (LIMIT * MAX_FILE) as u64,
    )?)?;
    ensure!(list.len() <= LIMIT, "Too many custom cloaks");
    let mut ids = std::collections::HashSet::new();
    for item in &list {
        let id = Uuid::parse_str(&item.id)?;
        ensure!(
            id.to_string() == item.id && id.get_version_num() == 4 && ids.insert(&item.id),
            "Invalid or duplicate custom cloak"
        );
        validate_name(&item.name)?;
    }
    Ok(list)
}

fn validate_name(name: &str) -> Result<()> {
    ensure!(
        !name.trim().is_empty()
            && name.chars().count() <= 48
            && !name.chars().any(char::is_control),
        "Choose a cloak name of 1–48 characters"
    );
    Ok(())
}

fn atomic(dir: &Path, name: &str, bytes: &[u8]) -> Result<()> {
    directory(dir.to_owned())?;
    let path = safe(dir, name)?;
    let mut temp = tempfile::NamedTempFile::new_in(dir)?;
    temp.write_all(bytes)?;
    temp.as_file().sync_all()?;
    temp.persist(path)?;
    Ok(())
}

fn selected(dir: &Path) -> Result<Option<String>> {
    read_selection(dir, "selected.txt")
}

fn read_selection(dir: &Path, filename: &str) -> Result<Option<String>> {
    let path = safe(dir, filename)?;
    if !path.exists() {
        return Ok(None);
    }
    let s = String::from_utf8(net::data(fs::File::open(path)?, 64)?)?;
    if s.trim().is_empty() {
        Ok(None)
    } else {
        Ok(Some(Uuid::parse_str(s.trim())?.to_string()))
    }
}

fn set_selected(dir: &Path, id: Option<&str>) -> Result<()> {
    atomic(dir, "selected.txt", id.unwrap_or_default().as_bytes())
}

enum ImageUse {
    Icon,
    Collection,
    Companion,
}

fn png_data(bytes: &[u8]) -> Result<(Vec<u8>, String)> {
    decode_image(bytes, ImageUse::Collection)
}

fn decode_image(bytes: &[u8], usage: ImageUse) -> Result<(Vec<u8>, String)> {
    let icon = matches!(usage, ImageUse::Icon);
    ensure!(bytes.len() <= MAX_FILE, "Cloak image is too large");
    let mut decoder = png::Decoder::new(std::io::Cursor::new(bytes));
    decoder.set_limits(png::Limits { bytes: 4 << 20 });
    decoder.set_transformations(png::Transformations::EXPAND | png::Transformations::STRIP_16);
    let mut reader = decoder.read_info()?;
    let (w, h) = reader.info().size();
    ensure!(
        reader.info().animation_control.is_none()
            && if icon {
                w == 128 && h == 128
            } else {
                (w == WIDTH && (h == HEIGHT || h == HEIGHT * FRAMES))
                    || matches!((w, h), (160, 256) | (352, 272))
            },
        "Choose an 80×128, 160×256 or 352×272 cape PNG or a Cape Studio .morncloak file"
    );
    let size = reader.output_buffer_size().context("Invalid cloak PNG")?;
    ensure!(
        size <= (WIDTH * HEIGHT * FRAMES * 4) as usize,
        "Cloak image is too large"
    );
    let mut data = vec![0; size];
    let info = reader.next_frame(&mut data)?;
    let mut rgba = Vec::with_capacity((w * h * 4) as usize);
    match info.color_type {
        png::ColorType::Rgba => rgba.extend_from_slice(&data[..info.buffer_size()]),
        png::ColorType::Rgb => {
            for rgb in data[..info.buffer_size()].as_chunks::<3>().0 {
                rgba.extend_from_slice(&[rgb[0], rgb[1], rgb[2], 255]);
            }
        }
        png::ColorType::GrayscaleAlpha => {
            for p in data[..info.buffer_size()].as_chunks::<2>().0 {
                rgba.extend_from_slice(&[p[0], p[0], p[0], p[1]]);
            }
        }
        png::ColorType::Grayscale => {
            for &v in &data[..info.buffer_size()] {
                rgba.extend_from_slice(&[v, v, v, 255]);
            }
        }
        _ => bail!("Unsupported cloak PNG"),
    }
    // A 22 × 17 atlas has a one-unit border above and beside the outer print.
    // Extract the 10 × 16 face after palette expansion, without resampling it.
    let (w, h) = if (w, h) == (352, 272) {
        const ROW: usize = 352 * 4;
        let mut face = Vec::with_capacity(160 * 256 * 4);
        for row in rgba.as_chunks::<ROW>().0.iter().skip(16) {
            face.extend_from_slice(&row[16 * 4..176 * 4]);
        }
        rgba = face;
        (160, 256)
    } else {
        (w, h)
    };
    let encode = |pixels: &[u8], height: u32| -> Result<Vec<u8>> {
        let mut out = vec![];
        {
            let mut encoder = png::Encoder::new(&mut out, w, height);
            encoder.set_color(png::ColorType::Rgba);
            encoder.set_depth(png::BitDepth::Eight);
            encoder.write_header()?.write_image_data(pixels)?;
        }
        Ok(out)
    };
    if icon {
        return Ok((encode(&rgba, h)?, String::new()));
    }
    let frame_height = if w == 160 { 256 } else { HEIGHT };
    let frame_size = (w * frame_height * 4) as usize;
    let preview = if matches!(usage, ImageUse::Collection) {
        let face = encode(&rgba[..frame_size], frame_height)?;
        let url = format!("data:image/png;base64,{}", STANDARD.encode(&face));
        // Store a high-resolution print once. Only the temporary game JAR
        // needs all sixteen copies for Companion's animation slots.
        if w == 160 {
            return Ok((face, url));
        }
        url
    } else {
        String::new()
    };
    let atlas = if h == frame_height {
        rgba.repeat(FRAMES as usize)
    } else {
        rgba
    };
    Ok((encode(&atlas, frame_height * FRAMES)?, preview))
}

fn add(dir: &Path, path: &Path, name: &str) -> Result<Vec<Cloak>> {
    let mut list = load(dir)?;
    ensure!(
        list.len() < LIMIT,
        "Your cloak collection is full (16 cloaks)"
    );
    let bytes = net::data(fs::File::open(path)?, MAX_FILE as u64)?;
    let (name, data) = if path
        .extension()
        .is_some_and(|e| e.eq_ignore_ascii_case("morncloak"))
    {
        let design: Design = serde_json::from_slice(&bytes)?;
        ensure!(design.schema == 1, "Unsupported cloak file");
        (
            if name.trim().is_empty() {
                design.name
            } else {
                name.trim().to_owned()
            },
            STANDARD.decode(design.atlas)?,
        )
    } else {
        (
            if name.trim().is_empty() {
                path.file_stem()
                    .and_then(|x| x.to_str())
                    .unwrap_or("My cloak")
                    .chars()
                    .take(48)
                    .collect()
            } else {
                name.trim().to_owned()
            },
            bytes,
        )
    };
    validate_name(&name)?;
    let (atlas, preview) = png_data(&data)?;
    list.push(Cloak {
        id: Uuid::new_v4().to_string(),
        name,
        atlas: STANDARD.encode(atlas),
        preview,
    });
    atomic(dir, "collection.json", &serde_json::to_vec(&list)?)?;
    Ok(list)
}

// Never persist the reward in collection.json. All 16 user slots remain
// available. Other viewers get a display-only copy at launch.
fn append_reward(list: &mut Vec<Cloak>, db: &Connection, profile: &str) -> Result<()> {
    if creator::owns(db, profile)? {
        list.push(vidav_assets()?);
    }
    Ok(())
}

fn vidav_assets() -> Result<Cloak> {
    let (atlas, preview) = png_data(include_bytes!("../../../src/art/vidavafk.png"))?;
    Ok(Cloak {
        id: creator::CAPE.to_owned(),
        name: "VidavAFK × Morn".to_owned(),
        atlas: STANDARD.encode(atlas),
        preview,
    })
}

fn cat_equipped(dir: &Path) -> Result<bool> {
    let path = safe(dir, "cat.txt")?;
    Ok(path.exists() && net::data(fs::File::open(path)?, 8)?.as_slice() == b"1")
}

fn response(dir: &Path, list: &[Cloak]) -> Result<Value> {
    let chosen = selected(dir)?;
    let creator_equipped = chosen.as_deref() == Some(creator::CAPE);
    let live_cape = chosen
        .as_deref()
        .filter(|id| !creator_equipped && !list.iter().any(|c| c.id == *id));
    let cat = cat_equipped(dir)?;
    let live_pet = if cat {
        None
    } else {
        read_selection(dir, "live-pet.txt")?
    };
    let selection = chosen
        .as_deref()
        .filter(|id| list.iter().any(|c| c.id == *id));
    Ok(
        json!({"items":list.iter().map(|c| json!({"id":c.id,"name":c.name,"image":c.preview})).collect::<Vec<_>>(), "equipped":selection,"creatorEquipped":creator_equipped,"catEquipped":cat,"liveCape":live_cape,"livePet":live_pet}),
    )
}

fn verify(c: &Context, account: &str) -> Result<()> {
    let accounts = tauri::async_runtime::block_on(auth::auth_state(c.app.clone()))
        .map_err(|_| anyhow!("Cannot verify account"))?;
    ensure!(
        accounts
            .accounts
            .iter()
            .any(|p| p.active && p.signed_in && !p.removing && p.profile.id == account),
        "Sign in to your Minecraft profile first"
    );
    Ok(())
}

pub(super) fn run(c: &Context, r: &Request) -> Result<Value> {
    verify(c, &r.id)?;
    match r.action {
        Action::DailyPoints => {
            let gifts = creator::gifts::current(c);
            // The active account can change while the feed downloads.
            verify(c, &r.id)?;
            return creator::gifts::receive(&c.db, &r.id, now(), &gifts);
        }
        Action::UnlockVidavCape => return creator::unlock(&c.db, &r.id),
        _ => (),
    }
    let dir = folder(&c.app.path().app_local_data_dir()?, &r.id)?;
    let mut list = load(&dir)?;
    match r.action {
        Action::CustomCloaks => (),
        Action::ImportCloak => {
            let path = pick(&c.app, &["morncloak", "png"])?;
            verify(c, &r.id)?;
            list = add(&dir, &path, r.args["name"].as_str().unwrap_or(""))?;
        }
        Action::EquipCloak if r.args.get("purchase").is_some() => {
            let price = r.args["quoted"].as_i64().context("Missing price")?;
            shop::buy(&c.db, &r.id, string(&r.args, "purchase")?, price)?;
        }
        Action::EquipCloak if r.args.get("shop").is_some() => {
            shop::equip(&dir, &shop::models(&c.db, &r.id)?, &r.args["shop"])?;
        }
        Action::EquipCloak if r.args.get("cat").is_some() => {
            ensure!(creator::owns(&c.db, &r.id)?, "Unlock this pet first.");
            let enabled = r.args["cat"].as_bool().context("Invalid pet selection")?;
            if enabled {
                atomic(&dir, "live-pet.txt", b"")?;
            }
            atomic(&dir, "cat.txt", if enabled { b"1" } else { b"0" })?;
        }
        Action::EquipCloak if r.args.get("pet").is_some() => {
            let id = r.args["pet"].as_str();
            if let Some(id) = id {
                ensure!(
                    live::cached(c).pets.iter().any(|pet| pet.id == id),
                    "Pet unavailable"
                );
                atomic(&dir, "cat.txt", b"0")?;
            }
            atomic(&dir, "live-pet.txt", id.unwrap_or_default().as_bytes())?;
        }
        Action::EquipCloak => {
            let id = r.args["cloak"].as_str();
            if id == Some(creator::CAPE) {
                ensure!(creator::owns(&c.db, &r.id)?, "Unlock this cape first.");
            } else {
                ensure!(
                    id.is_none_or(|id| list.iter().any(|c| c.id == id)
                        || live::cached(c).capes.iter().any(|cape| cape.id == id)),
                    "This cloak is not in your collection"
                );
            }
            set_selected(&dir, id)?;
        }
        Action::DeleteCloak => {
            let id = Uuid::parse_str(string(&r.args, "cloak")?)?.to_string();
            ensure!(
                list.iter().any(|c| c.id == id),
                "This cloak is not in your collection"
            );
            list.retain(|c| c.id != id);
            atomic(&dir, "collection.json", &serde_json::to_vec(&list)?)?;
            if selected(&dir)?.as_deref() == Some(id.as_str()) {
                set_selected(&dir, None)?;
            }
        }
        _ => bail!("Unknown cloak action"),
    }
    shop::describe(&dir, &shop::models(&c.db, &r.id)?, response(&dir, &list)?)
}

// Companion reads its normal catalogue and texture namespace from the staged JAR.
// Stage display-only public models for remote wearers alongside this verified
// account's unlocks and private cloaks. The changed JAR is temporary.
fn patch_jar(
    path: &Path,
    list: &[Cloak],
    catalog: &live::Catalog,
    shop_items: Vec<Value>,
) -> Result<()> {
    let mut input = ZipArchive::new(fs::File::open(path)?)?;
    let mut items: Vec<Value> = serde_json::from_reader(input.by_name("assets/morn/locker.json")?)?;
    let shared = input.by_name("app/morn/client/Outfits.class").is_ok();
    let remote = if shared && !list.iter().any(|item| item.id == creator::CAPE) {
        Some(vidav_assets()?)
    } else {
        None
    };
    if shared {
        items.extend(shop_items);
    }
    let tmp_dir = path.parent().context("Missing Companion folder")?;
    let mut temp = tempfile::NamedTempFile::new_in(tmp_dir)?;
    {
        let mut output = ZipWriter::new(temp.as_file_mut());
        for i in 0..input.len() {
            let entry = input.by_index(i)?;
            if entry.name() != "assets/morn/locker.json" {
                output.raw_copy_file(entry)?;
            }
        }
        let options =
            SimpleFileOptions::default().compression_method(zip::CompressionMethod::Deflated);
        for (i, item) in list.iter().chain(remote.iter()).enumerate() {
            let print = 18 + i;
            let bytes = STANDARD.decode(&item.atlas)?;
            let (atlas, _) = decode_image(&bytes, ImageUse::Companion)?;
            let vidav = item.id == creator::CAPE;
            if vidav {
                output.start_file("assets/morn/textures/vidavafk-moon.png", options)?;
                output.write_all(include_bytes!("../../../src/art/vidavafk-moon.png"))?;
            }
            items.push(json!({
                "name": item.name, "group": "Cloaks", "slot": "back", "bone": "body",
                "remoteOnly": vidav && remote.is_some(),
                "customId": item.id, "creatorCape": vidav || catalog.creators.contains(&item.id), "moonGlow": vidav,
                "boxes": [[0, -8, 2.71, 10, 16, 0.36, 591629, 1, print]]
            }));
            if vidav {
                output.start_file("assets/morn/firefly-cat.json", options)?;
                output.write_all(include_bytes!("../../../companion/firefly-cat.json"))?;
                output.start_file("assets/morn/textures/vidav-cat.png", options)?;
                output.write_all(include_bytes!("../../../src/art/vidav-cat.png"))?;
                items.push(json!({
                    "name": "VidavAFK black cat", "group": "Pets", "slot": "headPet", "bone": "head",
                    "remoteOnly": remote.is_some(),
                    "customId": "vidav-cat", "creatorCape": false, "moonGlow": false, "boxes": []
                }));
            }
            output.start_file(format!("assets/morn/textures/cloth{print}.png"), options)?;
            output.write_all(&atlas)?;
        }
        for pet in &catalog.pets {
            let key = format!("pet-{}", pet.id);
            output.start_file(format!("assets/morn/{key}.json"), options)?;
            output.write_all(&pet.data()?)?;
            output.start_file(format!("assets/morn/textures/{key}.png"), options)?;
            output.write_all(&pet.thumb)?;
            items.push(json!({
                "name": pet.name, "group": "Pets", "slot": "headPet", "bone": "head",
                "customId": key, "creatorCape": catalog.creators.contains(&pet.id),
                "moonGlow": false, "boxes": []
            }));
        }
        output.start_file("assets/morn/locker.json", options)?;
        serde_json::to_writer(&mut output, &items)?;
        output.finish()?;
    }
    drop(input);
    temp.as_file().sync_all()?;
    temp.persist(path)?;
    Ok(())
}

pub(super) fn stage(
    c: &Context,
    account: &str,
    temp: &Path,
    vm: &mut Vec<String>,
    manual: bool,
) -> Result<()> {
    let path = temp.join("morn-companion.jar");
    if !path.is_file() {
        return Ok(());
    }
    ensure!(
        !vm.iter()
            .any(|arg| arg.starts_with("-Dmorn.customCloakSelection=")),
        "Remove the custom cloak JVM override"
    );
    let dir = folder(&c.app.path().app_local_data_dir()?, account)?;
    let mut list = load(&dir)?;
    if !manual {
        let equipped = selected(&dir)?;
        list.retain(|item| Some(&item.id) == equipped.as_ref());
    }
    append_reward(&mut list, &c.db, account)?;
    let mut catalog = live::cached(c);
    let outfits = shop::models(&c.db, account)?;
    catalog
        .capes
        .retain(|cape| !outfits.iter().any(|item| item["customId"] == cape.id));
    list.append(&mut catalog.capes);
    patch_jar(&path, &list, &catalog, outfits)?;
    vm.push(format!(
        "-Dmorn.customCloakSelection={}",
        safe(&dir, "selected.txt")?.display()
    ));
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Read;

    #[test]
    fn indexed_cape_keeps_the_outer_print_at_full_resolution() -> Result<()> {
        let mut bytes = vec![];
        {
            let mut encoder = png::Encoder::new(&mut bytes, 352, 272);
            encoder.set_color(png::ColorType::Indexed);
            encoder.set_depth(png::BitDepth::Four);
            encoder.set_palette(vec![0, 0, 0, 250, 20, 30, 15, 25, 245]);
            let mut pixels = vec![0; 176 * 272];
            for row in pixels.as_chunks_mut::<176>().0.iter_mut().skip(16) {
                row[8..88].fill(0x11);
            }
            pixels[271 * 176 + 87] = 0x12;
            encoder.write_header()?.write_image_data(&pixels)?;
        }
        assert!(decode_image(&bytes, ImageUse::Icon).is_err());
        let (face, preview) = png_data(&bytes)?;
        let encoded = STANDARD.encode(&face);
        assert_eq!(preview, format!("data:image/png;base64,{encoded}"));
        assert_eq!(png_data(&face)?.0, face);
        let (atlas, _) = decode_image(&face, ImageUse::Companion)?;
        let mut reader = png::Decoder::new(std::io::Cursor::new(atlas)).read_info()?;
        assert_eq!(reader.info().size(), (160, 256 * FRAMES));
        const FRAME: usize = 160 * 256 * 4;
        let mut data = vec![0; FRAME * FRAMES as usize];
        reader.next_frame(&mut data)?;
        for frame in data.as_chunks::<FRAME>().0 {
            let (body, last) = frame.split_at(frame.len() - 4);
            let pixels = body.as_chunks::<4>().0;
            assert!(pixels.iter().all(|p| *p == [250, 20, 30, 255]));
            assert_eq!(last, [15, 25, 245, 255]);
        }
        Ok(())
    }

    #[test]
    fn creator_cape_is_separate_and_fits_after_sixteen_imports() -> Result<()> {
        let db = Connection::open_in_memory()?;
        db.execute_batch(creator::SCHEMA)?;
        let account = Uuid::new_v4().to_string();
        let temp = tempfile::tempdir()?;
        let dir = folder(temp.path(), &account)?;
        let mut list = Vec::new();
        append_reward(&mut list, &db, &account)?;
        assert!(list.is_empty());
        for day in 0..30 {
            creator::visit(&db, &account, day * 86_400)?;
        }
        creator::unlock(&db, &account)?;
        set_selected(&dir, Some(creator::CAPE))?;
        let reply = response(&dir, &list)?;
        assert_eq!(reply["creatorEquipped"], true);
        assert_eq!(reply["catEquipped"], false);
        atomic(&dir, "cat.txt", b"1")?;
        assert_eq!(selected(&dir)?.as_deref(), Some(creator::CAPE));
        set_selected(&dir, None)?;
        assert_eq!(response(&dir, &list)?["catEquipped"], true);
        let other = folder(temp.path(), &Uuid::new_v4().to_string())?;
        assert!(!cat_equipped(&other)?);
        assert!(reply["equipped"].is_null());
        assert_eq!(reply["items"], json!([]));

        let bytes = include_bytes!("../../../src/art/vidavafk.png");
        for _ in 0..LIMIT {
            list.push(Cloak {
                id: Uuid::new_v4().to_string(),
                name: "Import".into(),
                atlas: STANDARD.encode(bytes),
                preview: String::new(),
            });
        }
        append_reward(&mut list, &db, &account)?;
        assert_eq!(list.len(), LIMIT + 1);
        assert!(load(&dir)?.is_empty());
        let jar = temp.path().join("morn-companion.jar");
        let mut writer = ZipWriter::new(fs::File::create(&jar)?);
        writer.start_file("assets/morn/locker.json", SimpleFileOptions::default())?;
        writer.write_all(b"[]")?;
        writer.finish()?;
        patch_jar(&jar, &list, &live::Catalog::default(), vec![])?;
        let mut z = ZipArchive::new(fs::File::open(jar)?)?;
        let items: Vec<Value> = serde_json::from_reader(z.by_name("assets/morn/locker.json")?)?;
        for item in &items[..LIMIT] {
            assert_eq!(item["creatorCape"], false);
            assert_eq!(item["moonGlow"], false);
        }
        assert_eq!(items.len(), LIMIT + 2);
        assert_eq!(items[LIMIT + 1]["customId"], "vidav-cat");
        assert_eq!(items[LIMIT + 1]["bone"], "head");
        assert!(z.by_name("assets/morn/textures/vidav-cat.png")?.size() > 0);
        let model: Value = serde_json::from_reader(z.by_name("assets/morn/firefly-cat.json")?)?;
        assert_eq!(model["fps"], 24);
        assert_eq!(items[LIMIT]["moonGlow"], true);
        let mut glow = Vec::new();
        z.by_name("assets/morn/textures/vidavafk-moon.png")?
            .read_to_end(&mut glow)?;
        let expected = include_bytes!("../../../src/art/vidavafk-moon.png");
        assert_eq!(glow, expected.as_slice());
        assert_eq!(items[LIMIT]["creatorCape"], true);
        assert_eq!(items[LIMIT]["customId"], creator::CAPE);
        assert_eq!(items[LIMIT]["boxes"][0][8], 34);
        assert!(z.by_name("assets/morn/textures/cloth34.png")?.size() > 0);
        Ok(())
    }

    #[test]
    fn unowned_models_are_only_for_remote_wearers() -> Result<()> {
        let db = Connection::open_in_memory()?;
        db.execute_batch(creator::SCHEMA)?;
        let account = Uuid::new_v4().to_string();
        let dir = tempfile::tempdir()?;
        let jar = dir.path().join("morn-companion.jar");
        {
            let mut z = ZipWriter::new(fs::File::create(&jar)?);
            z.start_file("assets/morn/locker.json", SimpleFileOptions::default())?;
            z.write_all(b"[]")?;
            z.start_file(
                "app/morn/client/Outfits.class",
                SimpleFileOptions::default(),
            )?;
            z.finish()?;
        }
        let models = shop::models(&db, &account)?;
        let count = models.len();
        patch_jar(&jar, &[], &live::Catalog::default(), models)?;
        let mut z = ZipArchive::new(fs::File::open(&jar)?)?;
        let items: Vec<Value> = serde_json::from_reader(z.by_name("assets/morn/locker.json")?)?;
        assert_eq!(items.len(), count + 2);
        assert!(items.iter().all(|item| item["remoteOnly"] == true));
        assert_eq!(items[count]["customId"], creator::CAPE);
        assert_eq!(items[count + 1]["customId"], "vidav-cat");
        Ok(())
    }

    #[test]
    fn collection_is_account_bound_and_preserves_original_cloaks() -> Result<()> {
        let temp = tempfile::tempdir()?;
        let account = Uuid::new_v4();
        let a = folder(temp.path(), &account.to_string())?;
        let b = folder(temp.path(), &Uuid::new_v4().to_string())?;
        let mut bytes = vec![];
        {
            let mut encoder = png::Encoder::new(&mut bytes, WIDTH, HEIGHT);
            encoder.set_color(png::ColorType::Rgba);
            encoder.set_depth(png::BitDepth::Eight);
            encoder
                .write_header()?
                .write_image_data(&vec![255; (WIDTH * HEIGHT * 4) as usize])?;
        }
        let path = temp.path().join("cape.png");
        fs::write(&path, bytes)?;
        let list = add(&a, &path, "My cloak")?;
        assert_eq!(list.len(), 1);
        assert!(load(&b)?.is_empty());
        set_selected(&a, Some(&list[0].id))?;
        assert_eq!(selected(&a)?, Some(list[0].id.clone()));
        assert_eq!(selected(&b)?, None);
        let jar = temp.path().join("morn-companion.jar");
        {
            let mut z = ZipWriter::new(fs::File::create(&jar)?);
            z.start_file("assets/morn/locker.json", SimpleFileOptions::default())?;
            z.write_all(br#"[{"name":"Fireworks"}]"#)?;
            z.start_file(
                "assets/morn/textures/cloth8.png",
                SimpleFileOptions::default(),
            )?;
            z.write_all(b"unchanged")?;
            z.finish()?;
        }
        patch_jar(&jar, &list, &live::Catalog::default(), vec![])?;
        let mut z = ZipArchive::new(fs::File::open(jar)?)?;
        let items: Vec<Value> = serde_json::from_reader(z.by_name("assets/morn/locker.json")?)?;
        assert!(z.by_name("assets/morn/textures/vidavafk-moon.png").is_err());
        assert!(z.by_name("assets/morn/firefly-cat.json").is_err());
        assert!(z.by_name("assets/morn/textures/vidav-cat.png").is_err());
        assert_eq!(items[0]["name"], "Fireworks");
        assert_eq!(items[1]["customId"], json!(list[0].id));
        let mut original = vec![];
        z.by_name("assets/morn/textures/cloth8.png")?
            .read_to_end(&mut original)?;
        assert_eq!(original, b"unchanged");
        assert!(z.by_name("assets/morn/textures/cloth18.png")?.size() > 0);
        Ok(())
    }
}
