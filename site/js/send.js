import { DAMAGE_TYPES, ABILITIES } from './rules.js';
import { CONDITIONS } from './play.js';
import { damageOf } from './statblock.js';
import { hurtPet, petsOf } from './forms.js';
import * as C from './character.js';

// Things a DM sends to a player's character. The player's phone applies them once accepted.
// {to: character id, pet: companion id, kind, n, type, name, on, id: item entry, qty, coins}
// Damage may have parts: [{n, type}] with n as their sum, and a save: {save: ability, dc, pass: 'half' | 'none'}

export const COINS = ['cp', 'sp', 'ep', 'gp', 'pp'];
const int = (v, max) => Math.max(0, Math.min(max, Math.round(Number(v)) || 0));
const str = (v, n = 80) => String(v ?? '').slice(0, n);

// Keeps only known fields. null if there is nothing to send
export function cleanSend(o) {
  if (!o || typeof o !== 'object') return null;
  const base = { to: str(o.to, 40), kind: o.kind, ...(o.pet ? { pet: str(o.pet, 40), petName: str(o.petName) } : {}) };
  if (['damage', 'heal', 'temp'].includes(o.kind)) {
    const parts = o.kind === 'damage' && Array.isArray(o.parts) ? o.parts.slice(0, 6).map((p) => ({ n: int(p?.n, 9999), type: DAMAGE_TYPES.includes(p?.type) ? p.type : '' })).filter((p) => p.n) : [];
    if (parts.length === 1) o = { ...o, ...parts[0] };
    const n = parts.length > 1 ? parts.reduce((t, p) => t + p.n, 0) : int(o.n, 9999);
    return n ? { ...base, n, ...(parts.length > 1 ? { parts } : o.kind === 'damage' && DAMAGE_TYPES.includes(o.type) ? { type: o.type } : {}), ...(o.kind === 'damage' && ABILITIES.includes(o.save) ? { save: o.save, dc: int(o.dc, 40), pass: o.pass === 'none' ? 'none' : 'half' } : {}) } : null;
  }
  if (o.kind === 'cond') return CONDITIONS.includes(o.name) ? { ...base, name: o.name, on: o.on !== false } : null;
  if (o.kind === 'insp') return base;
  if (o.kind === 'item') return str(o.name).trim() ? { ...base, name: str(o.name).trim(), id: /^[\w-]+(?:\/[\w-]+)+$/.test(o.id) ? str(o.id, 120) : '', qty: int(o.qty, 999) || 1 } : null;
  if (o.kind === 'coins') {
    const coins = Object.fromEntries(COINS.map((k) => [k, int(o.coins?.[k], 1_000_000)]).filter(([, n]) => n));
    return Object.keys(coins).length ? { ...base, coins } : null;
  }
  return null;
}

export const partsOf = (s) => s.parts || [{ n: s.n, type: s.type || '' }];
export const partsText = (parts) => parts.map((p) => `${p.n}${p.type ? ` ${p.type}` : ''}`).join(' + ');
const list = (coins) => COINS.filter((k) => coins[k]).reverse().map((k) => `${coins[k].toLocaleString()} ${k.toUpperCase()}`).join(', ');
export function sendText(s) {
  return { damage: () => `${partsText(partsOf(s))} damage`, heal: () => `${s.n} Hit Points back`, temp: () => `${s.n} Temporary Hit Points`, cond: () => (s.on ? `the ${s.name} condition` : `no longer ${s.name}`),
    insp: () => 'Heroic Inspiration', item: () => `${s.qty > 1 ? `${s.qty} × ` : ''}${s.name}`, coins: () => list(s.coins) }[s.kind]();
}

// Applies it without saving. how: {half: the save succeeded, affs: 'resist' | 'immune' | 'weak' | '' per part}
// Returns {n: damage taken, fails: failed Death Saves}
export function applySend(ch, get, s, how = {}) {
  const d = C.derive(ch, get);
  const n = s.kind === 'damage' ? damageOf(partsOf(s), how) : s.n;
  if (s.pet) {
    const pet = petsOf(ch, d, get).find((p) => p.id === s.pet);
    if (!pet) return { n: 0, fails: 0 };
    if (s.kind === 'damage' || s.kind === 'heal') hurtPet(ch, pet, s.kind === 'heal' ? n : -n);
    else if (s.kind === 'cond') ch.pets.find((p) => p.id === pet.id).conds = withCond(pet.conds, s);
    return { n, fails: 0 };
  }
  let fails = 0;
  if (s.kind === 'damage') ({ fails } = C.damage(ch, d, n));
  else if (s.kind === 'heal') C.heal(ch, d, n);
  else if (s.kind === 'temp') ch.hp.temp = Math.max(ch.hp.temp || 0, n);
  else if (s.kind === 'cond') ch.conds = withCond(ch.conds, s);
  else if (s.kind === 'insp') ch.insp = true;
  else if (s.kind === 'item') ch.items.push({ ...(s.id ? { id: s.id } : {}), ...(!s.id || !get(s.id) || s.id.startsWith('brew/') ? { name: s.name } : {}), qty: s.qty, eq: false, att: false, bonus: 0 });
  else if (s.kind === 'coins') for (const [k, x] of Object.entries(s.coins)) ch.coins[k] = (ch.coins[k] || 0) + x;
  return { n, fails };
}
const withCond = (conds, s) => conds.filter((c) => c !== s.name).concat(s.on ? s.name : []);
