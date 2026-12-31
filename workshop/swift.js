// Makes the hot loops fast from the first moment. A browser needs many turns to find out how to run JavaScript quickly, and every worker learns it
// anew. WebAssembly runs at full speed at once and is translated only once for all of them. So this turns the plain functions of loops.js into
// WebAssembly, right in the page: no build, no other tools. Without WebAssembly the same functions run as the JavaScript they are.
//
// What it understands: let, if, for, while, break, continue, return, assignments, numbers, arrays, Math and calls of one another.
// A parameter says what it is in a comment: /*i*/ whole number, /*F*/ Float32Array, /*D*/ Float64Array, /*I*/ Int32Array, /*B*/ Uint8Array;
// F* and so on when the function writes to it; nothing: a number. After the brackets stands what it gives back. A number with a point is never whole: 0.0

/* ---------- the translator ---------- */

const I32 = 0x7f, F64 = 0x7c, VOID = 0x40, SIZE = { F: 2, D: 3, I: 2, B: 0 };
const MATHS = { exp: 1, pow: 2, sin: 1, cos: 1, atan2: 2, asin: 1, acos: 1, log: 1, log2: 1 }; // the browser's own
const uint = (n) => { const o = []; do { let b = n & 127; n >>>= 7; if (n) b |= 128; o.push(b); } while (n); return o; };
const sint = (n) => { const o = []; for (;;) { const b = n & 127; n >>= 7; if ((n === 0 && !(b & 64)) || (n === -1 && b & 64)) { o.push(b); return o; } o.push(b | 128); } };
const real = (x) => [0x44, ...new Uint8Array(new Float64Array([x]).buffer)];
const list = (items) => [...uint(items.length), ...items.flat()];
const text = (s) => [...uint(s.length), ...[...s].map((c) => c.charCodeAt(0))];
const section = (id, body) => [[id], uint(body.length), body];
const wasm = (t) => (t === 'f' ? F64 : I32);
const TOKEN = /\s+|\/\/[^\n]*|\/\*[\s\S]*?\*\/|(0x[\da-f]+|(?:\d[\d_]*\.?\d*|\.\d+)(?:e[+-]?\d+)?)|([A-Za-z_$][\w$]*)|(>>>=|\*\*=|>>>|===|!==|<<=|>>=|\*\*|=>|==|!=|<=|>=|&&|\|\||\+\+|--|[+\-*/%&|^]=|<<|>>|[-+*/%&|^!<>=?:;,.()[\]{}~])/giy;

function head(source) { // name, parameters with their kinds, what comes back, and the body as tokens
  const m = /^\s*(?:export\s+)?function\s+([\w$]+)\s*\(([^)]*)\)\s*(?:\/\*([if])\*\/)?\s*\{/.exec(source); if (!m) throw new Error(`swift: ${source.slice(0, 60)}`);
  const params = m[2].split(',').filter((p) => p.trim()).map((p) => { const q = /^\s*([\w$]+)\s*(?:\/\*([ifFDIB])(\*?)\*\/)?\s*$/.exec(p); if (!q) throw new Error(`swift: ${m[1]}(${p})`); return { name: q[1], t: q[2] || 'f', out: !!q[3] }; }), tokens = [];
  TOKEN.lastIndex = m[0].length; while (TOKEN.lastIndex < source.length) { const at = TOKEN.lastIndex, k = TOKEN.exec(source); if (!k) throw new Error(`swift: ${m[1]}: ${source.slice(at, at + 30)}`); if (k[1] !== undefined) tokens.push({ n: k[1].replace(/_/g, '') }); else if (k[2]) tokens.push({ id: k[2] }); else if (k[3]) tokens.push({ p: k[3] }); }
  return { name: m[1], params, back: m[3] || '', tokens };
}

