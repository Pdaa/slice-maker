// Checks the slicing on closed test solids: part counts, sizes, slots, dowel holes, layout and the exported files.
// `node tests/test_slices.js`
const { readFileSync } = require('node:fs');
const ClipperLib = require('../web/clipper.js');
const core = require('../web/slice.js')(ClipperLib);

let fails = 0, count = 0;
const fail = (name, msg) => { fails++; console.error(`FAIL ${name}: ${msg}`); };
const ok = (name, cond, msg) => { count++; if (!cond) fail(name, msg); };

// closed test solids as flat triangle lists (Z-up)
function box(w, d, h) {
  const v = [[0,0,0],[w,0,0],[w,d,0],[0,d,0],[0,0,h],[w,0,h],[w,d,h],[0,d,h]];
  const f = [[0,2,1],[0,3,2],[4,5,6],[4,6,7],[0,1,5],[0,5,4],[1,2,6],[1,6,5],[2,3,7],[2,7,6],[3,0,4],[3,4,7]];
  return new Float32Array(f.flat().flatMap(i => v[i]));
}
function sphere(r, n = 48) {
  const out = [], P = (i, j) => { const t = Math.PI * i / n, p = 2 * Math.PI * j / n; return [r * Math.sin(t) * Math.cos(p), r * Math.sin(t) * Math.sin(p), r * Math.cos(t)]; };
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const a = P(i, j), b = P(i + 1, j), c = P(i + 1, j + 1), d = P(i, j + 1);
    out.push(...a, ...b, ...c, ...a, ...c, ...d);
  }
  return new Float32Array(out);
}
function torus(R, r, n = 64, m = 24) {
  const out = [], P = (i, j) => { const u = 2 * Math.PI * i / n, v = 2 * Math.PI * j / m; return [(R + r * Math.cos(v)) * Math.cos(u), (R + r * Math.cos(v)) * Math.sin(u), r * Math.sin(v)]; };
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = P(i, j), b = P(i + 1, j), c = P(i + 1, j + 1), d = P(i, j + 1); out.push(...a, ...b, ...c, ...a, ...c, ...d); }
  return new Float32Array(out);
}
const area = paths => paths.reduce((s, p) => s + ClipperLib.Clipper.Area(p), 0) / core.S / core.S;
const base = { thickness: 4, dowel: 6, countA: 4, countB: 3, countR: 4, clearance: 0.2, kerf: 0 };

