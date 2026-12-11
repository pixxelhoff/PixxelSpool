// Wireless reader page: language, configurator and the wiring pictures (drawn from the choice)
"use strict";
const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)];
const store = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} } };
// PixxelSpool opens the page with #server=…&code=…&lang=… (the fragment never leaves the browser)
const FROM = new URLSearchParams(location.hash.slice(1));
const EN = window.TEXT.en;
$$("[data-t]").forEach((e) => { if (!(e.dataset.t in EN)) EN[e.dataset.t] = e.innerHTML; });
// English unless somebody chose another language here or comes from a PixxelSpool in that language
let lang = [FROM.get("lang"), store.get("readerLang2")].find((l) => window.TEXT[l]) || "en";
const T = (k) => window.TEXT[lang][k] ?? EN[k] ?? k;

function setLang(l) {
  lang = l; document.documentElement.lang = l;
  $$("[data-t]").forEach((e) => { e.innerHTML = T(e.dataset.t); });
  $$("[data-lang]").forEach((b) => { b.classList.toggle("on", b.dataset.lang === l); b.setAttribute("aria-pressed", b.dataset.lang === l); });
  document.title = "PixxelSpool " + T("docTitle");
  draw();
}

// configurator: the default (no battery, with a buzzer)
let C = { board: "xiao", bz: 1, bat: 0, sw: 1, bt: 0 };
try { C = { ...C, ...JSON.parse(store.get("readerCfg2") || "{}") }; } catch (e) {}
function facts() {
  const dev = C.board === "dev", bat = !dev && !!C.bat;
  return { dev, xiao: !dev, bat, sw: bat && !!C.sw, bt: dev && !!C.bt, bz: !!C.bz };
}
// data-if="bat", "xiao&!bat", "dev|bat": & binds tighter than |
const test = (expr, f) => expr.split("|").some((part) => part.split("&").every((t) => t.startsWith("!") ? !f[t.slice(1)] : !!f[t]));

