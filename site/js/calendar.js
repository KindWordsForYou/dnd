// A calendar of the world's own: {months: [{name, days}], era}. A date is {y, m, d}; m 0: only the year is known, d 0: only the month.

const PLAIN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'].map((name, i) => ({ name, days: [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][i] }));
const int = (x, min, max) => (Number.isFinite(Number(x)) && x !== null && x !== '' ? Math.min(max, Math.max(min, Math.trunc(Number(x)))) : 0);
export function cleanCalendar(b) {
  const months = (Array.isArray(b?.months) ? b.months : []).slice(0, 24).map((m) => ({ name: String(m?.name ?? '').trim().slice(0, 30), days: int(m?.days, 1, 100) || 30 })).filter((m) => m.name);
  return { months: months.length ? months : PLAIN, era: String(b?.era ?? '').trim().slice(0, 40) };
}
// "Thaw 30" on each line, 30 when no number is given
export const readMonths = (text) => String(text).split('\n').map((l) => /^(.*?)[\s,:]*(\d+)?\s*$/.exec(l.trim())).filter((x) => x?.[1]).map(([, name, days]) => ({ name, days: Number(days) || 30 }));
export const monthsText = (cal) => cal.months.map((m) => `${m.name} ${m.days}`).join('\n');

// null when there is no year
export function cleanDate(x, cal) {
  if (x?.y === '' || x?.y == null || !Number.isFinite(Number(x.y))) return null;
  const m = int(x.m, 0, cal.months.length);
  return { y: int(x.y, -99_999, 99_999), m, d: m ? int(x.d, 0, cal.months[m - 1].days) : 0 };
}
export function worldDate(x, cal) {
  const year = cal.era ? `${x.y} ${cal.era}` : x.m ? String(x.y) : `Year ${x.y}`;
  if (!x.m) return year;
  return `${x.d ? `${x.d} ` : ''}${cal.months[x.m - 1].name}${cal.era ? ',' : ''} ${year}`;
}
export const inTime = (a, b) => a.y - b.y || a.m - b.m || a.d - b.d;
const yearDays = (cal) => cal.months.reduce((t, m) => t + m.days, 0);
const dayNo = (x, cal) => x.y * yearDays(cal) + cal.months.slice(0, Math.max(0, x.m - 1)).reduce((t, m) => t + m.days, 0) + Math.max(0, x.d - 1);
// How long from a to b: {days, text}. The text is '' when it is the same day, or can't be told
export function between(a, b, cal) {
  const days = dayNo(b, cal) - dayNo(a, cal);
  const count = (n, unit) => `${n.toLocaleString('en-US')} ${unit}${n === 1 ? '' : 's'} later`;
  const years = Math.floor(days / yearDays(cal));
  if (!a.m || !b.m) return { days, text: b.y > a.y ? count(b.y - a.y, 'year') : '' };
  if (years) return { days, text: count(years, 'year') };
  const month = Math.round(yearDays(cal) / cal.months.length);
  if (days >= month * 2) return { days, text: count(Math.floor(days / month), 'month') };
  return { days, text: days > 0 && a.d && b.d ? count(days, 'day') : '' };
}
