import { esc } from './util.js';

// Text people write in the app (journal, DM pages, homebrew) as HTML. Everything is escaped first, so it can't carry markup.
// "# Heading", "- list", **bold**, *italic*, [[Entry]] or [[Entry|other words]]; an empty line starts a paragraph.
// find: name -> entry or undefined. names: names that become links by themselves (the campaign's).
export function toHtml(text, { find = () => undefined, names = [] } = {}) {
  const tokens = [];
  const token = (html) => `\u0001${tokens.push(html) - 1}\u0002`;
  const linkTo = (e, words) => `<a href="#/e/${esc(e.id)}">${esc(words)}</a>`;
  const auto = names.length ? new RegExp(`(?<![\\p{L}\\p{N}])(?:${[...names].sort((a, b) => b.length - a.length).map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})(?![\\p{L}\\p{N}])`, 'gu') : null;
  const inline = (raw) => {
    let s = raw.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, name, words) => {
      const e = find(name.trim());
      return token(e ? linkTo(e, (words || name).trim()) : esc((words || name).trim()));
    });
    if (auto) s = s.replace(auto, (n) => { const e = find(n); return e ? token(linkTo(e, n)) : n; });
    return esc(s).replace(/\*\*(?=\S)(.+?)\*\*/g, '<strong>$1</strong>').replace(/(?<!\*)\*(?=[^\s*])(.+?)\*(?!\*)/g, '<em>$1</em>');
  };
  const out = [];
  for (const block of String(text ?? '').replace(/[\u0001\u0002]/g, '').replace(/\r\n?/g, '\n').split(/\n\s*\n/)) {
    let para = [];
    let items = [];
    const flush = () => {
      if (para.length) out.push(`<p>${para.join('<br>')}</p>`);
      if (items.length) out.push(`<ul>${items.map((x) => `<li>${x}</li>`).join('')}</ul>`);
      para = []; items = [];
    };
    for (const line of block.split('\n').map((l) => l.trim()).filter(Boolean)) {
      const h = /^(#{1,3})\s+(.*)$/.exec(line);
      const li = /^[-*]\s+(.*)$/.exec(line);
      if (h) { flush(); out.push(`<h${h[1].length + 2}>${inline(h[2])}</h${h[1].length + 2}>`); }
      else if (li) { if (para.length) flush(); items.push(inline(li[1])); }
      else { if (items.length) flush(); para.push(inline(line)); }
    }
    flush();
  }
  return out.join('\n').replace(/\u0001(\d+)\u0002/g, (_, i) => tokens[i]);
}
