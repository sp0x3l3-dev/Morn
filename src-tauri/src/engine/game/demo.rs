// This module and its IPC action are excluded when debug assertions are off.
use super::*;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Options {
    dry_run: bool,
}

fn isolated_instance(source: &Instance) -> Result<Instance> {
    source.validate()?;
    ensure!(
        source.loader == "Vanilla",
        "Demo requires a Vanilla instance"
    );
    Ok(Instance {
        id: source.id.clone(),
        name: source.name.clone(),
        version: source.version.clone(),
        loader: source.loader.clone(),
        ram: source.ram,
        ..Default::default()
    })
}

pub(super) fn arguments(base: &Value) -> Result<Vec<String>> {
    let raw = &base["arguments"]["game"];
    let advertised = items(raw).iter().any(|entry| {
        entry["value"] == "--demo"
            && items(&entry["rules"])
                .iter()
                .any(|rule| rule["action"] == "allow" && rule["features"]["is_demo_user"] == true)
    });
    ensure!(
        advertised,
        "This version does not declare Mojang's demo mode"
    );
    let mut game = args(raw, "");
    game.retain(|arg| arg != "--demo");
    game.push("--demo".into());
    Ok(game)
}

// Keep the preview independent of the network, account vault, Java process and user hooks.
fn preview(c: &Context, i: &Instance) -> Result<Value> {
    let v = &i.version;
    let metadata = safe(&c.root, &format!("versions/{v}/{v}.json"))?;
    let base = read_json(&metadata)
        .context("Local metadata is missing or unreadable. Prepare this instance first.")?;
    ensure!(
        base["id"] == *v,
        "Local game metadata does not match the instance"
    );
    arguments(&base)?;
    let major = base["javaVersion"]["majorVersion"].as_u64().unwrap_or(8);
    let client = FileSpec::moj(
        &base["downloads"]["client"],
        safe(&c.root, &format!("versions/{v}/{v}.jar"))?,
    )?;
    let memory = if i.ram == 0 { c.config.ram } else { i.ram };
    Ok(json!({
        "version": v, "main": string(&base, "mainClass")?, "java": major,
        "javaPresent": java_path(&runtime_folder(&c.root, major)).is_some(),
        "clientVerified": client.valid(&client.path)?,
        "memory": memory, "flag": "--demo"
    }))
}

pub(in crate::engine) fn run(c: &Context, source: &Instance, args: &Value) -> Result<Value> {
    let options: Options = serde_json::from_value(args.clone())?;
    let mut instance = isolated_instance(source)?;
    if options.dry_run {
        return preview(c, &instance);
    }
    let dir = tempfile::Builder::new()
        .prefix("morn-demo-")
        .tempdir_in(&c.root)?;
    // Normal Play performs the same two account checks and injects the real session.
    start(
        c,
        &mut instance,
        Mode::Demo(dir.path().to_owned()),
        &Value::Null,
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn mode_must_be_explicit_and_cannot_override_identity() {
        for input in [
            json!({}),
            json!({"dryRun":"false"}),
            json!({"dryRun":false,"account":"other"}),
        ] {
            assert!(serde_json::from_value::<Options>(input).is_err());
        }
        assert!(
            serde_json::from_value::<Options>(json!({"dryRun":true}))
                .unwrap()
                .dry_run
        );
    }

    #[test]
    fn demo_flag_is_declared_by_the_version_and_absent_from_normal_play() {
        let base = json!({"arguments":{"game":["--username", "player",
            {"rules":[{"action":"allow","features":{"is_demo_user":true}}],"value":"--demo"}]}});
        assert_eq!(
            args(&base["arguments"]["game"], ""),
            ["--username", "player"]
        );
        assert_eq!(
            arguments(&base).unwrap(),
            ["--username", "player", "--demo"]
        );
        assert!(arguments(&json!({"arguments":{"game":["--demo"]}})).is_err());
    }

    #[test]
    fn temporary_instance_does_not_inherit_hooks_or_overrides() {
        let mut source = Instance {
            name: "Local".into(),
            version: "1.21".into(),
            loader: "Vanilla".into(),
            ram: 2048,
            pre: "custom".into(),
            post: "custom".into(),
            env: "TEST=yes".into(),
            java: "custom".into(),
            jvm: "custom".into(),
            quick: "server:example".into(),
            profile: "Balanced".into(),
            automatic_backup: true,
            ..Default::default()
        };
        let demo = isolated_instance(&source).unwrap();
        assert_eq!(demo.ram, 2048);
        assert!(!demo.automatic_backup);
        assert!([
            demo.pre,
            demo.post,
            demo.env,
            demo.java,
            demo.jvm,
            demo.quick,
            demo.profile
        ]
        .iter()
        .all(String::is_empty));
        source.loader = "Fabric".into();
        assert!(isolated_instance(&source).is_err());
    }
}
