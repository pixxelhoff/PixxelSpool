// The film of the setup assistant: what PixxelSpool knows, how a spool gets in, the AMS and printing, buying more, the overview, the devices.
Film.intro = () => {
  const { part, show, fly, mix, ease, node, pill, card, row, dot, who, tile, spool } = Film, SP = Film.SP(), O = 1, B = 5;                  // O: the orange spool the film is about, B: the blue one that runs low
  const KIND = (typeof hostKind === "function" ? hostKind() : "") || "", CAB = Film.letter(), slot = (l, p) => `${CAB}‑${l + 1}‑${p + 1}`, left = (g) => L("{0} g left", g), money = (v, d = 2) => v.toLocaleString(LOCALE, { style: "currency", currency: "EUR", minimumFractionDigits: d, maximumFractionDigits: d });
  const GRID = [[0, 3, 8, O, 5, 2, 10, 7, 4], [10, 6, 10, 9, 0, 11, 3, 8, 12], [2, 13, 7, 4, 10, 1, 8, 6, 5]];

  // 1 ---- the shelf at home turns into the storage in the app, spool by spool
  const known = (root) => {
    const cam = Film.group(root), win = Film.win(root, 760, 480), g = cam.e, S = Film.shelf(g, { x: 105, y: 41, cols: 9, rows: 3, pitch: 61, lh: 142 }), list = GRID.flatMap((r, l) => r.map((i, p) => ({ i, l, p, d: (p + l * 2.2) * .085, sp: spool(g, SP[i][0]) })));
    const tiles = list.map((q) => tile(root, SP[q.i], { w: 46, h: 92 })), nums = [0, 1, 2].map((l) => pill(root, String(l + 1), "plain")), title = node(root, `<h3 class="pf-title">${esc(L("Cabinet"))}</h3>`), ask = [[1, 0], [1, 2], [2, 4]].map(([l, p]) => ({ l, p, n: pill(g, "?", "num") }));
    const info = card(root, `${who(SP[O])}${row(L("Slot"), slot(0, 3))}${row(L("Remaining"), "640 g")}<span class="pf-bar" style="margin:12px 2px 2px"><i style="width:64%"></i></span>${row(L("Price"), money(18.99))}`, 250);
    const at = (l, p) => ({ x: 71 + p * 51, y: 206 + l * 106 });
    return (t) => {
      const z = part(t, 0, 4.6, ease.io), m = part(t, 7.6, 9.6); cam.look(mix(330, 400, z), mix(330, 262, z), mix(1.5, 1.06, z)); cam.fade(1 - part(t, 8.6, 9.6)); S.n.set({ ...S.mid });
      win.set({ x: 400, y: 260, s: mix(.96, 1, m), o: part(t, 7.8, 8.8) });
      list.forEach((q, k) => {
        const A = S.at(q.l, q.p), b = at(q.l, q.p), k1 = part(t, 7.9 + q.d, 9.1 + q.d), fx = 400 + (A.x - 400) * 1.06, fy = 260 + (A.y - 262) * 1.06; q.sp.fill(k === 3 ? .64 : 1 - ((k * 37) % 70) / 100).set({ ...A, o: 1 - part(t, 8 + q.d, 8.5 + q.d) });
        const pick = q.l === 0 && q.p === 3, on = part(t, 12.2, 12.6) * (pick ? 1 : 0); tiles[k].set({ x: mix(fx, b.x, k1), y: mix(fy, b.y, k1), sx: mix(.9, 1, k1), sy: mix(1.4, 1, k1), s: 1 + .08 * on, o: part(t, 8 + q.d, 8.5 + q.d) }); if (pick) { tiles[k].on("", "lit", on > .5); tiles[k].e.style.zIndex = 1; }
      });
      ask.forEach((q, k) => { const a = S.at(q.l, q.p), o = part(t, 3.6 + k * .5, 4 + k * .5, ease.back) * (1 - part(t, 7.2, 7.6)); q.n.set({ x: a.x, y: a.y, s: Math.max(.01, o) * 1.15, o }); });
      title.set({ x: 92, y: 120, o: part(t, 9.2, 9.8) }); nums.forEach((n, l) => n.set({ x: 30, y: at(l, 0).y, o: part(t, 9.4, 10) }));
      info.set({ x: mix(690, 645, part(t, 12.4, 13.2, ease.out)), y: 290, o: part(t, 12.4, 13) });
    };
  };

  // 2 ---- the reader: a Bambu spool by its own chip, the slot for it, and a sticker for the others
  const scan = (root) => {
    const R = Film.reader(root), one = card(root, `${who(SP[O])}${row(L("Material"), "PLA")}${row(L("Weight"), `${(1).toLocaleString(LOCALE, { minimumFractionDigits: 2 })} kg`)}<div class="pf-row goto"><span>${esc(L("Slot"))}</span><b>${slot(0, 3)}</b></div>`, 330), ok = pill(root, `${Film.check}${esc(L("Recognized"))}`);
    const room = Film.group(root), g = room.e, S = Film.shelf(g, { x: 345, y: 88, cols: 6, rows: 2, pitch: 61, lh: 142 }), ring = node(g, `<i class="pf-ring" style="width:52px;height:122px"></i>`), there = pill(g, slot(0, 3), "accent big");
    GRID.slice(0, 2).forEach((r, l) => r.slice(0, 6).forEach((i, p) => { if (l || p !== 3) spool(g, SP[i][0]).set(S.at(l, p)); })); S.n.set(S.mid);
    const hero = spool(root, SP[O][0]), own = spool(root, "#14a69a"), tag = node(root, `<div class="pf-nfc"><svg viewBox="0 0 60 60"><path d="M30 8a22 22 0 1 0 22 22M30 15a15 15 0 1 0 15 15M30 22a8 8 0 1 0 8 8"/></svg></div>`);
    const form = card(root, `<h5>${esc(L("Other brand"))}</h5>${[[L("Material"), "PETG"], [L("Color"), `${dot("#14a69a")} ${esc(L("Turquoise"))}`], [L("Empty weight"), "230 g"]].map(([k, v]) => `<div class="pf-row"><span>${esc(k)}</span><b>${v}</b></div>`).join("")}`, 330), fr = [...form.e.querySelectorAll(".pf-row b")], RX = 205, RY = 412, Z = 1.75, LY = RY - 56;
    return (t) => {
      const gone = part(t, 17.6, 18.4), lit = Math.max(show(t, 2.6, 4.4, .3), show(t, 24, 25.6, .3)), back = part(t, 18.4, 19.2);
      R.set({ x: RX, y: RY, s: 1.4 }, lit, t);
      const D = { x: RX, y: -110, s: Z }, F = { x: RX, y: LY, r: 90, s: Z }, T = { ...S.at(0, 3) };
      const pose = t < 8.6 ? fly(part(t, .4, 2.4, ease.lin), D, F, 0) : fly(part(t, 11, 12.9, ease.lin), F, T, 70); hero.set({ ...pose, o: 1 - gone });
      one.set({ x: mix(600, 560, part(t, 3.6, 4.5, ease.out)) , y: 262, s: mix(.96, 1, part(t, 3.6, 4.5, ease.out)), o: part(t, 3.6, 4.2) * (1 - part(t, 9.8, 10.3)) }); one.on(".goto", "hot", t > 8.8); one.css(".goto", "transform", `scale(${(1 + .06 * Math.sin(Math.PI * part(t, 8.8, 9.4, ease.lin))).toFixed(3)})`);
      ok.set({ x: RX, y: 190, s: mix(.8, 1, part(t, 3.2, 3.6, ease.back)), o: show(t, 3.2, 8, .3) });
      room.fade(part(t, 10, 10.7) * (1 - gone)); room.look(400, 260, 1); const a = S.at(0, 3), pul = .75 + .25 * Math.sin(t * 5); ring.set({ x: a.x, y: a.y, o: part(t, 10.5, 10.9) * (1 - part(t, 12.9, 13.4)) * pul }); there.set({ x: a.x, y: 62, s: mix(.7, 1, part(t, 10.6, 11.1, ease.back)), o: part(t, 10.6, 10.9) * (1 - gone) });
      // any other brand: lie down, a sticker on top, then the same way
      const ow = t < 22.8 ? fly(part(t, 18.4, 20, ease.lin), { x: RX, y: -110, s: Z }, { x: RX, y: 270, r: 90, s: Z }, 0) : fly(part(t, 22.8, 23.8, ease.lin), { x: RX, y: 270, r: 90, s: Z }, F, 0); own.set({ ...ow, o: back });
      const st = part(t, 20.2, 21.8); tag.set({ x: RX, y: t < 22.8 ? mix(96, 229, st) : mix(229, LY - 41, part(t, 22.8, 23.8)), s: mix(1.5, 1.3, st), sy: mix(1, .1, part(st, .45, 1, ease.lin)), o: part(t, 19.4, 19.9) });
      form.set({ x: mix(600, 560, part(t, 21.8, 22.6, ease.out)), y: 262, o: part(t, 21.8, 22.4) }); fr.forEach((b, k) => { b.style.opacity = part(t, 22.6 + k * .6, 23 + k * .6).toFixed(2); });
    };
  };

  // 3 ---- into the AMS, the check before, counting while it prints, and back
  const print = (root) => {
    const P = Film.printer(root, SP[O][0]), A = Film.ams(root), app = card(root, `<h5>${esc(L("Storage"))}</h5>`, 330), C = [[0, 3, 8, O, 5], [10, 6, 11, 9, 0], [2, 13, 7, 4, 10]], cell = (l, p) => ({ x: 81 + p * 60, y: 185 + l * 88 });
    const empty = tile(root, null, { w: 52, h: 78, name: slot(0, 3) }), ring = node(root, `<i class="pf-ring" style="width:60px;height:86px"></i>`), all = C.flatMap((r, l) => r.map((i, p) => ({ l, p, n: tile(root, SP[i], { w: 52, h: 78 }) })));
    const kept = pill(root, `${slot(0, 3)} · ${esc(L("reserved"))}`, "accent"), others = [[0, 8, .8], [1, 10, .6], [3, B, .3]].map(([k, i, f]) => ({ k, n: spool(root, SP[i][0]).fill(f) })), hero = spool(root, SP[O][0]); A.close();
    const check = card(root, `<div class="pf-ok">${Film.check}<b>${esc(L("Enough filament"))}</b></div><span class="pf-bar two"><i></i><u></u></span>${row(L("Needed"), "140 g")}${row(L("In the AMS"), "640 g")}`, 330), count = card(root, `${who(SP[O])}<p class="pf-big"></p><span class="pf-bar"><i></i></span>`, 330);
    return (t) => {
      const X = 600, pr = part(t, 15.4, 16.6), low = (1 - part(t, 24.6, 25.8)), p = pr * low, ay = mix(300, 118, p), used = part(t, 17, 24.4, ease.lin), g = Math.round(640 - 140 * used), pos = { x: X, y: ay, s: 1 };
      P.set({ x: X, y: mix(640, 352, p), o: p }); P.done(used, t, t > 17 && t < 24.4); A.set(pos, t > 4.6 && t < 26.6 ? 2 : -1);
      const bay = A.bay(pos, 2), home = { ...cell(0, 3), s: .67 }, inn = part(t, 2.2, 4.2, ease.lin), out = part(t, 26.8, 28.8, ease.lin), gone = t > 2 && t < 28.7, lp = out > 0 ? fly(out, bay, home, 80) : fly(inn, home, bay, 90); hero.fill(g / 1000).set({ ...lp, o: gone ? 1 : 0 });
      others.forEach((q) => q.n.set(A.bay(pos, q.k)));
      const mid = show(t, -1, 8.6) + part(t, 25.2, 25.8), c = Math.min(1, mid); app.css("", "height", "330px"); app.set({ x: 201, y: 262, o: c }); all.forEach((q) => { const me = q.l === 0 && q.p === 3; q.n.set({ ...cell(q.l, q.p), s: me && out === 1 ? 1 + .12 * Math.sin(Math.PI * part(t, 28.7, 29.2, ease.lin)) : 1, o: c * (me ? (gone ? 0 : 1) : 1) }); });
      empty.set({ ...cell(0, 3), o: c * (gone ? 1 : 0) }); kept.set({ x: cell(0, 3).x - 20, y: 112, s: mix(.8, 1, part(t, 4.4, 4.9, ease.back)), o: show(t, 4.4, 8.4, .3) }); ring.set({ ...cell(0, 3), o: show(t, 25.8, 28.6, .3) * (.75 + .25 * Math.sin(t * 5)) });
      check.set({ x: 205, y: mix(290, 262, part(t, 9, 9.8, ease.out)), o: show(t, 9, 15.8) }); check.css(".two i", "width", (64 * part(t, 9.6, 10.6)).toFixed(1) + "%"); check.css(".two u", "width", (14 * part(t, 10.8, 11.6)).toFixed(1) + "%");
      count.set({ x: 205, y: 262, o: show(t, 16.4, 24.8) }); count.text(".pf-big", left(g)); count.css(".pf-bar i", "width", (g / 10).toFixed(1) + "%");
    };
  };

  // 4 ---- running low, the shopping list, and the parcel
  const buy = (root) => {
    const A = Film.ams(root), sp = [[0, 8, .8], [1, 10, .6], [2, O, .5], [3, B, .07]].map(([k, i, f]) => ({ k, n: spool(root, SP[i][0]).fill(f) })); A.close(); const low = pill(root, `${dot(SP[B][0])} ${left(60)}`, "warn");
    const item = ([i, n]) => `<div class="it"><i style="background:${SP[i][0]}"></i><div><b>${esc(SP[i][1])}</b><span>${esc(SP[i][3])}</span></div><em>${n}×</em></div>`;
    const ph = Film.phone(root, `<div class="pane"><p class="clock">9:41</p><div class="pf-msg"><img src="static/logo.svg?v=5" alt=""><div><b>${esc(L("Filament running low"))}</b><span>${esc(SP[B][1])}: ${left(60)}</span></div></div></div><div class="pane list">${Film.brand}<h5>${esc(L("Shopping list"))}</h5>${[[B, 1], [10, 2], [8, 1]].map(item).join("")}</div>`), tap = Film.tap(root), its = [...ph.e.querySelectorAll(".it")];
    const R = Film.reader(root), box = node(root, `<div class="pf-parcel"><u></u><u></u><i></i></div>`), news = [B, 10, 8].map((i) => spool(root, SP[i][0])), front = node(root, `<div class="pf-parcel front"><i></i><b></b></div>`), got = card(root, `<h5>${esc(L("Delivery"))}</h5>${[[B, 17.49, slot(0, 4)], [10, 19.2, slot(1, 0)], [8, 17.49, slot(1, 7)]].map(([i, p, s]) => `<div class="pf-row">${dot(SP[i][0])}<b>${money(p)}</b><b class="sl">${s}</b></div>`).join("")}`, 320), rows = [...got.e.querySelectorAll(".pf-row")];
    return (t) => {
      const a = 1 - part(t, 14.6, 15.3), b = part(t, 15, 15.8), pos = { x: 245, y: 290, o: a }; A.set(pos); sp.forEach((q) => q.n.set({ ...A.bay(pos, q.k), o: a })); const bx = A.bay(pos, 3); low.set({ x: bx.x - 20, y: 166, s: mix(.7, 1, part(t, .9, 1.4, ease.back)) * (1 + .03 * Math.sin(t * 4)), o: show(t, .9, 14.4) });
      const up = part(t, 1.6, 2.6, ease.out), m = part(t, 2.9, 3.5, ease.back), ls = part(t, 8.2, 8.9); ph.set({ x: 600, y: mix(820, 266, up), o: a });
      ph.css(".pf-msg", "transform", `translateY(${((1 - m) * 70).toFixed(1)}px) scale(${(.85 + .15 * m - .04 * show(t, 7.75, 7.9, .12)).toFixed(3)})`); ph.css(".pf-msg", "opacity", Math.min(1, m * 1.4).toFixed(2)); ph.css(".list", "transform", `translateX(${((1 - ls) * 100).toFixed(1)}%)`);
      tap(t, 7.8, 630, 250); its.forEach((e, k) => { const o = k ? 1 : part(t, 9.2, 9.8, ease.back); e.style.transform = `scale(${(.7 + .3 * o).toFixed(3)})`; e.style.opacity = Math.min(1, o).toFixed(2); });
      // the parcel: each spool once over the reader
      const PX = 152, PY = 392, RX = 376; box.set({ x: PX, y: mix(PY - 60, PY, b), o: b }); front.set({ x: PX, y: mix(PY - 60, PY, b) + 22, o: b }); let lit = 0; R.set({ x: RX, y: 452, o: b }, [0, 1, 2].reduce((m2, k) => Math.max(m2, show(t, 17.2 + k * 2, 17.9 + k * 2, .25)), 0), t);
      news.forEach((n, k) => { const s = 16.2 + k * 2, H = { x: PX - 52 + k * 52, y: PY - 34 }, F = { x: RX, y: 418, r: 90 }, Z = { x: 585, y: 600, r: 180, s: .6 }; const q = t < s + 1.5 ? fly(part(t, s, s + 1.1, ease.lin), H, F, 120) : fly(part(t, s + 1.5, s + 2.3, ease.lin), F, { x: 610, y: 190 + k * 54, r: 0, s: .25 }, 30); n.set({ ...q, o: b * (1 - part(t, s + 2, s + 2.3)) }); });
      got.set({ x: 620, y: 250, o: part(t, 15.6, 16.2) }); rows.forEach((e, k) => { const s = 16.2 + k * 2 + 2.1, o = part(t, s, s + .4, ease.back); e.querySelectorAll("b").forEach((q) => { q.style.opacity = Math.min(1, o).toFixed(2); }); e.classList.toggle("in", o > .5); });
    };
  };

  // 5 ---- the overview: numbers by themselves, and a hint when a spool should be dried
  const facts = (root) => {
    const win = Film.win(root, 760, 480, 4), kp = [[L("In storage"), (k) => String(Math.round(27 * k))], [L("Filament"), (k) => (21.4 * k).toLocaleString(LOCALE, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + " kg"], [L("Stock value"), (k) => money(Math.round(468 * k), 0)]].map(([n, f]) => ({ f, n: card(root, `<p class="pf-k">${esc(n)}</p><p class="pf-v"></p>`, 226, "flat") }));
    const V = [.34, .5, .42, .7, .58, .86, .64, .95, .78, 1, .72, .88], ch = card(root, `<p class="pf-k">${esc(L("Filament used"))}</p><div class="pf-cols">${V.map((v, k) => `<i style="height:${v * 100}%;--k:${k}"></i>`).join("")}</div>`, 718, "flat"), bars = [...ch.e.querySelectorAll("i")];
    const sp = spool(root, SP[4][0]), drops = [0, 1, 2, 3, 4, 5].map(() => node(root, `<svg class="pf-drop" viewBox="0 0 24 24"><path d="M12 3c3.5 4.5 6 7.6 6 11a6 6 0 0 1-12 0c0-3.4 2.5-6.5 6-11z"/></svg>`)), dry = card(root, `${who(SP[4])}<div class="pf-row"><span>${esc(L("Opened"))}</span><b class="wk"></b></div><div class="pf-row hum"><span>${esc(L("Humidity"))}</span><b></b></div>`, 360), tip = pill(root, `${esc(L("Dry it now"))}`, "warn big");
    return (t) => {
      const o = 1 - part(t, 8.8, 9.6), q = part(t, 9.2, 10); win.set({ x: 400, y: 260, o }); kp.forEach((k, i) => { const u = part(t, .5 + i * .2, 1.3 + i * .2, ease.out); k.n.set({ x: 154 + i * 246, y: mix(160, 138, u), o: o * u }); k.n.text(".pf-v", k.f(part(t, .8 + i * .2, 3 + i * .2, ease.out))); });
      ch.set({ x: 400, y: mix(350, 332, part(t, 1.4, 2.2, ease.out)), o: o * part(t, 1.4, 2) }); bars.forEach((e, k) => { e.style.transform = `scaleY(${part(t, 2 + k * .12, 3 + k * .12, ease.out).toFixed(3)})`; });
      const wk = Math.max(0, Math.min(4, Math.floor((t - 10.6) / .75))), wet = part(t, 10.4, 14, ease.lin); sp.fill(.72).set({ x: 190, y: 270, s: mix(1.9, 2.2, q), o: q }); drops.forEach((d, k) => { const u = (t * .32 + k / 6) % 1, a = k * 2.4; d.set({ x: 190 + Math.cos(a) * mix(170, 40, u), y: 270 + Math.sin(a) * mix(190, 70, u), s: mix(.7, 1.1, u), o: q * Math.sin(u * Math.PI) * mix(.25, 1, wet) }); });
      dry.set({ x: 555, y: 215, o: q }); dry.text(".wk", Lp(wk, "{0} week", "{0} weeks")); dry.text(".hum b", Math.round(38 + 19 * wet) + " %"); tip.set({ x: 555, y: 400, s: mix(.7, 1, part(t, 14, 14.5, ease.back)), o: part(t, 14, 14.3) });
    };
  };

  // 6 ---- where it runs, and on which devices it is used
  const home = { pi: L("PixxelSpool runs at your home: <b>on your Raspberry Pi.</b>"), mac: L("PixxelSpool runs at your home: <b>on your Mac.</b>"), windows: L("PixxelSpool runs at your home: <b>on your Windows PC.</b>"),
    haapp: L("PixxelSpool runs at your home: <b>right in your Home Assistant.</b>"), docker: L("PixxelSpool runs at your home: <b>on your server.</b>") }[KIND] || L("PixxelSpool runs at your home: <b>on a Raspberry Pi, a Mac or a Windows PC.</b>");
  const devices = (root) => {
    const house = node(root, `<svg class="pf-house" width="300" height="250" viewBox="0 0 300 250"><path d="M150 14L286 122h-28v106a14 14 0 0 1-14 14H56a14 14 0 0 1-14-14V122H14z"/></svg>`), core = node(root, `<div class="pf-core2"><img src="static/logo.svg?v=5" alt=""></div>`);
    const mini = (c, r, w, h, seed = 0) => `<div class="pf-mini" style="grid-template-columns:repeat(${c},1fr)">${Array.from({ length: c * r }, (_, k) => { const i = GRID[Math.floor(k / c) % 3][(k % c + seed) % 9]; return `<i style="height:${h}px;background:${SP[i][0]}"></i>`; }).join("")}</div>`;
    const lap = node(root, `<div class="pf-lap"><div class="scr">${Film.brand}${mini(9, 3, 0, 48)}</div><u></u></div>`), tab = node(root, `<div class="pf-tab"><div class="scr">${Film.brand}${mini(6, 3, 0, 46)}</div></div>`), ph = Film.phone(root, `<div class="pane">${Film.brand}<div style="height:10px"></div>${mini(4, 5, 0, 56)}</div>`);
    return (t) => {
      const a = part(t, .2, 1, ease.out), up = part(t, 7.2, 8.4), o = 1 - part(t, 7.2, 8); house.set({ x: 400, y: 236, s: mix(.9, 1, a), o: a * o }); core.set({ x: 400, y: 284, s: mix(.6, 1, part(t, .6, 1.2, ease.back)) * (1 + .025 * Math.sin(t * 3)), o: part(t, .6, .9) * o });
      const b = part(t, 7.6, 9, ease.out), c = part(t, 8, 9.4, ease.out), d = part(t, 8.4, 9.8, ease.out); lap.set({ x: 400, y: mix(330, 222, b), s: mix(.9, 1, b), o: part(t, 7.6, 8.4) }); tab.set({ x: mix(60, 166, c), y: 350, s: mix(.9, 1, c), o: part(t, 8, 8.8) }); ph.set({ x: mix(760, 676, d), y: 348, s: mix(.56, .62, d), o: part(t, 8.4, 9.2) });
    };
  };

  const sc = []; let at = 0; const scene = (name, len, build) => { sc.push({ name, from: at, to: at += len, build }); }, caps = [], say = (off, s, still) => { const f = sc.at(-1).from; caps.push([f + off, s, f + still]); };
  scene(L("Storage"), 17.5, known);
  say(0, L("Lots of spools. <b>Which color is where, and how much is left on it?</b>"), 6); say(7.6, L("PixxelSpool knows every single one: <b>its color, its slot and what is left.</b>"), 15);
  scene(L("NFC reader"), 27.5, scan);
  say(0, L("Put a spool on the <b>NFC reader</b>. PixxelSpool recognizes Bambu Lab spools <b>by the chip inside.</b>"), 6); say(8.4, L("It tells you right away where the spool goes: <b>put it in the slot, done.</b>"), 14); say(17.8, L("Spools of other brands get an <b>NFC sticker</b>. Enter them once, then they work <b>just the same.</b>"), 27);
  scene(L("AMS"), 31, print);
  say(0, L("When a spool goes into the AMS, PixxelSpool checks it out automatically: <b>its slot stays reserved for it.</b>"), 6); say(8.8, L("Before a print, PixxelSpool checks <b>whether the filament is enough.</b>"), 13.5); say(15.4, L("While it prints, PixxelSpool counts along: <b>you always see how much is left.</b>"), 22); say(24.8, L("Out of the AMS again? <b>PixxelSpool notices and shows you its slot right away.</b>"), 26.6);
  scene(L("Shopping list"), 24.5, buy);
  say(0, L("If a color runs low, <b>you get a message.</b>"), 5); say(7, L("One tap, <b>and the color is on your shopping list.</b>"), 12); say(14.8, L("The parcel is here? Put the spools on the reader one by one: PixxelSpool enters <b>the price and the slot.</b>"), 23.5);
  scene(L("Statistics"), 18, facts);
  say(0, L("The statistics show you <b>usage, costs and stock value</b> all by themselves."), 6); say(9, L("An open spool takes up moisture: PixxelSpool suggests drying, for example after <b>4 weeks</b>."), 16);
  scene(L("Devices"), 16, devices);
  say(0, home, 4); say(7.2, KIND === "haapp" ? L("You open it in Home Assistant, <b>on your PC, tablet and phone.</b> The interface adapts to every device.") : L("You use it in the browser, <b>on your PC, tablet and phone.</b> The interface adapts to every device."), 13);
  return { scenes: sc, caps, last: L("Now let's set everything up together.") };
};
