## Morn 0.9.7 · Fix for universal mods on Fabric and NeoForge

If switching to Fabric 26.3 stopped at KotlinLangForge (1vrSzlao), update Morn and retry **Options → Save & sync mods**. You can keep Zoomify installed.

- Some universal mods list required libraries for several loaders in one release. Morn now checks which libraries apply to your loader when installing, updating or switching Minecraft versions.
- Zoomify on Fabric 26.3 keeps Fabric Language Kotlin, Fabric API and the Fabric build of YACL. On NeoForge, Morn selects KotlinLangForge and the NeoForge build of YACL.
- If a required library has no compatible build, the error identifies the requesting mod and shows the library name when available. Version locks and missing builds still protect your current setup.

Back up your worlds before switching Minecraft versions. Opening newer worlds in older versions can damage them.

## Update your current installation

Save your worlds, close Minecraft and finish any active downloads. In Morn, open **Settings → About → Check for updates**, then choose **Update Morn → Update and restart**. In 0.9.1, the update controls are directly under Settings. From 0.9.0, close Morn and run the matching EXE or MSI installer once in the original folder.

This is a signed preview update. Windows publisher signing and macOS notarization are separate and are not included. Performance varies with hardware, worlds and mods. Microsoft sign-in requires an approved application ID.
