# D&D 2024 Reference App: Design

## Intent

A phone reference for D&D 2024 (5.5e) content, like the 5e apps the owner already uses
(see "Prior art" below). The owner shares it privately with their D&D group (Android and iPhone).
Content comes from https://dnd2024.wikidot.com. The app is a shortcut so nobody needs to browse the wiki at the table.

## Goals

- Browse sections from a home menu: Classes, Species, Backgrounds, Feats, Spells, Items, Monsters, Conditions, Rules Glossary,
  Unearthed Arcana, Favorites, Lists, Recent, Compare, Combat, Settings. A search box on the home page searches every section.
- Items holds magic items and mundane equipment together: one entry per row of the wiki's weapon, armor, gear, tool,
  mount/vehicle, poison and firearm tables. A "Magic Item" filter (any/yes/no) separates them. The equipment rule pages
  are linked above the list. Weapon properties and masteries link to their definitions.
- Monsters and the rules glossary come from SRD 5.2.1 (CC-BY-4.0), because the wiki has neither. Glossary terms that 2024 text
  capitalizes (Advantage, Bonus Action, Difficult Terrain, "Dash action", ...) are linked inside every entry, like conditions.
- Named lists ("My Wizard's spellbook") next to Favorites. A list can be shared as a link that carries only entry ids.
- Compare up to three entries side by side. Recently viewed: the last 20 entries.
- Class Table tab: a level picker highlights that level's row and lists its values.
- Combat: encounter builder (SRD 5.2.1 XP budget per character) and an initiative tracker that can roll for the encounter's monsters.
- Offline: a service worker keeps the last app files and the still-encrypted `data.enc`.
- No general Rules section (Misc pages such as Bastions, multiclassing). Owner's call.
- Lists are searchable by name, sortable (A-Z / Z-A, spells also by level), and each row has a favorite star.
- Spell list filters: class, level, school, casting time, concentration, ritual, verbal/somatic/material, material with a GP cost.
- Magic item filters: type, rarity, attunement (any/yes/no), cursed (any/yes/no).
- Feat list filter: category (Origin, General, Fighting Style, Epic Boon, Dragonmark, Planar Pact, Dark Gift).
- Every detail page shows its source.
- Class page has tabs: Info, Base, Table, then one tab per subclass, then class extras (spell list, Metamagic, Invocations).
- Source filter in Settings: one checkbox per source. Official WotC books are on by default. Third-party sources (World of Warcraft, Arcana Unleashed, Exotic, Project Lamordia, etc.) are off by default.
- Wiki links inside entries open the matching app page. Wiki index pages (`spell:all` etc.) open the app's list. Links to pages not in the app become plain text. The app never links out to the wiki (owner's call).
- Navigation: a header with a back button, a ☰ menu listing every section, and a breadcrumb trail (Home › Classes › Fighter). Class "Table" feature names link to their section in the Base tab.
- Look: parchment background, dark-red small-caps serif headings, beige bordered buttons, like the owner's current app. Built from CSS and Google Fonts. No assets copied from that app.

## Non-goals

- Character builder, general dice roller, homebrew editor, accounts, sync between phones.
- Unearthed Arcana is in, as its own source "Unearthed Arcana", off by default.
- App-store release.

## Anti-goals

- Public exposure of the content. The wiki hosts copyrighted WotC text. The app stays private to the group.
- Scraped text committed to git. The repo holds code only.
- Hammering the wiki. The scraper is polite: 1 request/second, cached, robots.txt respected.

## Constraints and decisions

- **Platform (decided):** a static web app (PWA-style) on GitHub Pages. Friends use "Add to Home Screen".
- **Privacy (decided):** the content ships as one encrypted file, `data.enc`. The app asks for a group password once, then keeps the derived key in localStorage.
- **Scraper (owner's call):** a plain Python script (`requests`, `beautifulsoup4`), run locally or in a GitHub Action. No LLM involved.
- **Sources (owner's call):** include everything, with a source filter.
- **Style (owner's call):** match the parchment look of the owner's 5e app.
- **Builder's calls:** vanilla JS ES modules with no build step and no framework. Hash routing. Item Finder is a filter panel on the Magic Items list, not a separate screen. Encryption is AES-256-GCM with a PBKDF2-SHA256 key (600000 iterations) over gzip-compressed JSON.

## Wiki facts (recon 2026-12-01)

- ~1,700 content pages. Sitemap at `/sitemap.xml`. robots.txt allows everything except paginated `/p/` URLs.
- Every content page's `#page-content` starts with `<p>Source: ...</p>`.
- Spell page: `<p><em>Level 3 Evocation (Sorcerer, Wizard)</em></p>` or `<em>Evocation Cantrip (Artificer, Sorcerer, Wizard)</em>`, then `<strong>Casting Time:</strong> ...<br><strong>Range:</strong> ...` fields.
- Index pages: `/spell:all` (tables per level tab: Name, School, Spell lists, Casting Time, Range, Components, Duration), `/magic-item:all` (tabs per rarity: Item Name, Type, Attuned, Price), `/feat:all` (sections per category, tabs per source group), `/background:all`, `/species:all`.
- Classes: `/<class>:main`. Subclasses: `/<class>:<slug>`. All are linked from the home page side nav. The class main page has a "Core <Class> Traits" table and a features table with a "Level" column.
- Magic item page: `<p><em>Ring, Common</em></p>` type/rarity line.
