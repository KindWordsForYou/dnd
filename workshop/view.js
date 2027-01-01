import { frame, tile, tileOf, above, WIDTHS, RATIO } from './world.js';
import { clamp, mix, smooth } from './noise.js';

// The planet as a flat map or a globe, with finer windows laid over it where one looks closely. One unit is the planet's radius.
const VERT = `#version 300 es
precision highp float; in vec3 v; in vec2 uv; in float high; uniform vec3 E, N, C; uniform vec2 mid; uniform float near, globe, shift, tall, sheet; uniform mat4 m; out vec2 t; out vec3 d; out vec3 n; out float side;
void main() {
  float a = dot(v, E), b = dot(v, N), c = dot(v, C), s = length(vec2(a, b)), h = high * tall, k = s < 1e-5 ? 1. : atan(s, c) / s;
  vec3 ball = vec3(a, b, c - 1.) + vec3(a, b, c) * h, table = vec3(a * k, b * k, h), chart = vec3(uv.x * 6.2831853 - mid.x + shift, 1.5707963 - uv.y * 3.1415927 - mid.y, h);
  side = sheet > .5 ? chart.x : 0.; vec3 p = mix(sheet > .5 ? mix(chart, table, near) : table, ball, globe); t = uv; d = v; n = vec3(a, b, c); gl_Position = m * vec4(p, 1.);
}`;
const FRAG = `#version 300 es
precision highp float; precision highp int; in vec2 t; in vec3 d; in vec3 n; in float side; uniform sampler2D pic, old, fine; uniform vec4 rect; uniform float blend, sharp, alpha, near, globe, sheet, hole; uniform vec3 hE, hN, hC, eye; uniform vec2 hs; uniform highp usampler2D lot; uniform sampler2D tint, calm, mild; uniform highp sampler3D rough; uniform float realm, cells, soft; uniform vec2 plan; out vec4 o;
float rim(vec2 q, float w) { vec2 e = min(q, 1. - q); return smoothstep(0., w, min(e.x, e.y)); }
/* Noise from a small block of random numbers. The chip mixes them in 256 steps, which shows very close up: there it is done by hand */
vec2 drift(vec3 p) {
  vec3 i = floor(p), f = p - i, w = f * f * (3. - 2. * f); if (cells > .004) return textureLod(rough, (i + w + .5) / 64., 0.).xy * 2. - 1.;
  vec2 s = vec2(0.); for (int k = 0; k < 8; k++) { ivec3 c = ivec3(k & 1, (k >> 1) & 1, k >> 2); vec3 g = mix(1. - w, w, vec3(c)); s += texelFetch(rough, (ivec3(i) + c) & 63, 0).xy * g.x * g.y * g.z; } return s * 2. - 1.;
}
uvec2 at(ivec2 c) { return texelFetch(lot, ivec2((c.x + int(plan.x)) % int(plan.x), clamp(c.y, 0, int(plan.y) - 1)), 0).rg; }
vec4 even(vec2 g) { /* the softened colors, without the corners that plain mixing leaves */
  vec2 p = g - .5, i = floor(p), f = p - i, a = f * f * f / 6., b = (1. - f) * (1. - f) * (1. - f) / 6., e = 2. / 3. - .5 * (1. - f) * (1. - f) * (1. + f), u = 1. - a - b - e, lo = b + u, hi = e + a; u = lo - b; vec2 x = i - .5 + u / lo, y = i + 1.5 + a / hi; x /= plan; y /= plan;
  return lo.y * (lo.x * textureLod(mild, x, 0.) + hi.x * textureLod(mild, vec2(y.x, x.y), 0.)) + hi.y * (lo.x * textureLod(mild, vec2(x.x, y.y), 0.) + hi.x * textureLod(mild, y, 0.));
}
/* Whose land it is. Provinces are cells of 39 km. Where all cells around have one owner (calm) that is the answer. Elsewhere each place asks the four around it, a little shifted by noise: that makes borders that wind at any distance */
vec3 nation(vec3 k, float land) {
  if (land <= 0.) return k; vec3 q = normalize(d); float lon = atan(q.z, q.x) / 6.2831853; vec2 v = vec2(lon < 0. ? lon + 1. : lon, .5 - asin(clamp(q.y, -1., 1.)) / 3.1415927) * plan; vec4 s = texelFetch(calm, ivec2(min(v, plan - 1.)), 0), t = s; float l = .5 + .9 * dot(k, vec3(.35, .5, .15));
  if (soft > .5) { t = even(v); t = vec4(t.rgb / max(t.a, .004), smoothstep(.01, .08, t.a)); } if (s.a < .25 || s.a > .75) return mix(k, t.rgb * l, land * t.a * .62);
  vec2 j = drift(q * 95.) * .6 + drift(q * 240.) * .2 * (1. - smoothstep(.15, .5, cells)); if (cells < .35) j += drift(q * 620.) * .1; if (cells < .12) j += drift(q * 1700.) * .045; if (cells < .04) j += drift(q * 5000.) * .022;
  vec2 p = v + vec2(j.x / max(sqrt(max(1e-4, 1. - q.y * q.y)), .12), j.y) - .5, f = p - floor(p); ivec2 i = ivec2(floor(p)); f = f * f * (3. - 2. * f);
  uvec2 a[4] = uvec2[4](at(i), at(i + ivec2(1, 0)), at(i + ivec2(0, 1)), at(i + 1)); float w[4] = float[4]((1. - f.x) * (1. - f.y), f.x * (1. - f.y), (1. - f.x) * f.y, f.x * f.y), top = 0., second = 0., big = 0.; uint own = 65535u, mine = 65535u;
  for (int n = 0; n < 4; n++) if (a[n].y == 65535u) w[n] *= .02; for (int n = 0; n < 4; n++) { float s = 0.; bool first = true; for (int m = 0; m < 4; m++) if (a[m].x == a[n].x) { s += w[m]; if (m < n) first = false; } if (!first) continue; if (s > top) { second = top; top = s; own = a[n].x; } else if (s > second) second = s; }
  for (int n = 0; n < 4; n++) if (a[n].x == own && w[n] > big) { big = w[n]; mine = a[n].y; } if (soft < .5) { if (mine == 65535u) return k; t = texelFetch(tint, ivec2(mine & 255u, mine >> 8u), 0); } if (t.a == 0.) return k;
  float edge = 1. - smoothstep(1.1, 2.4, (top - second) / (top + second) / max(cells, .004) / 1.5), near2 = soft > .5 ? 0. : 1. - smoothstep(0., .5, top - second); k = mix(k, t.rgb * l, land * t.a * (.62 + .22 * near2)); return mix(k, t.rgb * .3, edge * land * (soft > .5 ? .5 : .85) * step(.02, second));
}
void main() {
  if (sheet > .5 && globe < 1. && (near > 0. || globe > 0.) && abs(side) > 3.1425) discard; if (globe < .5 && near > .5 && n.z < -.2) discard;
  if (hole > .5) { float a = dot(d, hE), b = dot(d, hN), c = dot(d, hC), s = length(vec2(a, b)); if (c > 0.) { vec2 q = abs(vec2(a, b) * (s < 1e-5 ? 1. : atan(s, c) / s)) / hs; if (max(q.x, q.y) < .85) discard; } }
  vec4 k4 = texture(pic, t); if (blend < 1.) k4 = mix(texture(old, t), k4, blend); if (sharp > 0.) { vec2 q = (t - rect.xy) / (rect.zw - rect.xy); k4 = mix(k4, texture(fine, clamp(q, 0., 1.)), sharp * rim(q, .02)); } vec3 k = k4.rgb; if (realm > 0.) k = mix(k, nation(k, smoothstep(.988, .9995, k4.a)), realm);
  if (globe > 0.) { vec3 to = normalize(eye - vec3(n.xy, n.z - 1.)); float l = clamp(dot(normalize(n), to), 0., 1.), e = pow(1. - l, 2.6); k = mix(k, mix(k * (.72 + .28 * l), vec3(.5, .7, .95), e * .75), globe); }
  o = vec4(k, sheet > .5 ? 1. : alpha * rim(t, .07));
}`;
/* What the map of nations needs for each cell, worked out once whenever the year changes, so that a picture of the map only has to look it up.
   lot: group and province. row, calm: whether all land close by has one owner and color (in two steps, along the rows and across), then that color; half clear where a border may be. haze: the colors, softened along the rows and across */
