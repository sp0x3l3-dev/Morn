## Morn 0.9.46 Preview - January 1, 2027

- **Skins → Coin shop** has five animated outfits at 120 Morn coins each. Preview them on your skin and confirm the price before buying. Unlocks stay with your Minecraft profile on this device.
- Morn Companion turns on at sign-in for supported Fabric instances with a compatible Fabric API. **Skins → In game** shows setup issues and lets you switch it off per instance. Older versions did not record opt-outs, so check this setting before playing if you previously switched it off. Equip a set before launch or switch owned sets with **Right Shift → Outfits**.
- Public cosmetics now appear to other updated Morn players in Morn LAN worlds and on servers running the matching Morn Presence relay. Server owners can install the matching presence JAR from this preview alongside Fabric API. Sharing follows your badge preference. Use **Right Ctrl → Profile → Share equipped items** to opt out. Private imports and previews stay local.
- The shop checks for new designs and prices alongside the live locker. New purchases and catalogue changes appear in Minecraft on the next launch.

## Morn 0.9.45 Preview - January 1, 2027

- **Play** turns into a red **Stop** button on the instance you launched. Use it on Home or the instance page while Minecraft is loading or running. **Play** returns when the game exits.
- Stop asks for confirmation before cancelling the launch or forcing the game to close. Use **Save and Quit** in Minecraft first if you have unsaved changes.

## Morn 0.9.44 Preview - January 1, 2027

- The owner can now use **Accounts → Give everyone** to create a gift for every player. Review the per-player amount and preview the card before confirming.
- Choose from nine templates, twelve colour palettes and eight illustrations. Customise the greeting, colours, particles, motion, lettering and frame. Each player can see their own name in the message.
- Catch up on multiple gifts in one place, including gifts published while you were offline. Each receipt applies once per profile on this device. Reduced motion is supported.

## Morn 0.9.43 Preview - January 1, 2027

- The signed-in owner can now open **Accounts → Remove coins** or **Undo gift**. Both show the player and amount before confirmation.
- If a gift is reversed before you claim it, it is cancelled. Deductions stop at zero and keep your unlocked items. Morn shows the amount actually removed.
- Update to this preview to receive balance corrections. Each receipt applies once per profile on this device.

## Morn 0.9.42 Preview - January 1, 2027

- Open Discover from the sidebar to browse without selecting an instance. Choose a target or use **Add content** in an instance to see pink **Add** buttons that turn grey and say **Added** once installed.
- Removing a mod clears its installed status and stale missing-file warnings. Disabled mods still count as added.
- The signed-in Morn owner can now review and send live coin gifts from **Accounts → Give coins**.

## Morn 0.9.41 Preview - January 1, 2027

- Minecraft, imported, creator and Locker capes now share a 10 × 16 shape. The cloth trails behind you as you move and settles when you stop.
- Import a 352×272 cape PNG or a 160×256 print in **Skins → My cloaks**. Morn keeps the full resolution of the outer design.
- Restart Minecraft after the launcher updates to use the new cape movement.

## Morn 0.9.40 Preview - January 1, 2027

**Happy New Year!**
- Sign in with your Minecraft Java profile to receive 50 coins and a New Year animation. You still get your usual 10 daily coins.
- Future gifts arrive while Morn is open. Each gift adds coins once per profile on this device. If you are offline, Morn checks again when you reconnect.

## Morn 0.9.39 Preview - December 31, 2026

**Changed**
- All five cats are 25% larger. They crouch, push off with their back paws and land front paws first after catching the firefly.
- VidavAFK’s black cat now has two green eyes in the Locker and in game.

## Morn 0.9.38 Preview - December 31, 2026

**Changed**
- Preview, equip and remove imported and unlocked creator capes under **Skins → Capes**. Your Minecraft cape stays on your account underneath the local Morn design.

**Fixed**
- The launcher and in-game Locker now recognise the same Minecraft account as Morn’s owner.
- Removed Morn’s hotbar and menu button themes. Minecraft draws both, avoiding the first-frame hotbar crash. The optional inventory shortcut uses a standard button.

## Morn 0.9.37 Preview - December 31, 2026

**Changed**
- Find all four regular cat coats beside Goldfish under **Cloaks & pets → Pets**. They wake up, leap to catch a winged firefly and curl back down.
- Your Goldfish now swims through the air beside you, turning and flicking its tail in the Locker and in game.

**Fixed**
- The Locker now shows the same size and movement when you switch between cloak designs.

## Morn 0.9.36 Preview - December 31, 2026

**Changed**
- Startup updates take priority when multiple dialogs are waiting to open.
- Switching Minecraft profiles clears pending sign-in notifications from the previous profile.

## Morn 0.9.35 Preview - December 31, 2026

**Added**
- Starting with this build, Morn can install signed updates automatically at startup. Choose **Later** during the 10-second countdown or turn this off in **Settings → About**.

**Changed**
- Clothing in the Locker and in game is thinner and sways more gently when you move.

**Fixed**
- Rotating your character in the Locker no longer makes a single item look like two separate layers.

# 0.9.34 — Quick installs and clearer mod lists

- Select an instance in **Discover** and use **Add** to install a compatible mod directly from the results. Open the mod page to choose a specific release.
- Mods already in that instance now show **Already downloaded**, even when disabled.
- Find mods by their Modrinth icons in **Content**. Saved skins and the sidebar now show player faces.
- Fixed a Morn Companion crash that could happen when the title screen first appeared.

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
