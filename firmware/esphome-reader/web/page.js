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

// configurator: three ways to build it. "easy" = plugged wires, "small" = soldered on, "bat" = soldered on, with a battery
const BOARD = { easy: "dev", small: "xiao", bat: "xiao" };       // where each way starts
let C = { way: "small", board: "xiao", bz: 1, sw: 1, bt: 0 };
try { C = { ...C, ...JSON.parse(store.get("readerCfg3") || "{}") }; } catch (e) {}
if (!BOARD[C.way]) C.way = "small";
function facts(c = C) {
  const bat = c.way === "bat", dev = !bat && c.board === "dev";
  return { easy: c.way === "easy", small: c.way === "small", bat, dev, xiao: !dev, sw: bat && !!c.sw, bt: dev && !!c.bt, bz: !!c.bz, serial: "serial" in navigator };
}
// places to solder, as in the pictures (a place where two wires meet counts once)
function joints(f) {
  if (f.easy) return 4 + (f.xiao && f.bz ? 1 : 0);               // the pins of the PN532; the XIAO needs its second GND for the buzzer
  let n = 8 + (f.bz ? 4 : 0);                                    // wires 1-4; GND and signal of the buzzer
  if (f.bat) n += (f.bz ? 1 : 2) + 2 + 2 + (f.sw ? 3 : 1) + 1;   // button GND, button D1, resistors + D0, battery plus, battery minus
  return n;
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
let NUM = {};      // wire -> number in the list ("g": the ground wire to the buzzer)
const color = (n) => `var(--w${n === "g" ? 2 : n})`;
function wire(n, lines, num, dots = []) {
  const col = color(n);
  return `<g class="w" data-w="${n}">${lines.map((l) => `<path class="halo" d="${path(l)}"/>`).join("")}${lines.map((l) => `<path class="core" stroke="${col}" d="${path(l)}"/>`).join("")}
    ${dots.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="6" fill="${col}"/>`).join("")}<circle cx="${num[0]}" cy="${num[1]}" r="11" fill="${col}"/>${txt(num[0], num[1] + 4.6, NUM[n], "num", "middle")}</g>`;
}
const board = (x, y, w, h, r = 12) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="var(--pcb)"/>`;

// the PN532 V3 as it really looks: 8 pins at the top, 4 at the left, the switches at the bottom left
const PX = 246, NFC = { GND: 74, VCC: 93, SDA: 112, SCL: 131 };       // y of the 4 pins from the top edge
const SPI = (i) => PX + 71 + i * 15;                                  // x of the 8 pins; 5 = GND
function pn532(T, second) {
  let b = `<rect x="${PX}" y="${T}" width="206" height="206" rx="12" fill="var(--nfc)"/><rect x="${PX + 12}" y="${T + 12}" width="182" height="182" rx="16" fill="none" stroke="#fff" stroke-opacity=".92" stroke-width="11"/>`;
  b += [[38, 38], [168, 168]].map(([x, y]) => `<circle cx="${PX + x}" cy="${T + y}" r="10" fill="var(--stage)" stroke="#d8d8d8" stroke-width="4"/>`).join("");
  for (let i = 0; i < 8; i++) b += pad(SPI(i), T + 34, second && i === 5);
  if (second) b += txt(SPI(5), T + 54, "GND", "in pin", "middle");
  for (const p in NFC) b += pad(PX + 30, T + NFC[p], true) + txt(PX + 41, T + NFC[p] + 4.5, p, "in pin");
  b += `<rect x="${PX + 98}" y="${T + 80}" width="46" height="46" rx="4" fill="#222"/>` + txt(PX + 121, T + 146, "PN532", "in", "middle");
  return b + dip(PX + 28, T + 147, 46, 32) + txt(PX + 79, T + 160, "ON", "in pin");
}
// push button from above, 4 legs: the two facing each other (left and right) are one piece of metal inside
const key = (x, y) => [[0, 0], [78, 0], [0, 34], [78, 34]].map(([a, c]) => `<rect x="${x + a - 7}" y="${y + c - 4}" width="18" height="8" rx="2" fill="#b9bcc2"/>`).join("")
  + `<rect x="${x + 10}" y="${y - 13}" width="58" height="60" rx="8" fill="var(--pcb)"/><circle cx="${x + 39}" cy="${y + 17}" r="16" fill="var(--pcbline)"/>`;
