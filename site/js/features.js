import { levelFeatures, sections, featureKey, plain } from './rules.js';

// Class features, subclass features and class options (Eldritch Invocations, Metamagic, ...) as entries of their own,
// cut from the class pages when the data loads, so they can be searched, favorited, listed and linked:
// #/e/feature/<class>/<key>, #/e/feature/<class>/<subclass>/<key>, #/e/feature/<class>/<extra page>/<key>
// sources: known source names; an option's own "Source:" line is used only when it is one of them
export function featureEntries(entries, sources = new Set()) {
  const byId = new Map(entries.map((e) => [e.id, e]));
  const out = [];
  const seen = new Set();
  const add = (base, f) => {
    let id = `feature/${base}/${f.key}`;
    for (let i = 2; seen.has(id); i++) id = `feature/${base}/${f.key}-${i}`;
    seen.add(id);
    out.push({ id, type: 'feature', ...f });
  };
  for (const c of entries) {
    if (c.type !== 'class') continue;
    const slug = c.id.split('/')[0];
    const common = { classes: [c.name], cls: c.id, source: c.source };
    for (const f of levelFeatures(c.base_html)) {
      add(slug, { ...common, name: f.name, key: f.key, level: f.level, category: c.name, html: f.html, href: `#/class/${slug}/base/${f.key}` });
    }
    for (const sid of c.subclasses || []) {
      const s = byId.get(sid);
      if (!s) continue;
      const tab = sid.split('/')[1];
      for (const f of levelFeatures(s.html)) {
        add(sid, { ...common, source: s.source, sub: sid, name: f.name, key: f.key, level: f.level, category: s.name,
          html: f.html, href: `#/class/${slug}/${tab}/${f.key}` });
      }
    }
    for (const xid of c.extras || []) {
      const x = byId.get(xid);
      if (!x || xid.endsWith('/spell-list')) continue;
      const secs = sections(x.html);
      // the options: the shallowest heading level with more than one entry (Metamagic sits under one wrapper heading)
      const depths = [...new Set(secs.map((y) => y.depth))].sort();
      const top = depths.find((dd) => secs.filter((y) => y.depth === dd).length > 1) ?? depths[0];
      for (const s of secs.filter((y) => y.depth === top && y.title)) {
        const key = featureKey(s.title);
        const lvl = Number(/Prerequisite:[^<]*?Level (\d+)\+/i.exec(s.html)?.[1]) || 0;
        const src = /^<p>\s*Source:\s*([^<]+?)\s*(?:<br|<\/p>)/.exec(s.html)?.[1];
        add(xid, { ...common, source: src && sources.has(plain(src)) ? plain(src) : x.source, extra: xid, name: s.title, key, level: lvl, category: x.name,
          html: s.html, href: `#/class/${slug}/${xid.split('/')[1]}/${key}` });
      }
    }
  }
  return out;
}
