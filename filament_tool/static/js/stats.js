// Statistics
// ------------------------------------------------------------ statistics
let statsData = null, priceRows = null, delivRows = null, delivAll = false;
const priceStr = (v) => v != null && v !== "" && isFinite(Number(v)) ? Number(v).toFixed(2).replace(".", DEC()) : (v ?? "");
// price fields: a whole number like "9" becomes "9,00" when the field is left (inputs marked with data-money)
document.addEventListener("focusout", (e) => {
  const i = e.target;
  if (!(i instanceof HTMLInputElement) || !i.hasAttribute("data-money")) return;
  const t = i.value.trim().replace(/[^\d,.\-]/g, "");     // any currency symbol or space goes
  if (!/^\d+([.,]\d{0,2})?$/.test(t)) return;
  const f = priceStr(Number(t.replace(",", ".")));
  if (f !== i.value) { i.value = f; i.dispatchEvent(new Event("input", { bubbles: true })); }
});
// two printers: usage, cost and prints of one printer (remembered on this device; "" = all)
let statPrinter = pref("statPrinter", ""), spendData = null;
const printerQ = (pre = "&") => statPrinter ? `${pre}printer=${encodeURIComponent(statPrinter)}` : "";
let statAsk = 0;       // the newest question counts: an answer that comes late must not show one printer's numbers under another
// the medals: a card on top of the overview with the newest one, the page itself is a bundle of its own (medals.js)
let medalData = null;
async function openMedals(id) { if (await loadPart("medals")) Medals.open(id); }
const medalNewest = () => { const got = (medalData?.items || []).filter((m) => m.got); return got.length ? got.reduce((a, m) => m.at > a.at ? m : a) : medalData?.items[0]; };
function medalCard() {
  const d = medalData, m = d && medalNewest(); if (!m) return "";
  return `<button type="button" class="medalcard" id="medalcard"><span class="mdpic" aria-hidden="true"></span><span class="grow"><b>${esc(L("Medals"))}</b><span>${esc(L("{0} of {1} earned", d.got, d.total))}</span><span class="mcnew"></span></span><i class="mcgo" aria-hidden="true">›</i></button>`;
}
async function medalCardPic() {
  const b = $("#medalcard"), m = b && medalNewest(); if (!m) return;
  b.onclick = () => openMedals();
  if (!await loadPart("medals") || !b.isConnected) return;
  Medals.pic(b.querySelector(".mdpic"), m); if (m.got) b.querySelector(".mcnew").textContent = L("Newest: {0}", Medals.name(m));
  Medals.early(medalData.items);
}
async function loadStatsView() {
  drawRange(); const n = ++statAsk;
  const q = rangeQuery(), money_ = api("api/spending" + q).catch(() => null);      // #77: what the spools cost
  let d; try { d = await api("api/stats" + q + printerQ(q ? "&" : "?")); } catch (e) { toast(e.message); return; }
  if (n !== statAsk) return;      // another range or printer was chosen meanwhile
  if (statPrinter && !(d.printers || []).includes(statPrinter)) { statPrinter = ""; setPref("statPrinter", ""); return loadStatsView(); }
  const [spent, medals] = await Promise.all([money_, api("api/milestones").catch(() => null)]); if (n !== statAsk) return;
  medalData = medals;
  spendData = spent;
  // a month's electricity: prints and drying in the AMS together
  for (const m of d.months) Object.assign(m, { dry_kwh: m.dry_kwh || 0, eall: (m.kwh || 0) + (m.dry_kwh || 0), power: (m.power || 0) + (m.dry_power || 0) });
  statsData = d; drawStatsView();
}
const fmtKwh = (v) => `${v.toLocaleString(NUMLOC(), { maximumFractionDigits: v < 0.1 ? 3 : 2 })} kWh`;
const fmtKwhPrice = (v) => `${Number(v).toLocaleString(NUMLOC(), { minimumFractionDigits: 2, maximumFractionDigits: 4 })} ${CUR()}`;
const noPrice = (n) => Lp(n, "{0} print without a price", "{0} prints without a price");
// STA-7: prints without a price (a spool without one) make a cost sum a minimum
const atLeast = (x, v) => x?.unpriced ? `<span title="${esc(noPrice(x.unpriced))}">≥ ${v}</span>` : v;
// a tile: with "go" it leads somewhere, with "pick" it chooses what the chart below shows
function stTile({ ico, label, val, note = "", go = "", pick = "", on = false, info = "" }) {
  const tag = go || pick ? "button" : "div";
  return `<${tag} class="shopkpi stkpi${on ? " on" : ""}${String(val).replace(/<[^>]*>/g, "").length > 9 ? " long" : ""}"${tag === "button" ? ' type="button"' : ""}${go ? ` data-stgo="${go}"` : ""}${pick ? ` data-pick="${pick}" aria-pressed="${on}"` : ""}><span class="sub">${icon(ico)}<span>${info ? withI(esc(label), ihelp(info)) : esc(label)}</span></span><b>${val}</b>${note ? `<small class="sub">${note}</small>` : ""}</${tag}>`;
}
// a row of a list: name and amount, below them a bar for its share of the largest one
const stRow = ({ lead = "", name, sub = "", val, val2 = "", pct = null, attr = "" }, i = 0, cap = 99) => `<li${attr ? ` ${attr} role="button" tabindex="0"` : ""}${i >= cap ? " hidden" : ""}>${lead}<span class="grow"><span class="stname">${esc(name)}</span>${sub ? `<span class="sub">${sub}</span>` : ""}</span>
    <span class="stval"><b>${val}</b>${val2 ? `<span class="sub">${val2}</span>` : ""}</span>${pct != null ? `<span class="stbar1"><i style="width:${Math.max(.5, pct).toFixed(1)}%"></i></span>` : ""}</li>`;
