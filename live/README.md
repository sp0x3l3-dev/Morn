# Coin shop

Morn 0.9.46 and later read [shop.json](shop.json) separately from the free locker. Update prices or append validated outfits there. Keep existing item IDs stable, including when updating artwork. All existing IDs must remain in the feed so offline purchases continue to work. Changes are loaded on the usual five-minute refresh and staged at the next game launch. The bundled catalogue covers first use offline.

Each set uses a unique version 5 UUID, price in whole coins, and up to 256 cuboids. The ten numbers per cuboid give the centre (x, y, z), dimensions, RGB colour, bone channel, -1 and effect. Channels 10–15 attach to torso, head, right arm, left arm, right leg and left leg. Use 16–17 for wings, 18 for a tail, 19 for head flames, 20 for a feather and 21–22 for coat tails. Effect 0 uses scene lighting. Effects 1–4 select full brightness, shifting spectrum, floating sparks and flicker. Only numbers and text are accepted. Code changes need a new signed preview.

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

Morn Preview 0.9.40 and later checks [coins.json](coins.json) at sign-in and about every five minutes while active. GitHub caching may add a delay. The profile can be offline when a gift is published. Keep published grants in the file to preserve receipt history.

In Preview 0.9.42 and later, the active, signed-in Java owner can use **Accounts → Give coins**. Enter a Minecraft Java username and a positive whole number. Choose **Review gift**, check the UUID and amount, then **Send coins**. Morn verifies the active owner UUID and rechecks the recipient before submitting. Only an existing system GitHub CLI session for the repository owner can submit directly. Otherwise, confirm the prefilled commit to main in your browser with a GitHub account that has write access. No token is shipped with Morn.

**Check delivery** looks for the receipt on the public list. Publication does not confirm the player has opened Morn. If submission is uncertain, keep the receipt ID and check before retrying. **Open same receipt on GitHub** reuses that ID. Starting a new gift creates a different ID that can pay again.

On Windows, open [Morn-Coins.cmd](../scripts/Morn-Coins.cmd). Use a GitHub account with write access to this repository. Enter a positive whole number, then a Minecraft Java username. Check the displayed name and UUID before typing `SEND`. An existing GitHub CLI session can send directly. Otherwise your browser opens a prefilled request. Click **Commit changes** and confirm the commit to main. No GitHub CLI setup or device code is needed. The tool publishes a receipt ID, amount and a hash of the UUID. People who know the UUID can match its hash. Anyone can read this public history. Never add passwords, tokens, names or private messages. If a write is interrupted, check the receipt ID on main before repeating it.

## Remove coins or undo a gift

In 0.9.43 or later, sign in with the active owner profile and open **Accounts**. Choose **Remove coins**, enter a Java username and positive whole number, then review the player and confirm. **Undo gift** asks for a username, then **Find gifts** lists unreversed personal grants, newest first. Choose one by amount and receipt. Check the original receipt on the review screen before confirming. Universal rewards and daily coins cannot be selected as gifts to undo.

When GitHub opens, the repository owner must commit the prefilled file directly to main. The publisher reads new adjustment files from that exact push. **Check delivery** checks publication, not the player’s local wallet. Allow for GitHub caching. A player using an older launcher needs to update for deductions to apply. The public history records receipt IDs, player hashes and requested amounts. It never reports balances.

The launcher processes [ledger.json](ledger.json) in publication order. Each deduction is capped at the available balance on that device. No debt carries forward and existing unlocks remain. If an undo reaches a player before the original gift is claimed, it cancels both entries. An already claimed gift is deducted once, up to the remaining balance. Use one operation for a correction. Manually removing coins and also undoing the same gift would be two different deductions.

The publisher maintains [coins.json](coins.json) for positive credits on older clients and mirrors these into the new history, including credits from the Windows sender. Leave existing entries and receipts intact. Never enter negative values or edit an existing receipt.

## Give everyone

In 0.9.44 or later, select **Accounts → Give everyone** with the active owner profile. Set a positive amount per player, load a template and use the Message, Look and Motion tabs. A template replaces the design. Shuffle keeps your wording. Put `{player}` in the headline or message for local name substitution. The preview uses Alex. All text and design choices are public, so keep private details out of the card.

Choose **Review gift for everyone**, check the amount, tick the audience confirmation and choose **Send to everyone**. If GitHub opens, commit the unchanged request to main as the repository owner. **Check delivery** reports publication. A repeat of the same receipt cannot pay again. Starting a new request creates another grant. A gift to everyone cannot be reversed through Undo gift.

This is a persistent grant to all profiles, including future players. Morn checks for coins on sign-in and while active. Publication writes the existing positive feed, the ledger and [cards.json](cards.json) together. Old versions that support live coins receive the standard gift. Version 0.9.44 adds the design to newly claimed gifts. Existing grants do not pay again on upgrade. Card designs are plain text, colours and local illustration options. The amount always comes from the ledger.

## Public rewards

To send a live gift to everyone, append an object with a fresh, permanent lowercase ID, a target of `all` and a positive integer amount in `coins`. Keep IDs unique. Publishing a new ID pays again. Reusing or deleting an ID never reverses credits. The list must stay within 1 MiB. Editing this data alone does not build a launcher.

The New Year 2027 gift adds 50 coins once per profile on this device, independently of the daily 10. Each profile's purchases, balance and receipts live in the same local database. There is no central wallet or cross-device sync.
