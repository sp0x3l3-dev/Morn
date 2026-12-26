# Morn 0.9.14 companion

The launcher and the client-only Fabric companion read the same catalogue and write the same per-instance file. Slot and item indices are persistent. Append new entries to the catalogue to preserve old saves. The launcher checks conflicts in src-tauri/src/engine/emotes.rs. The companion checks them in Catalog.Fit.

### Wheel and playback checks

- Open B, click the category name for All emotes, then Emotecraft. Check a partial final page and a library with no installed extras. The launcher refreshes its Emotecraft list from config/morn/installed-emotes.json. This local cache contains names and IDs only. The snapshot updates two seconds into play and whenever the Locker or wheel opens.
- Save an imported emote to a favourite slot, reorder the installed list and reopen. The pin uses its UUID. Removing it shows the underlying Morn slot, and adding it back restores the pin.
- Play Dance, Drums and Piano, then a gesture. Check that the music stops on switching to a silent emote, muting, cancelling, or disconnecting. The game uses the Jukebox/Note Blocks volume. Morn plays only local routine music. Native opens Emotecraft’s own player and follows its settings.
- The game and launcher share four original eight-second Vorbis loops and a per-routine track map in src/lib/emoteMusic.json. The companion build validates the map and emits its own sound resources.
- For the owner UUID, equip Crown banner over a back item. Check that the crown stays lit in the dark and that removing it restores the original back slot. Another account using that instance should see the ordinary back item. The owner flag controls a local visual preference.

## Testing the game mod with an existing Morn installation

1. Close Minecraft. Choose a test instance running Fabric 26.3 with Java 25 and Fabric Loader 0.19.5 or later. Use Fabric API 0.170.x, Emotecraft 3.6.x and Player Animation Library 1.3.x for 26.3. If Morn already installed these mods, leave them in place.
2. Open Skins → Emotes for that instance. Disable the older built-in companion if it is enabled. Put only the standalone JAR in this instance’s mods folder. Running two companions together will prevent a successful launch.
3. Launch and open the inventory. Click Morn Client at the lower right. Choose a category or search, click a card and click Equip. Click the model to inspect its back. Outfits only affect what you see.
4. Press B for the wheel. Pick a wedge with the mouse or press 1–8. Use left and right or the scroll wheel for pages and categories. Equip Emotes opens the library. Choose a routine, choose the slot and press Save. Press Play to perform it immediately. Sneaking or attacking stops the routine. The Native button on the B wheel returns to the original Emotecraft picker.
5. To revert, close Minecraft, remove just the standalone JAR and re-enable the built-in companion if you previously used it. The companion stores its outfit and wheel in config/morn/studio.json. It leaves Emotecraft settings and world saves alone.

The standalone mod adds the in-game locker. It does not replace the desktop launcher. Saved-skin transfer needs the integrated launcher's companion option. After installing a new launcher build, remove the standalone JAR before enabling the integrated companion.

## Rebuilding

Use the desktop setup in the project README with Node 24, Python 3.11 and JDK 25. The prebuilt companion is embedded in two parts, src-tauri/companion.b64 and src-tauri/companion-part2.b64. To regenerate the shared art, models, routines and companion, run these commands from the project root.

```sh
node scripts/dances.mjs
node scripts/locker.mjs
java -Djava.awt.headless=true scripts/LockerArt.java
python3 companion/build.py --fetch
npm ci
npm run build
npm test
cargo test --manifest-path src-tauri/Cargo.toml --lib --locked
```

Vite extracts the launcher artwork from the packaged companion. Regenerating type on systems with other fonts may change its appearance.

Verify.java runs with the compiled companion and the build dependencies on the classpath. Smoke.java runs from a separate game directory with the Minecraft client, library dependencies, Fabric Loader, Mixin and ASM on the classpath. Put Fabric API, Emotecraft and Player Animation Library under mods and point the fabric.addMods Java property to the standalone JAR. It verifies all seven hooks, both catalogues and a single badge prefix without starting a world.

## Scope

The launcher gallery uses the geometry and textures packaged for the companion. The badge uses the pink M and dot from branding/morn.svg. The two in-game display settings are saved with the profile, independently of the instance outfit. Use B → Settings to bring back the inventory shortcut.

## Optional server presence

Run `python3 companion/build.py --fetch --server` with the dependencies above. Put only the generated `Morn-Presence-0.9.14.jar` on a dedicated Fabric 26.3 server with Fabric API. Restart the server. Integrated servers already have the receiver in the companion. The dedicated JAR contains the small server relay and has no dependency on client or animation classes.

When the server supports it, Morn sends a visibility flag on its custom channel. The relay uses the connection’s player ID and tells participating clients about joins, opt-outs and disconnects. A session with an unsupported server never falls back to adding a badge to every name. No external presence service is involved. A modified client or server could imitate this signal. It is purely cosmetic.

For regression testing, compile `companion/test/Controls.java` against the 26.3 game, libraries and built companion. Run `app.morn.client.Controls` to check the actual game input types, wedge mapping, badge filtering and cloth motion.

The full wheel, articulated characters and instrument geometry need Morn Companion on Fabric 26.3. Emote playback for others depends on client and server support. The standalone eight-classic pack remains compatible with the previous workflow. The automated checks do not cover live gameplay or multiplayer.
