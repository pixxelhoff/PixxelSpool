// The workshop the first film plays in: one long wall with a window, a bench, the shelf above it, reader, scale, monitor, the small computer and the printer.
// Everything stays where it is; only the camera moves.
Film.workshop = (root, { SP, grid, letter }) => {
  const { node, spool, tile } = Film, BENCH = 640, far = Film.group(root), cam = Film.group(root), g = cam.e;
  // behind: the wall with its window moves a little slower than the room, that gives depth
  node(far.e, `<div class="ws-window"><i></i><b></b><u></u><s></s></div>`).set({ x: 1300, y: 205 }); node(far.e, `<div class="ws-frame">${Film.logo}</div>`).set({ x: 2530, y: 210 });
  node(g, `<div class="ws-bench"><i></i><b></b><b></b><b></b><b></b><b></b><b></b></div>`).set({ x: 1300, y: BENCH + 200 });
  node(g, `<div class="ws-lamp"><i></i><b></b></div>`).set({ x: 900, y: -70 });
  const S = Film.shelf(g, { x: 60, y: 10, cols: 9, rows: 4, pitch: 56, lh: 124, sh: 102, pad: 6 }); S.n.set(S.mid);
  const sp = {}; grid.forEach((r, l) => r.forEach((i, p) => { if (i >= 0) sp[`${l}${p}`] = spool(g, SP[i][0]).fill(1 - ((l * 9 + p) * 37 % 60) / 100).set(S.at(l, p)); }));
  const back = document.createElement("div"); back.className = "pf-layer"; g.append(back);
  Film.ground(g, 96, 14).set({ x: 648, y: BENCH + 2 }); const NEO = Film.neo(g, 648, BENCH);
  // the monitor has 28 inches next to the spools of 20 cm: 1 mm is .51 units for everything here
  const MX = 740, MY = 366, MK = .42; Film.ground(g, 190, 16).set({ x: MX + 160, y: BENCH + 2 }); node(g, `<div class="ws-stand"></div>`).set({ x: MX + 160, y: 609, sx: .6, sy: 1.04 }); Film.monitor(g, MX, MY, MK);
  const app = Film.app(g, MX, MY, { k: MK, title: L("Cabinet"), colors: [SP[8][0], SP[10][0], "", SP[5][0]], next: L("Dry boxes") });
  Film.ground(g, 110).set({ x: 1180, y: BENCH + 2 }); const core = node(g, `<div class="ws-box">${Film.logo}<i></i></div>`).set({ x: 1180, y: BENCH - 27 });
  Film.ground(g, 300, 24).set({ x: 1650, y: BENCH + 3 }); const P = Film.printer(g, SP[1][0]).set({ x: 1650, y: BENCH - 150 }), A = Film.ams(g), bayAt = { x: 1650, y: BENCH - 300 - 75, s: 1 };
  Film.ground(g, 130).set({ x: 1355, y: BENCH + 2 }); node(g, Film.plant).set({ x: 1355, y: BENCH - 88 });
  const front = document.createElement("div"); front.className = "pf-layer";
  return { cam, far, g, S, sp, NEO, app, core, P, A, ams: bayAt, back, front, BENCH, close() { A.close(); A.set(bayAt); g.append(front); }, look(x, y, z) { cam.look(x, y, z); far.look(400 + (x - 400) * .94, 260 + (y - 260) * .94, z); } };
};
Film.plant = `<svg class="ws-plant" width="150" height="180" viewBox="0 0 150 180"><g class="lf">${[[74, 120, -52, 1], [76, 118, 48, 1], [74, 112, -20, 1.15], [76, 112, 18, 1.2], [75, 124, -80, .8], [76, 124, 78, .8], [75, 108, 0, 1.25]].map(([x, y, r, s], k) => `<path style="--k:${k}" transform="translate(${x} ${y}) rotate(${r}) scale(${s})" d="M0 8C-16-16-15-52 0-76 15-52 16-16 0 8z"/><path class="v" transform="translate(${x} ${y}) rotate(${r}) scale(${s})" d="M0 6V-64"/>`).join("")}</g><path class="pot" d="M44 118h62l-8 56a6 6 0 0 1-6 5H58a6 6 0 0 1-6-5z"/><path class="rim" d="M40 112h70v12H40z"/></svg>`;