function body(fn, find) { // to bytes. find(name): another function or one of Math's
  const { tokens, params, back } = fn, kinds = [], ctl = []; let at = 0, scope = new Map(); params.forEach((p, i) => scope.set(p.name, { i, t: p.t }));
  const fail = (what) => { throw new Error(`swift: ${fn.name}: ${what} near "${tokens.slice(Math.max(0, at - 6), at + 4).map((t) => t.n ?? t.id ?? t.p).join(' ')}"`); };
  const is = (p) => tokens[at]?.p === p, word = (w) => tokens[at]?.id === w, take = (p) => is(p) && ++at > 0, need = (p) => { if (!take(p)) fail(`${p} missing`); };
  const local = (t) => { kinds.push(wasm(t)); return params.length + kinds.length - 1; }, get = (i) => [0x20, ...uint(i)], set = (i) => [0x21, ...uint(i)], tee = (i) => [0x22, ...uint(i)];
  const num = (e) => (e.t === 'f' ? e.c : e.t === 'i' ? [...e.c, 0xb7] : e.t === 'u' ? [...e.c, 0xb8] : fail('no number')), whole = (e) => (e.t === 'i' || e.t === 'u' ? e.c : fail('not whole')), to = (e, t) => (t === 'f' ? num(e) : whole(e)), truth = (e) => (e.t === 'f' ? [...e.c, ...real(0), 0x62] : whole(e));
  const read = (t, a) => (t === 'F' ? { t: 'f', c: [...a, 0x2a, 2, 0, 0xbb] } : t === 'D' ? { t: 'f', c: [...a, 0x2b, 3, 0] } : t === 'I' ? { t: 'i', c: [...a, 0x28, 2, 0] } : { t: 'i', c: [...a, 0x2d, 0, 0] });
  const write = (t, e) => (t === 'F' ? [...num(e), 0xb6, 0x38, 2, 0] : t === 'D' ? [...num(e), 0x39, 3, 0] : t === 'I' ? [...whole(e), 0x36, 2, 0] : [...whole(e), 0x3a, 0, 0]);
  const spot = (v, e) => (SIZE[v.t] ? [...get(v.i), ...whole(e), 0x41, SIZE[v.t], 0x74, 0x6a] : [...get(v.i), ...whole(e), 0x6a]);
  const INTS = { '+': 0x6a, '-': 0x6b, '*': 0x6c, '%': 0x6f, '&': 0x71, '|': 0x72, '^': 0x73, '<<': 0x74, '>>': 0x75, '<': 0x48, '>': 0x4a, '<=': 0x4c, '>=': 0x4e, '===': 0x46, '!==': 0x47 }, REALS = { '+': 0xa0, '-': 0xa1, '*': 0xa2, '/': 0xa3, '<': 0x63, '>': 0x64, '<=': 0x65, '>=': 0x66, '===': 0x61, '!==': 0x62 }, TESTS = ['<', '>', '<=', '>=', '===', '!=='];
  const both = (op, a, b) => {
    if (op === '**') return { t: 'f', c: [...num(a), ...num(b), 0x10, ...uint(find('pow').i)] }; if (op === '>>>') return { t: 'u', c: [...whole(a), ...whole(b), 0x76] }; if ('&|^<<>>'.includes(op) && !TESTS.includes(op)) { const cut = (e) => (e.t === 'f' ? [...e.c, 0xfc, 2] : e.c); return { t: 'i', c: [...cut(a), ...cut(b), INTS[op]] }; }
    if (a.t !== 'f' && b.t !== 'f' && op !== '/') return { t: 'i', c: [...a.c, ...b.c, INTS[op]] }; if (!REALS[op]) fail(op); return { t: TESTS.includes(op) ? 'i' : 'f', c: [...num(a), ...num(b), REALS[op]] };
  };
  const pick = (test, a, b) => { const t = a.t === 'f' || b.t === 'f' ? 'f' : 'i'; return { t, c: [...truth(test), 0x04, wasm(t), ...to(a, t), 0x05, ...to(b, t), 0x0b] }; };
  const LEVEL = { '||': 1, '&&': 2, '|': 3, '^': 4, '&': 5, '===': 6, '!==': 6, '<': 7, '>': 7, '<=': 7, '>=': 7, '<<': 8, '>>': 8, '>>>': 8, '+': 9, '-': 9, '*': 10, '/': 10, '%': 10, '**': 11 };
  const expr = () => { const a = level(1); if (!take('?')) return a; const b = expr(); need(':'); return pick(a, b, expr()); };
  function level(min) {
    let a = unary(); for (;;) { const op = tokens[at]?.p, l = LEVEL[op]; if (!l || l < min) return a; at++; const b = level(op === '**' ? l : l + 1); a = op === '&&' ? pick(a, { t: 'i', c: truth(b) }, { t: 'i', c: [0x41, 0] }) : op === '||' ? pick(a, { t: 'i', c: [0x41, 1] }, { t: 'i', c: truth(b) }) : both(op, a, b); }
  }
  function unary() {
    if (take('-')) { if (tokens[at]?.n !== undefined && tokens[at + 1]?.p !== '**') { const e = unary(); return e.t === 'f' ? { t: 'f', c: real(-e.v), v: -e.v } : { t: 'i', c: [0x41, ...sint(-e.v)], v: -e.v }; } const e = unary(); return e.t === 'f' ? { t: 'f', c: [...e.c, 0x9a] } : { t: 'i', c: [0x41, 0, ...e.c, 0x6b] }; }
    if (take('!')) { const e = unary(); return { t: 'i', c: [...truth(e), 0x45] }; } if (take('+')) return unary(); return primary();
  }
  const args = () => { const l = []; need('('); while (!take(')')) { l.push(tokens[at].id && scope.get(tokens[at].id) && 'FDIB'.includes(scope.get(tokens[at].id).t) && [',', ')'].includes(tokens[at + 1].p) ? { t: scope.get(tokens[at].id).t, c: get(scope.get(tokens[at++].id).i) } : expr()); if (!is(')')) need(','); } return l; };
  function maths(f, l) {
    const one = { floor: 0x9c, ceil: 0x9b, sqrt: 0x9f }[f]; if (one) return { t: 'f', c: [...num(l[0]), one] }; if (f === 'round') return { t: 'f', c: [...num(l[0]), ...real(0.5), 0xa0, 0x9c] }; if (f === 'imul') return { t: 'i', c: [...whole(l[0]), ...whole(l[1]), 0x6c] };
    if (f === 'abs') { if (l[0].t === 'f') return { t: 'f', c: [...l[0].c, 0x99] }; const v = local('i'); return { t: 'i', c: [...whole(l[0]), ...set(v), ...get(v), 0x41, 0, ...get(v), 0x6b, ...get(v), 0x41, 0, 0x4e, 0x1b] }; }
    if (f === 'min' || f === 'max') return l.reduce((a, b) => { if (a.t === 'f' || b.t === 'f') return { t: 'f', c: [...num(a), ...num(b), f === 'min' ? 0xa4 : 0xa5] }; const p = local('i'), q = local('i'); return { t: 'i', c: [...a.c, ...set(p), ...b.c, ...set(q), ...get(p), ...get(q), ...get(p), ...get(q), f === 'min' ? 0x48 : 0x4a, 0x1b] }; });
    const g = MATHS[f] && find(f); if (!g) fail(`Math.${f}`); return { t: 'f', c: [...l.flatMap(num), 0x10, ...uint(g.i)] };
  }
  function primary() {
    const t = tokens[at++]; if (!t) fail('the end'); if (t.n !== undefined) { const v = Number(t.n); return !/^0x/i.test(t.n) && /[.e]/i.test(t.n) || v > 0xffffffff ? { t: 'f', c: real(v), v } : { t: 'i', c: [0x41, ...sint(v | 0)], v }; }
    if (t.p === '(') { const e = expr(); need(')'); return e; } if (!t.id) fail(t.p);
    if (t.id === 'Math') { need('.'); const f = tokens[at++].id; if (f === 'PI') return { t: 'f', c: real(Math.PI), v: Math.PI }; return maths(f, args()); }
    if (is('(')) { const g = find(t.id); if (!g) fail(t.id); const l = args(); if (l.length !== g.params.length) fail(`${t.id} wants ${g.params.length}, not ${l.length}`); return { t: g.back || 'v', c: [...l.flatMap((e, k) => { const p = g.params[k].t; if ('FDIB'.includes(p)) { if (e.t !== p) fail(`${t.id}(${g.params[k].name})`); return e.c; } return to(e, p); }), 0x10, ...uint(g.i)] }; }
    const v = scope.get(t.id); if (!v) fail(t.id); if (take('[')) { const e = expr(); need(']'); return read(v.t, spot(v, e)); }
    if (is('++') || is('--')) { const op = tokens[at++].p === '++' ? 0x6a : 0x6b; if (v.t !== 'i') fail(t.id); return { t: 'i', c: [...get(v.i), ...get(v.i), 0x41, 1, op, ...set(v.i)] }; } return 'FDIB'.includes(v.t) ? fail(t.id) : { t: v.t, c: get(v.i) };
  }
  const simple = () => { // an assignment or a call
    const from = at, v = scope.get(tokens[at]?.id); if (v) {
      at++; let where = null, tmp = 0; if (take('[')) { where = spot(v, expr()); need(']'); } const op = tokens[at]?.p; if (op === '=') { at++; const next = tokens[at]?.id && tokens[at + 1]?.p === '=' && !where; if (next) { const name = tokens[at].id, c = simple(), w = scope.get(name); return [...c, ...to({ t: w.t, c: get(w.i) }, v.t), ...set(v.i)]; } const e = expr(); return where ? [...where, ...write(v.t, e)] : [...to(e, v.t), ...set(v.i)]; }
      if (/^([-+*/%&|^]|<<|>>|>>>|\*\*)=$/.test(op || '')) { at++; const e = expr(), k = op.slice(0, -1); if (!where) return [...to(both(k, { t: v.t, c: get(v.i) }, e), v.t), ...set(v.i)]; tmp = local('i'); return [...where, ...tee(tmp), ...write(v.t, both(k, read(v.t, get(tmp)), e))]; }
      if ((op === '++' || op === '--') && where) { at++; tmp = local('i'); return [...where, ...tee(tmp), ...write(v.t, both(op[0], read(v.t, get(tmp)), { t: 'i', c: [0x41, 1] }))]; } at = from;
    }
    const e = expr(); return e.t === 'v' ? e.c : [...e.c, 0x1a];
  };
  const some = () => { const c = []; if (is(';') || is(')')) return c; do { c.push(...simple()); } while (take(',')); return c; };
  const declare = () => { const c = []; do { const name = tokens[at++].id; need('='); const e = expr(), t = e.t === 'u' ? 'f' : e.t; if (t === 'v') fail(name); const i = local(t); c.push(...to(e, t), ...set(i)); scope.set(name, { i, t }); } while (take(',')); return c; };
  const out = (k) => { const i = ctl.lastIndexOf(k); if (i < 0) fail(k); return [0x0c, ...uint(ctl.length - 1 - i)]; }, inside = (kind, f) => { ctl.push(kind); const c = f(); ctl.pop(); return c; };
  function statement() {
    if (take(';')) return []; if (take('{')) { const old = scope, c = []; scope = new Map(old); while (!take('}')) c.push(...statement()); scope = old; return c; }
    if (word('let') || word('const')) { at++; const c = declare(); need(';'); return c; }
    if (word('if')) { at++; need('('); const t = truth(expr()); need(')'); const a = inside('if', statement), b = word('else') ? (at++, inside('if', statement)) : null; return [...t, 0x04, VOID, ...a, ...(b ? [0x05, ...b] : []), 0x0b]; }
    if (word('for') || word('while')) {
      const loop = tokens[at++].id === 'for', old = scope; scope = new Map(old); need('('); let first = []; if (loop) { if (word('let')) { at++; first = declare(); } else first = some(); need(';'); } const test = loop && is(';') ? null : truth(expr()); ctl.push('break', 'loop'); let next = [], mark = 0; if (loop) { need(';'); mark = at; let deep = 0; while (deep || !is(')')) { if (is('(')) deep++; if (is(')')) deep--; at++; } } need(')');
      const inner = inside('continue', statement), end = at; if (loop) { at = mark; next = some(); at = end; } ctl.length -= 2; scope = old; return [...first, 0x02, VOID, 0x03, VOID, ...(test ? [...test, 0x45, 0x0d, 1] : []), 0x02, VOID, ...inner, 0x0b, ...next, 0x0c, 0, 0x0b, 0x0b];
    }
    if (word('break') || word('continue')) { const k = tokens[at++].id; need(';'); return out(k); } if (word('return')) { at++; if (take(';')) return [0x0f]; const e = expr(); need(';'); return [...to(e, back), 0x0f]; }
    const c = simple(); while (take(',')) c.push(...simple()); need(';'); return c;
  }
  const code = []; while (at < tokens.length - 1) code.push(...statement()); if (back) code.push(0x00); const inner = [...list(kinds.map((k) => [1, k])), ...code, 0x0b]; return [...uint(inner.length), ...inner];
}

