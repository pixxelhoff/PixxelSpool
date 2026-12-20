// The film behind "?" in the storage setup: a cabinet, a rod and two dry boxes become storages, what goes in, and the reserve.
Film.storage = () => {
  const { part, show, fly, mix, ease, keys, node, pill, card, dot, tile, spool } = Film, SP = Film.SP(), N = { cab: L("Cabinet"), rod: L("Rod"), box: L("Dry boxes"), res: L("Reserve") }, TEAL = "#14a69a", A = Film.letter();
  const SH = 76, LIST = [[0, 1, 2, 3, 5, 6], [7, 4, 8, 9, 10, 11], [12, 13, 0, 5, 3, 2], [8, 10, 6]], RODS = [2, 0, 9, 6, 1, 8, 3, 5], BOXES = [[3, 7, 5, 8], [0, 10, 1, null]];
  // the room: everything stands on the ground at y = 447; the camera goes to what the text is about
  const room = (root, o = {}) => {
    const cam = Film.group(root), g = cam.e, parts = {}, layer = (k) => { const e = document.createElement("div"); e.className = "pf-layer"; g.append(e); return (parts[k] = e); };
    node(g, `<div class="pf-ground"></div>`).set({ x: 600, y: 827 });
    const cab = layer("cab"), S = Film.shelf(cab, { x: 36, y: 70, cols: 6, rows: 4, pitch: 46, lh: 92, sh: SH }); S.n.set(S.mid); const kit = node(cab, `<div class="pf-kit"><i></i></div>`), sp = {};
    LIST.forEach((r, l) => r.forEach((i, p) => { if ((o.free || []).includes(`${l}${p}`)) return; sp[`c${l}${p}`] = spool(cab, SP[i][0]).set(S.at(l, p)); })); kit.set({ x: S.at(3, 4).x, y: 407 });
    const rod = layer("rod"), rx = (k) => ({ x: 473 + k * 38, y: 138, s: SH / 116 }); node(rod, `<div class="pf-rail" style="width:340px;height:11px"></div>`).set({ x: 606, y: 138 }); RODS.forEach((i, k) => spool(rod, SP[i][0]).set(rx(k)));
    const box = layer("box"), bx = (b, k) => ({ x: 454 + b * 182 + k * 37, y: 402, s: SH / 116 }), W = 170; [0, 1].forEach((b) => node(box, `<div class="pf-box back" style="width:${W}px;height:112px"></div>`).set({ x: 509.5 + b * 182, y: 391 }));
    const inBox = document.createElement("div"); box.append(inBox); BOXES.forEach((r, b) => r.forEach((i, k) => { if (i != null) spool(inBox, SP[i][0]).set(bx(b, k)); })); [0, 1].forEach((b) => node(box, `<div class="pf-box front" style="width:${W}px;height:112px"><b></b><i></i><i></i></div>`).set({ x: 509.5 + b * 182, y: 391 }));
    const desk = layer("desk"), R = Film.reader(desk), crate = layer("crate"), inCrate = document.createElement("div"), slats = `${"<i></i>".repeat(3)}</div>`; node(crate, `<div class="pf-crate back">${slats}`).set({ x: 1075, y: 402 }); crate.append(inCrate);
    const cx = (k) => ({ x: 1022 + k * 35, y: 384, s: SH / 116 }); [[0, 2], [1, 11], [3, 10]].forEach(([k, i]) => spool(inCrate, SP[i][0]).set(cx(k))); node(crate, `<div class="pf-crate">${slats}`).set({ x: 1075, y: 408 });
    const top = layer("top"); R.set({ o: 0 });
    return { cam, g, S, sp, kit, rx, bx, cx, R, cab, rod, box, crate, desk, top, inBox, inCrate, look: (k, v) => { parts[k].style.opacity = v.toFixed(3); }, hop: (k, y) => { parts[k].style.transform = y ? `translateY(${y.toFixed(1)}px)` : ""; } };
  };
  const TAG = { cab: [195, 40], rod: [606, 62], box: [600, 306], res: [1075, 318] }, tagged = (R, t, at, html, k, cls = "") => { const n = pill(R.top, html, "big " + cls); return (o, s = 1) => n.set({ x: TAG[k][0], y: TAG[k][1], s, o }); };
  const hopAt = (t, a) => -16 * Math.sin(Math.PI * part(t, a, a + .6, ease.lin));
  const step = (s) => `<div class="pf-row pf-step"><span>${esc(s)}</span><b><u>−</u><em>0</em><u>+</u></b></div>`;

  // 1 ---- three places at home
  const places = (root) => {
    const R = room(root), names = ["cab", "rod", "box"].map((k, i) => tagged(R, 0, 0, `<i class="nr">${i + 1}</i>${esc(N[k])}`, k)), nums = [...R.top.querySelectorAll(".nr")];
    return (t) => {
      R.cam.look(mix(420, 404, part(t, 0, 5)), 258, mix(1.08, .99, part(t, 0, 5))); ["cab", "rod", "box"].forEach((k, i) => { const a = 1.2 + i * 1.3, b = 7.6 + i * .9; R.hop(k, hopAt(t, a) + hopAt(t, b)); names[i](part(t, a, a + .4, ease.out), mix(.8, 1, part(t, a, a + .5, ease.back)));
        const q = part(t, b, b + .5); nums[i].style.cssText = `width:${(34 * q).toFixed(1)}px;margin-right:${(-9 * (1 - q)).toFixed(1)}px;margin-left:${(-10 * q).toFixed(1)}px;transform:scale(${part(t, b, b + .6, ease.back).toFixed(3)})`; });
    };
  };

  // 2 ---- the cabinet: levels, spools side by side, the toolbox, and the address of a slot
  const cabinet = (root) => {
    const R = room(root), S = R.S, pane = card(root, `<h5>${esc(N.cab)}</h5><div style="height:232px"></div>${step(L("Levels"))}${step(L("Spools side by side"))}`, 344), st = [...pane.e.querySelectorAll(".pf-step")], val = st.map((e) => e.querySelector("em"));
    const cell = (l, p) => ({ x: 462 + p * 51, y: 142 + l * 56 }), mini = [0, 1, 2, 3].flatMap((l) => [0, 1, 2, 3, 4, 5].map((p) => ({ l, p, n: tile(root, null, { w: 44, h: 49 }), c: LIST[l][p] != null ? tile(root, ["" + SP[LIST[l][p]][0], "", ""], { w: 44, h: 49 }) : null })));
    const lv = [0, 1, 2, 3].map((l) => pill(R.top, String(l + 1), "num")), sd = [0, 1, 2, 3, 4, 5].map((p) => pill(R.top, String(p + 1), "num")), kr = node(R.top, `<i class="pf-ring" style="width:140px;height:74px"></i>`), sr = node(R.top, `<i class="pf-ring" style="width:38px;height:84px"></i>`);
    const code = card(root, `<div class="pf-code"><b>${A}</b><i>-</i><b>2</b><i>-</i><b>3</b></div>${[[A, N.cab], ["2", `${L("Level")} 2`], ["3", L("Slot {0}", 3)]].map(([k, v]) => `<div class="pf-row"><b>${k}</b><span>${esc(v)}</span></div>`).join("")}`, 344), cb = [...code.e.querySelectorAll(".pf-code b")], cr = [...code.e.querySelectorAll(".pf-row")];
    return (t) => {
      const z = part(t, 0, 1.6); R.cam.look(mix(404, 357, z), mix(258, 259, z), mix(.99, 1.09, z)); ["rod", "box", "crate", "desk"].forEach((k) => R.look(k, 1 - z)); const p1 = part(t, .9, 1.8, ease.out), end = part(t, 23.2, 24);
      pane.set({ x: mix(620, 590, p1), y: 262, o: p1 * (1 - end) }); const rows = Math.min(4, Math.max(0, Math.floor((t - 2.2) / .75) + 1)), cols = Math.min(6, Math.max(0, Math.floor((t - 9.2) / .5) + 1)), last = t < 18 ? 6 : Math.max(3, 6 - Math.floor((t - 18) / .55) - 1);
      st[0].classList.toggle("hot", t > 1.8 && t < 8); st[1].classList.toggle("hot", t >= 8.2 && t < 23); val[0].textContent = rows; val[1].textContent = t > 15.6 && t < 23 ? last : cols;
      lv.forEach((n, l) => { const a = 2.2 + l * .75, on = part(t, a, a + .4, ease.back), keep = l === 1 ? 1 : 1 - part(t, 23, 23.4); n.set({ x: 12, y: S.at(l, 0).y, s: .86 * Math.max(.01, on), o: part(t, a, a + .15) * (l === 3 ? 1 : 1 - .6 * show(t, 15.6, 22.6)) * keep }); });
      sd.forEach((n, p) => { const a = 9.2 + p * .5, q = S.at(0, p), off = part(t, 15.2, 15.6), again = p < 3 ? part(t, 26.4 + p * .35, 26.7 + p * .35) : 0; n.set(again ? { x: S.at(1, p).x, y: S.at(1, p).y, s: .8, o: again * (p < 2 ? 1 - part(t, 28, 28.4) : 1) } : { x: q.x, y: q.y + 20, s: .8 * Math.max(.01, part(t, a, a + .35, ease.back)), o: part(t, a, a + .15) * (1 - off) }); });
      R.kit.set({ x: S.at(3, 4).x, y: 407 + hopAt(t, 15.8) }); kr.set({ x: S.at(3, 4).x, y: 405, o: show(t, 16, 22.6, .3) });
      mini.forEach((q) => { const a = 2.2 + q.l * .75, b = 9.2 + q.p * .5, ghost = part(t, a, a + .3), real = q.p ? part(t, b, b + .3, ease.back) : part(t, b, b + .3), cut = q.l === 3 && q.p >= 3 ? part(t, 18 + (5 - q.p) * .55, 18.35 + (5 - q.p) * .55) : 0, o = (1 - end) * (q.p ? Math.min(1, real) : ghost) * (1 - cut); q.n.set({ ...cell(q.l, q.p), s: q.p ? Math.max(.01, real) : 1, o });
        if (q.c) q.c.set({ ...cell(q.l, q.p), o: part(t, 20.6 + (q.l + q.p) * .09, 21 + (q.l + q.p) * .09) * (1 - end) }); });
      code.set({ x: 590, y: mix(285, 262, part(t, 23.8, 24.6, ease.out)), o: part(t, 23.8, 24.4) }); cb.forEach((e, k) => e.classList.toggle("on", t > 24.4 + k)); cr.forEach((e, k) => { e.style.opacity = part(t, 24.4 + k, 24.8 + k).toFixed(2); });
      const a = S.at(1, 2); sr.set({ x: a.x, y: a.y, o: part(t, 27.4, 27.8) * (.8 + .2 * Math.sin(t * 5)) });
    };
  };

  // 3 ---- the rod, the boxes, and the list of all of them
  const more = (root) => {
    const R = room(root), done = [[1, N.cab, L("{0} slots", 21)], [2, N.rod, L("{0} slots", 8)], [3, N.box, L("{0} slots", 8)]].map(([k, n, s]) => `<div class="r${k}"><i>${k}</i><b>${esc(n)}</b><span>${esc(s)}</span></div>`).join(""), list = card(root, `<h5>${esc(L("Your storages"))}</h5><div class="pf-list">${done}<div class="add">+ ${esc(L("Add another storage"))}</div></div>`, 344), rw = [1, 2, 3].map((k) => list.$(".r" + k)), add = list.$(".add"), tap = Film.tap(root);
    const pr = card(root, `<h5>${esc(N.rod)}</h5>${step(L("Rods"))}${step(L("Spools side by side"))}`, 344), pb = card(root, `<h5>${esc(N.box)}</h5>${step(L("Boxes"))}${step(L("Spools per box"))}`, 344), rv = [...pr.e.querySelectorAll("em")], bv = [...pb.e.querySelectorAll("em")];
    const rn = RODS.map((_, k) => pill(R.top, String(k + 1), "num")), bn = [0, 1].map((b) => pill(R.top, String(b + 1), "num")), kn = [0, 1].flatMap((b) => [0, 1, 2, 3].map((k) => ({ b, k, n: pill(R.top, String(k + 1), "num") })));
    return (t) => {
      const V = keys(t, [[0, [357, 259, 1.09]], [2.4, [357, 259, 1.09]], [4, [780, 146, 1.06]], [10.4, [780, 146, 1.06]], [11.8, [780, 366, 1.06]], [18.4, [780, 366, 1.06]], [20, [790, 258, .51]]]); R.cam.look(...V); R.look("crate", 0); R.look("desk", 0); const wide = part(t, 18.6, 20);
      R.look("cab", Math.max(1 - part(t, 2.4, 3.4), wide)); R.look("rod", part(t, 2.4, 3.6) * (1 - show(t, 10.6, 18.4))); R.look("box", Math.max(part(t, 2.4, 3.6) * (1 - show(t, 2, 10.4)), wide));
      const l1 = show(t, 0, 2.9, .3), l2 = show(t, 9.6, 11.4, .3), l3 = part(t, 18.6, 19.4), n = t < 5 ? 1 : t < 15 ? 2 : 3; list.set({ x: 590, y: 262, o: Math.max(l1, l2, l3) }); rw.forEach((e, k) => { e.style.display = k < n ? "" : "none"; }); add.style.transform = `scale(${(1 - .05 * Math.max(show(t, 2.35, 2.5, .1), show(t, 10.95, 11.1, .1))).toFixed(3)})`;
      tap(t < 6 ? t : t - 8.6, 2.4, 590, t < 6 ? 301 : 331);
      pr.set({ x: 590, y: 262, o: show(t, 3.4, 9.2, .4) }); rv[0].textContent = t > 4.4 ? 1 : 0; const rk = Math.min(8, Math.max(0, Math.floor((t - 5.2) / .36) + 1)); rv[1].textContent = rk; rn.forEach((q, k) => { const a = 5.2 + k * .36; q.set({ x: R.rx(k).x, y: R.rx(k).y + 64, s: .78 * Math.max(.01, part(t, a, a + .35, ease.back)), o: part(t, a, a + .12) * (1 - part(t, 9.4, 9.8)) }); });
      pb.set({ x: 590, y: 262, o: show(t, 11.9, 18.1, .4) }); bv[0].textContent = t > 13.4 ? 2 : t > 12.8 ? 1 : 0; bv[1].textContent = Math.min(4, Math.max(0, Math.floor((t - 14.4) / .5) + 1));
      bn.forEach((q, b) => { const a = 12.8 + b * .6; q.set({ x: 509.5 + b * 182, y: 306, s: Math.max(.01, part(t, a, a + .4, ease.back)), o: part(t, a, a + .12) * (1 - part(t, 18.2, 18.6)) }); }); kn.forEach((q) => { const a = 14.4 + q.k * .5; q.n.set({ x: R.bx(q.b, q.k).x, y: 474, s: .78 * Math.max(.01, part(t, a, a + .35, ease.back)), o: part(t, a, a + .12) * (1 - part(t, 18.2, 18.6)) }); });
    };
  };

  // 4 ---- what goes in: PLA here, PETG there, and a new spool finds its way
  const goes = (root) => {
    const R = room(root), tags = [["cab", "PLA", "accent"], ["rod", L("Everything"), ""], ["box", "PETG", "good"]].map(([k, s, c]) => tagged(R, 0, 0, esc(s), k, c)), fs = spool(R.top, TEAL), own = spool(R.inBox, TEAL), ring = node(R.top, `<i class="pf-ring" style="width:38px;height:84px"></i>`), lab = pill(R.top, `${dot(TEAL)} PETG`, "big"), where = pill(R.top, N.box[0] + "‑2‑4", "accent big");
    return (t) => {
      const V = keys(t, [[0, [404, 258, .99]], [7.8, [404, 258, .99]], [9.4, [740, 300, 1.22]], [18, [740, 300, 1.22]]]); R.cam.look(...V); R.look("crate", 1 - .999 * part(t, 0, .1) + part(t, 8.6, 9.6) * .999);
      tags.forEach((f, k) => { const a = 1 + k * 1.5; R.hop(["cab", "rod", "box"][k], hopAt(t, a)); f(part(t, a, a + .3) * (k === 2 ? 1 - part(t, 13.2, 13.5) : 1), mix(.7, 1, part(t, a, a + .5, ease.back))); });
      const X = 880, F = { x: X, y: 409, r: 90, s: SH / 116 }, T = R.bx(1, 3), q = t < 14.4 ? fly(part(t, 9.6, 11.2, ease.lin), { x: X, y: 120, s: SH / 116 }, F, 0) : fly(part(t, 14.4, 16, ease.lin), F, T, 70), inn = t > 16 ? 1 : 0; R.R.set({ x: X, y: 437, s: .84, o: part(t, 8.2, 9) }, show(t, 11.3, 13.6, .3), t);
      fs.set({ ...q, o: part(t, 9.2, 9.6) * (1 - inn) }); own.set({ ...T, o: inn }); lab.set({ x: X, y: 330, s: .8, o: show(t, 11.6, 14.1, .3) }); ring.set({ ...T, o: show(t, 12.8, 16, .3) * (.8 + .2 * Math.sin(t * 5)) }); where.set({ x: T.x, y: 306, s: .8 * mix(.7, 1, part(t, 13.2, 13.7, ease.back)), o: part(t, 13.2, 13.5) });
    };
  };

  // 5 ---- the reserve, and how two spools of one color can stand together
  const spare = (root) => {
    const R = room(root, { free: ["01"] }), tag = tagged(R, 0, 0, esc(N.res), "res", "accent"), S = R.S, red = SP[0][0], first = R.sp.c00, two = spool(R.top, red), low = spool(R.inCrate, red), own = spool(R.cab, red), r1 = node(R.top, `<i class="pf-ring" style="width:38px;height:84px"></i>`), r2 = node(R.top, `<i class="pf-ring" style="width:38px;height:84px"></i>`), msg = pill(root, `${dot(red)} ${esc(L("The next one is in the crate"))}`, "big");
    const sw = card(root, `<h5>${esc(N.cab)}</h5><div class="pf-row" style="min-height:64px"><span style="color:var(--ink);font-weight:650;white-space:normal">${esc(L("Several spools of one color"))}</span>${Film.sw}</div><div style="height:96px"></div>`, 344), b1 = tile(root, ["#d8322c", "", "10200"], { w: 60, h: 78 }), b2 = tile(root, ["#d8322c", "", "10200"], { w: 60, h: 78 }), tap = Film.tap(root), k = sw.$(".pf-sw"), knob = k.querySelector("i"), both = node(R.top, `<i class="pf-ring" style="width:86px;height:86px;background:none"></i>`);
    return (t) => {
      const V = keys(t, [[0, [740, 300, 1.1]], [1.4, [930, 300, 1.3]], [8.6, [930, 300, 1.3]], [10.2, [590, 262, .68]], [17.6, [590, 262, .68]], [19.2, [357, 259, 1.09]]]); R.cam.look(...V); const late = part(t, 17.6, 18.8); ["rod", "box", "crate", "desk"].forEach((q) => R.look(q, 1 - late));
      R.R.set({ x: 880, y: 437, s: .84 }, show(t, 4.2, 5, .25), t); tag(part(t, 1.2, 1.6) * (1 - late), mix(.7, 1, part(t, 1.2, 1.7, ease.back))); const F = { x: 880, y: 409, r: 90, s: SH / 116 }, C = R.cx(2), T = S.at(0, 0), T2 = S.at(0, 1);
      // a second red one: over the reader into the crate; later it takes the place of the first
      const a = t < 5.2 ? fly(part(t, 2.6, 4, ease.lin), { x: 880, y: 120, s: SH / 116 }, F, 0) : t < 14 ? fly(part(t, 5.2, 6.8, ease.lin), F, C, 80) : fly(part(t, 14, 16.2, ease.lin), C, T, 190), inC = t > 6.8 && t < 14; two.set({ ...a, o: t > 2.5 && !inC && t < 16.2 ? 1 : 0 }); low.set({ ...C, o: inC ? 1 : 0 });
      const used = part(t, 10, 11.6, ease.lin), gone = part(t, 11.6, 12.1); first.fill(1 - used).set({ ...T, o: t > 16.2 ? 1 : 1 - gone }); if (t > 16.2) first.fill(1);
      r1.set({ ...T, o: show(t, 11.6, 13.8, .3) }); r2.set({ ...C, o: show(t, 12.4, 14, .3) * (.8 + .2 * Math.sin(t * 6)) }); msg.set({ x: 400, y: 470, s: mix(.8, 1, part(t, 12.2, 12.7, ease.back)), o: show(t, 12.2, 16.8, .3) });
      // the switch: the second one right beside the first
      sw.set({ x: 590, y: 262, o: part(t, 18.8, 19.6) }); const on = part(t, 21, 21.35); tap(t, 21, 714, 225); knob.style.transform = `translateX(${(22 * on).toFixed(1)}px)`; k.style.background = on > .5 ? "var(--good)" : ""; const nx = part(t, 22, 23.8, ease.lin); b1.set({ x: 470, y: 325, o: part(t, 19, 19.6) }); b2.set({ x: 538, y: 325, s: Math.max(.01, part(t, 23.6, 24.1, ease.back)), o: part(t, 23.6, 23.8) });
      own.set({ ...fly(nx, { x: 430, y: 560, s: SH / 116 }, T2, 40), o: t > 22 ? 1 : 0 }); both.set({ x: (T.x + T2.x) / 2, y: T.y, o: part(t, 24, 24.4) });
    };
  };

  const sc = []; let at = 0; const scene = (name, len, build) => { sc.push({ name, from: at, to: at += len, build }); }, caps = [], say = (off, s, still) => { const f = sc.at(-1).from; caps.push([f + off, s, f + still]); };
  scene(L("Your storages"), 13.5, places);
  say(0, L("Maybe it looks like this at your place: <b>a cabinet, a rod on the wall and two dry boxes.</b>"), 5.5); say(6.8, L("For PixxelSpool each of these places is <b>a storage of its own</b>. You add as many as you have."), 12);
  scene(N.cab, 31, cabinet);
  say(0, L("Start with one, for example the cabinet. <b>Count its levels:</b> 4."), 6.5); say(8, L("Then <b>how many spools fit side by side</b> on one level: 6."), 13.5); say(15.2, L("The toolbox takes up space at the bottom? Then this level simply has <b>only 3 slots.</b>"), 22); say(23, L("Now every slot has an address. <b>C‑2‑3</b> means: cabinet, level 2, slot 3."), 30);
  scene(L("More storages"), 25.5, more);
  say(0, L("The cabinet is done. The rod is your <b>next storage</b>: tap “Add another storage”."), 8.8); say(9.6, L("And the boxes are the third one: <b>2 boxes, each with room for 4 spools.</b>"), 17.5); say(18.4, L("Cabinet, rod and boxes now stand <b>side by side in your list.</b>"), 23);
  scene(L("Materials"), 18, goes);
  say(0, L("For each storage you say <b>what goes in</b>, for example PLA in the cabinet and PETG in the dry boxes."), 6); say(8.2, L("Put a new PETG spool on the reader, and PixxelSpool shows you <b>the free slot in the right storage.</b>"), 13.9);
  scene(N.res, 27, spare);
  say(0, L("Spools without a fixed slot go in <b>the reserve</b>, for example a crate: stock, whatever no longer fits, or the second spool of a color."), 7.5); say(9.2, L("Is the first one used up? PixxelSpool tells you: <b>the next one is in the crate.</b>"), 13.4); say(17.6, L("Rather keep them together? Switch on <b>“Several spools of one color”</b> for a storage, and the second one gets the slot next to the first."), 26);
  return { scenes: sc, caps, last: L("Start with your first storage. More follow with <b>“Add another storage”</b>.") };
};
