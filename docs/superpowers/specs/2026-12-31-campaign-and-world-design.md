# Campaign and World: comparison, look and plan

Status: all seven steps are built.
Mock-up: `2026-12-31-campaign-and-world-mockup.html` (same folder).

## Intent

Two Instagram reels by vvdworldbuilding are the model:

- **Reel 1, for the campaign:** a front page for the group, a DM planner, a shared journal, invitations, homebrew.
- **Reel 2, for the DM:** a place to build the world, with maps, family trees, timelines, a graph of links and a wiki.

They become one area with four tabs: **Campaign**, **Planner** (DM only), **Journal** and **World**.

The reels were studied as still frames at 360 × 640. Layouts are clear, small text is not, and the sound was not heard. How their
features behave beyond what is visible is a guess.

## Comparison

### Reel 1: the campaign

| Theirs | The app today | Gap |
| --- | --- | --- |
| Front page: art, title, summary, next session, party portraits | Party page: a list with Hit Points, AC, conditions | No pictures anywhere, no summary, no session date |
| Players set up characters | Full builder and sheet | None. The app does more |
| Planner: notes, initiative, stat block, party, dice and monsters on one screen | All of these exist, each as its own page in a 760 px column | They can't be seen together. No session notes |
| Read-aloud boxes and checklists in the notes | Headings, lists, bold, italic, links | Two additions to `text.js` |
| Notes start a prepared fight | Saved encounters | A link from the notes to an encounter |
| 3D dice across the screen | Roll message with a drawn die, past rolls on this device | Animation. Players' rolls don't reach the DM |
| Shared journal as an open book with tabs, handwriting tools | Private journal, one per account | Not shared. Handwriting is left out |
| Sealed letter, then choose a character | An 8-character code | A link that opens as a letter |
| Party chat | None | Left out, see Decisions |
| Homebrew rules, subclasses, spells | Homebrew editor, shared with the party | Not compared field by field |

### Reel 2: the world

| Theirs | The app today | Gap |
| --- | --- | --- |
| Wiki with a tree of pages | DM pages in six sections, hidden until shown, automatic links | No pictures, no facts, no DM-only part inside a shown page |
| Page and reference side by side | One page at a time | A wide layout |
| 2D/3D maps with a terrain painter | None | Uploaded maps with pins first |
| Family and relation trees | None | Relations between pages, and drawing them |
| Timelines | Dates on journal entries only | Events, and a calendar of the world's own |
| World graph | Links exist in the text but are never collected | Collect them, then draw |
| Wiki open to the public | Party only | Stays that way: public exposure is an anti-goal of this app |
| Novel chapters, book-cover designer | None | Left out, it's for authors |

## Look

**What makes theirs work**

1. One picture sets the mood of everything. The page fades out of the art and takes its colour.
2. A big serif title over the art, small plain text everywhere else.
3. Portraits are large. The party reads as people, not rows.
4. In the planner the stat block is the one bright sheet on a dark desk.
5. Objects with a meaning: a book, a letter, dice. They are used once each, not as decoration.

**What we take:** all five. **What we don't:** saturated purple and blue screens, blurred glass panels, a sans-serif interface. The app
already looks like an old rulebook, and that is more its own than theirs is.

- **Campaign colour.** Each party picks one of four or five tested colours. It changes `--accent` and `--deep` on the four new tabs. The
  rest of the app stays oxblood. `--tint` is a fixed red today and has to be derived from `--accent`.
- **Night.** The planner is dark brown with candle-orange, by redefining the same colour variables. The stat block stays on parchment.
  Offered to the DM as a switch.
- **Without pictures** the page must still look finished: a drawn landscape in the campaign colour and drawn portraits, as in the mock-up.
- **Movement:** the seal breaks and a journal page turns. Both are skipped with "reduce motion".
- **Phones:** the planner's panels become tabs, the book becomes one page, World shows the list or the page. Every tab works at 390 px.

## What has to change underneath

Checked on 2026-12-31 against the code and the running app.

1. **Views can be panels, but Combat isn't safe yet.** Combat, Dice and an entry page drew and worked side by side in separate elements. But
   Combat keeps its own copy of the fight. A monster added from another panel did not appear, and the next change in Combat deleted it.
   It must read the stored fight again before each change, and redraw when something else writes it.
