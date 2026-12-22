## Morn 0.9.7 · Fabric and NeoForge mod compatibility

If switching to Fabric 26.3 stopped at KotlinLangForge (1vrSzlao), update Morn and retry **Options → Save & sync mods**. You can keep Zoomify installed.

If your instance is already on Fabric 26.3 and Minecraft reports a Sodium Extra conflict, close the game and choose **Content → Sync mods**. Morn checks the Sodium requirements inside enabled Fabric mods before swapping files. Sodium Extra 0.9.7 and Iris 1.12.3 can both use Sodium 0.9.4 on 26.3. A lock still takes priority.

Sync mods checks every mod, including local files by hash through Modrinth. It can upgrade or downgrade builds. Use **Content → Undo last change** before making another content change to restore the previous set.

- Some universal mods list required libraries for several loaders in one release. Morn now checks which libraries apply to your loader when installing, updating or switching Minecraft versions.
- Zoomify on Fabric 26.3 keeps Fabric Language Kotlin, Fabric API and the Fabric build of YACL. On NeoForge, Morn selects KotlinLangForge and the NeoForge build of YACL.
- If a required library has no compatible build, the error identifies the requesting mod and shows the library name when available. Version locks and missing builds still protect your current setup.

Back up your worlds before switching Minecraft versions. Opening newer worlds in older versions can damage them.

## Update your current installation

Save your worlds, close Minecraft and finish any active downloads. In Morn, open **Settings → About → Check for updates**, then choose **Update Morn → Update and restart**. In 0.9.1, the update controls are directly under Settings. From 0.9.0, close Morn and run the matching EXE or MSI installer once in the original folder.

This is a signed preview update. Windows publisher signing and macOS notarization are separate and are not included. Performance varies with hardware, worlds and mods. Microsoft sign-in requires an approved application ID.
