use super::types::{Issue, Result, Texture};
use base64::{engine::general_purpose::STANDARD, Engine};
use serde::Deserialize;
use std::io::Cursor;

#[derive(Deserialize)]
pub struct ServiceTexture {
    id: String,
    state: String,
    url: String,
    variant: Option<String>,
    alias: Option<String>,
}

// Texture requests always go to the official host, over TLS, without credentials.
pub fn texture_url(raw: &str) -> Option<String> {
    let hash = raw
        .strip_prefix("https://textures.minecraft.net/texture/")
        .or_else(|| raw.strip_prefix("http://textures.minecraft.net/texture/"))?;
    if !(32..=64).contains(&hash.len()) || !hash.bytes().all(|b| b.is_ascii_hexdigit()) {
        return None;
    }
    Some(format!("https://textures.minecraft.net/texture/{hash}"))
}

pub fn textures(source: Vec<ServiceTexture>) -> Vec<Texture> {
    source
        .into_iter()
        .filter_map(|item| {
            Some(Texture {
                id: item.id,
                url: texture_url(&item.url)?,
                active: item.state == "ACTIVE",
                variant: item.variant,
                alias: item.alias,
            })
        })
        .collect()
}

// Only an 8-by-8 re-encoded PNG crosses the bridge. Blend the hat layer onto the face.
pub fn head(source: &[u8]) -> Result<String> {
    let bad = |_| Issue::InvalidResponse;
    let mut decoder = png::Decoder::new(Cursor::new(source));
    decoder.set_limits(png::Limits { bytes: 1024 * 1024 });
    decoder.set_transformations(png::Transformations::normalize_to_color8());
    let mut reader = decoder.read_info().map_err(bad)?;
    if !matches!(reader.info().size(), (64, 32 | 64)) || reader.info().animation_control.is_some() {
        return Err(Issue::InvalidResponse);
    }
    let mut pixels = [0u8; 64 * 64 * 4];
    let frame = reader.next_frame(&mut pixels).map_err(bad)?;
    let stride = match frame.color_type {
        png::ColorType::Rgb => 3,
        png::ColorType::Rgba => 4,
        _ => return Err(Issue::InvalidResponse),
    };
    let mut face = [0u8; 8 * 8 * 3];
    for row in 0..8 {
        for col in 0..8 {
            let offset = ((row + 8) * 64 + col + 8) * stride;
            let overlay = offset + 32 * stride;
            let alpha = if stride == 4 {
                pixels[overlay + 3] as u32
            } else {
                0
            };
            for channel in 0..3 {
                let base = pixels[offset + channel] as u32;
                let top = pixels[overlay + channel] as u32;
                face[(row * 8 + col) * 3 + channel] =
                    ((base * (255 - alpha) + top * alpha + 127) / 255) as u8;
            }
        }
    }
    let mut encoded = Vec::new();
    {
        let mut encoder = png::Encoder::new(&mut encoded, 8, 8);
        encoder.set_color(png::ColorType::Rgb);
        encoder.set_depth(png::BitDepth::Eight);
        let mut writer = encoder.write_header().map_err(|_| Issue::InvalidResponse)?;
        writer
            .write_image_data(&face)
            .map_err(|_| Issue::InvalidResponse)?;
        writer.finish().map_err(|_| Issue::InvalidResponse)?;
    }
    Ok(format!(
        "data:image/png;base64,{}",
        STANDARD.encode(encoded)
    ))
}