// ------------------------------------------------------------------------------------------ pictures
const txt = (x, y, s, cls = "", a = "start") => `<text x="${x}" y="${y}" class="${cls}" text-anchor="${a}">${s}</text>`;
const pad = (x, y, on) => `<circle cx="${x}" cy="${y}" r="5" fill="${on ? "var(--pin)" : "var(--pcbline)"}"/><circle cx="${x}" cy="${y}" r="2" fill="var(--pcb)"/>`;
// orthogonal line with round corners through the points
function path(pts) {
  let d = `M${pts[0]}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const [p, c, n] = [pts[i - 1], pts[i], pts[i + 1]], r = Math.min(10, Math.hypot(c[0] - p[0], c[1] - p[1]) / 2, Math.hypot(n[0] - c[0], n[1] - c[1]) / 2);
    const to = (q) => { const l = Math.hypot(q[0] - c[0], q[1] - c[1]) || 1; return [c[0] + (q[0] - c[0]) / l * r, c[1] + (q[1] - c[1]) / l * r]; };
    d += `L${to(p)}Q${c} ${to(n)}`;
  }
  return d + `L${pts[pts.length - 1]}`;
}
// one connection: lines, joints and its number
function wire(n, lines, num, dots = []) {
  const col = `var(--w${n})`;
  return `<g class="w" data-w="${n}">${lines.map((l) => `<path class="halo" d="${path(l)}"/>`).join("")}${lines.map((l) => `<path class="core" stroke="${col}" d="${path(l)}"/>`).join("")}
    ${dots.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="6" fill="${col}"/>`).join("")}<circle cx="${num[0]}" cy="${num[1]}" r="11" fill="${col}"/>${txt(num[0], num[1] + 4.6, n, "num", "middle")}</g>`;
}
const board = (x, y, w, h, r = 12) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="var(--pcb)"/>`;

function drawWire(f) {
  const top = f.dev ? 66 : 0, V = 268 + top, G = 290 + top, Y = 332 + top;        // rails, pins of the parts below
  const P = { SCL: 258, SDA: 292, VCC: 326, GND: 360 }, B = { S: 128, "+": 156, "−": 184 };
  let b = "", w = "";
  if (f.xiao) {
    b += `<rect x="216" y="10" width="48" height="26" rx="6" fill="var(--pcbline)"/>${txt(274, 22, "USB", "s")}${board(185, 24, 110, 172, 16)}<rect x="217" y="62" width="46" height="54" rx="6" fill="var(--pcb2)"/>`;
    const used = { D4: 1, D5: 1, "3V3": 1, GND: 1, D3: f.bz, D1: f.bat, D0: 0 };
    ["D0", "D1", "D2", "D3", "D4", "D5", "D6"].forEach((p, i) => { const y = 52 + i * 21; b += pad(185, y, used[p]) + txt(194, y + 5, p, used[p] ? "in" : "off"); });
    ["5V", "GND", "3V3", "D10", "D9", "D8", "D7"].forEach((p, i) => { const y = 52 + i * 21; b += pad(295, y, used[p]) + txt(286, y + 5, p, used[p] ? "in" : "off", "end"); });
    b += txt(306, 48, "XIAO");
    w += wire(2, [[[295, 73], [416, 73], [416, G], [f.bat ? 76 : f.bz ? B["−"] : P.GND, G]], [[P.GND, G], [P.GND, Y]], ...(f.bz ? [[[B["−"], G], [B["−"], Y]]] : []), ...(f.bat ? [[[76, G], [76, Y]]] : [])],
      [416, 160], [[P.GND, G], ...(f.bz ? [[B["−"], G]] : [])]);
    w += wire(1, [[[295, 94], [388, 94], [388, V], [f.bz ? B["+"] : P.VCC, V]], [[P.VCC, V], [P.VCC, Y]], ...(f.bz ? [[[B["+"], V], [B["+"], Y]]] : [])], [388, 130], [[P.VCC, V]]);
    w += wire(3, [[[185, 136], [146, 136], [146, 240], [P.SDA, 240], [P.SDA, Y]]], [196, 240]);
    w += wire(4, [[[185, 157], [165, 157], [165, 215], [P.SCL, 215], [P.SCL, Y]]], [226, 215]);
    if (f.bz) w += wire(5, [[[185, 115], [B.S, 115], [B.S, Y]]], [B.S, 180]);
    if (f.bat) w += wire(6, [[[185, 73], [36, 73], [36, Y]]], [36, 180]);
  } else {
    b += `<rect x="216" y="266" width="48" height="20" rx="5" fill="var(--pcbline)"/>${txt(212, 292, "USB", "s", "end")}${board(185, 14, 110, 260, 10)}<rect x="207" y="20" width="66" height="62" rx="5" fill="var(--pcb2)"/><path d="M214 30h52M214 30v10h10V30M234 30v10h10V30M254 30v10h12V30" fill="none" stroke="var(--pcbline)" stroke-width="2.5"/>`;
    const L = { 0: "3V3", 8: f.bz ? "25" : "" }, R = { 0: "GND", 2: "22", 5: "21" };
    for (let i = 0; i < 19; i++) { const y = 34 + i * 12; b += pad(185, y, L[i]) + pad(295, y, R[i]); }
    for (const i in L) if (L[i]) b += txt(i === "0" ? 172 : 196, 34 + i * 12 + (i === "0" ? -8 : 5), L[i], i === "0" ? "" : "in", i === "0" ? "end" : "start");
    b += txt(308, 26, "GND") + txt(304, 53, "22") + txt(286, 99, "21", "in", "end");
    b += `<rect x="250" y="238" width="18" height="18" rx="4" fill="var(--pcb2)"/><circle cx="259" cy="247" r="5" fill="var(--pin)"/>${txt(259, 230, "BOOT", "in", "middle")}` + txt(20, 28, "ESP32") + txt(20, 46, "DevKitC", "s");
    w += wire(2, [[[295, 34], [416, 34], [416, G], [f.bz ? B["−"] : P.GND, G]], [[P.GND, G], [P.GND, Y]], ...(f.bz ? [[[B["−"], G], [B["−"], Y]]] : [])], [416, 160], [[P.GND, G]]);
    w += wire(1, [[[185, 34], [92, 34], [92, V], [P.VCC, V], [P.VCC, Y]], ...(f.bz ? [[[B["+"], V], [B["+"], Y]]] : [])], [92, 130], f.bz ? [[B["+"], V]] : []);
    w += wire(3, [[[295, 94], [322, 94], [322, 300], [P.SDA, 300], [P.SDA, Y]]], [322, 160]);
    w += wire(4, [[[295, 58], [360, 58], [360, 316], [P.SCL, 316], [P.SCL, Y]]], [360, 130]);
    if (f.bz) w += wire(5, [[[185, 130], [B.S, 130], [B.S, Y]]], [B.S, 220]);
  }
  // the parts below
  b += board(232, Y - 12, 216, 174, 14);
  for (const p in P) b += pad(P[p], Y, true) + txt(P[p], Y + 21, p, "in pin", "middle");
  [0, 8, 16].forEach((i) => { b += `<rect x="${326 + i}" y="${Y + 42 + i}" width="${104 - 2 * i}" height="${100 - 2 * i}" rx="${12 - i / 2}" fill="none" stroke="var(--pcbline)" stroke-width="2.5"/>`; });
  b += txt(378, Y + 90, "PN532", "in", "middle") + txt(378, Y + 107, "NFC", "off", "middle") + dip(246, Y + 50, 66, 48);
  if (f.bz) {
    b += board(106, Y - 12, 100, 116, 14) + `<circle cx="156" cy="${Y + 62}" r="27" fill="#111"/><circle cx="156" cy="${Y + 62}" r="6" fill="var(--pcbline)"/>` + txt(156, Y + 126, T("buzzer"), "", "middle");
    for (const p in B) b += pad(B[p], Y, true) + txt(B[p], Y + 22, p, "in", "middle");
  }
  if (f.bat) b += `<rect x="18" y="${Y + 4}" width="76" height="66" rx="10" fill="var(--pcb)"/><circle cx="56" cy="${Y + 37}" r="17" fill="var(--pcbline)"/>` + pad(36, Y, true) + pad(76, Y, true) + txt(56, Y + 92, T("button"), "", "middle");
  const s = $("#wire");
  s.setAttribute("viewBox", `0 0 460 ${Y + 172}`); s.setAttribute("aria-label", T("wireH")); s.innerHTML = b + w;
  const bd = f.dev ? "ESP32" : "XIAO", to = (a, c) => `<b>${a}</b> → <b>${c}</b>`, both = (a) => a.filter(Boolean).join(", ");
  list("#conns", s, [
    [1, to(`${bd} 3V3`, "PN532 VCC"), both([T("cPlus"), f.bz && T("cBzPlus")])],
    [2, to(`${bd} GND`, "PN532 GND"), both([T("cMinus"), f.bz && T("cBzMinus"), f.bat && T("cBtnGnd")])],
    [3, to(f.dev ? "ESP32 21" : "XIAO D4", "PN532 SDA"), T("cData")],
    [4, to(f.dev ? "ESP32 22" : "XIAO D5", "PN532 SCL"), T("cClock")],
    f.bz && [5, to(f.dev ? "ESP32 25" : "XIAO D3", `${T("buzzer")} S`), T("cSignal")],
    f.bat && [6, to("XIAO D1", T("button")), T("cBtn")]]);
}

// the small switch block of the PN532: 1 up (ON), 2 down
function dip(x, y, w, h) {
  const one = (i, on) => { const cx = x + w * (0.3 + 0.4 * i), kw = w * 0.2, kh = h * 0.46; return `<rect x="${cx - kw / 2}" y="${y + h * .14}" width="${kw}" height="${h * .72}" rx="${kw * .25}" fill="rgba(0,0,0,.45)"/><rect x="${cx - kw / 2}" y="${on ? y + h * .14 : y + h * .86 - kh}" width="${kw}" height="${kh}" rx="${kw * .25}" fill="#fff"/>`; };
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6" fill="#c8322b"/>${one(0, true)}${one(1, false)}`;
}
function drawDip() {
  const s = $("#dip"); s.setAttribute("aria-label", T("dip1"));
  s.innerHTML = dip(150, 16, 160, 100) + txt(138, 42, "ON ↑", "", "end") + txt(198, 138, "1", "", "middle") + txt(262, 138, "2", "", "middle") + txt(322, 42, "PN532", "s");
}

