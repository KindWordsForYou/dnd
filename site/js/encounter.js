// SRD 5.2.1 "XP Budget per Character" table: [Low, Moderate, High] for character levels 1-20.
export const BUDGET = [
  [50, 75, 100], [100, 150, 200], [150, 225, 400], [250, 375, 500], [500, 750, 1100],
  [600, 1000, 1400], [750, 1300, 1700], [1000, 1700, 2100], [1300, 2000, 2600], [1600, 2300, 3100],
  [1900, 2900, 4100], [2200, 3700, 4700], [2600, 4200, 5400], [2900, 4900, 6200], [3300, 5400, 7800],
  [3800, 6100, 9800], [4500, 7200, 11700], [5000, 8700, 14200], [5500, 10700, 17200], [6400, 13200, 22000],
];

export function budgets(size, level) {
  const [low, moderate, high] = BUDGET[Math.min(20, Math.max(1, level)) - 1].map((x) => x * size);
  return { low, moderate, high };
}

// For characters of different levels: their shares added up
export function budgetsFor(levels) {
  return levels.map((l) => budgets(1, l)).reduce((t, b) => ({ low: t.low + b.low, moderate: t.moderate + b.moderate, high: t.high + b.high }), { low: 0, moderate: 0, high: 0 });
}

export function difficulty(xp, b) {
  if (!xp) return '';
  return xp <= b.low ? 'Low' : xp <= b.moderate ? 'Moderate' : xp <= b.high ? 'High' : 'Above High';
}

export const rollInit = (bonus, rnd = Math.random) => 1 + Math.floor(rnd() * 20) + (bonus || 0);
