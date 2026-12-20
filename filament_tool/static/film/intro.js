// The film of the setup assistant: one spool from the mess on the table to its slot, into the printer and onto the shopping list.
Film.intro = (look) => {
  const { Q, part, keys, fly, ease } = Film, SP = Film.SP(), O = 1, B = 5;                 // O: the orange spool the film is about, B: the blue one that runs low
  const KIND = (typeof hostKind === "function" ? hostKind() : "") || "", slot = (l, n) => `S‑${l + 1}‑${n + 1}`;
  const home = { pi: L("PixxelSpool runs at your home: <b>on your Raspberry Pi.</b>"), mac: L("PixxelSpool runs at your home: <b>on your Mac.</b>"), windows: L("PixxelSpool runs at your home: <b>on your Windows PC.</b>"),
    haapp: L("PixxelSpool runs at your home: <b>right in your Home Assistant.</b>"), docker: L("PixxelSpool runs at your home: <b>on your server.</b>") }[KIND] || L("PixxelSpool runs at your home: <b>on a Raspberry Pi, a Mac or a Windows PC.</b>");
  // the spools: color, level and place in the shelf, and how they lie around at the start (x, height, z, turned x/y/z)
  const LIST = [
    [O, 0, 1, [1.9, .34, 4.3], [-90, 20, 0]], [0, 0, 0, [-5.2, .34, 1.2], [-90, 0, 0]], [2, 0, 2, [-5.0, 1.02, 1.35], [-90, 40, 0]], [3, 0, 3, [4.9, 1, .6], [0, 35, 0]], [4, 0, 4, [-2.5, .34, 1.1], [-90, 70, 0]], [B, 0, 5, [-2.7, 1.02, 1.0], [-90, 10, 0]],
    [6, 1, 0, [-5.1, 1.7, 1.15], [-90, 80, 0]], [7, 1, 1, [2.6, 1, .2], [0, -28, 10]], [8, 1, 2, [-4.1, 1, 4.0], [0, 52, 0]], [9, 1, 3, [5.3, .34, 3.4], [-90, 0, 0]], [0, 1, 4, [0, 1, .3], [0, 14, 0]],
    [10, 2, 0, [5.1, 1.02, 3.5], [-90, 30, 0]], [11, 2, 1, [-1.6, .34, 3.7], [-90, 30, 0]], [3, 2, 2, [7.3, .34, 1.6], [-90, 0, 0]], [7, 2, 3, [-7.4, 1, 2.2], [0, 70, 0]],
  ];
  const READ = [0, 0, 5.6], PR = [11.6, 0, -1.2], HOLD = { p: [0, 1.15, 5.6], q: Q.turn(-74, 0, 0) };
  const T0 = 11, GAP = .36;                        // from here on the others follow, one after the other
  const build = (R, T) => {
    const shelf = T.shelf(3, 6, 0, -2.6), ams = T.amsAt(PR), spots = LIST.map(([, l, n]) => ({ p: shelf.at(l, n), q: Q.turn(0, 0, l * 40 + n * 23) })), lie = LIST.map(([, , , p, r]) => ({ p, q: Q.turn(...r) }));
    // the order in which they go to the reader: what lies on top first
    const order = [6, 9, 2, 5, 11, 8, 3, 7, 1, 10, 13, 4, 12, 14], at = Object.fromEntries(order.map((k, j) => [k, T0 + j * GAP]));
    const G = look.theme, W = { tablet: Film.screen(450, 317, G), laptop: Film.screen(620, 397, G), phone: Film.screen(195, 421, G) }, pic = {};
    const grid = (s, x, y, w, h, cols, rows, k) => { const gap = 8 * k, tw = (w - gap * (cols - 1)) / cols, th = (h - gap * (rows - 1)) / rows; for (let l = 0; l < rows; l++) for (let n = 0; n < cols; n++) { const q = LIST.find((e) => e[1] === l && e[2] === n); s.tile(x + n * (tw + gap), y + l * (th + gap), tw, th, q && SP[q[0]], `S-${l + 1}-${n + 1}`, k); } };
    const head = (s, x, y, k) => { s.logo(x + 11 * k, y, 10 * k); s.text("PixxelSpool", x + 28 * k, y + 5 * k, 15 * k, G.ink, 700); };
    const desk = (s, side) => { s.clear(); if (side) { s.box(0, 0, side, s.h, 0, G.card); head(s, 14, 26, .95); [L("Storage"), L("Printer"), L("Print"), L("Shopping"), L("Statistics")].forEach((n, k) => { if (!k) s.box(8, 48, side - 16, 28, 14, G.accent + "26"); s.text(n, 20, 67 + k * 32, 12.5, k ? G.quiet : G.accent, k ? 500 : 700, side - 34); }); } else { head(s, 16, 24, .95); }
      s.text(L("Storage"), side + 18, side ? 36 : 62, 19, G.ink, 700); grid(s, side + 18, side ? 52 : 78, s.w - side - 36, s.h - (side ? 70 : 96), 6, 3, .86); };
    desk(W.laptop, 138); desk(W.tablet, 0); pic.laptop = R.picture(W.laptop.cv); pic.tablet = R.picture(W.tablet.cv);
    // the phone: first the message, then the shopping list, at last the storage like the others
    const phone = (t) => {
      const s = W.phone, w = s.w, a = part(t, 32, 32.7, ease.back), b = part(t, 34.7, 35.3), c = part(t, 39.6, 40.2), g = s.g; s.clear();
      if (b < 1) { s.text("9:41", w / 2, 96, 46, G.ink, 600, 1e4, "center"); g.save(); g.globalAlpha = Math.min(1, a * 1.5); g.translate(w / 2, 170 - 60 * (1 - a)); g.scale(.9 + .1 * a, .9 + .1 * a); g.translate(-w / 2, -170);
        s.box(10, 132, w - 20, 78, 18, G.card); g.strokeStyle = G.line; g.lineWidth = 1; g.beginPath(); g.roundRect(10, 132, w - 20, 78, 18); g.stroke(); s.logo(31, 154, 10); s.text("PixxelSpool", 47, 158, 10.5, G.quiet, 600); s.text(L("now"), w - 22, 158, 10, G.quiet, 400, 40, "right");
        s.text(L("Filament running low"), 22, 181, 13, G.ink, 700, w - 44); s.text(`${SP[B][1]}: ${L("{0} g left", 80)}`, 22, 199, 12.5, G.quiet, 400, w - 44); g.restore(); }
      if (b > 0) { g.save(); g.translate(w * (1 - b), 0); s.clear(); head(s, 16, 44, .9); s.text(L("Shopping list"), 16, 88, 19, G.ink, 700, w - 32);
        [[B, "1×"], [10, "2×"], [8, "1×"]].forEach(([i, n], k) => { const y = 106 + k * 62, pop = k ? 1 : part(t, 35.4, 35.9, ease.back); g.save(); g.translate(w / 2, y + 26); g.scale(.6 + .4 * pop, .6 + .4 * pop); g.translate(-w / 2, -y - 26); g.globalAlpha = Math.min(1, pop);
          s.box(12, y, w - 24, 53, 14, G.card); s.box(19.5, y + 7.5, 38, 38, 10.5, G.line); s.box(20, y + 8, 37, 37, 10, SP[i][0]); s.text(SP[i][1], 67, y + 24, 13, G.ink, 700, w - 110); s.text(SP[i][3], 67, y + 40, 11, G.quiet, 400, w - 110); s.text(n, w - 22, y + 31, 12.5, k ? G.quiet : G.accent, 700, 40, "right"); g.restore(); }); g.restore(); }
      if (c > 0) { g.save(); g.globalAlpha = c; s.clear(); head(s, 16, 44, .9); s.text(L("Storage"), 16, 86, 19, G.ink, 700); grid(s, 14, 100, w - 28, 250, 3, 3, .78); s.box(20, s.h - 54, w - 40, 38, 19, G.card); [0, 1, 2, 3].forEach((k) => s.box(39 + k * 34, s.h - 42, 14, 14, 7, k ? G.quiet : G.accent)); g.restore(); }
    };
    let drawn = null; const room = { at: [0, 2, 0], r: 12 };
    return (t) => {
      const labels = [], used = part(t, 22.6, 28.4, ease.lin), away = part(t, 19.6, 19.9);
      T.floor(); shelf.draw();
      // the reader comes up out of the table and goes again
      const ry = -.45 + .45 * part(t, 4.2, 5.2) - .5 * part(t, 17, 18), flow = t > T0 && t < T0 + order.length * GAP + 1;
      if (ry > -.4) T.reader([READ[0], ry, READ[2]], part(t, 6.6, 7) * (1 - part(t, 9, 9.6)) + (flow ? .55 + .35 * Math.sin(t * 17) : 0), [0, .45, .9].map((d) => (t - 6.9 - d) / .9).concat(flow ? [((t - T0) % .72) / .72] : []));
      LIST.forEach(([i, l, n], k) => {
        let P, fill = 1, glow = 0;
        if (k === 0) {                                          // the one the film is about
          if (t < 9.1) { P = fly(part(t, 5.2, 6.8, ease.lin), lie[0], HOLD, { up: 1.3 }); if (t > 6.6) { P.p[1] += Math.sin((t - 6.6) * 2.4) * .05; P.q = Q.mul(P.q, Q.axis([0, 0, 1], (t - 6.6) * .5 * part(t, 6.6, 7.4))); } glow = part(t, 6.8, 7.2) * (1 - part(t, 9, 9.4)); }
          else if (t < 19.8) P = fly(part(t, 9.1, 10.7, ease.lin), { p: HOLD.p, q: Q.mul(HOLD.q, Q.axis([0, 0, 1], 1.25)) }, spots[0], { up: 1.2, toward: .8 });
          else { P = fly(part(t, 19.8, 21.6, ease.lin), spots[0], { p: ams[0], q: Q.turn(0, 90), s: .84 }, { up: 1.1, toward: 3.2 }); P.q = Q.mul(P.q, Q.axis([0, 0, 1], -used * 9)); fill = 1 - .42 * used; }
        } else {
          const s = at[k]; P = t < s + .62 ? fly(part(t, s, s + .62, ease.lin), lie[k], { p: [0, 1.3, 5.3], q: Q.turn(-60) }, { up: 1.2 }) : fly(part(t, s + .62, s + 1.5, ease.lin), { p: [0, 1.3, 5.3], q: Q.turn(-60) }, spots[k], { up: 1.3, toward: .6 });
          if (t < 1.2) P = { ...P, p: [P.p[0], P.p[1] + Math.abs(Math.sin(t * 5 + k)) * .03 * (1.2 - t), P.p[2]] };
        }
        T.spool(P, SP[i][0], { fill, glow });
      });
      // its slot: found, and later kept while it is away
      T.slot(shelf.at(0, 1), Math.max(part(t, 8, 8.6) * (1 - part(t, 10.3, 10.9)), away * (1 - part(t, 38, 39)) * .8) * (.85 + .15 * Math.sin(t * 4)));
      labels.push({ id: "name", cls: "tag", html: `<i style="background:${SP[O][0]}"></i><b>${esc(SP[O][1])}</b> ${SP[O][3]}`, p: [0, 2.75, 5.6], o: part(t, 7, 7.4, ease.lin) * (1 - part(t, 8.9, 9.2)) });
      labels.push({ id: "slot", cls: "tag accent", html: `<b>${slot(0, 1)}</b>`, p: [shelf.at(0, 1)[0], shelf.at(0, 1)[1] + 1.35, -2], o: part(t, 8.3, 8.7, ease.lin) * (1 - part(t, 10.4, 10.8)) });
      labels.push({ id: "kept", cls: "tag accent", html: `<b>${slot(0, 1)}</b> ${esc(L("reserved"))}`, p: [shelf.at(0, 1)[0], shelf.at(0, 1)[1], -2], o: part(t, 20, 20.4, ease.lin) * (1 - part(t, 21.8, 22.2)) });
      // the printer
      if (t > 15) {
        const done = part(t, 22.6, 28.4, ease.lin), low = .1;
        T.printer(PR, { done, t: t * 1.6, hex: SP[O][0], on: part(t, 18.6, 19.4), spools: [null, [SP[8][0], .8], [SP[10][0], .6], [SP[B][0], low]] });
        if (done > 0 && done < 1) T.glow([PR[0], PR[1] + 1.1 + done * 2.3, PR[2] + 1], 1.6, 1.6, Film.rgb("#ffb36b"), .3);
        labels.push({ id: "left", cls: "tag", html: `<i style="background:${SP[O][0]}"></i><b>${L("{0} g left", 1000 - Math.round(used * 36) * 10)}</b>`, p: [ams[0][0] - 1.9, ams[0][1] + .9, ams[0][2]], o: part(t, 21.8, 22.3, ease.lin) * (1 - part(t, 29.2, 29.6)) });
      }
      // the phone: in front of the printer, later beside the other devices
      if (t > 30) {
        const key = t < 36.6 || (t > 39.4 && t < 40.4) ? t : t < 39 ? 37 : 41; if (key !== drawn) { phone(key); pic.phone = R.picture(W.phone.cv, pic.phone); drawn = key; }
        const up = part(t, 30.4, 31.9, ease.out), down = part(t, 39.6, 41.6), tap = part(t, 34.2, 34.45) * (1 - part(t, 34.5, 34.8));
        const A = { p: [8.7 + .06 * Math.sin(t), -2.6 + 6.0 * up + .05 * Math.sin(t * 1.3), 7.2 - tap * .12], q: Q.turn(-4 - tap * 2, 14 + 2 * Math.sin(t * .7), -2) }, Z = { p: [10.1, 1.66, 6.2], q: Q.turn(-12, -14, 0) };
        const P = down > 0 ? fly(part(t, 39.6, 41.6, ease.lin), A, Z, { up: .4 }) : A; T.phone(P.p, P.q, pic.phone);
        if (tap > 0) T.glow([P.p[0], P.p[1] + .25, P.p[2] + .25], 1.2, 1.2, look.accent, tap * .7, P.q);
      }
      if (t > 40) { const a = part(t, 40.2, 41.8, ease.out), b = part(t, 40.8, 42.4, ease.out); T.laptop([4.2, 0, 5.4 + (1 - a) * 14], Q.turn(0, 4), pic.laptop); T.tablet([-2.2, 1.8, 6.6 + (1 - b) * 14], Q.turn(-16, 14), pic.tablet); }
      if (t > 40) T.put(T.mesh("vase", () => Film.S.vase(2.3)), [8.2, 0, 7 + (1 - part(t, 41, 42.6, ease.out)) * 14], null, { col: Film.rgb(SP[O][0]), rough: .34 });
      const cam = {
        eye: keys(t, [[0, [-6.5, 7.4, 19.5]], [5, [-3.4, 5.6, 17.4]], [6.9, [-2.4, 3.9, 12.4]], [7.8, [-2.1, 3.9, 12.2]], [9.3, [-1.6, 5.2, 19.4]], [16.8, [1.4, 5.4, 19.8]], [20.4, [1.8, 5.2, 18.8]], [22.6, [10.6, 5.6, 15.6]], [29.8, [14.4, 4.6, 13.2]], [31.8, [9.4, 4.5, 15.2]], [39.4, [8.6, 4.4, 14.8]], [43, [3.4, 6.2, 25.6]], [50, [5.8, 5.6, 25]]]),
        at: keys(t, [[0, [-.4, 2.6, 0]], [5, [0, 2.3, 1.4]], [6.9, [.1, 1.5, 5]], [7.8, [.1, 1.6, 5]], [9.3, [0, 3.4, 0]], [16.8, [0, 3.5, 0]], [20.4, [.8, 3.6, -.6]], [22.6, [10.6, 3.9, -1.2]], [29.8, [11.4, 3.6, -1.2]], [31.8, [10, 3.5, 1]], [39.4, [9.8, 3.5, 1]], [43, [3.7, 3.2, 0]], [50, [3.6, 3.1, 0]]]),
        fov: 34,
      };
      room.at = keys(t, [[18, [0, 2, 0]], [20.4, [4, 2, 0]], [22.6, [8, 3, 0]], [39.4, [8, 3, 0]], [43, [4, 2, 0]]]); room.r = keys(t, [[18, 12.5], [20.4, 16], [22.6, 12], [39.4, 12], [43, 16]]);
      return { cam, room, labels };
    };
  };
  return {
    build, last: L("Now let's set everything up together."),
    scenes: [{ name: L("Sort"), from: 0, to: 19 }, { name: L("Printer"), from: 19, to: 30 }, { name: L("Shopping list"), from: 30, to: 39.5 }, { name: L("Devices"), from: 39.5, to: 50 }],
    // when a text appears, the text, and the moment that shows it without motion
    caps: [[0, L("Lots of spools, all over the place. <b>Can you still keep track?</b>"), 2], [5.2, L("Hold a spool to the reader: <b>PixxelSpool recognizes it and shows you its slot.</b>"), 8.9],
      [13.2, L("This is your storage in PixxelSpool: <b>clear and always up to date.</b>"), 18.4], [19, L("A spool goes into the AMS: <b>its slot stays reserved</b>, and PixxelSpool counts what you print."), 26],
      [30, L("Running low? <b>You get a message</b>, and the color goes onto the shopping list."), 37], [39.5, home, 43.4], [44.2, KIND === "haapp" ? L("You open it in Home Assistant, <b>on your PC, tablet and phone.</b> The interface adapts to every device.") : L("You use it in the browser, <b>on your PC, tablet and phone.</b> The interface adapts to every device."), 49]],
  };
};
