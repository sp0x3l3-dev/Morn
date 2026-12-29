fn main() {
    println!("cargo:rerun-if-env-changed=MORN_MICROSOFT_CLIENT_ID");
    for name in [
        "MORN_UPDATE_CHANNEL",
        "MORN_DISCORD_ID",
        "MORN_SPOTIFY_CLIENT_ID",
        "MORN_REPOSITORY",
        "CURSEFORGE_API_KEY",
    ] {
        println!("cargo:rerun-if-env-changed={name}");
    }
    println!("cargo:rerun-if-changed=microsoft-client-id.txt");
    println!("cargo:rerun-if-changed=update-public-key.txt");
    tauri_build::build();
}
