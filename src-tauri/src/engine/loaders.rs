use super::*;
const FABRIC: &str = "https://meta.fabricmc.net/v2/versions/loader";
const QUILT: &str = "https://meta.quiltmc.org/v3/versions/loader";
const NEO: &str = "https://maven.neoforged.net/releases/net/neoforged/neoforge";
const FORGE: &str = "https://maven.minecraftforge.net/net/minecraftforge/forge";
fn prefix(mc: &str) -> String {
    let p: Vec<_> = mc.split('.').collect();
    let mut a = if p.first() == Some(&"1") {
        p[1..].to_vec()
    } else {
        p
    };
    let len = if mc.starts_with("1.") { 2 } else { 3 };
    a.resize(len, "0");
    format!("{}.", a.join("."))
}
fn order(v: &str) -> (bool, Vec<u32>) {
    (
        !v.contains('-'),
        v.split(['.', '-'])
            .map(|part| part.parse::<u32>().unwrap_or_default())
            .collect(),
    )
}
pub fn versions(c: &Context, loader: &str, mc: &str) -> Result<Value> {
    identifier(mc)?;
    let mut list = vec![];
    match loader {
        "Vanilla" => return Ok(json!([])),
        "Fabric" | "Quilt" => {
            let api = if loader == "Fabric" { FABRIC } else { QUILT };
            for entry in items(&c.json(&format!("{api}/{mc}"), 1800)?) {
                list.push(string(&entry["loader"], "version")?.to_owned())
            }
        }
        "Forge" | "NeoForge" => {
            let forge = loader == "Forge";
            let base = if forge { FORGE } else { NEO };
            let start = if forge { format!("{mc}-") } else { prefix(mc) };
            let xml = String::from_utf8(c.get(&format!("{base}/maven-metadata.xml"), 1800)?)?;
            let re = regex::Regex::new("<version>([^<]+)</version>")?;
            for captures in re.captures_iter(&xml) {
                if let Some(rest) = captures[1].strip_prefix(&start) {
                    list.push(if forge {
                        rest.to_string()
                    } else {
                        captures[1].to_string()
                    });
                }
            }
        }
        _ => bail!("Unsupported loader"),
    }
    list.retain(|v| identifier(v).is_ok());
    list.sort_by_cached_key(|v| std::cmp::Reverse(order(v)));
    list.dedup();
    if loader == "Forge" {
        if let Ok(data) = c.json(
            "https://files.minecraftforge.net/net/minecraftforge/forge/promotions_slim.json",
            3600,
        ) {
            if let Some(index) = list
                .iter()
                .position(|ver| data["promos"][format!("{mc}-recommended")] == *ver)
            {
                list.swap(0, index)
            }
        }
    }
    Ok(json!(list))
}
fn sha(c: &Context, url: &str) -> Result<String> {
    let data = c.get(&format!("{url}.sha1"), 86400)?;
    Ok(std::str::from_utf8(&data)?
        .split_whitespace()
        .next()
        .context("No repository checksum")?
        .to_lowercase())
}
pub fn maven(c: &Context, root: &Path, lib: &Value) -> Result<FileSpec> {
    let parts: Vec<_> = string(lib, "name")?.split(':').collect();
    ensure!((3..=4).contains(&parts.len()), "Invalid Maven coordinate");
    let name = parts[1];
    let version = parts[2];
    let classifier = parts.get(3).map(|s| format!("-{s}")).unwrap_or_default();
    let path = format!(
        "{}/{name}/{version}/{name}-{version}{classifier}.jar",
        parts[0].replace('.', "/")
    );
    let target = safe(root, &path)?;
    let repo = lib["url"]
        .as_str()
        .unwrap_or("https://libraries.minecraft.net")
        .trim_end_matches('/');
    let url = format!("{repo}/{path}");
    let hash = if let Some(s) = lib["sha1"].as_str() {
        s.into()
    } else {
        sha(c, &url)?
    };
    FileSpec::new(
        &url,
        target,
        &hash,
        lib["size"].as_u64().unwrap_or_default(),
    )
}
pub fn profile(c: &Context, i: &mut Instance, java: &Path) -> Result<Value> {
    if i.loader == "Vanilla" {
        return Ok(Value::Null);
    }
    c.job.phase("Resolving mod loader");
    if i.loader_version.is_empty() {
        let choices = versions(c, &i.loader, &i.version)?;
        i.loader_version = choices[0]
            .as_str()
            .context("No loader release supports this game version")?
            .into();
        c.save(i)?;
    }
    let mc = &i.version;
    let v = identifier(&i.loader_version)?;
    let profile = if matches!(i.loader.as_str(), "Fabric" | "Quilt") {
        let api = if i.loader == "Fabric" { FABRIC } else { QUILT };
        c.json(&format!("{api}/{mc}/{v}/profile/json"), 86400)?
    } else {
        let (repo, artifact, ver) = if i.loader == "Forge" {
            (FORGE, "forge", format!("{mc}-{v}"))
        } else {
            (NEO, "neoforge", v.to_owned())
        };
        let file = format!("{artifact}-{ver}-installer.jar");
        let url = format!("{repo}/{ver}/{file}");
        let installer = c.one(FileSpec::new(
            &url,
            c.root.join("installers").join(file),
            &sha(c, &url)?,
            0,
        )?)?;
        let mut jar = zip::ZipArchive::new(fs::File::open(&installer)?)?;
        let spec: Value = serde_json::from_reader(jar.by_name("install_profile.json")?)?;
        ensure!(
            spec["minecraft"] == *mc,
            "Installer targets another game version"
        );
        let name = leaf(string(&spec, "version")?)?;
        let output = c.root.join(format!("versions/{name}/{name}.json"));
        if !output.exists() {
            let profiles = c.root.join("launcher_profiles.json");
            if !profiles.exists() {
                fs::write(profiles, r#"{"profiles":{},"settings":{}}"#)?;
            }
            c.job.check()?;
            c.job.phase("Running official loader installer");
            let mut child = game::process(java)
                .current_dir(&c.root)
                .args(["-Djava.awt.headless=true", "-jar"])
                .arg(installer)
                .arg("--installClient")
                .arg(&c.root)
                .stdout(std::process::Stdio::null())
                .stderr(std::process::Stdio::null())
                .spawn()?;
            let start = std::time::Instant::now();
            loop {
                if let Some(status) = child.try_wait()? {
                    ensure!(status.success()&&output.exists(),"Loader installation failed. Check the installer log in the launcher folder and verify Java compatibility.");
                    break;
                }
                if c.job.check().is_err() || start.elapsed() > Duration::from_secs(1200) {
                    let _ = child.kill();
                    let _ = child.wait();
                    bail!("Loader installation stopped")
                }
                std::thread::sleep(Duration::from_millis(250))
            }
        }
        read_json(&output)?
    };
    ensure!(
        profile["inheritsFrom"] == *mc && profile["mainClass"].is_string(),
        "Invalid loader profile"
    );
    Ok(profile)
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn resolves_neo_versions() {
        assert_eq!(prefix("1.21.1"), "21.1.");
        assert_eq!(prefix("1.21"), "21.0.");
        assert_eq!(prefix("26.1"), "26.1.0.");
        assert!(order("0.28.9") > order("0.29.1-beta.2"));
    }
}
