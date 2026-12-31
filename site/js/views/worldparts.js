import { esc } from '../util.js';
import { store } from '../store.js';
import { pages, writtenHtml } from '../party.js';
import { outgoing, incoming, mentions, eventsOf, placesOf, family, cap } from '../relations.js';
import { calendar, PIN_COLORS } from '../atlas.js';
import { worldDate } from '../calendar.js';
import { picHtml, imageUrl } from '../images.js';
import { icon } from './charui.js';

// What a campaign page has besides its text. The DM also sees what players don't, inside dashed lines.

export const pageOf = (e) => (e?.page ? pages().find((p) => p.id === e.page) : undefined);
const only = (dm) => (dm ? ' <span class="tag only">Only you</span>' : '');
const link = (e) => `<a href="#/e/${esc(e.id)}">${esc(e.name)}</a>`;
const inline = (text) => writtenHtml(text).replace(/^<p>|<\/p>$/g, '');
const pic = (p, cls) => `<button type="button" class="${cls}" data-big="${esc(p.id)}" aria-label="Enlarge ${esc(p.name || 'the picture')}">${picHtml(p.id)}</button>`;

export const topPic = (p) => (p.pics[0] ? `<figure class="wpic">${pic(p.pics[0], 'pic')}${p.pics[0].name ? `<figcaption>${esc(p.pics[0].name)}</figcaption>` : ''}</figure>` : '');
export const morePics = (p) => (p.pics.length > 1 ? `<div class="wpics">${p.pics.slice(1).map((x) => `<figure>${pic(x, 'pic')}${x.name ? `<figcaption>${esc(x.name)}</figcaption>` : ''}</figure>`).join('')}</div>` : '');
export function factsHtml(p) {
  const rows = [...p.facts.map(([k, v]) => [esc(k), inline(v)]), ...outgoing(p).map(([k, l]) => [esc(cap(k)), l.map((x) => `${link(x.e)}${only(x.dm)}`).join(', ')])];
  return rows.length ? `<dl class="facts">${rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>` : '';
}
export const secretHtml = (p) => (p.secret.trim() ? `<section class="secret"><h3>Only you see this</h3><div class="content">${writtenHtml(p.secret)}</div></section>` : '');

const W = 136; const H = 46; const GX = 18; const GY = 44; // a box of the family tree, and the room between two
export function familyHtml(id) {
  const f = family(id);
  if (!f) return '';
  const at = new Map(f.people.map((p) => [p.id, [p.x * (W + GX), p.row * (H + GY)]]));
  const mid = (x) => at.get(x)[0] + W / 2;
  const line = (d, dm) => `<path d="${d}"${dm ? ' class="dm"' : ''}/>`;
  const pair = ([a, b, dm]) => line(`M${mid(a)} ${at.get(a)[1] + H / 2}H${mid(b)}`, dm);
  const joined = (a, b) => f.couples.some(([x, y]) => (x === a && y === b) || (x === b && y === a));
  const down = (c) => {
    const p = c.parents;
    const couple = p.length === 2 && joined(p[0], p[1]);
    const from = p.reduce((t, x) => t + mid(x), 0) / p.length;
    const low = Math.max(...p.map((x) => at.get(x)[1]));
    const y = at.get(c.id)[1];
    const start = couple ? `M${from} ${low + H / 2}` : p.map((x) => `M${mid(x)} ${low + H}v${GY / 2 - 7}H${from}`).join('');
    return line(`${start}${couple ? '' : `M${from} ${low + H + GY / 2 - 7}`}V${y - GY / 2 + 7}H${mid(c.id)}V${y}`, c.dm);
  };
  const wide = f.wide * (W + GX) - GX;
  const high = f.rows * (H + GY) - GY;
  return `<section class="kinbox"><h3>Family</h3><div class="kinscroll" tabindex="0" role="group" aria-label="Family tree"><div class="family" style="width:${wide}px;height:${high}px"><svg viewBox="0 0 ${wide} ${high}" width="${wide}" height="${high}" aria-hidden="true">${f.couples.map(pair).join('')}${f.siblings.map(pair).join('')}${[...f.children].sort((a, b) => b.dm - a.dm).map(down).join('')}</svg>
    ${f.people.map((p) => { const e = store.byId.get(p.id); const [x, y] = at.get(p.id); return `<a href="#/e/${esc(p.id)}" class="kin${p.id === id ? ' me' : ''}${e.hidden ? ' dm' : ''}" style="left:${x}px;top:${y}px"${p.id === id ? ' aria-current="page"' : ''}><span>${esc(e.name)}</span></a>`; }).join('')}</div></div></section>`;
}

const lines = (title, list) => (list.length ? `<section><h3>${title}</h3>${list.map((x) => `<div class="line"><span>${x}</span></div>`).join('')}</section>` : '');
const PLACES = ['Cities', 'Nations', 'Regions'];
export const mapPic = (m) => (m.src ? `<img src="${m.src}" alt="">` : picHtml(m.pic));
// A map in small with the pin on it. Of a tall one only the part around the pin
const miniMap = ({ map, pin }) => {
  const high = map.h / map.w;
  const box = Math.min(2 / 3, high);
  const top = Math.min(0, Math.max(box - high, box / 2 - pin.y * high));
  return `<a class="mini" style="aspect-ratio:${1 / box}" href="#/campaign/world/map/${esc(map.id)}/${esc(pin.id)}"><div style="aspect-ratio:${1 / high};top:${(top / box) * 100}%">${mapPic(map)}<i class="${pin.open ? '' : 'dm'}" style="--c:${PIN_COLORS[pin.color]};left:${pin.x * 100}%;top:${pin.y * 100}%"></i></div><span>${esc(map.name)}</span></a>`;
};
export function sideHtml(e) {
  const cal = calendar();
  const on = placesOf(e.id);
  return `${on.length ? `<section><h3>On the map</h3>${on.map(miniMap).join('')}</section>` : ''}
    ${lines(PLACES.includes(e.group) ? 'Belongs here' : 'Connected', incoming(e.id).map((x) => `${link(x.e)} <span class="dim">${esc(x.say)}</span>${only(x.dm)}`))}
    ${lines('On the timeline', eventsOf(e.id).map((x) => `<a href="#/campaign/world/timeline">${esc(x.title)}</a> <span class="dim">${esc(worldDate(x.date, cal))}</span>${only(!x.shown && !e.hidden)}`))}
    ${lines('Mentioned in', mentions(e.id).map((x) => `<a href="${esc(x.href)}">${esc(x.name)}</a>${x.note ? ` <span class="dim">${esc(x.note)}</span>` : ''}`))}`;
}

// Pictures open large. Put on something that is drawn anew each time
export function bigPics(root) {
  root.addEventListener('click', async (ev) => {
    const b = ev.target.closest('[data-big]');
    if (!b) return;
    const url = await imageUrl(b.dataset.big);
    if (!url) return;
    const dlg = document.createElement('dialog');
    dlg.className = 'bigpic';
    dlg.setAttribute('aria-label', 'Picture');
    dlg.innerHTML = `<form method="dialog"><button class="rm" aria-label="Close">${icon('x')}</button></form><img src="${url}" alt="">`;
    dlg.addEventListener('click', () => dlg.close());
    dlg.addEventListener('close', () => { dlg.remove(); b.focus({ preventScroll: true }); });
    document.body.append(dlg);
    dlg.showModal();
  });
}
