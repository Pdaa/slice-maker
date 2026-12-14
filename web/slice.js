// Slice Maker geometry: mesh -> flat parts -> sheets. Units: mm. The model is Z-up.
// Pure functions. Needs ClipperLib (web/clipper.js). Loaded as a classic script by the app and with require() by the tests.
function makeSliceCore(ClipperLib) {
  const S = 1000; // clipper scale: 1 unit = 1 µm
  const C = ClipperLib;

  // ---------- mesh ----------
  function bounds(tris) {
    const b = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
    for (let i = 0; i < tris.length; i += 3) for (let k = 0; k < 3; k++) {
      const v = tris[i + k];
      if (v < b.min[k]) b.min[k] = v;
      if (v > b.max[k]) b.max[k] = v;
    }
    return b;
  }

  // positions: flat xyz per vertex, 3 vertices per triangle (non-indexed)
  // up: 'z'|'y'|'x' up axis in source; turn: degrees about up; height: target size along up (mm)
  // up: which axis is up in the file; tilt: degrees about the x axis (slice direction); turn: degrees about the up axis;
  // size: height in mm; sink: mm pushed below the bed, cut off to give a flat base
  function prepare(positions, { up = 'z', tilt = 0, turn = 0, size = 150, sizeAxis = 'height', sink = 0 } = {}) {
    const n = positions.length, out = new Float64Array(n);
    const a = turn * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a);
    const tl = tilt * Math.PI / 180, ct = Math.cos(tl), st = Math.sin(tl);
    for (let i = 0; i < n; i += 3) {
      let x = positions[i], y = positions[i + 1], z = positions[i + 2];
      if (up === 'y') { const t = y; y = -z; z = t; }
      else if (up === 'x') { const t = x; x = y; y = z; z = t; }
      const y2 = y * ct - z * st; z = y * st + z * ct; y = y2;
      out[i] = x * ca - y * sa; out[i + 1] = x * sa + y * ca; out[i + 2] = z;
    }
    let b = bounds(out);
    const dims = [0, 1, 2].map(k => b.max[k] - b.min[k]);
    const ref = sizeAxis === 'height' ? dims[2] : Math.max(...dims);
    const s = ref > 0 ? size / ref : 1;
    // centre in x/y, sit on z=0
    const cx = (b.min[0] + b.max[0]) / 2, cy = (b.min[1] + b.max[1]) / 2, cz = b.min[2];
    for (let i = 0; i < n; i += 3) {
      out[i] = (out[i] - cx) * s; out[i + 1] = (out[i + 1] - cy) * s; out[i + 2] = (out[i + 2] - cz) * s - sink;
    }
    b = bounds(out);
    if (sink > 0) b.min[2] = 0;   // everything below the bed is cut away
    return { tris: out, bounds: b, dims: [0, 1, 2].map(k => b.max[k] - b.min[k]) };
  }

  // ---------- slicing ----------
  // axis: 0,1,2 = plane normal; returns loops in (u,v) where (u,v) = (y,z),(x,z),(x,y)
  const UV = [[1, 2], [0, 2], [0, 1]];
  function sliceLoops(tris, axis, h) {
    const [ua, va] = UV[axis];
    const segs = [];
    const P = new Float64Array(9);
    for (let i = 0; i < tris.length; i += 9) {
      const d0 = tris[i + axis] - h, d1 = tris[i + 3 + axis] - h, d2 = tris[i + 6 + axis] - h;
      if ((d0 > 0 && d1 > 0 && d2 > 0) || (d0 < 0 && d1 < 0 && d2 < 0)) continue;
      const d = [d0, d1, d2], pts = [];
      for (let e = 0; e < 3; e++) {
        let p = e, q = (e + 1) % 3;
        if ((d[p] > 0) === (d[q] > 0)) continue;
        // canonical order so shared edges give identical points
        const ip = i + p * 3, iq = i + q * 3;
        let A = ip, B = iq, dA = d[p], dB = d[q];
        if (tris[ip] > tris[iq] || (tris[ip] === tris[iq] && (tris[ip + 1] > tris[iq + 1] || (tris[ip + 1] === tris[iq + 1] && tris[ip + 2] > tris[iq + 2])))) { A = iq; B = ip; dA = d[q]; dB = d[p]; }
        const t = dA / (dA - dB);
        pts.push([tris[A + ua] + (tris[B + ua] - tris[A + ua]) * t, tris[A + va] + (tris[B + va] - tris[A + va]) * t]);
      }
      if (pts.length === 2) segs.push(pts);
    }
    return chain(segs);
  }

  function chain(segs) {
    const key = p => Math.round(p[0] * 1e4) + ',' + Math.round(p[1] * 1e4);
    const map = new Map();
    segs.forEach((s, i) => {
      for (let k = 0; k < 2; k++) {
        const kk = key(s[k]);
        if (!map.has(kk)) map.set(kk, []);
        map.get(kk).push(i);
      }
    });
    const used = new Uint8Array(segs.length), loops = [];
    for (let i = 0; i < segs.length; i++) {
      if (used[i]) continue;
      used[i] = 1;
      const loop = [segs[i][0], segs[i][1]];
      let end = segs[i][1];
      for (let guard = 0; guard < segs.length; guard++) {
        const list = map.get(key(end)) || [];
        let next = -1;
        for (const j of list) if (!used[j]) { next = j; break; }
        if (next < 0) break;
        used[next] = 1;
        const s = segs[next];
        end = key(s[0]) === key(end) ? s[1] : s[0];
        loop.push(end);
      }
      if (loop.length > 3) loops.push(loop);
    }
    return loops;
  }

  // loops (mm) -> clean clipper paths (µm ints), even-odd fill, simplified
  function toPaths(loops) {
    const paths = loops.map(l => l.map(p => ({ X: Math.round(p[0] * S), Y: Math.round(p[1] * S) })));
    const c = new C.Clipper();
    c.AddPaths(paths, C.PolyType.ptSubject, true);
    const sol = new C.Paths();
    c.Execute(C.ClipType.ctUnion, sol, C.PolyFillType.pftEvenOdd, C.PolyFillType.pftEvenOdd);
    return C.JS.Clean(sol, 0.02 * S).filter(p => Math.abs(C.Clipper.Area(p)) > (0.5 * S) ** 2);
  }

  function boolOp(type, a, b) {
    const c = new C.Clipper();
    c.AddPaths(a, C.PolyType.ptSubject, true);
    if (b && b.length) c.AddPaths(b, C.PolyType.ptClip, true);
    const sol = new C.Paths();
    c.Execute(type, sol, C.PolyFillType.pftNonZero, C.PolyFillType.pftNonZero);
    return sol;
  }
  const diff = (a, b) => boolOp(C.ClipType.ctDifference, a, b);
  const union = (a, b) => boolOp(C.ClipType.ctUnion, a, b);
  const inter = (a, b) => boolOp(C.ClipType.ctIntersection, a, b);

  function offset(paths, mm) {
    if (!mm) return paths;
    const co = new C.ClipperOffset(2, 0.01 * S);
    co.AddPaths(paths, C.JoinType.jtMiter, C.EndType.etClosedPolygon);
    const sol = new C.Paths();
    co.Execute(sol, mm * S);
    return sol;
  }

  const rect = (u0, v0, u1, v1) => [[{ X: Math.round(u0 * S), Y: Math.round(v0 * S) }, { X: Math.round(u1 * S), Y: Math.round(v0 * S) }, { X: Math.round(u1 * S), Y: Math.round(v1 * S) }, { X: Math.round(u0 * S), Y: Math.round(v1 * S) }]];
  function circle(u, v, r, n = 40) {
    const p = [];
    for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; p.push({ X: Math.round((u + r * Math.cos(a)) * S), Y: Math.round((v + r * Math.sin(a)) * S) }); }
    return [p];
  }

  // CNC corner relief for the closed end of a slot from u0 to u1 that ends at vEnd and runs towards dir (+1 or -1):
  // dog-bone = circles in the corners, T-bone = circles pushed sideways into the walls; r = tool radius
  function relief(u0, u1, vEnd, dir, mode, r) {
    if (!r || mode === 'none' || !mode) return [];
    if (mode === 'tbone') return [...circle(u0, vEnd + dir * r, r, 24), ...circle(u1, vEnd + dir * r, r, 24)];
    const k = r / Math.SQRT2;
    return [...circle(u0 + k, vEnd + dir * k, r, 24), ...circle(u1 - k, vEnd + dir * k, r, 24)];
  }
  const floorCut = (paths, z) => diff(paths, rect(-1e5, z - 1e5, 1e5, z));   // drop everything below z

  // Z intervals where vertical line (x,y) is inside the solid
  function rayIntervals(tris, x, y) {
    const zs = [];
    for (let i = 0; i < tris.length; i += 9) {
      const ax = tris[i], ay = tris[i + 1], bx = tris[i + 3], by = tris[i + 4], cx = tris[i + 6], cy = tris[i + 7];
      const den = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
      if (Math.abs(den) < 1e-12) continue;
      const w0 = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / den;
      const w1 = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / den;
      const w2 = 1 - w0 - w1;
      if (w0 < 0 || w1 < 0 || w2 < 0) continue;
      zs.push(w0 * tris[i + 2] + w1 * tris[i + 5] + w2 * tris[i + 8]);
    }
    zs.sort((a, b) => a - b);
    const u = [];
    for (const z of zs) if (!u.length || z - u[u.length - 1] > 1e-6) u.push(z);
    const iv = [];
    for (let i = 0; i + 1 < u.length; i += 2) iv.push([u[i], u[i + 1]]);
    return iv;
  }

  // ---------- point helpers ----------
  function inside(paths, x, y) { // even-odd over all paths, mm
    const X = x * S, Y = y * S;
    let c = false;
    for (const p of paths) for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
      const a = p[i], b = p[j];
      if ((a.Y > Y) !== (b.Y > Y) && X < (b.X - a.X) * (Y - a.Y) / (b.Y - a.Y) + a.X) c = !c;
    }
    return c;
  }
  function edgeDist(paths, x, y) {
    const X = x * S, Y = y * S; let best = Infinity;
    for (const p of paths) for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
      const a = p[j], b = p[i], dx = b.X - a.X, dy = b.Y - a.Y, L = dx * dx + dy * dy;
      let t = L ? ((X - a.X) * dx + (Y - a.Y) * dy) / L : 0; t = Math.max(0, Math.min(1, t));
      const ex = a.X + t * dx - X, ey = a.Y + t * dy - Y, d = ex * ex + ey * ey;
      if (d < best) best = d;
    }
    return Math.sqrt(best) / S;
  }
  function pathBounds(paths) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of paths) for (const q of p) { if (q.X < x0) x0 = q.X; if (q.X > x1) x1 = q.X; if (q.Y < y0) y0 = q.Y; if (q.Y > y1) y1 = q.Y; }
    return { x0: x0 / S, y0: y0 / S, x1: x1 / S, y1: y1 / S };
  }
  // candidate interior points with their clearance, best first
  function interiorPoints(paths, grid = 24) {
    const b = pathBounds(paths), out = [];
    for (let i = 0; i < grid; i++) for (let j = 0; j < grid; j++) {
      const x = b.x0 + (b.x1 - b.x0) * (i + 0.5) / grid, y = b.y0 + (b.y1 - b.y0) * (j + 0.5) / grid;
      if (inside(paths, x, y)) out.push({ x, y, d: edgeDist(paths, x, y) });
    }
    return out.sort((a, b) => b.d - a.d);
  }
  function labelSpot(paths) {
    const pts = interiorPoints(paths, 18);
    return pts[0] || null;
  }

  // ---------- builders ----------
  function buildStacked(tris, b, o) {
    const t = o.thickness, H = b.max[2] - b.min[2];
    const n = Math.max(1, Math.ceil(H / t - 1e-6));
    const parts = [];
    for (let i = 0; i < n; i++) {
      const z0 = b.min[2] + i * t;
      const h = Math.min(z0 + t / 2, b.max[2] - 1e-3) + 1.234e-5;
      const paths = toPaths(sliceLoops(tris, 2, h));
      if (!paths.length) continue;
      parts.push({ label: String(parts.length + 1), axis: 2, pos: z0, paths, warn: [] });
    }
    // alignment holes through every layer
    let dowels = [], holes = [];
    const r = o.dowel / 2;
    if (o.dowel > 0 && parts.length > 1) {
      let common = parts[0].paths;
      for (const p of parts) common = inter(common, p.paths);
      const need = r + Math.max(2, t);
      const pts = common.length ? interiorPoints(common, 30).filter(p => p.d >= need) : [];
      if (pts.length) {
        dowels.push(pts[0]);
        let far = null, fd = 0;
        for (const p of pts) { const d = Math.hypot(p.x - pts[0].x, p.y - pts[0].y); if (d > fd && d >= o.dowel * 3) { fd = d; far = p; } }
        if (far) dowels.push(far);
        holes = dowels.flatMap(p => circle(p.x, p.y, r));
      }
    }
    // hollow: every layer but the bottom and top one keeps only a wall; dowels get a washer ring
    let hollowed = 0;
    if (o.hollow > 0 && parts.length > 2) {
      const wall = o.hollow, washers = dowels.flatMap(p => circle(p.x, p.y, r + Math.max(3, wall)));
      for (let i = 1; i < parts.length - 1; i++) {
        const p = parts[i], inner = offset(p.paths, -wall);
        if (!inner.length) continue;
        let ring = diff(p.paths, inner);
        if (washers.length) ring = union(ring, inter(p.paths, washers));
        p.paths = ring; hollowed++;
      }
    }
    if (holes.length) for (const p of parts) p.paths = diff(p.paths, holes);
    return { parts, dowels, hollowed, dowelMissed: o.dowel > 0 && parts.length > 1 && !dowels.length };
  }

  function buildInterlock(tris, b, o) {
    const t = o.thickness, slot = t + (o.clearance || 0);
    const pos = (k, n) => {
      const lo = b.min[k], hi = b.max[k], L = hi - lo, out = [];
      for (let i = 0; i < n; i++) out.push(lo + L * (i + 1) / (n + 1));
      return out;
    };
    const xs = pos(0, o.countA), ys = pos(1, o.countB);
    const fl = b.min[2], tr = (o.tool || 0) / 2, fs = Math.min(5, Math.max(2.5, slot));
    const A = xs.map((x, i) => ({ label: 'A' + (i + 1), axis: 0, pos: x, paths: floorCut(toPaths(sliceLoops(tris, 0, x + 1.234e-5)), fl), marks: [], warn: [] }));
    const B = ys.map((y, i) => ({ label: 'B' + (i + 1), axis: 1, pos: y, paths: floorCut(toPaths(sliceLoops(tris, 1, y + 1.234e-5)), fl), marks: [], warn: [] }));
    const cutA = A.map(() => []), cutB = B.map(() => []);
    const margin = Math.max(3, t * 3);
    xs.forEach((x, i) => ys.forEach((y, j) => {
      if (!A[i].paths.length || !B[j].paths.length) return;
      const iv = rayIntervals(tris, x + 1.1e-5, y + 1.3e-5).map(([z0, z1]) => [Math.max(z0, fl), z1]).filter(([z0, z1]) => z1 > z0);
      iv.forEach(([z0, z1], k) => {
        if (z1 - z0 < 2 * t) return;
        const zm = (z0 + z1) / 2;
        const up = k + 1 < iv.length ? Math.min(margin, (iv[k + 1][0] - z1) / 2) : margin;
        const dn = k > 0 ? Math.min(margin, (z0 - iv[k - 1][1]) / 2) : margin;
        // A (u=y): slot from top; B (u=x): slot from bottom
        cutA[i].push(...rect(y - slot / 2, zm, y + slot / 2, z1 + up), ...relief(y - slot / 2, y + slot / 2, zm, 1, o.relief, tr));
        cutB[j].push(...rect(x - slot / 2, z0 - dn, x + slot / 2, zm), ...relief(x - slot / 2, x + slot / 2, zm, -1, o.relief, tr));
        // slot labels: the partner's number just past the end of each slot
        A[i].marks.push({ u: y, v: zm - fs * 0.9 - tr, text: B[j].label, size: fs });
        B[j].marks.push({ u: x, v: zm + fs * 0.9 + tr, text: A[i].label, size: fs });
      });
    }));
    A.forEach((p, i) => { if (cutA[i].length) p.paths = diff(p.paths, cutA[i]); });
    B.forEach((p, j) => { if (cutB[j].length) p.paths = diff(p.paths, cutB[j]); });
    return { parts: [...A, ...B].filter(p => p.paths.length), dowels: [] };
  }

  // where a ray from the origin along (c, s) is inside the paths: [[r0, r1], ...]
  function rayInside(paths, c, s) {
    const ts = [];
    for (const p of paths) for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
      const ax = p[j].X / S, ay = p[j].Y / S, bx = p[i].X / S, by = p[i].Y / S;
      const ex = bx - ax, ey = by - ay, den = c * ey - s * ex;
      if (Math.abs(den) < 1e-12) continue;
      const t = (ax * ey - ay * ex) / den, k = (ax * s - ay * c) / den;   // ray length t, edge fraction k
      if (t > 0 && k >= 0 && k < 1) ts.push(t);
    }
    ts.sort((x, y) => x - y);
    const out = [];
    let r0 = inside(paths, 0, 0) ? 0 : null;
    for (const t of ts) { if (r0 === null) r0 = t; else { out.push([r0, t]); r0 = null; } }
    return out;
  }
  const rotRect = (c, s, r0, r1, w) => [[[r0, -w], [r1, -w], [r1, w], [r0, w]].map(([u, v]) => ({ X: Math.round((u * c - v * s) * S), Y: Math.round((u * s + v * c) * S) }))];

  // radial: fins standing around the centre line, held by horizontal rings.
  // Each fin-ring crossing is a half-lap joint: the ring's slot opens to the outside, the fin's slot opens to the centre,
  // so the rings go on first and every fin slides in towards the middle.
  function buildRadial(tris, b, o) {
    const n = o.countR, m = Math.max(1, o.countZ || 3), t = o.thickness, slot = t + (o.clearance || 0);
    const tr = (o.tool || 0) / 2, fs = Math.min(5, Math.max(2.5, slot)), fl = b.min[2];
    // open centre, wide enough that the fins do not touch each other there
    const hole = o.hole > 0 ? o.hole : Math.max(4, Math.ceil((slot / 2) / Math.sin(Math.PI / n) + 2));
    const fins = [], rings = [];
    for (let i = 0; i < n; i++) {
      const a = 2 * Math.PI * i / n, ca = Math.cos(a), sa = Math.sin(a);
      const r = new Float64Array(tris.length);   // turn the mesh so this fin's direction is +x
      for (let k = 0; k < tris.length; k += 3) {
        const x = tris[k], y = tris[k + 1];
        r[k] = x * ca + y * sa; r[k + 1] = -x * sa + y * ca; r[k + 2] = tris[k + 2];
      }
      const paths = diff(floorCut(toPaths(sliceLoops(r, 1, 1.234e-5)), fl), rect(-1e5, -1e5, hole, 1e5));
      fins.push({ label: 'R' + (i + 1), axis: 'r', pos: a, paths, marks: [], warn: [], c: ca, s: sa });
    }
    const H = b.max[2] - fl;
    for (let k = 0; k < m; k++) {
      const zc = fl + H * (k + 1) / (m + 1);
      const paths = diff(toPaths(sliceLoops(tris, 2, zc + 1.234e-5)), circle(0, 0, hole, 48));
      rings.push({ label: 'Z' + (k + 1), axis: 2, pos: zc - t / 2, zc, paths, marks: [], warn: [] });
    }
    const cutF = fins.map(() => []), cutZ = rings.map(() => []), margin = Math.max(3, t * 3);
    fins.forEach((f, i) => rings.forEach((z, k) => {
      if (!f.paths.length || !z.paths.length) return;
      for (const [r0, r1] of rayInside(z.paths, f.c, f.s)) {
        if (r1 - r0 < 2 * t) continue;
        const rm = (r0 + r1) / 2;
        // fin (u = r, v = z): slot from the inner end out to the middle
        cutF[i].push(...rect(r0 - margin, z.zc - slot / 2, rm, z.zc + slot / 2), ...relief(z.zc - slot / 2, z.zc + slot / 2, rm, -1, o.relief, tr).map(p => p.map(q => ({ X: q.Y, Y: q.X }))));
        // ring: slot from the outer edge in to the middle, along the fin's direction
        cutZ[k].push(...rotRect(f.c, f.s, rm, r1 + margin, slot / 2));
        if (tr && o.relief && o.relief !== 'none') for (const q of relief(-slot / 2, slot / 2, rm, 1, o.relief, tr))
          cutZ[k].push(q.map(pt => { const v = pt.X / S, u = pt.Y / S; return { X: Math.round((u * f.c - v * f.s) * S), Y: Math.round((u * f.s + v * f.c) * S) }; }));
        f.marks.push({ u: rm + fs * 0.9 + tr, v: z.zc, text: z.label, size: fs });
        const lr = rm - fs * 0.9 - tr;
        z.marks.push({ u: lr * f.c, v: lr * f.s, text: f.label, size: fs });
      }
    }));
    fins.forEach((f, i) => { if (cutF[i].length) f.paths = diff(f.paths, cutF[i]); });
    rings.forEach((z, k) => { if (cutZ[k].length) z.paths = diff(z.paths, cutZ[k]); });
    return { parts: [...rings, ...fins].filter(p => p.paths.length), dowels: [], hole };
  }

  function build(tris, b, o) {
    const r = o.mode === 'interlock' ? buildInterlock(tris, b, o) : o.mode === 'radial' ? buildRadial(tris, b, o) : buildStacked(tris, b, o);
    for (const p of r.parts) {
      p.cut = offset(p.paths, (o.kerf || 0) / 2);
      p.area = p.paths.reduce((s, q) => s + C.Clipper.Area(q), 0) / S / S;
      p.islands = islands(p.cut).map(paths => ({ paths, bb: pathBounds(paths), spot: labelSpot(paths),
        marks: (p.marks || []).filter(m => inside(paths, m.u, m.v)) }));
    }
    return r;
  }

  // ---------- nesting into outers + holes ----------
  function islands(paths) {
    const outers = [], holes = [];
    for (const p of paths) (C.Clipper.Area(p) > 0 ? outers : holes).push(p);
    const res = outers.map(o => ({ list: [o], area: C.Clipper.Area(o) }));
    for (const h of holes) {
      let best = null;
      for (const r of res) if (C.Clipper.PointInPolygon(h[0], r.list[0]) !== 0 && (!best || r.area < best.area)) best = r;
      if (best) best.list.push(h);
    }
    return res.map(r => r.list);
  }
  function shapes(paths) {
    const outers = [], holes = [];
    for (const p of paths) (C.Clipper.Area(p) > 0 ? outers : holes).push(p);
    const res = outers.map(o => ({ outer: o, holes: [], area: C.Clipper.Area(o) }));
    for (const h of holes) {
      let best = null;
      for (const r of res) if (C.Clipper.PointInPolygon(h[0], r.outer) !== 0 && (!best || r.area < best.area)) best = r;
      if (best) best.holes.push(h);
    }
    return res.map(r => ({ outer: r.outer.map(q => [q.X / S, q.Y / S]), holes: r.holes.map(h => h.map(q => [q.X / S, q.Y / S])) }));
  }

  // ---------- layout ----------
  function layout(parts, sheet) {
    const { w: W, h: H, margin: m = 5, gap: g = 3 } = sheet;
    const items = parts.flatMap((p, pi) => p.islands.map((is, k) => ({ p, pi, k, is }))).map(({ pi, k, is }) => {
      const i = pi;
      let w = is.bb.x1 - is.bb.x0, h = is.bb.y1 - is.bb.y0, rot = false;
      const fits = (a, c) => a <= W - 2 * m && c <= H - 2 * m;
      if (!fits(w, h) && fits(h, w)) rot = true;
      else if (fits(h, w) && h > w && w <= H - 2 * m && h <= W - 2 * m) rot = true; // lay long side horizontal
      if (rot) [w, h] = [h, w];
      return { i, k, w, h, rot, over: !fits(w, h) };
    }).sort((a, b) => b.h - a.h);
    const sheets = [];
    let cur = null, x = 0, y = 0, rowH = 0;
    const newSheet = () => { cur = { items: [] }; sheets.push(cur); x = m; y = m; rowH = 0; };
    for (const it of items) {
      if (!cur) newSheet();
      if (it.over) { // own sheet
        const s = { items: [{ ...it, x: m, y: m }], over: true };
        sheets.push(s); continue;
      }
      if (x + it.w > W - m) { x = m; y += rowH + g; rowH = 0; }
      if (y + it.h > H - m) { newSheet(); }
      cur.items.push({ ...it, x, y });
      x += it.w + g; rowH = Math.max(rowH, it.h);
    }
    return sheets.filter(s => s.items.length);
  }

  // transform part point (mm, part coords) into sheet coords (y down)
  function placer(is, it) {
    const { x0, y0, x1, y1 } = is.bb;
    return it.rot
      ? (u, v) => [it.x + (v - y0), it.y + (u - x0)]
      : (u, v) => [it.x + (u - x0), it.y + (y1 - v)];
  }

  function sheetSVG(parts, s, sheet, o = {}) {
    const f = n => +n.toFixed(3);
    let body = '';
    for (const it of s.items) {
      const p = parts[it.i], is = p.islands[it.k], T = placer(is, it);
      let d = '';
      for (const path of is.paths) {
        d += path.map((q, k) => { const [x, y] = T(q.X / S, q.Y / S); return (k ? 'L' : 'M') + f(x) + ' ' + f(y); }).join('') + 'Z';
      }
      body += `<path d="${d}" fill="none" stroke="#ff0000" stroke-width="0.1"/>`;
      if (o.labels && is.spot) {
        const [x, y] = T(is.spot.x, is.spot.y);
        const fs = Math.max(2, Math.min(8, is.spot.d * 0.9));
        body += `<text x="${f(x)}" y="${f(y + fs * 0.35)}" font-family="Arial, sans-serif" font-size="${f(fs)}" text-anchor="middle" fill="#0000ff">${p.label}</text>`;
      }
      if (o.labels) for (const m of is.marks) {
        const [x, y] = T(m.u, m.v);
        body += `<text x="${f(x)}" y="${f(y + m.size * 0.35)}" font-family="Arial, sans-serif" font-size="${f(m.size)}" text-anchor="middle" fill="#0000ff">${m.text}</text>`;
      }
    }
    if (o.frame) body = `<rect x="0" y="0" width="${sheet.w}" height="${sheet.h}" fill="none" stroke="#999" stroke-width="0.2"/>` + body;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${sheet.w}mm" height="${sheet.h}mm" viewBox="0 0 ${sheet.w} ${sheet.h}">${body}</svg>`;
  }

  function sheetDXF(parts, s, sheet, o = {}) {
    const L = ['0', 'SECTION', '2', 'HEADER', '9', '$INSUNITS', '70', '4', '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES'];
    for (const it of s.items) {
      const p = parts[it.i], is = p.islands[it.k], T = placer(is, it);
      for (const path of is.paths) {
        L.push('0', 'LWPOLYLINE', '8', 'CUT', '62', '1', '90', String(path.length), '70', '1');
        for (const q of path) { const [x, y] = T(q.X / S, q.Y / S); L.push('10', x.toFixed(3), '20', (sheet.h - y).toFixed(3)); }
      }
      if (o.labels && is.spot) {
        const [x, y] = T(is.spot.x, is.spot.y);
        const fs = Math.max(2, Math.min(8, is.spot.d * 0.9));
        L.push('0', 'TEXT', '8', 'ENGRAVE', '62', '5', '10', x.toFixed(3), '20', (sheet.h - y).toFixed(3), '40', fs.toFixed(2), '1', p.label, '72', '1', '11', x.toFixed(3), '21', (sheet.h - y).toFixed(3));
      }
      if (o.labels) for (const m of is.marks) {
        const [x, y] = T(m.u, m.v), Y = (sheet.h - y - m.size * 0.35).toFixed(3);
        L.push('0', 'TEXT', '8', 'ENGRAVE', '62', '5', '10', x.toFixed(3), '20', Y, '40', m.size.toFixed(2), '1', m.text, '72', '1', '11', x.toFixed(3), '21', Y);
      }
    }
    L.push('0', 'ENDSEC', '0', 'EOF');
    return L.join('\n');
  }

  // ---------- randomize ----------
  // New construction settings; the model, height, sheet, kerf and labels in `keep` stay as they are.
  function randomParams(keep, rnd = Math.random) {
    const pick = a => a[Math.floor(rnd() * a.length)];
    const between = (a, b, step) => Math.round((a + rnd() * (b - a)) / step) * step;
    const p = { ...keep };
    p.mode = pick(['stacked', 'interlock', 'interlock', 'radial']);
    p.turn = between(0, 345, 15);
    p.thickness = pick([3, 3, 4, 4, 5, 6]);
    p.dowel = rnd() < 0.3 ? 0 : between(4, 10, 1);
    p.countA = between(3, 12, 1);
    p.countB = between(3, 12, 1);
    p.countR = between(3, 10, 1);
    p.countZ = between(2, 5, 1);
    p.clearance = +between(0.1, 0.4, 0.05).toFixed(2);
    return p;
  }

  return { S, prepare, bounds, sliceLoops, toPaths, rayIntervals, build, shapes, layout, sheetSVG, sheetDXF, placer, randomParams };
}
if (typeof module !== 'undefined') module.exports = makeSliceCore;
