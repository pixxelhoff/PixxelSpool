// What the films show: spools as they stand on a shelf (edge on, the filament to the front), the shelf, reader, AMS, printer, phone and the parts of the app.
(() => {
const { node } = Film;
// color, name, number, line
Film.SP = () => [["#d8322c", L("Red"), "10200", "PLA Basic"], ["#ff7a1a", L("Orange"), "10300", "PLA Basic"], ["#f7c72c", L("Yellow"), "10400", "PLA Basic"], ["#2f9e4d", L("Green"), "10501", "PLA Basic"],
  ["#1597a5", L("Cyan"), "10603", "PLA Basic"], ["#2563d9", L("Blue"), "10601", "PLA Basic"], ["#7b45cf", L("Purple"), "10700", "PLA Basic"], ["#ee5f93", L("Pink"), "10203", "PLA Basic"],
  ["#f4f4f0", L("Jade White"), "10100", "PLA Basic"], ["#93d6ba", L("Mint"), "10502", "PLA Matte"], ["#232327", L("Black"), "11101", "PLA Matte"], ["#b4b8c0", L("Silver"), "10102", "PLA Basic"], ["#8a5a3c", L("Brown"), "10800", "PLA Basic"], ["#6b7076", L("Gray"), "10103", "PLA Basic"]];
const dim = (hex) => { const n = parseInt(hex.slice(1), 16); return ((n >> 16) * .3 + (n >> 8 & 255) * .59 + (n & 255) * .11) < 150; };
// the light on round filament, shared by all spools
Film.defs = `<svg class="pf-defs" aria-hidden="true"><defs>
  <linearGradient id="pf-round" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity=".34"/><stop offset=".1" stop-color="#000" stop-opacity=".08"/><stop offset=".27" stop-color="#fff" stop-opacity=".36"/><stop offset=".42" stop-color="#fff" stop-opacity=".06"/><stop offset=".68" stop-color="#000" stop-opacity=".1"/><stop offset="1" stop-color="#000" stop-opacity=".52"/></linearGradient>
  <linearGradient id="pf-deep" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#000" stop-opacity=".42"/><stop offset=".16" stop-color="#000" stop-opacity="0"/><stop offset=".84" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".42"/></linearGradient>
  <linearGradient id="pf-flange" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--pf-fl1)"/><stop offset=".3" stop-color="var(--pf-fl2)"/><stop offset="1" stop-color="var(--pf-fl3)"/></linearGradient>
  <pattern id="pf-wind" width="2.9" height="8" patternUnits="userSpaceOnUse"><rect width=".9" height="8" fill="#000" fill-opacity=".17"/><rect x="1.3" width=".7" height="8" fill="#fff" fill-opacity=".13"/></pattern></defs></svg>`;
// a spool, 44 × 116; fill(0…1) is what is left on it
Film.spool = (root, hex) => {
  const n = node(root, `<svg class="pf-spool" width="44" height="116" viewBox="0 0 44 116"><rect class="pf-core" x="7" y="43" width="30" height="30"/>
    <g class="fil"><rect x="6.5" y="8" width="31" height="100" rx="1.5" fill="${hex}"/><rect x="6.5" y="8" width="31" height="100" rx="1.5" fill="url(#pf-wind)"/><rect x="6.5" y="8" width="31" height="100" rx="1.5" fill="url(#pf-round)"/><rect x="6.5" y="8" width="31" height="100" fill="url(#pf-deep)"/></g>
    <rect class="pf-fl" x="1" y="1" width="6.4" height="114" rx="3.2"/><rect class="pf-fl" x="36.6" y="1" width="6.4" height="114" rx="3.2"/><path class="pf-fh" d="M2.4 5v104M38 5v104"/></svg>`), fil = n.$(".fil"); let f = 1;
  n.fill = (v) => { const k = Math.round((.31 + .69 * Math.max(0, v)) * 500) / 500; if (k !== f) { f = k; fil.style.transform = `scaleY(${k})`; } fil.style.visibility = v > .004 ? "" : "hidden"; return n; }; return n;
};
// a shelf of wood; at(level, place) is the middle of a spool standing there
Film.shelf = (root, { x, y, cols, rows, pitch = 60, lh = 138, sh = 116, pad = 10 }) => {
  const b = 9, side = 11, w = cols * pitch + 2 * (side + pad), h = rows * lh + b, n = node(root, `<div class="pf-shelf" style="width:${w}px;height:${h}px">${Array.from({ length: rows }, (_, k) => `<i style="top:${b + k * lh}px;height:${lh - b}px"></i><b style="top:${(k + 1) * lh}px;height:${b}px"></b>`).join("")}<b style="top:0;height:${b}px"></b><u></u><u></u></div>`);
  return { n, w, h, mid: { x: x + w / 2, y: y + h / 2 }, at: (l, p) => ({ x: x + side + pad + pitch * (p + .5), y: y + (l + 1) * lh - sh / 2, s: sh / 116 }) };
};
// a slot of the storage as the app shows it: the color with its number, or free
Film.tile = (root, sp, { w = 48, h = 64, name = "" } = {}) => node(root, `<div class="pf-tile${sp ? dim(sp[0]) ? " dk" : "" : " free"}" style="width:${w}px;height:${h}px;${sp ? `--c:${sp[0]}` : ""}"><span>${sp ? sp[2] : name}</span></div>`);
Film.card = (root, html, w, cls = "") => node(root, `<div class="pf-card ${cls}" style="width:${w}px">${html}</div>`);
Film.row = (k, v, cls = "") => `<div class="pf-row ${cls}"><span>${esc(k)}</span><b>${v}</b></div>`;
Film.dot = (hex) => `<i class="pf-dot" style="background:${hex}"></i>`;
Film.pill = (root, html, cls = "") => node(root, `<div class="pf-pill ${cls}">${html}</div>`);
// the head of a spool's card: its color, name and line
Film.who = (sp, sub) => `<div class="pf-who"><i style="background:${sp[0]}"></i><div><b>${esc(sp[1])}</b><span>${esc(sub || `${sp[3]} · ${sp[2]}`)}</span></div></div>`;
const LOGO = `<img src="static/logo.svg?v=5" alt="">`, WORD = `Pi<em>xx</em>elSpool`;
// the app in a window
Film.win = (root, w, h, tab = 0) => node(root, `<div class="pf-win" style="width:${w}px;height:${h}px"><header>${LOGO}<b>${WORD}</b><nav>${[L("Storage"), L("Print"), L("Shopping"), L("Colors"), L("Statistics")].map((s, k) => `<span class="${k === tab ? "on" : ""}">${esc(s)}</span>`).join("")}</nav></header></div>`);
Film.phone = (root, html = "") => node(root, `<div class="pf-phone"><div class="scr">${html}</div></div>`);
Film.brand = `<div class="pf-brand">${LOGO}<b>${WORD}</b></div>`;
// the NFC reader from the front; on(k) lights it, ring(t, start) sends waves
Film.reader = (root) => {
  const w = [0, 1, 2].map(() => node(root, `<div class="pf-wave"></div>`)), n = node(root, `<div class="pf-reader"><i></i></div>`);
  return { n, set(p, lit = 0, t = 0) { n.set(p); n.css("i", "opacity", (0.25 + .75 * lit).toFixed(2)); w.forEach((e, k) => { const q = (t * .9 + k / 3) % 1; e.set({ x: p.x, y: p.y - (14 + q * 62) * (p.s || 1), s: (.75 + q * .55) * (p.s || 1), o: lit * (1 - q) * Math.min(1, q * 5) * .9 * (p.o ?? 1) }); }); } };
};
// an AMS from the front: four spools side by side behind the cover. What stands in it is put on the stage between back() and glass().
Film.ams = (root) => {
  const back = node(root, `<div class="pf-ams back"></div>`); let glass;
  const bay = (p, k) => ({ x: p.x + (-105 + k * 70) * (p.s || 1), y: p.y - 12 * (p.s || 1), s: .98 * (p.s || 1) });
  return { bay, close() { glass = node(root, `<div class="pf-ams glass"><span></span><p>${"<i></i>".repeat(4)}</p></div>`); }, set(p, on = -1) { back.set(p); glass.set(p); [...glass.e.querySelectorAll("i")].forEach((i, k) => i.classList.toggle("on", k === on)); } };
};
// a printer from the front; done (0…1) is how much of the vase stands
Film.printer = (root, hex) => {
  const n = node(root, `<div class="pf-printer"><div class="room"><i class="lamp"></i><i class="rod"></i><i class="pf-nozz"></i><svg class="vase" width="92" height="136" viewBox="0 0 92 136"><defs><clipPath id="pf-vase"><path d="M28 136C14 112 6 92 12 68 17 46 34 36 30 14L28 0h36l-2 14c-4 22 13 32 18 54 6 24-2 44-16 68z"/></clipPath></defs>
    <g clip-path="url(#pf-vase)"><rect width="92" height="136" fill="${hex}"/>${Array.from({ length: 9 }, (_, k) => `<path d="M${-60 + k * 20} 140Q${-20 + k * 20} 70 ${k * 20} -6" stroke="#fff" stroke-opacity=".2" stroke-width="5" fill="none"/>`).join("")}<rect width="92" height="136" fill="url(#pf-deep)"/>${Array.from({ length: 34 }, (_, k) => `<path d="M0 ${k * 4 + 2}h92" stroke="#000" stroke-opacity=".1"/>`).join("")}</g></svg><i class="bed"></i></div><footer><i></i><b></b></footer></div>`);
  const v = n.$(".vase"), h = n.$(".pf-nozz"), r = n.$(".rod"); n.done = (d, t = 0, busy = false) => { const p = Math.round(d * 400) / 400; v.style.clipPath = `inset(${((1 - p) * 100).toFixed(2)}% 0 0 0)`; const y = 136 * p, x = busy ? Math.sin(t * 7) * (14 + 12 * Math.sin(t * 1.7)) : 60; h.style.transform = `translate(${x.toFixed(1)}px,${(-y).toFixed(1)}px)`; r.style.transform = `translateY(${(-y).toFixed(1)}px)`; n.css("footer b", "width", (p * 100).toFixed(1) + "%"); return n; }; return n;
};
// a fingertip that taps at the time a
Film.tap = (root) => { const n = node(root, `<div class="pf-tap"><i></i></div>`); return (t, a, x, y) => { const q = Film.part(t, a - .7, a - .1, Film.ease.out), z = Film.part(t, a, a + .5, Film.ease.out), o = q * (1 - Film.part(t, a + .25, a + .6)); n.set({ x, y: y + 26 * (1 - q), s: 1 - .18 * Film.part(t, a - .12, a) * (1 - Film.part(t, a + .05, a + .25)), o }); n.css("i", "transform", `scale(${(1 + 1.3 * z).toFixed(3)})`); n.css("i", "opacity", (z > 0 ? 1 - z : 0).toFixed(2)); }; };
Film.check = `<svg class="pf-check" viewBox="0 0 24 24"><path d="M6 12.5l4 4 8-9"/></svg>`;
// the letter of the cabinet in the addresses of its slots, as the texts have it (C‑2‑3, in German S‑2‑3)
Film.letter = () => (L("Now every slot has an address. <b>C‑2‑3</b> means: cabinet, level 2, slot 3.").match(/<b>(.)/) || [0, "C"])[1];
Film.sw = `<span class="pf-sw"><i></i></span>`;
})();
