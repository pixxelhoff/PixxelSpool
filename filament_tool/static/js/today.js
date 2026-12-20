// Today: hints and returns
// beta.2: "Today" bar on top of the storage: what needs doing, each chip leads there
// #173: hints of the "Today" bar, each can be switched off in Options › Appearance (the last ones are off by default)
const SEP = " · ";
const TODAY_HINTS = [["prints", "Prints today", true], ["used", "Filament used today", true], ["humid", "Humidity too high (storage, AMS)", true],
  ["gone", "Spools empty according to the AMS", true], ["returns", "Spools to put back", true], ["low", "Colors almost used up", true],
  ["dry", "Spools to dry", true], ["list", "Shopping list", true], ["orders", "Spools on the way", true], ["reader", "Reader battery low", true],
  ["rupdate", "Reader firmware update available", true],
  ["running", "Print running", false], ["fit", "Filament does not suit the nozzle or the printer", false], ["hms", "Printer messages", false],
  ["bulk", "Volume discount: spools to the next step", false], ["idle", "Spools unused for half a year", false],
  ["air", "Room air: CO₂ or fine dust too high", true], ["room", "Room air: current values", false]];
const todayOn = (id) => (SET().today || {})[id] ?? TODAY_HINTS.find((h) => h[0] === id)?.[2] ?? true;
// in Options the hints are grouped by what they are about, each with a switch
const TODAY_GROUPS = [["Prints and printers", ["prints", "used", "running", "hms", "fit"]], ["Storage", ["humid", "gone", "returns", "dry", "idle"]],
  ["Shopping", ["low", "list", "orders", "bulk"]], ["Reader", ["reader", "rupdate"]], ["Room air", ["air", "room"]]];