2. **World pages need their own table.** Every change in a fight makes each phone's request scan all documents of the party twice. With 400
   documents, six phones and a change every 15 seconds for four hours, that is about 4.6 million rows of the 5 million Cloudflare allows
   per day for free. Pages, sessions, maps and events therefore go into a separate table with its own change counter.
3. **Pictures need their own path.** They can't travel with the documents: `localStorage` is commonly limited to about 5 MB, and a changed
   document is sent whole. They are stored one by one, fetched when needed and kept on the device in IndexedDB.
4. **The party's copy on the device is parsed again on every read.** With 300 pages one read took 2.5 ms and rebuilding all page links
   112 ms, on this computer. Phones are slower. Keep it in memory, and rebuild only pages that changed.
5. **Parties can't be tried locally.** Accounts are off without Cloudflare. A small local server around the test database
   (`tests/js/d1.mjs`) fixes that.

### Data

New in `server/schema.sql`. New tables only, because the file runs on every deploy and `ALTER TABLE` would fail the second time.

| Table | Holds |
| --- | --- |
| `world` | `party_id`, `rev`: counts changes to the world |
| `world_docs` | `party_id`, `id`, `user_id`, `shown`, `rev`, `body` |
| `images` | `party_id`, `id`, `user_id`, `doc` (the document it is on, which decides who sees it), `created`, `body` |

| Document | Written by | Seen by |
| --- | --- | --- |
| `front`: summary, picture, colour, next session | DM | Everyone |
| `page/<id>`: as today, plus pictures, facts, and the relations players may know | DM | DM, everyone once shown |
| `note/<page id>`: the DM-only part of a page, and all its relations | DM | DM only, always |
| `session/<id>`: notes, checklists, encounter ids | DM | DM only, always |
| `map/<id>`: picture, size | DM | DM, everyone once shown |
| `pin/<id>`: a place on a map: name, icon, color, note, and what it opens | Its author; everyone may move it if its author allows that | Players' pins: everyone. The DM's: everyone once revealed and its map is shown |
| `event/<id>` | DM | DM, everyone once shown |
| `calendar`: months, name of the era | DM | Everyone |
| `log/<id>`: journal entry | Its author | Everyone |
| `remark/<id>`: a note in the margin of an entry | Its author | Everyone |

- **Secrets are separate documents.** The server never sends a player a hidden page, note or pin. Hiding them only in the app would not be enough.
- **Existing pages move** from `party_docs` to `world_docs` in `schema.sql`, written so that running it again does nothing. A phone with the old
  version open may still send `page/…` to the old call. The server saves it in the new place. An error would make that app drop everything
  waiting to be sent.
- **Pictures:** the phone scales them down and re-encodes them as WebP, which also removes the location stored in photos. At most 300 KB each,
  200 per party and 1,000 in total, which stays under the free 500 MB per database and 2 MB per row. A picture is only sent to those who may see the page it is on.
- **Portraits** are their own synced document, not part of the character, or every lost Hit Point would send the picture again. This is
  a new store in `sync.js`, so its `VERSION` goes up.
- **No new polling.** The answer to today's party request also carries the world's counter. The world is fetched only when that changed.

## Plan

Each step can be used by itself. Sizes compare the steps with each other.

### 1. Groundwork (medium): built
- Local accounts server for trying things out. The three tables, the `world` and `image` calls, moving existing pages.
- `site/js/world.js`: the device's copy in IndexedDB and in memory. `site/js/images.js`: scaling, sending, fetching, keeping.
- **Done when** tests show that a player never receives a hidden page, note, pin or picture, that the move keeps every page, and that a running
  fight doesn't read world rows.

### 2. Campaign page (medium): built
- `views/campaign.js`: picture, title, summary, next session, party, latest changes. The DM edits it in place.
- Portraits on the sheet, the character list, the party and the front page. Campaign colours. The four tabs.
- The title is the party's name.
- **Done when** a player on a phone and the DM on a laptop see the same page, with and without pictures.