// The functions of a module as the bytes of a WebAssembly module
export function translate(functions) {
  const fns = functions.map((f) => head(String(f))), maths = Object.entries(MATHS).map(([name, n]) => ({ name, params: Array.from({ length: n }, () => ({ t: 'f' })), back: 'f' })), all = [...maths, ...fns], byName = new Map(all.map((f, i) => { f.i = i; return [f.name, f]; }));
  const types = all.map((f) => [0x60, ...list(f.params.map((p) => [wasm(p.t)])), ...(f.back ? [1, wasm(f.back)] : [0])]), codes = fns.map((f) => body(f, (name) => byName.get(name)));
  const bytes = [[0, 0x61, 0x73, 0x6d, 1, 0, 0, 0], ...section(1, list(types)), ...section(2, list([[...text('m'), ...text('memory'), 2, 0, 1], ...maths.map((f) => [...text('m'), ...text(f.name), 0, ...uint(f.i)])])), ...section(3, list(fns.map((f) => uint(f.i)))), ...section(7, list(fns.map((f) => [...text(f.name), 0, ...uint(f.i)]))), ...section(10, list(codes))];
  const out = new Uint8Array(bytes.reduce((n, b) => n + b.length, 0)); let at = 0; for (const b of bytes) { out.set(b, at); at += b.length; } return out;
}

