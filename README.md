# Sweeney Creek Equipment – public listing feed

Read-only data for the Sweeney Creek Equipment website. Built automatically from RPM (the owner's private system of record).
**Do not edit by hand** – changes are overwritten on the next publish.

- `feed.json` – current items for sale + model-family sourcing availability (format `sce-feed/1`)
- `photos/` – web-size photos (max 1600 px, location data stripped)

URL: `https://rpm2050.github.io/sce-feed/feed.json` (GitHub Pages; CORS-enabled for browsers)

## Format `sce-feed/1`
```
{ format, generated (ISO time RPM built it), seller, location, notes,
  inventory: [ { item, title, price (USD number), currency, availability ("in_stock"|"pending"),
                 category, family (model-family id or null), description, specs {label: value},
                 photos: [ {url, w, h} ] } ],
  sourcing:  [ { family, name, kind, fuel, engineNote, newest, available (bool), units (int), windowDays (14) } ] }
```
- `item` is RPM's permanent item number (e.g. `26-042`) – use it as the product ID.
- An item disappears from `inventory` when it sells or is taken off the website in RPM.
- `sourcing` = models we can source on request: name, type, fuel, available yes/no only. No sources, quantities, dates or terms are published – by design.
- No warranty wording is published until the owner approves written terms.

## Product photos stopgap (Eng 02, Dec 13 2026)
`photos/fallback.json` lists Rob-approved Drive photos for items whose RPM record has no photos yet (Q-035).
The publisher uses them only when RPM sends no `photoIds` for that item. `guard-photos.yml` restores any of them that a
manual RPM publish prunes. Remove an item from fallback.json once its RPM listing record carries the same Drive ids.