function button(y) {     // legs at x 26 and 104, y and y + 34; used: the two on the right, D1 and GND
  return key(26, y) + pad(104, y, true) + pad(104, y + 34, true) + txt(65, y - 22, T("button"), "", "middle");
}
// right: two legs on the same side, or diagonally opposite; wrong: two facing each other, they are connected inside anyway
function drawBtn(f) {
  const s = $("#btn"); if (!f.bat) { s.innerHTML = ""; return; }
  const line = (d, c) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/>`;
  const mark = (x, ok) => `<circle cx="${x}" cy="22" r="13" fill="var(${ok ? "--good" : "--w1"})"/><path d="${ok ? `M${x - 6} 22l4 5 8-9` : `M${x - 5} 17l10 10M${x + 5} 17l-10 10`}" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`;
  const one = (x, gx, gy) => {      // gx, gy: the leg for GND; D1 is always at the top right
    const ok = gy > 68, out = gx > x ? 34 : -34;
    return line(`M${x + 78} 68h34`, "var(--w6)") + line(`M${gx} ${gy}h${out}`, "var(--w2)") + key(x, 68)
      + (ok ? "" : `<path d="M${x} 68h78" stroke="var(--w1)" stroke-width="5" stroke-dasharray="7 6"/>`) + pad(x + 78, 68, true) + pad(gx, gy, true)
      + txt(x + 112, 58, "D1", "s", "end") + txt(gx + out, out > 0 ? gy + 20 : gy - 10, "GND", "s", out > 0 ? "end" : "start") + mark(x + 6, ok) + txt(x + 25, 27, T(ok ? "btnOk" : "btnNo"));
  };
  s.setAttribute("viewBox", "8 4 470 124"); s.setAttribute("aria-label", T("btnTip")); s.innerHTML = one(22, 100, 102) + one(196, 196, 102) + one(358, 358, 68);
}
function buzzer(y) {     // S, +, − at y, y + 22, y + 44
  return board(16, y - 22, 96, 90, 14) + `<circle cx="50" cy="${y + 23}" r="25" fill="#111"/><circle cx="50" cy="${y + 23}" r="5" fill="var(--pcbline)"/>`
    + ["S", "+", "−"].map((p, i) => pad(104, y + i * 22, i !== 1) + txt(94, y + i * 22 + 5, p, i === 1 ? "off" : "in", "end")).join("") + txt(64, y + 85, T("buzzer"), "", "middle");
}

function drawWire(f) {
  const Y = f.dev ? 354 : 272, X = PX + 30, n = (p) => Y + NFC[p];      // top edge of the PN532, its 4 pins
  const two = f.xiao && (f.bz || f.bat);
  NUM = Object.fromEntries([1, 2, 3, 4, (f.bz || f.bat) && "g", f.bz && 5, f.bat && 6, 7, 8, 9].filter(Boolean).map((k, i) => [k, i + 1]));
  let b = pn532(Y, two), w = "";
  if (f.xiao) {
    b += `<rect x="246" y="10" width="48" height="26" rx="6" fill="var(--pcbline)"/>${txt(302, 20, "USB", "s")}${board(215, 24, 110, 172, 16)}<rect x="247" y="62" width="46" height="54" rx="6" fill="var(--pcb2)"/>`;
    const used = { D4: 1, D5: 1, "3V3": 1, GND: 1, D3: f.bz, D1: f.bat };
    ["D0", "D1", "D2", "D3", "D4", "D5", "D6"].forEach((p, i) => { const y = 52 + i * 21; b += pad(215, y, used[p]) + txt(224, y + 5, p, used[p] ? "in" : "off"); });
    ["5V", "GND", "3V3", "D10", "D9", "D8", "D7"].forEach((p, i) => { const y = 52 + i * 21; b += pad(325, y, used[p]) + txt(316, y + 5, p, used[p] ? "in" : "off", "end"); });
    b += txt(338, 48, "XIAO");
    w += wire(1, [[[325, 94], [350, 94], [350, 216], [212, 216], [212, n("VCC")], [X, n("VCC")]]], [350, 140]);
    w += wire(2, [[[325, 73], [376, 73], [376, 236], [230, 236], [230, n("GND")], [X, n("GND")]]], [376, 176]);
    // the second GND of the PN532 (row of 8) goes on to the buzzer and the button
    if (two) {
      const leg = f.bat ? 107 : 214;
      w += wire("g", [[[SPI(5), Y + 34], [SPI(5), 256], [130, 256], [130, leg], [104, leg]], ...(f.bz && f.bat ? [[[130, 214], [104, 214]]] : [])], [310, 256], f.bz && f.bat ? [[130, 214]] : []);
    }
    w += wire(3, [[[215, 136], [176, 136], [176, n("SDA")], [X, n("SDA")]]], [176, 300]);
    w += wire(4, [[[215, 157], [194, 157], [194, n("SCL")], [X, n("SCL")]]], [194, 332]);
    if (f.bz) { b += buzzer(170); w += wire(5, [[[215, 115], [152, 115], [152, 170], [104, 170]]], [178, 115]); }
    if (f.bat) { b += button(73); w += wire(6, [[[215, 73], [104, 73]]], [160, 73]); }
  } else {
    b += `<rect x="246" y="266" width="48" height="20" rx="5" fill="var(--pcbline)"/>${txt(302, 290, "USB", "s")}${board(215, 14, 110, 260, 10)}<rect x="237" y="20" width="66" height="62" rx="5" fill="var(--pcb2)"/><path d="M244 30h52M244 30v10h10V30M264 30v10h10V30M284 30v10h12V30" fill="none" stroke="var(--pcbline)" stroke-width="2.5"/>`;
    const L = { 0: "3V3", 8: f.bz ? "25" : "", 13: f.bz ? "GND" : "" }, R = { 0: "GND", 2: "22", 5: "21" };
    for (let i = 0; i < 19; i++) { const y = 34 + i * 12; b += pad(215, y, L[i]) + pad(325, y, R[i]); }
    for (const i of [8, 13]) if (L[i]) b += txt(226, 34 + i * 12 + 5, L[i], "in");
    b += txt(204, 26, "3V3", "", "end") + txt(338, 26, "GND") + txt(334, 52, "22") + txt(316, 99, "21", "in", "end");
    b += `<rect x="280" y="238" width="18" height="18" rx="4" fill="var(--pcb2)"/><circle cx="289" cy="247" r="5" fill="var(--pin)"/>${txt(289, 230, "BOOT", "in", "middle")}` + txt(16, 28, "ESP32") + txt(16, 46, "DevKitC", "s");
    w += wire(2, [[[325, 34], [396, 34], [396, 336], [230, 336], [230, n("GND")], [X, n("GND")]]], [396, 210]);
    if (f.bz) { b += buzzer(130); w += wire("g", [[[215, 190], [134, 190], [134, 174], [104, 174]]], [154, 190]) + wire(5, [[[215, 130], [104, 130]]], [154, 130]); }
    w += wire(3, [[[325, 94], [346, 94], [346, 300], [194, 300], [194, n("SDA")], [X, n("SDA")]]], [346, 170]);
    w += wire(4, [[[325, 58], [371, 58], [371, 318], [212, 318], [212, n("SCL")], [X, n("SCL")]]], [371, 140]);
    w += wire(1, [[[215, 34], [180, 34], [180, n("VCC")], [X, n("VCC")]]], [180, 250]);
  }
  const s = $("#wire");
  s.setAttribute("viewBox", `0 0 460 ${Y + 214}`); s.setAttribute("aria-label", T("wireH")); s.innerHTML = b + w;
  const bd = f.dev ? "ESP32" : "XIAO", to = (a, c) => `<b>${a}</b> → <b>${c}</b>`;
  list("#conns", s, [
    [1, to(`${bd} 3V3`, "PN532 VCC"), T("cPlus")],
    [2, to(`${bd} GND`, "PN532 GND"), T("cMinus")],
    [3, to(f.dev ? "ESP32 21" : "XIAO D4", "PN532 SDA"), T("cData")],
    [4, to(f.dev ? "ESP32 22" : "XIAO D5", "PN532 SCL"), T("cClock")],
    (f.bz || f.bat) && ["g", to(f.dev ? "ESP32 GND" : "PN532 GND", f.bz ? `${T("buzzer")} −` : T("button")), f.dev ? T("cGndDev") : T("cGnd2") + (f.bz && f.bat ? ", " + T("cGndBtn") : "")],
    f.bz && [5, to(f.dev ? "ESP32 25" : "XIAO D3", `${T("buzzer")} S`), T("cSignal")],
    f.bat && [6, to("XIAO D1", T("button")), T("cBtn")]]);
}

// the switch block of the PN532: ON is on the right, 1 on top is ON, 2 is off
function dip(x, y, w, h) {
  const one = (i, on) => { const kh = h * 0.2, cy = y + h * (0.29 + 0.42 * i), tw = w * 0.56, tx = x + w * 0.22; return `<rect x="${tx}" y="${cy - kh / 2}" width="${tw}" height="${kh}" rx="${kh * .25}" fill="#000"/><rect x="${on ? tx + tw * .55 : tx}" y="${cy - kh / 2}" width="${tw * .45}" height="${kh}" rx="${kh * .25}" fill="#fff"/>`; };
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="4" fill="#2b2b2e"/>${one(0, true)}${one(1, false)}`;
}
function drawDip() {
  const s = $("#dip"); s.setAttribute("aria-label", T("dip1"));
  s.innerHTML = `<rect x="20" y="10" width="420" height="130" rx="14" fill="var(--nfc)"/>` + dip(82, 27, 150, 96) + txt(66, 60, "1", "in", "middle") + txt(66, 100, "2", "in", "middle") + txt(246, 60, "ON →", "in")
    + `<path d="M316 42h104v66H316zM316 64h104M316 86h104M364 42v66M392 42v66" fill="none" stroke="#fff" stroke-width="1.5"/>`
    + [["HSU", 0, 0], ["I2C", 1, 0], ["SPI", 0, 1]].map((r, i) => r.map((t, k) => txt([340, 378, 406][k], 58 + i * 22, t, i === 1 ? "in pin" : "off pin", "middle")).join("")).join("");
}