/* ---------- memory and calls ---------- */

// Arrays live in one block of memory. borrow() starts to hand it out, giveBack() takes all of it back at once; until then blank() gives arrays out of it
const TYPES = { f: Float32Array, d: Float64Array, i: Int32Array, b: Uint8Array }; let memory = null, used = 0, lending = 0;
export const borrow = () => { lending++; return used; }, giveBack = (mark = 0) => { if (--lending <= 0) { lending = 0; used = 0; } else used = mark; };
export const aside = (f) => { const mark = borrow(); try { return f(); } finally { giveBack(mark); } }; // what f borrows is given back when it is done
export function blank(n, type = 'f', clean = true) { const T = TYPES[type], size = n * T.BYTES_PER_ELEMENT; if (!lending || !memory || used + size > memory.buffer.byteLength) return new T(n); const a = new T(memory.buffer, used, n); used += (size + 15) & ~15; if (clean) a.fill(0); return a; }
export const copy = (a, type = 'f') => { const b = blank(a.length, type, false); b.set(a); return b; };
const lent = (a) => ArrayBuffer.isView(a) && memory && a.buffer === memory.buffer;
export const own = (x) => { // the same with arrays of its own, to send away or keep
  if (ArrayBuffer.isView(x)) return lent(x) ? x.slice() : x; const bag = (v) => v && Object.getPrototypeOf(v) === Object.prototype; if (Array.isArray(x)) return ArrayBuffer.isView(x[0]) || bag(x[0]) ? x.map(own) : x; if (bag(x)) return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, own(v)])); return x;
};
let made = null, plain = [];
export function learn(functions) { plain = functions; const run = {}; for (const f of functions) run[f.name] = f; return run; } // plain JavaScript at first; ready() swaps it
export const compile = () => { try { return typeof WebAssembly === 'object' ? WebAssembly.compile(translate(plain)).catch((e) => { console.warn(e); return null; }) : Promise.resolve(null); } catch (e) { console.warn(e); return Promise.resolve(null); } };
export function ready(module, run, megabytes = 64) {
  if (!module || made) return !!made; try { memory = new WebAssembly.Memory({ initial: megabytes * 16 }); made = new WebAssembly.Instance(module, { m: { memory, ...Object.fromEntries(Object.keys(MATHS).map((k) => [k, Math[k]])) } }).exports; } catch (e) { console.warn(e); memory = null; made = null; return false; }
  for (const f of plain) {
    const { params } = head(String(f)), quick = made[f.name], arrays = params.map((p, i) => [i, p.out]).filter(([i]) => 'FDIB'.includes(params[i].t));
    run[f.name] = (...a) => { // arrays from elsewhere are carried in and, if they are written to, out again
      let away = null; const mark = used, b = a.slice(); for (const [i, out] of arrays) { const v = a[i]; if (v.BYTES_PER_ELEMENT !== 1 << SIZE[params[i].t]) throw new TypeError(`${f.name}(${params[i].name})`); if (v.buffer === memory.buffer) { b[i] = v.byteOffset; continue; } const at = used; used += (v.byteLength + 15) & ~15; if (used > memory.buffer.byteLength) { used = mark; return f(...a); } new v.constructor(memory.buffer, at, v.length).set(v); (away ||= []).push([out, v, at]); b[i] = at; }
      const r = quick(...b); if (away) { for (const [out, v, at] of away) if (out) v.set(new v.constructor(memory.buffer, at, v.length)); used = mark; } return r;
    };
  } return true;
}