const CELL = (out, body) => `#version 300 es
precision highp float; precision highp int; uniform highp usampler2D who, group, lot, row; uniform sampler2D tint, first; uniform float soft; uniform vec2 plan; out ${out} o;
vec4 ink(uint p) { return texelFetch(tint, ivec2(p & 255u, p >> 8u), 0); } float thin(float y) { return max(.12, cos((abs(y + .5 - plan.y * .5) + 2.) / plan.y * 3.1415927)); } int around(int x) { int w = int(plan.x); return (x + w) % w; }
bool other(uvec2 a, uvec2 b) { return a.x != b.x || (soft < .5 && a.y != b.y && ink(a.y) != ink(b.y)); } uvec2 both(uvec2 a, uvec2 b) { return b.y == 65535u ? a : a.y == 65535u ? b : a.y == 65534u || b.y == 65534u || other(a, b) ? uvec2(0u, 65534u) : a; }
void main() { ivec2 c = ivec2(gl_FragCoord.xy); ${body} }`;
const CELLS = {
  lot: CELL('uvec4', 'uint p = texelFetch(who, c, 0).r; o = uvec4(p == 65535u ? p : texelFetch(group, ivec2(p & 255u, p >> 8u), 0).r, p, 0u, 0u);'),
  row: CELL('uvec4', 'int r = int(ceil(.97 / thin(float(c.y)) + .5)); uvec2 a = uvec2(65535u); for (int x = -r; x <= r; x++) { a = both(a, texelFetch(lot, ivec2(around(c.x + x), c.y), 0).rg); if (a.y == 65534u) break; } o = uvec4(a, 0u, 0u);'),
  calm: CELL('vec4', 'uvec2 a = uvec2(65535u); for (int y = -2; y <= 2; y++) { int q = c.y + y; if (q >= 0 && q < int(plan.y)) a = both(a, texelFetch(row, ivec2(c.x, q), 0).rg); } o = a.y == 65535u ? vec4(0.) : a.y == 65534u ? vec4(0., 0., 0., .5) : ink(a.y);'),
  haze: CELL('vec4', 'float k = thin(float(c.y)), all = 0.; int r = int(ceil(3. / k)); o = vec4(0.); for (int x = -r; x <= r; x++) { uint p = texelFetch(lot, ivec2(around(c.x + x), c.y), 0).g; float e = float(x) * k, w = exp(-e * e / 3.4); all += w; if (p != 65535u) { vec4 i = ink(p); o += vec4(i.rgb * i.a, i.a) * w; } } o /= all;'),
  mild: CELL('vec4', 'float all = 0.; o = vec4(0.); for (int y = -3; y <= 3; y++) { int q = c.y + y; if (q < 0 || q >= int(plan.y)) continue; float w = exp(-float(y * y) / 3.4); all += w; o += texelFetch(first, ivec2(c.x, q), 0) * w; } o /= all;'),
};
const SKYV = `#version 300 es
in vec2 p; uniform float off; out vec2 q; void main() { q = p - vec2(off, 0.); gl_Position = vec4(p, .99999, 1.); }`;
const SKYF = `#version 300 es
precision highp float; in vec2 q; uniform mat3 look; uniform vec2 lens; uniform vec3 eye; uniform float globe; out vec4 o;
float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main() {
  vec3 r = normalize(look * vec3(q * lens, -1.)), c = vec3(0., 0., -1.) - eye; float along = max(dot(c, r), 0.), b = length(c - r * along); vec3 k = mix(vec3(.02, .03, .06), vec3(.05, .07, .12), q.y * .5 + .5);
  vec2 g = gl_FragCoord.xy / 3., i = floor(g); float s = h(i); if (s > .9985) k += vec3(.8) * (s - .9985) / .0015 * smoothstep(.6, .0, length(fract(g) - .5)); k += vec3(.32, .55, .95) * exp(-max(b - 1., 0.) * 26.) * .75;
  o = vec4(mix(vec3(.047, .13, .27), k, globe), 1.);
}`;

// Streams: short ribbons that drift with the water or the wind, always a pixel or two wide
const FLOWV = `#version 300 es
precision highp float; in vec2 corner; in vec3 a, b; in vec2 la, lb; in vec4 ink; uniform vec3 E, N, C; uniform vec2 mid, pix; uniform float near, globe, shift, lift, wide; uniform mat4 m; out vec4 c; out float edge;
vec4 put(vec3 v, vec2 l) { float x = dot(v, E), y = dot(v, N), z = dot(v, C), s = length(vec2(x, y)), k = s < 1e-5 ? 1. : atan(s, z) / s; vec3 ball = vec3(x, y, z - 1.) + vec3(x, y, z) * lift, table = vec3(x * k, y * k, lift), chart = vec3(l.x - mid.x + shift, l.y - mid.y, lift); return m * vec4(mix(mix(chart, table, near), ball, globe), 1.); }
void main() { vec4 p = put(a, la), q = put(b, lb); vec2 d = (q.xy / q.w - p.xy / p.w) * pix; float l = length(d); d = l < 1e-4 ? vec2(1., 0.) : d / l; vec4 o = corner.x < .5 ? p : q; o.xy += vec2(-d.y, d.x) * corner.y * wide / pix * o.w; gl_Position = o; c = ink; if (corner.x < .5) c.a *= .86; if (globe < 1. && near > 0. && abs(la.x - mid.x + shift) > 3.1416) c.a = 0.; if (globe < .5 && dot(a, C) < 0.) c.a = 0.; edge = corner.y; }`;
const FLOWF = `#version 300 es
precision highp float; in vec4 c; in float edge; out vec4 o; void main() { o = vec4(c.rgb, c.a * (1. - smoothstep(.55, 1., abs(edge)))); }`;
const FLOCK = 2200, TAIL = 14;

const R = 6371, FOV = Math.tan(Math.PI / 12), RAD = Math.PI / 180;
const mul = (a, b) => { const o = new Float32Array(16); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) for (let k = 0; k < 4; k++) o[j * 4 + i] += a[k * 4 + i] * b[j * 4 + k]; return o; };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const axes = (lat, lon) => { const sa = Math.sin(lat), ca = Math.cos(lat), so = Math.sin(lon), co = Math.cos(lon); return { E: [-so, 0, co], N: [-sa * co, ca, -sa * so], C: [ca * co, sa, ca * so] }; };
const wrap = (x) => x - 2 * Math.PI * Math.floor((x + Math.PI) / (2 * Math.PI));

