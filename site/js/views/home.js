import { setSearch } from './list.js';
import { store } from '../store.js';

// The group's own campaign, one rule group per subdivision (built from scraper/campaign.py).
export const CAMPAIGN = ['Lore', 'Gods', 'Nations', 'Cities', 'Regions'].map((g) => [g, `#/list/rule/${g}`]);
const hasCampaign = (g) => (store.byType.get('rule') || []).some((e) => e.group === g && e.id.startsWith('campaign/'));

export const SECTIONS = [
  ['Characters', '#/chars'], ['Classes', '#/list/class'], ['Class Features', '#/list/feature'], ['Species', '#/list/species'], ['Backgrounds', '#/list/background'],
  ['Feats', '#/list/feat'], ['Spells', '#/list/spell'], ['Items', '#/list/item'], ['Monsters', '#/list/monster'],
  ['Conditions', '#/list/rule/Conditions'], ['Rules Glossary', '#/list/rule/Glossary'],
  ['Unearthed Arcana', '#/list/rule/Unearthed Arcana'], ['Favorites', '#/favorites'], ['Lists', '#/lists'],
  ['Recent', '#/recent'], ['Compare', '#/compare'], ['Combat', '#/combat'], ['Search', '#/search'], ['Settings', '#/settings'],
];

export function renderHome(main) {
  main.innerHTML = '<form class="hsearch" role="search"><input type="search" placeholder="Search everything" aria-label="Search everything"></form>'
    + (CAMPAIGN.some(([g]) => hasCampaign(g)) ? '<h2>Campaign</h2><nav class="home">'
      + CAMPAIGN.filter(([g]) => hasCampaign(g)).map(([n, h]) => `<a href="${h}">${n}</a>`).join('') + '</nav><h2>Rules</h2>' : '')
    + '<nav class="home">' + SECTIONS.filter(([n]) => n !== 'Search').map(([n, h]) => `<a href="${h}">${n}</a>`).join('') + '</nav>';
  const go = (q) => { setSearch(q); location.hash = '#/search'; };
  main.querySelector('input').addEventListener('input', (ev) => go(ev.target.value));
  main.querySelector('form').addEventListener('submit', (ev) => { ev.preventDefault(); go(ev.target.querySelector('input').value); });
  return 'D&D 2024';
}
