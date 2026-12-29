# Morn Companion 0.9.16

## Quick start

1. Close Minecraft and select a Fabric 26.2 or 26.3 instance under **Skins → In game**. Both use Java 25. For 26.2 use Loader 0.20.1+ and API 0.161.2+26.2; for 26.3 use Loader 0.19.5+ and API 0.170.x. Disable any standalone copy of Morn Companion before enabling the integrated one.
2. Start a world. Use **Right Ctrl** for Morn Settings or **Right Shift** for the locker. Remap both in Minecraft’s key binds. Some shaders can override the world colours.
3. Press **B** in a world, or choose **Emotes** in the locker. Stand on solid ground with an empty main hand. Choose a move; Morn switches to third person when necessary. Press B or move to cancel. The menu also toggles the emote audio. Playback, effects and props are local to your client; others do not see them yet.
4. Close Minecraft. Use **Skins → Shop** in the launcher to try on and unlock items with coins earned in that instance. Choose **Equip** and relaunch. The other items remain available under **Cosmetics**.
5. To disable the companion, return to **Skins → In game**. The launcher keeps settings, saved outfits and other mods. An independently installed Emotecraft can still show its own wheel.

The balance and unlocks are local cosmetic preferences, editable by the device owner. They have no cash value. A local file is unsuitable for tracking real purchases or authorising server access.

## Build and test

The desktop project embeds the same JAR in src-tauri/companion.b64 and src-tauri/companion-part2.b64. With Node 24, Python 3.11+ and JDK 25 installed, run `npm ci`, then `python3 companion/build.py --fetch` to rebuild. Run `npm test` and `npm run build` for the launcher frontend. See the main README for native Tauri requirements.

The Smoke test starts Fabric Knot with the Minecraft client libraries, Fabric Loader and ASM on the classpath. Put the companion and Fabric API in a temporary mods directory. The test simulates early client allocation to exercise class transformation, entry points and registration without opening a window. Controls tests the palette, motion, click targets, badges, older outfit data and cape geometry. Palette renders representative swatches and captures the same hotbar fills used by the mod. The tests do not cover a live graphics device or a specific third-party mod collection.


## Emote pack

Eight original keyframed moves with interpolated joints, rendered voxel effects and original prop geometry. The two looping dances use the same original generated instrumental (8 seconds); other moves use a native game sound cue. No store assets or music are used. For the dependency-free timeline checks, run `javac -d out companion/EmoteMotion.java` followed by `java -cp out app.morn.client.EmoteMotion`. Before release run the normal companion rebuild and verify the generated embedded JAR.

## Version ports

The standalone audit runs on all released Minecraft 26.x versions and reports compilation failures rather than broadening the compatibility guard. Per-version overrides live under `ports/<version>/`. Use `python3 companion/check_versions.py 26.2 --package /tmp/morn-companion-26.2.jar` on JDK 25 and Node 24 to compile, package and run the Fabric mixin/entry-point smoke test. The launcher embeds the four base64 parts of the verified 26.2 JAR separately from the 26.3 build. Unsupported versions remain disabled until a matching port has passed tests. Live gameplay and graphics still need manual QA.