// a list of rows, the long ones folded to the first eight
const stAll = new Set();
function stList(id, rows, cls = "") {
  const cap = rows.length > 10 && !stAll.has(id) ? 8 : 999;
  return `<ul class="strows ${cls}">${rows.map((r, i) => stRow(r, i, cap)).join("")}</ul>${rows.length > 10 ? `<button type="button" class="small stmore" data-stall="${id}">${esc(stAll.has(id) ? L("Show less") : L("Show all ({0})", rows.length))}</button>` : ""}`;
}
const stCard = (title, body, { sub = "", cls = "", id = "" } = {}) => `<div class="tool stcard ${cls}"${id ? ` id="${id}"` : ""}><h3>${title}${sub ? ` <span class="sub">${sub}</span>` : ""}</h3>${body}</div>`;

// the month chart: thin bars on a quiet grid. The line above shows the sum of the range, or the month you tap or point at
const CH = {
  grams: { ico: "spool", label: () => L("Filament"), title: () => L("Usage per month"), fmt: (v) => gkg(v), info: () => L("The length is estimated from the weight and the density of each material, as in Bambu Studio.") },
  prints: { ico: "layers", label: () => L("Prints"), title: () => L("Prints per month"), fmt: (v) => Math.round(v).toLocaleString(NUMLOC()) },
  kwh: { ico: "layers", label: () => L("Prints"), title: () => L("Electricity of the prints"), fmt: (v) => fmtKwh(v) },
  total: { ico: "cash", label: () => L("Spending"), title: () => L("Spending per month"), fmt: (v) => money(v), info: () => L("Spending: what you paid for spools received in the chosen time (by the day they arrived), also for spools that are empty by now. Example: 12 spools this year for 230 €, even if 4 are used up.") },
  cost: { ico: "spool", label: () => L("Filament"), title: () => L("Cost of the filament used"), fmt: (v) => money(v), info: () => L("Cost of the filament used: what the filament of your prints cost, from the grams used times the spool price.") },
  power: { ico: "bolt", label: () => L("Electricity"), title: () => L("Electricity per month"), fmt: (v) => money(v) },
  // page "Electricity" (statspower.js): the whole month is a bar of two parts
  eall: { ico: "bolt", label: () => L("Total"), title: () => L("Electricity per month"), fmt: (v) => fmtKwh(v), parts: ["kwh", "dry_kwh"] },
  dry_kwh: { ico: "heat", label: () => L("Drying"), title: () => L("Electricity of drying"), fmt: (v) => fmtKwh(v) },
};
let statPick = { usage: pref("statUsage", "grams"), money: pref("statMoney", "total"), power: pref("statPower", "eall") }, statMonth = { usage: "", money: "", power: "" };
const KWH = ["kwh", "dry_kwh", "eall"];
// clean numbers for the axis: [unit, its name, ticks]
function stTicks(key, max) {
  let u = 1, nm = "";
  if (key === "grams") { if (WUNIT() === "oz") [u, nm] = max > 907 ? [453.59237, "lb"] : [28.349523, "oz"]; else [u, nm] = max >= 1000 ? [1000, "kg"] : [1, "g"]; }
  else if (KWH.includes(key)) nm = "kWh"; else if (key !== "prints") nm = CUR();
  const m = max / u || 1, raw = m / 3, p = 10 ** Math.floor(Math.log10(raw));
  let step = [1, 2, 2.5, 5, 10].map((x) => x * p).find((x) => x >= raw - 1e-9); if (key === "prints") step = Math.max(1, Math.ceil(step));
  const n = Math.max(1, Math.ceil(m / step - 1e-9)), dig = step % 1 ? (step * 10 % 1 ? 2 : 1) : 0;
  return { top: n * step * u, ticks: Array.from({ length: n + 1 }, (_, i) => ({ v: i * step * u, t: i ? `${nfix(i * step, dig)}${nm ? "\u00a0" + nm : ""}` : "0" })) };
}
const monLong = (ym) => new Date(+ym.slice(0, 4), +ym.slice(5) - 1, 1).toLocaleDateString(LOCALE, { month: "long", year: "numeric" });
const monShort = (ym) => new Date(+ym.slice(0, 4), +ym.slice(5) - 1, 1).toLocaleDateString(LOCALE, { month: "short" }).replace(".", "");
function stChart(rows, key, { pick = true, all = false } = {}) {
  const max = Math.max(0, ...rows.map((m) => m[key] || 0)), c = CH[key]; if (!max) return `<p class="sub">${L("no data yet")}</p>`;
  const { top, ticks } = stTicks(key, max), n = rows.length, every = Math.ceil(n / 12), hi = rows.findIndex((m) => (m[key] || 0) === max), tag = pick ? "button" : "span";
  const wide = ticks.reduce((a, t) => (t.t.length > a.length ? t.t : a), "");
  let year = "";      // the year stands below its first month
  const small = (v) => key === "grams" || key === "prints" ? c.fmt(v) : KWH.includes(key) ? fmtKwh(v) : money(v);
  // two parts on top of each other: prints below, drying above
  const split = (m) => !c.parts || !m[c.parts[1]] ? "" : m[c.parts[0]] ? ` two" style="--p:${(100 * m[c.parts[1]] / m[key]).toFixed(2)}%;` : ` up" style="`;
  const say = (m) => c.parts ? c.parts.filter((k) => m[k]).map((k) => `${CH[k].label()} ${CH[k].fmt(m[k])}`).join(", ") : "";
  return `<div class="stchart${n > 24 ? " dense" : ""}" data-n="${n}" data-k="${key}"><span class="staxis" aria-hidden="true">${wide}</span><div class="stplot">
      <div class="stgrid" aria-hidden="true">${ticks.map((t) => `<i style="bottom:${(100 * t.v / top).toFixed(2)}%"><em>${t.t}</em></i>`).join("")}</div>
      ${rows.map((m, i) => { const v = m[key] || 0, lab = (n - 1 - i) % every === 0, yr = lab && m.month.slice(0, 4) !== year; if (yr) year = m.month.slice(0, 4);
        return `<${tag} class="stbar"${pick ? ` type="button" data-m="${m.month}" aria-pressed="false" aria-label="${esc(monLong(m.month))}: ${esc(c.fmt(v))}${v && c.parts ? esc(` (${say(m)})`) : ""}"` : ""}><span class="stcol"><i class="${v ? "" : "nil"}${split(m) || `" style="`}height:${(100 * v / top).toFixed(2)}%">${v && (all || i === hi) ? `<em class="${i < n / 8 ? "l" : i >= n - n / 8 ? "r" : ""}">${m.unpriced && key === "cost" ? "≥ " : ""}${small(v)}</em>` : ""}</i></span><span class="stlab">${lab ? `${esc(monShort(m.month))}${yr ? `<small>${m.month.slice(0, 4)}</small>` : ""}` : ""}</span></${tag}>`; }).join("")}
    </div></div>`;
}
function rangeName() {
  const r = statRange, d = (x) => dateShort(x);
  return { month: L("This month"), "3m": L("3 months"), "12m": L("12 months"), year: L("This year"), all: " " }[r.p] || (r.from ? `${d(r.from)} – ${d(r.to || isoDay(new Date()))}` : L("Period…"));
}
// what stands above a chart: the sum, or one month with the way to its prints
function stRead(tab, month) {
  const key = statPick[tab], c = CH[key], rows = stRows(key), m = month && rows.find((x) => x.month === month), el = $(`#st${tab} .stread`); if (!el) return;
  const tot = key === "total" ? null : key === "prints" ? statsData.prints_total.count : stPowerSum(key) ?? statsData.prints_total[key], sum = tot ?? rows.reduce((a, x) => a + (x[key] || 0), 0), low = key === "cost" && (m ? m.unpriced : rows.some((x) => x.unpriced)), np = m && key !== "total" && key !== "dry_kwh" ? m.prints : 0;
  const note = m ? (key === "total" && m.spools ? Lp(m.spools, "{0} spool", "{0} spools") : tab === "power" ? stPowerNote(key, m) : "") : stNote(key);
  el.innerHTML = `<span class="grow"><b>${low ? "≥ " : ""}${key === "grams" ? gkgLen(m ? m.grams : sum, (m || statsData.prints_total).m) : esc(c.fmt(m ? m[key] || 0 : sum))}</b><span class="sub">${esc([m ? monLong(m.month) : rangeName().trim(), note].filter(Boolean).join(" · "))}</span></span>${np ? `<button type="button" class="small" data-mprints="${m.month}">${esc(Lp(np, "{0} print", "{0} prints"))}<span class="chev" aria-hidden="true">›</span></button>` : ""}`;
  const b = el.querySelector("[data-mprints]"); if (b) b.onclick = () => monthPrints(b.dataset.mprints);
  document.querySelectorAll(`#st${tab} .stbar`).forEach((x) => { x.classList.toggle("on", x.dataset.m === month); x.setAttribute("aria-pressed", x.dataset.m === month); });
  $(`#st${tab} .stplot`)?.classList.toggle("has", !!m);
}
const stRows = (key) => (key === "total" ? spendData?.months : statsData?.months) || [];
function stNote(key) {
  const pt = statsData.prints_total, un = stRows("cost").reduce((a, m) => a + (m.unpriced || 0), 0);
  if (key === "total") { const n = stRows("total").reduce((a, m) => a + m.spools, 0); return Lp(n, "{0} spool", "{0} spools"); }
  if (key === "power") return fmtKwh(stPowerSum("eall"));
  if (KWH.includes(key)) return stPowerNote(key);
  if (key === "cost") return un ? noPrice(un) : "";
  return "";
}
function stChartCard(tab, keys) {
  if (!keys.includes(statPick[tab])) statPick[tab] = keys[0];
  const key = statPick[tab], c = CH[key];
  return stCard(c.info ? withI(esc(c.title()), ihelp(c.info())) : esc(c.title()), `<div class="stread"></div>${stChart(stRows(key), key)}`, { cls: "stbig" });
}
// the bars, the tiles above them and the lists of one tab
function bindStat(tab) {
  const root = $("#st" + tab);
  root.querySelectorAll("[data-pick]").forEach((b) => (b.onclick = () => {
    statPick[tab] = b.dataset.pick; setPref({ usage: "statUsage", money: "statMoney", power: "statPower" }[tab], b.dataset.pick); drawStatsView(); root.querySelector(`[data-pick="${b.dataset.pick}"]`)?.focus({ preventScroll: true });
  }));
  root.querySelectorAll(".stbar[data-m]").forEach((b) => {
    b.onclick = () => { statMonth[tab] = statMonth[tab] === b.dataset.m ? "" : b.dataset.m; stRead(tab, statMonth[tab]); };
    b.onpointerenter = (e) => { if (e.pointerType === "mouse") stRead(tab, b.dataset.m); };
  });
  const plot = root.querySelector(".stplot"); if (plot) plot.onpointerleave = (e) => { if (e.pointerType === "mouse") stRead(tab, statMonth[tab]); };
  root.querySelectorAll("[data-stall]").forEach((b) => (b.onclick = () => { const k = b.dataset.stall; stAll.has(k) ? stAll.delete(k) : stAll.add(k); drawStatsView(); }));
  const tap = (sel, fn) => root.querySelectorAll(sel).forEach((b) => (b.onclick = b.onkeydown = (e) => { if (e.type === "keydown" && e.key !== "Enter" && e.key !== " ") return; e.preventDefault(); fn(b.dataset, b); }));
  tap("[data-stfil]", (x) => openColor(+x.stfil));
  tap("[data-stprn]", (x) => { statPrinter = x.stprn; setPref("statPrinter", statPrinter); loadStatsView(); window.scrollTo({ top: 0, behavior: calmOn() ? "auto" : "smooth" }); });      // the choice shows at the top
  tap("[data-stwhy]", (x) => { arcPrn = statPrinter; arcQ = ""; openPrints("log", x.stwhy, statSpan()); const q = document.querySelector("[data-arcq]"); if (q) q.value = ""; loadPrnLog(false, true); });
  tap("[data-stproj]", (x) => { arcPrn = statPrinter; arcQ = `"${x.stproj}"`; openPrints("log", "", statSpan()); const q = document.querySelector("[data-arcq]"); if (q) q.value = arcQ; loadPrnLog(false, true); });
  if (CH[statPick[tab]]) stRead(tab, statMonth[tab]);
}
function drawStatsView() {
  const d = statsData; if (!d || !$("#stoverview")) return;
  const st = d.stock, pt = d.prints_total, m30 = d.this_month || { grams: 0, cost: null }, el = stPowerAll(), pa = d.prints_all || pt, sp = spendData;
  // two printers: which one the usage and the costs are for
  const ps = d.printers || [], pe = $("#statprn"); pe.dataset.many = ps.length > 1 ? "1" : "";
  setHtml(pe, ps.length < 2 ? "" : `<span class="seg-chips on-always" role="radiogroup" aria-label="${esc(L("Printer"))}">${["", ...ps].map((p) => `<button type="button" class="${statPrinter === p ? "on" : ""}" role="radio" aria-checked="${statPrinter === p}" data-statprn="${esc(p)}">${esc(p || L("All printers"))}</button>`).join("")}</span>`);
  pe.querySelectorAll("[data-statprn]").forEach((b) => (b.onclick = () => { statPrinter = b.dataset.statprn; setPref("statPrinter", statPrinter); loadStatsView(); }));
  // overview: the stock and the last 30 days, always of everything
  const fresh = !st.spools && !st.empty_total && !pa.count;      // nothing in storage and nothing printed: no tiles full of zeros
  setHtml($("#stoverview"), fresh ? `<div class="tool stcard">${blankCard("shelf", L("No numbers yet"), L("Put your first spools into storage. Stock, usage and costs then appear here by themselves."), "storage", L("To the storage"))}</div>${ordOverview()}` : `${medalCard()}<div class="shopkpis stkpis">${[
    { ico: "shelf", go: "storage", label: L("Spools in stock"), val: st.spools, note: st.empty_total ? esc(L("{0} used up so far", st.empty_total)) : "" },
    { ico: "weigh", go: "storage", label: L("Filament in stock"), val: gkgLen(st.grams, st.m), note: st.spools ? esc(L("{0} per spool on average", gkg(st.grams / st.spools)).replace(/^Ø /, "Ø\u00a0")) : "" },
    { ico: "cash", label: L("Stock value"), val: st.priced ? money(st.value) : "–", note: st.priced < st.spools ? esc(L("{0} of {1} spools with a price", st.priced, st.spools)) : "", info: L("Stock value: what the filament still in stock is worth, from the price of each spool times what is left on it. Empty spools don't count. Example: a 20 € spool with 250 g left counts 5 €.") },
    { ico: "spool", go: "usage", label: L("Usage last 30 days").replace(/(\d) /, "$1\u00a0"), val: gkgLen(m30.grams, m30.m), note: m30.cost ? atLeast(m30, money(m30.cost)) : "" },
    { ico: "layers", go: "prints", label: L("Prints recorded"), val: pa.count.toLocaleString(NUMLOC()), note: pa.cost != null ? atLeast(pa, money(pa.cost)) : "" },
    ...(el.kwh != null ? [{ ico: "bolt", go: "power", label: L("Electricity"), val: fmtKwh(el.kwh), note: el.cost != null ? money(el.cost) : "" }] : []),
  ].map(stTile).join("")}</div>${ovCards(d)}${ordOverview()}`);
  $("#stoverview").querySelectorAll("[data-stgo]").forEach((b) => (b.onclick = () => {
    const g = b.dataset.stgo; if (g === "storage") return showView("storage"); if (g === "prints") return openPrints("log");
    drawStatsView(); setStatTab(g === "power" ? "power" : "usage");
  }));
  // usage: filament and prints of the chosen time and printer
  const uk = ["grams", "prints"], tile = (tab, k, val, note) => stTile({ ico: CH[k].ico, label: CH[k].label(), val, note, pick: k, on: statPick[tab] === k });
  const used = d.months.filter((m) => m.prints).length, bp = statPrinter ? [] : d.by_printer, mg = Math.max(1, ...bp.map((b) => b.grams)), fl = d.filaments || [], mf = fl[0]?.grams || 1, pj = d.projects || [], mis = d.misprints, mp = Math.max(1, ...pj.map((x) => x.grams));
  const pic = (name) => { const p = printerData?.printers?.find((x) => (x.printer_name || x.name) === name); return `<span class="stpic">${printerPic(p)}</span>`; };
  if (!uk.includes(statPick.usage)) statPick.usage = "grams";
  setHtml($("#stusage"), !pa.count ? `<div class="tool stcard">${blankCard("layers", L("No prints yet"), L("Every print is recorded by itself, with its filament and its cost."))}</div>` : `<div class="shopkpis stkpis stpicks">
      ${tile("usage", "grams", gkgLen(pt.grams, pt.m), used > 1 ? esc(L("{0} per month on average", gkg(pt.grams / used))) : "")}
      ${tile("usage", "prints", pt.count.toLocaleString(NUMLOC()), pt.count ? esc(pt.ok + pt.failed ? L("{0} successful", pctFloor(pt.ok, pt.ok + pt.failed)) : "") : "")}</div>
    ${stChartCard("usage", uk)}
    <div class="ovgrid stgrid2">
      <div>${fl.length ? stCard(L("Most used"), stList("fil", fl.map((p) => ({ lead: sw(p), name: cname(p), sub: esc(p.line), val: gkg(p.grams), val2: pctOf(p.grams, pt.grams), pct: 100 * p.grams / mf, attr: `data-stfil="${p.id}"` }))), { sub: esc(rangeName()) }) : ""}</div>
      <div>${bp.length ? stCard(L("By printer"), stList("prn", bp.map((b) => ({ lead: pic(b.printer), name: b.printer, sub: esc(Lp(b.count, "{0} print", "{0} prints")), val: gkgLen(b.grams, b.m), val2: b.cost != null ? atLeast(b, money(b.cost)) : "–", pct: 100 * b.grams / mg, attr: `data-stprn="${esc(b.printer)}"` })))) : ""}
      ${mis ? stCard(L("Failed prints"), stList("why", mis.rows.map((x) => ({ lead: `<span class="stpic whypic${x.reason === "none" ? " quiet" : ""}">${WHY_ICO[x.reason]}</span>`, name: whyName(x.reason), sub: x.line ? esc(L("mostly with {0}", x.line)) : "", val: x.count, pct: 100 * x.count / mis.rows.reduce((a, y) => Math.max(a, y.count), 1), attr: `data-stwhy="${x.reason}"` }))), { sub: [mis.grams ? gkg(mis.grams) : "", mis.cost ? atLeast(mis, money(mis.cost)) : ""].filter(Boolean).join(" · ") }) : ""}
      ${pj.length ? stCard(withI(esc(L("Projects")), ihelp(L("Prints you put into a project (open a print in Jobs › Prints), added up."))), stList("proj", pj.map((x) => ({ name: x.name, val: gkg(x.grams), val2: x.cost != null ? atLeast(x, money(x.cost)) : "", pct: 100 * x.grams / mp, attr: `data-stproj="${esc(x.name)}"`,
        sub: `${esc(Lp(x.count, "{0} print", "{0} prints"))} · <span class="nobr">${esc(dateShort(x.last))}</span>${x.kwh ? ` · <span class="nobr">${esc(L("Electricity"))} ${x.power != null ? money(x.power) : fmtKwh(x.kwh)}</span>` : ""}` })))) : ""}</div>
    </div>`);
  // costs: what was bought, what the prints used of it, electricity
  const spent = (sp?.months || []).reduce((a, m) => a + (m.total || 0), 0), n = (sp?.months || []).reduce((a, m) => a + m.spools, 0), un = d.months.reduce((a, m) => a + (m.unpriced || 0), 0);
  const mk = ["total", "cost", ...(stPowerSum("power") != null ? ["power"] : [])], lines = sp?.lines || [], ml = lines[0]?.total || 1, perKg = (v) => WUNIT() === "oz" ? L("{0}/lb", money(v * 0.45359237)) : L("{0}/kg", money(v));
  if (!mk.includes(statPick.money)) statPick.money = "total";
  const facts = [n ? [L("Price per spool on average"), money(spent / n)] : 0, sp?.shipping ? [L("Shipping"), money(sp.shipping)] : 0, sp?.credits_used ? [L("Paid with credits"), money(sp.credits_money)] : 0,
    sp?.other ? [L("Other things"), money(sp.other)] : 0, sp?.credits_earned ? [L("Credits earned"), sp.credits_earned.toLocaleString(NUMLOC())] : 0].filter(Boolean);
  setHtml($("#stmoney"), !spent && !n && !pa.count && !lines.length && !facts.length && !(d.price_history || []).length ? `<div class="tool stcard">${blankCard("cash", L("No costs yet"), L("Record what you buy: every spool gets its price, and every print its cost."), "orders", L("Shopping"))}</div>` : `<div class="shopkpis stkpis stpicks">
      ${tile("money", "total", money(spent), esc(Lp(n, "{0} spool", "{0} spools")))}
      ${tile("money", "cost", (un ? "≥ " : "") + money(pt.cost ?? 0), un ? esc(noPrice(un)) : pt.count ? esc(L("{0} per print on average", money((pt.cost || 0) / pt.count))) : "")}
      ${stPowerSum("power") != null ? tile("money", "power", money(stPowerSum("power")), esc(fmtKwh(stPowerSum("eall")))) : ""}</div>
    ${stChartCard("money", mk)}
    <div class="ovgrid stgrid2">
      <div>${lines.length ? stCard(L("Spending per line"), stList("lines", lines.map((l) => ({ name: l.line, sub: [Lp(l.spools, "{0} spool", "{0} spools"), l.refills ? Lp(l.refills, "{0} refill", "{0} refills") : ""].filter(Boolean).map((x) => `<span class="nobr">${esc(x)}</span>`).join(" · "), val: money(l.total), val2: esc(perKg(l.per_kg)), pct: 100 * l.total / ml }))), { sub: esc(rangeName()) }) : ""}</div>
      <div>${facts.length ? stCard(L("In detail"), `<ul class="strows stfacts">${facts.map(([t, v]) => `<li><span class="grow">${esc(t)}</span><b>${v}</b></li>`).join("")}</ul><p class="sub">${L("From the price paid per spool (settings of the page Shopping, or filled in from a recorded order).")}${sp.unpriced ? " " + esc(Lp(sp.unpriced, "{0} spool has no price yet.", "{0} spools have no price yet.")) : ""}</p>`) : ""}
      ${(d.price_history || []).length ? stCard(`<span>${withI(esc(L("Price history")), ihelp(L("Paid per spool, by delivery day.")))}</span><select id="phline" aria-label="${esc(L("Line"))}">${d.price_history.map((h, i) => `<option value="${i}" ${i === phSel ? "selected" : ""}>${esc(h.line)}</option>`).join("")}</select>`, `<div id="phchart"></div>`, { id: "pricehist" }) : ""}</div>
    </div>`);
  drawPowerStats(tile);
  bindStat("usage"); bindStat("money"); bindStat("power");
  if ($("#phline")) { $("#phline").onchange = () => { phSel = +$("#phline").value; drawPriceChart(); }; drawPriceChart(); }
  bindOrdOv($("#stoverview")); medalCardPic();
  applyStatTab();
}
const pctFloor = (v, tot) => `${Math.floor(100 * v / (tot || 1))}\u00a0%`;
// overview charts: the stock by material and by color as rings, how the spools stand, how long the filament lasts
// a ring of parts [{v, col, tip}] with a small gap between them (none in a ring of many thin parts); "" when empty
function ringSvg(parts, size = 172, w = 24, gap = 2, edge = false) {
  const tot = parts.reduce((a, p) => a + p.v, 0); if (!tot) return "";
  const r = (size - w) / 2, c = size / 2, C = 2 * Math.PI * r;
  let at = 0;
  const segs = parts.map((p) => {
    const len = C * p.v / tot, g = parts.length > 1 ? Math.min(gap, len / 3) : 0;
    const seg = `<circle r="${r.toFixed(1)}" cx="${c}" cy="${c}" fill="none" stroke="${p.col}" stroke-width="${w}" stroke-dasharray="${Math.max(.01, len - g).toFixed(2)} ${C.toFixed(2)}" stroke-dashoffset="${(-at).toFixed(2)}"><title>${esc(p.tip)}</title></circle>`;
    at += len; return seg;
  }).join("");
  // edge: a fine line inside and outside, so white parts stand out on a light card and black ones on a dark card
  const rim = edge ? [r - w / 2, r + w / 2].map((x) => `<circle class="ringedge" r="${x.toFixed(1)}" cx="${c}" cy="${c}" fill="none"/>`).join("") : "";
  return `<svg class="ring" viewBox="0 0 ${size} ${size}" aria-hidden="true"><circle class="ringtrack" r="${r.toFixed(1)}" cx="${c}" cy="${c}" fill="none" stroke-width="${w}"/><g transform="rotate(-90 ${c} ${c})">${segs}</g>${rim}</svg>`;
}
// each material keeps its color (series 1–7, checked for color vision deficiency); more than six parts: the smallest
// go together as "Other materials" in grey
const MAT_SLOT = [["PLA", 1], ["PETG", 2], ["TPU", 3], ["ABS", 4], ["ASA", 5], ["PA", 6], ["PC", 7]];
function matParts(mats) {
  const taken = new Set(), slot = (m) => {
    const k = String(m).toUpperCase(), hit = MAT_SLOT.find(([p]) => k === p || k.startsWith(p));
    let n = hit && !taken.has(hit[1]) ? hit[1] : [1, 2, 3, 4, 5, 6, 7].find((x) => !taken.has(x) && !MAT_SLOT.some(([p, i]) => i === x && mats.some((o) => String(o.material).toUpperCase().startsWith(p))));
    if (!n) n = [1, 2, 3, 4, 5, 6, 7].find((x) => !taken.has(x));
    taken.add(n); return n;
  };
  const keep = mats.length > 6 ? mats.slice(0, 5) : mats, rest = mats.slice(keep.length);
  const parts = keep.map((m) => ({ ...m, col: `var(--s${slot(m.material)})` }));
  if (rest.length) parts.push({ material: L("Other materials"), names: rest.map((m) => m.material).join(", "), col: "var(--s0)",
    grams: rest.reduce((a, m) => a + m.grams, 0), m: rest.reduce((a, m) => a + (m.m || 0), 0), spools: rest.reduce((a, m) => a + m.spools, 0) });
  return parts;
}
const pctOf = (v, tot) => { const x = 100 * v / (tot || 1); return (x > 0 && x < 1 ? "<1" : Math.round(x)) + " %"; };
function ovCards(d) {
  const st = d.stock; if (!st.spools) return `<div class="tool stcard">${blankCard("shelf", L("No spools in stock."), L("Materials, colors and how long your filament lasts appear here with your spools."), "storage", L("To the storage"))}</div>`;
  // material
  const mp = matParts(st.materials), tot = st.grams;
  const mat = stCard(L("Stock by material"), `<div class="stseg" aria-hidden="true">${mp.filter((m) => m.grams > 0).map((m) => `<i style="flex:${m.grams} 1 0;background:${m.col}" title="${esc(`${m.material}${COLON}${gkg(m.grams)}`)}"></i>`).join("")}</div>
    <ul class="strows stmats">${mp.map((m) => `<li><i class="stdot" style="background:${m.col}"></i><span class="grow"><span class="stname">${esc(m.material)}</span><span class="sub">${esc(m.names || Lp(m.spools, "{0} spool", "{0} spools"))}</span></span><span class="stval"><b>${gkgLen(m.grams, m.m)}</b><span class="sub">${pctOf(m.grams, tot)}</span></span></li>`).join("")}</ul>`, { cls: "ovcard", sub: gkg(tot) });
  // colors: every spool a slice in its own color, by hue (white, grey and black at the end), sized by what is left
  const cs = (st.colors || []).filter((c) => /^#?[0-9a-f]{6}/i.test(c.hex || "")).map((c) => ({ ...c, hex: "#" + String(c.hex).replace("#", "").slice(0, 6) }))
    .sort((a, b) => !!colsOf(a).length - !!colsOf(b).length || hueKey(a.hex) - hueKey(b.hex));      // several colors: last, a family of their own
  const fams = {}, colKey = (c) => c.pid ?? (colsOf(c).join() || c.hex).toLowerCase();      // as the page Colors counts them
  for (const c of cs) { const f = colsOf(c).length ? "multi" : tidyFam(tidyHue(c.hex, c.name_en || "")); (fams[f] = fams[f] || { f, n: 0, hex: c.hex, colors: c.colors, g: 0 }).n++; fams[f].g += c.g || 0; }
  const famList = Object.values(fams).sort((a, b) => b.n - a.n || famName(a.f).localeCompare(famName(b.f))), distinct = new Set(cs.map(colKey)).size;
  // STA-13: at most 7 rows; beyond that the smallest families are one row, so the legend still adds up to 100 %
  const famRest = famList.length > 7 ? famList.slice(6) : [];
  const famLegend = [...famList.slice(0, famRest.length ? 6 : 7).map((f) => ({ bg: FAM_DOT[f.f] ? `background:${FAM_DOT[f.f]}` : swBg(f), name: famName(f.f), n: f.n })),
    ...(famRest.length ? [{ bg: "background:var(--s0)", name: L("Other colors"), title: famRest.map((f) => famName(f.f)).join(", "), n: famRest.reduce((a, f) => a + f.n, 0) }] : [])];
  // spools of the very same color are one slice (no stripes of gaps through a run of black)
  const runs = [];
  for (const c of cs) {
    const r = runs[runs.length - 1], g = Math.max(c.g || 0, 60), nm = cname(c) || c.hex;
    if (r && r.key === colKey(c)) { r.v += g; r.n++; if (!r.names.includes(nm)) r.names.push(nm); } else runs.push({ key: colKey(c), hex: c.hex, v: g, n: 1, names: [nm] });
  }
  const col = `<div class="tool stcard ovcard"><h3>${L("Colors in stock")}</h3><div class="ringrow"><div class="ringbox">${ringSvg(runs.map((r) =>
      ({ v: r.v, col: r.hex, tip: `${r.names.slice(0, 3).join(", ")}${r.names.length > 3 ? " …" : ""} · ${Lp(r.n, "{0} spool", "{0} spools")}` })), 172, 24, 0, true)}
      <div class="ringmid"><b>${distinct}</b><span>${L("Colors")}</span></div></div>
    <ul class="ringlegend fams">${famLegend.map((f) => `<li><i style="${f.bg}"></i><span class="grow"${f.title ? ` title="${esc(f.title)}"` : ""}>${esc(f.name)}</span><b>${f.n}</b><span class="sub">${pctOf(f.n, cs.length)}</span></li>`).join("")}</ul></div></div>`;
  // how the spools stand: a row per state against all spools
  const s = st.state || {}, rows = [[L("In storage"), s.stored], [L("In the AMS"), s.in_ams], ...(s.out ? [[L("Taken out"), s.out]] : []), [L("Opened"), s.opened], [L("Refills"), s.refill]];
  const stt = `<div class="tool stcard ovcard"><h3>${L("Your spools")} <span class="sub">${esc(Lp(st.spools, "{0} spool", "{0} spools"))}</span></h3>
    <ul class="meters">${rows.map(([t, n]) => `<li><span>${esc(t)}</span><span class="mb"><i style="width:${(100 * (n || 0) / st.spools).toFixed(1)}%"></i></span><b>${n || 0}</b><span class="sub">${pctOf(n || 0, st.spools)}</span></li>`).join("")}</ul></div>`;
  // how long it lasts, with the usage of the last months
  const r = st.reach_months, last = st.months6 || (d.months || []).slice(-6), yrs = r == null ? "" : (r / 12).toFixed(1).replace(".", DEC());
  // STA-15: prints recorded, but too little in the last 90 days for an estimate
  const reach = r == null ? `<p class="sub">${(d.prints_all?.count || 0) > 0 ? esc(L("Too little usage in the last 90 days for an estimate (less than {0}).", gkg(50))) : L("Shows up once prints are recorded.")}</p>`
    : `<div class="reachbig">${esc(r >= 24 ? L("about {0} years", yrs) : Lp(Math.max(1, Math.round(r)), "about {0} month", "about {0} months"))}</div>
      <p class="sub">${esc(L("{0} per month on average, from the prints of the last 90 days.", gkg(st.per_month)))}</p>${last.some((m) => m.grams) ? stChart(last, "grams", { pick: false, all: true }) : ""}`;
  const rch = `<div class="tool stcard ovcard"><h3>${L("How long your filament lasts")}</h3>${reach}</div>`;
  return `<div class="ovgrid stgrid2"><div>${mat}${stt}</div><div>${col}${rch}</div></div>`;
}
// #87: running orders in the statistics overview: spools on the way and one row per order (tap = open it)
function ordGroups() {
  const gs = [];
  for (const p of (insights?.shopping?.noted || []).filter((x) => x.state === "ordered")) {
    const g = gs.find((x) => x.id === (p.order || "")); if (g) g.items.push(p); else gs.push({ id: p.order || "", items: [p] });
  }
  return gs.sort((a, b) => a.id.localeCompare(b.id));
}
function bindOrdOv(root) {
  root.querySelectorAll("[data-goord]").forEach((b) => (b.onclick = () => {
    const id = b.dataset.goord; if (!ordOpenIds.includes(id)) { ordOpenIds = [...ordOpenIds.filter((x) => x !== "!" + id), id]; setPref("ordOpenIds", JSON.stringify(ordOpenIds)); }
    drawInsights(); shopGo("orders");
  }));
}
function ordOverview() {
  const gs = ordGroups(), goods = insights?.shopping?.goods_orders || []; if (!gs.length && !goods.length) return "";
  // BES-8: the value of the spools still on the way (price paid per spool), not the total of the whole order
  const openVal = (g) => g.items.every((x) => x.price != null) ? g.items.reduce((a, x) => a + (x.qty || 1) * x.price, 0) : null;
  const row = (g) => { const p = g.items[0], k = g.items.reduce((a, x) => a + (x.qty || 1), 0), sh = g.items.filter((x) => x.parcel).reduce((a, x) => a + (x.qty || 1), 0);
    const m = /(\d{4})(\d\d)(\d\d)/.exec(g.id), d = p.order_date ? dateShort(p.order_date) : m ? dateShort(`${m[1]}-${m[2]}-${m[3]}`) : "";
    const t = p.order_date ? L("Order of {0}", d) : d ? L("Marked as ordered on {0}", d) : L("Marked as ordered");
    return `<li role="button" tabindex="0" data-goord="${esc(g.id)}"><span class="ordsw">${g.items.slice(0, 8).map((x) => sw(x)).join("")}</span><span class="grow"><b>${esc(t)}</b>
      <span class="sub">${esc(Lp(k, "{0} spool", "{0} spools"))}${openVal(g) != null ? " · " + money(openVal(g)) : ""} · ${sh ? esc(sh >= k ? L("all shipped") : L("{0} shipped", sh)) : esc(L("not shipped yet"))}</span></span><span class="chev">›</span></li>`; };
  const n = gs.reduce((a, g) => a + g.items.reduce((b, x) => b + (x.qty || 1), 0), 0), val = gs.reduce((a, g) => a + (openVal(g) || 0), 0);
  const grow = (o) => { const k = goodsSum(goodsOf(o)), way = k - goodsSum(goodsLeft(o));
    return `<li role="button" tabindex="0" data-goord="${esc(o.id)}"><span class="ordsw"><span class="gico" aria-hidden="true">${icon("box")}</span></span><span class="grow"><b>${esc(L("Order of {0}", dateShort(o.date)))}</b>
      <span class="sub">${esc([o.kind === "shop" ? o.shop : "", Lp(k, "{0} item", "{0} items"), o.total != null ? money(o.total) : "", way >= k ? L("all shipped") : way ? L("{0} shipped", way) : L("not shipped yet")].filter(Boolean).join(" · "))}</span></span><span class="chev">›</span></li>`; };
  const head = n ? Lp(n, "{0} spool on the way", "{0} spools on the way") + (val ? " · " + money(val) : "") + (goods.length ? " · " + Lp(goods.length, "{0} more order", "{0} more orders") : "")
    : Lp(goods.length, "{0} order on the way", "{0} orders on the way");
  return `<div class="tool stcard ordtool"><h3>${L("Running orders")} <span class="sub">${esc(head)}</span></h3><ul class="shop ordov">${gs.map(row).join("")}${goods.map(grow).join("")}</ul></div>`;
}
// #86: time range of the statistics (not for the overview, which shows the stock now); remembered on this device
let statRange = (() => { try { return JSON.parse(pref("statRange", "") || "null") || { p: "12m" }; } catch (e) { return { p: "12m" }; } })();
function rangeQuery() {
  const now = new Date(), r = statRange;
  const from = r.p === "month" ? isoDay(new Date(now.getFullYear(), now.getMonth(), 1))
    : r.p === "3m" ? isoDay(new Date(now.getFullYear(), now.getMonth() - 2, 1))
    : r.p === "year" ? `${now.getFullYear()}-01-01` : r.p === "all" ? "2000-01-01" : r.p === "custom" ? r.from || "" : "";
  const to = r.p === "custom" ? r.to || "" : "";
  return from || to ? `?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}` : "";
}
// the same period for the list a number leads to, null: all of them
function statSpan() {
  if (statRange.p === "all") return null;
  const now = new Date(), q = new URLSearchParams(rangeQuery());
  return { from: q.get("from") || (rangeQuery() ? "" : isoDay(new Date(now.getFullYear(), now.getMonth() - 11, 1))), to: q.get("to") || "", name: rangeName() };
}
function drawRange() {
  const el = $("#statrange"); if (!el) return;
  // 1.1: a glass segmented control with short labels (the long one as tooltip); the drop glides to the chosen range.
  // The buttons stay (a redraw would end the glide), only the date row is drawn again
  const opts = [["month", L("Month"), L("This month")], ["3m", L("3 mo."), L("3 months")], ["12m", L("12 mo."), L("12 months")], ["year", L("Year"), L("This year")], ["all", L("All"), L("All")], ["custom", icon("calendar"), L("Period…")]];
  const r = statRange, today = isoDay(new Date());
  if (!el.querySelector(".rangeseg")) {
    setHtml(el, `<div class="rangeseg" role="radiogroup" aria-label="${esc(L("Period"))}">${opts.map(([k, t, full]) => `<button role="radio" data-rg="${k}" title="${esc(full)}"${k === "custom" ? ` aria-label="${esc(full)}"` : ""}>${k === "custom" ? t : esc(t)}</button>`).join("")}</div><div class="rangecustom" hidden></div>`);
    el.querySelectorAll("[data-rg]").forEach((b) => (b.onclick = () => {
      statRange = { ...statRange, p: b.dataset.rg };
      if (b.dataset.rg === "custom" && !statRange.from) { const d = new Date(), m = d.getMonth(); d.setMonth(m - 1); if (d.getMonth() === m) d.setDate(0); statRange.from = isoDay(d); statRange.to = isoDay(new Date()); }
      setPref("statRange", JSON.stringify(statRange)); drawRange(); loadStatsView();
    }));
  }
  el.querySelectorAll("[data-rg]").forEach((b) => { b.classList.toggle("on", r.p === b.dataset.rg); b.setAttribute("aria-checked", r.p === b.dataset.rg); });
  const cu = el.querySelector(".rangecustom");
  cu.hidden = r.p !== "custom";
  setHtml(cu, r.p === "custom" ? `<label>${L("from")} ${dayIn(`id="rgfrom" max="${today}"`, r.from || "")}</label>
      <label>${L("to")} ${dayIn(`id="rgto" max="${today}"`, r.to || today)}</label><button class="small primary" id="rgok">${L("Apply")}</button>` : "");
  if ($("#rgok")) $("#rgok").onclick = () => { statRange = { p: "custom", from: $("#rgfrom").value, to: $("#rgto").value }; setPref("statRange", JSON.stringify(statRange)); loadStatsView(); };
}
// #82: statistics in tabs (remembered on this device)
let statTab = pref("statTab", "overview");
if (!["overview", "usage", "money", "power"].includes(statTab)) statTab = "overview";      // "stock", "prints" before 1.4
function applyStatTab() {
  document.querySelectorAll("#stattabs [data-st]").forEach((b) => { b.classList.toggle("on", b.dataset.st === statTab); b.setAttribute("aria-selected", b.dataset.st === statTab); });
  document.querySelectorAll("#statsbox > [data-sv]").forEach((el) => (el.hidden = el.dataset.sv !== statTab));
  if ($("#statbar")) $("#statbar").hidden = statTab === "overview";
  if ($("#statrange .rangeseg")) placeSegKnob($("#statrange .rangeseg"));      // it could not be measured while hidden
  if (statTab === "money" && $("#phchart") && Math.abs($("#phchart").clientWidth - phW) > 8) drawPriceChart();
}
function setStatTab(t) {
  if (t === statTab) return;
  statTab = t; setPref("statTab", t); applyStatTab(); window.scrollTo(0, 0); fadeView($(`#statsbox > [data-sv="${t}"]`));
}
document.querySelectorAll("#stattabs [data-st]").forEach((b) => (b.onclick = () => b.dataset.st === "prints" ? openPrints("log") : setStatTab(b.dataset.st)));
applyStatTab();
// price history of one line: spools and refills as two soft curves through the delivery prices, the line price dashed.
// Above the chart stand the latest prices, or those of the delivery you point at or tap
let phSel = 0, phW = 0, phT;
addEventListener("resize", () => { clearTimeout(phT); phT = setTimeout(() => { const w = $("#phchart")?.clientWidth; if (w && Math.abs(w - phW) > 8) drawPriceChart(); }, 150); });
