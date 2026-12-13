// Cut the head and neck out of the MakeHuman base mesh (CC0), close every opening, write web/head.js
// Usage: BASE_OBJ=path/to/makehuman/data/3dobjs/base.obj node tools/extract_head.js 5.75 web/head.js
const fs = require('fs');
const CUT = +process.argv[2];               // keep everything above this height (model units)
const txt = fs.readFileSync('process.env.BASE_OBJ || "base.obj"', 'utf8').split('\n');
const V = [], F = []; let g = '';
for (const l of txt) {
  if (l.startsWith('v ')) V.push(l.split(/\s+/).slice(1, 4).map(Number));
  else if (l.startsWith('g ')) g = l.slice(2).trim();
  else if (l.startsWith('f ') && g === 'body') F.push(l.split(/\s+/).slice(1).filter(Boolean).map(s => parseInt(s) - 1));
}
// triangles above the cut, clipped exactly at the plane y = CUT
const out = [], newV = new Map(), verts = V.map(v => v.slice());
const cutPoint = (a, b) => {
  const k = a < b ? a + '_' + b : b + '_' + a;
  if (!newV.has(k)) { const A = V[a], B = V[b], t = (CUT - A[1]) / (B[1] - A[1]); verts.push([A[0] + (B[0] - A[0]) * t, CUT, A[2] + (B[2] - A[2]) * t]); newV.set(k, verts.length - 1); }
  return newV.get(k);
};
for (const f of F) for (let i = 1; i + 1 < f.length; i++) {
  const t = [f[0], f[i], f[i + 1]], up = t.map(j => V[j][1] >= CUT);
  const n = up.filter(Boolean).length;
  if (n === 3) { out.push(t); continue; }
  if (n === 0) continue;
  const poly = [];   // Sutherland-Hodgman on one plane
  for (let e = 0; e < 3; e++) {
    const a = t[e], b = t[(e + 1) % 3], ua = up[e], ub = up[(e + 1) % 3];
    if (ua) poly.push(a);
    if (ua !== ub) poly.push(cutPoint(a, b));
  }
  for (let i = 1; i + 1 < poly.length; i++) out.push([poly[0], poly[i], poly[i + 1]]);
}
// close every boundary loop with a fan from its centre
const E = new Map(); for (const t of out) for (let e = 0; e < 3; e++) E.set(t[e] + ',' + t[(e + 1) % 3], 1);
const nxt = new Map(); for (const t of out) for (let e = 0; e < 3; e++) { const a = t[e], b = t[(e + 1) % 3]; if (!E.has(b + ',' + a)) nxt.set(b, a); }
const seen = new Set(); let loops = 0;
for (const s of nxt.keys()) {
  if (seen.has(s)) continue;
  const L = []; let v = s; while (v != null && !seen.has(v)) { seen.add(v); L.push(v); v = nxt.get(v); }
  const c = [0, 1, 2].map(k => L.reduce((a, i) => a + verts[i][k], 0) / L.length);
  verts.push(c); const ci = verts.length - 1;
  for (let i = 0; i < L.length; i++) out.push([L[i], L[(i + 1) % L.length], ci]);
  loops++;
}
// re-index, convert to mm, Z up, face towards -y
const used = new Map(), P = [];
let ymax = -Infinity; for (const t of out) for (const j of t) ymax = Math.max(ymax, verts[j][1]);
const S = 100;   // model units are decimetres: 100 mm
const T = out.map(t => t.map(j => {
  if (!used.has(j)) { const [x, y, z] = verts[j]; used.set(j, P.length / 3); P.push(Math.round(x * S * 10), Math.round(-z * S * 10), Math.round((y - CUT) * S * 10)); }
  return used.get(j);
}));
// check: every edge used once in each direction
const D = new Map(); let bad = 0;
for (const t of T) for (let e = 0; e < 3; e++) { const k = t[e] + ',' + t[(e + 1) % 3]; if (D.has(k)) bad++; D.set(k, 1); }
for (const k of D.keys()) { const [a, b] = k.split(','); if (!D.has(b + ',' + a)) bad++; }
console.log('verts', P.length / 3, 'tris', T.length, 'loops closed', loops, 'bad edges', bad, 'height mm', (ymax - CUT) * S);
fs.writeFileSync(process.argv[3], `// Head and neck cut from the MakeHuman base mesh (CC0 1.0, makehumancommunity/makehuman), openings closed.
// Points in tenths of a millimetre, Z up, face towards -y; triangles index the points.
const HEAD_MESH = { p: [${P.join(',')}], t: [${T.flat().join(',')}] };
if (typeof module !== 'undefined') module.exports = HEAD_MESH;
`);