### 3. Planner (large): built
- Make Combat safe as a panel (see above). Split its stat block and party list so they can stand alone.
- Session notes: read-aloud boxes (`>`), checklists (`- [ ]`), DM-only secrets, "Start this fight" for a saved encounter.
- Panels: notes, fight, stat block of whoever's turn it is, party, dice, search. The DM can swap a panel's content. Night colours.
- Players' last rolls travel with their shared character, like initiative does now. Players can turn it off.
- "Look up" takes the place of the dice when a link is opened, until it is closed. While notes are written, only they and "Look up" show.
- Shared rolls go to the server with the character, so other players' phones receive them too, although only the planner shows them.
- **Done when** a prepared session with one fight can be run without leaving the page, on 1280 × 800 and in tabs on a phone.

### 4. Shared journal and invitation (medium): built
- The book: Sessions, People, Places, Quests. One author per entry, remarks by anyone.
- The private journal stays private. Each entry gets "Share with the party", which makes a copy.
- Invitation link `#/join/<code>`: letter, sign in, choose a character, done. The group password is still needed.
- A remark's id starts with its entry's (`remark/<entry>-<id>`), so the server can delete both together.
- The letter shows the party's and the DM's name before signing in. The server only tells whoever knows the group password.
- Entries can link to each other with `[[Title]]`. Drafts stay on the device.
- **Done when** a new player gets from the link to the campaign page without typing the code.

### 5. World (large): built
- Wide layout: pages, the page being written, references. DM-only part per page. Pictures in pages.
- Facts and relations ("lives in", "parent of", "rules", "enemy of", or your own words). "Belongs here" and "Mentioned in" are filled from them.
- **Done when** a town with two people and a secret can be written and shown to the players, who see everything but the secret.
- A page is still an entry of its own (`#/e/campaign/page-<id>`), so links, search and favorites work as before.
- A relation reaches players only when it isn't marked secret and they can read both pages. Hiding a page takes back the relations that lead to it.

### 6. Maps (medium): built
- Upload a map, drag, zoom, place pins that open pages. Hidden pins until revealed. A map inside a map (region, city, house).
- **Done when** revealing a pin makes it appear on a player's phone.
- Maps may be larger than other pictures: 2,200 pixels and about 520 KB. A pin leads to a page or to another map.
- The campaign's own map (the picture on the page "Map" in `campaign/aphios.md`) is there by default, without an upload. Its pins belong to the party, like all others.
- Players place pins too, seen by everyone at once. Right-click or hold a finger to place, drag to move, with an icon, a color and a note. A map fills the window, with its title, the pin's card and the list floating on it. It opens from the home page and the menu, also without a party (then only to look at).
- The list finds pins and hides whole kinds.
- The DM can remove a player's pin but not change it. The server takes a move of someone else's pin only if it is marked as movable, and only if nothing but its place changed.

### 7. Tree, timeline, graph (medium): built
- Family tree and graph, drawn from relations and links. Nothing to maintain by hand.
- Calendar with own months and year name, events on a line, sessions among them.
- The family tree stands on the pages of the people in it. The graph is World's "Connections".
- Session notes are the DM's alone, so the sessions on the line are the journal's. An entry there can say which day it was in the world.
- On phones the timeline runs downwards instead of scrolling sideways.

### Later, only if missed
Rolling 3D dice. A terrain painter for maps. Party chat. Handwriting in the journal.

## Decisions

Proposed, for the owner to confirm or change:

1. **Keep the parchment look**, coloured per campaign, with a dark planner. Not their purple.
2. **Upload maps instead of painting them.** The painter is the largest single feature in either reel, and drawn maps can come from any tool.
3. **No chat.** It would add constant requests to a free server, for something a group usually has already.
4. **One author per journal entry**, others add remarks. Writing in the same text at once needs merging that the server can't do today.
5. **Order:** Campaign and Planner before World, because they reuse the most of what exists.

## Not verified

- Phone speed. All timings are from this computer.
- The browser storage limit on the group's phones. The built-in browser here took over 11 MB without refusing.
- The daily row estimate is calculated from the queries, not measured on Cloudflare.
- Whether photos of 300 KB look good enough as full-width art. So far only tried with drawn test pictures.
- The move on Cloudflare itself. It is tested on SQLite, which D1 is built on.
