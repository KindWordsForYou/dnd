// A named list travels as ids in the URL hash: #/share/<encoded JSON {n, i}>. Ids are only looked up, never rendered raw.
export const shareHash = (name, ids) => '#/share/' + encodeURIComponent(JSON.stringify({ n: name, i: ids }));

export function parseShare(hash) {
  if (!hash.startsWith('#/share/')) return null;
  try {
    const o = JSON.parse(decodeURIComponent(hash.slice('#/share/'.length)));
    if (typeof o?.n !== 'string' || !Array.isArray(o.i)) return null;
    return { name: o.n.slice(0, 100), ids: o.i.filter((x) => typeof x === 'string').slice(0, 500) };
  } catch {
    return null;
  }
}
