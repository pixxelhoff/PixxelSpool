// What stands in the films: spools, shelves, reader, printer and devices. One unit is 10 cm, a spool has a radius of 1.
(() => {
const { S, M, Q, rgb } = Film;
// colors with their place in the app (number and line as Bambu Lab has them)
Film.SP = () => [["#e5483e", L("Red"), "10200", "PLA Basic"], ["#ff7a1a", L("Orange"), "10300", "PLA Basic"], ["#f4c430", L("Yellow"), "10400", "PLA Basic"], ["#3fae5a", L("Green"), "10501", "PLA Basic"],
  ["#18a7b5", L("Cyan"), "10603", "PLA Basic"], ["#2f6fdb", L("Blue"), "10601", "PLA Basic"], ["#8b4fd8", L("Purple"), "10700", "PLA Basic"], ["#f06292", L("Pink"), "10203", "PLA Basic"],
  ["#f3f3ef", L("Jade White"), "10100", "PLA Basic"], ["#8fd3b6", L("Mint"), "10502", "PLA Matte"], ["#26262b", L("Black"), "11101", "PLA Matte"], ["#b9bcc4", L("Silver"), "10102", "PLA Basic"]];
const DARK = { col: rgb("#2c2d32"), rough: .42 }, DARKER = { col: rgb("#191a1d"), rough: .5 }, METAL = { col: rgb("#b9bbc2"), rough: .3, metal: 1 }, WOOD = { col: rgb("#d8b386"), rough: .55, kind: 5 }, BACK = { col: rgb("#b98f60"), rough: .7, kind: 5 };

// everything that can be drawn with renderer R; col is the accent color of the app
Film.things = (R, look) => {
  const has = {}, mesh = (k, f) => has[k] || (has[k] = R.mesh(f())), T = { look, DARK, METAL, WOOD };
  const put = (m, p, q, mat, s) => R.draw(m, M.pose(p, q, s), mat);
  // a part of something that stands at p, turned by q
  const part = (m, p, q, off, mat, turn) => { const A = M.pose(p, q), B = M.pose(off, turn); R.draw(m, M.mul(A, B), mat); };
  T.put = put; T.mesh = mesh;
  T.glow = (p, w, h, col, a, q) => put(mesh(`sheet${w}x${h}`, () => S.sheet(w, h)), p, q, { kind: 6, glow: col, alpha: a });

  const wheels = () => S.join(S.wheel(-.34, -.26), S.wheel(.26, .34)), wound = () => S.lathe([[.3, -.262], [1, -.262], [1, .262], [.3, .262]], 64, (r) => (r > .5 ? 1 : 0));
  const tape = () => S.join(S.lathe([[.31, .3405], [.455, .3405]], 48), S.lathe([[.455, -.3405], [.31, -.3405]], 48));
  // a spool: color, how full (1 = new), glow while it is the one that matters
  T.spool = ({ p, q, s = 1 }, hex, { fill = 1, glow = 0, alpha = 1 } = {}) => {
    const c = rgb(hex), r = Math.sqrt(.25 + .66 * fill), A = { alpha };
    put(mesh("wheels", wheels), p, q, { ...DARK, ...A, glow: glow ? c.map((v) => v * glow * .05) : null }, s);
    put(mesh("wound", wound), p, q, { col: c, rough: .36, kind: 1, fill: r, ...A, glow: glow ? c.map((v) => v * glow * .25) : null }, s);
    put(mesh("tape", tape), p, q, { col: rgb("#e9e7e1"), rough: .6, ...A }, s);
  };

  // a shelf: levels × places; x is its middle, z its front. Returns where the spools stand
  const PITCH = 2.14, LEVEL = 2.5, DEEP = 1.5;
  T.shelf = (levels, places, x = 0, z = 0) => {
    const w = places * PITCH + .16, h = levels * LEVEL, k = `${levels}x${places}`;
    const at = (l, n) => [x + (n - (places - 1) / 2) * PITCH, .16 + (levels - 1 - l) * LEVEL + 1.0, z - .1];      // level 0 is the top one
    const draw = () => {
      put(mesh("back" + k, () => S.box(w, h + .1, .06, .01)), [x, h / 2 + .08, z - DEEP / 2 - .2], null, BACK);
      for (let l = 0; l <= levels; l++) put(mesh("board" + k, () => S.box(w + .12, .13, DEEP, .035)), [x, .09 + l * LEVEL, z - .1], null, WOOD);
      [-1, 1].forEach((s) => put(mesh("side" + k, () => S.box(.13, h + .22, DEEP + .03, .035, 3, 1)), [x + s * (w / 2 + .05), h / 2 + .09, z - .1], null, WOOD));
    };
    return { at, draw, w, h, PITCH, LEVEL, x, z };
  };
  // the place of a spool that is away: a ring and a glow in the app's color
  T.slot = (p, a, s = 1, col = look.accent) => {
    if (a <= 0) return;
    T.glow([p[0], p[1], p[2] - .72], 3.4, 3.4, col, a * .85); put(mesh("ring", () => S.tube(Array.from({ length: 73 }, (_, k) => [.93 * Math.cos(k / 36 * Math.PI), .93 * Math.sin(k / 36 * Math.PI), 0]), .032, 8)), p, null, { col, glow: col.map((v) => v * 2.2 * a), rough: .4, shadow: false }, s);
  };

  // the reader: a flat puck with a ring of light; pulse 0…1 sends a wave over the table
  T.reader = (p, light, pulse = []) => {
    const up = Q.turn(-90), c = look.accent;
    put(mesh("puck", () => S.lathe([[0, 0], [1.05, 0], ...S.bend([1.05, .07], .07, -90, 0), ...S.bend([1.02, .19], .1, 0, 90), [0, .29]], 72)), p, up, DARK);
    put(mesh("puckring", () => S.lathe([[.82, 0], [.82, .012], [.74, .012], [.74, 0]], 72)), [p[0], p[1] + .285, p[2]], up, { col: c, glow: c.map((v) => v * (.5 + 4 * light)), shadow: false });
    if (light > .02) T.glow([p[0], p[1] + .34, p[2]], 4.6, 4.6, c, light * .35, up);
    pulse.forEach((k) => { if (k > 0 && k < 1) put(mesh("wave", () => S.lathe([[1, 0], [.955, .004], [.91, 0]], 72)), [p[0], p[1] + .35 + k * .5, p[2]], up, { col: c, glow: c.map((v) => v * 2), alpha: (1 - k) * .9 }, 1 + k * 1.5); });
  };

  // the printer with an AMS on top. done 0…1: how far the print is; t moves the head; door, ams spools as [[hex, fill, alpha], …]
  const PW = 4.7, PH = 4.7, PD = 4.2;
  T.printer = ([x, y, z], { done = 0, t = 0, on = 1, hex = "#ff7a1a", spools = [], lid = 1 } = {}) => {
    const b = (k, w, h, d, r, off, mat) => put(mesh("pr" + k, () => S.box(w, h, d, r)), [x + off[0], y + off[1], z + off[2]], null, mat);
    const body = { col: rgb("#3a3c42"), rough: .38, metal: .35 };
    b("bot", PW, .5, PD, .12, [0, .3, 0], body); b("top", PW, .34, PD, .12, [0, PH - .1, 0], body);
    [-1, 1].forEach((s) => { b("side", .22, PH - .3, PD, .07, [s * (PW / 2 - .11), PH / 2 + .05, 0], body); b("post", .3, PH - .5, .16, .06, [s * (PW / 2 - .24), PH / 2 + .08, PD / 2 - .08], DARKER); });
    b("back", PW - .2, PH - .3, .16, .04, [0, PH / 2 + .05, -PD / 2 + .1], { col: rgb("#26272b"), rough: .7 });
    b("lamp", PW - 1.2, .05, .1, .02, [0, PH - .36, PD / 2 - .5], { col: [1, 1, 1], glow: [2.6 * on, 2.5 * on, 2.3 * on], shadow: false });
    T.glow([x, y + PH / 2 + .4, z - PD / 2 + .22], 5.2, 5.4, [.9, .86, .78], .34 * on);
    const base = y + 1.0, H = 2.3, top = done * H;                                                      // the plate and the print
    b("bed", 3.2, .12, 3.0, .04, [0, .92, 0], { col: rgb("#5a5c63"), rough: .55, metal: .3 });
    b("sheet", 2.9, .03, 2.7, .015, [0, .995, 0], { col: rgb("#c9a24a"), rough: .5, metal: .4, glow: [.07 * on, .05 * on, .02 * on] });
    if (done > .003) put(mesh("vase", () => S.vase(H)), [x, base + .01, z], null, { col: rgb(hex), rough: .34, clip: top, glow: rgb(hex).map((v) => v * .28 * on) });
    const yh = base + top, hx = done > 0 && done < 1 ? Math.sin(t * 5.1) * .42 + Math.sin(t * 2.3) * .16 : .9, hz = done > 0 && done < 1 ? Math.cos(t * 4.3) * .42 : -.8;
    [-1, 1].forEach((s) => put(mesh("rail", () => S.tube([[0, 0, -PD / 2 + .2], [0, 0, PD / 2 - .3]], .05)), [x + s * (PW / 2 - .42), yh + .62, z], null, METAL));
    put(mesh("beam", () => S.tube([[-PW / 2 + .4, 0, 0], [PW / 2 - .4, 0, 0]], .06)), [x, yh + .62, z + hz], null, METAL);
    b("head", .74, .8, .7, .12, [hx, yh - y + .66, hz + .1], { col: rgb("#44464d"), rough: .35 }); b("badge", .3, .07, .02, .01, [hx, yh - y + .82, hz + .455], { col: look.accent, glow: look.accent, shadow: false });
    put(mesh("nozzle", () => S.lathe([[.04, 0], [.17, .16], [.17, .28]], 20)), [x + hx, yh, z + hz + .1], Q.turn(-90), METAL);
    b("glass", PW - .62, PH - .95, .05, .02, [0, PH / 2 + .1, PD / 2 - .03], { kind: 3, col: rgb("#9fb4c8"), alpha: .05 });
    // the AMS: a tray, four spools, a clear lid
    const ay = PH + .12, A = T.amsAt([x, y, z]);
    b("tray", 4.3, .95, 2.7, .22, [0, ay + .42, -.2], { col: rgb("#3a3c42"), rough: .4 }); b("slit", 3.9, .06, 2.3, .03, [0, ay + .9, -.2], DARKER);
    spools.forEach((s, k) => { if (s) T.spool({ p: A[k], q: Q.turn(0, 90), s: .84 }, s[0], { fill: s[1] ?? 1, alpha: s[2] ?? 1 }); });
    if (lid > 0) b("lid", 4.2, 1.55, 2.6, .5, [0, ay + 1.45 + (1 - lid) * 1.4, -.2 - (1 - lid) * .6], { kind: 3, col: rgb("#c9d6e2"), alpha: .05 * lid });
    return A;
  };
  T.amsAt = ([x, y, z]) => [0, 1, 2, 3].map((k) => [x + (k - 1.5) * .98, y + PH + 1.28, z - .2]);

  // devices: a screen in a frame
  T.phone = (p, q, tex) => { put(mesh("phone", () => S.slab(1.56, 3.24, .17, .3, .05)), p, q, { col: rgb("#54565e"), rough: .28, metal: .8 }); part(mesh("phonescr", () => S.face(1.45, 3.13, .25, .001)), p, q, [0, 0, .085], { kind: 2, tex, shadow: false, rough: .2 }); };
  T.tablet = (p, q, tex, s = 1) => { put(mesh("tablet", () => S.slab(5.0, 3.6, .16, .26, .05)), p, q, { col: rgb("#54565e"), rough: .28, metal: .8, shadow: s === 1 }, s); R.draw(mesh("tabletscr", () => S.face(4.74, 3.34, .15, .001)), M.mul(M.pose(p, q, s), M.pose([0, 0, .081])), { kind: 2, tex, shadow: false, rough: .2 }); };
  T.laptop = (p, q, tex) => {
    const alu = { col: rgb("#a9acb4"), rough: .32, metal: .85 }, up = M.mul(M.pose(p, q), M.mul(M.pose([0, .2, -2.1], Q.turn(-16)), M.pose([0, 2.1, 0])));
    part(mesh("lapbase", () => S.slab(6.4, 4.3, .18, .3, .05)), p, q, [0, .1, 0], alu, Q.turn(-90)); part(mesh("lapkeys", () => S.face(5.7, 2.0, .12)), p, q, [0, .197, -.65], { col: rgb("#2a2b2f"), rough: .7 }, Q.turn(-90));
    R.draw(mesh("lapscr", () => S.slab(6.4, 4.2, .12, .26, .04)), up, alu); R.draw(mesh("lappic", () => S.face(6.16, 3.94, .16, .001)), M.mul(up, M.pose([0, 0, .06])), { kind: 2, tex, shadow: false, rough: .2 });
  };
  T.floor = () => put(mesh("floor", () => S.sheet(160, 160, [0, 1, 0])), [0, 0, 0], null, { kind: 4 });
  T.wall = (z) => put(mesh("wall", () => S.sheet(160, 60)), [0, 29, z], null, { kind: 4 });
  return T;
};

// pictures for the screens, drawn as the app looks
Film.screen = (w, h, theme) => {
  const cv = Object.assign(document.createElement("canvas"), { width: w * 2, height: h * 2 }), g = cv.getContext("2d"), font = getComputedStyle(document.body).fontFamily; g.scale(2, 2);
  const box = (x, y, ww, hh, r, fill) => { g.beginPath(); g.roundRect(x, y, ww, hh, r); g.fillStyle = fill; g.fill(); };
  const text = (s, x, y, size, fill, weight = 400, max = 1e4, align = "left") => { g.textAlign = align; g.font = `${weight} ${size}px ${font}`; const l = g.measureText(s).width; if (l > max) g.font = `${weight} ${size * max / l}px ${font}`; g.fillStyle = fill; g.fillText(s, x, y); };
  const logo = (x, y, r) => { [0, 1, 2].forEach((k) => { g.beginPath(); g.arc(x, y, r * (1 - k * .27), 0, 7); g.lineWidth = r * .2; g.strokeStyle = theme.logo[k]; g.stroke(); }); };
  const ink = (hex) => { const [r, gr, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)); return .299 * r + .587 * gr + .114 * b > 158 ? "#111" : "#fff"; };
  const tile = (x, y, ww, hh, sp, slot, k = 1) => {
    if (!sp) { g.setLineDash([4, 4]); g.beginPath(); g.roundRect(x + .5, y + .5, ww - 1, hh - 1, 10 * k); g.strokeStyle = theme.line; g.stroke(); g.setLineDash([]); text(slot, x + 8 * k, y + 15 * k, 9.5 * k, theme.quiet); return; }
    box(x, y, ww, hh, 10 * k, sp[0]); const sh = g.createLinearGradient(0, y, 0, y + hh); sh.addColorStop(0, "#ffffff44"); sh.addColorStop(.45, "#ffffff08"); sh.addColorStop(1, "#00000018"); box(x, y, ww, hh, 10 * k, sh);
    const c = ink(sp[0]); g.globalAlpha = .75; text(slot, x + 8 * k, y + 15 * k, 9.5 * k, c); g.globalAlpha = 1; text(sp[2], x + 8 * k, y + 30 * k, 13 * k, c, 700); text(sp[1], x + 8 * k, y + hh - 9 * k, 11 * k, c, 500, ww - 16 * k);
  };
  return { cv, g, w, h, box, text, logo, tile, clear: () => box(0, 0, w, h, 0, theme.bg) };
};
})();
