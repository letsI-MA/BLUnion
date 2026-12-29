# Development notes

Background for people who want to build BLUnion or look under the hood. For everything else see the [README](README.md).

## Building

Clone the repo, run `dotnet build`, then point Dalamud's Dev Plugin Locations at the resulting DLL.

| Folder | What it is |
|---|---|
| repo root | the plugin |
| [`worker/`](worker/) | Cloudflare Worker behind Live-Sync, the Group Finder and the Discord commands |
| [`docs/`](docs/) | the browser version (GitHub Pages) |
| [`tools/`](tools/) | helper scripts for data and administration |

Setup of the Discord integration: [DISCORD_INTEGRATION.md](DISCORD_INTEGRATION.md).

## Where the data comes from

Spell names, icons and their order come straight from the game files via [Lumina](https://github.com/NotAdam/Lumina). Monster and source-location info was put together with help from [FFXIV Collect](https://ffxivcollect.com/)'s public API, with some gaps filled in from [Icy Veins](https://www.icy-veins.com/ffxiv/blue-mage-pve-dps-spell-summary).

Spell, monster, zone and duty names are read from the game files in the chosen display language at runtime, using game IDs that [`tools/data-enrich`](tools/data-enrich/) adds to the data files. Where there's no game match, the hand-maintained translations are used instead (English as the last resort).

## What the server stores

- Character name, world, data center, learned spells (as a compact bitmask), settings, and when the profile was created and last updated
- Group Finder entries: note, availability, wanted player count and target spells. They are taken down after 90 days without an update
- A hashed edit token, so only the owner can change or delete the profile
- With "Share online status" turned on: whether you're online and when you were last seen, shown rounded to 15 minutes and removed after 30 days without a signal

Profiles uploaded by the plugin don't expire, profiles from the browser version expire after 24 hours. Character names are not verified against the game.

## Known gaps

- Map coordinates for open-world sources are hand-maintained (they can't be read from the game files), so a few locations still don't have any
- New Group Finder entries can take up to about a minute to show up for others (that's how the storage behind it works, not a bug)
- The Group Finder only has entries for single players for now, group listings are switched off
