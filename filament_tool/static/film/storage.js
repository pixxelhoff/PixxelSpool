// The film about setting up storages: every place is one, count its levels and slots, say what goes in, and the reserve.
Film.storage = (look) => {
  const { Q, V, part, keys, fly, ease } = Film, SP = Film.SP(), N = { cab: L("Cabinet"), rod: L("Rod"), box: L("Dry boxes"), res: L("Reserve") };
  const code = `${N.cab[0].toUpperCase()}‑2‑3`, BLUE = 5, NEW = 4;
  const CAB = [[0, 1, 2, 3, BLUE], [6, 7, 8, 9, 10], [11, 3, 1]], ROD = [2, 0, 9, 6, 1, 8, 3], BOX = [[3, 7, 5], [0, 10]], CX = -5.6, BX = 5.4, READ = [10.6, 0, 2.6], CRATE = [12.4, 0, -1.4];
  const build = (R, T) => {
    const { S, M, rgb } = Film, shelf = T.shelf(3, 5, CX, -1.9), B = rgb("#4c8dff"), G = look.theme, put = T.put, mesh = T.mesh;
    const rodAt = (k) => ({ p: [BX + (k - 3) * .98, 7.35, -2.1], q: Q.turn(0, 90) }), boxAt = (r, k) => ({ p: [BX + (k - 1) * 2.12, 1.22 + (1 - r) * 2.66, -1.9], q: Q.turn(0, 0, 25 * k + r * 40) });
    const box = (k, w, h, d, r, p, mat) => put(mesh(k, () => S.box(w, h, d, r)), p, null, mat);
    const spare = { p: [CRATE[0] - .55, 1.62, CRATE[2] + .1], q: Q.turn(12, 24, 0) }, HOLD = { p: [READ[0], 1.15, READ[2]], q: Q.turn(-74) }, emptied = { p: shelf.at(0, 4), q: Q.turn() };
    // the app on the tablet: the list of storages, and the cabinet while it is being counted
    const W = Film.screen(300, 214, G); let pic = null, drawn = "";
    const mini = (kind, x, y, w, h, n = 9, per = 9) => {
      const g = W.g, rows = { cab: CAB, rod: [ROD], box: [BOX[0], [...BOX[1], null]] }[kind].slice(0, n), cols = { cab: 5, rod: 7, box: 3 }[kind], u = Math.min(w / cols, h / Math.max(rows.length, kind === "cab" ? 3 : 1)), bw = u * cols, x0 = x + (w - bw) / 2, y0 = y + (h - u * rows.length) / 2; g.strokeStyle = G.quiet; g.lineWidth = Math.max(1, u * .07); g.lineCap = "round";
      rows.forEach((row, l) => { const yy = y0 + l * u; g.beginPath(); if (kind === "rod") { g.moveTo(x0 - 3, yy + u / 2); g.lineTo(x0 + bw + 3, yy + u / 2); } else { g.roundRect(x0 - 2, yy, bw + 4, u, 3); } g.stroke();
        row.slice(0, per).forEach((i, k) => { g.beginPath(); g.arc(x0 + (k + .5) * u, yy + u / 2, u * .37, 0, 7); if (i == null) { g.setLineDash([2, 2]); g.stroke(); g.setLineDash([]); return; } g.fillStyle = SP[i][0]; g.fill(); g.beginPath(); g.arc(x0 + (k + .5) * u, yy + u / 2, u * .13, 0, 7); g.fillStyle = G.card; g.fill(); }); });
    };
    const list = (t) => {
      W.clear(); W.text(L("Your storages"), 16, 31, 17, G.ink, 700, 268);
      [["cab", 13, 1.1], ["rod", 7, 2.4], ["box", 6, 3.7], ["res", 0, 34]].forEach(([k, n, at], j) => { const a = part(t, at, at + .5, ease.back), y = 44 + j * 41; if (t < at || (k === "res" && t < 30)) return; const g = W.g; g.save(); g.globalAlpha = Math.min(1, a); g.translate(150, y + 18); g.scale(.7 + .3 * a, .7 + .3 * a); g.translate(-150, -y - 18);
        W.box(12, y, 276, 36, 11, G.card); if (n) mini(k, 22, y + 5, 56, 26); else { W.box(38, y + 13, 24, 13, 2, "#c89a63"); } W.text(N[k], 92, y + 23, 14, G.ink, 700, n ? 94 : 180); if (n) W.text(L("{0} slots", n), 276, y + 23, 12.5, G.quiet, 500, 70, "right"); g.restore(); });
    };
    const card = (t) => {
      const lev = t < 10.6 ? 0 : t < 11.2 ? 1 : t < 11.8 ? 2 : 3, side = t < 12.8 ? 0 : Math.min(5, 1 + Math.floor((t - 12.8) / .36)); W.clear(); W.text(N.cab, 16, 31, 17, G.ink, 700, 268); W.box(12, 42, 276, 92, 13, G.card); if (lev) mini("cab", 30, 48, 240, 80, lev, side);
      [[L("Levels"), lev], [L("Spools side by side"), side]].forEach(([n, v], k) => { const y = 142 + k * 33; W.text(n, 18, y + 19, 13, G.ink, 500, 160); W.box(196, y, 92, 27, 13.5, G.card); W.text("−", 212, y + 19, 16, G.quiet, 500, 20, "center"); W.text("+", 272, y + 19, 16, G.accent, 600, 20, "center"); W.text(v || "–", 242, y + 19.5, 15, G.ink, 700, 30, "center"); });
    };
    const room = { at: [0, 3, 0], r: 15 };
    return (t) => {
      const labels = [], pill = (id, html, p, a, b, cls = "tag") => labels.push({ id, html, p, cls, o: part(t, a, a + .4, ease.lin) * (1 - part(t, b, b + .35, ease.lin)) });
      T.floor(); T.wall(-3.2); shelf.draw();
      // the toolbox takes two places of the lowest level
      const tb = [shelf.at(2, 3)[0] + 1.07, .16, -1.9]; box("tool", 3.5, 1.15, 1.1, .1, [tb[0], tb[1] + .6, tb[2]], { col: rgb("#c9483c"), rough: .35 }); box("toollid", 3.56, .3, 1.16, .08, [tb[0], tb[1] + 1.2, tb[2]], { col: rgb("#a8362c"), rough: .35 }); box("lock", .5, .34, .06, .02, [tb[0], tb[1] + 1.08, tb[2] + .6], T.METAL);
      put(mesh("grip", () => S.tube([[-.8, 0, 0], [-.74, .34, 0], [-.6, .44, 0], [.6, .44, 0], [.74, .34, 0], [.8, 0, 0]], .07)), [tb[0], tb[1] + 1.34, tb[2]], null, T.DARK);
      const push = part(t, 18.6, 19.2) * (1 - part(t, 22.2, 22.8)), worn = part(t, 34.6, 36.2, ease.lin), gone = part(t, 36.4, 37.2);
      CAB.forEach((row, l) => row.forEach((i, n) => {
        if (l === 0 && n === 4) return; const p = shelf.at(l, n); T.spool({ p: l === 1 && n === 2 ? [p[0], p[1], p[2] + .75 * push] : p, q: Q.turn(0, 0, l * 35 + n * 21) }, SP[i][0], { glow: l === 1 && n === 2 ? push * .6 : 0 });
      }));
      // the blue one is used up, its spare comes out of the crate
      if (gone < 1) T.spool({ p: V.add(emptied.p, [0, gone * .3, gone * 2.2]), q: Q.turn(0, 0, -worn * 720), s: 1 - gone * .999 }, SP[BLUE][0], { fill: Math.max(.0, 1 - worn) });
      T.spool(fly(part(t, 37.2, 39, ease.lin), spare, { p: shelf.at(0, 4), q: Q.turn(0, 0, 60) }, { up: 2.4, toward: 2.4 }), SP[BLUE][0], { glow: part(t, 36.6, 37) * (1 - part(t, 38.6, 39.4)) });
      T.slot(shelf.at(0, 4), part(t, 36.8, 37.2) * (1 - part(t, 38.8, 39.4)));
      // the rod on the wall
      [-1, 1].forEach((s) => { box("hook", .16, .5, 1.1, .05, [BX + s * 3.75, 7.5, -2.6], T.DARK); }); put(mesh("rod", () => S.tube([[-4.1, 0, 0], [4.1, 0, 0]], .13, 16)), [BX, 7.5, -2.1], null, T.METAL); ROD.forEach((i, k) => T.spool(rodAt(k), SP[i][0]));
      // two dry boxes with a clear front
      [0, 1].forEach((r) => { const y = .08 + (1 - r) * 2.66; box("boxfloor", 6.75, .12, 1.7, .05, [BX, y + .05, -1.9], { col: rgb("#dfe8f5"), rough: .5 }); box("boxlid", 7.0, .26, 1.95, .1, [BX, y + 2.42, -1.9], { col: B, rough: .32 }); BOX[r].forEach((i, k) => T.spool(boxAt(r, k), SP[i][0])); box("boxglass", 6.8, 2.3, 1.75, .12, [BX, y + 1.2, -1.9], { kind: 3, col: rgb("#8fb6f5"), alpha: .05 }); });
      // the crate, and a spool for it that nobody needs yet
      const [cx, , cz] = CRATE; [0, 1, 2].forEach((k) => [-1, 1].forEach((s) => { box("slatx", 4.0, .48, .1, .03, [cx, .34 + k * .58, cz + s * 1.35], T.WOOD); box("slatz", .1, .48, 2.6, .03, [cx + s * 1.95, .34 + k * .58, cz], T.WOOD); })); box("cratefloor", 3.9, .1, 2.7, .03, [cx, .1, cz], T.WOOD);
      T.spool({ p: [cx + 1.0, 1.3, cz + .1], q: Q.turn(0, 62, 0) }, SP[7][0]); T.spool({ p: [cx + .3, .6, cz - .5], q: Q.turn(-90) }, SP[2][0]);
      // a new spool on the reader finds its slot in the dry box
      const light = part(t, 26.2, 26.7) * (1 - part(t, 28.8, 29.4)); T.reader(READ, light, [0, .45, .9].map((d) => (t - 26.4 - d) / .9));
      if (t > 24.2) { const s = t < 28.2 ? { p: V.add(HOLD.p, [0, 7 * (1 - part(t, 24.4, 26, ease.out)) + .05 * Math.sin(t * 2.4), 0]), q: Q.mul(HOLD.q, Q.axis([0, 0, 1], t * .5)) } : fly(part(t, 28.2, 30, ease.lin), { p: HOLD.p, q: Q.mul(HOLD.q, Q.axis([0, 0, 1], 14.1)) }, boxAt(1, 2), { up: .9, toward: 2.2 }); T.spool(s, SP[NEW][0], { glow: light }); }
      T.slot(boxAt(1, 2).p, part(t, 27.2, 27.7) * (1 - part(t, 29.8, 30.4))); T.slot([shelf.at(1, 2)[0], shelf.at(1, 2)[1], shelf.at(1, 2)[2] + .95 * push], push, 1.14);

      const num = (n, s) => `<em>${n}</em>${esc(s)}`, top = shelf.h + .75;
      pill("cab", num(1, N.cab), [CX, top, -1.2], 1.1, 8.2, "tag place"); pill("rod", num(2, N.rod), [BX, 9.0, -1.9], 2.4, 8.2, "tag place"); pill("box", num(3, N.box), [BX, 5.75, -.9], 3.7, 8.2, "tag place");
      [0, 1, 2].forEach((l) => pill("l" + l, l + 1, [CX - shelf.w / 2 - .2, shelf.at(l, 0)[1], -1.0], 10.6 + l * .6, l === 1 ? 21.8 : l === 2 ? 14.9 : 12.4, "num"));
      [0, 1, 2, 3, 4].forEach((n) => pill("n" + n, n + 1, [shelf.at(0, n)[0], shelf.at(0, n)[1], -1.0], 12.8 + n * .36, 15, "num"));
      [0, 1, 2].forEach((n) => pill("b" + n, n + 1, [shelf.at(2, n)[0], shelf.at(2, n)[1], -1.0], 15.6 + n * .4, 17.8, "num"));
      pill("code", `<b>${code}</b>`, [shelf.at(1, 2)[0], shelf.at(1, 2)[1] + 1.45, 0], 19, 22.2, "tag accent");
      pill("pla", "<b>PLA</b>", [CX, top, -1.2], 23.8, 32.6, "tag"); pill("pla2", "<b>PLA</b>", [BX, 9.0, -1.9], 24.1, 32.6, "tag"); pill("petg", "<b>PETG</b>", [BX, 5.75, -.9], 24.4, 32.6, "tag accent");
      pill("new", `<i style="background:${SP[NEW][0]}"></i><b>PETG</b>`, [READ[0], 2.75, READ[2]], 26.6, 28.4, "tag"); pill("res", `<b>${esc(N.res)}</b>`, [CRATE[0], 3.2, CRATE[2] + 1], 33.6, 40.6, "tag accent");

      const cam = {
        eye: keys(t, [[0, [-3, 6.6, 27.5]], [8.4, [3, 6, 26.6]], [10.4, [-3.2, 5, 17.4]], [17, [-2.4, 4.4, 16.8]], [22.4, [-4.4, 4.9, 15.2]], [24.6, [2.6, 6.2, 25.6]], [26.4, [8.6, 4.8, 18.6]], [30.4, [7.4, 4.8, 18.2]], [33.4, [7.4, 5.6, 22.4]], [41, [5.2, 5.2, 21.4]]]),
        at: keys(t, [[0, [.4, 4, 0]], [8.4, [1.2, 4, 0]], [10.4, [-3.6, 3.9, -1]], [17, [-3.6, 3.7, -1]], [22.4, [-5.2, 4, -1]], [24.6, [1.2, 4.2, 0]], [26.4, [6.9, 3.6, 0]], [30.4, [6.4, 3.6, -.4]], [33.4, [5.6, 4, -.4]], [41, [5.2, 4, -.4]]]), fov: 34,
      };
      // the tablet stays in the corner of the picture: it goes with the camera
      const show = part(t, .4, 1.4, ease.out) * (1 - part(t, 17.6, 18.6)), z = V.norm(V.sub(cam.eye, cam.at)), x = V.norm(V.cross([0, 1, 0], z)), y = V.cross(z, x);
      if (show > 0) {
        const key = t < 9.4 ? "a" + Math.min(43, Math.floor(t * 10)) : t < 14.8 ? "c" + Math.floor(t * 10) : "c"; if (key !== drawn) { (key[0] === "a" ? list : card)(t); pic = R.picture(W.cv, pic); drawn = key; }
        const p = V.add(cam.eye, V.add(V.mul(z, -11), V.add(V.mul(x, 3.05), V.mul(y, -1.72 - 5 * (1 - show)))));
        T.tablet(p, Q.mul(Q.axis([0, 1, 0], Math.atan2(z[0], z[2]) - .16), Q.turn(-Math.asin(z[1]) * 57.3 - 4)), pic, .74);
      }
      room.at = keys(t, [[8.4, [.5, 3, 0]], [10.4, [-4, 3, 0]], [22.4, [-4, 3, 0]], [24.6, [1, 3, 0]]]); room.r = keys(t, [[8.4, 17], [10.4, 12], [22.4, 12], [24.6, 17]]);
      return { cam, room, labels };
    };
  };
  return {
    build, last: L("Start with your first storage. More follow with <b>“Add another storage”</b>."),
    scenes: [{ name: L("Your storages"), from: 0, to: 9 }, { name: N.cab, from: 9, to: 23 }, { name: L("Materials"), from: 23, to: 32.8 }, { name: N.res, from: 32.8, to: 41 }],
    caps: [[0, L("A cabinet, a rod, dry boxes: for PixxelSpool <b>each place is a storage of its own.</b>"), 6], [9, L("Start with one, for example the cabinet: <b>count the levels, then the spools side by side.</b>"), 14.7],
      [15, L("The toolbox takes up space at the bottom? Then this level simply has <b>only 3 slots.</b>"), 17.3], [18.4, L("Now every slot has an address. <b>C‑2‑3</b> means: cabinet, level 2, slot 3."), 21],
      [23, L("For each storage you say <b>what goes in</b>. A new PETG spool then finds its slot in the dry box."), 28], [32.8, L("What has no slot goes in <b>the reserve</b>. Is a spool used up, PixxelSpool reminds you of the spare."), 38.2]],
  };
};