function drawBattery(f) {
  const s = $("#batt"); if (!f.bat) { s.innerHTML = ""; return; }
  const X = 330, rows = { "BAT+": 56, D0: 138, "BAT−": 262 };
  const res = (y) => `<rect x="214" y="${y}" width="20" height="38" rx="7" fill="#dfc79b" stroke="rgba(0,0,0,.25)"/><path d="M214 ${y + 9}h20M214 ${y + 16}h20M214 ${y + 27}h20" stroke="#8b3a2a" stroke-width="3"/>` + txt(204, y + 24, "220 kΩ", "s", "end");
  let b = board(X, 26, 112, 264, 16) + txt(X + 56, 16, "XIAO", "", "middle") + `<rect x="16" y="92" width="76" height="136" rx="12" fill="var(--pcb2)"/>` + txt(54, 156, T("battery"), "in", "middle") + txt(54, 176, "3.7 V", "off", "middle") + txt(54, 114, "+", "in", "middle") + txt(54, 220, "−", "in", "middle");
  for (const p in rows) b += pad(X, rows[p], true) + txt(X + 12, rows[p] + 5, p, "in");
  // the lower resistor ends at the GND leg of the button: no second wire on the XIAO's only GND pin
  b += `<rect x="248" y="200" width="66" height="40" rx="9" fill="var(--pcb)"/><circle cx="292" cy="220" r="12" fill="var(--pcbline)"/>` + pad(258, 220, true) + txt(281, 193, `${T("button")} GND`, "s", "middle");
  const w = wire(8, [[[54, 92], [54, 56], [X, 56]]], [282, 56]) + wire(9, [[[54, 228], [54, 262], [X, 262]]], [200, 262])
    + wire(7, [[[224, 56], [224, 220], [258, 220]], [[224, 138], [X, 138]]], [282, 138], [[224, 138], [224, 56]]);
  const sw = f.sw ? `<rect x="112" y="41" width="62" height="30" rx="15" fill="var(--pcb)"/><circle cx="159" cy="56" r="11" fill="#fff"/>` + txt(143, 30, T("sSwitch"), "s", "middle") : "";
  s.setAttribute("viewBox", "0 0 460 304"); s.setAttribute("aria-label", T("batH")); s.innerHTML = b + w + res(80) + res(162) + sw;
  list("#bconns", s, [[7, `<b>2 × 220 kΩ</b> → <b>XIAO D0</b>`, T(f.sw ? "cDivSw" : "cDiv")], [8, `<b>${T("battery")} +</b> → <b>BAT+</b>`, T(f.sw ? "cBatSw" : "cBat")], [9, `<b>${T("battery")} −</b> → <b>BAT−</b>`, T("cBatMinus")]]);
}

