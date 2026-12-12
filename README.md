# Morn

A desktop launcher for Minecraft Java Edition built with Tauri 2, Rust, React and TypeScript.

**Development preview.** This build has no registered Microsoft app ID. Live sign-in, game launches and the full installer matrix still need verification. Use a separate instance and keep independent world backups. Only install trusted mods or launch hooks.

![Morn Home](site/home.png)

## License and branding

The source code is licensed under [GNU GPL version 3 only](LICENSE). The Morn name and logo are not covered by this license. Use your own branding when distributing a fork. Dependencies retain their own licenses, listed in [DEPENDENCIES.csv](DEPENDENCIES.csv).

## Run from source

Install the [Tauri desktop prerequisites](https://v2.tauri.app/start/prerequisites/), stable Rust and Node.js 24. Windows needs the Visual Studio C++ desktop workload and WebView2. Linux also needs a running Secret Service keyring.

```sh
npm ci
npm run tauri dev
```

Open Instances and choose PvP Practice or create a Vanilla instance. Prepare downloads and verifies the game and required Java runtime. Play requires a verified Java Edition account. Ctrl+K opens commands. Ctrl+J opens downloads and activity.

## Connect Microsoft

1. In the [Azure portal](https://portal.azure.com/), open Microsoft Entra ID → App registrations → New registration.
2. Enter Morn. Choose personal Microsoft accounts only and leave the redirect URI blank for device-code authorization. Select Register.
3. Copy Application (client) ID from Overview. Under Authentication → Advanced settings, enable Allow public client flows and save.
4. Open [Mojang's review guidance](https://help.minecraft.net/hc/en-us/articles/16254801392141-New-Java-Edition-Game-Service-API-Review-or-Application-Process) and [apply for access](https://aka.ms/mce-reviewappid) using this client ID. Registration alone does not give a new launcher access.
5. In Accounts, paste the public client ID and save. To embed it at build time, replace the single line in `src-tauri/microsoft-client-id.txt` or set `MORN_MICROSOFT_CLIENT_ID`. Never include a client secret.
6. Select Add a Microsoft account, open Microsoft sign-in and enter only the code generated on your device. Morn requests `XboxLive.signin offline_access`.

Morn keeps refresh credentials in the system credential manager. Sign out before removing local files. If a credential store is locked, unlock it and retry removal. A cached profile alone cannot start Minecraft.

## Build and test

```sh
npm run check
npm run build
npm run tauri build
npm run build:site
```

The website is generated into `_site`. The Pages workflow takes the owner and repository from GitHub. For local preview, serve the folder over HTTP. Set `MORN_CONTACT` to a public project email for the privacy contact.

The Build Morn workflow can produce unsigned preview installers from a manual run. A stable `v` tag must match the version in package.json, Cargo.toml and tauri.conf.json. Set the Actions variables `MORN_MICROSOFT_CLIENT_ID` and `MORN_UPDATER_PUBLIC_KEY` and the Actions secrets `TAURI_SIGNING_PRIVATE_KEY` and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` before tagging. Keep a protected backup of the signing key. Stable releases are drafts until reviewed. Tauri update signatures and OS publisher signatures are separate.

Optional integrations use `MORN_DISCORD_ID` at build time and `CURSEFORGE_API_KEY` in the local app environment. Never distribute a CurseForge key in the repository. Morn codes and .mrpack exports share supported downloadable files, loader and version. Local settings, credentials and worlds are excluded.

Not an official Minecraft product, not approved by or associated with Mojang or Microsoft.

