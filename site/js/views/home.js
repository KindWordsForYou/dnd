import { quickResults, setSearch } from './list.js';
import { charCard, newCharacter } from './chars.js';
import { flipStar, byName, icon } from './charui.js';
import { store } from '../store.js';
import { esc } from '../util.js';
import * as C from '../character.js';

// The group's own campaign, one rule group per subdivision (built from scraper/campaign.py).
export const CAMPAIGN = ['Lore', 'Gods', 'Nations', 'Cities', 'Regions'].map((g) => [g, `#/list/rule/${g}`]);
const hasCampaign = (g) => (store.byType.get('rule') || []).some((e) => e.group === g && e.id.startsWith('campaign/'));

const LOOKUP = [['Spells', '#/list/spell'], ['Items', '#/list/item'], ['Monsters', '#/list/monster'],
  ['Conditions', '#/list/rule/Conditions'], ['Rules Glossary', '#/list/rule/Glossary'], ['Unearthed Arcana', '#/list/rule/Unearthed Arcana']];
const TABLE = [['Characters', '#/chars'], ['Combat', '#/combat'], ['Favorites', '#/favorites'], ['Lists', '#/lists'], ['Recent', '#/recent'], ['Compare', '#/compare']];
const OPTIONS = [['Classes', '#/list/class'], ['Class Features', '#/list/feature'], ['Species', '#/list/species'], ['Backgrounds', '#/list/background'], ['Feats', '#/list/feat']];
export const ICON_OF = { Home: 'home', Search: 'search', Settings: 'sliders', Spells: 'spark', Items: 'bag', Monsters: 'skull', Conditions: 'pulse', 'Rules Glossary': 'book', 'Unearthed Arcana': 'flask',
  Characters: 'person', Combat: 'swords', Favorites: 'star', Lists: 'list', Recent: 'clock', Compare: 'columns', Classes: 'shield', 'Class Features': 'layers', Species: 'leaf', Backgrounds: 'scroll', Feats: 'medal',
  Lore: 'scroll', Gods: 'sun', Nations: 'flag', Cities: 'tower', Regions: 'map' };
export const SECTIONS = [...LOOKUP, ...TABLE, ...OPTIONS, ['Search', '#/search'], ['Settings', '#/settings']];

// Sections by what they are for: [title, [[name, href]]]. Home and the menu show the same groups.
export const groups = () => [['Look up', LOOKUP], ['At the table', TABLE], ['Campaign', CAMPAIGN.filter(([g]) => hasCampaign(g))], ['Character options', OPTIONS]]
  .filter(([, list]) => list.length);

const SHOWN = 4; // characters on the home page
function charsHtml() {
  const chars = Object.values(C.getChars()).map(C.normalize).sort(byName);
  const more = chars.length > SHOWN ? `<a href="#/chars">All ${chars.length}</a>` : '';
  return `<div class="hhead"><h2>Characters</h2>${more}<button type="button" class="chip" id="newchar">${icon('plus')}New character</button></div>
    ${chars.length ? `<div class="chars">${chars.slice(0, SHOWN).map((ch) => charCard(ch)).join('')}</div>`
    : '<p class="hint">Build a character here and its sheet opens from this page.</p>'}`;
}

export function renderHome(main) {
  main.innerHTML = `<form class="hsearch" role="search"><input type="search" placeholder="Search everything" aria-label="Search everything" autocomplete="off" value="${esc(history.state?.q || '')}"></form>
    <div id="found" aria-live="polite"></div>
    <div id="sections">${charsHtml()}${groups().map(([title, list]) => `<h2>${title}</h2><nav class="home" aria-label="${title}">${
    list.filter(([n]) => n !== 'Characters').map(([n, h]) => `<a href="${h}">${icon(ICON_OF[n] || 'book')}${n}</a>`).join('')}</nav>`).join('')}</div>`;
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