function drawBattery(f) {
  const s = $("#batt"); if (!f.bat) { s.innerHTML = ""; return; }
  const X = 330, rows = { "BAT+": 56, D0: 138, GND: 220, "BAT−": 262 };
  const res = (y) => `<rect x="214" y="${y}" width="20" height="38" rx="7" fill="#dfc79b" stroke="rgba(0,0,0,.25)"/><path d="M214 ${y + 9}h20M214 ${y + 16}h20M214 ${y + 27}h20" stroke="#8b3a2a" stroke-width="3"/>` + txt(204, y + 24, "220 kΩ", "s", "end");
  let b = board(X, 26, 112, 264, 16) + txt(X + 56, 16, "XIAO", "", "middle") + `<rect x="16" y="92" width="76" height="136" rx="12" fill="var(--pcb2)"/>` + txt(54, 156, T("battery"), "in", "middle") + txt(54, 176, "3.7 V", "off", "middle") + txt(54, 114, "+", "in", "middle") + txt(54, 220, "−", "in", "middle");
  for (const p in rows) b += pad(X, rows[p], true) + txt(X + 12, rows[p] + 5, p, "in");
  const w = wire(8, [[[54, 92], [54, 56], [X, 56]]], [282, 56]) + wire(9, [[[54, 228], [54, 262], [X, 262]]], [200, 262])
    + wire(7, [[[224, 56], [224, 220], [X, 220]], [[224, 138], [X, 138]]], [282, 138], [[224, 138], [224, 56]]);
  const sw = f.sw ? `<rect x="112" y="41" width="62" height="30" rx="15" fill="var(--pcb)"/><circle cx="159" cy="56" r="11" fill="#fff"/>` + txt(143, 30, T("sSwitch"), "s", "middle") : "";
  s.setAttribute("viewBox", "0 0 460 304"); s.setAttribute("aria-label", T("batH")); s.innerHTML = b + w + res(80) + res(162) + sw;
  list("#bconns", s, [[7, `<b>2 × 220 kΩ</b> → <b>XIAO D0</b>`, T("cDiv")], [8, `<b>${T("battery")} +</b> → <b>BAT+</b>`, T(f.sw ? "cBatSw" : "cBat")], [9, `<b>${T("battery")} −</b> → <b>BAT−</b>`, T("cBatMinus")]]);
}

