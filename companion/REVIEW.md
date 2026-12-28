# Morn Companion 0.9.15

## Quick start

1. Close Minecraft and select a Fabric 26.3 instance under **Skins → In game**. Use Java 25, Fabric Loader 0.19.5 or newer and Fabric API 0.170.x. Disable any standalone copy of Morn Companion before enabling the integrated one.
2. Start a world. Use **Right Ctrl** for Morn Settings or **Right Shift** for the locker. Remap both in Minecraft’s key binds. Some shaders can override the world colours.
3. Close Minecraft. Use **Skins → Shop** in the launcher to try on and unlock items with coins earned in that instance. Choose **Equip** and relaunch. The other items remain available under **Cosmetics**.
4. To disable the companion, return to **Skins → In game**. The launcher keeps settings, saved outfits and other mods. An independently installed Emotecraft can still show its own wheel.

The balance and unlocks are local cosmetic preferences, editable by the device owner. They have no cash value. A local file is unsuitable for tracking real purchases or authorising server access.

## Build and test

The desktop project embeds the same JAR in src-tauri/companion.b64 and src-tauri/companion-part2.b64. With Node 24, Python 3.11+ and JDK 25 installed, run `npm ci`, then `python3 companion/build.py --fetch` to rebuild. Run `npm test` and `npm run build` for the launcher frontend. See the main README for native Tauri requirements.

The Smoke test starts Fabric Knot with the Minecraft client libraries, Fabric Loader and ASM on the classpath. Put the companion and Fabric API in a temporary mods directory. The test simulates early client allocation to exercise class transformation, entry points and registration without opening a window. Controls tests the palette, motion, click targets, badges, older outfit data and cape geometry. Palette renders representative swatches and captures the same hotbar fills used by the mod. The tests do not cover a live graphics device or a specific third-party mod collection.
