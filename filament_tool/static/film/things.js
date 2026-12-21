// What the films show: spools as they stand on a shelf (edge on, the filament to the front), the shelf, reader, AMS, printer, phone and the parts of the app.
(() => {
const { node } = Film;
// color, name, number, line
Film.SP = () => [["#d8322c", L("Red"), "10200", "PLA Basic"], ["#ff7a1a", L("Orange"), "10300", "PLA Basic"], ["#f7c72c", L("Yellow"), "10400", "PLA Basic"], ["#2f9e4d", L("Green"), "10501", "PLA Basic"],
  ["#1597a5", L("Cyan"), "10603", "PLA Basic"], ["#2563d9", L("Blue"), "10601", "PLA Basic"], ["#7b45cf", L("Purple"), "10700", "PLA Basic"], ["#ee5f93", L("Pink"), "10203", "PLA Basic"],
  ["#f4f4f0", L("Jade White"), "10100", "PLA Basic"], ["#93d6ba", L("Mint"), "10502", "PLA Matte"], ["#232327", L("Black"), "11101", "PLA Matte"], ["#b4b8c0", L("Silver"), "10102", "PLA Basic"], ["#8a5a3c", L("Brown"), "10800", "PLA Basic"], ["#6b7076", L("Gray"), "10103", "PLA Basic"]];
const dim = (hex) => { const n = parseInt(hex.slice(1), 16); return ((n >> 16) * .3 + (n >> 8 & 255) * .59 + (n & 255) * .11) < 150; };
// the light on round filament, shared by all spools
const stops = (l) => l.map(([o, c, a]) => `<stop offset="${o}" stop-color="${c}" stop-opacity="${a}"/>`).join("");
Film.defs = `<svg class="pf-defs" aria-hidden="true"><defs>
  <linearGradient id="pf-round" x1="0" y1="0" x2="0" y2="1">${stops([[0, "#000", .55], [.05, "#000", .3], [.14, "#000", .04], [.2, "#fff", .1], [.27, "#fff", .5], [.31, "#fff", .42], [.4, "#fff", .08], [.56, "#000", .02], [.78, "#000", .24], [.94, "#000", .5], [1, "#000", .42]])}</linearGradient>
  <linearGradient id="pf-deep" x1="0" y1="0" x2="1" y2="0">${stops([[0, "#000", .5], [.13, "#000", .08], [.3, "#000", 0], [.8, "#000", 0], [1, "#000", .4]])}</linearGradient>
  <linearGradient id="pf-flange" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--pf-fl3)"/><stop offset=".12" stop-color="var(--pf-fl2)"/><stop offset=".28" stop-color="var(--pf-fl1)"/><stop offset=".42" stop-color="var(--pf-fl2)"/><stop offset="1" stop-color="var(--pf-fl3)"/></linearGradient>
  <linearGradient id="pf-cast" x1="0" y1="0" x2="1" y2="0">${stops([[0, "#000", .34], [1, "#000", 0]])}</linearGradient>
  <pattern id="pf-wind" width="2.6" height="8" patternUnits="userSpaceOnUse"><rect width=".8" height="8" fill="#000" fill-opacity=".22"/><rect x="1.2" width=".6" height="8" fill="#fff" fill-opacity=".17"/></pattern></defs></svg>`;
// a spool, 44 × 116, edge on: two flanges, the filament between them, its last layer not quite full. fill(0…1) is what is left on it
Film.spool = (root, hex) => {
  const band = (x, y, w, h) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="1.4" fill="${hex}"/><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="1.4" fill="url(#pf-wind)"/><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="1.4" fill="url(#pf-round)"/>`;
  const n = node(root, `<svg class="pf-spool" width="44" height="116" viewBox="0 0 44 116"><rect class="cast" x="42" y="5" width="11" height="109" fill="url(#pf-cast)"/><rect class="pf-core" x="7" y="41" width="30" height="34"/><rect x="7" y="41" width="30" height="34" fill="url(#pf-round)"/>
    <g class="fil">${band(6.5, 9, 31, 98)}${band(6.5, 7, 20.5, 102)}<path d="M27 9v98" stroke="#000" stroke-opacity=".3" stroke-width=".9"/><rect x="6.5" y="7" width="31" height="102" fill="url(#pf-deep)"/></g>
    <rect class="pf-fl" x="1" y="1" width="6.6" height="114" rx="3.3"/><rect class="pf-fl" x="36.4" y="1" width="6.6" height="114" rx="3.3"/><path class="pf-fh" d="M2.5 6v98M37.9 6v98"/></svg>`), fil = n.$(".fil"); let f = 1;
  n.fill = (v) => { const k = Math.round((.34 + .66 * Math.max(0, v)) * 500) / 500; if (k !== f) { f = k; fil.style.transform = `scaleY(${k})`; } fil.style.visibility = v > .004 ? "" : "hidden"; return n; }; return n;
};
// a shelf of wood with light under every board; at(level, place) is the middle of a spool standing there
Film.shelf = (root, { x, y, cols, rows, pitch = 60, lh = 138, sh = 116, pad = 10 }) => {
  const b = 10, side = 12, w = cols * pitch + 2 * (side + pad), h = rows * lh + b, n = node(root, `<div class="pf-shelf" style="width:${w}px;height:${h}px">${Array.from({ length: rows }, (_, k) => `<i style="top:${b + k * lh}px;height:${lh - b}px"></i><b style="top:${(k + 1) * lh}px;height:${b}px"></b>`).join("")}<b style="top:0;height:${b}px"></b><u></u><u></u></div>`);
  return { n, w, h, x, y, mid: { x: x + w / 2, y: y + h / 2 }, at: (l, p) => ({ x: x + side + pad + pitch * (p + .5), y: y + (l + 1) * lh - sh / 2, s: sh / 116 }) };
};
// the soft shadow where something stands
Film.ground = (root, w, h = 18) => node(root, `<i class="pf-ground2" style="width:${w}px;height:${h}px"></i>`);
// a slot of the storage as the app shows it: the color with its number, or free
Film.tile = (root, sp, { w = 48, h = 64, name = "" } = {}) => node(root, `<div class="pf-tile${sp ? dim(sp[0]) ? " dk" : "" : " free"}" style="width:${w}px;height:${h}px;${sp ? `--c:${sp[0]}` : ""}"><span>${sp ? sp[2] : name}</span></div>`);
Film.card = (root, html, w, cls = "") => node(root, `<div class="pf-card ${cls}" style="width:${w}px">${html}</div>`);
Film.row = (k, v, cls = "") => `<div class="pf-row ${cls}"><span>${esc(k)}</span><b>${v}</b></div>`;
Film.dot = (hex) => `<i class="pf-dot" style="background:${hex}"></i>`;
Film.pill = (root, html, cls = "") => node(root, `<div class="pf-pill ${cls}">${html}</div>`);
// the head of a spool's card: its color, name and line
Film.who = (sp, sub) => `<div class="pf-who"><i style="background:${sp[0]}"></i><div><b>${esc(sp[1])}</b><span>${esc(sub || `${sp[3]} · ${sp[2]}`)}</span></div></div>`;
const LOGO = `<img src="static/logo.svg?v=5" alt="">`, WORD = `Pi<em>xx</em>elSpool`;
Film.phone = (root, html = "") => node(root, `<div class="pf-phone"><div class="scr">${html}</div></div>`);
// the lock screen of a phone with a message, and PixxelSpool's shopping list as it is on a phone; both 390 wide and shrunk to the screen
Film.lock = (head, text) => { let now = "", day = ""; try { now = new Intl.RelativeTimeFormat(LOCALE, { numeric: "auto" }).format(0, "second"); day = new Date(2026, 11, 20).toLocaleDateString(LOCALE, { weekday: "long", day: "numeric", month: "long" }); } catch {}
  return `<div class="ph-lock"><p class="day">${esc(day)}</p><p class="clock">9:41</p><div class="pf-msg">${LOGO}<div><p><b>${esc(head)}</b><em>${esc(now)}</em></p><span>${esc(text)}</span></div></div><u><svg viewBox="0 0 24 24"><path d="M8.5 3h7v3l-1.6 3v11a1 1 0 0 1-1 1h-1.8a1 1 0 0 1-1-1V9L8.5 6z"/></svg></u><u class="r"><svg viewBox="0 0 24 24"><path d="M4 8h3.4L9 5.6h6L16.600 8H20a1.500 1.500 0 0 1 1.500 1.500v8A1.500 1.500 0 0 1 20 19H4a1.500 1.500 0 0 1-1.500-1.500v-8A1.500 1.500 0 0 1 4 8z"/><circle cx="12" cy="13.300" r="3.600"/></svg></u><i></i></div>`; };
const tabIc = (v) => document.querySelector(`#nav [data-view="${v}"] svg`)?.innerHTML || "";
Film.shopPhone = (list) => `<div class="ph-app"><div class="hd">${LOGO}<b>${WORD}</b><i>${icon("search")}</i><i>${Film.ic.bell}</i></div><div class="sg"><p><span>${esc(L("Orders"))}</span><span class="on">${esc(L("Shopping list"))} <em>${list.length}</em></span></p><i>${icon("info")}</i></div>
  <div class="cd"><h6>${esc(L("Shopping list"))} <span>${esc(Lp(list.length, "{0} spool", "{0} spools"))}</span></h6><span class="bt">${esc(L("Share list"))}</span><h5>${esc(L("Noted by you"))}</h5>${list.map((sp) => `<div class="it"><div>${Film.dot(sp[0])}<p>${esc(sp[3])} ${esc(sp[1])} <small>${sp[2]}</small></p><span class="bt">${esc(L("Refill"))}</span><span class="bt">${esc(L("Shop"))}</span></div><div><span class="st">${esc(L("Noted"))}<svg viewBox="0 0 24 24"><path d="M7 10l5 5 5-5"/></svg></span><i>×</i><b>1</b><i>+</i></div></div>`).join("")}</div>
  <div class="tb"><p>${[["storage", L("Storage")], ["printerview", L("Printer")], ["print", L("Jobs")], ["shop", L("Shopping")]].map(([v, n]) => `<span class="${v === "shop" ? "on" : ""}"><svg viewBox="0 0 24 24">${tabIc(v)}</svg>${esc(n)}</span>`).join("")}</p><i>···</i></div></div>`;
Film.logo = LOGO; Film.word = WORD;
// the NFC reader in its printed case, to scale (1 unit = 1 mm, 107.8 × 55.2 × 29.8): a wide head with the antenna under the xx, a narrow grip, the lid pink, the body grey.
// u turns it around its long side: 0 shows the side, 1 the lid. It is held to the spool, lid first and head up. home: lying on the bench; to(): at the edge of a spool
const RS = .51, RL = 107.8, RH = 29.8, RIM = [[0, 11.2], [.5, 13.9], [2, 16.2], [4.3, 17.7], [7, 18.2], [40.9, 18.2], [44.5, 18.6], [48, 19.8], [52.8, 23.6], [56.6, 26.3], [61.8, 27.6], [95.8, 27.6], [100.4, 26.7], [104.3, 24.1], [106.9, 20.2], [107.8, 15.6]];
// how far the case reaches to the side at x, and the same after the rounding at its bottom
const rim = (x) => { let k = 1; while (k < RIM.length - 1 && x > RIM[k][0]) k++; const [a, p] = RIM[k - 1], [b, q] = RIM[k]; return p + (q - p) * (x - a) / (b - a); }, RX = [...new Set([...RIM.map((q) => q[0]), 1.3, 4, RL - 4, RL - 1.3])].sort((a, b) => a - b), RND = [[0, RH - 5], [1.3, RH - 1.6], [4, RH]];
Film.reader = (root, floor, x0, bench) => {
  const spot = Film.ground(floor, 66, 11), home = { x: x0, y: bench - RH / 2 * RS, r: 0, u: 0 };
  const w = [0, 1, 2].map(() => node(root, `<div class="pf-wave"></div>`)), n = node(root, `<svg class="pf-reader" width="${RL}" height="55.2" viewBox="0 0 ${RL} 55.2"><defs><linearGradient id="pf-rdB" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="${RL}" y2="0">${stops([[0, "#55525b", 1], [.06, "#6b6871", 1], [.36, "#69666f", 1], [.46, "#4f4c55", 1], [.58, "#7d7a83", 1], [.92, "#7a7780", 1], [1, "#5d5a63", 1]])}</linearGradient><linearGradient id="pf-rdL" x1="0" y1="1" x2="0" y2="0">${stops([[0, "#ff5a9a", 1], [1, "#e42a74", 1]])}</linearGradient></defs>
    <g><path class="b" fill="url(#pf-rdB)"/><path class="e" fill="#d92069"/><g class="t"><path transform="translate(${RL} 0) rotate(180)" fill="url(#pf-rdL)" d="M0-15.6A12 12 0 0 1 12-27.6H46A12 12 0 0 1 54.97-23.57 16 16 0 0 0 66.93-18.2H100.8A7 7 0 0 1 107.8-11.2V11.2A7 7 0 0 1 100.8 18.2H66.93A16 16 0 0 0 54.97 23.57 12 12 0 0 1 46 27.6H12A12 12 0 0 1 0 15.6z"/><path transform="translate(${RL} 0) rotate(180)" fill="#a60f4c" d="M18.7-13L18.8-13.9 19.4-14.6 20.3-15 21.2-14.9 21.6-14.6 33-3.3 30.4-.7 19.1-12.1zM18.7-3.5L18.7-4 19-4.7 19.4-5.2 20.5-5.6 21.6-5.2 23.6-3.3 21-.7 19.1-2.7zM18.7 4L18.8 3.1 19.1 2.7 25.7-4 28.3-1.4 21.6 5.2 20.5 5.6 19.4 5.2 19 4.7zM18.7 13.4L18.8 12.5 19.1 12.1 25.7 5.4 28.3 8 21.6 14.6 20.8 15 19.8 14.9 19.1 14.3zM25 3.3L27.6.7 38.9 12.1 39.3 13.2 39 14.1 38.2 14.9 37.2 15 36.4 14.6zM32.3-5.4L29.7-8 36.4-14.6 37.2-15 38.2-14.9 39-14.1 39.3-13.2 38.9-12.1zM32.3 4L29.7 1.4 36.4-5.2 37.7-5.6 38.6-5.2 39.2-4.2 39.2-3.3 38.9-2.7zM36.4 5.2L34.4 3.3 37 .7 38.9 2.7 39.3 3.8 39 4.7 38.2 5.4 37 5.5z"/></g></g></svg>`), all = n.$("g"), body = n.$(".b"), edge = n.$(".e"), lid = n.$(".t"); let was = -1;
  // the body below the lid, seen from the angle u: from one depth to another
  const turn = (u) => { if (u === was) return; was = u; const a = Math.sin(u * Math.PI / 2), b = Math.cos(u * Math.PI / 2), up = (d) => RX.map((x) => `${x} ${(a * rim(x) + d * b).toFixed(2)}`), low = RX.map((x) => `${x} ${Math.max(...RND.filter(([i]) => x >= i && x <= RL - i).map(([i, d]) => a * (rim(x) - i) + d * b)).toFixed(2)}`).reverse();
    all.setAttribute("transform", `translate(0 ${(27.6 - RH / 2 * b).toFixed(2)})`); lid.setAttribute("transform", `scale(1 ${Math.max(.001, a).toFixed(4)})`); body.setAttribute("d", `M${up(0).join("L")}L${low.join("L")}z`); edge.setAttribute("d", `M${up(0).join("L")}L${up(2.4).reverse().join("L")}z`); };
  return { n, home, to: (x, y) => ({ x: x + RH / 2 * RS, y: y + 24.9 * RS, r: -90, u: 0 }),
    // where it is at the time t, from keys [time, pose]
    way(t, keys) { let k = 0; while (k < keys.length - 1 && t >= keys[k + 1][0]) k++; const [a, A] = keys[k], B = keys[k + 1]; if (!B || t <= a) return A; const q = Film.part(t, a, B[0]), m = (c) => Film.mix(A[c], B[1][c], q); return { x: m("x"), y: m("y"), r: m("r"), u: m("u") }; },
    set(p, lit = 0, t = 0) {
      const s = RS * (p.s || 1), h = 55.2 * Math.sin(p.u * Math.PI / 2) + RH * Math.cos(p.u * Math.PI / 2), r = p.r * Math.PI / 180, dx = Math.sin(r), dy = -Math.cos(r), ax = p.x + 24.9 * s * Math.cos(r) + dx * h / 2 * s, ay = p.y + 24.9 * s * Math.sin(r) + dy * h / 2 * s;
      n.set({ ...p, s }); turn(p.u); spot.set({ x: p.x, y: bench + 2, o: Math.max(0, 1 - (home.y - p.y) / 26) });
      w.forEach((e, k) => { const q = (t * .9 + k / 3) % 1, d = 2 + q * 40; e.set({ x: ax + dx * d, y: ay + dy * d, r: p.r, s: .2 + q * .24, o: lit * (1 - q) * Math.min(1, q * 5) }); }); } };
};
// the PixxelScale neo on its table stand, from the side and to scale (1 unit = 1 mm): the grey housing with the pink cover, the axle the spool hangs on. axle: the middle of a spool on it
Film.neo = (root, x, bench, k = .51) => {
  node(root, `<svg class="pf-neo" width="134" height="210" viewBox="0 0 134 210"><defs><linearGradient id="pf-neoG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6d6a73"/><stop offset=".25" stop-color="#a5a2ab"/><stop offset=".6" stop-color="#84818a"/><stop offset="1" stop-color="#5a5760"/></linearGradient><linearGradient id="pf-neoP" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#b3124f"/><stop offset=".26" stop-color="#ff4f92"/><stop offset=".55" stop-color="#ec2372"/><stop offset="1" stop-color="#a50e47"/></linearGradient></defs>
    <path d="M9 92H35V140C35 176 52 197 92 203H9z" fill="#7b7881"/><path d="M9 92h5v111H9z" fill="#000" fill-opacity=".18"/><path d="M35 140C35 176 52 197 92 203" fill="none" stroke="#fff" stroke-opacity=".25" stroke-width="1.5"/><rect x="2" y="201" width="131" height="9" rx="3" fill="url(#pf-neoG)"/><path d="M60 201.2h44" stroke="#ff4f92" stroke-width="2"/>
    <rect x="6" y="3" width="26" height="124" rx="5" fill="url(#pf-neoG)"/>${[0, 1, 2].flatMap((a) => [0, 1, 2].map((b) => `<rect x="${13 + a * 4.4}" y="${62 + b * 4.4}" width="2.4" height="2.4" fill="#2b2930"/>`)).join("")}<rect x="13" y="88" width="11" height="8" rx="2.5" fill="#2b2930"/><rect x="31" y="3" width="8" height="124" rx="2.5" fill="url(#pf-neoP)"/><rect x="39" y="41" width="5" height="48" fill="url(#pf-neoP)"/><rect x="42" y="43" width="84" height="44" rx="3" fill="url(#pf-neoP)"/><path d="M122 45v40" stroke="#000" stroke-opacity=".22"/></svg>`).set({ x, y: bench - 105 * k, s: k });
  return { axle: { x: x + (80 - 67) * k, y: bench - 145 * k } };
};
// a new spool in its cardboard box, edge on as the spools
Film.carton = (root, sp) => node(root, `<div class="pf-carton"><i></i><div>${Film.dot(sp[0])}<span>${sp[2]}</span></div></div>`);
// the NFC sticker for other brands, 25 mm
Film.sticker = (root) => node(root, `<div class="pf-nfc"><svg viewBox="0 0 60 60"><path d="M30 8a22 22 0 1 0 22 22M30 16a14 14 0 1 0 14 14"/></svg></div>`);
// an AMS from the front: four spools side by side behind the cover. What stands in it is put on the stage between back() and glass().
Film.ams = (root) => {
  const back = node(root, `<div class="pf-ams back"><span class="lid"></span></div>`); let glass;
  const bay = (p, k) => ({ x: p.x + (-69 + k * 46) * (p.s || 1), y: p.y - 13 * (p.s || 1), s: 102 / 116 * (p.s || 1) });
  return { bay, close() { glass = node(root, `<div class="pf-ams glass"><span class="lid"></span><p>${"<i></i>".repeat(4)}</p></div>`); }, set(p, on = -1, open = 0) { back.set(p); glass.set(p); // open: 0 … 1; the lid hangs at the back, so once it is past the upright it stands behind the spools
    [glass, back].forEach((n, k) => { n.css(".lid", "transform", `perspective(700px) rotateX(${(open * 152).toFixed(1)}deg)`); n.css(".lid", "visibility", (open * 152 < 90) === !k ? "visible" : "hidden"); }); [...glass.e.querySelectorAll("i")].forEach((i, k) => i.classList.toggle("on", k === on)); } };
};
// a printer from the front; done (0…1) is how much of the vase stands
Film.printer = (root, hex) => {
  const n = node(root, `<div class="pf-printer"><div class="room"><i class="lamp"></i><i class="rod"></i><i class="pf-nozz"></i><svg class="vase" width="92" height="136" viewBox="0 0 92 136"><defs><clipPath id="pf-vase"><path d="M28 136C14 112 6 92 12 68 17 46 34 36 30 14L28 0h36l-2 14c-4 22 13 32 18 54 6 24-2 44-16 68z"/></clipPath></defs>
    <g clip-path="url(#pf-vase)"><rect width="92" height="136" fill="${hex}"/>${Array.from({ length: 9 }, (_, k) => `<path d="M${-60 + k * 20} 140Q${-20 + k * 20} 70 ${k * 20} -6" stroke="#fff" stroke-opacity=".2" stroke-width="5" fill="none"/>`).join("")}<rect width="92" height="136" fill="url(#pf-deep)"/>${Array.from({ length: 34 }, (_, k) => `<path d="M0 ${k * 4 + 2}h92" stroke="#000" stroke-opacity=".1"/>`).join("")}</g></svg><i class="bed"></i></div><footer><i></i><b></b></footer></div>`);
  const v = n.$(".vase"), h = n.$(".pf-nozz"), r = n.$(".rod"); n.done = (d, t = 0, busy = false) => { const p = Math.round(d * 400) / 400; v.style.clipPath = `inset(${((1 - p) * 100).toFixed(2)}% 0 0 0)`; const y = 136 * p, x = busy ? Math.sin(t * 7) * (14 + 12 * Math.sin(t * 1.7)) : 60; h.style.transform = `translate(${x.toFixed(1)}px,${(-y).toFixed(1)}px)`; r.style.transform = `translateY(${(-y).toFixed(1)}px)`; n.css("footer b", "width", (p * 100).toFixed(1) + "%"); return n; }; return n;
};
// a fingertip that taps at the time a
Film.tap = (root, k = 1) => { const n = node(root, `<div class="pf-tap"><i></i></div>`); return (t, a, x, y) => { const q = Film.part(t, a - .7, a - .1, Film.ease.out), z = Film.part(t, a, a + .5, Film.ease.out), o = q * (1 - Film.part(t, a + .25, a + .6)); n.set({ x, y: y + 26 * k * (1 - q), s: k * (1 - .18 * Film.part(t, a - .12, a) * (1 - Film.part(t, a + .05, a + .25))), o }); n.css("i", "transform", `scale(${(1 + 1.3 * z).toFixed(3)})`); n.css("i", "opacity", (z > 0 ? 1 - z : 0).toFixed(2)); }; };
Film.check = `<svg class="pf-check" viewBox="0 0 24 24"><path d="M6 12.5l4 4 8-9"/></svg>`;
// the letter of the cabinet in the addresses of its slots, as the texts have it (C‑2‑3, in German S‑2‑3)
Film.letter = () => (L("Now every slot has an address. <b>C‑2‑3</b> means: cabinet, level 2, slot 3.").match(/<b>(.)/) || [0, "C"])[1];
Film.sw = `<span class="pf-sw"><i></i></span>`;
// the window of the workshop: the sun and a few clouds by day; in the dark look the moon and stars, and now and then one falls
Film.window = (root) => {
  const star = (x, y, r) => `<path class="st" d="M${x} ${y - r}Q${x} ${y} ${x + r} ${y}Q${x} ${y} ${x} ${y + r}Q${x} ${y} ${x - r} ${y}Q${x} ${y} ${x} ${y - r}z"/>`, dot = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}"/>`;
  const cloud = `<path d="M14 34a13 13 0 0 1 3-25.6A19 19 0 0 1 53 12a12 12 0 0 1 9 22z"/>`;
  const n = node(root, `<div class="ws-window"><i></i><svg class="ws-sky" viewBox="0 0 316 306" aria-hidden="true">
    <g class="day"><g fill="#ffd65c">${[[62, .13], [46, .2], [34, .3]].map(([r, o]) => `<circle cx="236" cy="78" r="${r}" opacity="${o}"/>`).join("")}</g>
      <g class="rays" stroke="#ffc638" stroke-width="5" stroke-linecap="round">${[...Array(10)].map((_, k) => `<path d="M236 41v-9" transform="rotate(${k * 36} 236 78)"/>`).join("")}</g><circle cx="236" cy="78" r="25" fill="#ffcf45"/>
      <g fill="#fff"><g class="c1"><g opacity=".95">${cloud}</g></g><g class="c2"><g opacity=".8">${cloud}</g></g></g></g>
    <g class="night"><g fill="#fff">${[[30, 38, 1.5], [70, 88, 1.2], [118, 30, 1.7], [136, 112, 1.3], [24, 134, 1.3], [92, 158, 1.5], [182, 34, 1.4], [196, 142, 1.6], [288, 128, 1.4], [296, 32, 1.6], [250, 170, 1.2], [58, 190, 1.1]].map((p) => dot(...p)).join("")}${[[50, 62, 7], [108, 78, 5.5], [128, 176, 5], [186, 92, 5.5], [284, 172, 6]].map((p) => star(...p)).join("")}</g>
      <g fill="#ffeebc"><circle cx="238" cy="78" r="58" opacity=".07"/><circle cx="238" cy="78" r="42" opacity=".1"/></g><path fill="#ffeebc" d="M249 51A29 29 0 1 0 266 91A23.5 23.5 0 0 1 249 51z"/>
      <path class="fall" d="M0 0L-46 -21" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/></g></svg><u></u><b></b><s></s></div>`);
  const q = (c) => n.e.querySelector(c), rays = q(".rays"), c1 = q(".c1"), c2 = q(".c2"), fall = q(".fall"), st = [...n.e.querySelectorAll(".st")], drift = (t, v, from) => (from + t * v) % 400 - 72;
  n.sky = (t) => {
    if (root.closest(".pf")?.classList.contains("dark")) {
      st.forEach((e, k) => (e.style.opacity = (.62 + .38 * Math.sin(t * (1.1 + k * .23) + k * 1.9)).toFixed(2)));
      const u = (t + 3) % 13 / .9; fall.style.opacity = u < 1 ? Math.sin(u * Math.PI).toFixed(2) : 0; if (u < 1) fall.setAttribute("transform", `translate(${(60 + u * 120).toFixed(1)} ${(30 + u * 55).toFixed(1)})`);
    } else {
      rays.setAttribute("transform", `rotate(${(t * 5 % 360).toFixed(1)} 236 78)`);
      c1.setAttribute("transform", `translate(${drift(t, 4, 120).toFixed(1)} 118)`); c2.setAttribute("transform", `translate(${drift(t, 2.6, 330).toFixed(1)} 30) scale(.74)`);
    }
  };
  return n;
};
})();
