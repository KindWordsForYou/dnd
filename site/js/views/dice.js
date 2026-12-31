import { esc } from '../util.js';
import { parseDice, MAX_DICE } from '../dice.js';
import { redraw, icon, toast } from './charui.js';
import { rolls, clearRolls, rollDamage } from './playui.js';
import { writeJSON } from '../store.js';

const DICE = [4, 6, 8, 10, 12, 20, 100];
const ui = { expr: '', pool: {} }; // kept while the app stays open

const poolText = () => DICE.filter((d) => ui.pool[d]).map((d) => `${ui.pool[d]}d${d}`).join(' + ');
const time = (t) => new Date(t).toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' });

// others(): rolls made elsewhere, shown among these. Returns a function that redraws it
export function mountDice(main, others = () => []) {
  let last = '';
  const list = () => {
    const past = rolls().concat(others()).sort((a, b) => b.at - a.at).slice(0, 40);
    return past.length ? past.map((r) => `<div class="line past"><b>${esc(r.total)}</b><span>${esc(r.label)} <span class="dim">${esc(r.how)}</span></span><span class="dim">${esc(time(r.at))}</span></div>`).join('')
      + (rolls().length ? `<div class="actions more"><button type="button" class="btn" data-forget>${icon('x')}Clear past rolls</button></div>` : '') : '<p class="empty">Rolls from here, character sheets and combat show up here.</p>';
  };
  const view = () => `<div class="char"><form class="tools" id="roller"><input name="expr" value="${esc(ui.expr)}" placeholder="8d6 or 2d8 + 1d6 + 3" aria-label="Dice to roll" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="80">
      <button type="submit" class="on">Roll</button></form>
      <div class="checks">${DICE.map((d) => `<button type="button" class="chip" data-die="${d}">d${d}</button>`).join('')}${ui.expr ? `<button type="button" class="chip" data-clear>Clear</button>` : ''}</div>
      <p class="hint">Tap a die to add it. Add kh1 or kl1 to keep the highest or lowest, like 2d20kh1.</p>
      <h3>Past rolls</h3><div id="past">${last = list()}</div></div>`;
  const draw = () => redraw(main, view());
  const update = () => { const now = list(); if (now !== last) main.querySelector('#past').innerHTML = last = now; };
  main.oninput = (ev) => { if (ev.target.name === 'expr') { ui.expr = ev.target.value; ui.pool = {}; } };
  main.onsubmit = (ev) => {
    ev.preventDefault();
    const expr = ui.expr.trim();
    if (!expr) return;
    if (!parseDice(expr)) { toast(`Can't read that. Try 8d6 or 2d8 + 3, with at most ${MAX_DICE} dice.`); return; }
    rollDamage(expr, expr, 'none');
    draw();
  };
  main.onclick = (ev) => {
    const t = ev.target.closest('button');
    if (!t) return;
    if (t.dataset.die) {
      ui.pool[t.dataset.die] = (ui.pool[t.dataset.die] || 0) + 1;
      ui.expr = poolText();
    } else if ('clear' in t.dataset) { ui.expr = ''; ui.pool = {}; }
    else if ('forget' in t.dataset) {
      const old = rolls();
      clearRolls();
      toast('Past rolls cleared.', () => { writeJSON('dnd.rolls', old); if (main.querySelector('#roller')) draw(); });
    } else return;
    draw();
  };
  draw();
  return update;
}
export function renderDice(main) { mountDice(main); return 'Dice'; }