function list(sel, svg, rows) {
  const el = $(sel), stage = svg.parentElement;
  stage.classList.remove("focus");
  el.innerHTML = rows.filter(Boolean).map(([n, head, sub]) => `<li><button type="button" data-n="${n}" aria-pressed="false"><span class="n" style="background:var(--w${n})">${n}</span><span>${head}<span class="sub">${sub}</span></span></button></li>`).join("");
  el.querySelectorAll("button").forEach((b) => (b.onclick = () => {
    const on = !b.classList.contains("on");
    el.querySelectorAll("button").forEach((o) => { o.classList.toggle("on", on && o === b); o.setAttribute("aria-pressed", on && o === b); });
    stage.classList.toggle("focus", on);
    svg.querySelectorAll(".w").forEach((g) => g.classList.toggle("hot", on && g.dataset.w === b.dataset.n));
  }));
}

// ------------------------------------------------------------------------------------------
function draw() {
  const f = facts();
  $$("[data-if]").forEach((e) => e.classList.toggle("hide", !test(e.dataset.if, f)));
  $$("[data-q]").forEach((g) => g.querySelectorAll("button").forEach((b) => { const on = String(C[g.dataset.q]) === b.dataset.v; b.classList.toggle("on", on); b.setAttribute("aria-pressed", on); }));
  $("#rsum").textContent = [f.xiao ? "XIAO ESP32-C3" : "ESP32 DevKitC", T(f.bat ? "sumBat" : "sumCable"), f.sw && T("sumSw"), T(f.bz ? "sumBz" : "sumNoBz"), f.bt && T("sumBt")].filter(Boolean).join(", ");
  drawDip(); drawWire(f); drawBattery(f);
}
$$("[data-lang]").forEach((b) => (b.onclick = () => { store.set("readerLang2", b.dataset.lang); setLang(b.dataset.lang); }));
$$("[data-q] button").forEach((b) => (b.onclick = () => {
  const v = b.dataset.v; C[b.parentElement.dataset.q] = /^\d+$/.test(v) ? +v : v;
  store.set("readerCfg2", JSON.stringify(C)); draw();
}));
function copied(b, text) {
  const done = () => { b.textContent = T("copied"); setTimeout(() => { b.textContent = T(b.dataset.t); }, 1600); };
  navigator.clipboard?.writeText(text).then(done, () => {});
}
// address and code handed over by PixxelSpool: only shown, never stored
const srv = FROM.get("server") || "", code = FROM.get("code") || "";
if (/^https?:\/\/[\w.:[\]-]+\/?$/.test(srv) && /^\d{6}$/.test(code)) {
  $("#fServer").textContent = srv; $("#fCode").textContent = code; $("#fromApp").classList.remove("hide");
  setTimeout(() => $("#fromApp").classList.add("hide"), 600000);      // the code has run out
}
$$("[data-copy]").forEach((b) => (b.onclick = () => copied(b, $("#" + b.dataset.copy).textContent)));
// Web Serial only exists in Chrome and Edge on a computer
if (!("serial" in navigator)) { $("#nobrowser").classList.remove("hide"); $("#inst").classList.add("hide"); }
$("#copyLink").onclick = (e) => copied(e.currentTarget, location.href);
setLang(lang);
