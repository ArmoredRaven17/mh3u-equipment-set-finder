# MH3U Equipment Set Finder

Pick the armor skills you want; the app searches every combination of Monster Hunter 3 Ultimate armor, talismans
and decorations for sets that activate them. Built on the MHFU Equipment Set Finder.

Game data was extracted from the 3DS ROM for the US version.

Every set is totalled a second time by separate code (`docs/engine.js`, through `docs/guard.js`) before it is shown.
A set that fails that check is dropped, counted in the status line and logged to the console.

## Talismans

The talisman is the sixth part of a set. **Talismans** chooses which a search may use:

- **None** no talisman;
- **Slotted** any talisman, for its slots alone (shown as "Any Talisman" with 1, 2 or 3 slots);
- **1-Skill** also talismans with one skill;
- **2-Skill** every talisman;
- **User** only the talismans you enter (Add a talisman), whatever they are.

**Talisman Table** (T1-T17, or Any) limits Slotted, 1-Skill and 2-Skill to what that table can give. `docs/talisman-engine.js` is the MH3U Talisman Tables app's
generator; `docs/talismans.js` turns its tables into parts. Each armor combination is listed once, with the talisman
the table gives most often that completes it, or with none when none is needed. Pin a talisman to search with your own.

Slotted, 1-Skill and 2-Skill keep to the quest levels: a talisman is searched once a charm that can turn into it
(on the chosen table, when one is chosen) can be got at the Village or Port level. The charms' levels are worked
out like a material's (`docs/data/charms.js`, listed in the build report). Your own talismans, entered or pinned,
are searched at any level.

## Run

    node scripts/dev-server.mjs 8142

Plain JavaScript, no build step, served from `docs/`.

## Data

    node scripts/build-data.mjs       # docs/data/*.js from mh-rom-tools' out/3u and the Talisman Tables app's data.js

`docs/data/build-report.txt` lists what is assumed or not known.

## Tests

    node scripts/test-engine.mjs        # the checker
    node scripts/test-search.mjs        # solver vs brute force on small tables, then real requests

## Known limits

- Quest-level limits (Village 1-9 stars, Port 1-8 stars) are worked out per piece from the ROM bundle's quest,
  monster and gathering data by `scripts/ranks.mjs`. The assumptions are listed at the top of that file and in the
  build report. An Arena quest's rewards (the coins) count from the Port level equal to the quest's own star
  level; that the Arena opens with the Port's stars was not read from the game.
- A material with no source there (trade and farm items) does not hold a piece back by itself. A piece that has
  such a material is held to the first level of the rank its name ends in: " S" High Rank (Village 6 stars or
  Port 3 stars), " X" or " Z" G Rank (Port 6 stars), any other name Low Rank (Village 1 star or Port 1 star).
  A piece whose materials all have a source keeps its worked-out level.
- Armor with no smithy recipe (given to the hunter, not made) is allowed at every quest level. **Uncraftable
  armor** set to No leaves it out of a search; a pinned piece stays.
- Decoration recipes are not decoded, so every decoration is allowed at every quest level.
- No limit on the number of active skills has been read from the game; none is applied.
- "Most often given" counts the charm rolls that give a talisman, every charm of the quest levels alike.
- A charm's level comes from the bundle's quest rewards and gathering tables, under the same assumptions as a
  material's.
