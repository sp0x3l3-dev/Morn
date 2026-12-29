## Morn 0.9.24 — Morn Wilds Guest Mode

- A separate original offline 3D creative sandbox: no account, no licence check for Wilds, no multiplayer, and no playtime limit.
- Seeded terrain, eight original building materials, walking, jumping, flying, and block editing.
- Local world library with automatic saves and portable world import/export. Worlds remain on this device; export them before wiping app data.
- Open Guest Mode from the sidebar, Home, Accounts or Quick Commands. Minecraft Java instances and existing account ownership requirements remain unchanged.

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