// box 100 × 60 × 40 stacked: 10 layers, each 100 × 60 minus two dowel holes
{
  const m = core.prepare(box(100, 60, 40), { up: 'z', size: 40 });
  ok('box dims', m.dims.every((d, i) => Math.abs(d - [100, 60, 40][i]) < 1e-6), m.dims.join(','));
  const r = core.build(m.tris, m.bounds, { ...base, mode: 'stacked' });
  ok('box layers', r.parts.length === 10, r.parts.length);
  ok('box dowels', r.dowels.length === 2, r.dowels.length);
  const hole = Math.PI * 9;
  for (const p of r.parts) ok('box layer area ' + p.label, Math.abs(area(p.paths) - (6000 - 2 * hole)) < 1.5, area(p.paths));
}
// sphere Ø100 stacked: layer areas follow the circle at mid-layer height
{
  const m = core.prepare(sphere(50), { up: 'z', size: 100 });
  const r = core.build(m.tris, m.bounds, { ...base, mode: 'stacked', dowel: 0 });
  ok('sphere layers', r.parts.length === 25, r.parts.length);
  for (const p of r.parts) {
    const z = p.pos + 2 - 50, want = Math.PI * (2500 - z * z);
    ok('sphere area ' + p.label, Math.abs(area(p.paths) - want) / want < 0.03, `${area(p.paths).toFixed(0)} vs ${want.toFixed(0)}`);
  }
}
// torus stacked: middle layers are rings (one outer, one hole)
{
  const m = core.prepare(torus(40, 15), { up: 'z', size: 30 });
  const r = core.build(m.tris, m.bounds, { ...base, mode: 'stacked', dowel: 0, thickness: 3 });
  const mid = r.parts[Math.floor(r.parts.length / 2)];
  const s = core.shapes(mid.paths);
  ok('torus ring', s.length === 1 && s[0].holes.length === 1, JSON.stringify(s.map(x => x.holes.length)));
}
// box interlocked: every slice has a slot at each crossing, slot width = thickness + play
{
  const m = core.prepare(box(100, 80, 60), { up: 'z', size: 60 });
  const r = core.build(m.tris, m.bounds, { ...base, mode: 'interlock' });
  const A = r.parts.filter(p => p.axis === 0), B = r.parts.filter(p => p.axis === 1);
  ok('interlock counts', A.length === 4 && B.length === 3, `${A.length} ${B.length}`);
  const slot = 4.2 * 30;   // half the height, at each crossing
  for (const p of A) ok('A slots ' + p.label, Math.abs(area(p.paths) - (80 * 60 - 3 * slot)) < 1, area(p.paths));
  for (const p of B) ok('B slots ' + p.label, Math.abs(area(p.paths) - (100 * 60 - 4 * slot)) < 1, area(p.paths));
}
// radial on a sphere: fins and rings, every crossing a half-lap joint, labelled on both parts
{
  const m = core.prepare(sphere(50), { up: 'z', size: 100 });
  const r = core.build(m.tris, m.bounds, { ...base, mode: 'radial', countR: 6, countZ: 3 });
  const fins = r.parts.filter(p => p.axis === 'r'), rings = r.parts.filter(p => p.axis === 2);
  ok('radial counts', fins.length === 6 && rings.length === 3, `${fins.length} fins, ${rings.length} rings`);
  for (const p of fins) ok('fin in one piece ' + p.label, p.islands.length === 1 && p.islands[0].marks.length === 3, p.islands.length);
  for (const p of rings) {
    const sh = core.shapes(p.paths);
    ok('ring in one piece with a centre hole ' + p.label, sh.length === 1 && sh[0].holes.length === 1, JSON.stringify(sh.map(x => x.holes.length)));
    ok('ring slots ' + p.label, p.islands[0].marks.length === 6, p.islands[0].marks.length);
  }
  ok('fins clear of each other', r.hole >= (4.2 / 2) / Math.sin(Math.PI / 6), r.hole);
}
// kerf grows each outline by half the kerf
{
  const m = core.prepare(box(50, 50, 4), { up: 'z', size: 4 });
  const r = core.build(m.tris, m.bounds, { ...base, mode: 'stacked', dowel: 0, kerf: 0.2 });
  ok('kerf', Math.abs(area(r.parts[0].cut) - 50.2 * 50.2) < 0.5, area(r.parts[0].cut));
}
// layout: pieces stay on the sheet and do not overlap; exported files are well formed
{
  const m = core.prepare(sphere(50), { up: 'z', size: 150 });
  const sheet = { w: 400, h: 300, margin: 5, gap: 3 };
  const r = core.build(m.tris, m.bounds, { ...base, mode: 'stacked' });
  const sheets = core.layout(r.parts, sheet);
  const placed = sheets.reduce((s, x) => s + x.items.length, 0), pieces = r.parts.reduce((s, p) => s + p.islands.length, 0);
  ok('layout all placed', placed === pieces, `${placed} of ${pieces}`);
  for (const [si, s] of sheets.entries()) {
    for (const it of s.items) ok('on sheet', it.x >= 5 - 1e-9 && it.y >= 5 - 1e-9 && it.x + it.w <= sheet.w - 5 + 1e-6 && it.y + it.h <= sheet.h - 5 + 1e-6, JSON.stringify(it));
    for (let a = 0; a < s.items.length; a++) for (let b = a + 1; b < s.items.length; b++) {
      const p = s.items[a], q = s.items[b];
      ok('no overlap', p.x + p.w <= q.x + 1e-6 || q.x + q.w <= p.x + 1e-6 || p.y + p.h <= q.y + 1e-6 || q.y + q.h <= p.y + 1e-6, `sheet ${si}`);
    }
    const svg = core.sheetSVG(r.parts, s, sheet, { labels: true });
    ok('svg', svg.startsWith('<svg') && svg.includes('width="400mm"') && !/NaN|undefined/.test(svg), 'svg content');
    const dxf = core.sheetDXF(r.parts, s, sheet, { labels: true });
    ok('dxf', dxf.endsWith('EOF') && dxf.includes('LWPOLYLINE') && !/NaN|undefined/.test(dxf), 'dxf content');
  }
}
// flat base, tilt, hollow, corner relief and slot labels
{
  const m = core.prepare(box(100, 60, 40), { up: 'z', size: 40, sink: 10 });
  ok('sink height', Math.abs(m.dims[2] - 30) < 1e-6, m.dims[2]);
  const st = core.build(m.tris, m.bounds, { ...base, mode: 'stacked', dowel: 0 });
  ok('sink layers', st.parts.length === 8, st.parts.length);   // 30 mm in 4 mm layers
  const il = core.build(m.tris, m.bounds, { ...base, mode: 'interlock' });
  ok('sink slices start at the bed', il.parts.every(p => p.islands.every(is => is.bb.y0 >= -1e-6)), 'below bed');
  const t90 = core.prepare(box(100, 60, 40), { up: 'z', tilt: 90, size: 60 });
  ok('tilt 90', Math.abs(t90.dims[2] - 60) < 1e-6 && Math.abs(t90.dims[1] - 40) < 1e-6, t90.dims.join(','));
  const s = core.prepare(sphere(50), { up: 'z', size: 100 });
  const solid = core.build(s.tris, s.bounds, { ...base, mode: 'stacked', dowel: 0 });
  const hol = core.build(s.tris, s.bounds, { ...base, mode: 'stacked', dowel: 0, hollow: 6 });
  ok('hollow keeps caps', Math.abs(area(hol.parts[0].paths) - area(solid.parts[0].paths)) < 1e-6 && Math.abs(area(hol.parts[24].paths) - area(solid.parts[24].paths)) < 1e-6, 'caps');
  ok('hollow middle', area(hol.parts[12].paths) < area(solid.parts[12].paths) * 0.5 && core.shapes(hol.parts[12].paths)[0].holes.length === 1, area(hol.parts[12].paths));
  const hd = core.build(s.tris, s.bounds, { ...base, mode: 'stacked', dowel: 6, hollow: 6 });
  ok('hollow washers', hd.dowels.length >= 1 && hd.parts[12].islands.length > 1, hd.parts[12].islands.length);
  const bx = core.prepare(box(100, 80, 60), { up: 'z', size: 60 });
  const sq = core.build(bx.tris, bx.bounds, { ...base, mode: 'interlock' });
  for (const mode of ['dogbone', 'tbone']) {
    const rl = core.build(bx.tris, bx.bounds, { ...base, mode: 'interlock', relief: mode, tool: 3 });
    ok('relief ' + mode, rl.parts.every((p, i) => area(p.paths) < area(sq.parts[i].paths) - 1), mode);
  }
  ok('slot labels', sq.parts.every(p => p.islands.reduce((n, is) => n + is.marks.length, 0) === (p.axis === 0 ? 3 : 4)), 'marks');
  const sheet = { w: 600, h: 400, margin: 5, gap: 3 }, sh = core.layout(sq.parts, sheet);
  const svg = core.sheetSVG(sq.parts, sh[0], sheet, { labels: true });
  ok('slot labels in svg', />B1</.test(svg) && />A1</.test(svg), 'svg text');
}
// the face sample (head.js) is a closed, consistently oriented solid that slices cleanly
{
  const H = require('../web/head.js'), D = new Set(); let bad = 0;
  for (let f = 0; f < H.t.length; f += 3) for (let e = 0; e < 3; e++) { const k = H.t[f + e] + ',' + H.t[f + (e + 1) % 3]; if (D.has(k)) bad++; D.add(k); }
  for (const k of D) { const [a, b] = k.split(','); if (!D.has(b + ',' + a)) bad++; }
  ok('head closed', bad === 0, bad + ' bad edges');
  const pos = new Float32Array(H.t.length * 3);
  for (let i = 0; i < H.t.length; i++) for (let k = 0; k < 3; k++) pos[i * 3 + k] = H.p[H.t[i] * 3 + k] / 10;
  const m = core.prepare(pos, { up: 'z', size: 200 });
  const r = core.build(m.tris, m.bounds, { ...base, mode: 'interlock', countA: 6, countB: 5 });
  ok('head slices', r.parts.length === 11 && r.parts.every(p => p.paths.length), r.parts.length);
  const st = core.build(m.tris, m.bounds, { ...base, mode: 'stacked', dowel: 6 });
  ok('head layers', st.parts.length === 50 && st.dowels.length >= 1, `${st.parts.length} layers, ${st.dowels.length} dowels`);
}
// randomize stays inside the slider ranges and keeps the model, height and sheet
{
  const keep = { demo: 'face', up: 'z', size: 180, sw: 600, sh: 400, kerf: 0.15, labels: 1, mode: 'stacked', turn: 0, thickness: 4, dowel: 6, countA: 6, countB: 5, countR: 6, countZ: 3, clearance: 0.2 };
  for (let i = 0; i < 300; i++) {
    const p = core.randomParams(keep);
    ok('random keeps', p.demo === 'face' && p.size === 180 && p.sw === 600 && p.sh === 400 && p.kerf === 0.15 && p.labels === 1, JSON.stringify(p));
    ok('random ranges', ['stacked', 'interlock', 'radial'].includes(p.mode) && p.turn >= 0 && p.turn <= 345 && p.turn % 15 === 0 &&
      p.thickness >= 3 && p.thickness <= 6 && p.dowel >= 0 && p.dowel <= 10 && p.countA >= 3 && p.countA <= 12 && p.countB >= 3 && p.countB <= 12 &&
      p.countR >= 3 && p.countR <= 10 && p.countZ >= 2 && p.countZ <= 5 && p.clearance >= 0.1 && p.clearance <= 0.4, JSON.stringify(p));
  }
}
// the version number agrees everywhere
const pkg = JSON.parse(readFileSync(__dirname + '/../package.json', 'utf8')).version;
const html = readFileSync(__dirname + '/../web/index.html', 'utf8');
const appV = (html.match(/APP_VERSION = '([^']+)'/) || [])[1];
if (appV !== pkg) fail('version', `package.json ${pkg} vs index.html ${appV}`);
for (const m of html.matchAll(/\?v=([0-9.]+)/g)) if (m[1] !== pkg) fail('version', `?v=${m[1]} vs ${pkg}`);

console.log(`${count} checks, ${fails} failures`);
process.exit(fails ? 1 : 0);
