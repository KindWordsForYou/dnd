import { quickResults, setSearch } from './list.js';
import { charCard, newCharacter } from './chars.js';
import { flipStar, byName } from './charui.js';
import { store } from '../store.js';
import { esc } from '../util.js';
import * as C from '../character.js';
import { party, front } from '../party.js';
import { nextText } from '../journal.js';
import { maps } from '../atlas.js';

// The group's own campaign, one rule group per subdivision (built from scraper/campaign.py, plus the DM's pages from party.js).
export const CAMPAIGN = ['Lore', 'Gods', 'Nations', 'Cities', 'Regions', 'People'].map((g) => [g, `#/list/rule/${g}`]);
const hasCampaign = (g) => (store.byType.get('rule') || []).some((e) => e.group === g && e.id.startsWith('campaign/'));

// The only map at once, or the list of them
const mapLink = () => { const all = maps(); return !all.length ? [] : all.length > 1 && party() ? [['Maps', '#/campaign/world/maps']] : [['Map', `#/campaign/world/map/${all[0].id}`]]; };

const LOOKUP = [['Spells', '#/list/spell'], ['Items', '#/list/item'], ['Monsters', '#/list/monster'],
  ['Conditions', '#/list/rule/Conditions'], ['Rules Glossary', '#/list/rule/Glossary'], ['Unearthed Arcana', '#/list/rule/Unearthed Arcana']];
const TABLE = [['Characters', '#/chars'], ['Combat', '#/combat'], ['Party', '#/party'], ['Dice', '#/dice'], ['Journal', '#/journal'], ['Homebrew', '#/brew'], ['Favorites', '#/favorites'], ['Lists', '#/lists'], ['Recent', '#/recent'], ['Compare', '#/compare']];
const OPTIONS = [['Classes', '#/list/class'], ['Class Features', '#/list/feature'], ['Species', '#/list/species'], ['Backgrounds', '#/list/background'], ['Feats', '#/list/feat']];
export const SECTIONS = [...LOOKUP, ...TABLE, ...OPTIONS, ['Search', '#/search'], ['Settings', '#/settings']];

// A tool of its own beside the app: it grows new worlds (workshop/README.md). "app" gives it a way back here
const BUILD = [['Map workshop', 'workshop/?app']];

// Sections by what they are for: [title, [[name, href]]]. Home and the menu show the same groups. A party's name is what its DM typed: escape names.
export const groups = () => [['Look up', LOOKUP], ['At the table', TABLE], ['Campaign', [...(party() ? [[party().name, '#/campaign']] : []), ...mapLink(), ...CAMPAIGN.filter(([g]) => hasCampaign(g))]], ['Character options', OPTIONS], ['World building', BUILD]]
  .filter(([, list]) => list.length);

const SHOWN = 4; // characters on the home page
function charsHtml() {
  const chars = Object.values(C.getChars()).map(C.normalize).sort(byName);
  const more = chars.length > SHOWN ? `<a href="#/chars">All ${chars.length}</a>` : '';
  return `<div class="hhead"><h2>Characters</h2>${more}<button type="button" class="chip" id="newchar">New character</button></div>
    ${chars.length ? `<div class="chars">${chars.slice(0, SHOWN).map((ch) => charCard(ch)).join('')}</div>`
    : '<p class="hint">No characters yet.</p>'}`;
}

function campaignLine() {
  const p = party();
  if (!p) return '';
  const when = nextText(front().next);
  return `<a class="campline" data-tint="${front().tint}" href="#/campaign"><b>${esc(p.name)}</b><span>${when ? `Next session: ${esc(when)}` : 'Campaign page'}</span></a>`;
}

export function renderHome(main) {
  main.innerHTML = `<form class="hsearch" role="search"><input type="search" placeholder="Search everything" aria-label="Search everything" autocomplete="off" value="${esc(history.state?.q || '')}"></form>
    <div id="found" aria-live="polite"></div>
    <div id="sections">${campaignLine()}${charsHtml()}${groups().map(([title, list]) => `<h2>${title}</h2><nav class="home" aria-label="${title}">${
    list.filter(([, h]) => !['#/chars', '#/campaign'].includes(h)).map(([n, h]) => `<a href="${h}">${esc(n)}</a>`).join('')}</nav>`).join('')}</div>`;
  const box = main.querySelector('input');
  const found = main.querySelector('#found');
  // Results show in place while typing; the text is kept with this page, so coming back from a result finds it again.
  const draw = () => {
    const q = box.value.trim();
    main.querySelector('#sections').hidden = !!q;
    found.innerHTML = q ? quickResults(q) : '';
  };
  box.addEventListener('input', () => { history.replaceState({ ...history.state, q: box.value }, ''); draw(); });
  main.querySelector('form').addEventListener('submit', (ev) => { ev.preventDefault(); box.blur(); if (box.value.trim()) { setSearch(box.value.trim()); location.hash = '#/search'; } });
  found.addEventListener('click', (ev) => {
    const star = ev.target.closest('.star');
    if (star) flipStar(star);
    if (ev.target.closest('.allhits')) setSearch(box.value.trim());
  });
  main.querySelector('#newchar').addEventListener('click', newCharacter);
  draw();
  return 'D&D 2024';
}
