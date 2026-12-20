// Shapes for the films: each is a list of corners (place, normal, extra) and triangles. The extra: u, v (or a mark) and how open the place is (1 = fully lit).
(() => {
const S = Film.S = {}, { V } = Film, TAU = Math.PI * 2;
const make = () => {
  const o = { v: [], i: [], n: 0 };
  o.p = (p, n, u = 0, w = 0, ao = 1) => { o.v.push(...p, ...n, u, w, ao); return o.n++; };
  o.quad = (a, b, c, d) => o.i.push(a, b, c, a, c, d);
  // four corners with one normal
  o.face = (P, n, ao = 1, u = 0, w = 0) => o.quad(...P.map((p) => o.p(p, n, u, w, ao)));
  return o;
};
S.join = (...list) => { const v = [], i = []; let n = 0; list.forEach((m) => { for (const x of m.v) v.push(x); for (const x of m.i) i.push(x + n); n += m.v.length / 9; }); return { v, i }; };
S.move = (m, dx, dy, dz) => { const v = m.v.slice(); for (let k = 0; k < v.length; k += 9) { v[k] += dx; v[k + 1] += dy; v[k + 2] += dz; } return { v, i: m.i }; };
// a profile [[radius, place along the axis, openness], …] turned around z; corners stay sharp
S.lathe = (pts, seg = 48, mark = null) => {
  const o = make();
  for (let k = 0; k + 1 < pts.length; k++) {
    const [r0, z0, a0 = 1] = pts[k], [r1, z1, a1 = 1] = pts[k + 1], l = Math.hypot(r1 - r0, z1 - z0) || 1, nr = (z1 - z0) / l, nz = -(r1 - r0) / l, row = [];
    for (let j = 0; j <= seg; j++) { const t = j / seg * TAU, c = Math.cos(t), s = Math.sin(t), n = [c * nr, s * nr, nz];
      row.push([o.p([r0 * c, r0 * s, z0], n, mark ? mark(r0) : 0, 0, a0), o.p([r1 * c, r1 * s, z1], n, mark ? mark(r1) : 0, 0, a1)]); }
    for (let j = 0; j < seg; j++) o.quad(row[j][0], row[j + 1][0], row[j + 1][1], row[j][1]);
  }
  return o;
};
// the rounded edge of a profile: from a to b around the corner c
S.bend = (c, r, from, to, n = 4) => Array.from({ length: n + 1 }, (_, k) => { const t = (from + (to - from) * k / n) * Math.PI / 180; return [c[0] + r * Math.cos(t), c[1] + r * Math.sin(t)]; });
// a box with rounded edges, its middle at 0. grainY: the wood runs upwards
S.box = (w, h, d, r = .05, seg = 3, grainY = 0) => {
  const o = make(), half = [w / 2, h / 2, d / 2]; r = Math.min(r, ...half);
  [[0, 1, 2], [1, 2, 0], [2, 0, 1]].forEach(([a, b, c]) => [-1, 1].forEach((s) => {
    const N = 2 * seg + 2, grid = [], line = (k, q) => { const t = k <= seg ? -1 : 1, j = k <= seg ? seg - k : k - seg - 1, g = j / seg * Math.PI / 4; return [t, Math.tan(g), q]; };
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const [ta, ga] = line(i), [tb, gb] = line(j), n = [0, 0, 0], p = [0, 0, 0];
      n[a] = ta * ga; n[b] = tb * gb; n[c] = s; const nn = V.norm(n);
      p[a] = ta * (half[a] - r) + nn[a] * r; p[b] = tb * (half[b] - r) + nn[b] * r; p[c] = s * (half[c] - r) + nn[c] * r;
      grid.push(o.p(p, nn, 0, grainY));
    }
    for (let i = 0; i < N - 1; i++) for (let j = 0; j < N - 1; j++) { const q = grid[0] + i * N + j; s > 0 ? o.quad(q, q + N, q + N + 1, q + 1) : o.quad(q, q + 1, q + N + 1, q + N); }
  }));
  return o;
};
// a rounded plate in x and y (phone, tablet): front with u, v for its picture
const round = (w, h, r, seg = 8) => { const p = []; [[1, 1, 0], [-1, 1, 90], [-1, -1, 180], [1, -1, 270]].forEach(([x, y, a]) => { for (let k = 0; k <= seg; k++) { const t = (a + 90 * k / seg) * Math.PI / 180; p.push([x * (w / 2 - r) + r * Math.cos(t), y * (h / 2 - r) + r * Math.sin(t), Math.cos(t), Math.sin(t)]); } }); return p; };
S.face = (w, h, r, z = 0) => { const o = make(), P = round(w, h, r), c = o.p([0, 0, z], [0, 0, 1], .5, .5), q = P.map(([x, y]) => o.p([x, y, z], [0, 0, 1], x / w + .5, y / h + .5)); q.forEach((k, j) => o.i.push(c, k, q[(j + 1) % q.length])); return o; };
S.slab = (w, h, d, r, b = .03) => {
  const o = make(), rings = [[b, -d / 2, -1, 0], [b * .3, -d / 2 + b * .3, -.7, .7], [0, -d / 2 + b, 0, 1], [0, d / 2 - b, 0, 1], [b * .3, d / 2 - b * .3, .7, .7], [b, d / 2, 1, 0]].map(([inset, z, nz, ns]) => round(w - 2 * inset, h - 2 * inset, r - inset).map(([x, y, nx, ny]) => o.p([x, y, z], V.norm([nx * ns, ny * ns, nz]))));
  for (let k = 0; k + 1 < rings.length; k++) rings[k].forEach((a, j) => { const n = (j + 1) % rings[k].length; o.quad(a, rings[k][n], rings[k + 1][n], rings[k + 1][j]); });
  [[-1, rings[0]], [1, rings[5]]].forEach(([s, ring]) => { const c = o.p([0, 0, s * d / 2], [0, 0, s]); ring.forEach((a, j) => o.i.push(c, a, ring[(j + 1) % ring.length])); });
  return o;
};
S.sheet = (w, h, n = [0, 0, 1]) => { const o = make(), flat = n[1] > .5, P = [[-1, -1], [1, -1], [1, 1], [-1, 1]]; o.quad(...P.map(([x, y]) => o.p(flat ? [x * w / 2, 0, -y * h / 2] : [x * w / 2, y * h / 2, 0], n, x / 2 + .5, y / 2 + .5))); return o; };
// a tube along points
S.tube = (pts, r, seg = 10) => {
  const o = make(), rows = pts.map((p, k) => { const d = V.norm(V.sub(pts[Math.min(k + 1, pts.length - 1)], pts[Math.max(k - 1, 0)])), a = V.norm(V.cross(Math.abs(d[1]) > .9 ? [1, 0, 0] : [0, 1, 0], d)), b = V.cross(d, a);
    return Array.from({ length: seg }, (_, j) => { const t = j / seg * TAU, n = V.add(V.mul(a, Math.cos(t)), V.mul(b, Math.sin(t))); return o.p(V.add(p, V.mul(n, r)), n); }); });
  for (let k = 0; k + 1 < rows.length; k++) for (let j = 0; j < seg; j++) o.quad(rows[k][j], rows[k][(j + 1) % seg], rows[k + 1][(j + 1) % seg], rows[k + 1][j]);
  return o;
};
// one side of a spool: a wheel with windows, the filament shows through them
S.wheel = (z0, z1) => {
  const o = make(), N = 6, R = [.27, .47, .84, 1], A = []; const e = .028;
  for (let k = 0; k < N; k++) { const a = k / N * TAU; [-.17, -.06, .06, .17].forEach((d) => A.push([a + d, d < .16])); for (let j = 1; j < 5; j++) A.push([a + .17 + (TAU / N - .34) * j / 5, false]); }
  const P = (r, t, z) => [r * Math.cos(t), r * Math.sin(t), z];
  A.forEach(([t0, spoke], k) => {
    const t1 = k + 1 < A.length ? A[k + 1][0] : A[0][0] + TAU;
    for (let b = 0; b < 3; b++) {
      const open = b === 1 && !spoke, r0 = R[b], r1 = b === 2 ? R[3] - e : R[b + 1];
      if (open) {
        const q = (r, s) => o.quad(...[[t0, z0], [t1, z0], [t1, z1], [t0, z1]].map(([t, z]) => o.p(P(r, t, z), [s * Math.cos(t), s * Math.sin(t), 0], 0, 0, .7))); q(R[1], 1); q(R[2], -1); continue;
      }
      [[z0, -1], [z1, 1]].forEach(([z, s]) => o.quad(...[[r0, t0], [r1, t0], [r1, t1], [r0, t1]].map(([r, t]) => o.p(P(r, t, z), [0, 0, s]))));
    }
    const wall = (t, s) => o.face([P(R[1], t, z0), P(R[2], t, z0), P(R[2], t, z1), P(R[1], t, z1)], [-Math.sin(t) * s, Math.cos(t) * s, 0], .7);
    const before = A[(k + A.length - 1) % A.length][1]; if (before !== spoke) wall(t0, spoke ? -1 : 1);
    // the rounded rim and the inside of the hole
    const rim = [[R[3] - e, z0, 0, -1], [R[3], z0 + e, 1, 0], [R[3], z1 - e, 1, 0], [R[3] - e, z1, 0, 1]];
    for (let j = 0; j < 3; j++) o.quad(...[[rim[j], t0], [rim[j], t1], [rim[j + 1], t1], [rim[j + 1], t0]].map(([[r, z, nr, nz], t]) => o.p(P(r, t, z), V.norm([nr * Math.cos(t), nr * Math.sin(t), nz]))));
    o.quad(...[[t0, z0], [t1, z0], [t1, z1], [t0, z1]].map(([t, z]) => o.p(P(R[0], t, z), [-Math.cos(t), -Math.sin(t), 0], 0, 0, .6)));
  });
  return o;
};
// a twisted vase: what the printer prints
S.vase = (h = 1.5, rows = 60, seg = 72) => {
  const o = make(), at = (k, j) => { const y = k / rows, t = j / seg * TAU, r = (.36 + .2 * Math.sin(y * 3.4 + .35) + .045 * Math.cos(6 * (t + y * 1.6))) * (1 - .12 * y); return [r * Math.cos(t), y * h, r * Math.sin(t)]; };
  for (let k = 0; k <= rows; k++) for (let j = 0; j <= seg; j++) { const a = V.sub(at(k, j + .5), at(k, j - .5)), b = V.sub(at(Math.min(k + .5, rows), j), at(Math.max(k - .5, 0), j)); o.p(at(k, j), V.norm(V.cross(b, a))); }
  for (let k = 0; k < rows; k++) for (let j = 0; j < seg; j++) { const q = k * (seg + 1) + j; o.quad(q, q + seg + 1, q + seg + 2, q + 1); }
  return o;
};
})();