// where to measure on the battery reader, and what the multimeter should show
function drawMeasure(f) {
  const s = $("#meas"); if (!f.bat) { s.innerHTML = $("#mlist").innerHTML = ""; return; }
  const num = (v) => lang === "en" ? v : v.replace(/\./g, ","), X = 330;
  const P = [["A", "BAT+", `3.0 ${T("meTo")} 4.2 V`, 1], ["B", "3V3", `${T("meAbout")} 3.3 V`, 1], ["C", "D0", `1.5 ${T("meTo")} 2.1 V`, 7], ["D", "D1", `${T("meAbout")} 3.3 V`, 6]].map(([l, p, v, c]) => [l, p, num(v), c]);
  const badge = (x, y, l) => `<circle cx="${x}" cy="${y}" r="12" fill="var(--accent)"/>${txt(x, y + 4.8, l, "num", "middle")}`;
  let b = board(X, 26, 112, 244, 16) + txt(X + 56, 16, "XIAO", "", "middle");
  // the multimeter
  b += `<rect x="16" y="62" width="104" height="172" rx="14" fill="#d9a400"/><rect x="28" y="76" width="80" height="42" rx="6" fill="#cfd8c8"/><text x="68" y="104" text-anchor="middle" style="fill:#222;font-size:20px">V ⎓</text><circle cx="68" cy="158" r="25" fill="#333"/><path d="M68 158l12-14" stroke="#fff" stroke-width="4" stroke-linecap="round"/><circle cx="46" cy="214" r="7" fill="#111"/><circle cx="90" cy="214" r="7" fill="#d02a20"/>`;
  P.forEach(([l, p, v], i) => { const y = 58 + i * 44; b += pad(X, y, true) + txt(X + 12, y + 5, p, "in") + badge(X - 24, y, l) + txt(X - 44, y + 5, v, "", "end"); });
  b += pad(X, 244, true) + txt(X + 12, 249, "BAT−", "in") + `<path d="M46 214V252Q46 262 56 262H280Q296 262 300 252L${X - 6} 244" fill="none" stroke="var(--w2)" stroke-width="4.5" stroke-linecap="round"/>` + txt(176, 254, T("meBlack"), "s", "middle");
  b += `<path d="M90 214V228Q90 238 100 238H148Q158 238 158 228V58H174M158 102H174M158 146H174M158 190H174" fill="none" stroke="var(--w1)" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/>` + txt(158, 42, T("meRed"), "s", "middle");
  s.setAttribute("viewBox", "0 0 460 282"); s.setAttribute("aria-label", T("meH")); s.innerHTML = b;
  $("#mlist").innerHTML = P.map(([l, p, v]) => `<li><div><span class="n" style="background:var(--accent)">${l}</span><span><b>${p}: ${v}</b><span class="sub">${T("me" + l)}</span></span></div></li>`).join("");
}

