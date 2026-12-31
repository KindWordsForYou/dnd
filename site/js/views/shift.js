import { SHIFTS, fitsShift } from '../forms.js';
import { all, ask, byName } from './charui.js';

// Asks for the spell and the new form. cr: level or Challenge Rating of the target; ways: keys in SHIFTS
// Returns {by, e} or null
export async function pickShift(name, cr, ways) {
  const got = ways.length > 1 ? await ask({ title: `Change ${name}'s form`, ok: 'Next', fields: [{ name: 'by', label: 'Spell or feature', options: ways.map((k) => [k, SHIFTS[k].name]) }] }) : { by: ways[0] };
  if (!got?.by) return null;
  const list = all('monster').filter((e) => fitsShift(got.by, e, cr)).sort((a, b) => b.cr_num - a.cr_num || byName(a, b));
  const into = await ask({ title: `${SHIFTS[got.by].name}: choose a form`, text: `Challenge Rating ${SHIFTS[got.by].cr ?? cr} or lower, strongest first.`, ok: 'Change', fields: [{ name: 'id', label: 'Form', options: list.map((e) => [e.id, `${e.name}, CR ${e.cr}`]) }] });
  const e = list.find((x) => x.id === into?.id);
  return e ? { by: got.by, e } : null;
}
