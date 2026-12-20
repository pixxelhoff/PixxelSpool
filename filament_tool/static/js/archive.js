// Price chart, print archive
// a smooth line that never swings past a price (monotone cubic): [[x, y], …] -> path
function softPath(p) {
  if (p.length < 3) return p.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join("");
  const n = p.length, d = [], m = [];
  for (let i = 0; i < n - 1; i++) d.push((p[i + 1][1] - p[i][1]) / ((p[i + 1][0] - p[i][0]) || 1));
  m[0] = d[0]; m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : 2 * d[i - 1] * d[i] / (d[i - 1] + d[i]);
  let o = `M${p[0][0].toFixed(1)} ${p[0][1].toFixed(1)}`;
  for (let i = 0; i < n - 1; i++) { const h = (p[i + 1][0] - p[i][0]) / 3; o += `C${(p[i][0] + h).toFixed(1)} ${(p[i][1] + m[i] * h).toFixed(1)} ${(p[i + 1][0] - h).toFixed(1)} ${(p[i + 1][1] - m[i + 1] * h).toFixed(1)} ${p[i + 1][0].toFixed(1)} ${p[i + 1][1].toFixed(1)}`; }
  return o;
}
function drawPriceChart() {
  const h = statsData?.price_history?.[phSel] || statsData?.price_history?.[0], el = $("#phchart"); if (!h || !el) return;
  // F13: spools and refills are two lines, so a cheaper refill does not look like a price drop
  const series = [{ key: "spool", name: L("Spool"), pts: h.points || [] }, { key: "refill", name: L("Refill"), pts: h.refill_points || [] }].filter((s) => s.pts.length);
  // drawn at its real width (a fixed viewBox stretched the text and dots on wide screens)
  const all = series.flatMap((s) => s.pts), t = (d) => new Date(d + "T12:00").getTime(), days = [...new Set(all.map((p) => p.day))].sort(), t0 = t(days[0]), t1 = t(days[days.length - 1]);
  const vals = all.map((p) => p.price).concat(h.line_price != null ? [h.line_price] : []), mn = Math.min(...vals), mx = Math.max(...vals);
  // clean numbers on the axis, with a little room above and below
  const raw = Math.max(mx - mn, mx * .1, .5) / 3, p10 = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].map((x) => x * p10).find((x) => x >= raw - 1e-9);
  const lo = Math.max(0, Math.floor((mn - step * .15) / step) * step), hi = Math.ceil((mx + step * .15) / step) * step, ticks = Array.from({ length: Math.round((hi - lo) / step) + 1 }, (_, i) => lo + i * step);
  const dig = step % 1 ? (step * 10 % 1 ? 2 : 1) : 0, lab = (v) => `${nfix(v, dig)} ${CUR()}`, W = Math.max(250, Math.round(el.clientWidth || 640)), H = 226;
  const pl = Math.max(...ticks.map((v) => lab(v).length)) * 6.2 + 10, pr = 12, pt = 12, pb = 26;
  const x = (d) => pl + (t1 === t0 ? (W - pl - pr) / 2 : 8 + (t(d) - t0) / (t1 - t0) * (W - pl - pr - 8)), y = (v) => pt + (hi - v) / (hi - lo || 1) * (H - pt - pb), base = H - pb;
  // days below the chart: first, last and what fits between them
  const nx = t1 === t0 ? 1 : Math.min(days.length, Math.max(2, Math.floor((W - pl) / 90))), yrs = new Date(t0).getFullYear() !== new Date(t1).getFullYear();
  const xt = []; for (let i = 0; i < nx; i++) { const want = t0 + (t1 - t0) * i / (nx - 1 || 1), d = days.reduce((a, b) => (Math.abs(t(b) - want) < Math.abs(t(a) - want) ? b : a)); if (!xt.includes(d)) xt.push(d); }
  const gap = yrs ? 66 : 44, show = xt.filter((d, i) => i === 0 || i === xt.length - 1 || (x(d) - x(xt[0]) > gap && x(xt[xt.length - 1]) - x(d) > gap)).filter((d, i, a) => i === 0 || i === a.length - 1 || x(d) - x(a[i - 1]) > gap);
  const rows = series.flatMap((s) => s.pts.map((p) => ({ ...p, kind: s.name }))).sort((a, b) => t(b.day) - t(a.day));
  const open = !!el.querySelector(".phtable[open]"), refY = h.line_price != null ? y(h.line_price) : 0;
  phW = el.clientWidth;
  el.innerHTML = `<div class="phread"></div><svg class="phsvg" viewBox="0 0 ${W} ${H}" tabindex="0" role="img" aria-label="${esc(L("Price history"))} ${esc(h.line)}">
    <defs>${series.map((s) => `<linearGradient id="phg-${s.key}" class="ph-${s.key}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-opacity=".22"/><stop offset="1" stop-opacity="0"/></linearGradient>`).join("")}</defs>
    ${ticks.map((v, i) => `<line class="phgrid${i ? "" : " b"}" x1="${pl}" x2="${W}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}"/><text class="phax" x="${pl - 8}" y="${(y(v) + 4).toFixed(1)}" text-anchor="end">${esc(lab(v))}</text>`).join("")}
    ${h.line_price != null ? `<line class="phref" x1="${pl}" x2="${W}" y1="${refY}" y2="${refY}"/>` : ""}
    ${series.map((s, i) => { const p = s.pts.map((q) => [x(q.day), y(q.price)]), d = softPath(p); return p.length > 1 && i === 0 ? `<path class="phfill" fill="url(#phg-${s.key})" d="${d}L${p[p.length - 1][0].toFixed(1)} ${base}L${p[0][0].toFixed(1)} ${base}Z"/>` : ""; }).join("")}
    <line class="phcross" y1="${pt}" y2="${base}" x1="0" x2="0" visibility="hidden"/>
    ${series.map((s) => `<g class="ph-${s.key}">${s.pts.length > 1 ? `<path class="phline" d="${softPath(s.pts.map((q) => [x(q.day), y(q.price)]))}"/>` : ""}${s.pts.map((q) => `<circle class="phdot" data-d="${q.day}" cx="${x(q.day).toFixed(1)}" cy="${y(q.price).toFixed(1)}" r="4"/>`).join("")}</g>`).join("")}
    ${h.line_price != null ? `<text class="phax phreft" x="${W}" y="${(refY - 6).toFixed(1)}" text-anchor="end">${esc(L("Line price"))} ${esc(money(h.line_price))}</text>` : ""}
    ${show.map((d, i) => `<text class="phax" x="${x(d).toFixed(1)}" y="${H - 6}" text-anchor="${show.length === 1 ? "middle" : i === 0 ? "start" : i === show.length - 1 ? "end" : "middle"}"${show.length > 1 && i === 0 ? ` dx="-5"` : i && i === show.length - 1 ? ` dx="${pr}"` : ""}>${esc(yrs ? dateShort(d) : fmtDayShort(new Date(d + "T12:00")))}</text>`).join("")}
  </svg>
  <details class="phtable"${open ? " open" : ""}><summary>${L("As a table")}<span class="chev" aria-hidden="true">›</span></summary><table><thead><tr><th>${L("Delivery")}</th>${series.length > 1 ? `<th></th>` : ""}<th class="num">${L("Spools")}</th><th class="num">${L("Price")}</th></tr></thead><tbody>${rows.map((p) => `<tr><td>${esc(dateShort(p.day))}</td>${series.length > 1 ? `<td>${esc(p.kind)}</td>` : ""}<td class="num">${p.spools}</td><td class="num">${esc(money(p.price))}</td></tr>`).join("")}</tbody></table></details>`;
  const svg = el.querySelector("svg"), cross = el.querySelector(".phcross"); let sel = "";
  const show1 = (day) => {
    el.querySelector(".phread").innerHTML = series.map((s) => { const p = day ? s.pts.find((q) => q.day === day) : s.pts[s.pts.length - 1];
      return `<div class="ph-${s.key}"><span class="sub"><i></i>${esc(s.name)}</span><b>${p ? esc(money(p.price)) : "–"}</b><span class="sub">${p ? `<span class="nobr">${esc(dateShort(p.day))}</span> · <span class="nobr">${esc(Lp(p.spools, "{0} spool", "{0} spools"))}</span>` : esc(dateShort(day))}</span></div>`; }).join("");
    cross.setAttribute("visibility", day ? "visible" : "hidden"); if (day) { cross.setAttribute("x1", x(day)); cross.setAttribute("x2", x(day)); }
    el.querySelectorAll(".phdot").forEach((c) => c.classList.toggle("on", c.dataset.d === day));
  };
  const near = (e) => { const r = svg.getBoundingClientRect(), px = (e.clientX - r.left) * W / r.width; return days.reduce((a, b) => (Math.abs(x(b) - px) < Math.abs(x(a) - px) ? b : a)); };
  svg.onpointermove = (e) => { if (e.pointerType === "mouse" || e.buttons) show1(near(e)); };
  svg.onpointerleave = () => show1(sel);
  svg.onclick = (e) => { const d = near(e); sel = sel === d ? "" : d; show1(sel || (matchMedia("(hover: hover)").matches ? d : "")); };
  svg.onkeydown = (e) => { const k = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (!k && e.key !== "Escape") return; e.preventDefault(); const i = sel ? days.indexOf(sel) : days.length - (k > 0 ? 1 : 0); sel = k ? days[Math.max(0, Math.min(days.length - 1, i + k))] : ""; show1(sel); };
  show1("");
}
// print archive (archive.py): the files of recorded prints, to print them again or open them in Bambu Studio
let arcData = null;
const fileStem = (n) => String(n || "").replace(/(\.gcode)?\.3mf$/i, "");
const fmtSize = (b) => b >= 2 ** 30 ? L("{0} GB", (b / 2 ** 30).toLocaleString(LOCALE, { maximumFractionDigits: 1 }))
  : b >= 2 ** 20 ? L("{0} MB", Math.round(b / 2 ** 20).toLocaleString(LOCALE)) : L("{0} KB", Math.max(1, Math.round((b || 0) / 2 ** 10)).toLocaleString(LOCALE));
async function loadArchive() {
  try { arcData = await api("api/archive"); } catch (e) { arcData = null; }
  drawArchive(); drawPrintBtns();
  if ($("#arcuse")) $("#arcuse").textContent = arcData ? L("{0} of {1} used", fmtSize(arcData.bytes), fmtSize(arcData.limit)) : "";
}
// the archive view, built like Statistics › Prints: tiles on top, a printer filter and a search, the files as cards
// (big picture, printer, colors, grams, time, cost of the last print, how often and when printed), last printed first
let arcPrn = "", arcQ = "";
// one window "Prints" with three looks: "log", every single print (stats.history, loaded in parts), "files", every print
// file once, and "lapse", the timelapse videos of the printers. Printer and search count for all of them
let prnMode = ["files", "lapse"].includes(pref("prnMode", "log")) ? pref("prnMode", "log") : "log", prnLog = null, prnAsk = 0, prnWait = 0, prnCalm = 0;
const PRN_PART = 60;
const prnLogOpen = () => listDlg?.which === "arctool" && prnMode === "log";
function openPrints(mode) {
  if (mode) { prnMode = mode; setPref("prnMode", mode); }
  closeNav(); openListDlg("arctool");      // over the page you are on: closing it leads back there
}
// more: the next part; else from the start, as many as are shown now
// more: the next part; anew: another search or printer, from the first part (what is there stays until the answer comes)
async function loadPrnLog(more = false, anew = false) {
  const n = ++prnAsk, have = prnLog?.prints || [], q = new URLSearchParams({ printer: arcPrn, q: arcQ.trim(), offset: more ? have.length : 0, limit: more || anew ? PRN_PART : Math.max(PRN_PART, have.length) });
  let d; try { d = await api(`api/prints/list?${q}`); } catch (e) { if (n === prnAsk) toast(tr(e.message)); return; }
  const rest = prnCalm - performance.now(); if (rest > 0) await new Promise((r) => setTimeout(r, rest));
  if (n !== prnAsk) return;      // typed on meanwhile
  if (more) { const ids = new Set(have.map((p) => p.id)); d.prints = [...have, ...d.prints.filter((p) => !ids.has(p.id))]; }
  prnLog = d; drawArchive();
}
// after a change to a print: everything that shows it
function printsChanged() {
  if (statsData) loadStatsView();
  if (prnLogOpen()) loadPrnLog();
  if (arcData) loadArchive();
}
const prnDots = (p) => { const s = [...new Map((p.detail || []).filter((x) => x.grams > 0 && x.line).map((x) => [swBg(x), x])).values()];
  return s.length ? `<span class="arcdots">${s.slice(0, 8).map((x) => sw(x)).join("")}${s.length > 8 ? `<span class="sub">+${s.length - 8}</span>` : ""}</span>` : ""; };
const prnState = (p) => p.state === "failed" ? `<span class="badc">${esc(L("not successful"))}</span>` : p.skipped ? `<span class="warnc">${esc(skipTxt(p))}</span>` : "";
const prnSums = (p) => `<span class="prnsums"><b${!p.grams ? ` title="${esc(L("No amounts were read from the print file"))}"` : ""}>${p.grams ? gkg(p.grams) : "–"}</b>${p.grams ? `<span class="pcost">${p.cost != null ? money(p.cost) : "–"}</span>` : ""}</span>`;
const prnTiles = (d) => `<div class="kpis arckpis prnkpis">${[[L("Prints"), d ? d.count : "–"], [L("Usage"), d?.grams ? gkg(d.grams) : "–"],
  [L("Costs"), d?.cost != null && d.grams ? (d.unpriced ? "≥ " : "") + money(d.cost) : "–", ihelp(L("Costs are estimates from the information available (filament used and spool prices). Electricity, purge waste (flushing) and the prime tower are not included."))],
  [L("Successful"), d?.count ? `${Math.floor(100 * (d.count - (d.failed || 0)) / d.count)} %` : "–"]].map(([l, v, i]) => `<div class="kpi"><span class="sub">${i ? withI(esc(l), i) : esc(l)}</span><b>${esc(String(v))}</b></div>`).join("")}</div>`;
// the history: a block per day with its sums, each print a small card (picture, name, when and where, colors, amount)
function prnLogHtml() {
  const d = prnLog;
  if (!d) return `${prnTiles(d)}<ul class="prncards" aria-hidden="true">${`<li class="prncard ghost"><span class="pthumb none"></span><span class="prnbox"><i></i><i></i></span></li>`.repeat(12)}</ul>`;
  if (!d.prints.length) return `<p class="sub">${esc(arcPrn || arcQ.trim() ? L("Nothing found.") : L("From now on every finished print is recorded with usage and cost (needs the direct printer connection)."))}</p>`;
  const days = new Map(); for (const p of d.prints) { const k = logDay(p.ts); days.set(k, [...(days.get(k) || []), p]); }
  const card = (p) => `<li data-print="${p.id}" class="prow prncard" tabindex="0" role="button">${p.thumb ? printThumb(p) : `<span class="pthumb none" aria-hidden="true">${icon("file")}</span>`}<span class="prnbox">
      <b class="prnname" title="${esc(p.name || "")}">${esc(p.name || L("Print job"))}</b>
      <span class="sub">${[esc(fmtTime(toDate(p.ts))), d.printers.length > 1 && p.printer ? esc(p.printer) : "", prnState(p), p.project ? `<span class="pprojtag">${esc(p.project)}</span>` : ""].filter(Boolean).join(" · ")}</span>
      <span class="prnfoot">${prnDots(p)}${prnSums(p)}</span></span></li>`;
  const last = [...days.keys()].pop(), all = d.prints.length >= d.count;
  const sum = (k, ps) => { if (k === last && !all) return "";      // the rest of this day is not loaded yet
    const g = ps.reduce((n, p) => n + (p.grams || 0), 0), c = ps.reduce((n, p) => n + (p.cost || 0), 0);
    return `<span class="sub">${[Lp(ps.length, "{0} print", "{0} prints"), g ? gkg(g) : "", c ? (ps.some((p) => p.cost == null && p.grams) ? "≥ " : "") + money(c) : ""].filter(Boolean).map(esc).join(" · ")}</span>`; };
  return `${prnTiles(d)}${[...days].map(([k, ps]) => `<h4 class="prnday"><span>${esc(k)}</span>${sum(k, ps)}</h4><ul class="prints prncards">${ps.map(card).join("")}</ul>`).join("")}
    ${all ? "" : `<div class="actions"><button class="small" data-prnmore>${esc(L("Show more"))}</button></div>`}`;
}
const arcWhen = (f) => String(f.last || f.used || f.added || "");
function arcCard(f) {
  const pl = f.plates || [], grams = pl.reduce((a, x) => a + (x.grams || 0), 0), mins = pl.reduce((a, x) => a + (x.minutes || 0), 0);
  // the colours it was printed in last, else those of the file
  const cols = [...new Set(pl.flatMap((x) => (x.filaments || []).map((fe) => String((x.recolor || []).find((r) => r[0] === fe.id)?.[2] || fe.color || "").toUpperCase())).filter((c) => /^#[0-9A-F]{6}$/.test(c)))];
  const who = [...new Set([(f.printers || [])[0], String(f.model || "").replace(/^Bambu Lab /, "")].filter(Boolean))].join(" · ");
  const facts = [grams ? gkg(grams) : "", mins ? fmtMin(mins) : "", f.cost != null ? money(f.cost) : "", pl.length > 1 ? Lp(pl.length, "{0} plate", "{0} plates") : ""].filter(Boolean);
  const stem = fileStem(f.name), now = (f.printing || []).join(", ");
  return `<div class="arccard" data-arc="${esc(f.sha)}" role="button" tabindex="0" aria-label="${esc(stem)}">
    <span class="arcpic"><img${recolAttr(pl[0]?.recolor)} src="api/archive/${esc(f.sha)}/thumb?big=1" loading="lazy" alt=""></span>
    <span class="arcbody"><b class="arcname">${esc(stem)}</b>${who ? `<span class="sub">${esc(who)}</span>` : ""}
      ${cols.length ? `<span class="arcdots">${cols.slice(0, 8).map((c) => sw(c)).join("")}${cols.length > 8 ? `<span class="sub">+${cols.length - 8}</span>` : ""}</span>` : ""}
      ${facts.length ? `<span class="arcfacts">${facts.map((x) => `<span>${esc(x)}</span>`).join("")}</span>` : ""}
      ${f.printing?.length ? `<span class="sub arcwhen arcnow">${esc(L("Printing now · {0}", now))}</span>`
        : `<span class="sub arcwhen">${[f.prints ? esc(Lp(f.prints, "printed once", "printed {0} times")) : f.failed ? "" : esc(L("Not printed yet")),
          f.failed ? `<span class="badc">${esc(Lp(f.failed, "cancelled once", "cancelled {0} times"))}</span>` : "", esc(dateShort(arcWhen(f)))].filter(Boolean).join(" · ")}</span>`}</span></div>`;
}
function drawArcGrid() {
  const box = $("#arclist"), grid = box?.querySelector(".arcgrid"); if (!grid) return;
  const q = arcQ.trim().toLowerCase();
  const fs = (arcData?.files || []).filter((f) => (!arcPrn || (f.printers || []).includes(arcPrn))
    && (!q || [fileStem(f.name), f.model, ...(f.printers || []), ...(f.plates || []).flatMap((x) => (x.filaments || []).map((fe) => fe.type))].join(" ").toLowerCase().includes(q)))
    .sort((a, b) => arcWhen(b).localeCompare(arcWhen(a)));
  grid.innerHTML = fs.map(arcCard).join("") || `<p class="sub">${esc(L("Nothing found."))}</p>`;
  // ARC-11: a file without a plate picture gets an empty frame, not a broken image
  grid.querySelectorAll(".arcpic img").forEach((i) => (i.onerror = () => { const f = i.closest(".arcpic"); f.classList.add("none"); f.innerHTML = icon("file"); }));
  grid.querySelectorAll("[data-arc]").forEach((c) => (c.onclick = c.onkeydown = (e) => {
    if (e.type === "keydown" && e.key !== "Enter" && e.key !== " ") return;
    e.preventDefault(); openFile(c.dataset.arc);
  }));
}
// a file's card is that of its last print, with the others below; never printed: straight to "Print again"
async function openFile(sha) {
  let d; try { d = await api(`api/prints/list?sha=${sha}&limit=500`); } catch (e) { toast(tr(e.message)); return; }
  if (d.prints.length) openPrintSheet(d.prints[0], null, null, d); else printAgain(sha);
}
function drawArchive() {
  const box = $("#arclist"); if (!box) return;
  const log = prnMode === "log", lapse = prnMode === "lapse", fs = arcData?.files || [];
  $("#arcnote").textContent = "";
  $("#arcclear").closest(".actions").hidden = log || lapse || !fs.length;
  const prns = [...new Set([...(prnLog?.printers || []), ...fs.flatMap((f) => f.printers || []), ...(lapData?.printers || []).map((p) => p.name)])].sort((a, b) => a.localeCompare(b));
  if (arcPrn && prnLog && arcData && !prns.includes(arcPrn)) { arcPrn = ""; if (log) loadPrnLog(); }
  // the bar stays as it is (the search keeps its focus), only what is below changes
  const seg = (name, vals, on, attr) => `<span class="seg on-always" role="radiogroup" aria-label="${esc(name)}">${vals.map(([v, t]) => `<button type="button" class="${on === v ? "on" : ""}" role="radio" aria-checked="${on === v}" ${attr}="${esc(v)}">${esc(t)}</button>`).join("")}</span>`;
  if (!box.querySelector(".prnbody")) {
    box.innerHTML = `<div class="arcbar"><span class="prnseg"></span><span class="prnprn"></span>
      <label class="arcsearch">${icon("search")}<input type="search" data-arcq value="${esc(arcQ)}" placeholder="${esc(L("Search"))}" aria-label="${esc(L("Search"))}" autocomplete="off"></label></div><div class="prnbody"></div>`;
    box.querySelector("[data-arcq]").oninput = (e) => { arcQ = e.target.value; clearTimeout(prnWait); if (prnMode === "log") prnWait = setTimeout(() => loadPrnLog(false, true), 220); else if (prnMode === "lapse") drawLapse(); else drawArcGrid(); };
    box.onclick = (e) => {
      const m = e.target.closest("[data-prnmode]"), p = e.target.closest("[data-arcprn]");
      if (m && m.dataset.prnmode !== prnMode) { prnMode = m.dataset.prnmode; setPref("prnMode", prnMode); drawArchive(); if (prnMode === "log") loadPrnLog(); else if (prnMode === "lapse") loadLapse(); else loadArchive(); }
      if (p && p.dataset.arcprn !== arcPrn) { arcPrn = p.dataset.arcprn; drawArchive(); if (prnMode === "log") loadPrnLog(false, true); }
      const more = e.target.closest("[data-prnmore]"); if (more) { more.disabled = true; loadPrnLog(true); }
    };
  }
  setHtml(box.querySelector(".prnseg"), seg(L("View"), [["log", L("History")], ["files", L("Files")], ["lapse", lapData?.videos.some(lapRec) ? L("Videos") : L("Timelapses")]], prnMode, "data-prnmode"));
  setHtml(box.querySelector(".prnprn"), prns.length > 1 ? seg(L("Printer"), ["", ...prns].map((p) => [p, p || L("All printers")]), arcPrn, "data-arcprn") : "");
  const body = box.querySelector(".prnbody");
  if (log) {
    const tr0 = prnLog?.trash ? `<p class="ptrash"><button type="button" data-ptrash>${esc(L("Deleted ({0})", prnLog.trash))}</button></p>` : "";
    setHtml(body, prnLogHtml() + tr0); bindPrintRows(body, prnLog?.prints || []);
    const tb = body.querySelector("[data-ptrash]"); if (tb) tb.onclick = printTrash;
  } else if (lapse) drawLapse(); else drawPrnFiles(body);
}
function drawPrnFiles(box) {
  const d = arcData, fs = d?.files || []; box._html = null;
  if (!fs.length) { box.innerHTML = `<p class="sub">${esc(d?.on === false ? L("Keeping print files is off (Options › Print archive).") : L("No print files yet: PixxelSpool keeps the file of every print from now on."))}</p>`; return; }
  const tot = fs.reduce((a, f) => a + (f.prints || 0), 0), top = [...fs].sort((a, b) => (b.prints || 0) - (a.prints || 0) || arcWhen(b).localeCompare(arcWhen(a)))[0];
  const pct = d.limit ? Math.min(100, 100 * d.bytes / d.limit) : 0;
  box.innerHTML = `<div class="kpis arckpis">
      <div class="kpi"><span class="sub">${L("Files")}</span><b>${d.count ?? fs.length}</b></div>
      <div class="kpi"><span class="sub">${L("Storage used")}</span><b>${esc(fmtSize(d.bytes))}</b><span class="sub">${esc(L("of {0}", fmtSize(d.limit)))}<span class="arcmeter" aria-hidden="true"><i class="${pct > 90 ? "rbad" : pct > 75 ? "rwarn" : ""}" style="width:${pct.toFixed(1)}%"></i></span></span></div>
      <div class="kpi"><span class="sub">${L("Prints")}</span><b>${tot}</b><span class="sub">${L("from archived files")}</span></div>
      <div class="kpi"><span class="sub">${L("Most printed")}</span>${top?.prints ? `<b class="arctop" title="${esc(fileStem(top.name))}">${esc(fileStem(top.name))}</b><span class="sub">${esc(Lp(top.prints, "printed once", "printed {0} times"))}</span>` : "<b>–</b>"}</div>
    </div>
    <div class="arcgrid"></div>`;
  drawArcGrid();
}