function list(sel, svg, rows) {
  const el = $(sel), stage = svg.parentElement;
  stage.classList.remove("focus");
  el.innerHTML = rows.filter(Boolean).map(([n, head, sub]) => `<li><button type="button" data-n="${n}" aria-pressed="false"><span class="n" style="background:${color(n)}">${NUM[n]}</span><span>${head}<span class="sub">${sub}</span></span></button></li>`).join("");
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
  $("#rsum").textContent = [f.xiao ? "XIAO ESP32-C3" : "ESP32 DevKitC", T(f.bat ? "sumBat" : f.easy ? "sumPlug" : "sumCable"), f.sw && T("sumSw"), T(f.bz ? "sumBz" : "sumNoBz"), `${joints(f)} ${T("joints")}`].filter(Boolean).join(", ");
  $$("[data-way]").forEach((b) => { const w = b.dataset.way, on = C.way === w; b.classList.toggle("on", on); b.setAttribute("aria-pressed", on); b.querySelector("i").textContent = joints(facts(on ? C : { ...C, way: w, board: BOARD[w] })); });
  drawDip(); drawWire(f); drawBtn(f); drawBattery(f); drawMeasure(f);
}
$$("[data-lang]").forEach((b) => (b.onclick = () => { store.set("readerLang2", b.dataset.lang); setLang(b.dataset.lang); }));
const save = () => { store.set("readerCfg3", JSON.stringify(C)); draw(); };
$$("[data-way]").forEach((b) => (b.onclick = () => { if (C.way !== b.dataset.way) { C.way = b.dataset.way; C.board = BOARD[C.way]; } save(); }));
$("#printIt").onclick = () => window.print();
$$("[data-q] button").forEach((b) => (b.onclick = () => {
  const v = b.dataset.v; C[b.parentElement.dataset.q] = /^\d+$/.test(v) ? +v : v;
  save();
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
