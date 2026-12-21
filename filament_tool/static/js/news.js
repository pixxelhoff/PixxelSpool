// Refreshing the data, messages after the start
// ------------------------------------------------------------ storage view
// OPT-2/DRU-10: an open spool card follows changes made elsewhere (another device, the AMS, a restored backup); not
// while something is being typed into it. A spool that is gone closes the card.
async function syncPanelSpool() {
  const p = panel; if (p?.kind !== "spool" || !p.spool?.id) return;
  let r; try { r = await fetch(`api/spools/${p.spool.id}`, { cache: "no-store" }); } catch (e) { return; }
  if (panel !== p) return;
  const s = await r.json().catch(() => null); if (!s || panel !== p) return;
  if (!r.ok) { if (s.error === "Spool not found") { panel = null; render(); highlight(null); } return; }
  const keys = ["slot_id", "status", "ams_slot", "printer_id", "price", "remain_pct", "updated_at", "opened_at", "received_at", "note", "container", "ams_auto", "is_refill"];
  if (keys.every((k) => JSON.stringify(s[k] ?? null) === JSON.stringify(p.spool[k] ?? null))) return;
  const el = $("#panel"), typing = el?.contains(document.activeElement) && document.activeElement.matches("input, textarea, select");
  if (typing) return;
  p.spool = { ...p.spool, ...s }; render();
}
// the loading screen goes for good once it has faded: hidden, its animations would keep running and hold memory
function bootDone() { document.body.classList.remove("booting"); setTimeout(() => $("#boot")?.remove(), 800); }
// many changes in a row (a whole delivery, another device): one refresh runs, at most one more waits for it
function liveRefresh() {
  const r = liveRefresh;
  if (r.now) return r.next ||= r.now.catch(() => {}).then(() => { r.next = null; return liveRefresh(); });
  return r.now = refresh().finally(() => { r.now = null; });
}
async function refresh() {
  const first = !overview;
  overview = await api("api/overview");
  if (first && scales().length) drawWreaders();      // drawn before the printers' names were known
  if (first) drawAudit();
  if (SORT.on && !SORT.before) sortReplay();   // planned sort changes stay visible while new data comes in
  syncLook(); applyLang(); fillSettings();
  drawJob(); checkFit();
  drawProject(); if (imgPts.length) drawImgPick(); if (tmf) drawTmf();
  api("api/insights").then((i) => { const first = !insights; insights = i; drawInsights(); drawProject(); if (first) drawBulk(); }).catch(() => {});
  loadPrinter(); loadClimate(); drawClimWarn();
  if (haSensors === null && overview.ha?.status === "connected") loadSensors();
  setBell(overview.notices);
  drawStorage(); drawStats(); drawReturns(); drawToday(); drawAms(); setReader(overview.reader); setHa(overview.ha); drawLog(); loadReorg(); wizSync();
  if (view === "catalog") loadCatalog();
  syncPanelSpool();
  if ($("#usedtool")?.classList.contains("open")) loadUsedUp();   // a spool put back leaves the used-up list right away
  let resume = null;
  try { resume = sessionStorage.getItem("wizStep"); sessionStorage.removeItem("wizStep"); } catch (e) {}
  if ((resume !== null || overview.settings?.setup_done === false) && !wiz.open) openWizard(+resume || 0);
  bootDone();   // shown only now, so a first start goes straight to the wizard
  if (!refresh.done) { refresh.done = true; openSlotHash(); loadUpdate(); if (!wiz.open) { await keepLang(); await keepCountry(); startNews(); } }   // version and last update check for the status menu
  setTimeout(askNewAmsSpools, 1200);
  setTimeout(askRefillAms, 1600);
}
// ------------------------------------------------------------ messages after the start
// which one is due, and for whom, is decided by the server (news.py, all messages are listed there). Here is the window.
const newsIds = () => { try { return JSON.parse(pref("newsSeen", "[]")); } catch (e) { return []; } };
let newsBusy = false, newsModels = null;
async function startNews(greeted = false) {
  const wish = new URLSearchParams(location.search).get("news");      // ?news=<id>: look at one, it does not count as seen
  if (wish) return showNews(wish);
  if (newsBusy || $("#upreturn")) return;
  newsBusy = true;
  try {
    const r = await api(`api/news?since=${encodeURIComponent(pref("seenVersion", ""))}&got=${encodeURIComponent(newsIds().join(","))}${greeted ? "&greeted=1" : ""}`), n = r.item;
    // seen only once the window was closed with its button: who leaves through a tile finds it again at the next start
    const seen = () => {
      if (n?.scene) return api("api/news/seen", { method: "POST", body: { id: n.id } }).catch(() => {});      // a greeting: the version's news still follows
      if (n?.once === "device") setPref("newsSeen", JSON.stringify([...newsIds(), n.id].slice(-50)));
      else if (n && !n.release) api("api/news/seen", { method: "POST", body: { id: n.id } }).catch(() => {});
      setPref("seenVersion", r.version);
    };
    if (!n && !r.notes) return seen();
    while (busyForAsk() || document.body.classList.contains("wizopen")) await new Promise((go) => setTimeout(go, 2000));
    if (n?.scene) { if (await helloWindow(n, r.more)) { await seen(); setTimeout(() => startNews(true), 260); } } else await newsWindow(r, seen);
  } catch (e) { /* offline: at the next start */ } finally { newsBusy = false; }
}
// a greeting: an animated picture, a few lines, one button
async function helloWindow(n, more) {
  const name = '<span class="wordmark" translate="no">Pi<span class="xx"><span>x</span><span>x</span></span>elSpool</span>';
  const p = [n.text, ...(n.lines || [])].map((t) => `<p>${esc(L(t))}</p>`).join("").replace("PixxelSpool", name)      // only the first one is pink and hops
    .replace(/\[([^\]]+)\](\(wish\))?/g, (_, t, w) => `<a href="${GH_REPO}${w ? "/issues/new?template=feature_request.yml" : ""}" target="_blank" rel="noopener">${t}</a>`);
  const y = n.year, best = y?.top[0], num = (v, t) => `<div><b>${v}</b><span>${t}</span></div>`;
  const year = !y?.prints ? "" : `<div class="helloyear"><h4>${L("Since you've been using PixxelSpool")}</h4>${num(y.prints.toLocaleString(NUMLOC()), L("Prints"))}${num(gkg(y.grams), L("Filament"))}${best ? `<p>${sw(best)}<span>${L("Favorite color")}<b>${title(best)}</b></span></p>` : ""}</div>`;
  const shown = ask(`<div class="hellopic" aria-hidden="true"></div><div class="hellotext"><h3>${esc(L(n.title))}</h3>${year ? p.replace("</p>", "</p>" + year) : p}<p class="hellosign" translate="no">pixxelhoff</p></div>`,
    { block: true, noCancel: true, keep: true, ok: L(more ? n.button.label : "Let's go"), cls: "hellodlg" });
  const pic = [...document.querySelectorAll(".hellodlg .hellopic")].pop();
  if (n.scene === "year") yearScene(pic, y); else xmasScene(pic);
  if (n.scene === "tree") pic.onclick = (e) => { const b = e.target.closest(".xsail, .xroll"); if (b) nudge(b); else if (e.target.closest(".xtree")) xmasScene(pic); };      // a tap on the tree prints it once more
  return await shown;
}
// a tap on what stands under the tree: a boat rocks and lets off steam (or its hat hops), a spool jumps
function nudge(g) {
  if (calmOn()) return;
  const go = (el, frames, duration, more = {}) => el.animate(frames, { duration, easing: "ease-in-out", ...more }), b = g.querySelector(".xb");
  if (!b) return go(g.querySelector(".xjump"), [{ transform: "none" }, { transform: "translateY(1px) scale(1.06, .92)", offset: .14 }, { transform: "translateY(-15px) rotate(-7deg)", offset: .42 }, { transform: "translateY(0) scale(1.05, .93)", offset: .72 }, { transform: "none" }], 620);
  go(b, [0, -11, 9, -7, 5, -3, 1.5, 0].map((r, i) => ({ transform: `translateY(${i % 2 ? -1.5 : 0}px) rotate(${r}deg)` })), 2200, { easing: "ease-out" });
  const hat = b.querySelector(".xhat");
  if (hat) return go(hat, [{ transform: "none" }, { transform: "translateY(-13px) rotate(-16deg)", offset: .3 }, { transform: "translateY(-11px) rotate(12deg)", offset: .5 }, { transform: "translateY(1px)", offset: .8 }, { transform: "none" }], 900);
  for (let i = 0; i < 4; i++) {
    const c = document.createElementNS("http://www.w3.org/2000/svg", "circle");
    for (const [k, v] of Object.entries({ cx: -8.5, cy: -50, r: 3, fill: "#fff", opacity: 0, "pointer-events": "none", class: "xsteam" })) c.setAttribute(k, v);
    b.append(c);
    go(c, [{ opacity: .85, transform: "scale(.5)" }, { opacity: 0, transform: `translate(${-5 - i * 3}px, ${-20 - i * 3}px) scale(2.1)` }], 1100, { delay: i * 230, easing: "ease-out" }).onfinish = () => c.remove();
  }
}
// parts of both pictures: stars, snow, and the print head (its nozzle is at 0, 0)
const nightSky = () => Array.from({ length: 26 }, (_, k) => `<circle class="xsky" style="--t:${(k * 7) % 30 / 10}s" cx="${(k * 97 + 23) % 640}" cy="${(k * 53 + 11) % 170}" r="${k % 4 ? .9 : 1.5}"/>`).join("");
const snowfall = (n) => Array.from({ length: n }, (_, k) => `<i style="left:${(k * 61 + 7) % 100}%;--s:${[3, 4, 6, 3, 5][k % 5]}px;--t:${5 + (k * 13) % 8}s;--w:${(k * 29) % 150 / 10}s;--x:${(k % 2 ? 1 : -1) * (12 + (k * 11) % 26)}px;opacity:${[.5, .75, .95, .6, .85][k % 5]}"></i>`).join("");
const printHead = (feed) => `<g class="xhead"><path d="M0 -50C8 -96 60 -110 96 -190" fill="none" stroke="url(#${feed})" stroke-width="3.6"/><rect x="-21" y="-50" width="42" height="36" rx="8" fill="#e9ebf1"/><rect x="-21" y="-50" width="42" height="13" rx="6.5" fill="#fff"/>
        <path d="M-11 -32L-1 -20M-1 -32L-11 -20M1 -32L11 -20M11 -32L1 -20" stroke="#d81b78" stroke-width="3.4" stroke-linecap="round"/><path d="M-9 -14H9L3 -5H-3Z" fill="#b9853b"/><circle r="5" cy="-3" fill="#ffd98a" opacity=".8"/></g>`;
