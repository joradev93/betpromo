# Gate G4 records (S07)

Written only by commands the owner runs against the real sites, or by the owner by hand. An agent
never writes or edits these files (AGENTS.md rule 9). `pnpm manifest check` reads them.

| File | Written by |
|---|---|
| `<domain>.manifest.json` | `pnpm manifest export <domain>` after the owner's reconnaissance in Chrome |
| `<domain>.human.json` | the owner, on the day of G4: `{ "counted_at", "counted_by": "owner", "entries": [{ "name" } or { "url" }] }`, one entry per promotion a person sees on the list page |
| `<domain>.replays.json` | `pnpm manifest replay <domain> --times 5` from the owner's Mac |
| `captured/` | `pnpm manifest capture-items <domain>`: new endpoint item pages, no ground truth yet |

Live sites: vbet.am, totogaming.am, adjarabet.am, daznbet.fr.

`pnpm verify:s07` runs the live replays (they rewrite `<domain>.replays.json`), so only the owner
runs it. An agent runs the offline S07 steps one by one, and `pnpm manifest check` fails until
the owner's records are here.
