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

## Send live coins

Morn Preview 0.9.40 and later checks [coins.json](coins.json) at sign-in and about every five minutes while active. GitHub caching may add a delay. The profile can be offline when a gift is published. Keep it in the file until everyone who should receive it has had time to reconnect.

In Preview 0.9.42 and later, the active, signed-in Java owner can use **Accounts → Give coins**. Enter a Minecraft Java username and a positive whole number. Choose **Review gift**, check the UUID and amount, then **Send coins**. Morn verifies the active owner UUID and rechecks the recipient before submitting. Only an existing system GitHub CLI session for the repository owner can submit directly. Otherwise, confirm the prefilled commit to main in your browser with a GitHub account that has write access. No token is shipped with Morn.

**Check delivery** looks for the receipt on the public list. Publication does not confirm the player has opened Morn. If submission is uncertain, keep the receipt ID and check before retrying. **Open same receipt on GitHub** reuses that ID. Starting a new gift creates a different ID that can pay again.

On Windows, open [Morn-Coins.cmd](../scripts/Morn-Coins.cmd). Use a GitHub account with write access to this repository. Enter a positive whole number, then a Minecraft Java username. Check the displayed name and UUID before typing `SEND`. An existing GitHub CLI session can send directly. Otherwise your browser opens a prefilled request. Click **Commit changes** and confirm the commit to main. No GitHub CLI setup or device code is needed. The tool publishes a receipt ID, amount and a hash of the UUID. People who know the UUID can match its hash. Anyone can read this public history. Never add passwords, tokens, names or private messages. If a write is interrupted, check the receipt ID on main before repeating it.

To send a live gift to everyone, append an object with a fresh, permanent lowercase ID, a target of `all` and a positive integer amount in `coins`. Keep IDs unique. Publishing a new ID pays again. Reusing or deleting an ID never reverses credits. The list must stay within 1 MiB. Editing this data alone does not build a launcher.

The New Year 2027 gift adds 50 coins once per profile on this device, independently of the daily 10. Each profile's purchases, balance and receipts live in the same local database. There is no central wallet or cross-device sync.
