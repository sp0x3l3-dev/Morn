# Morn Companion

## Quick start

1. Close Minecraft and select a Fabric 26.2 or 26.3 instance under **Skins → In game**. Both use Java 25. For 26.2 use Loader 0.20.1+ and API 0.161.2+26.2; for 26.3 use Loader 0.19.5+ and API 0.170.x. Disable any standalone copy of Morn Companion before enabling the integrated one.
2. Start a world. Use **Right Ctrl** for Morn Settings or **Right Shift** for the locker. Remap both in Minecraft’s key binds. Some shaders can override the world colours.
3. Choose a public cloak, pet or purchased pair of wings in the locker. Imported cloaks remain private.
4. To disable the companion, return to **Skins → In game**. Other mods and skins remain untouched.

Use **Skins → Coin shop** in the launcher to purchase wings before starting the game. A locked model can render on another wearer without appearing in your collection.

## Multiplayer verification

Use the **Test shared locker** workflow artifacts for the target game version. Install only the matching `Morn-Presence-<version>.jar` alongside Fabric API on a dedicated server. Use the integrated Companion on both clients. A Companion LAN host already runs the relay.

1. On A, equip a public cloak and a shop item. Join from B with a different set of imports and no purchase. Check that B sees A's gear while B's locker keeps the item locked.
2. Try an alternate cloak on A. B should see the previous cloak until Equip. Select a private import and check that the public cloak disappears for B.
3. Turn off **Share equipped items** in A's Profile. Check that B still sees A's badge but no gear. Turn off badges to clear both. Rejoin and test a second world for stale gear.
4. Repeat on a server without Presence and check local rendering and ordinary gameplay. No outfit packets should be sent.


## Build and test

The desktop project embeds the same JAR in src-tauri/companion.b64 and src-tauri/companion-part2.b64. With Node 24, Python 3.11+ and JDK 25 installed, run `npm ci`, then `python3 companion/build.py --fetch` to rebuild. Run `npm test` and `npm run build` for the launcher frontend. See the main README for native Tauri requirements.

The Smoke test starts Fabric Knot with the Minecraft client libraries, Fabric Loader and ASM on the classpath. Put the companion and Fabric API in a temporary mods directory. The test simulates early client allocation to exercise class transformation, entry points and registration without opening a window. Controls tests the palette, motion, click targets, badges, older outfit data and cape geometry. Palette renders world colour swatches. Smoke also checks that Morn leaves the HUD and standard buttons alone. The Build companion workflow runs this check for Minecraft 26.3 with Fabric API alone, with Dynamic FPS, with Zoomify and its dependencies, and with both mods together. It checks that the relevant third-party rendering hooks are present and Morn has added no methods or fields to the HUD or standard buttons. Each run uses a separate game directory.

[check_hud.py](check_hud.py) pins the test downloads and their SHA-512 checksums. These tests do not render a world or exercise a player's complete modpack.


## Version ports

The standalone audit runs on all released Minecraft 26.x versions and reports compilation failures rather than broadening the compatibility guard. Per-version overrides live under `ports/<version>/`. Use `python3 companion/check_versions.py 26.2 --package /tmp/morn-companion-26.2.jar` on JDK 25 and Node 24 to compile, package and run the Fabric mixin/entry-point smoke test. The launcher embeds the four base64 parts of the verified 26.2 JAR separately from the 26.3 build. Unsupported versions remain disabled until a matching port has passed tests. Live gameplay and graphics still need manual QA.
