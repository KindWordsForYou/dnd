import { readJSON, writeJSON } from './store.js';
import { party } from './party.js';

// Texts being written for the party. They stay on this device until they are saved: 'dnd.drafts': {<kind>:<id>: {party, ...fields}}
const KEY = 'dnd.drafts';
export const draftsOf = (kind) => ({
  all: () => Object.entries(readJSON(KEY, {})).filter(([k, x]) => k.startsWith(`${kind}:`) && x.party === party()?.id).map(([k, x]) => ({ ...x, id: k.slice(kind.length + 1) })),
  get(id) { return this.all().find((x) => x.id === id); },
  set(id, x) { writeJSON(KEY, { ...readJSON(KEY, {}), [`${kind}:${id}`]: { ...x, party: party().id } }); },
  drop(id) { const all = readJSON(KEY, {}); delete all[`${kind}:${id}`]; writeJSON(KEY, all); },
});
