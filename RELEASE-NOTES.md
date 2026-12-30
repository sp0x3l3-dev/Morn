# 0.9.34 — Creator capes, Elytra and quick installs

- Preview the VidavAFK × Morn cape in **Skins → Creator capes**. The launcher previews the pulse at any time. In game the crescent fades in at sunset in the Overworld and fades out at sunrise. Choose reduced motion in Morn or instant motion in Companion for a steady glow.
- Earn 10 free points per signed-in day, then spend 50 points to unlock the cape. Days reset at midnight UTC. Each profile keeps its own progress on this device.
- Equip it in Morn or under **Creators** in the in-game Locker on supported Fabric instances. All 16 custom cloak slots remain available.
- Wear an Elytra to show your Morn cloak design on both wings, including custom imports and animated creator capes. Removing the Elytra restores the cloak.
- Use **Add** in Discover to install a compatible mod directly into the selected instance. Downloaded mods show **Already downloaded** even when disabled. Open a mod to choose another release.
- See Modrinth project icons in **Content** and player faces beside saved skins and in the sidebar.
- Fixed a Companion title screen crash when a button first renders.

# 0.9.33 — Cloaks & Goldfish

- Removed all Morn emotes, previews, audio, keybind and purchase flow.
- Kept cloaks, custom account cloaks and Goldfish; retired all other gear without renumbering saved IDs.
- Old outfits keep compatible gear. Removed shop; existing local coin balances are not charged or refunded.

## Morn 0.9.32 — Official Minecraft article artwork

- Home can display the official Minecraft key-art article header, directly from Minecraft.net, alongside version-specific release headers.
- The source credit opens the relevant official article. The UI remains independently branded as Morn.
- Original local fallback artwork remains available offline; custom instance icons remain unchanged.

## Morn 0.9.31 — Custom account cloaks and flowing cape motion

- Cape Studio exports a .morncloak design (including animation), not a resource pack.
- Import designs into Locker → My cloaks while signed in. Up to 16 per profile, with equip, unequip, preview and delete controls.
- Supported Companion instances include the profile's custom cloaks as independent entries in the in-game Cloaks collection. Existing catalogue assets and Fireworks cloak are unchanged.
- Cloak selection is stored independently for each account across its supported instances on the same device. No external upload or other-player visibility.
- Walk animation now has greater cloth curvature and travelling lower-hem ripples.
- Morn has a dedicated Key Binds category for its Locker, Settings and Emotes shortcuts.

## Morn 0.9.30 — Spotify account connection

- Separate opening Spotify's website from connecting a Spotify account through OAuth PKCE.
- Add an optional personal developer setup with an exact loopback redirect URI and local public Client ID configuration; no password or secret is collected.
- Show confirmation only when Morn receives an actual access token. Published builds can use the approved Spotify app's Client ID through the release configuration.
- Spotify developer access, public rollout and playback eligibility remain subject to Spotify's approval and account tier.

## Morn 0.9.29 — Automatic instance recovery

- Full-instance backups now run in the native background process, including while Morn is in the tray, after library changes or Minecraft exits and at least daily while idle.
- Existing opt-ins are carried forward. New users can enable private OneDrive backup and recovery once.
- On reinstall, sign into the same Minecraft profile and OneDrive; Morn automatically restores missing instances from the latest available backup before starting new backups. Existing instances are never overwritten.
- Includes worlds, mods, resource packs, shaders, settings and archived instances. Two complete generations are retained. OneDrive must finish syncing before a disk wipe.

## Morn 0.9.28 — Mojang API approval clarification

- Settings → About and the website now acknowledge that Morn's registered AppID was approved for Java Edition API access by Mojang Enforcement. Morn remains an independent, unofficial launcher.
- No changes to instance folders, account backup archives or existing settings.

## Morn 0.9.27 — Minecraft 1.21.11 and 26.1 Companion ports

