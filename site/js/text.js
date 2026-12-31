import { esc } from './util.js';

// Text people write in the app (journal, DM pages, homebrew) as HTML. Everything is escaped first, so it can't carry markup.
// "# Heading", "- list", "- [ ] to do" and "- [x] done", "> to read aloud", **bold**, *italic*, [[Entry]] or [[Entry|other words]];
// an empty line starts a paragraph.
// find: name -> entry or undefined. names: names that become links by themselves (the campaign's).
// special: what is in [[ ]], and the words to show -> HTML of its own or undefined. checks: the boxes can be ticked (see tick)
// Finds these names in a text, whole words only, the longest first. null without names
export const nameFinder = (names) => (names.length ? new RegExp(`(?<![\\p{L}\\p{N}])(?:${[...names].sort((a, b) => b.length - a.length).map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})(?![\\p{L}\\p{N}])`, 'gu') : null);
const TODO = /^[-*]\s+\[([ xX])\]\s+(.*)$/;
export function toHtml(text, { find = () => undefined, names = [], special = () => undefined, checks = false } = {}) {
  const tokens = [];
  const token = (html) => `\u0001${tokens.push(html) - 1}\u0002`;
  const linkTo = (e, words) => `<a href="#/e/${esc(e.id)}">${esc(words)}</a>`;
  const auto = nameFinder(names);
  const inline = (raw) => {
    let s = raw.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, name, words) => {
      const own = special(name.trim(), (words || name).trim());
      if (own !== undefined) return token(own);
      const e = find(name.trim());
      return token(e ? linkTo(e, (words || name).trim()) : esc((words || name).trim()));
    });
    if (auto) s = s.replace(auto, (n) => { const e = find(n); return e ? token(linkTo(e, n)) : n; });
    return esc(s).replace(/\*\*(?=\S)(.+?)\*\*/g, '<strong>$1</strong>').replace(/(?<!\*)\*(?=[^\s*])(.+?)\*(?!\*)/g, '<em>$1</em>');
  };
  const out = [];
  let box = 0;
  for (const block of String(text ?? '').replace(/[\u0001\u0002]/g, '').replace(/\r\n?/g, '\n').split(/\n\s*\n/)) {
    let para = [];
    let items = [];
    let aloud = null; // its paragraphs
    const flush = () => {
      if (para.length) out.push(`<p>${para.join('<br>')}</p>`);
      if (items.length) out.push(`<ul>${items.join('')}</ul>`);
      if (aloud) out.push(`<blockquote class="aloud">${aloud.filter((x) => x.length).map((x) => `<p>${x.join('<br>')}</p>`).join('')}</blockquote>`);
      para = []; items = []; aloud = null;
    };
    for (const line of block.split('\n').map((l) => l.trim()).filter(Boolean)) {
      const h = /^(#{1,3})\s+(.*)$/.exec(line);
      const li = /^[-*]\s+(.*)$/.exec(line);
      const todo = TODO.exec(line);
      const q = /^>\s*(.*)$/.exec(line);
      if (q) { if (!aloud) { flush(); aloud = [[]]; } if (q[1]) aloud.at(-1).push(inline(q[1])); else aloud.push([]); continue; }
      if (aloud) flush();
      if (h) { flush(); out.push(`<h${h[1].length + 2}>${inline(h[2])}</h${h[1].length + 2}>`); }
      else if (li) {
        if (para.length) flush();
        items.push(todo ? `<li class="beat"><label><input type="checkbox"${todo[1] === ' ' ? '' : ' checked'}${checks ? ` data-check="${box}"` : ' disabled'}><span>${inline(todo[2])}</span></label></li>` : `<li>${inline(li[1])}</li>`);
        if (todo) box += 1;
      }
      else { if (items.length) flush(); para.push(inline(line)); }
    }
    flush();
  }
  return out.join('\n').replace(/\u0001(\d+)\u0002/g, (_, i) => tokens[i]);
}

// The text with its nth box ticked or not
export function tick(text, n, on) {
  let i = 0;
  return String(text).split('\n').map((l) => (TODO.test(l.trim()) && i++ === n ? l.replace(/\[[ xX]\]/, on ? '[x]' : '[ ]') : l)).join('\n');
}
