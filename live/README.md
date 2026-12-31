# Publish a Locker item

Morn 0.9.36 and later read [catalog.json](catalog.json) from the public main branch on startup and every five minutes while the launcher is active. GitHub caching can add a few minutes. Players can preview an item in the Locker as soon as the catalog refreshes. Morn Companion reads the saved catalog at the next Minecraft launch.

From the repository root, run the command for the artwork you want to share. Python 3 uses only its standard library.

```sh
python scripts/live-cosmetics.py add night.png --name "Night sky"
python scripts/live-cosmetics.py add waves.morncloak --name "Waves" --creator
python scripts/live-cosmetics.py add moth.png --name "Moth" --pet moth.json
python scripts/live-cosmetics.py check
```

Use an 80×128 PNG, 16 frames stacked in an 80×2048 PNG, or a Cape Studio .morncloak file. A head pet uses a 128×128 PNG thumbnail and a model in the existing [Morn head pet format](../companion/firefly-cat.json). The model contains vertex, quad and animation data. New rendering behaviour still requires a signed app update.

Use `--creator` to place an item in the creator section. Other items appear in the regular Locker. All entries here are public and free. Only include artwork you may redistribute. Keep built-in unlocks out of this file.

To revise artwork without losing selections, use the ID printed by `check`. Include `--creator` again if appropriate.

```sh
python scripts/live-cosmetics.py replace night-v2.png --id ITEM_ID --name "Night sky"
python scripts/live-cosmetics.py remove --id ITEM_ID
```

Review and commit only [catalog.json](catalog.json) through the normal pull request process. A catalog-only merge does not trigger the installer release. The file can hold 32 items and up to 4 MiB. Morn validates the whole file before replacing its offline copy. Revert the catalog commit to roll back a drop.