- Added the matching Fabric 1.21.11 Companion JAR (Java 21, Loader 0.18.4+, Fabric API 0.141.4–0.141.7 for 1.21.11).
- Added separate 26.1, 26.1.1 and 26.1.2 builds (Loader 0.20.1+, Fabric API 0.155.5+26.1.2). All three passed Fabric mixin and entry-point smoke tests; full gameplay QA remains pending.
- Enable it from Locker → In game on eligible Fabric instances. Existing 26.2 and 26.3 Companion support and saved instances remain intact.
- Unsupported versions are not given an incompatible JAR. Additional versions need their own builds and checks.

## Morn 0.9.26 — Companion version expansion (first port)

- Added a separate Minecraft Fabric 26.2 Companion build using Java 25, Loader 0.20.1 or newer, and Fabric API 0.161.2+26.2.
- Existing 26.3 support remains unchanged. Locker, emotes, world colours, menus and cosmetics use the matching version-specific JAR.
- The 26.2 Fabric mixin and entry-point smoke test passed. Live rendering/gameplay still needs manual QA. Other versions remain unsupported pending their own ports; the 26.x compatibility audit is included.

## Morn 0.9.25 — Minecraft launcher only

- Removed the separate Morn Wilds guest sandbox and its navigation entry points. Morn launches actual Minecraft Java Edition.
- Retained the previously verified Vanilla offline singleplayer feature and normal Minecraft account verification. No changes to Minecraft instances, mods, worlds or settings.

## Morn 0.9.23 — Offline singleplayer

- Play modern Vanilla singleplayer worlds without an online account refresh using a securely cached, unexpired session from an account that previously verified ownership.
- Offline launches use prepared local files and managed Java; no custom hooks, JVM overrides, mod loaders, server Quick Play or Realms. The official client multiplayer and chat restrictions are applied.
- Existing worlds, settings and automatic local backups are preserved. Sign out, account rejection or expiry prevents offline launch. First-time Java Edition ownership verification still requires signing in.

## Morn 0.9.22 — Licensed cosmetic models

- Replaced 34 existing cosmetic entries, or their chest pieces, with actual licensed Quaternius meshes: packs, crowns, fish, fox, ray, robots, crystals and armour.
- Shared model data in the launcher and companion, with rendered catalogue previews and existing item IDs preserved.
- Original source materials are baked as vertex colours; themed recolours and Morn motion remain. Other cosmetics are unchanged.
- See THIRD-PARTY-COSMETICS.md for source and licence details.

## Morn 0.9.21 — Instance recovery and sculpted cosmetics

### Instance recovery (Windows with OneDrive)

- Sign in, then open **Settings → Launcher → Instance backup & recovery** and opt in. Morn compresses every instance and archived instance into a recovery point in the user's OneDrive folder, including each folder's worlds, mods, resource packs, shader packs, configs, options and launcher instance records.
- Back up now or allow automatic copies after play and once a day while Morn is open and idle. The latest two generations are retained. OneDrive must be signed in, have enough space and finish syncing before the device is wiped.
- After reinstalling Windows or Morn, sign into the same OneDrive and Minecraft profiles. Morn discovers the recovery points, offers restore, and imports every missing instance without overwriting existing folders or records.
- No Morn telemetry or central backup server; no account tokens are included. Instance files may contain private data and executable mods or hooks. Only restore your own trusted backups. Linked files are rejected rather than silently omitted.

### Cosmetics

- All 90 existing locker and shop items keep their IDs, slots, ownership and prints.
- Sculpted surface geometry replaces box primitives with rounded panels, organic pet shapes, tapered feathers, angular gems and curved metallic links in both the 3D launcher and the embedded Fabric 26.3 companion.
- Smooth normals, refined material lighting, shaded gallery illustrations, and sixteen-segment flowing cloaks.

Windows and Linux preview; OneDrive recovery requires a configured OneDrive sync folder. Actual cloud synchronization and in-game visual QA require testing on a real signed-in Windows machine.
