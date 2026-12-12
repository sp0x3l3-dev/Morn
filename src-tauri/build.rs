fn main() {
    println!("cargo:rerun-if-env-changed=MORN_MICROSOFT_CLIENT_ID");
    for name in [
        "MORN_UPDATER_PUBLIC_KEY",
        "MORN_UPDATER_URL",
        "MORN_DISCORD_ID",
        "MORN_REPOSITORY",
        "CURSEFORGE_API_KEY",
    ] {
        println!("cargo:rerun-if-env-changed={name}");
    }
    println!("cargo:rerun-if-changed=microsoft-client-id.txt");
    tauri_build::build();
}
