# Morn — official downloads and legacy source archive

> **Licence transition (January 2027):** Morn's future launcher and Companion development is now private. The next new release after 0.9.46 will be distributed under the [Morn proprietary software licence](MORN-LICENSE.txt) for Morn-owned materials. The historical source and published GPLv3 releases through 0.9.46 retain their existing licence and rights. This public repository remains the official home of [downloads](https://github.com/sp0x3l3-dev/Morn/releases), signed updates, website, live services and support. The source below is the legacy GPL snapshot, not source for future proprietary builds. Do not submit or publish unreleased private source here.

A desktop launcher for Minecraft Java Edition built with Tauri 2, Rust, React and TypeScript. Made by [sp0x3l](https://www.youtube.com/@sp0x3lMC) · © 2026 sp0x3l.

**Development preview.** Published builds require Morn’s registered Microsoft application ID. Live sign-in and gameplay still need verification. Use a separate instance and keep independent world backups. Only install trusted mods or launch hooks.

![Morn Home](site/home.svg)

## License and branding

The legacy application source preserved here is licensed under [GNU GPL version 3 only](LICENSE). The Morn name and logo are not covered by that licence. Use your own branding when distributing a lawful legacy fork. Future proprietary releases have [separate terms](MORN-LICENSE.txt); those terms do not withdraw rights already granted under GPLv3. Dependencies retain their own licenses, listed in [DEPENDENCIES.csv](DEPENDENCIES.csv) and [THIRD-PARTY-COSMETICS.md](THIRD-PARTY-COSMETICS.md).

## Run from source

Install the [Tauri desktop prerequisites](https://v2.tauri.app/start/prerequisites/), stable Rust and Node.js 24. Windows needs the Visual Studio C++ desktop workload and WebView2. Linux also needs a running Secret Service keyring.

```sh
npm ci
npm run tauri dev
```

Open **Settings → Display** to choose Dark or Light. The sunset button in the title bar toggles Eye comfort independently. Morn saves both choices locally. Morn always uses the pink M mark. Existing logo preferences are ignored.

Use the left rail to switch between Home, Discover, Instances, servers, skins, downloads and settings. The player menu opens Accounts. Select an instance and choose **Options → Export .mrpack** to save a pack. Alt+Left and Alt+Right navigate between pages.

New libraries start empty. On the first upgrade from a library with sample instances, Morn checks the old setup marker, original records, folder dates and contents. Recognized unused samples move to **Settings → Launcher → Archived instances**. Their folders stay in place. Open **Options → Archive** to hide an instance manually. You can restore it at any time.

Home, Hosting and Display shuffle seven Java Edition panoramas at ten-second intervals. Each image uses two adjacent faces of a single panorama from the game asset cache. Home also reads the game’s block icons. Missing artwork is fetched from Mojang’s resource server and checked against the original asset hashes. Custom icons take priority. The pictures are not distributed in the source or installer.

Open **Create instance** and choose one of these paths.

- **Custom** lets you name a Vanilla, Fabric, Quilt, Forge or NeoForge instance.
- **Modpacks** opens Fabulously Optimized, the Modrinth catalog or local pack import. Choose a release to create an isolated instance using the pack’s game and loader versions.
- **OptiFine** accepts a local HD U JAR from [OptiFine](https://optifine.net/downloads). Choose the exact Minecraft version and Forge or NeoForge build listed next to the download. Keep the original filename. Standalone and N/A builds are unsupported. Morn checks the filename and archive structure. Only use files you trust.

Automatic backups run in the background after a normal game exit when worlds exist. Keep Morn open to finish. Starting another task that changes files can interrupt the copy. Check **Downloads & activity** for the result. To save before playing, open **Worlds** and make a manual backup.

Prepare downloads and verifies the game and required Java runtime. Play requires a verified Java Edition account. Ctrl+K opens commands. Ctrl+J opens downloads and activity.

## Performance

After the first game session, close Minecraft and open **Instances → your instance → Content → Performance**. Review the proposed changes and choose **Apply FPS boost**. Morn lowers render distance to eight chunks if it is higher, reduces particles and turns off clouds and entity shadows where supported. The changes affect only this instance. Return here to restore the previous values. A setting you changed again in game keeps its new value.

The optimization mod buttons are separate. Fabric, Quilt and NeoForge need compatible mod releases for the selected game version. No performance mods are installed automatically.

During the same Morn session, Play can reuse verification results for up to four hours for unchanged Minecraft PNG and OGG assets. This relies on file size and timestamps. Use **Prepare** to force a fresh check if a file may be damaged. Game clients and downloaded libraries always go through checksum verification.

To repeat the local file benchmarks in PowerShell, run the following commands in the project folder. These tests use generated data. Compare end-to-end launch time and in-game FPS separately with the same instance, world, camera position and resolution.

```powershell
$env:MORN_BENCH_INDEX = "1"
cargo test --manifest-path src-tauri/Cargo.toml --locked --lib -- large_asset_index verified_media_recheck --test-threads=1 --nocapture
Remove-Item Env:MORN_BENCH_INDEX
```

## Returning to a saved account

Morn refreshes the selected account using the system credential store. It can reselect an enrolled owner profile at startup when there is no active account. Manual sign-out removes the saved credential. Microsoft can require a new sign-in. For a GitHub-linked Microsoft account, choose **Use a linked GitHub account** and follow the options offered on Microsoft’s verification page. A GitHub connection alone does not establish ownership of Java Edition.

## Activity and player customisation

### Creator capes

Open **Skins → Creator capes** to preview the VidavAFK × Morn cape and black cat. Your signed-in Minecraft profile earns 10 coins each day you open Morn (00:00 UTC reset). Unlock both items for 300 coins. The Morn owner and VidavAFK receive this bundle automatically, without spending coins. Previous purchases stay unlocked. Coins and unlocks are saved on this device for the signed-in profile.

Open **Skins → Capes** to preview Minecraft capes, your imports from **My cloaks**, and unlocked creator capes. Choose a Morn design and select **Equip Morn cape**. Creator rewards leave all 16 import slots available. Enable **In game → Morn Companion** on a supported Fabric instance and launch through Morn. Only you see the local cape. Choose **Remove Morn cape** to reveal your Minecraft cape again. You can also manage the bundle in game under **Right Shift → Creators**.

The launcher always previews the crescent. In the Overworld, its glow fades in at dusk and fades out by morning. Equipping an Elytra puts your current Morn design on both wings while standing or gliding. Unequip the Elytra to restore the cloak. This works with built-in, imported and creator cloaks. The effect is cosmetic. In the in-game Locker, open **Settings → Glow** to choose **Night only**, **Full glow**, **Blinking**, or **Off** separately for the Vidav cloak and halo. Off keeps the item equipped in normal lighting. The Halo category has 12 original animated colour variants, including orange and rainbow. Normal servers still show your own cosmetics locally. Other Morn players can see the equipped Vidav cloak (including Elytra) and halo on a matching Fabric server running the updated Morn Presence relay. Disable **Share cosmetics** to stop sharing your look. Other clients without Morn see vanilla equipment only.

### Adding mods

Open **Content → Add content** or select your target instance in **Discover → Mods**. Choose **Add** and confirm the trusted mod and its dependencies. **Already downloaded** means that the selected instance already has the Modrinth project, even if disabled. Enable it from **Content** or open the project to choose a different version. Local files without a Modrinth project ID use a fallback icon.

Open **Activity** for a seven-day or thirty-day chart, instance rankings and local history. Select **Playtime settings** to pause or clear recording. Timing starts when Java launches and includes the menu. All accounts on this computer share the same local history.

Choose **Skins → In game**, select a Fabric 26.2 or 26.3 instance and enable **Morn Companion**. Both use Java 25. For 26.2 use Fabric Loader 0.20.1+ and Fabric API 0.161.2+26.2. For 26.3 use Loader 0.19.5+ and Fabric API 0.170.x. An integrated launch shares up to 64 saved skins with the instance. Turning off the companion takes effect on your next launch.

Press **Right Shift** in a world to open the Locker. You can enable a standard inventory shortcut under **Right Ctrl → Profile**. Remap **Open Morn Locker** in Minecraft’s key binds if needed. The new companion leaves separately installed mods, files and key bindings alone.

Press **Right Ctrl** or open **Settings** in the locker to choose Vanilla, Fresh or Vivid colours. Minecraft draws the hotbar and menu buttons. The Locker keeps its own accent and motion options. You can hide your cosmetics and the inventory button, or disable Morn badge sharing.


Choose **Skins → Cloaks & fish** in Morn or select a category in the game locker. Preview an item, rotate the model and choose **Equip**. A new item replaces only the one in its slot. Outfits are local in `config/morn/studio.json`. Morn retains previous slot assignments in the file for compatibility with 0.9.14.

The pink M in game is a presence indicator. Other players need a running Morn companion and a compatible Fabric 26.3 server that relays the signal. A regular server leaves remote names unmarked. No player list is sent to a third party. This signal is self-reported and should never be used for permissions. See [the companion notes](companion/REVIEW.md) to build the optional server mod.

## Local servers

Open Servers and choose New server to run Vanilla, Fabric or Paper on 127.0.0.1. Use a supported release from Minecraft 1.18 onwards, review the EULA and leave Morn running. The console shows when it is ready to join. Internet access is needed to prepare files and authenticate players. Only install trusted plugins and mods. These can run code as the current user.

Morn stores each server under local-servers in its local application data directory. The server is private to this computer. Scheduled backups stop the server, save the world and restart it. Morn keeps the latest five automatic backups. Restore preserves a copy of the current world. Back up valuable data separately before making changes.

## Connect Microsoft

Players select **Accounts → Sign in with Microsoft**. The public application ID is included. Only enter the temporary verification code on the Microsoft page. You do not need an Azure account or an application registration to use Morn.

### For maintainers of independent builds

1. In the [Azure portal](https://portal.azure.com/), open Microsoft Entra ID → App registrations → New registration.
2. Enter Morn. Choose personal Microsoft accounts only and leave the redirect URI blank for device-code authorization. Select Register.
3. Copy Application (client) ID from Overview. Under Authentication → Advanced settings, enable Allow public client flows and save.
4. Open [Mojang's review guidance](https://help.minecraft.net/hc/en-us/articles/16254801392141-New-Java-Edition-Game-Service-API-Review-or-Application-Process) and [apply for access](https://aka.ms/mce-reviewappid) using this client ID. Registration alone does not give a new launcher access.
5. Before building, replace the single line in `src-tauri/microsoft-client-id.txt` or set `MORN_MICROSOFT_CLIENT_ID`. Never include a client secret.
6. Select Sign in with Microsoft, open Microsoft sign-in and enter only the code generated on your device. Morn requests `XboxLive.signin offline_access`.

Morn keeps refresh credentials in the system credential manager. Sign out before removing local files. If a credential store is locked, unlock it and retry removal. A cached profile alone cannot start Minecraft.

## Build and test

```sh
npm run check
npm run build
npm run tauri build
npm run build:site
```

The website is generated into `_site`. The Pages workflow takes the owner and repository from GitHub. For local preview, serve the folder over HTTP. Set `MORN_CONTACT` to a public project email for the privacy contact.

## Updating the existing installation

Morn 0.9.0 needs one manual upgrade. Close Morn, including the tray, and run the matching installer in the existing location. Keep EXE installations on EXE and MSI installations on MSI. Keep a separate backup of worlds. Starting with 0.9.1, select **Update available** in the title bar or **Settings → About → Check for updates** (in 0.9.1, **Settings → Check for updates**). Choose **Update and restart** to install the verified package, or **Later** to keep working. The application ID remains app.morn.launcher.

## Historical release workflow

The instructions below document the legacy public build system. Future official releases must be built in the private development repository and only their approved binaries and signed manifests published here.

1. Increase the version in package.json, package-lock.json, both Rust manifests and tauri.conf.json. Update RELEASE-NOTES.md. Use a new numeric version for each build intended for in-app distribution.
2. Run **Build Morn** on main with preview publishing selected. The workflow checks both Windows upgrades, then signs the update packages with the MORN_UPDATE_SIGNING_KEY Actions secret. The corresponding public verification key is in src-tauri/update-public-key.txt. Keep the private key secret. Replacing it can require existing installations to upgrade manually.
3. Run **Verify Morn installers** against the published tag. The website reads GitHub Releases directly. Published previews can receive newer signed previews or stable releases. Stable builds only see stable releases.
4. Stable tags must match the application version with a leading v. Verify the approved public ID in src-tauri/microsoft-client-id.txt or override it with MORN_MICROSOFT_CLIENT_ID. The workflow creates a draft for review. Windows publisher signing and Apple notarization are separate from the update signature.

For Windows publisher signing with a compatible exportable certificate, set the private Actions secrets `MORN_WINDOWS_PFX_BASE64` and `MORN_WINDOWS_PFX_PASSWORD` on the trusted release repository. The Windows release job imports the certificate on the temporary runner, signs the app and checks the executable and installers. Without a certificate these builds are unsigned by Windows standards. The updater signing key cannot identify the Windows publisher. Never commit private keys or upload them in issues. Hardware-backed certificates require their provider’s signing integration.

Optional integrations use `MORN_DISCORD_ID` at build time and `CURSEFORGE_API_KEY` in the local app environment. Never distribute a CurseForge key in the repository. Morn codes and .mrpack exports share supported downloadable files, loader and version. Local settings, credentials and worlds are excluded.

Morn’s registered AppID is approved by Mojang Enforcement for Minecraft Java Edition service API access. This approval applies to API access, not product endorsement.

Not an official Minecraft product, not approved by or associated with Mojang or Microsoft.


### Automatic full-instance recovery (Windows/OneDrive)

Enable automatic recovery once in Morn with your Minecraft profile and private OneDrive account. Existing opted-in profiles migrate automatically. Morn saves every instance folder in the background while running (including in the tray), after changes and at least daily when idle. On a new installation, sign into the same Minecraft profile and OneDrive; missing instances are restored automatically from the newest available backup before new backups start. Existing instances are never overwritten. Check OneDrive has finished syncing before reinstalling Windows. Morn does not operate its own backup storage. Disable recovery in Settings if you no longer want it.

### Spotify account connection

Spotify’s browser player and Morn’s account connection are different. For personal non-commercial testing, create your own Spotify Web API app at https://developer.spotify.com/dashboard and register `http://127.0.0.1:43821/callback`. In Morn, open Music → Set up Spotify connection, enter only the public Client ID, and then Connect Spotify account. Approve in the browser and return to Morn. Spotify access and playback eligibility depend on your account and app tier. The app stores the public Client ID locally; session access tokens are held in memory, not in backup archives. Reconnect if the session expires or Morn is restarted.

For a public release, request Spotify Business access for Morn and set the approved public Client ID as the repository Actions variable `MORN_SPOTIFY_CLIENT_ID`. Do not supply a client secret. The release must use the same registered callback. The website option remains available without an API connection.
