import { rollD } from './rules.js';

// Dice expressions: "8d6", "2d6 + 1d4 + 3", "4d6kh3" (keep the highest three), "2d20kl1", "2d6m3" (dice under 3 count as 3), "d%".
export const MAX_DICE = 200;
const clean = (s) => String(s ?? '').trim().toLowerCase().replace(/[−–]/g, '-').replace(/\s*([+-])\s*/g, '$1'); // other spaces stay and make it unreadable

// [{sign, n, sides, keep, k}] (sides 0: the number n itself), or null when it isn't one
export function parseDice(expr) {
  const s = clean(expr);
  const re = /([+-]?)(?:(\d*)d(\d+|%)(?:k([hl])(\d*))?(?:m(\d+))?|(\d+))/y;
  const out = [];
  while (re.lastIndex < s.length) {
    const m = re.exec(s);
    if (!m || (out.length && !m[1])) return null;
    const sign = m[1] === '-' ? -1 : 1;
    if (m[7]) { out.push({ sign, n: Number(m[7]), sides: 0 }); continue; }
    const n = m[2] === '' ? 1 : Number(m[2]);
    const sides = m[3] === '%' ? 100 : Number(m[3]);
    if (!n || !sides || sides > 1000) return null;
    out.push({ sign, n, sides, ...(m[4] ? { keep: m[4], k: Math.min(n, Number(m[5] || 1)) } : {}), ...(m[6] ? { min: Math.min(sides, Number(m[6])) } : {}) });
  }
  if (!out.length || out.reduce((t, x) => t + (x.sides ? x.n : 0), 0) > MAX_DICE) return null;
  return out;
}

// The dice at the start of a text: "1d8+3 Slashing" -> "1d8+3"
export const diceIn = (text) => /^\s*\d*(?:d\d+)?(?:\s*[+−-]\s*\d+(?:d\d+)?)*/.exec(String(text ?? ''))[0].trim();

// {total, how, crit}: crit is the total with all dice rolled twice
export function rollDice(expr, rnd = Math.random) {
  const terms = parseDice(expr);
  if (!terms) return null;
  let total = 0;
  let crit = 0;
  const how = terms.map((t, i) => {
    const lead = t.sign < 0 ? (i ? ' − ' : '−') : i ? ' + ' : '';
    if (!t.sides) { total += t.sign * t.n; return `${lead}${t.n}`; }
    const roll = () => {
      const thrown = Array.from({ length: t.n }, () => rollD(t.sides, rnd));
      const rolls = thrown.map((x) => Math.max(x, t.min || 0));
      const kept = t.keep ? [...rolls].sort((a, b) => (t.keep === 'h' ? b - a : a - b)).slice(0, t.k) : rolls;
      return { shown: thrown.map((x, j) => (x < rolls[j] ? `${x} as ${rolls[j]}` : x)), sum: kept.reduce((x, y) => x + y, 0) };
    };
    const { shown, sum } = roll();
    total += t.sign * sum;
    crit += t.sign * roll().sum;
    return `${lead}(${shown.join(' + ')}${t.keep ? `, ${t.keep === 'h' ? 'highest' : 'lowest'} ${t.k}` : ''})`;
  }).join('');
  return { total, how: terms.length === 1 ? how.replace(/^\((.*)\)$/, '$1') : how, crit: total + crit };
}

// Adds expressions up: ("8d6", "2d6") -> "10d6", ("1d10+8", "2d4") -> "1d10 + 2d4 + 8"
export function sumDice(...list) {
  const dice = new Map();
  let flat = 0;
  for (const t of list.filter(Boolean).flatMap((x) => parseDice(x) || [])) {
    if (t.sides) dice.set(t.sides, (dice.get(t.sides) || 0) + t.sign * t.n); else flat += t.sign * t.n;
  }
  const parts = [...dice].filter(([, n]) => n > 0).map(([s, n]) => `${n}d${s}`);
  if (flat || !parts.length) parts.push(String(flat));
  return parts.join(' + ').replace(/\+ -/g, '- ');
}
export const timesDice = (expr, n) => (n > 0 ? sumDice(...Array(n).fill(expr)) : '');