const unprefix = (t, g) => (t.startsWith(g + ": ") ? t.slice(g.length + 2).replace(/^./, (c) => c.toUpperCase()) : t);   // "Room air: …" under "Room air"
function drawTodayOpts() {
  const box = $("#todayopts"); if (!box) return;
  const lab = Object.fromEntries(TODAY_HINTS.map(([id, label]) => [id, label]));
  const left = TODAY_HINTS.map((h) => h[0]).filter((id) => !TODAY_GROUPS.some((g) => g[1].includes(id)));   // a new hint without a group
  const groups = left.length ? [...TODAY_GROUPS, ["More", left]] : TODAY_GROUPS;
  box.innerHTML = groups.map(([g, ids]) => `<div class="tdygrp"><h4>${esc(L(g))}</h4>${ids.map((id) =>
    `<label class="tgl tdyrow"><span>${esc(unprefix(L(lab[id]), L(g)))}</span><input type="checkbox" role="switch" data-tdy="${id}" ${todayOn(id) ? "checked" : ""}><span class="tglui" aria-hidden="true"></span></label>`).join("")}</div>`).join("");
  box.querySelectorAll("[data-tdy]").forEach((c) => (c.onchange = () => saveSettings({ today: { ...(SET().today || {}), [c.dataset.tdy]: c.checked } }).then(() => { drawToday(); drawClimWarn(); })));
}
const TODAY_ICO = { print: "printer", warn: "alert", air: "drop", low: "spool", undo: "refresh", dry: "heat", cart: "list", truck: "truck", upd: "download" };
function drawToday() {
  const el = $("#today"); if (!el || !overview) return;
  const all = allSpools(), ret = all.filter((sp) => sp.needs_return && !usedUp(sp)).length, gone = all.filter(usedUp).length;
  const ord = insights?.shopping ? (insights.shopping.noted || []).filter((p) => p.state === "ordered").reduce((n, p) => n + Math.max(0, p.qty || 0), 0) : 0;
  const sh = insights?.shopping, low = sh ? sh.low.length + (sh.below_min || []).length : 0;
  const list = sh ? (sh.noted || []).filter((p) => p.state !== "ordered").length + (sh.below_min || []).length : 0, dry = insights?.drying?.length || 0;
  const pt = overview.prints_today || 0, ut = overview.used_today || {};
  const usedTxt = [gText(ut.grams || 0), ut.cost != null ? money(ut.cost) : ""].filter(Boolean).join(SEP);
  const on = todayOn;
  // #173: humidity too high in a storage or an AMS
  const cl = overview?.ha?.climate || {};
  const humid = on("humid") ? [
    ...CABS().filter((c) => cl[c.key]?.hum != null && cl[c.key].hum >= cl[c.key].max_hum)
      .map((c) => [`humid:${c.key}`, "warn", esc(L("{0}: {1} % humidity", cabTitle(c.key), fmt1(cl[c.key].hum)))]),
    ...[...new Set((overview.ams || []).filter((t) => !isExt(t) && t.humidity != null).map(unitOf))].map((u) => {
      const ts = (overview.ams || []).filter((t) => !isExt(t) && unitOf(t) === u), h = ts.find((t) => t.humidity != null)?.humidity;
      return h != null && h > amsHumLimit(ts) ? ["humid:ams", "warn", L("{0}: {1} % humidity", tr(u), Math.round(h))] : null;
    })].filter(Boolean) : [];
  const jobs = on("running") ? (overview.jobs || []).filter((j) => j.active) : [];
  const fit = on("fit") ? (overview.ams || []).filter((t) => t.fit?.length && !isEmptyTray(t)).length : 0;
  const msgs = on("hms") ? (printerData?.printers || []).reduce((n, p) => n + (p.messages?.length || 0), 0) : 0;
  const bulk = on("bulk") ? bulkHint((sh?.noted || []).filter((p) => p.state !== "ordered")).replace(/<[^>]+>/g, "") : "";
  const idle = on("idle") ? overview.idle_spools || 0 : 0;
  const room = overview?.ha?.room || {}, rbad = roomBad(room);
  const chips = [
    // prints and filament used today share one chip ("2 prints today · 114 g · 1,20 €")
    (on("prints") && pt || on("used") && ut.grams > 0) && ["prints", "print", [
      on("prints") && pt ? Lp(pt, "{0} print today", "{0} prints today") : "",
      on("used") && ut.grams > 0 ? (on("prints") && pt ? usedTxt : L("{0} today", usedTxt)) : ""].filter(Boolean).join(SEP)],
    ...humid,
    on("air") && rbad.length && ["room", "warn", esc(L("{0} – air the room", roomText(room, rbad)))],
    on("room") && !(on("air") && rbad.length) && Object.keys(room).length > 2 && ["room", "air", esc(L("Room: {0}", roomText(room)))],
    ...jobs.map((j) => ["printer", "print", j.remaining_min != null ? L("Print running · {0} left", fmtMin(j.remaining_min)) : L("Print running")]),
    fit && ["printer", "warn", Lp(fit, "{0} spool does not suit the nozzle or the printer", "{0} spools do not suit the nozzle or the printer")],
    msgs && ["printer", "warn", Lp(msgs, "{0} printer message", "{0} printer messages")],
    on("gone") && gone && ["gone", "low", Lp(gone, "{0} spool is empty according to the AMS", "{0} spools are empty according to the AMS")],
    on("returns") && ret && ["returns", "undo", Lp(ret, "{0} spool to put back", "{0} spools to put back")],
    on("low") && low && ["shop", "low", Lp(low, "{0} color almost used up", "{0} colors almost used up")],
    on("dry") && dry && ["dry", "dry", Lp(dry, "{0} spool to dry", "{0} spools to dry")],
    on("list") && list && ["shop", "cart", Lp(list, "{0} item on the shopping list", "{0} items on the shopping list")],
    bulk && ["shop", "cart", bulk],
    on("orders") && ord && ["orders", "truck", Lp(ord, "{0} spool on the way", "{0} spools on the way")],
    idle && ["idle", "low", Lp(idle, "{0} spool unused for half a year", "{0} spools unused for half a year")],
    ...(on("reader") ? overview.wreaders?.low || [] : []).map((w) => ["wreader", "low", esc(L("Reader battery low: {0} ({1} %)", w.name, w.battery))]),
    on("rupdate") && overview.wreaders?.fw_update?.length && ["wreader", "upd", overview.wreaders.fw_update.length === 1
      ? esc(L("Reader update available: {0}", overview.wreaders.fw_update[0]))
      : Lp(overview.wreaders.fw_update.length, "{0} reader update available", "{0} reader updates available")],
  ].filter(Boolean);
  el.innerHTML = chips.length ? `<b>${L("Today")}</b>` + chips.map(([go, ic, t]) => `<button class="tchip t-${ic}" data-today="${go}">${icon(TODAY_ICO[ic])}<span>${t}</span></button>`).join("") : "";
  el.hidden = !chips.length;
}
$("#today").addEventListener("click", (e) => {
  const b = e.target.closest("[data-today]"); if (!b) return;
  const go = b.dataset.today;
  if (go === "prints") openPrints("log");
  if (go === "returns") { const sp = allSpools().filter((x) => x.needs_return && !usedUp(x)); if (sp.length === 1) api(`api/spools/${sp[0].id}`).then(showSpool); else showReturns(); }
  if (go.startsWith("humid:")) { const k = go.slice(6);
    if (k === "ams") {
      if (!amsInPrinter() || $("#ams").getClientRects().length) { amsOpen = true; drawAms(); $("#ams")?.scrollIntoView({ behavior: "smooth", block: "start" }); }
      else if (!$("#printer").getClientRects().length) { pPageShut = false; showView("printerview"); }
      else $("#printer").scrollIntoView({ behavior: "smooth", block: "start" }); }
    else { cabClosed.delete(k); drawStorage(); document.getElementById(`cab-${k}`)?.scrollIntoView({ behavior: "smooth", block: "start" }); } }
  if (go === "printer") { pPageShut = false; showView("printerview"); }
  if (go === "room") loadClimate().then(openClimate);
  if (go === "idle") { cabMode = "list"; listSort = "date"; listDesc = false; drawStorage(); }
  if (go === "gone") { const sp = allSpools().filter(usedUp); if (sp.length === 1) api(`api/spools/${sp[0].id}`).then(showSpool); else showReturns(); }
  if (go === "wreader") openOpt("wreaders");
  if (go === "orders") shopGo("orders");
  if (go === "dry") { dryOpen = true; drawInsights(); $("#drynote").scrollIntoView({ behavior: "smooth", block: "center" }); }
  if (go === "shop") shopGo("list");
});
// the box is mostly in view already: it lights up, so the tap does something
function showReturns() {
  const el = $("#returns"); el.scrollIntoView({ behavior: "smooth", block: "center" });
  el.classList.remove("look"); void el.offsetWidth; el.classList.add("look"); el.onanimationend = () => el.classList.remove("look");
}
function drawReturns() {
  const all = allSpools(), gone = all.filter((sp) => usedUp(sp) && (sp.needs_return || sp.ran_out)), list = all.filter((sp) => sp.needs_return && !usedUp(sp));
  const el = $("#returns"); el.hidden = !list.length && !gone.length;
  const chip = (sp, end) => `<span class="chip" data-spool="${sp.id}">${sw(sp)}${title(sp)}${end}</span>`;
  setHtml(el, (list.length ? `<div><b>${T("returnsTitle", list.length)}</b> ${list.map((sp) => chip(sp, ` → <b>${esc(sp.slot_id ?? "–")}</b>`)).join("")}</div>` : "")
    + (gone.length ? `<div class="gonerow"><b>${esc(Lp(gone.length, "{0} spool used up:", "{0} spools used up:"))}</b> ${gone.map((sp) => chip(sp, `<button class="small" data-gone="${sp.id}">${esc(L("Empty – remove"))}</button>`)).join("")}</div>` : ""));
}
$("#returns").addEventListener("click", async (e) => {
  const b = e.target.closest("[data-gone]"); if (!b) return;
  e.stopPropagation(); b.disabled = true;
  try { await spoolAction(await api(`api/spools/${b.dataset.gone}`), "empty"); } catch (err) { toast(tr(err.message)); }
  b.disabled = false;
});
