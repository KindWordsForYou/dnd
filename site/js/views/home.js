export const SECTIONS = [
  ['Classes', '#/list/class'], ['Species', '#/list/species'], ['Backgrounds', '#/list/background'],
  ['Feats', '#/list/feat'], ['Spells', '#/list/spell'], ['Magic Items', '#/list/item'],
  ['Equipment', '#/list/rule/Equipment'], ['Conditions', '#/list/rule/Conditions'],
  ['Favorites', '#/favorites'], ['Settings', '#/settings'],
];

export function renderHome(main) {
  main.innerHTML = '<nav class="home">' + SECTIONS.map(([n, h]) => `<a href="${h}">${n}</a>`).join('') + '</nav>';
  return 'D&D 2024';
}
