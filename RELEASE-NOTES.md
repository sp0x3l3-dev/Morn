## Morn 0.9.6 · Switch Minecraft versions with your mods

Open your instance, go to **Options**, choose the Minecraft version and loader, then click **Save & sync mods**. Morn looks for matching Modrinth builds even when you switch to an older version. Disabled mods stay disabled. Required dependencies are checked too.

- Morn checks local JARs and ZIPs by sending their SHA-512 hashes to Modrinth. Your files stay on your device.
- If a mod is unknown, unavailable, locked to an incompatible build or in conflict, Morn stops before replacing the set. Resolve the named issue and retry. It never silently drops mods.
- To reverse the switch before making another content change, use **Content → Undo last change**. This restores the previous mods and game and loader versions together.

Back up worlds first. Changing mods does not convert worlds. Opening a newer save in an older game can damage it. Modrinth lists compatibility by Minecraft version and loader family. Individual loader builds or mod combinations may still need testing.

## Update your current installation

Save your worlds, close Minecraft and finish any active downloads. In Morn, open **Settings → About → Check for updates**, then choose **Update Morn → Update and restart**. In 0.9.1, the update controls are directly under Settings. From 0.9.0, close Morn and run the matching EXE or MSI installer once in the original folder.

This is a signed preview update. Windows publisher signing and macOS notarization are separate and are not included. Performance varies with hardware, worlds and mods. Microsoft sign-in requires an approved application ID.