// null when the browser has no WebGL 2. moved: called whenever the view has changed
export function mountView(canvas, moved) {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' }); if (!gl) return null;
  const start = (a, b) => { const p = gl.createProgram(), l = [[gl.VERTEX_SHADER, a], [gl.FRAGMENT_SHADER, b]].map(([type, text]) => { const s = gl.createShader(type); gl.shaderSource(s, text); gl.compileShader(s); gl.attachShader(p, s); return s; }); gl.linkProgram(p); return { p, l }; }; // the browser goes on with it beside the page
  const ready = ({ p, l }) => { if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(l.map((s) => gl.getShaderInfoLog(s)).join(' ') || gl.getProgramInfoLog(p)); const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); for (let i = 0; i < n; i++) { const { name } = gl.getActiveUniform(p, i); u[name] = gl.getUniformLocation(p, name); } return { p, u }; };
  const begun = [[VERT, FRAG], [SKYV, SKYF], [FLOWV, FLOWF]].map((q) => start(...q)), cells = {}, baking = Object.fromEntries(Object.entries(CELLS).map(([k, f]) => [k, start(SKYV, f)]));
  const [ground, sky, brook] = begun.map(ready), aniso = gl.getExtension('EXT_texture_filter_anisotropic'), quad = gl.createVertexArray(), qb = gl.createBuffer(), calm = matchMedia('(prefers-reduced-motion: reduce)');
  gl.bindVertexArray(quad); gl.bindBuffer(gl.ARRAY_BUFFER, qb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); const ql = gl.getAttribLocation(sky.p, 'p'); gl.enableVertexAttribArray(ql); gl.vertexAttribPointer(ql, 2, gl.FLOAT, false, 0, 0);
  const cam = { lat: 0.25, lon: 0, span: 2, tilt: 0, turn: 0, globe: 1, tall: 3, rise: 1, off: 0 }, go = { off: 0, globe: 1, tilt: 0, span: null, at: null }, tiles = new Map(); // tiles: everything the page got, by key
  let W = 1, H = 1, ratio = 1, asked = false, last = 0, chain = [], face = null;

  /* ---------- pictures and shapes ---------- */

  const texture = (pic, soft = true) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, pic); filter(soft); return t; };
  const filter = (soft) => { if (soft) gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, soft ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR); for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE); };
  const blank = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, blank); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([12, 33, 69, 255])); filter(false);
  const keen = [0, 1].map((on) => { const q = gl.createSampler(); gl.samplerParameteri(q, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.samplerParameteri(q, gl.TEXTURE_MAG_FILTER, gl.LINEAR); for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.samplerParameteri(q, p, gl.CLAMP_TO_EDGE); if (aniso && on) gl.samplerParameterf(q, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8); return q; }); // how pictures are read: straight from above, or at an angle
  const indexes = new Map();
  function index(w, h, by) { const k = `${w}/${h}/${by}`; if (indexes.has(k)) return indexes.get(k); const a = new Uint32Array((w / by) * (h / by) * 6), e = (w + 1) * by; let q = 0; for (let y = 0; y < h; y += by) for (let x = 0; x < w; x += by) { const i = y * (w + 1) + x; a[q++] = i; a[q++] = i + e; a[q++] = i + by; a[q++] = i + by; a[q++] = i + e; a[q++] = i + e + by; } /* by: only every so many points, where nobody can tell */ const b = gl.createBuffer(); gl.bindVertexArray(null); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, a, gl.STATIC_DRAW); const o = { b, n: a.length }; indexes.set(k, o); return o; }
  function shape(T, high) {
    const [w, h] = T.kind === 'planet' ? [512, 256] : [256, 160], f = frame({ kind: T.kind, lat: T.lat, lon: T.lon, width: T.width, g: { w: T.w, h: T.h } }), a = new Float32Array((w + 1) * (h + 1) * 6), v = [0, 0, 0]; let q = 0;
    for (let y = 0, i = 0; y <= h; y++) for (let x = 0; x <= w; x++, i++) { f.vec((x / w) * T.w - 0.5, (y / h) * T.h - 0.5, v); a[q++] = v[0]; a[q++] = v[1]; a[q++] = v[2]; a[q++] = x / w; a[q++] = y / h; a[q++] = high ? high[i] / 1000 / R : 0; }
    if (!T.mesh) { T.mesh = { vao: gl.createVertexArray(), b: gl.createBuffer(), w, h }; gl.bindVertexArray(T.mesh.vao); gl.bindBuffer(gl.ARRAY_BUFFER, T.mesh.b); for (const [name, size, off] of [['v', 3, 0], ['uv', 2, 12], ['high', 1, 20]]) { const l = gl.getAttribLocation(ground.p, name); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, size, gl.FLOAT, false, 24, off); } gl.bindVertexArray(null); }
    gl.bindBuffer(gl.ARRAY_BUFFER, T.mesh.b); gl.bufferData(gl.ARRAY_BUFFER, a, gl.STATIC_DRAW);
  }
  const mesh = (T, by) => { const { w, h, vao } = T.mesh, ix = index(w, h, by); gl.bindVertexArray(vao); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ix.b); return ix.n; };
  const drop = (T) => { for (const k of ['pic', 'old', 'fine']) if (T[k] && T[k] !== blank) gl.deleteTexture(T[k]); if (T.mesh) { gl.deleteBuffer(T.mesh.b); gl.deleteVertexArray(T.mesh.vao); } tiles.delete(T.key); };
  const noSharp = (T) => { if (T.fine) gl.deleteTexture(T.fine); T.fine = null; T.sharp = 0; };
  function dress(T, pic, soft = true) { if (T.old && T.old !== T.pic) gl.deleteTexture(T.old); T.old = T.pic; T.pic = texture(pic, soft); T.blend = T.old && !calm.matches ? 0 : 1; pic.close?.(); }
  const globeOf = () => { let T = tiles.get('planet'); if (!T) { T = { key: 'planet', kind: 'planet', level: 0, w: 1024, h: 512, alpha: 1, sharp: 0 }; tiles.set('planet', T); shape(T, null); } return T; };

  /* ---------- the camera ---------- */

  const aspect = () => W / H;
  const widest = (globe) => (globe ? 1.72 / Math.min(1, aspect() * 0.92) : Math.min(Math.PI * 1.04, Math.max((2 * Math.PI) / aspect(), 1.2)));
  const seen = () => { const more = 1 + Math.sin(cam.tilt) * 0.5, h = cam.span * R; return [h * aspect() * more, h * more]; };
  const near = () => { const [w, h] = seen(); return 1 - smooth(8000, 13_000, Math.max(w, h * 1.6)); }; // far out the map is a chart of the whole world; close up its shapes are true
  function matrices() {
    const tilt = cam.tilt * mix(1, 1 - smooth(0.7, 1.7, cam.span), cam.globe), D = cam.span / 2 / FOV, st = Math.sin(tilt), ct = Math.cos(tilt), s = Math.sin(cam.turn), c = Math.cos(cam.turn);
    const Z = [st * s, -st * c, ct], X = [c, s, 0], Y = [Z[1] * X[2] - Z[2] * X[1], Z[2] * X[0] - Z[0] * X[2], Z[0] * X[1] - Z[1] * X[0]], eye = Z.map((q) => q * D), n = D * 0.05, f = D * 14 + 3;
    const V = [X[0], Y[0], Z[0], 0, X[1], Y[1], Z[1], 0, X[2], Y[2], Z[2], 0, -dot(X, eye), -dot(Y, eye), -dot(Z, eye), 1], Pm = [1 / FOV / aspect(), 0, 0, 0, 0, 1 / FOV, 0, 0, -cam.off, 0, (f + n) / (n - f), -1, 0, 0, (2 * f * n) / (n - f), 0];
    return { m: mul(Pm, V), eye, X, Y, Z, D };
  }
  const leant = () => cam.tilt > 1e-3; // from straight above heights can't be seen, except at the rim of the globe
  const relief = () => cam.tall * cam.rise * Math.max(smooth(0, 0.12, cam.tilt), cam.globe * smooth(0.5, 1, cam.span)) * clamp((cam.span * R) / 900, 1, 22) ** 0.62;
  function ray(x, y) { const { eye, X, Y, Z } = matrices(), a = ((x / canvas.clientWidth) * 2 - 1 - cam.off) * FOV * aspect(), b = (1 - (y / canvas.clientHeight) * 2) * FOV, r = [0, 1, 2].map((i) => X[i] * a + Y[i] * b - Z[i]), l = Math.hypot(...r); return { eye, r: r.map((q) => q / l) }; }
  // The direction of the place under a point of the window, or null
  function pick(x, y) {
    const { eye, r } = ray(x, y), { E, N, C } = axes(cam.lat, cam.lon), lift = (o) => [0, 1, 2].map((i) => o[0] * E[i] + o[1] * N[i] + o[2] * C[i]);
    const at = (h) => {
      if (cam.globe > 0.5) { const c = [eye[0], eye[1], eye[2] + 1], b = dot(c, r), q = b * b - dot(c, c) + (1 + h) ** 2; if (q < 0) return null; const t = -b - Math.sqrt(q); if (t < 0) return null; const o = [0, 1, 2].map((i) => (c[i] + r[i] * t) / (1 + h)); return lift(o); }
      if (r[2] > -1e-3) return null; const t = (h - eye[2]) / r[2], px = eye[0] + r[0] * t, py = eye[1] + r[1] * t, k = near(), q = Math.hypot(px, py), out = [0, 0, 0]; let v1 = null, v2 = null;
      if (k > 0 && q < 2) { const s = q < 1e-9 ? 1 : Math.sin(q) / q; v1 = lift([px * s, py * s, Math.cos(q)]); } if (k < 1) { const la = cam.lat + py, lo = cam.lon + px; if (Math.abs(la) < Math.PI / 2) v2 = axes(la, lo).C; } if (!v1 || !v2) return k >= 1 ? v1 : k <= 0 ? v2 : v1 || v2; for (let i = 0; i < 3; i++) out[i] = mix(v2[i], v1[i], k); const l = Math.hypot(...out); return out.map((o) => o / l);
    };
    let v = at(0); if (v && cam.tilt > 0.05) for (let i = 0; i < 3; i++) { const p = probe(v); if (!p) break; v = at((Math.max(0, p.z) / 1000 / R) * relief()) || v; } return v;
  }
  function probe(v) { // what is there, from the finest window that has it
    let best = null; for (const T of tiles.values()) if (T.z && T.alpha > 0.5 && (!best || T.level > best.level)) { const p = (T.frame || (T.frame = frame({ kind: T.kind, lat: T.lat, lon: T.lon, width: T.width, g: { w: T.w, h: T.h } }))).at(v[0], v[1], v[2], [0, 0, 0]); if (p[2] > 0 && p[0] > -0.5 && p[1] > -0.5 && p[0] < T.w - 0.5 && p[1] < T.h - 0.5 && (T.kind === 'planet' || chain.some((c) => c.key === T.key))) { best = T; T.hit = clamp(Math.round(p[1]), 0, T.h - 1) * T.w + clamp(Math.round(p[0]), 0, T.w - 1); } }
    if (!best) return null; const i = best.hit; return { key: best.key, level: best.level, z: best.z[i], bio: best.bio[i], rock: best.rock[i], kop: best.kop[i], temp: best.temp[i], rain: best.rain[i], soil: best.soil?.[i], wood: best.wood?.[i], salt: best.salt?.[i], tide: best.tide?.[i], neap: best.neap?.[i], shore: best.shore?.[i], dry: best.dry?.[i] };
  }
  const pin = () => { const m = widest(cam.globe > 0.5); cam.span = clamp(cam.span, 45 / R, m); const out = cam.globe > 0.5 ? 1.55 : clamp(Math.PI / 2 - (cam.span / 2) * (1 - near()), 0, 1.55); cam.lat = clamp(cam.lat, -out, out); cam.lon = wrap(cam.lon); };
  const angles = (v) => [Math.asin(clamp(v[1], -1, 1)), Math.atan2(v[2], v[0])];
  function follow(from, x, y) { face = null; if (go.fly) { go.fly = false; go.at = go.span = null; } for (let i = 0; i < 2; i++) { const to = pick(x, y); if (!to) return false; const a = angles(from), b = angles(to); cam.lat += a[0] - b[0]; cam.lon += wrap(a[1] - b[1]); pin(); } return true; } // puts a place back under the pointer
  function zoom(by, x = canvas.clientWidth * (0.5 + cam.off / 2), y = canvas.clientHeight / 2) { const p = pick(x, y); cam.span *= by; go.span = null; pin(); if (p && by < 1) follow(p, x, y); else if (p && cam.span < widest(cam.globe > 0.5) * 0.98) follow(p, x, y); ask(); moved(); }

  /* ---------- signs ---------- */

  // Round signs on a canvas of their own, above the world. Where they would cover one another the larger find stays; the others come out closer up
  let signs = null, shown = []; const over = canvas.parentElement.appendChild(document.createElement('canvas')), pen = over.getContext('2d'); over.style.cssText = 'width:100%;height:100%;pointer-events:none';
  function post(c, m, E, N, C, eye, k) {
    shown = []; if (over.width !== W || over.height !== H) { over.width = W; over.height = H; } else if (c === pen) c.clearRect(0, 0, W, H); if ((!signs && !past) || !tiles.get('planet')?.z) return;
    const grid = new Map(), gap = 25 * ratio, t = relief(), far = cam.span > 1.2, high = cam.tilt > 0.05, place = (v) => {
      const x = dot(v, E), y = dot(v, N), z = dot(v, C); if (cam.globe > 0.5 ? (x - 0) * eye[0] + y * eye[1] + z * (eye[2] + 1) < 1.02 : k > 0 && z < 0) return null;
      let lift = 0; if (high) { const p = probe(v); lift = p ? (Math.max(0, p.z) / 1000 / R) * t : 0; }
      const q = Math.hypot(x, y), a = q < 1e-6 ? 1 : Math.atan2(q, z) / q, dl = wrap(Math.atan2(v[2], v[0]) - cam.lon), la = Math.asin(clamp(v[1], -1, 1)) - cam.lat, ball = [x * (1 + lift), y * (1 + lift), z * (1 + lift) - 1], flat = [mix(dl, x * a, k), mix(la, y * a, k), lift], o = [0, 1, 2].map((i) => mix(flat[i], ball[i], cam.globe));
      const w = m[3] * o[0] + m[7] * o[1] + m[11] * o[2] + m[15]; if (w <= 0) return null; const X = ((m[0] * o[0] + m[4] * o[1] + m[8] * o[2] + m[12]) / w * 0.5 + 0.5) * W, Y = (0.5 - (m[1] * o[0] + m[5] * o[1] + m[9] * o[2] + m[13]) / w * 0.5) * H; return X < -20 || Y < -20 || X > W + 20 || Y > H + 20 ? null : [X, Y, cam.globe > 0.5 ? z : 1]; }; names(c, place, (cam.span * R) / H, ratio, W); if (!signs) return; c.textAlign = 'center'; c.textBaseline = 'middle';
    for (const d of signs) {
      const o = place(d.at); if (!o) continue; const [X, Y] = o;
      const r = (far ? 7 + 5 * d.size : 8.5 + 5.5 * d.size) * ratio, gx = Math.floor(X / gap), gy = Math.floor(Y / gap); let free = true; for (let b = -1; b <= 1 && free; b++) for (let e = -1; e <= 1 && free; e++) for (const s of grid.get((gx + e) * 4096 + gy + b) || []) if (Math.hypot(s[0] - X, s[1] - Y) < r + s[2] + ratio) { free = false; break; } if (!free) continue;
      const key = gx * 4096 + gy; if (!grid.has(key)) grid.set(key, []); grid.get(key).push([X, Y, r]); shown.push([X / ratio, Y / ratio, r / ratio, d]);
      c.beginPath(); c.arc(X, Y, r, 0, 7); c.fillStyle = d.color; c.fill(); c.lineWidth = 1.4 * ratio; c.strokeStyle = d.dark ? '#3a2a1c' : '#fff'; c.stroke(); c.fillStyle = d.dark ? '#3a2a1c' : '#fff'; c.font = `bold ${r * (d.mark.length > 1 ? 0.95 : 1.15)}px Georgia, serif`; c.fillText(d.mark, X, Y + r * 0.06);
    }
  }

  /* ---------- peoples ---------- */

  // land: {who, w, h, n}: the provinces. dress: a color and a group for each; borders run between groups. marks: {names: [{at, text, short, km}], towns: [{at, name, size (thousands), seat}]}, the largest first
  let past = null; const table = (unit, format, type, inner, w, h, data) => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, inner, w, h, 0, format, type, data); for (const [k, x] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, x); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.activeTexture(gl.TEXTURE0); return t; };
  const KINDS = { lot: gl.RG16UI, row: gl.RG16UI, calm: gl.RGBA8, haze: gl.RGBA8, mild: gl.RGBA8 }, UNITS = [['lot', 3], ['tint', 4], ['calm', 5], ['mild', 6]], board = gl.createFramebuffer(), bind = (unit, t, kind = gl.TEXTURE_2D) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(kind, t); };
  const none = { lot: table(3, gl.RG_INTEGER, gl.UNSIGNED_SHORT, gl.RG16UI, 1, 1, new Uint16Array([65535, 65535])), tint: table(4, gl.RGBA, gl.UNSIGNED_BYTE, gl.RGBA, 1, 1, new Uint8Array(4)) }; none.calm = none.mild = none.tint;
  const rough = gl.createTexture(); { const a = new Uint8Array(64 ** 3 * 2); let x = 88172645; for (let i = 0; i < a.length; i++) { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; a[i] = x >>> 24; } bind(7, rough, gl.TEXTURE_3D); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage3D(gl.TEXTURE_3D, 0, gl.RG8, 64, 64, 64, 0, gl.RG, gl.UNSIGNED_BYTE, a); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_3D, p, gl.LINEAR); for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(gl.TEXTURE_3D, p, gl.REPEAT); gl.activeTexture(gl.TEXTURE0); }
  function bake() { // group and tint are new: work out the tables for the map, see CELLS
    const { w, h } = past; gl.bindFramebuffer(gl.FRAMEBUFFER, board); gl.viewport(0, 0, w, h); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.bindVertexArray(quad);
    for (const name of past.soft ? ['lot', 'row', 'calm', 'haze', 'mild'] : ['lot', 'row', 'calm']) {
      const { p, u } = (cells[name] ||= ready(baking[name])); if (!past[name]) { const t = (past[name] = gl.createTexture()), f = name === 'mild' ? gl.LINEAR : gl.NEAREST; bind(3, t); gl.texStorage2D(gl.TEXTURE_2D, 1, KINDS[name], w, h); for (const [k, x] of [[gl.TEXTURE_MIN_FILTER, f], [gl.TEXTURE_MAG_FILTER, f], [gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, x); }
      gl.useProgram(p); let unit = 3; for (const [k, from] of [['who', 'who'], ['group', 'group'], ['tint', 'tint'], ['lot', 'lot'], ['row', 'row'], ['first', 'haze']]) if (u[k]) { bind(unit, past[from]); gl.uniform1i(u[k], unit++); } gl.uniform2f(u.plan, w, h); gl.uniform1f(u.soft, past.soft ? 1 : 0); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, past[name], 0); gl.drawArrays(gl.TRIANGLES, 0, 3);
    } gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindVertexArray(null); gl.activeTexture(gl.TEXTURE0);
  }
  function clothe(cells) { const u = ground.u, on = past?.tint && tiles.get('planet')?.z; for (const [k, i] of UNITS) { bind(i, (on && past[k]) || none[k]); gl.uniform1i(u[k], i); } bind(7, rough, gl.TEXTURE_3D); gl.uniform1i(u.rough, 7); gl.activeTexture(gl.TEXTURE0); gl.uniform1f(u.realm, on ? past.show : 0); gl.uniform1f(u.soft, on && past.soft ? 1 : 0); gl.uniform1f(u.cells, cells); gl.uniform2f(u.plan, past?.w || 1, past?.h || 1); }
  // Roads, the ways of armies and the great flows of trade. roads: [Float32Array of directions], camps: [{ line: [directions], color, won }], trade: [{ line, w }]
  function lines(c, place, km, u, wide) {
    const m = past.marks, draw = (list, soft = false, step = 1) => { let pen = false, last = null; c.beginPath(); for (let i = 0; i < list.length; i += step) { const o = place(list[i]); if (!o || (pen && Math.abs(o[0] - last[0]) > wide / 2)) { pen = false; if (!o) continue; } if (!pen) c.moveTo(o[0], o[1]); else if (soft && i + step < list.length) c.quadraticCurveTo(last[0], last[1], (last[0] + o[0]) / 2, (last[1] + o[1]) / 2); else c.lineTo(o[0], o[1]); pen = true; last = o; } return last; };
    c.lineJoin = c.lineCap = 'round'; if (m.roads && km / u < 2.2) { const step = km / u > 1 ? 2 : 1; for (const [w, ink] of [[km / u < 0.8 ? 3.6 : 2.6, 'rgba(58,36,20,.72)'], [km / u < 0.8 ? 1.8 : 1.1, '#f0dcae']]) { c.lineWidth = w * u; c.strokeStyle = ink; for (const l of m.roads) { if (!l.length || (!place(l[0]) && !place(l.at(-1)))) continue; draw(step > 1 && l.length > 4 ? l.filter((_, i) => i % 2 === 0 || i === l.length - 1) : l, true); c.stroke(); } } }
    for (const t of m.trade || []) { c.lineWidth = (1 + 5 * t.w) * u; c.strokeStyle = 'rgba(24,52,84,.78)'; draw(t.line); c.stroke(); }
    for (const t of m.treks || []) { c.setLineDash([7 * u, 5 * u]); for (const [w, ink] of [[4.5, 'rgba(250,242,222,.8)'], [2.4, t.won ? '#1d6b57' : '#6b6257']]) { c.lineWidth = w * u; c.strokeStyle = ink; draw(t.line); c.stroke(); } c.setLineDash([]); const o = place(t.line.at(-1)); if (o) { c.beginPath(); c.arc(o[0], o[1], 4 * u, 0, 7); c.fillStyle = t.won ? '#1d6b57' : '#6b6257'; c.fill(); } } // peoples on the move
    for (const a of m.fights || []) { const o = place(a); if (!o || km / u > 9) continue; const s = 5 * u; c.beginPath(); c.moveTo(o[0] - s, o[1]); c.quadraticCurveTo(o[0], o[1] + s * 1.5, o[0] + s, o[1]); c.closePath(); c.moveTo(o[0], o[1]); c.lineTo(o[0], o[1] - s * 1.4); c.lineTo(o[0] + s * 0.9, o[1] - s * 0.3); c.fillStyle = '#14406b'; c.fill(); c.lineWidth = 1.3 * u; c.strokeStyle = '#fbf5e6'; c.stroke(); } // battles at sea
    if (m.camps && km / u < 9) for (const a of m.camps) { if (a.km / km < 26 * u) continue; const o = place(a.line.at(-1)), b = place(a.line.at(-2)); if (!o || !b) continue; for (const [w, ink] of [[5, 'rgba(250,242,222,.85)'], [2.6, a.color]]) { c.lineWidth = w * u; c.strokeStyle = ink; draw(a.line); c.stroke(); } const g = Math.atan2(o[1] - b[1], o[0] - b[0]), s = 9 * u; c.beginPath(); if (a.won) { c.moveTo(o[0] + s * Math.cos(g), o[1] + s * Math.sin(g)); for (const d of [2.5, -2.5]) c.lineTo(o[0] + s * Math.cos(g + d), o[1] + s * Math.sin(g + d)); c.closePath(); c.fillStyle = a.color; c.fill(); c.lineWidth = 1.2 * u; c.strokeStyle = 'rgba(250,242,222,.9)'; c.stroke(); } else { const x = 5 * u; c.moveTo(o[0] - x, o[1] - x); c.lineTo(o[0] + x, o[1] + x); c.moveTo(o[0] + x, o[1] - x); c.lineTo(o[0] - x, o[1] + x); c.lineWidth = 3 * u; c.strokeStyle = a.color; c.stroke(); } }
  }
  // place: where a direction lies on the canvas, or null. km: of a pixel, u: pixels of the canvas for one of the page. Names that would cover others are left out
  const widths = new Map(), widthOf = (c, text, kind, s) => { const k = kind + text; let w = widths.get(k); if (w === undefined) { const f = c.font; c.font = `${kind}100px Georgia, serif`; w = c.measureText(text).width / 100; c.font = f; if (widths.size > 20_000) widths.clear(); widths.set(k, w); } return w * s; }; // measuring text is slow, and it is the same in every picture
  function names(c, place, km, u, wide) {
    if (!past?.tint || !past.marks || !past.show) return; const taken = [], fits = (x, y, a, b) => { for (const t of taken) if (Math.abs(t[0] - x) < t[2] + a && Math.abs(t[1] - y) < t[3] + b) return false; taken.push([x, y, a, b]); return true; }, ink = (text, x, y, wideLine) => { c.lineWidth = wideLine; c.strokeStyle = 'rgba(250,242,222,.86)'; c.strokeText(text, x, y); c.fillStyle = '#2a1a10'; c.fillText(text, x, y); };
    lines(c, place, km, u, wide); c.lineCap = 'butt'; c.lineJoin = 'round'; c.textAlign = 'center'; c.textBaseline = 'middle';
    for (const n of past.marks.names) { const room = (n.km / km) * 0.95; if (room < 34 * u) break; const o = place(n.at); if (!o || o[2] < 0.5) continue; for (const text of [n.text, n.short]) { const s = Math.min(27 * u, (room / text.length) * 1.75); if (s < 10.5 * u && text !== n.short) continue; if (s < 9.5 * u) break; c.font = `italic bold ${s}px Georgia, serif`; const half = widthOf(c, text, 'italic bold ', s) / 2; if (fits(o[0], o[1], half + 3 * u, s * 0.6)) { ink(text, o[0], o[1], 3.2 * u); break; } } }
    if (past.marks.places) { let n = 0; for (const q of past.marks.places) { if (n > 220) break; const o = place(q.at); if (!o || o[0] < -40 || o[0] > wide + 40) continue; const s = (q.full ? 5.4 : 4.2) * u; if (!fits(o[0], o[1], s + u, s + u)) continue; n++; c.beginPath(); c.moveTo(o[0], o[1] - s); c.lineTo(o[0] + s, o[1]); c.lineTo(o[0], o[1] + s); c.lineTo(o[0] - s, o[1]); c.closePath(); c.fillStyle = q.color; c.fill(); c.lineWidth = (q.full ? 2 : 1.2) * u; c.strokeStyle = q.full ? '#ffd9a8' : '#fbf5e6'; c.stroke(); if (km / u > (q.size > 3.5 ? 5 : 2.2)) continue; c.font = `italic ${11.5 * u}px Georgia, serif`; const half = widthOf(c, q.name, 'italic ', 11.5 * u) / 2; for (const [x, y] of [[o[0] + s + half + 3 * u, o[1]], [o[0], o[1] + s + 8 * u], [o[0] - s - half - 3 * u, o[1]]]) if (fits(x, y, half, 6 * u)) { ink(q.name, x, y, 2.6 * u); break; } } }
    const least = km / u > 7 ? 1e9 : km / u > 3.5 ? 45 : km / u > 1.6 ? 14 : km / u > 0.7 ? 4 : km / u > 0.4 ? 1.2 : 0.2; let left = 160; for (const t of past.marks.towns) {
      if (t.size < least && !(t.seat && km / u < 7.5)) { if (km / u < 7.5 && t.size > 0.2) continue; break; } if (!left) break; const o = place(t.at); if (!o || o[0] < -40 || o[0] > wide + 40) continue; const r = (t.seat ? 4.2 : t.size > 60 ? 3.8 : t.size > 12 ? 3 : 2.2) * u, s = (t.size > 60 || t.seat ? 13 : 11.5) * u; if (!fits(o[0], o[1], r + u, r + u)) continue; left--;
      c.beginPath(); if (t.seat) c.rect(o[0] - r, o[1] - r, 2 * r, 2 * r); else c.arc(o[0], o[1], r, 0, 7); c.fillStyle = t.seat ? '#7a1712' : '#fbf5e6'; c.fill(); c.lineWidth = 1.3 * u; c.strokeStyle = t.seat ? '#fbf5e6' : '#2a1a10'; c.stroke(); if (!t.name) continue;
      c.font = `${t.seat ? 'bold ' : ''}${s}px Georgia, serif`; const half = widthOf(c, t.name, t.seat ? 'bold ' : '', s) / 2; for (const [x, y] of [[o[0] + r + half + 3 * u, o[1]], [o[0], o[1] + r + s * 0.65], [o[0] - r - half - 3 * u, o[1]]]) if (fits(x, y, half, s * 0.5)) { ink(t.name, x, y, 2.6 * u); break; }
    }
  }
  // The whole world as a flat picture with its nations, names and towns. look: the picture from the worker
  function chart(look) {
    const w = look.width, h = look.height, u = ground.u, T = globeOf(), pic = texture(look), out = gl.createTexture(), fb = gl.createFramebuffer(); look.close(); gl.bindTexture(gl.TEXTURE_2D, out); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, out, 0);
    gl.viewport(0, 0, w, h); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.useProgram(ground.p); gl.uniformMatrix4fv(u.m, false, [1 / Math.PI, 0, 0, 0, 0, -2 / Math.PI, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1]); const A = axes(0, 0); gl.uniform3fv(u.E, A.E); gl.uniform3fv(u.N, A.N); gl.uniform3fv(u.C, A.C); gl.uniform2f(u.mid, Math.PI, 0); for (const [k, x] of [['globe', 0], ['near', 0], ['sheet', 1], ['shift', 0], ['tall', 0], ['alpha', 1], ['blend', 1], ['sharp', 0], ['hole', 0]]) gl.uniform1f(u[k], x);
    gl.uniform1i(u.pic, 0); gl.uniform1i(u.old, 1); gl.uniform1i(u.fine, 2); for (const i of [0, 1, 2]) { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, pic); } clothe(1024 / w); gl.drawElements(gl.TRIANGLES, mesh(T, 4), gl.UNSIGNED_INT, 0); gl.bindVertexArray(null);
    const data = new Uint8ClampedArray(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, data); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(fb); gl.deleteTexture(out); gl.deleteTexture(pic); const e = document.createElement('canvas'), g = e.getContext('2d'); e.width = w; e.height = h; g.putImageData(new ImageData(data, w, h), 0, 0);
    names(g, (v) => [((Math.atan2(v[2], v[0]) / (2 * Math.PI) + 1) % 1) * w, (0.5 - Math.asin(clamp(v[1], -1, 1)) / Math.PI) * h], 40_030 / w, 1.5, w); ask(); return new Promise((r) => { e.toBlob(r, 'image/png'); });
  }

  /* ---------- streams ---------- */

  let stream = null; const flock = { at: new Float32Array(FLOCK * TAIL * 5), age: new Float32Array(FLOCK), life: new Float32Array(FLOCK), len: new Uint8Array(FLOCK), tint: new Float32Array(FLOCK * 4), out: new Float32Array(FLOCK * (TAIL - 1) * 14), n: 0, vao: gl.createVertexArray(), b: gl.createBuffer() };
  { const c = gl.createBuffer(); gl.bindVertexArray(flock.vao); gl.bindBuffer(gl.ARRAY_BUFFER, c); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, -1, 1, -1, 0, 1, 0, 1, 1, -1, 1, 1]), gl.STATIC_DRAW); const l = gl.getAttribLocation(brook.p, 'corner'); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 2, gl.FLOAT, false, 0, 0); gl.bindBuffer(gl.ARRAY_BUFFER, flock.b); gl.bufferData(gl.ARRAY_BUFFER, flock.out.byteLength, gl.DYNAMIC_DRAW); for (const [name, size, off] of [['a', 3, 0], ['la', 2, 12], ['b', 3, 20], ['lb', 2, 32], ['ink', 4, 40]]) { const q = gl.getAttribLocation(brook.p, name); gl.enableVertexAttribArray(q); gl.vertexAttribPointer(q, size, gl.FLOAT, false, 56, off); gl.vertexAttribDivisor(q, 1); } gl.bindVertexArray(null); }
  const speedAt = (la, lo) => { const { w, h, u, v, warm } = stream, x = ((((lo / (2 * Math.PI)) % 1) + 1) % 1) * w - 0.5, y = clamp((0.5 - la / Math.PI) * h - 0.5, 0, h - 1.001), i = Math.floor(x), j = y | 0, f = x - i, k = y - j, a = j * w + ((i + w) % w), b = j * w + ((i + 1) % w), q = [(1 - f) * (1 - k), f * (1 - k), (1 - f) * k, f * k], t = (z) => z[a] * q[0] + z[b] * q[1] + z[a + w] * q[2] + z[b + w] * q[3]; return [t(u), t(v), warm ? t(warm) : 0]; };
  const isLand = (la, lo) => { const T = tiles.get('planet'); if (!T?.z) return false; const x = Math.floor(((((lo / (2 * Math.PI)) % 1) + 1) % 1) * T.w) % T.w, y = clamp(Math.floor((0.5 - la / Math.PI) * T.h), 0, T.h - 1); return T.z[y * T.w + x] > 0; };
  function swim(steps) { // every ribbon a little further
    const { at, age, life, len, tint } = flock, wide = Math.min(Math.PI, cam.span * Math.max(1, aspect()) * 0.62), pace = Math.min(cam.span, 2.2) * 0.0026;
    for (let s = 0; s < steps; s++) for (let i = 0; i < FLOCK; i++) {
      const o = i * TAIL * 5; let la, lo; if (age[i] >= life[i]) { // a new one, somewhere in view
        len[i] = 0; age[i] = 0; life[i] = 50 + Math.random() * 90; for (let k = 0; k < 6; k++) { if (wide > 1.4) { la = Math.asin(Math.random() * 1.96 - 0.98); lo = cam.lon + (Math.random() - 0.5) * 2 * Math.PI; } else { const q = Math.sqrt(Math.random()) * wide, t = Math.random() * 2 * Math.PI; la = clamp(cam.lat + q * Math.sin(t), -1.5, 1.5); lo = cam.lon + (q * Math.cos(t)) / Math.max(0.1, Math.cos(la)); } if (!stream.sea || !isLand(la, lo)) break; la = null; } if (la === null) { life[i] = 4; continue; }
      } else { if (!len[i]) { age[i]++; continue; } la = at[o + 4]; lo = at[o + 3]; const [u, v, warm] = speedAt(la, lo), m = Math.hypot(u, v); if (m < stream.top * 0.004) { age[i] = life[i]; continue; } const e = (pace * (0.12 + Math.min(1.2, m / stream.top) ** 0.7)) / m; la += v * e; lo += (u * e) / Math.max(0.12, Math.cos(la)); if (Math.abs(la) > 1.53 || (stream.sea && isLand(la, lo))) { age[i] = life[i]; continue; } const g = Math.min(1, m / stream.top), c = stream.ink(warm, g); tint.set(c, i * 4); }
      age[i]++; if (age[i] % 3 && len[i]) { if (len[i] > 1) { put(o, la, lo); continue; } } at.copyWithin(o + 5, o, o + (TAIL - 1) * 5); put(o, la, lo); len[i] = Math.min(TAIL, len[i] + 1);
    }
  }
  const put = (o, la, lo) => { const c = Math.cos(la), a = flock.at; a[o] = c * Math.cos(lo); a[o + 1] = Math.sin(la); a[o + 2] = c * Math.sin(lo); a[o + 3] = lo; a[o + 4] = la; };
  function brooks(m, E, N, C, k) {
    const { at, age, life, len, tint, out } = flock; let n = 0; for (let i = 0; i < FLOCK; i++) { const o = i * TAIL * 5, fade = Math.min(1, (life[i] - age[i]) / 18), t = i * 4; for (let q = 0; q < len[i] - 1; q++) { const p = o + q * 5; out.set(at.subarray(p + 5, p + 10), n); out.set(at.subarray(p, p + 5), n + 5); out[n + 10] = tint[t]; out[n + 11] = tint[t + 1]; out[n + 12] = tint[t + 2]; out[n + 13] = tint[t + 3] * fade * (1 - q / TAIL); n += 14; } } if (!n) return;
    const u = brook.u; gl.useProgram(brook.p); gl.bindBuffer(gl.ARRAY_BUFFER, flock.b); gl.bufferSubData(gl.ARRAY_BUFFER, 0, out, 0, n); gl.uniformMatrix4fv(u.m, false, m); gl.uniform3fv(u.E, E); gl.uniform3fv(u.N, N); gl.uniform3fv(u.C, C); gl.uniform2f(u.mid, cam.lon, cam.lat); gl.uniform2f(u.pix, W / 2, H / 2); gl.uniform1f(u.near, k); gl.uniform1f(u.globe, cam.globe); gl.uniform1f(u.lift, 0.0012 * Math.min(1, cam.span)); gl.uniform1f(u.wide, (stream.sea ? 1.5 : 1.3) * ratio); gl.bindVertexArray(flock.vao); gl.depthMask(false); if (!stream.sea) gl.disable(gl.DEPTH_TEST);
    if (!stream.sea && cam.globe > 0) { gl.enable(gl.DEPTH_TEST); } for (const s of cam.globe < 1 ? [-2, -1, 0, 1, 2] : [0]) { gl.uniform1f(u.shift, s * 2 * Math.PI); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, n / 14); } gl.depthMask(true); gl.enable(gl.DEPTH_TEST); gl.bindVertexArray(null);
  }

  /* ---------- which windows the view needs ---------- */

  const fits = (t, w, h, v = axes(cam.lat, cam.lon).C) => { const p = frame({ kind: 'region', lat: t.lat, lon: t.lon, width: t.width, g: { w: 2, h: 2 } }).at(...v, [0, 0, 0]), dx = Math.abs(p[0] - 0.5) / 2, dy = Math.abs(p[1] - 0.5) / 2; return p[2] >= 0 && dx + (w / t.width) * 0.4 <= 0.44 && dy + (h / t.width / RATIO) * 0.4 <= 0.44; };
  // The window one will need next when zooming in further. at: the direction under the pointer, where the view is going to
  function next(at) { const t = chain.at(-1), level = (t?.level || 0) + 1; if (level >= WIDTHS.length) return null; const c = axes(cam.lat, cam.lon).C, v = at ? c.map((x, i) => x * 0.45 + at[i] * 0.55) : c, l = Math.hypot(...v) || 1, [la, lo] = angles(v.map((x) => x / l)), n = tile(level, la / RAD, ((lo / RAD) % 360 + 360) % 360), list = []; for (let q = n; q; q = above(q)) list.unshift(q); return list; }
  function needs() {
    const [w, h] = seen(); let level = 0; for (let i = 1; i < WIDTHS.length; i++) if (w <= WIDTHS[i] * 0.72 && h <= WIDTHS[i] * RATIO * 0.74) level = i; if (!level) return (chain = []);
    let t = chain.at(-1); if (t?.level !== level || !fits(t, w, h)) t = null; if (!t) for (const q of tiles.values()) if (q.level === level && q.mark && fits(q, w, h)) { t = tileOf(q.key); break; }
    if (!t) { t = tile(level, cam.lat / RAD, ((cam.lon / RAD) % 360 + 360) % 360); } const list = []; for (let c = t; c; c = above(c)) list.unshift(c); return (chain = list);
  }
  // The part of the finest picture that fills the window, and how many of its pixels a cell needs
  function close() {
    const T = tiles.get(chain.at(-1)?.key || 'planet'); if (!T?.z || T.alpha < 1) return null; const f = T.frame || (T.frame = frame({ kind: T.kind, lat: T.lat, lon: T.lon, width: T.width, g: { w: T.w, h: T.h } })), cw = canvas.clientWidth, ch = canvas.clientHeight, S = (H / (cam.span * R)) * (T.kind === 'planet' ? 39.09 : T.width / T.w); let b = null; const mid = f.at(...axes(cam.lat, cam.lon).C, [0, 0, 0]);
    for (let i = 0; i <= 8; i++) for (let j = 0; j <= 8; j++) { const v = pick((cw * i) / 8, (ch * j) / 8); if (!v) continue; const p = f.at(v[0], v[1], v[2], [0, 0, 0]); if (p[2] < 0.1) continue; if (T.kind === 'planet' && Math.abs(p[0] - mid[0]) > T.w / 2) p[0] = p[0] < mid[0] ? T.w : 0; b = b ? [Math.min(b[0], p[0]), Math.min(b[1], p[1]), Math.max(b[2], p[0]), Math.max(b[3], p[1])] : [p[0], p[1], p[0], p[1]]; }
    if (!b) return null; const box = [clamp(Math.floor(b[0]) - 2, 0, T.w), clamp(Math.floor(b[1]) - 2, 0, T.h), clamp(Math.ceil(b[2]) + 4, 0, T.w), clamp(Math.ceil(b[3]) + 4, 0, T.h)], area = (box[2] - box[0]) * (box[3] - box[1]); if (area < 16) return null;
    const s = Math.min(S, 9, Math.sqrt(3.2e6 / area), 4096 / Math.max(box[2] - box[0], box[3] - box[1])); if (s < (T.kind === 'planet' ? 1.25 : 1.6) * 1.2) return null; if (T.fine && T.rect && T.S > s * 0.8 && T.rect[0] <= box[0] + 4 && T.rect[1] <= box[1] + 4 && T.rect[2] >= box[2] - 4 && T.rect[3] >= box[3] - 4) return null; T.asked = s; return { key: T.key, box, S: s, mark: T.mark };
  }

  /* ---------- drawing ---------- */

  // Whether a window fills the whole view by itself. Its outer parts are see-through
  function covers(T) { if (leant() || (cam.globe > 0 && cam.globe < 1)) return false; const f = T.frame || (T.frame = frame({ kind: T.kind, lat: T.lat, lon: T.lon, width: T.width, g: { w: T.w, h: T.h } })), cw = canvas.clientWidth, ch = canvas.clientHeight; for (let i = 0; i < 9; i++) { if (i === 4) continue; const v = pick((cw * (i % 3)) / 2, (ch * Math.floor(i / 3)) / 2); if (!v) return false; const p = f.at(v[0], v[1], v[2], [0, 0, 0]); if (!(p[2] > 0) || Math.abs(p[0] + 0.5 - T.w / 2) > T.w * 0.42 || Math.abs(p[1] + 0.5 - T.h / 2) > T.h * 0.42) return false; } return true; }
  const ask = () => { if (!asked) { asked = true; requestAnimationFrame(draw); } };
  function resize() { ratio = Math.min(2, devicePixelRatio || 1); const w = Math.max(1, Math.round(canvas.clientWidth * ratio)), h = Math.max(1, Math.round(canvas.clientHeight * ratio)); if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; } W = w; H = h; }
  function draw(now) {
    asked = false; resize(); const dt = Math.min(60, now - (last || now - 16)); last = now; let more = false; const ease = (a, b, k) => { const n = a + (b - a) * (1 - Math.exp(-dt / k)); if (Math.abs(n - b) < 1e-3) return b; more = true; return n; }, quick = calm.matches ? 1 : 0;
    const was = cam.span + cam.lat + cam.globe + cam.tilt; cam.globe = quick ? go.globe : ease(cam.globe, go.globe, 160); cam.tilt = quick ? go.tilt : ease(cam.tilt, go.tilt, 120); if (go.span) { const n = quick ? go.span : Math.exp(ease(Math.log(cam.span), Math.log(go.span), 130)); if (go.at && !quick) { cam.lat = ease(cam.lat, go.at[0], 130); cam.lon += wrap(go.at[1] - cam.lon) * (1 - Math.exp(-dt / 130)); } cam.span = n; if (Math.abs(n / go.span - 1) < 2e-3 && (!go.fly || quick || Math.hypot(go.at[0] - cam.lat, wrap(go.at[1] - cam.lon)) < 2e-3 * go.span)) { if (go.fly && go.at) [cam.lat, cam.lon] = go.at; go.fly = false; cam.span = go.span; go.span = null; go.at = null; } else more = true; } cam.rise = ease(cam.rise, 1, 300);
    cam.off = quick ? go.off : ease(cam.off, go.off, 140); if (face) { const q = calm.matches ? 1 : 1 - Math.exp(-dt / 700); cam.lat += (clamp(face[0], -0.45, 0.45) - cam.lat) * q; cam.lon += wrap(face[1] - cam.lon) * q; if (face.last && Math.hypot(clamp(face[0], -0.45, 0.45) - cam.lat, wrap(face[1] - cam.lon)) < 0.01) face = null; more = true; } pin(); const { m, eye, X, Y, Z } = matrices(), { E, N, C } = axes(cam.lat, cam.lon), k = near(), u = ground.u;
    gl.viewport(0, 0, W, H); gl.depthMask(true); gl.clear(gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.useProgram(ground.p); gl.uniformMatrix4fv(u.m, false, m); gl.uniform3fv(u.E, E); gl.uniform3fv(u.N, N); gl.uniform3fv(u.C, C); gl.uniform3fv(u.eye, eye); gl.uniform2f(u.mid, cam.lon, cam.lat); gl.uniform1f(u.globe, cam.globe); gl.uniform1f(u.tall, relief()); for (const i of [0, 1, 2]) gl.bindSampler(i, keen[leant() || cam.globe > 0 ? 1 : 0]); gl.uniform1i(u.pic, 0); gl.uniform1i(u.old, 1); gl.uniform1i(u.fine, 2); if (past?.tint && past.show < 1) { past.show = quick ? 1 : Math.min(1, past.show + dt / 350); more = true; } clothe((cam.span * R) / H / 39.09);
    const open = cam.globe === 1 || k === 1, list = [];
    for (const T of tiles.values()) { if (T.level) { const on = chain.some((c) => c.key === T.key), still = !on && chain.some((c) => c.level === T.level && !((tiles.get(c.key)?.alpha || 0) === 1)); T.alpha = quick ? +(on || still) : clamp(T.alpha + (on || still ? dt / 220 : -dt / 220)); if (T.alpha !== (on || still ? 1 : 0)) more = true; if (!open || !T.alpha) continue; } list.push(T); }
    list.sort((a, b) => a.level - b.level || +chain.some((c) => c.key === a.key) - +chain.some((c) => c.key === b.key));
    const top = list.findLast((q) => q.level && q.alpha === 1), full = top && covers(top), wide = k > 0 || leant() || cam.globe ? Math.PI : cam.span * aspect() * 0.5 * (1 + Math.abs(cam.off)) + 0.01; let heaven = full; const night = () => { heaven = true; gl.useProgram(sky.p); gl.uniformMatrix3fv(sky.u.look, false, [...X, ...Y, ...Z]); gl.uniform2f(sky.u.lens, FOV * aspect(), FOV); gl.uniform3fv(sky.u.eye, eye); gl.uniform1f(sky.u.globe, cam.globe); gl.uniform1f(sky.u.off, cam.off); gl.bindVertexArray(quad); gl.disable(gl.BLEND); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.useProgram(ground.p); }; // the sky fills what the planet leaves free
    for (const T of list) {
      if (T.blend < 1) { T.blend = Math.min(1, T.blend + dt / (T.pace || 200)); more = true; } if (T.fine && T.sharp < 1) { T.sharp = quick ? 1 : Math.min(1, T.sharp + dt / 180); more = true; } if (full && T.level < top.level) continue; // nothing of it can be seen
      const over = !full && list.find((q) => q.level > T.level && q.alpha === 1), flat = T.kind === 'planet'; if (!flat && !heaven) night(); if (flat || (T === top && full)) gl.disable(gl.BLEND); else gl.enable(gl.BLEND); gl.depthFunc(flat || leant() ? gl.LEQUAL : gl.ALWAYS); gl.polygonOffset(-T.level, -T.level * 60); gl.uniform1f(u.near, flat ? k : 1); gl.uniform1f(u.sheet, flat ? 1 : 0); gl.uniform1f(u.alpha, T.alpha); gl.uniform1f(u.blend, T.blend ?? 1); gl.uniform1f(u.sharp, T.fine ? T.sharp : 0); gl.uniform4fv(u.rect, T.fine ? [T.rect[0] / T.w, T.rect[1] / T.h, T.rect[2] / T.w, T.rect[3] / T.h] : [0, 0, 1, 1]);
      gl.uniform1f(u.hole, over ? 1 : 0); if (over) { const a = axes(over.lat * RAD, over.lon * RAD); gl.uniform3fv(u.hE, a.E); gl.uniform3fv(u.hN, a.N); gl.uniform3fv(u.hC, a.C); gl.uniform2f(u.hs, over.width / 2 / R, (over.width * RATIO) / 2 / R); }
      for (const [i, t] of [[0, T.pic], [1, T.old], [2, T.fine]]) bind(i, t || T.pic || blank); gl.activeTexture(gl.TEXTURE0); const n = mesh(T, leant() ? 1 : relief() > 0 ? 2 : 4);
      for (const s of flat && cam.globe < 1 ? [-2 * Math.PI, 0, 2 * Math.PI] : [0]) { const x = s + (flat ? turnOf() : 0); if (flat && cam.globe < 1 && (x - cam.lon > wide || x - cam.lon + 2 * Math.PI < -wide)) continue; gl.uniform1f(u.shift, x); gl.drawElements(gl.TRIANGLES, n, gl.UNSIGNED_INT, 0); }
    } if (!heaven) night(); gl.disable(gl.POLYGON_OFFSET_FILL); gl.enable(gl.BLEND); gl.depthFunc(gl.LEQUAL);
    gl.bindVertexArray(null); if (stream && tiles.get('planet')?.z) { if (!quick) { swim(1); more = true; } brooks(m, E, N, C, k); } post(pen, m, E, N, C, eye, k); if (tiles.size > 14) for (const T of [...tiles.values()]) if (tiles.size > 12 && T.level && !T.alpha) drop(T);
    if (Math.abs(was - (cam.span + cam.lat + cam.globe + cam.tilt)) > 1e-9) moved(); if (more) ask(); else last = 0;
  }
  const turnOf = () => (cam.lon < 0 ? -2 * Math.PI : 0); // the chart runs from 0 to a full turn, the middle from minus half to half
  new ResizeObserver(() => { ask(); moved(); }).observe(canvas); resize();

  return {
    cam, pick, probe, zoom, needs, next, close, ask, follow, tiles, axes,
    take(d) { // a picture and heights from the worker
      let T = d.kind === 'planet' ? globeOf() : tiles.get(d.tile); const fresh = !T; if (!T) { T = { key: d.tile, alpha: 0, sharp: 0 }; tiles.set(d.tile, T); } const first = T.kind === 'planet' && !T.z; noSharp(T); T.frame = null; T.pace = 200;
      for (const k of ['mark', 'kind', 'lat', 'lon', 'width', 'level', 'w', 'h', 'z', 'bio', 'rock', 'kop', 'temp', 'rain', 'soil', 'wood', 'salt', 'tide', 'neap', 'shore', 'dry', 'used']) T[k] = d[k]; shape(T, d.high); dress(T, d.look); if (first && !calm.matches) cam.rise = 0; if (fresh) T.alpha = 0; ask();
    },
    sharpen(d) { const T = tiles.get(d.sharp); if (!T || T.mark !== d.mark) { d.look.close(); return; } if (T.fine) gl.deleteTexture(T.fine); T.fine = texture(d.look); T.rect = d.box; T.S = d.look.width / (d.box[2] - d.box[0]); T.sharp = T.sharp === 1 ? 1 : 0; d.look.close(); ask(); },
    dabbed(d) { const T = tiles.get(d.dabbed); if (!T?.pic) return; noSharp(T); gl.bindTexture(gl.TEXTURE_2D, T.pic); gl.texSubImage2D(gl.TEXTURE_2D, 0, d.x, d.y, d.w, d.h, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(d.data.buffer)); gl.generateMipmap(gl.TEXTURE_2D); T.blend = 1; ask(); },
    film(look, pace) { const T = globeOf(); noSharp(T); T.z = null; T.mark = ''; T.pace = pace; dress(T, look); ask(); },
    clear() { for (const T of [...tiles.values()]) if (T.level) drop(T); chain = []; const T = globeOf(); shape(T, null); T.z = null; T.mark = ''; noSharp(T); ask(); },
    face(at, end = false) { if (cam.span < 1) return; face = at && [...at]; if (face) face.last = end; ask(); }, free() { face = null; }, shift(n) { go.off = n; ask(); }, look(lat, lon, km) { cam.lat = lat * RAD; cam.lon = lon * RAD; cam.span = km / R; face = null; pin(); ask(); moved(); }, get where() { return [cam.lat / RAD, cam.lon / RAD, cam.span * R]; }, mode(globe) { go.globe = globe ? 1 : 0; go.span = Math.min(cam.span, widest(globe)); if (cam.span > widest(!globe) * 0.8) go.span = widest(globe); if (!globe && go.span > 1.2) go.at = [0, cam.lon]; ask(); },
    lean(t, turn) { go.tilt = clamp(t, 0, 1.2); if (turn !== undefined) cam.turn = turn; ask(); moved(); }, get tilt() { return go.tilt; }, tall(n) { cam.tall = n; ask(); }, pan(dx, dy) { const k = cam.span / canvas.clientHeight, c = Math.cos(cam.turn), s = Math.sin(cam.turn), a = dx * c + dy * s, b = dy * c - dx * s; cam.lon -= (a * k) / Math.max(0.15, near() || cam.globe ? Math.cos(cam.lat) : 1); cam.lat += b * k; if (go.fly) { go.fly = false; go.at = go.span = null; } pin(); ask(); moved(); },
    fly(v, km) { const [la, lo] = angles(v); face = null; go.fly = true; go.at = [clamp(la, -1.5, 1.5), lo]; go.span = Math.min(cam.span, clamp(km / R, 45 / R, widest(go.globe))); ask(); },
    glide(by) { go.at = null; go.span = clamp((go.span || cam.span) * by, 45 / R, widest(go.globe)); ask(); }, all() { go.span = widest(go.globe); go.at = [go.globe ? 0.25 : 0, cam.lon]; cam.turn = 0; ask(); }, fit() { resize(); cam.span = widest(go.globe); ask(); },
    flow(d) { stream = d; flock.age.fill(1); flock.life.fill(0); flock.len.fill(0); if (d) { swim(1); for (let i = 0; i < FLOCK; i++) flock.age[i] = Math.min(flock.life[i], flock.age[i] + Math.random() * 30); if (calm.matches) swim(36); } ask(); },
    land(d) { if (past) for (const k of ['who', 'group', 'tint', ...Object.keys(KINDS)]) if (past[k]) gl.deleteTexture(past[k]); past = d && { w: d.w, h: d.h, show: 0, marks: null, who: table(3, gl.RED_INTEGER, gl.UNSIGNED_SHORT, gl.R16UI, d.w, d.h, d.who) }; ask(); },
    clad(colors, groups, marks, soft = false) { if (!past) return; const rows = Math.ceil(groups.length / 256), g = new Uint16Array(rows * 256), c = new Uint8Array(rows * 1024); g.set(groups); c.set(colors); for (const k of ['group', 'tint']) if (past[k]) gl.deleteTexture(past[k]); past.group = table(4, gl.RED_INTEGER, gl.UNSIGNED_SHORT, gl.R16UI, 256, rows, g); past.tint = table(5, gl.RGBA, gl.UNSIGNED_BYTE, gl.RGBA, 256, rows, c); past.marks = marks; past.soft = soft; bake(); ask(); }, // what they wear now. soft: colors that pass into one another, for amounts
    bare() { if (past) { for (const k of ['group', 'tint']) if (past[k]) gl.deleteTexture(past[k]); past.group = past.tint = past.marks = null; past.show = 0; ask(); } }, chart,
    signs(list) { signs = list; ask(); }, sign(x, y) { let best = null, d = 1.3; for (const q of shown) { const e = Math.hypot(q[0] - x, q[1] - y) / q[2]; if (e < d) { d = e; best = q[3]; } } return best; }, // the sign under a point
    async shot() { draw(performance.now()); const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = W; c.height = H; g.drawImage(canvas, 0, 0); g.drawImage(over, 0, 0); return new Promise((r) => { c.toBlob(r, 'image/png'); }); }, get globe() { return go.globe === 1; }, get kmPerPixel() { return (cam.span * R) / canvas.clientHeight; },
  };
}
