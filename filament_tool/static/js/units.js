// Short messages, colors, dates, weights and temperatures
// also when the list or window around the ⓘ scrolls, not only the page
addEventListener("scroll", (e) => { if (ihelpAt && (e.target === document || !ihelpAt.isConnected || e.target.contains(ihelpAt))) ihelpClose(); }, { capture: true, passive: true });

function toast(text, action = null, ms = 0) {   // action: { label, run } adds a button (e.g. "Undo") and keeps it longer; ms: how long
  const t = $("#toast"); t.textContent = text; t.hidden = false;
  if (action) {
    const b = Object.assign(document.createElement("button"), { className: "toastact", textContent: action.label });
    b.onclick = () => { t.hidden = true; clearTimeout(toast.t); action.run(); };
    t.append(b);
  }
  clearTimeout(toast.t); toast.t = setTimeout(() => (t.hidden = true), ms || (action ? 10000 : 2600));
}
function textOn(hex) {
  if (!hex) return "";
  const n = parseInt(hex.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  return (0.299 * r + 0.587 * g + 0.114 * b) > 150 ? "#111" : "#fff";
}
// only real colour values go into style="" (they come from tags, the printer and the catalog)
const cssCol = (c) => /^(#[0-9a-f]{3,8}|[a-z]{3,20}|rgba?\([\d\s.,%]+\))$/i.test(c = String(c ?? "").trim()) ? c : "transparent";
// the colors of a multi-color or gradient spool, [] for one color
function colsOf(o) { let c = []; try { c = JSON.parse(o?.colors || "[]"); } catch (e) {} return Array.isArray(c) && c.length > 1 ? c : []; }
// text on a spool's color: on several colors by their average, with a soft edge so it reads on each of them
function textOnSp(o) {
  const cs = colsOf(o).filter((c) => /^#[0-9a-f]{6}/i.test(c)).map((c) => parseInt(c.slice(1, 7), 16));
  if (cs.length < 2) return `color:${textOn(o.hex)}`;
  const avg = [16, 8, 0].map((s) => Math.round(cs.reduce((a, n) => a + (n >> s & 255), 0) / cs.length)), fg = textOn("#" + avg.map((v) => v.toString(16).padStart(2, "0")).join(""));
  return `color:${fg};text-shadow:0 0 3px ${fg === "#fff" ? "rgba(0,0,0,.75)" : "rgba(255,255,255,.75)"}`;
}
function swBg(o) {
  const cols = colsOf(o);
  if (cols.length) return `background:linear-gradient(135deg, ${cols.map(cssCol).join(", ")})`;
  return o.hex ? `background:${cssCol(o.hex)}` : "";
}
const sw = (o, cls = "") => `<span class="swatch ${cls}${o && typeof o === "object" && o.is_refill ? " refill" : ""}" style="${typeof o === "string" ? `background:${cssCol(o)}` : o ? swBg(o) : ""}"></span>`;
const title = (o) => `${esc(o.line)} ${esc(cname(o))}`;

// ------------------------------------------------------------ dates and age
function parseDay(v) {           // "2024_08_04_22_41" or "2026-11-13"
  if (!v) return null;
  const m = String(v).match(/^(\d{4})[_-](\d{2})[_-](\d{2})/);
  return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null;
}
// ------------------------------------------------------------ country and units (Options › Language, country and units)
// stored is always grams and °C; only what is shown and typed in follows the options
const REG = () => { try { return overview?.settings || {}; } catch (e) { return {}; } };   // also before the first load
const WUNIT = () => REG().weight_unit === "oz" ? "oz" : "g";
const TUNIT = () => REG().temp_unit === "f" ? "f" : "c";
const DEC = () => { const d = REG().decimal; return d === "," || d === "." ? d : LANG === "en" ? "." : ","; };
// locale for numbers: its decimal mark is the chosen one (words like month names keep LOCALE)
const NUMLOC = () => DEC() === "," ? ({ es: "es-ES", fr: "fr-FR", nl: "nl-NL" }[LANG] || "de-DE") : "en-GB";
const OZ = 28.349523125;
const nfix = (v, d) => Number(v).toLocaleString(NUMLOC(), { minimumFractionDigits: d, maximumFractionDigits: d });
// a weight: grams as they are ("850 g"), with oz/lb in ounces under a pound, else pounds
function fmtW(g) {
  g = +g || 0;
  if (WUNIT() !== "oz") return `${Math.round(g)} g`;
  const o = g / OZ; return o >= 16 ? nfix(o / 16, 2) + " lb" : nfix(o, !o ? 0 : o < 1 ? 2 : o < 10 ? 1 : 0) + " oz";
}
// a temperature from °C; with a range "190–230 °C"
const tconv = (c) => TUNIT() === "f" ? Math.round(+c * 9 / 5 + 32) : +c;
const fmtT = (c, c2) => c == null || c === "" ? "–" : `${tconv(c)}${c2 != null && c2 !== "" ? "–" + tconv(c2) : ""} ${TUNIT() === "f" ? "°F" : "°C"}`.replace(" °", "\u00a0°");
const fmtT1 = (c) => c == null ? "–" : fmt1(TUNIT() === "f" ? c * 9 / 5 + 32 : c) + "\u00a0" + (TUNIT() === "f" ? "°F" : "°C");   // one decimal (climate)
const TSYM = () => TUNIT() === "f" ? "°F" : "°C";
// inputs: shown in the chosen unit, read back to grams or °C
const inW = (g) => g == null || g === "" ? "" : WUNIT() === "oz" ? +(g / OZ).toFixed(1) : g;
const outW = (v) => v === "" || v == null || !isFinite(+String(v).replace(",", ".")) ? null : WUNIT() === "oz" ? Math.round(+String(v).replace(",", ".") * OZ * 10) / 10 : +String(v).replace(",", ".");
const inT = (c) => c == null || c === "" ? "" : tconv(c);
const outT = (v) => v === "" || v == null || !isFinite(+v) ? null : TUNIT() === "f" ? Math.round((+v - 32) * 5 / 9) : +v;
const WSYM = () => WUNIT() === "oz" ? "oz" : "g";
// texts with grams or °C (from L(), the server, the history) in the chosen units: "850 g" -> "1.87 lb", "55 °C" -> "131 °F"
function unitText(t) {
  if (typeof t !== "string") return t;
  const r = REG(), oz = r.weight_unit === "oz", f = r.temp_unit === "f";
  if (!oz && !f) return t;
  const n = (x) => +String(x).replace(",", ".");
  if (oz) t = t.replace(/(\d+(?:[.,]\d+)?)[ \u00a0]?(kg|g)\b/g, (m, v, u) => fmtW(n(v) * (u === "kg" ? 1000 : 1)));
  if (f) t = t.replace(/(\d+(?:[.,]\d+)?)(?:[ \u00a0]?[–-][ \u00a0]?(\d+(?:[.,]\d+)?))?[ \u00a0]?°C/g, (m, a, b) => fmtT(n(a), b != null ? n(b) : null));
  return t;
}
// date and time format from the options (auto: by language)
const DATE_FMT = () => { const f = SET().date_fmt; return f && f !== "auto" ? f : LANG === "de" ? "dmy." : LANG === "nl" ? "dmy-" : "dmy/"; };
const HOUR12 = () => { const f = String(SET().time_fmt || "auto"); return f === "auto" ? LANG === "en" : f === "12"; };
function fmtDay(d) {
  const p2 = (n) => String(n).padStart(2, "0"), D = p2(d.getDate()), M = p2(d.getMonth() + 1), Y = d.getFullYear();
  return { "dmy.": `${D}.${M}.${Y}`, "dmy/": `${D}/${M}/${Y}`, "dmy-": `${D}-${M}-${Y}`, "mdy/": `${M}/${D}/${Y}`, "ymd-": `${Y}-${M}-${D}` }[DATE_FMT()];
}
// without the year ("09.12.", "12/09") and a month of a chart ("12/26", "26-12")
function fmtDayShort(d) {
  const p2 = (n) => String(n).padStart(2, "0"), D = p2(d.getDate()), M = p2(d.getMonth() + 1);
  return { "dmy.": `${D}.${M}.`, "dmy/": `${D}/${M}`, "dmy-": `${D}-${M}`, "mdy/": `${M}/${D}`, "ymd-": `${M}-${D}` }[DATE_FMT()];
}
function fmtMonth(ym) {
  const Y = String(ym).slice(2, 4), M = String(ym).slice(5, 7);
  return { "dmy.": `${M}.${Y}`, "ymd-": `${Y}-${M}` }[DATE_FMT()] || `${M}/${Y}`;
}
// text in the chosen format -> "YYYY-MM-DD" (or "" when it cannot be read)
function parseFmtDay(t) {
  const n = String(t || "").match(/\d+/g); if (!n || n.length < 3) return "";
  const f = DATE_FMT(), [y, m, d] = f === "ymd-" ? [n[0], n[1], n[2]] : f === "mdy/" ? [n[2], n[0], n[1]] : [n[2], n[1], n[0]];
  const Y = y.length === 2 ? 2000 + +y : +y, dt = new Date(Y, +m - 1, +d);
  return dt.getFullYear() === Y && dt.getMonth() === +m - 1 && dt.getDate() === +d ? `${Y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}` : "";
}
// weights: grams up to 999 g, from 1000 g on in kilograms with two decimals ("1,00 kg")
const gkg = (g) => { g = +g || 0; return WUNIT() === "oz" ? fmtW(g) : Math.round(g) < 1000 ? `${Math.round(g)} g` : nfix(g / 1000, 2) + " kg"; };
const fmtTime = (d) => d.toLocaleTimeString(LOCALE, { hour: "2-digit", minute: "2-digit", hour12: HOUR12() });
const isoDay = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
function daysSince(d) { const t = new Date(); t.setHours(0, 0, 0, 0); return Math.round((t - d) / 864e5); }
// a small pencil instead of the word "change" after a value: keeps the row on one line
// in a list where other rows have a pencil, a row without one keeps its room, so the values stand flush
const PEN_PAD = `<span class="penpad" aria-hidden="true"></span>`;
const penBtn = (attr) => `<button type="button" class="penbtn" ${attr} aria-label="${esc(T("change"))}" title="${esc(T("change"))}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h4L19 9a2.1 2.1 0 0 0-3-3L5 17z"/><path d="m14.5 7.5 3 3"/></svg></button>`;
// rows marked "fit" stay on one line: where the column is too narrow the text gets a little smaller (down to 12 px),
// and if that is not enough, "· 14 days ago" steps aside (it stays in the tooltip); date and pencil always show
function fitRows(root) {
  root.querySelectorAll("dd.fit").forEach((dd) => {
    dd.style.fontSize = ""; dd.classList.remove("short"); dd.removeAttribute("title");
    const over = () => dd.scrollWidth > dd.clientWidth + 1;
    const shrink = () => { let fs = parseFloat(getComputedStyle(dd).fontSize); while (over() && fs > 12) { fs -= 0.5; dd.style.fontSize = `${fs}px`; } };
    shrink();
    if (over() && dd.querySelector(".ago")) {   // without "· 14 days ago" it fits at full size again
      dd.title = dd.textContent.trim(); dd.classList.add("short"); dd.style.fontSize = ""; shrink();
    }
  });
}
addEventListener("resize", () => fitRows(document.querySelector("#panel") || document.body));