// New Year: the head prints the year in rainbow filament, layer by layer from the empty plate up and with tree supports under
// everything that would hang in the air. They break off when it is done, then the sky fills with fireworks made of filament.
// The first one is the pink xx (they hop), the others also take the colors printed most so far.
// A tap into the sky sends one up there, a tap on the year prints it once more.
function yearScene(box, old) {
  const calm = calmOn(), RB = ["#ff4d5e", "#ff9838", "#ffd93b", "#3ccf6e", "#37a8ff", "#8a63ff", "#f04fc0"], PINK = "#ff3d97";
  const bright = (h) => { const v = parseInt(String(h || "").replace("#", "").slice(0, 6), 16); return (v >> 16) * .3 + (v >> 8 & 255) * .59 + (v & 255) * .11 > 95; };      // the others would not show at night
  const cols = [...new Set([...(old?.top || []).map((t) => cssCol(colsOf(t)[0] || t.hex || "")).filter(bright), ...RB])];
  // the digits, cut off flat at the bottom (BASE) so that they stand on the plate; their back lies a little higher and to the right
  const GLYPH = { 0: "M29 0C-9 0 -9 92 29 92S67 0 29 0", 2: "M2 25C2 -8 56 -9 56 24C56 45 30 62 2 92H57", 7: "M1 0H57C42 26 29 56 25 92" }, W = 58, STEP = 82, TOP = 181, HALF = 8.5, BASE = 97, BACK = "translate(6 -5)";
  // the supports: bent limbs from where to where, with the bend in between and the radius at both ends
  const TREE = { 0: [[29, 84, 29, 80, 28.5, 76, 5.5, 3], [28.5, 76, 27, 60, 29, 46, 3, 2.6], [29, 46, 25, 32, 17.5, 17, 2.4, 1.2], [29, 46, 29, 28, 29, 8, 2.4, 1.2], [29, 46, 33, 32, 40.5, 17, 2.4, 1.2], [-3, 97, -2, 91, 2.5, 86, 3.4, 1.3], [61, 97, 60, 91, 55.5, 86, 3.4, 1.3]],
    2: [[-11, 97, -11, 93, -11.2, 88, 5.6, 3.3], [-11.2, 88, -11.500, 68, -6, 54, 3.3, 2.8], [-6, 54, .5, 46, 1.5, 33, 2.500, 1.3], [-6, 54, 9, 44, 16, 28, 2.500, 2], [16, 28, 19, 19, 16, 12, 1.9, 1.1], [16, 28, 23, 20, 29, 8, 2, 1.2], [16, 28, 32, 24, 40, 11, 1.8, 1.1]],
    7: [[2, 97, 2, 93, 1.8, 88, 6.2, 3.8], [1.8, 88, 0, 68, 7, 50, 3.8, 3], [7, 50, -2, 34, -2.500, 8, 2.500, 1.3], [7, 50, 8, 28, 10, 8, 2.500, 1.3], [7, 50, 19, 34, 22, 8, 2.500, 1.3], [7, 50, 29, 38, 34, 8, 2.4, 1.2]] };
  const bend = ([a, b, c, d, e, f, r, q]) => Array.from({ length: 9 }, (_, k) => { const t = k / 8, u = 1 - t, dx = u * (c - a) + t * (e - c), dy = u * (d - b) + t * (f - d), l = Math.hypot(dx, dy);
    return { x: u * u * a + 2 * u * t * c + t * t * e, y: u * u * b + 2 * u * t * d + t * t * f, r: r + (q - r) * t, nx: -dy / l, ny: dx / l }; });
  const limbs = (c, k = 1, off = 0) => TREE[c].map((t) => { const q = bend(t), at = (p, m) => `${(p.x + p.nx * p.r * (m * k + off)).toFixed(1)} ${(p.y + p.ny * p.r * (m * k + off)).toFixed(1)}`;
    return `M${[...q.map((p) => at(p, 1)), ...q.reverse().map((p) => at(p, -1))].join("L")}Z`; }).join("");
  const digits = [...String((old?.year || 2026) + 1)], X0 = 320 - (STEP * (digits.length - 1) + W) / 2;
  // the layers: how far up each one goes, from where to where there is something to lay, and when (faster and faster)
  const LAYER = 6, FOOT = TOP + BASE, N = Math.ceil((BASE + HALF) / LAYER), layers = [], probe = document.createElementNS("http://www.w3.org/2000/svg", "path");
  const spots = digits.flatMap((c, i) => { probe.setAttribute("d", GLYPH[c]); const len = probe.getTotalLength(), x = X0 + i * STEP;
    return [...Array.from({ length: 81 }, (_, k) => { const p = probe.getPointAtLength(len * k / 80); return [x + p.x, TOP + p.y, HALF]; }), ...TREE[c].flatMap((t) => bend(t).map((p) => [x + p.x, TOP + p.y, p.r]))]; });
  let end = 320;
  for (let i = 0; i < N; i++) {
    const y = FOOT - (i + 1) * LAYER, xs = spots.filter((q) => q[1] + q[2] > y && q[1] - q[2] < y + LAYER), dur = 85 + 185 * (1 - i / (N - 1)) ** 1.5;
    layers.push({ y, from: Math.min(...xs.map((q) => q[0] - q[2])) - 2, to: Math.max(...xs.map((q) => q[0] + q[2])) + 8, at: end, dur }); end += dur;
  }
  const line = (c, more, cls = "yl") => `<path class="${cls}" d="${GLYPH[c]}" ${more}/>`, spot = (i, html) => `<g transform="translate(${X0 + i * STEP} ${TOP})">${html}</g>`, clip = calm ? "" : ' clip-path="url(#yclip)"';
  const rain = (id, cs, off) => `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${off}" y1="0" x2="${off + 260}" y2="120" spreadMethod="repeat">${[...cs, cs[0]].map((c, k) => `<stop offset="${(k / 7).toFixed(3)}" stop-color="${c}"/>`).join("")}${calm ? "" : `<animateTransform attributeName="gradientTransform" type="translate" from="0 0" to="260 120" dur="9s" repeatCount="indefinite"/>`}</linearGradient>`;
  const DEEP = ["#8c2436", "#8f5220", "#8c7620", "#1f7540", "#1d5d8f", "#4b348f", "#87286b"];
  box.innerHTML = `<canvas></canvas><svg viewBox="0 0 640 310" preserveAspectRatio="xMidYMax slice"><defs>${digits.map((_, i) => rain(`yr${i}`, RB, -i * STEP) + rain(`yd${i}`, DEEP, -i * STEP)).join("")}
      <radialGradient id="yglow"><stop offset="0" stop-color="currentColor" stop-opacity=".75"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></radialGradient>
      <pattern id="ylay" width="10" height="${LAYER / 2}" patternUnits="userSpaceOnUse"><rect width="10" height="1" fill="rgba(10,5,40,.2)"/></pattern><clipPath id="yflat"><rect x="-40" y="-40" width="140" height="${40 + BASE}"/></clipPath>
      <clipPath id="yclip"><rect x="-200" y="${FOOT}" width="1040" height="0"/><rect x="-200" y="${FOOT}" width="0" height="${LAYER}"/></clipPath>
      <linearGradient id="yfeed" x1="0" y1="1" x2="1" y2="0">${RB.map((c, k) => `<stop offset="${(k / 6).toFixed(3)}" stop-color="${c}"/>`).join("")}</linearGradient></defs>
    ${nightSky()}<g class="xfar"><path d="M-200 262H0Q120 226 260 258T640 244H840V420H-200Z" fill="#5a5f86"/></g>
    <g class="xcam"><path d="M-200 284H0Q150 258 330 276T640 270H840V420H-200Z" fill="#eef3ff"/><ellipse class="yshine" cx="320" cy="290" rx="330" ry="42" fill="url(#yglow)"/>
    <ellipse cx="320" cy="283" rx="196" ry="22" fill="#1b1e26"/><ellipse cx="320" cy="277" rx="196" ry="22" fill="#4a505e"/><ellipse cx="320" cy="277" rx="188" ry="19.5" fill="#333845"/>
    <g class="yfeet">${digits.map((_, i) => `<ellipse cx="${X0 + i * STEP + 33}" cy="${FOOT - 1}" rx="42" ry="5.500"/>`).join("")}</g>
    <g transform="${BACK}"${clip}>${digits.map((c, i) => spot(i, `<g class="ydig" data-i="${i}"><g clip-path="url(#yflat)">${line(c, `stroke="url(#yd${i})"`)}</g></g>`)).join("")}</g>
    ${calm ? "" : `<g class="ysups"${clip}>${digits.map((c, i) => spot(i, `<g class="ysup"><path d="${limbs(c)}" fill="#8f98ae"/><path d="${limbs(c, .58, -.3)}" fill="#e9edf6"/><path d="${limbs(c)}" fill="url(#ylay)"/></g>`)).join("")}</g>`}
    <g class="yyear"${clip}>${digits.map((c, i) => spot(i, `<g class="ydig" data-i="${i}"><g clip-path="url(#yflat)">${line(c, `stroke="url(#yr${i})"`)}${line(c, 'stroke="url(#ylay)"')}${line(c, 'stroke="rgba(10,5,40,.2)" transform="translate(0 4)"', "yl thin")}${line(c, 'stroke="rgba(255,255,255,.42)" transform="translate(0 -4)"', "yl thin")}</g><rect x="-12" y="-12" width="84" height="110" fill="transparent"/></g>`)).join("")}</g>
    <g class="xrail"><rect x="-200" y="-31" width="1040" height="5" rx="2.5" fill="#565d6d"/><rect x="-200" y="-31" width="1040" height="1.6" rx=".8" fill="#8b93a5"/>${printHead("yfeed")}</g></g>
  </svg><div class="xsnow">${snowfall(16)}</div>`;
  const $y = (c) => box.querySelector(c), cv = $y("canvas"), g = cv.getContext("2d"), rail = $y(".xrail"), rnd = (a, b) => a + Math.random() * (b - a);
  // the sky is drawn in the units of the picture above it
  const size = () => { const w = box.clientWidth, h = box.clientHeight, r = Math.min(2, devicePixelRatio || 1); return { w, h, r, s: Math.max(w / 640, h / 310) }; };
  const clear = () => { const { w, h, r, s } = size(); if (cv.width !== Math.round(w * r) || cv.height !== Math.round(h * r)) { cv.width = Math.round(w * r); cv.height = Math.round(h * r); }
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cv.width, cv.height); g.setTransform(s * r, 0, 0, s * r, (w / 2 - 320 * s) * r, (h - 310 * s) * r); g.lineCap = g.lineJoin = "round"; };
  const stroke = (pts, col, w, a) => { g.globalAlpha = Math.max(0, a); g.strokeStyle = col; g.lineWidth = w; g.beginPath(); pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.stroke(); };
  const ball = (x, y, r, col, a) => { g.globalAlpha = Math.max(0, a); g.fillStyle = col; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
  // strands of filament fly apart, slow down, sink and fade
  const strands = (n, R, col, col2) => Array.from({ length: n }, (_, i) => ({ a: (i + rnd(-.25, .25)) / n * Math.PI * 2, v: R * (i % 3 ? 1 : .58) * rnd(.9, 1.08), col: i % 3 ? col : col2 }));
  const burst = (b, t) => { const T = 2; if (t > T) return false;
    const pos = (p, u) => { const e = 1 - Math.exp(-3.1 * u); return [b.x + Math.cos(p.a) * p.v * e, b.y + Math.sin(p.a) * p.v * e + 17 * u * u]; }, fade = 1 - (t / T) ** 2.4;
    if (t < .3) ball(b.x, b.y, 8 + t * 90, "#fff", .5 * (1 - t / .3));
    for (const p of b.p) { const from = Math.max(0, t - .34); stroke(Array.from({ length: 6 }, (_, k) => pos(p, from + (t - from) * k / 5)), p.col, 3.4 - 1.5 * t / T, fade); const [x, y] = pos(p, t); ball(x, y, 1.5, "#fff", fade * .9); }
    return true; };
  // the pink xx: they pop up, hop in turns (a hop has its height and the squeeze on landing) and crumble
  const XX = [-25, 25].flatMap((c) => [-1, 1].map((d) => [c, d])), XR = 19, HOP = .52, HOPS = [38, 32, 24];
  const xx = (b, t) => { const T = 3.8, HOLD = 2.4; if (t > T) return false;
    burst({ ...b, p: b.p }, t);
    const z = t < .5 ? 1 + .28 * Math.sin(t / .5 * Math.PI) : 1, e = Math.min(1, 1 - Math.exp(-9 * t)) * z, fall = Math.max(0, t - HOLD), a = 1 - (fall / (T - HOLD)) ** 1.4;
    for (const [c, d] of XX) {
      const h = (t - .5 - (c > 0 ? HOP / 2 : 0)) / HOP, u = h % 1, hop = h > 0 && h < HOPS.length, up = hop ? 4 * u * (1 - u) * HOPS[Math.floor(h)] : 0, q = hop ? Math.max(0, 1 - Math.min(u, 1 - u) / .16) * .2 : 0;
      const at = (k) => [b.x + (c + k * XR * (1 + q * .8)) * e, b.y - up + (d * k * (1 - q) + q) * XR * 1.16 * e];
      if (!fall) { stroke([at(-1), at(1)], PINK, 10.5, 1); stroke([at(-1), at(1)].map(([x, y]) => [x - .6, y - 2.4]), "#ffb3d6", 1.8, .9); }
      else for (let k = -5; k <= 5; k++) { const [x, y] = at(k / 5), w = Math.abs(Math.sin(k * 12.9 + c + d * 7)); ball(x + (w - .5) * 34 * fall, y + (20 + 60 * w) * fall * fall, 4.6 - 1.8 * fall, PINK, a); }
    }
    return true; };
  const rocket = (b, t) => { const T = .7; if (t > T) return false;
    const pos = (u) => { const e = 1 - (1 - u) ** 2; return [b.x + b.dx * (1 - e), 268 + (b.y - 268) * e]; }, u = t / T, from = Math.max(0, u - .3);
    stroke(Array.from({ length: 8 }, (_, k) => pos(from + (u - from) * k / 7)), b.col, 2.6, .9); ball(...pos(u), 2, "#fff", 1); return true; };
  if (calm) {
    rail.remove(); box.classList.add("still"); box.onclick = null;
    const set = [[150, 78, 60, 0], [496, 92, 54, 3], [430, 34, 34, 5]].map(([x, y, R, c]) => ({ x, y, p: strands(26, R, cols[c % cols.length], cols[(c + 2) % cols.length]) })), mid = { x: 320, y: 78, p: strands(30, 88, "#ffd257", "#fff1bf") };
    const still = () => { if (!cv.isConnected) return seen.disconnect(); clear(); set.forEach((b) => burst(b, .85)); xx(mid, .9); }, seen = new ResizeObserver(still);
    seen.observe(box); return;
  }
  box.classList.remove("still");
  // what is finished shows, of the layer being laid only as far as the nozzle got; every other one goes back from right to left
  const head = $y(".xhead"), feet = $y(".yfeet"), sups = $y(".ysups"), [done, row] = box.querySelectorAll("#yclip rect"), to = (x, y) => { rail.style.transform = `translateY(${y.toFixed(1)}px)`; head.style.transform = `translateX(${x.toFixed(1)}px) rotate(${lean.toFixed(1)}deg)`; };
  const $cam = $y(".xcam"), far = $y(".xfar"), cam = (z, x, y, r = 0) => `translate(320px, 165px) rotate(${r.toFixed(2)}deg) scale(${z.toFixed(3)}) translate(${(-x).toFixed(1)}px, ${(-y).toFixed(1)}px)`;
  let lean = 0, eye = 250, was = null, seen = 0;
  // the camera: close to the nozzle and after it from side to side, climbing with the print
  const follow = (x, y, now) => {
    const dt = Math.min(50, now - seen) || 16, v = was === null ? 0 : (x - was) / dt, k = 1 - Math.exp(-dt / 95), u = Math.min(1, now / end); was = x; seen = now;
    lean += (Math.max(-13, Math.min(13, v * 4.5)) - lean) * k; eye += (320 + (x - 320) * (.5 - .22 * u) - eye) * k;
    $cam.style.transform = cam(2.15 - .75 * u, eye, 236 - 42 * u, -lean * .16); far.style.transform = `translateX(${((320 - eye) * .35).toFixed(1)}px)`;
  };
  const lay = (now) => {
    const i = layers.findIndex((l) => now < l.at + l.dur), l = layers[i < 0 ? N - 1 : i], right = !((i < 0 ? N - 1 : i) % 2), u = Math.min(1, Math.max(0, (now - l.at) / l.dur)), x = right ? l.from + (l.to - l.from) * u : l.to - (l.to - l.from) * u;
    if (i < 0) { if (sups.hasAttribute("clip-path")) { box.querySelectorAll("[clip-path='url(#yclip)']").forEach((g) => g.removeAttribute("clip-path")); feet.style.opacity = 1; $cam.insertBefore(sups, rail);
      // done: back to the whole picture with a swing
      for (const el of [$cam, far]) { const from = el.style.transform || "none"; el.style.transform = "none"; el.animate([{ transform: from }, { transform: el === $cam ? cam(1, 320, 165) : "translateX(0px)" }], { duration: 720, easing: "cubic-bezier(.25,1.45,.45,1)" }); } }
      const k = Math.min(1, (now - end) / 620); return to(x + (320 - x) * k, l.y - 4 * Math.min(1, k * 5) - (l.y + 186) * Math.max(0, (k - .2) / .8) ** 2.2, lean *= .9); }
    done.setAttribute("y", l.y + LAYER); done.setAttribute("height", FOOT - l.y - LAYER); row.setAttribute("y", l.y); row.setAttribute("x", right ? -200 : x); row.setAttribute("width", right ? x + 200 : 840 - x);
    feet.style.opacity = Math.min(1, (i + u) / 4); const yy = i || now >= l.at ? l.y : l.y - 60 * (1 - now / l.at); follow(x, yy, now); to(x, yy);
  };
  const START = end + 620, alive = [], t0 = performance.now(), shine = $y(".yshine"), tint = $y("#yglow");
  let next = START + 2400, pink = START, printing = true;
  const volley = [[168, 70, 260], [478, 62, 420], [110, 118, 640], [530, 112, 760]];      // right after the xx
  const flash = (col) => { tint.style.color = col; shine.animate([{ opacity: 0 }, { opacity: 1, offset: .1 }, { opacity: 0 }], { duration: 1300, easing: "ease-out" }); };
  const send = (x, y, now) => { const c = cols[Math.floor(Math.random() * cols.length)], c2 = cols[Math.floor(Math.random() * cols.length)]; alive.push({ f: rocket, t: now, x, y, dx: rnd(-26, 26), col: c, then: { f: burst, x, y, col: c, p: strands(Math.round(rnd(22, 32)), rnd(46, 74), c, c2) } }); };
  const tick = () => {
    if (!cv.isConnected) return;      // closed or printed once more
    const now = performance.now() - t0; clear(); if (printing) { lay(now); printing = now < end + 700; }      // at least once after the end: the page may have been in the background
    if (now >= pink) {      // the xx come again and again, from the second time on with a rocket
      const b = { f: xx, t: now, x: 320, y: 88, col: PINK, p: strands(34, 104, "#ffd257", "#fff1bf") };
      if (pink === START) { flash(PINK); alive.push(b); } else alive.push({ f: rocket, t: now, x: b.x, y: b.y, dx: rnd(-26, 26), col: PINK, then: b });
      pink = now + 11000;
    }
    while (volley.length && now >= START + volley[0][2]) { const [x, y] = volley.shift(); send(x, y, now); }
    if (now >= next) { send(rnd(120, 520), rnd(34, 112), now); next = now + (Math.random() < .35 ? 140 : rnd(450, 1150)); }
    for (const b of [...alive]) if (!b.f(b, (now - b.t) / 1000)) { alive.splice(alive.indexOf(b), 1); if (b.then) { alive.push({ ...b.then, t: now }); flash(b.col); } }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  box.onclick = (e) => {
    if (e.target.closest(".yyear")) return yearScene(box, old);
    const { w, h, s } = size(), r = box.getBoundingClientRect(), k = w / r.width, x = ((e.clientX - r.left) * k - w / 2) / s + 320, y = 310 - (h - (e.clientY - r.top) * k) / s;
    if (alive.length < 12) send(x, Math.min(y, 150), performance.now() - t0);
  };
  box.parentElement.style.setProperty("--hop", `${START + 60}ms`);      // the xx in the text hops with the one in the sky
  // the supports break off and fly away to both sides
  box.querySelectorAll(".ysup").forEach((g, i) => { const m = [-1, -.45, .5, 1][i % 4], w = m < 0 ? -1 : 1;
    g.animate([{ transform: "none" }, { transform: `translate(${w * 2}px, 0) rotate(${w * 6}deg)`, offset: .1, easing: "cubic-bezier(.1,.7,.5,1)" }, { transform: `translate(${m * 70}px, -62px) rotate(${w * 110}deg)`, offset: .46, easing: "cubic-bezier(.5,0,.9,.6)" }, { transform: `translate(${m * 150}px, 190px) rotate(${w * 300}deg)` }], { duration: 880, delay: end + 70 + i * 45, fill: "forwards" }); });
  // the digits jump one after the other, then again every few seconds
  box.querySelectorAll(".ydig").forEach((d) => {
    const i = +d.dataset.i, m = i % 2 ? 1 : -1;
    const hop = (h, r) => [{ transform: "none" }, { transform: "scale(1.12, .8)", offset: .035 }, { transform: `translateY(${-h}px) rotate(${m * r}deg) scale(.94, 1.08)`, offset: .1 }, { transform: "scale(1.1, .84)", offset: .165 }, { transform: `translateY(${-h * .22}px) scale(.99, 1.02)`, offset: .2 }, { transform: "none", offset: .235 }, { transform: "none" }];
    d.animate(hop(46, 9), { duration: 3600, delay: START + 40 + i * 85, easing: "ease-in-out" });
    d.animate(hop(17, 4), { duration: 3600, delay: START + 3640 + i * 110, easing: "ease-in-out", iterations: Infinity });
  });
}
// A Christmas tree, printed in one spiral from rainbow filament: the head circles around it, seen slightly from above; its
// presents are little spools. The camera starts at the nozzle and pulls back, a light winds up around the tree and
// lights the star, the star sends a wave down the layers, and the tree keeps turning.
function xmasScene(box) {
  const LAYER = 10, FLOOR = 268, layers = [], calm = calmOn(), RB = ["#ff4d5e", "#ff9838", "#ffd93b", "#3ccf6e", "#37a8ff", "#8a63ff", "#f04fc0"];
  const TILT = .17, TIERS = [[13, 13, 3], [98, 42, 6], [76, 28, 6], [53, 6, 6]];      // from width, to width, rounds (the first is the trunk)
  for (const [from, to, n] of TIERS) for (let i = 0; i < n; i++) layers.push([from + (to - from) * i / n, from + (to - from) * (i + 1) / n, from === 13]);
  const N = layers.length, y = (i) => FLOOR - i * LAYER, dur = layers.map((_, i) => i < 3 ? 150 : 310 - 175 * (i - 3) / (N - 4));      // faster and faster
  const at = dur.map((_, i) => dur.slice(0, i).reduce((a, b) => a + b, 0)), end = at[N - 1] + dur[N - 1];
  // a point of the tree: height in rounds, angle (0 right, a quarter turn = front), distance from the surface
  const pt = (t, a, out = 0) => { const i = Math.max(0, Math.min(N - 1, Math.floor(t))), [w0, w1] = layers[i], w = w0 + (w1 - w0) * (t - i) + out; return [320 + w * Math.cos(a), y(t) + w * TILT * Math.sin(a)]; };
  // one round each: starts and ends at the back, where nobody sees the seam; `len` is where the nozzle is at which time
  const M = 44, rounds = layers.map((_, i) => {
    const q = Array.from({ length: M + 1 }, (_, k) => pt(i + Math.min(k / M, .9999), -Math.PI / 2 - k / M * Math.PI * 2)), len = [0];
    for (let k = 1; k <= M; k++) len.push(len[k - 1] + Math.hypot(q[k][0] - q[k - 1][0], q[k][1] - q[k - 1][1]));
    return { q, len: len.map((v) => v / len[M]) };
  });
  const WIND = end + 40, TURN = 1250, STAR = WIND + TURN - 60;      // the light's way up, then the star
  // a present: a spool seen a little from the side, its discs grey with a grid of small holes where the filament shows, and
  // a bow; m = -1: seen from the other side
  const gift = (x, r, c, rib, d, from, m = 1, [disc, edge, back, hole] = ["#a7abb1", "#d3d6db", "#7d8188", "#23262c"]) => {
    const w = r * .4, turn = -m * ((from / r * 57.3) % 360 - from / r * 57.3), e = (cx, k, more) => `<ellipse cx="${cx}" rx="${(r * k * .76).toFixed(1)}" ry="${(r * k).toFixed(1)}" ${more}/>`, g = r * .084;
    // a fine, even grid from the smooth ring in the middle almost to the rim: every dot is a line without length and with round ends
    const holes = Array.from({ length: 529 }, (_, k) => [(k % 23 - 11) * g, (Math.floor(k / 23) - 11) * g]).filter(([a, b]) => { const q = Math.hypot(a, b) / r; return q > .5 && q < .91; }).map(([a, b]) => `M${a.toFixed(2)} ${b.toFixed(2)}h0`).join("");
    return `<ellipse class="xshadow" style="--d:${d + 700}ms" cx="${x}" cy="289" rx="${r * 1.15}" ry="${r * .17}"/><g class="xroll" style="--d:${d}ms;--x:${from}px;--r:${turn.toFixed(0)}deg" transform="translate(${x} ${(289 - r).toFixed(1)}) scale(${m} 1)"><g class="xjump">
      ${e(-w, 1, `fill="${edge}"`)}${e(-w + r * .05, .98, `fill="${back}"`)}<rect x="${-w + r * .05}" y="${-r * .86}" width="${w * 2}" height="${r * 1.72}" fill="${c}"/>${e(-w + r * .08, .86, `fill="${c}"`)}${[0, .25, .5, .75, 1].map((k) => e((-w + r * .1 + k * w * 1.6).toFixed(1), .86, 'fill="none" stroke="rgba(0,0,0,.2)" stroke-width=".7"')).join("")}
      <g transform="translate(${w.toFixed(1)} 0) scale(.76 1)"><circle r="${r}" cx="${-r * .05}" fill="${edge}"/><circle r="${r * .98}" fill="${disc}"/><circle r="${r * .92}" fill="none" stroke="rgba(255,255,255,.2)" stroke-width=".8"/><path class="xs" d="${holes}" stroke-width="${(r * .042).toFixed(2)}" stroke-linecap="round" style="stroke:color-mix(in srgb, ${c} ${hole === "#000" ? 12 : 22}%, ${hole})"/>
        <circle r="${r * .46}" fill="${edge}" opacity=".45"/><circle r="${r * .29}" fill="#3b3f48"/><ellipse cx="${-r * .11}" rx="${r * .15}" ry="${r * .24}" fill="#dde4f3"/></g>
      <g class="xbow" fill="${rib}" stroke="rgba(0,0,0,.22)" stroke-width=".7" transform="translate(0 ${-r * .97}) scale(${r / 20})"><path d="M-1 0L-8 8L-4.6 8.2L-3.6 11L1 1ZM1 0L8 8L4.6 8.2L3.6 11L-1 1Z"/><path d="M0 0C-5 -9 -15 -10 -14 -3C-13.5 2 -5 2.500 0 0ZM0 0C5 -9 15 -10 14 -3C13.5 2 5 2.500 0 0Z"/><circle r="2.7"/></g></g></g>`;
  };
  // the little boat everybody prints first (its model is CC0; this one is drawn here), sailing in over the snow
  const boat = (x, k, c, d, from, hat = "") => {
    const fill = Array.isArray(c) ? c : [c, c], dark = "#10142e";
    return `<ellipse class="xshadow" style="--d:${d + 900}ms" cx="${x}" cy="290" rx="${31 * k}" ry="${4.5 * k}"/><g class="xsail" style="--d:${d}ms;--x:${from}px" transform="translate(${x} 290) scale(${from > 0 ? -k : k} ${k})"><rect x="-36" y="-54" width="72" height="60" fill="transparent"/><g class="xb"><g transform="translate(-29 0)">
      <path d="M17 -39L17.4 -47.500H23.6L24 -39Z" fill="${fill[1]}"/><path d="M17.400 -47.500H23.600V-45.200H17.200Z" fill="rgba(255,255,255,.35)"/>
      <path d="M13.500 -15V-36.500H34.500L38.500 -15Z" fill="${dark}" opacity=".62"/><path fill-rule="evenodd" d="M13 -14L13.400 -37H34.600L39 -14ZM16.200 -18V-30.500Q16.200 -33.500 19 -33.500T21.800 -30.500V-18ZM25 -33.300H32.400L34.300 -23.500H25Z" fill="${fill[1]}"/>
      <path d="M10 -38.500Q23.500 -42.300 37.600 -38L36.600 -35H11Z" fill="${fill[1]}"/><path d="M10 -38.500Q23.500 -42.300 37.600 -38L37.300 -37.100Q23.500 -40.800 9.900 -37.500Z" fill="rgba(255,255,255,.45)"/>
      <path d="M4 0H43C51 -.3 56.300 -5 57.800 -13C58.600 -17.500 59.300 -20.500 59.600 -23Q59.800 -26.400 56.500 -25.300C49.5 -22.500 43 -20.500 34 -19.300C22 -17.800 10 -17.200 .5 -18C.3 -10 1.500 -4 4 0Z" fill="${fill[0]}"/><path d="M56.500 -25.300C49.5 -22.500 43 -20.500 34 -19.300C22 -17.800 10 -17.200 .5 -18L.6 -15.300C10 -14.400 22 -15 34 -16.500C43 -17.700 51 -19.600 59.200 -21Q60.400 -26.600 56.500 -25.300Z" fill="rgba(255,255,255,.34)"/>
      <circle cx="50" cy="-14.500" r="2.300" fill="${dark}" opacity=".6"/><path d="M1.400 -8.300H56.300M1 -12H57.600M2.700 -4.500H53.300M13.500 -21H35.500M13.400 -25H24.600M13.400 -29H16M22 -29H25" stroke="rgba(0,0,0,.16)" stroke-width=".8" fill="none"/>
      <path d="M4 0H43C51 -.3 56.300 -5 57.800 -13C55 -7 48.500 -4.800 38 -4.500L2.800 -4Z" fill="rgba(10,10,40,.2)"/>${hat ? `<g transform="translate(20.300 -47)"><g class="xhat"><path d="M-5 0C-5 -8 -1 -12.500 5 -11.500C9 -10.800 11 -7 11.500 -3.500L8.500 -3.800C7 -6 5.500 -6.500 5 -6C5.500 -4 5 -2 5 0Z" fill="#e2263d"/><rect x="-6.300" y="-1.800" width="12.600" height="4" rx="2" fill="#fff"/><circle cx="10.200" cy="-2.600" r="2.500" fill="#fff"/></g></g>` : ""}</g></g></g>`;
  };
  const lines = layers.map(([w0, w1, trunk], i) => { const d = (dy) => "M" + rounds[i].q.map(([a, b]) => `${a.toFixed(1)} ${(b - dy).toFixed(1)}`).join("L"), st = `pathLength="1" style="--d:${at[i].toFixed(0)}ms;--u:${dur[i].toFixed(0)}ms"`, w = (w0 + w1) / 2;
    return `<g class="xrow"><ellipse class="xtop" style="--d:${(at[i] + dur[i] * .55).toFixed(0)}ms" cx="320" cy="${y(i + .5)}" rx="${w.toFixed(1)}" ry="${(w * TILT).toFixed(1)}" fill="${trunk ? "#5d3f26" : "url(#xdeep)"}"/><path class="xl" ${st} d="${d(0)}" stroke="${trunk ? "#8a5f3a" : "url(#xrain)"}"/><path class="xl" ${st} d="${d(0)}" stroke="url(#xshade)"/><path class="xl shine" ${st} d="${d(2.4)}"/></g>`; }).join("");
  // what hangs on the tree appears when the light passes
  const pass = (i) => WIND + TURN * Math.min(1, i / (N - 1)) ** .85;
  const hang = (t, a, html) => { const [x, yy] = pt(t, a, 3); return `<g class="xorb" data-orb="${t} ${a}" transform="translate(${x.toFixed(1)} ${yy.toFixed(1)}) scale(${Math.max(0, Math.sin(a)).toFixed(2)} 1)">${html}</g>`; };
  const lamps = Array.from({ length: 34 }, (_, k) => { const t = 3.4 + (k * 5.3) % 16, a = k * 2.399;
    return hang(t, a, `<circle class="xlamp" style="--d:${pass(t).toFixed(0)}ms;--t:${(k * 37) % 17 / 10}s" r="2.7" fill="${["#fff6d8", "#ffffff"][k % 2]}"/>`); }).join("");
  // the light: short pieces on a spiral, each glows up as the light passes; the rear half of each turn lies behind the tree
  const P = 120, spot = (k) => { const u = Math.min(1, k / P), a = -Math.PI * .7 - u * Math.PI * 7, r = 128 * (1 - u) ** .85 + 3; return [320 + r * Math.cos(a), 256 - 196 * u + r * TILT * Math.sin(a), Math.sin(a) > 0]; };
  const wind = (front) => Array.from({ length: P }, (_, k) => { const a = spot(k), b = spot(k + 1.15); if (a[2] !== front) return "";
    return `<path class="xwind" style="--d:${(WIND + TURN * k / P).toFixed(0)}ms" d="M${a[0].toFixed(1)} ${a[1].toFixed(1)}L${b[0].toFixed(1)} ${b[1].toFixed(1)}"/>`; }).join("");
  // the presents roll in from both sides and get their bow when they stand, the boats follow
  const gifts = gift(168, 23, "#e0237f", "#ffd257", end + 500, -300) + gift(474, 24, "#f7b52c", "#e2263d", end + 600, 300, -1, ["#494d55", "#757a84", "#2a2d33", "#000"]) + gift(526, 16, "#32c06a", "#ffffff", end + 800, 280, -1)
    + boat(118, .62, ["#22b8c9", "#f4f7ff"], end + 900, -260) + boat(243, .86, ["#ff7a2f", "#ff7a2f"], end + 1050, -380, "hat") + boat(398, .86, ["url(#xboat)", "url(#xboat)"], end + 1200, 380);
  const star = Array.from({ length: 10 }, (_, k) => { const r = k % 2 ? 7 : 16, a = Math.PI * k / 5 - Math.PI / 2; return `${(r * Math.cos(a)).toFixed(1)},${(r * Math.sin(a)).toFixed(1)}`; }).join(" ");
  // snow that jumps off the tree when the star lights up
  const puff = Array.from({ length: 22 }, (_, k) => { const i = 3 + (k * 7) % (N - 4), side = k % 2 ? 1 : -1;
    return `<circle class="xpuff" style="--d:${STAR + 90 + (N - i) * 22}ms;--x:${side * (34 + (k * 17) % 46)}px;--y:${-14 - (k * 11) % 22}px" cx="${(320 + side * layers[i][0] * .95).toFixed(0)}" cy="${y(i) - 4}" r="${1.6 + k % 3 * .7}"/>`; }).join("");
  box.innerHTML = `<svg viewBox="0 0 640 310" preserveAspectRatio="xMidYMax slice"><defs>
      <radialGradient id="xglow"><stop offset="0" stop-color="#ffe08a" stop-opacity=".85"/><stop offset=".35" stop-color="#ffd36a" stop-opacity=".28"/><stop offset="1" stop-color="#ffd36a" stop-opacity="0"/></radialGradient>
      <radialGradient id="xwarm"><stop offset="0" stop-color="#ff7fb3" stop-opacity=".38"/><stop offset="1" stop-color="#ff7fb3" stop-opacity="0"/></radialGradient>
      ${[["xrain", RB], ["xdeep", ["#8c2436", "#8f5220", "#8c7620", "#1f7540", "#1d5d8f", "#4b348f", "#87286b"]]].map(([id, cs]) => `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="255" y1="262" x2="385" y2="52" spreadMethod="repeat">${[...cs, cs[0]].map((c, k) => `<stop offset="${(k / 7).toFixed(3)}" stop-color="${c}"/>`).join("")}${calm ? "" : `<animateTransform attributeName="gradientTransform" type="translate" from="0 0" to="130 -210" dur="8s" repeatCount="indefinite"/>`}</linearGradient>`).join("")}
      <linearGradient id="xboat" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="26" y2="-48">${RB.map((c, k) => `<stop offset="${(k / 6).toFixed(3)}" stop-color="${c}"/>`).join("")}</linearGradient>
      <linearGradient id="xshade"><stop offset="0" stop-color="#12082e" stop-opacity=".4"/><stop offset=".26" stop-color="#12082e" stop-opacity="0"/><stop offset=".6" stop-color="#12082e" stop-opacity="0"/><stop offset="1" stop-color="#12082e" stop-opacity=".48"/></linearGradient>
      <linearGradient id="xfeed" x1="0" y1="1" x2="1" y2="0">${RB.map((c, k) => `<stop offset="${(k / 6).toFixed(3)}" stop-color="${c}"/>`).join("")}</linearGradient></defs>
    ${nightSky()}<g class="xfar"><ellipse cx="320" cy="262" rx="300" ry="130" fill="url(#xwarm)"/><path d="M-200 262H0Q120 226 260 258T640 244H840V420H-200Z" fill="#c9d6ef" opacity=".35"/></g>
    <g class="xcam"><path d="M-200 284H0Q150 258 330 276T640 270H840V420H-200Z" fill="#eef3ff"/>
    <ellipse cx="320" cy="281" rx="136" ry="23" fill="#1b1e26"/><ellipse cx="320" cy="275" rx="136" ry="23" fill="#4a505e"/><ellipse cx="320" cy="275" rx="129" ry="20.5" fill="#333845"/>
    ${wind(false)}<g class="xtree">${lines}${lamps}
    <g transform="translate(320 60)"><circle class="xglow" style="--d:${STAR}ms" r="58" fill="url(#xglow)"/><circle class="xring" style="--d:${STAR + 60}ms" r="30"/><g class="xstar" style="--d:${STAR}ms"><polygon points="${star}" fill="#ffd257" stroke="#fff1bf" stroke-width="1.6" stroke-linejoin="round"/></g></g></g>${puff}${wind(true)}${gifts}
    <g class="xrail"><rect x="-200" y="-31" width="1040" height="5" rx="2.5" fill="#565d6d"/><rect x="-200" y="-31" width="1040" height="1.6" rx=".8" fill="#8b93a5"/>
      ${printHead("xfeed")}</g></g>
  </svg><div class="xsnow">${snowfall(34)}</div>`;
  const $x = (c) => box.querySelector(c), rail = $x(".xrail"), head = $x(".xhead");
  if (calm) { rail.remove(); box.classList.add("still"); return; }
  box.classList.remove("still");
  box.parentElement.style.setProperty("--hop", `${STAR + 250}ms`);      // the xx in the text hops with the star
  // the head follows the line that is being laid, then drives up out of the picture
  const total = end + 650, rk = [], hk = [];
  rounds.forEach(({ q, len }, i) => { for (let k = 0; k <= M; k += 2) {
    const o = Math.min((at[i] + dur[i] * len[k] * .999) / total, 1), z = 1 + .16 * Math.sin(-Math.PI / 2 - k / M * Math.PI * 2);      // nearer is larger
    rk.push({ offset: o, transform: `translateY(${q[k][1].toFixed(1)}px)` }); hk.push({ offset: o, transform: `translateX(${q[k][0].toFixed(1)}px) scale(${z.toFixed(3)})` });
  } });
  rk[rk.length - 1].easing = hk[hk.length - 1].easing = "cubic-bezier(.5,0,.9,.6)";
  rk.push({ offset: 1, transform: "translateY(-60px)" }); hk.push({ offset: 1, transform: "translateX(460px) scale(1)" });
  rail.animate(rk, { duration: total, fill: "both" }); head.animate(hk, { duration: total, fill: "both" });
  // the camera: close to the nozzle, climbing with it, then back to the whole picture; the hills behind move less
  const cam2 = (z, r, fy) => `translate(320px, 165px) rotate(${r}deg) scale(${z}) translate(-320px, ${-fy}px)`, all = end + 900;
  const way = (f) => [{ offset: 0, transform: cam2(1 + 1.5 * f, -4 * f, 165 + 70 * f) }, { offset: at[8] / all, transform: cam2(1 + 1.05 * f, 2.5 * f, 165 + 30 * f) },
    { offset: at[N - 4] / all, transform: cam2(1 + .75 * f, -1.5 * f, 165 - 45 * f), easing: "cubic-bezier(.45,0,.1,1)" }, { offset: 1, transform: cam2(1, 0, 165) }];
  $x(".xcam").animate(way(1), { duration: all, fill: "both" }); $x(".xfar").animate(way(.35), { duration: all, fill: "both" });
  // the finished tree turns: what hangs on it wanders along the front, gets narrow at the edge and is gone behind it
  box.querySelectorAll(".xorb").forEach((g) => {
    const [t, a] = g.dataset.orb.split(" ").map(Number), n = 36;
    g.animate(Array.from({ length: n + 1 }, (_, k) => { const b = a - k / n * Math.PI * 2, [x, yy] = pt(t, b, 3); return { transform: `translate(${x.toFixed(1)}px, ${yy.toFixed(1)}px) scale(${Math.max(0, Math.sin(b)).toFixed(3)}, 1)` }; }), { duration: 11000, iterations: Infinity });
  });
  // the star lights up: the tree gives way and springs back, a wave runs down its layers, and again every few seconds, smaller
  $x(".xtree").animate([{ transform: "none" }, { transform: "scale(1.05, .93)", offset: .16 }, { transform: "scale(.975, 1.04)", offset: .4 }, { transform: "scale(1.012, .985)", offset: .66 }, { transform: "none" }], { duration: 900, delay: STAR + 40, easing: "ease-out" });
  box.querySelectorAll(".xrow").forEach((g, i) => {
    const late = (N - 1 - i) * 34, wave = (s, l) => [{ transform: "none" }, { transform: `translateY(${-l}px) scaleX(${s})`, offset: .07 }, { transform: `scaleX(${2 - s + .03})`, offset: .13 }, { transform: "none", offset: .19 }, { transform: "none" }];
    g.animate(wave(1.16, 3), { duration: 4200, delay: STAR + 80 + late, easing: "ease-in-out" });
    g.animate(wave(1.07, 1.5), { duration: 4200, delay: STAR + 4280 + late, easing: "ease-in-out", iterations: Infinity });
  });
}
// Options › About and the address with ?news=
async function showNews(id) {
  let r; try { r = await api(`api/news?show=${encodeURIComponent(id)}`); } catch (e) { return toast(tr(e.message)); }
  if (r.item?.scene) await helloWindow(r.item, true); else if (r.item || r.notes) await newsWindow(r); else toast(L("There is nothing new to show."));
}
// a printer was added while PixxelSpool is open: there may be a note about its model
function newsForModels() {
  const now = (printerData?.printers || []).map((p) => p.model).sort().join();
  if (printerData && newsModels !== null && now !== newsModels) startNews();
  if (printerData) newsModels = now;
}
// the moving pictures above the details of a tile, one per topic (by its icon)
const npSpool = (x, y, r, col, cls = "") => `<g class="${cls}"><circle cx="${x}" cy="${y}" r="${r}" fill="#6a6c78"/><circle cx="${x}" cy="${y}" r="${r * .86}" fill="${col}"/>${[.74, .62, .5].map((k) => `<circle cx="${x}" cy="${y}" r="${r * k}" fill="none" stroke="#0003" stroke-width="${r * .03}"/>`).join("")}<circle cx="${x}" cy="${y}" r="${r * .4}" fill="#4b4d58"/>${[0, 60, 120, 180, 240, 300].map((a) => `<circle cx="${x + Math.cos(a * Math.PI / 180) * r * .31}" cy="${y + Math.sin(a * Math.PI / 180) * r * .31}" r="${r * .045}" fill="#2b2c34"/>`).join("")}<circle cx="${x}" cy="${y}" r="${r * .2}" fill="#24252c"/></g><path d="M${x - r * .68} ${y - r * .3}A${r * .75} ${r * .75} 0 0 1 ${x - r * .3} ${y - r * .68}" fill="none" stroke="#fff6" stroke-width="${r * .07}" stroke-linecap="round"/>`;
const npCols = ["#e72d72", "#ff7a3d", "#ffc53d", "#39b36b", "#2fb5c8", "#4c8dff", "#8d5bd6", "#f2f0ea", "#8b8e98", "#b0744a"];
const npGlass = (x, y, w, h, r = 16, cls = "") => `<rect class="${cls}" x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="#ffffff1c" stroke="#ffffff2e"/>`;
// signs of five rows for the clock in its picture, each row as bits
const NP_PIX = { 0: [7, 5, 5, 5, 7], 2: [7, 1, 7, 4, 7], 3: [7, 1, 7, 1, 7], 4: [5, 5, 7, 1, 1], 6: [7, 4, 7, 5, 7], 7: [7, 1, 1, 1, 1], S: [7, 4, 7, 1, 7], g: [0, 7, 5, 7, 1, 7], "-": [0, 0, 7, 0, 0], "%": [5, 1, 2, 4, 5] };
const npDots = (list, col) => list.map(([x, y, c]) => `<rect x="${166.5 + x * 9.5}" y="${60.5 + y * 9.5}" width="8" height="8" rx="2" fill="${c || col}"/>`).join("");
const npWord = (t, x, y, col) => npDots([...t].flatMap((ch, i) => NP_PIX[ch].flatMap((row, r) => [4, 2, 1].flatMap((bit, c) => row & bit ? [[x + i * 4 + c, y + r]] : []))), col);
const npRing = (col) => npDots([[2, 0], [3, 0], [4, 0], [1, 1], [5, 1], [0, 2], [3, 2, "#b9bcc6"], [6, 2], [0, 3], [2, 3, "#b9bcc6"], [4, 3, "#b9bcc6"], [6, 3], [0, 4], [3, 4, "#b9bcc6"], [6, 4], [1, 5], [5, 5], [2, 6], [3, 6], [4, 6]], col);
const NEWS_PICS = {
  // three views take turns: a scanned spool with its slot, its weight, the print
  pixelclock: () => `<rect x="142" y="36" width="356" height="126" rx="22" fill="#0b0c12" stroke="#ffffff38" stroke-width="2"/><path d="M190 162v14M450 162v14" stroke="#ffffff38" stroke-width="10" stroke-linecap="round"/>${npDots(Array.from({ length: 256 }, (_, i) => [i % 32, i >> 5]), "#ffffff0d")}
    <g class="np-v1">${npRing("#ff7a3d")}${npWord("S-2-3", 10, 1, "#fff")}</g><g class="np-v2">${npRing("#ff7a3d")}${npWord("742g", 12, 1, "#fff")}</g><g class="np-v3">${npDots([[0, 1], [1, 1], [2, 1], [3, 1], [4, 1], [5, 1], [1, 2], [2, 2], [3, 2], [4, 2], [2, 3], [3, 3]], "#b9bcc6")}${npDots([[2, 4], [3, 4], [2, 5], [3, 5]], "#ff7a3d")}${npWord("64%", 12, 1, "#fff")}${npDots(Array.from({ length: 32 }, (_, i) => [i, 7, i < 20 ? "#5ad08a" : "#ffffff2e"]))}</g>`,
  // the build plate from above: one part has failed and is skipped, the head goes on with the others
  layers: () => `<rect x="196" y="8" width="248" height="184" rx="18" fill="#ffffff1c" stroke="#ffffff40" stroke-width="2"/>${Array.from({ length: 5 }, (_, i) => `<path d="M${237 + i * 41} 14v172M202 ${38 + i * 31}h236" stroke="#ffffff12" stroke-width="1.5"/>`).join("")}
    ${[[232, 34, 0], [294, 34, 1], [356, 34, 0], [232, 108, 0], [294, 108, 0], [356, 108, 0]].map(([x, y, bad]) => bad ? `<g class="np-blink"><rect x="${x}" y="${y}" width="52" height="58" rx="12" fill="none" stroke="#ff7a6b" stroke-width="3" stroke-dasharray="7 6"/><path d="m${x + 16} ${y + 19} 20 20m0-20-20 20" stroke="#ff7a6b" stroke-width="6" stroke-linecap="round"/></g>` : `<rect x="${x}" y="${y}" width="52" height="58" rx="12" fill="#2fb5c8"/><rect x="${x + 9}" y="${y + 9}" width="34" height="40" rx="7" fill="none" stroke="#ffffff55" stroke-width="3"/>`).join("")}`,
  pixxelscale: () => `<image href="static/neo-empty.webp" x="176" y="4" width="152" height="192"/><image href="static/neo.webp" x="176" y="4" width="152" height="192" class="np-neo"/>
    ${npGlass(372, 58, 170, 88, 24)}<text x="474" y="104" text-anchor="end" class="np-big" data-npg>742</text><text x="482" y="104" class="np-big">g</text><rect x="396" y="120" width="122" height="8" rx="4" fill="#ffffff26"/><rect x="396" y="120" width="90" height="8" rx="4" fill="#ff4d9d" data-npb/>`,
  lock: () => `${[66, 88, 110].map((r, i) => `<circle cx="320" cy="100" r="${r}" class="np-ring" style="animation-delay:${i * .5}s"/>`).join("")}<path d="M320 34 372 54v42c0 36-22 58-52 72-30-14-52-36-52-72V54z" fill="#ffffff1f" stroke="#ffffff55" stroke-width="2"/>
    <rect x="296" y="92" width="48" height="38" rx="9" fill="#fff"/><path d="M305 92V81a15 15 0 0 1 30 0v11" fill="none" stroke="#fff" stroke-width="7"/><circle cx="320" cy="109" r="5" fill="#1d5c48"/><path d="M320 110v9" stroke="#1d5c48" stroke-width="4" stroke-linecap="round"/>
    ${[[60, 56, 0], [40, 120, .9], [90, 160, 1.7]].map(([x, y, d]) => `<circle cx="${x}" cy="${y}" r="6" fill="#ff7a6b" class="np-hit" style="animation-delay:${d}s"/>`).join("")}`,
  eye: () => `${npGlass(130, 22, 380, 300, 18)}<path d="M130 52h380" stroke="#ffffff2e"/>${[0, 1, 2].map((i) => `<circle cx="${150 + i * 14}" cy="37" r="4" fill="#ffffff55"/>`).join("")}${[0, 1, 2, 3, 4, 5].map((i) => `<rect x="${152 + (i % 3) * 112}" y="${70 + Math.floor(i / 3) * 70}" width="98" height="58" rx="12" fill="#ffffff14"/>`).join("")}
    <g class="np-float"><rect x="186" y="76" width="176" height="104" rx="16" fill="#12141c" stroke="#ffffff70" stroke-width="2"/><path d="M216 160h116M232 160V96h84v64M232 108h84" fill="none" stroke="#9aa3b8" stroke-width="4" stroke-linecap="round"/><g class="np-head"><rect x="262" y="104" width="18" height="16" rx="3" fill="#fff"/><path d="m267 120 4 7 4-7z" fill="#fff"/></g><rect x="252" y="138" width="44" height="20" rx="3" fill="#4c8dff"/><circle cx="344" cy="92" r="5" fill="#ff4b4b" class="np-blink"/></g>`,
  file: () => `<g class="np-sheet"><rect x="104" y="22" width="124" height="164" rx="12" fill="#f7f5f0"/><rect x="120" y="40" width="46" height="12" rx="4" fill="#4c8dff"/>${[70, 88, 106, 124].map((y, i) => `<rect x="120" y="${y}" width="${[58, 48, 62, 40][i]}" height="7" rx="3.5" fill="#c9c6bd"/><rect x="194" y="${y}" width="20" height="7" rx="3.5" fill="#8f8c84"/>`).join("")}<path d="M120 146h94" stroke="#c9c6bd" stroke-width="2"/><rect x="176" y="156" width="38" height="11" rx="4" fill="#2b2b2b"/></g>
    ${[52, 100, 148].map((y, i) => `<path d="M244 ${y === 52 ? 78 : y === 100 ? 100 : 122}C290 ${y} 300 ${y} 340 ${y}" class="np-flow" style="animation-delay:${i * .25}s"/>${npSpool(372, y, 21, npCols[[0, 5, 3][i]])}<g class="np-pop" style="animation-delay:${.5 + i * .35}s">${npGlass(408, y - 17, 104, 34, 17)}<text x="460" y="${y + 6}" text-anchor="middle" class="np-mid">${esc(money([17.49, 15.2, 21.9][i]))}</text></g>`).join("")}`,
  // the boat everybody prints first grows in a player, the bar below runs with it
  film: () => `${npGlass(150, 12, 340, 176, 20)}<path d="M214 139h212" stroke="#ffffff70" stroke-width="4" stroke-linecap="round"/>
    <g class="np-plain" transform="translate(271 137) scale(1.7)"><g class="np-grow"><path fill="#f7f5f0" fill-rule="evenodd" d="M17 -39L17.4 -47.500H23.6L24 -39ZM13 -14L13.400 -37H34.600L39 -14ZM16.200 -18V-30.500Q16.200 -33.500 19 -33.500T21.800 -30.500V-18ZM25 -33.300H32.400L34.300 -23.500H25Z"/><path fill="#f7f5f0" d="M10 -38.500Q23.500 -42.300 37.600 -38L36.600 -35H11ZM4 0H43C51 -.3 56.300 -5 57.800 -13C58.600 -17.500 59.300 -20.500 59.600 -23Q59.800 -26.400 56.500 -25.300C49.5 -22.500 43 -20.500 34 -19.300C22 -17.800 10 -17.200 .5 -18C.3 -10 1.500 -4 4 0Z"/><circle cx="50" cy="-14.500" r="2.300" fill="#00000066"/><path d="M1.400 -8.300H56.300M1 -12H57.600M2.700 -4.500H53.300M13.500 -21H35.500M13.400 -25H24.600" stroke="#00000026" stroke-width=".8"/></g></g>
    <g class="np-rise"><g class="np-head"><path d="M306 100h28v18l-9 8v7l-5 4-5-4v-7l-9-8z" fill="#20222c" stroke="#ffffff66"/></g></g>
    <circle cx="180" cy="164" r="13" fill="#fff"/><path d="M176.500 157.500v13l10-6.500z" fill="#20222c"/><rect x="206" y="161" width="262" height="6" rx="3" fill="#ffffff33"/><rect x="206" y="161" width="262" height="6" rx="3" fill="#fff" class="np-load"/>`,
  home: () => `${npGlass(96, 22, 448, 320, 20)}<g class="np-pop" style="animation-delay:.1s"><rect x="114" y="40" width="200" height="66" rx="14" fill="#ffffff1c"/><circle cx="147" cy="73" r="20" fill="none" stroke="#ffffff2e" stroke-width="6"/><circle cx="147" cy="73" r="20" class="np-prog" pathLength="100" transform="rotate(-90 147 73)"/><rect x="182" y="58" width="92" height="9" rx="4.5" fill="#fff"/><rect x="182" y="78" width="60" height="7" rx="3.5" fill="#ffffff66"/></g>
    <g class="np-pop" style="animation-delay:.3s"><rect x="114" y="118" width="200" height="62" rx="14" fill="#ffffff1c"/>${[0, 1, 2, 3].map((i) => npSpool(144 + i * 47, 149, 18, npCols[[2, 4, 0, 7][i]])).join("")}</g>
    <g class="np-pop" style="animation-delay:.5s"><rect x="326" y="40" width="200" height="140" rx="14" fill="#ffffff1c"/>${Array.from({ length: 24 }, (_, i) => `<rect x="${340 + (i % 6) * 30}" y="${54 + Math.floor(i / 6) * 30}" width="23" height="23" rx="6" fill="${npCols[(i * 7 + Math.floor(i / 6)) % 10]}" class="np-sw" style="animation-delay:${(i % 6) * .12 + Math.floor(i / 6) * .1}s"/>`).join("")}</g>`,
  power: () => `<path d="M100 168h300" stroke="#ffffff40" stroke-width="2"/>${[44, 70, 56, 96, 80, 120, 88].map((h, i) => `<rect x="${112 + i * 41}" y="${168 - h}" width="26" height="${h}" rx="7" fill="${i === 5 ? "#ffc53d" : "#ffffff3d"}" class="np-bar" style="animation-delay:${i * .1}s"/>`).join("")}
    <g class="np-pulse"><circle cx="478" cy="80" r="44" fill="#ffc53d"/><path d="M484 50 460 86h16l-6 26 26-37h-17z" fill="#3a2a00"/></g>${npGlass(418, 138, 120, 36, 18)}<text x="478" y="162" text-anchor="middle" class="np-mid">0,38 kWh</text>`.replace("0,38", (0.38).toLocaleString(LANG)),
  list: () => [0, 1, 2].map((i) => `<g class="np-pop" style="animation-delay:${i * .18}s">${npGlass(130, 22 + i * 54, 380, 46, 14)}<rect x="140" y="${30 + i * 54}" width="30" height="30" rx="8" fill="${npCols[[5, 2, 0][i]]}"/><rect x="184" y="${35 + i * 54}" width="${[120, 150, 96][i]}" height="8" rx="4" fill="#fff"/>${i ? `<rect x="184" y="${50 + i * 54}" width="70" height="6" rx="3" fill="#ffffff55"/><circle cx="486" cy="${45 + i * 54}" r="9" fill="none" stroke="#ffffff66" stroke-width="2.5"/><path d="M486 ${40 + i * 54}v5l4 2" fill="none" stroke="#ffffff66" stroke-width="2.2" stroke-linecap="round"/>` : `<rect x="184" y="50" width="260" height="7" rx="3.5" fill="#ffffff26"/><rect x="184" y="50" width="260" height="7" rx="3.5" fill="#5ad08a" class="np-load"/><path d="M480 37v16l13-8z" fill="#fff"/>`}</g>`).join(""),
  // the lines the printer draws for the K value: too little leaves blobs in the corner, too much leaves gaps, the middle one is right
  flow: () => `${[.01, .015, .02, .025, .03].map((k, i) => { const x = 112 + i * 66, ok = i === 2, bad = Math.abs(i - 2);
      return `<g class="np-pop" style="animation-delay:${i * .14}s">${ok ? `<rect x="${x - 10}" y="14" width="64" height="172" rx="16" fill="#ffffff1c" stroke="#5ad08a" stroke-width="2.5"/>` : ""}<text x="${x + 22}" y="40" text-anchor="middle" class="np-sm" fill-opacity="${ok ? 1 : .6}">${k.toLocaleString(LANG, { minimumFractionDigits: 3 })}</text>${[0, 1, 2, 3].map((n) => { const a = x + 1 + n * 9, col = ok ? "#ff8cc0" : "#e72d72";      // the corner is at a + 16, 114
        return `<path d="M${a} 58l16 56-16 56" fill="none" stroke="${col}" stroke-width="4" stroke-linejoin="round" stroke-linecap="round" pathLength="100"${i > 2 ? ` stroke-dasharray="${bad > 1 ? "40 20" : "45 10"} 100"` : ""}/>${i < 2 ? `<circle cx="${a + 15}" cy="114" r="${bad > 1 ? 5.5 : 4}" fill="${col}"/>` : ""}`; }).join("")}</g>`; }).join("")}
    <g class="np-pop" style="animation-delay:.9s">${npGlass(448, 66, 92, 68, 18)}<text x="494" y="92" text-anchor="middle" class="np-sm">A2</text><text x="494" y="118" text-anchor="middle" class="np-mid">K ${(.02).toLocaleString(LANG, { minimumFractionDigits: 3 })}</text></g>`,
  options: () => ["Spaghetti detection", "Filament tangle detection", "Sounds"].map((t, i) => { const y = 16 + i * 58;
      return `<g class="np-pop" style="animation-delay:${i * .16}s">${npGlass(120, y, 400, 50, 16)}<text x="138" y="${y + 31}" class="np-mid">${esc(L(t))}</text>${i ? "" : [0, 1, 2].map((n) => `<rect x="${390 + n * 20}" y="${y + 21}" width="16" height="8" rx="4" fill="${n < 2 ? "#ffb45c" : "#ffffff30"}"/>`).join("")}
        <rect x="462" y="${y + 13}" width="44" height="24" rx="12" fill="#5ad08a"/><rect x="462" y="${y + 13}" width="44" height="24" rx="12" fill="#5b5e6b" class="np-off" style="animation-delay:${.6 + i * .35}s"/><circle cx="494" cy="${y + 25}" r="9.5" fill="#fff" class="np-knob" style="animation-delay:${.6 + i * .35}s"/></g>`; }).join(""),
  push: () => `${npGlass(222, 12, 196, 330, 30)}<rect x="288" y="22" width="64" height="12" rx="6" fill="#000a"/><g class="np-pop" style="animation-delay:.4s"><rect x="150" y="48" width="340" height="112" rx="22" fill="#2b2d39" stroke="#ffffff38"/><image href="static/icon-180.png" x="166" y="64" width="38" height="38"/>
      <text x="216" y="80" class="np-sm">PixxelSpool</text><text x="216" y="101" class="np-mid">${esc(L("Print paused: {0}").split(":")[0].trim())}</text><rect x="166" y="116" width="150" height="8" rx="4" fill="#ffffff3d"/><rect x="166" y="133" width="104" height="8" rx="4" fill="#ffffff24"/>
      <rect x="380" y="60" width="96" height="88" rx="14" fill="#101118" stroke="#ffffff30"/><path d="M392 134h72M400 134V72h56v62M400 86h56" fill="none" stroke="#8790a6" stroke-width="3" stroke-linecap="round"/><rect x="420" y="78" width="16" height="14" rx="3" fill="#fff"/><path d="m424 92 4 6 4-6z" fill="#fff"/><path d="M410 133c4-16 12-4 14-14s12 0 12 6 8-6 10 8" fill="none" stroke="#ff7a3d" stroke-width="3.5" stroke-linecap="round"/><circle cx="466" cy="70" r="4" fill="#ff4b4b" class="np-blink"/></g>`,
  sensor: () => `${npGlass(140, 12, 360, 176, 20)}${[["PLA Basic", 5, 742, 0], ["PETG HF", 1, 385, .15], ["PLA Matte", 3, 96, .3]].map(([t, c, g, d], i) => { const y = 24 + i * 52;
      return `<g class="np-pop" style="animation-delay:${d}s"><rect x="152" y="${y}" width="336" height="46" rx="13" fill="#ffffff17"/>${npSpool(178, y + 23, 16, npCols[c])}<text x="206" y="${y + 21}" class="np-sm">${t}</text><rect x="206" y="${y + 29}" width="150" height="6" rx="3" fill="#ffffff26"/><rect x="206" y="${y + 29}" width="${g * .15}" height="6" rx="3" fill="${g < 100 ? "#ffb45c" : "#5ad08a"}" class="np-bar np-wide" style="animation-delay:${d + .3}s"/><text x="474" y="${y + 29}" text-anchor="end" class="np-mid">${esc(gkg(g))}</text></g>`; }).join("")}`,
  models: () => `${["MakerWorld", "Printables"].map((t, i) => `<g class="np-pop" style="animation-delay:${i * .15}s">${npGlass(106, 20 + i * 86, 170, 74, 16)}<path d="M106 ${40 + i * 86}h170" stroke="#ffffff2e"/>${[0, 1, 2].map((n) => `<circle cx="${120 + n * 10}" cy="${30 + i * 86}" r="3" fill="#ffffff55"/>`).join("")}<text x="191" y="${73 + i * 86}" text-anchor="middle" class="np-mid">${t}</text></g><path d="M288 ${57 + i * 86}C326 ${57 + i * 86} 322 100 356 100" class="np-flow"/>`).join("")}
    <g class="np-pop" style="animation-delay:.5s">${npGlass(368, 34, 166, 132, 20)}<g class="np-plain" transform="translate(412 128) scale(1.35)"><path fill="#f7f5f0" fill-rule="evenodd" d="M17 -39L17.4 -47.5H23.6L24 -39ZM13 -14L13.4 -37H34.6L39 -14ZM16.2 -18V-30.5Q16.2 -33.5 19 -33.5T21.8 -30.5V-18ZM25 -33.3H32.4L34.3 -23.5H25Z"/><path fill="#ff7a3d" d="M10 -38.5Q23.5 -42.3 37.6 -38L36.6 -35H11ZM4 0H43C51 -.3 56.3 -5 57.8 -13C58.6 -17.5 59.3 -20.5 59.6 -23Q59.8 -26.4 56.5 -25.3C49.5 -22.5 43 -20.5 34 -19.3C22 -17.8 10 -17.2 .5 -18C.3 -10 1.5 -4 4 0Z"/></g><rect x="390" y="142" width="122" height="7" rx="3.5" fill="#ffffff26"/><rect x="390" y="142" width="122" height="7" rx="3.5" fill="#5ad08a" class="np-load"/></g>`,
  // the workshop of the films: spools on the shelf, and outside the window day and night take turns
  films: () => `<rect x="106" y="14" width="196" height="172" rx="12" fill="#c79a62"/>${[0, 1].map((l) => `<rect x="116" y="${24 + l * 80}" width="176" height="72" rx="4" fill="#7d5a34"/>${[0, 1, 2, 3, 4, 5].map((i) => l && i === 3 ? "" : `<rect x="${121 + i * 29}" y="${32 + l * 80}" width="4" height="64" rx="2" fill="#23242b"/><rect x="${125 + i * 29}" y="${39 + l * 80}" width="14" height="50" fill="${npCols[(i * 3 + l * 4) % 9]}"/><rect x="${139 + i * 29}" y="${32 + l * 80}" width="4" height="64" rx="2" fill="#23242b"/>`).join("")}`).join("")}
    <rect x="340" y="14" width="190" height="150" rx="12" fill="#f4f1ea"/><rect x="350" y="24" width="170" height="130" rx="5" fill="#a9d6f4"/><circle cx="478" cy="62" r="19" fill="#ffcf45"/><path d="M372 92a11 11 0 0 1 3-21 16 16 0 0 1 29 3 10 10 0 0 1 6 18z" fill="#fff"/>
    <g class="np-night"><rect x="350" y="24" width="170" height="130" rx="5" fill="#16254a"/><path fill="#ffeebc" d="M487 42A21 21 0 1 0 500 71A17 17 0 0 1 487 42z"/>${[[368, 44], [392, 72], [416, 40], [420, 108], [372, 112], [502, 118], [452, 92]].map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="${i % 2 ? 2 : 2.8}" fill="#fff"/>`).join("")}</g><rect x="431" y="24" width="8" height="130" fill="#f4f1ea"/><rect x="332" y="162" width="206" height="10" rx="4" fill="#c79a62"/>`,
  drop: () => Array.from({ length: 40 }, (_, i) => `<rect x="${112 + (i % 10) * 42}" y="${20 + Math.floor(i / 10) * 42}" width="34" height="34" rx="9" fill="${npCols[i % 10]}" fill-opacity="${[1, .82, .64, .46][Math.floor(i / 10)]}" class="np-sw" style="animation-delay:${(i % 10) * .09 + Math.floor(i / 10) * .12}s"/>`).join(""),
  spool: () => `<g class="np-old"><circle cx="250" cy="100" r="72" fill="#6a6c78"/><circle cx="250" cy="100" r="62" fill="#ffffff14"/><circle cx="250" cy="100" r="62" fill="#39b36b" class="np-empty"/><circle cx="250" cy="100" r="29" fill="#4b4d58"/><circle cx="250" cy="100" r="14" fill="#24252c"/></g><path d="M340 100h52m-16-14 16 14-16 14" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round" stroke-linejoin="round" class="np-blink"/><g class="np-new">${npSpool(478, 100, 72, "#39b36b")}</g>`,
};
// the part of the picture that a large tile of the overview shows
const NEWS_CROP = { pixelclock: "132 12 376 176", layers: "180 0 280 200", pixxelscale: "120 0 440 200", film: "144 2 352 196", file: "96 6 301 190", home: "90 14 460 190" };
const npKey = (t) => t.pic || t.icon;      // which picture and light a topic has
const newsPic = (t) => `<div class="npic" data-np="${esc(npKey(t))}" aria-hidden="true">${NEWS_PICS[npKey(t)] ? `<svg viewBox="84 0 472 200">${NEWS_PICS[npKey(t)]()}</svg>` : `<span class="npico">${icon(t.icon)}</span>`}</div>`;
// the scale in its picture: the spool is hung on, the weight settles like on a real scale, then the print uses it up
function npWeigh(root) {
  const num = root.querySelector("[data-npg]"), bar = root.querySelector("[data-npb]");
  if (!num || calmOn() || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const G = 742, set = (g) => { num.textContent = Math.round(g); bar.setAttribute("width", Math.max(8, 122 * Math.min(g, 1000) / 1000)); };
  set(0);
  const t0 = performance.now() + 420;
  const tick = (g) => setTimeout(() => { if (!num.isConnected) return; set(g); tick(g > 600 ? g - 1 : G); }, 1100);
  const settle = (t) => {
    if (!num.isConnected) return;
    const x = (t - t0) / 1000;
    if (x >= 1.3) { set(G); return tick(G - 1); }
    set(x <= 0 ? 0 : G * (1 - Math.exp(-5.5 * x) * Math.cos(6.5 * x)));
    requestAnimationFrame(settle);
  };
  requestAnimationFrame(settle);
}
// a tile opens its details inside the window (`more` in news.py), only the button there leads to the place itself
const STAR_SVG = `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3.6 2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z"/></svg>`;
async function newsWindow(r, seen) {
  const n = r.item || {}, tiles = n.tiles || [], b = n.button;
  const ver = r.version.replace("-", "\u2011");      // not broken in the middle
  const goTo = (go) => { newsReturn(r, seen); go.startsWith("view:") ? showView(go.slice(5)) : openOpt(go); };
  const all = r.notes ? `<div class="upnotesbody whatsnew">${mdNotes(r.notes)}</div>` : "";
  const opt = { block: true, noCancel: true, ok: L("Got it"), keep: true };
  let v;
  if (!tiles.length && !n.release && !r.notes)      // a short note
    v = await ask(esc(L(n.text || "")), { ...opt, block: false, html: true, title: L(n.title || ""), extra: b ? [{ label: L(b.label), value: b.mail ? "mail" : b.go }] : [] });
  else {
    const tile = (t, i) => {
      const pic = t.size && NEWS_PICS[npKey(t)];      // the larger ones show their moving picture, the small ones their icon
      const inner = `${pic ? `<span class="bnpic" aria-hidden="true"><svg viewBox="${NEWS_CROP[npKey(t)] || "84 0 472 200"}">${pic()}</svg></span>` : `<span class="bnico">${icon(t.icon)}</span>`}<span class="bntx"><b>${esc(L(t.title))}${t.tag ? ` <i class="betatag">${esc(t.tag)}</i>` : ""}</b><small>${esc(L(t.text))}</small></span>`;
      const cls = `bn${t.size ? " bn-" + t.size : ""}${pic ? " haspic" : ""}" data-np="${esc(npKey(t))}`;
      return t.more ? `<button type="button" class="${cls}" data-nt="${i}">${inner}<span class="bngo" aria-hidden="true">›</span></button>` : `<div class="${cls}">${inner}</div>`;
    };
    // only with the bigger releases, in place of the hint about early versions (never in daily use): an offer, not a request
    const thanks = n.support ? `<div class="newsthx"><span class="bnico">${icon("spool")}</span><p>${esc(L("PixxelSpool stays free and without ads. If it saves you time, you can buy a spool of filament or leave a star on GitHub."))}</p>
      <div>${DONATE.kofi ? `<a class="btn primary" href="https://ko-fi.com/${encodeURIComponent(DONATE.kofi)}" target="_blank" rel="noopener">${icon("spool")}${esc(L("Buy a spool"))}</a>` : ""}<a class="btn" href="${GH_REPO}" target="_blank" rel="noopener">${STAR_SVG}${esc(L("Leave a star"))}</a></div></div>` : "";
    const early = !thanks && r.early && (n.release || r.notes) ? `<p class="newsearly">${icon("bug")}<span>${esc(L("This is an early version. If something is wrong, please tell me."))} <a href="${esc($(".bugbtn")?.href || "")}" target="_blank" rel="noopener">${esc(L("Report a bug"))}</a></span></p>` : "";
    const head = n.release || !n.title ? `<h3>${esc(L("New in PixxelSpool {0}", ver)).replace("PixxelSpool", '<span class="wordmark" translate="no">Pi<span class="xx"><span>x</span><span>x</span></span>elSpool</span>')}</h3>` : `<h3>${esc(L(n.title))}</h3>`;
    const back = () => { const d = document.querySelector(".newsdlg.one"); if (!d) return false; d.classList.remove("one"); d.scrollTop = top; d.querySelector(`[data-nt="${last}"]`)?.focus({ preventScroll: true }); return true; };
    let top = 0, last = 0;
    const shown = ask(`<button type="button" class="newsx" aria-label="${esc(L("Close"))}" title="${esc(L("Close"))}">×</button><div class="newsover">${head}${n.text ? `<p class="newslead">${esc(L(n.text))}</p>` : ""}
      ${tiles.length ? `<div class="bento${tiles.filter((t) => !t.size).length % 2 ? " odd" : ""}" style="--rest:${1 + (4 - tiles.reduce((n, t) => n + ({ hero: 4, big: 2, tall: 2 }[t.size] || 1), 0) % 4) % 4}">${tiles.map(tile).join("")}</div>${all ? `<details class="newsall"><summary>${esc(L("All changes"))}</summary>${all}</details>` : ""}` : all}${thanks}${early}${n.release ? `<p class="sub newslater">${esc(L("You find this again under Options › About."))}</p>` : ""}</div><div class="newsone"></div>`,
      { ...opt, cls: "newsdlg", esc: back, extra: [...tiles.map((t) => ({ hidden: true, value: t.go })), ...(b ? [{ label: L(b.label), value: b.mail ? "mail" : b.go }] : [])] });
    const dlg = [...document.querySelectorAll(".newsdlg")].pop(); npWeigh(dlg);
    const nx = dlg.querySelector(".newsx"); nx.onclick = () => dlg.querySelector("[data-dok]").click(); nx.focus({ preventScroll: true });
    dlg.addEventListener("click", (e) => {
      if (e.target.closest("[data-nback]")) return back();
      const go = e.target.closest("[data-nt], [data-nto]"); if (go) open(+(go.dataset.nt ?? go.dataset.nto), go.dataset.nt != null);
    });
    dlg.addEventListener("keydown", (e) => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d && dlg.classList.contains("one")) { e.preventDefault(); open(step(last, d)); } });
    // from one topic to the next, round and round (only those with details)
    const step = (i, d) => { do i = (i + d + tiles.length) % tiles.length; while (!tiles[i].more); return i; };
    // one topic; without its number only as a blank that takes the same room: the window is as high as the longest topic
    const topic = (t, i) => `${i == null ? `<div class="npic"></div>` : newsPic(t)}<h3>${esc(L(t.title))}${t.tag ? ` <i class="betatag">${esc(t.tag)}</i>` : ""}</h3><p class="newslead">${esc(L(t.text))}</p>
        <ul>${t.more.map((x) => `<li><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg><span>${esc(L(x))}</span></li>`).join("")}</ul>
        <div class="npfoot">${t.site ? `<a class="btn" target="_blank" rel="noopener" data-nsite${i == null ? "" : " hidden"}>${esc(L("To the build page"))}</a>` : ""}${t.maker ? `<a class="btn" target="_blank" rel="noopener" href="https://makerworld.com/en/models/${+t.maker}">${esc(L("Print files on MakerWorld"))}</a>` : ""}${t.go ? `<button type="button" class="primary"${i == null ? "" : ` data-dx="${i}"`}>${esc(L("Open it"))}</button>` : ""}</div>`;
    const open = (i, first) => {
      const t = tiles[i], many = tiles.filter((x) => x.more); if (first) top = dlg.scrollTop; last = i;
      const arrow = (d, label) => `<button type="button" class="nparrow" data-nto="${step(i, d)}" aria-label="${esc(label)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d > 0 ? "m9 5 7 7-7 7" : "m15 5-7 7 7 7"}"/></svg></button>`;
      dlg.querySelector(".newsone").innerHTML = `<div class="nphead"><button type="button" class="small" data-nback>‹ ${esc(L("Overview"))}</button>${many.length > 1 ? `<span class="npcount">${many.indexOf(t) + 1} / ${many.length}</span>${arrow(-1, L("Previous"))}${arrow(1, L("Next"))}` : ""}</div>
        <div class="npstage">${many.filter((x) => x !== t).map((x) => `<div class="nptopic npsize" aria-hidden="true">${topic(x)}</div>`).join("")}<div class="nptopic">${topic(t, i)}</div></div>`;
      npWeigh(dlg.querySelector(".newsone"));
      if (t.site) api("api/wreader").then((d) => { const a = dlg.querySelector("[data-nsite]"); if (a) { a.href = `${d.installer}#device=${t.site}&lang=${LANG}`; a.hidden = false; } }).catch(() => {});
      dlg.classList.add("one"); dlg.scrollTop = 0; dlg.querySelector(first ? "[data-nback]" : "[data-nto]:last-child").focus({ preventScroll: true });
    };
    v = await shown;
  }
  if (typeof v !== "string" || v === "mail") seen?.();
  if (v === "mail") location.href = `mailto:contact@pixxelhoff.com?subject=${encodeURIComponent(b.mail)}`;
  else if (typeof v === "string") goTo(v);
}
// from a tile to the place itself: a small button brings the news back
function newsReturn(r, seen) {
  $("#upreturn")?.remove();
  document.body.insertAdjacentHTML("beforeend", `<div id="upreturn"><button class="small primary" data-upre>${L("Back to what's new")}</button><button class="small" data-upx aria-label="${esc(L("Close"))}">✕</button></div>`);
  $("#upreturn").onclick = (e) => { if (!e.target.closest("button")) return; $("#upreturn").remove(); if (e.target.closest("[data-upre]")) newsWindow(r, seen); else seen?.(); };
}
// used before 1.2: no country yet. Filled in from Home Assistant or the browser, changed under Options › App
async function keepCountry() {
  if (!SET().setup_done || SET().country) return;
  const c = countryGuess(await regionHint());
  try { overview.settings = await api("api/settings", { method: "PUT", body: { country: c, store: regionFor(c).store } }); } catch (e) { /* again next time */ }
}
// moving to the Home Assistant app, step by step (Options › Backup). Resolves true when the backup section was opened
const GH_REPO = "https://github.com/pixxelhoff/PixxelSpool";
const HA_REPO = "https://github.com/pixxelhoff/pixxelspool-ha";
async function haMove() {
  const here = hostKind() === "haapp";
  const step = (n, t, x, more = "", done = false) => `<li class="${done ? "done" : "now"}"><span class="bhn">${done ? "✓" : n}</span><div><b>${esc(t)}</b><p class="sub">${esc(x)}</p>${more}</div></li>`;
  const shown = ask(`<p>${esc(L("Spools, storages, prints and settings move with one backup file."))}</p>
    <ol class="phsteps hamove">
    ${step(1, L("Does it fit?"), L("You need Home Assistant OS (with “Apps” in its settings). The wireless NFC reader works there, a reader on a USB cable only when it is plugged into the server."), "", here)}
    ${step(2, L("Download a backup"), (here ? L("On the old device, under Options › Backup.") : L("Here, under Options › Backup.")) + " " + L("Switch on “Include credentials” and choose a password, then the printer connection comes along too."))}
    ${step(3, L("Install the app in Home Assistant"), L("Add the repository to the app store, install PixxelSpool and start it."), here ? "" : `<div class="actions"><a class="btn small" href="https://my.home-assistant.io/redirect/supervisor_add_addon_repository/?repository_url=${encodeURIComponent(HA_REPO)}" target="_blank" rel="noopener">${L("Add the repository")}</a></div><pre class="cmd">${HA_REPO}</pre>`, here)}
    ${step(4, L("Bring in your backup"), here ? L("Here under Options › Backup › Restore. It replaces what is in this PixxelSpool now.") : L("Open PixxelSpool in the sidebar of Home Assistant and tap “Restore from a backup” on the first page."))}
    ${step(5, L("Finish up"), L("Switch off the old PixxelSpool so that two don't run side by side. The address is a new one: pair the wireless reader again, print QR labels again and set the app password again."))}
    </ol>`, { title: L("Move to Home Assistant"), block: true, cls: "hadlg", noCancel: true, ok: L("Got it"), extra: [{ label: L("Open Backup"), value: "backup" }] });
  document.querySelector(".hadlg").scrollTop = 0;       // the focus on the button below had scrolled it down
  if (await shown !== "backup") return false;
  openOpt("backuptool"); return true;
}
