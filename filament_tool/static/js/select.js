// Selecting several spools; history
// ------------------------------------------------------------ multi-select in the storage view
let selMode = false;
const sel = new Set();
function markSel() {
  document.querySelectorAll("#storage .sel").forEach((e) => e.classList.remove("sel"));
  document.body.classList.toggle("selecting", selMode);
  document.querySelectorAll("#storage .selbtn").forEach((b) => { b.classList.toggle("on", selMode); b.textContent = selMode ? L("Cancel") : L("Select"); });
  const bar = $("#selbar");
  if (!selMode) { fadeHide(bar); return; }
  fadeShow(bar);
  for (const id of sel) document.querySelectorAll(`#storage [data-spool="${id}"]`).forEach((e) => e.classList.add("sel"));
  const n = sel.size, h0 = bar.offsetHeight;
  bar.innerHTML = `<b>${n ? Lp(n, "{0} spool selected", "{0} spools selected") : L("Tap spools to select them")}</b>
    <span class="selacts">${n ? `<button data-bulk="price">${L("Price")}</button><button data-bulk="dried">${L("Dried")}</button>
      <button data-bulk="lock">${L("Lock slot")}</button>${CONTS().length ? `<button data-bulk="container">${L("Lies in …")}</button>` : ""}<button data-bulk="reserve">${L("To reserve")}</button><button data-bulk="empty">${L("Empty")}</button>
      <button class="danger" data-bulk="delete">${L("Delete")}</button>` : ""}
      <button data-bulk="cab">${L("Select all")}</button><button class="selbtn on">${L("Cancel")}</button></span>`;
  if (h0) keepPlace(bar, bar.offsetHeight - h0);
  bar.querySelectorAll("[data-bulk]").forEach((b) => (b.onclick = () => bulkAct(b.dataset.bulk)));
}
async function bulkAct(act) {
  if (act === "cab") {      // in the list: what the filter and the search show, like the rows tapped by hand
    const list = $("#spoollist");
    if (list?.offsetParent) list.querySelectorAll("[data-spool]").forEach((e) => sel.add(e.dataset.spool));
    else overview.slots.forEach((sl) => sl.spools.forEach((sp) => sel.add(String(sp.id))));
    return markSel();
  }
  if (act === "container") {      // several spools into a can, box or bag at once (or back to open)
    const ids = [...sel].map(Number);
    const v = await ask(L("Where do the {0} lie? Their storage slots stay the same.", Lp(ids.length, "{0} spool", "{0} spools")), { title: L("Lies in"),
      choices: [...CONTS().map((c) => ({ label: contName(c), value: c.id, ico: contIco(c) })), { label: L("Open"), value: "" }] });
    if (v === false || v === null) return;
    let done = 0;
    for (const id of ids) { try { await api(`api/spools/${id}/container`, { method: "POST", body: { container: v } }); done++; } catch (e) { toast(tr(e.message)); break; } }
    if (done) toast(`${Lp(done, "{0} spool", "{0} spools")} → ${v ? contName(CONTS().find((c) => c.id === v)) : L("Open")}`);
    sel.clear(); selMode = false; await refresh(); return markSel();
  }
  if (act === "lock") {
    const sp = overview.slots.filter((x) => x.kind === "cabinet").flatMap((x) => x.spools).filter((x) => sel.has(String(x.id)));
    if (!sp.length) return toast(L("Only spools with a slot of their own can be locked, not those in the reserve."));
    try { if (await lockDialog(sp)) { sel.clear(); selMode = false; } } catch (e) { toast(tr(e.message)); }
    return markSel();
  }
  const n = sel.size, body = { ids: [...sel].map(Number), action: act };
  if (act === "price") {
    const v = await ask(L("Price per spool for {0} (empty = remove price):", Lp(n, "{0} spool", "{0} spools")), { input: { inputmode: "decimal", money: true, suffix: CUR() }, ok: L("Save") });
    if (v === null) return;
    body.price = v.trim();
  }
  // locked slots stay kept for their color or line, the others become free
  const nLocked = act === "empty" ? overview.slots.filter((x) => x.kind === "cabinet" && x.lock && x.spools.some((sp) => sel.has(String(sp.id)))).length : 0;
  if (act === "empty" && !await askConfirm(esc(L("Mark {0} as empty? Their slots become free.", Lp(n, "{0} spool", "{0} spools")))
      + (nLocked ? " " + esc(Lp(nLocked, "{0} locked slot stays kept for its color or line.", "{0} locked slots stay kept for their color or line.")) : "")
      + emptyHint(allSpools().filter((x) => sel.has(String(x.id)) && countsEmpty(x)).length), { ok: L("Empty"), danger: true, html: true })) return;
  if (act === "delete" && !await askConfirm(L("Delete {0}? They are gone from PixxelSpool for good. For used-up spools “Empty” is the better choice, their history stays. A backup is made first.", Lp(n, "{0} spool", "{0} spools")), { ok: L("Delete"), danger: true })) return;
  try {
    const r = await api("api/spools/bulk", { method: "POST", body });
    const undo = r.undo_token ? { label: L("Undo"), run: async () => {
      try { const u = await api("api/spools/bulk/undo", { method: "POST", body: { token: r.undo_token } });
            toast(L("Undone: {0}", Lp(u.done, "{0} spool", "{0} spools")) + (u.skipped.length ? " · " + L("{0} skipped ({1})", u.skipped.length, tr(u.skipped[0].error)) : ""));
            await refresh(); markSel(); }
      catch (e) { toast(tr(e.message)); } } } : null;
    toast(L("Done: {0}", Lp(r.done, "{0} spool", "{0} spools")) + (r.skipped.length ? " · " + L("{0} skipped ({1})", r.skipped.length, tr(r.skipped[0].error)) : ""), undo);
    if (act !== "price" && act !== "dried") sel.clear();
    await refresh();
  } catch (e) { toast(tr(e.message)); }
  markSel();
}
document.addEventListener("click", (e) => { if (!e.target.closest("#storage .selbtn")) return;
  selMode = !selMode; if (!selMode) sel.clear(); pick = null; markPick(); markSel(); });
function highlight(slotId, scroll = true, spoolId = null) {
  document.querySelectorAll(".hl").forEach((e) => e.classList.remove("hl"));
  if (!slotId && spoolId == null) return;
  // #177: the slot is in a row the grid does not show right now: show both rows
  if (slotId && $("#spoollist").hidden && !document.querySelector(`[data-slot="${CSS.escape(slotId)}"]`)) {
    const c = CABS().find((x) => x.depth === 2 && overview?.slots.some((s) => s.id === slotId && s.cabinet === x.key));
    if (c && depthView(c.key) !== "both") { setPref("depth-" + c.key, "both"); drawStorage(); }
  }
  const list = !$("#spoollist").hidden;   // list view: mark the spool's row instead of the slot in the grid
  const el = list ? (spoolId != null && $("#spoollist").querySelector(`[data-spool="${spoolId}"]`)) || (slotId && $("#spoollist").querySelector(`[data-lslot="${CSS.escape(slotId)}"]`))
    : slotId && document.querySelector(`[data-slot="${CSS.escape(slotId)}"]`);
  // a tile already in view stays where it is (tapping one did not move the page each time); the sheet on a phone covers the
  // lower half, there it is always brought to the middle
  const inView = (r) => r.top >= (parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--headh")) || 64) && r.bottom <= innerHeight - 8;
  if (el) { el.classList.add("hl"); if (scroll && view === "storage" && (sheetMode($("#panel")) || !inView(el.getBoundingClientRect()))) el.scrollIntoView({ behavior: "smooth", block: "center" }); }
  // shelves hold several spools: mark the spool itself, not only the shelf
  if (!list && spoolId != null) $("#overflow").querySelector(`.chip[data-spool="${spoolId}"]`)?.classList.add("hl");
}
function markPick() {
  document.querySelectorAll(".target, .swaptarget").forEach((e) => e.classList.remove("target", "swaptarget"));   // #136: the orange swap marks too
  if (!pick) fadeHide($("#pickhint")); else fadeShow($("#pickhint"));
  document.body.classList.toggle("picking", !!pick);   // phones: the spool card steps aside so the slots can be tapped
  if (cabMode === "list" && $("#spoollist").hidden === !pick) return drawStorage();   // grid while picking a slot, list again after
  if (!pick) return;
  $("#pickhint").innerHTML = `<b>${esc(pick.label)}</b><button id="pickcancel">${T("cancel")}</button>`;
  $("#pickcancel").onclick = () => { pick = null; markPick(); };
  document.querySelectorAll(".slot.free, .shelf").forEach((e) => e.classList.add("target"));
  // moving a spool: occupied rod slots can be picked too, to swap the two spools
  if (pick.swapFor) document.querySelectorAll("#cabs .slot:not(.free)").forEach((e) => { if (e.dataset.slot !== pick.swapFor.slot_id) e.classList.add("target", "swaptarget"); });
}
// history actions are stored as codes; these are their (English source) texts for the interface
const ACTION_LABEL = { stored: "stored", taken_out: "taken out", put_back: "put back", empty: "empty", moved: "moved",
  swapped: "swapped", to_reserve: "to reserve", to_live: "to live stock", to_ams: "into AMS", from_ams: "out of AMS", linked: "linked",
  assigned: "assignment", dried: "dried", weighed: "weighed", ams_value: "AMS reading counts again", ran_out: "ran out", deleted: "deleted", tag_released: "Tag removed",
  refill_on: "Refill on", refill_off: "Refill off", reset: "reset", import: "import", opened: "opened", container: "Lies in", dryer: "Dryer" };
// history: one card per entry with the spool's color, what happened (colored tag) and where, grouped by day
const ACTION_KIND = { stored: "in", put_back: "in", to_live: "in", import: "in", taken_out: "out", to_ams: "ams", from_ams: "ams",
  empty: "bad", ran_out: "bad", deleted: "bad", reset: "bad", tag_released: "bad", moved: "move", swapped: "move", to_reserve: "move", assigned: "move",
  weighed: "info", ams_value: "info", dried: "info", linked: "info", refill_on: "info", refill_off: "info", opened: "out", container: "info", dryer: "info" };
// STA-9/OPT-6: what an entry says, in the user's language (the server writes internal words: hand, None, can, stopped)
const logLabel = (e) => L(e.action === "container" && e.detail === "open" ? "Lies open" : ACTION_LABEL[e.action] || e.action);
function logDetail(e) {
  const d = e.detail || "";
  if (e.action === "container") return d === "open" ? "" : ["can", "box", "vacuum"].includes(d) ? contKind(d) : d;
  if (e.action === "dryer") return d === "stopped" ? L("taken out") : d;
  return d ? tr(d).replace(/\s*->\s*/g, " → ").replace(/(^|→ )(None|hand)(?= →|$)/g, (m, a) => a + L("in the hand")) : "";
}
const ACTION_ICO = { in: '<path d="M12 4v11"/><path d="m7 10 5 5 5-5"/><path d="M5 20h14"/>', out: '<path d="M12 15V4"/><path d="m7 9 5-5 5 5"/><path d="M5 20h14"/>',
  ams: '<rect x="4" y="5" width="16" height="14" rx="2"/><path d="M9 5v14M15 5v14"/>', bad: '<path d="M5 7h14"/><path d="M9 7V5h6v2"/><path d="M7 7l1 12h8l1-12"/>',
  move: '<path d="M5 9h13"/><path d="m15 5 4 4-4 4"/><path d="M19 15H6"/><path d="m9 19-4-4 4-4"/>', info: '<circle cx="12" cy="12" r="8"/><path d="M12 11v5"/><path d="M12 8h.01"/>' };
function logDay(ts) {
  const d = new Date(ts.replace(" ", "T")), t = new Date(); t.setHours(0, 0, 0, 0);
  const days = Math.round((t - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 864e5);
  return days === 0 ? L("Today") : days === 1 ? L("Yesterday") : d.toLocaleDateString(LOCALE, { weekday: "short" }) + " " + fmtDayShort(d);
}
// a big rearrangement (tidying up, sorting): at least this many moves, each within 3 minutes of the next, are one entry
const LOG_BATCH = 5, LOG_MOVES = new Set(["moved", "swapped", "to_reserve", "to_live"]);
let logBatches = [];
async function drawLog() {
  const all = await api("api/events/recent"), items = [], at = (e) => new Date(e.ts.replace(" ", "T")).getTime();
  for (let i = 0; i < all.length;) {
    let j = i;
    if (LOG_MOVES.has(all[i].action)) while (j + 1 < all.length && LOG_MOVES.has(all[j + 1].action) && at(all[j]) - at(all[j + 1]) <= 180000) j++;
    if (j - i + 1 >= LOG_BATCH) { items.push({ batch: all.slice(i, j + 1), ts: all[i].ts }); i = j + 1; } else items.push(all[i++]);
  }
  const ev = items.slice(0, +(SET().log_rows ?? 5) || 5);
  logBatches = ev.filter((e) => e.batch).map((e) => e.batch);
  // one card per day; a row is one line (wraps on a phone), a wide screen shows several columns
  const days = [];
  ev.forEach((e) => { const d = logDay(e.ts); if (days.at(-1)?.d !== d) days.push({ d, ev: [] }); days.at(-1).ev.push(e); });
  const row = (e) => {
    if (e.batch) {      // the rearrangement: how many moved, from when to when; a tap lists them
      const b = e.batch, t0 = fmtTime(new Date(b.at(-1).ts.replace(" ", "T"))), t1 = fmtTime(new Date(b[0].ts.replace(" ", "T")));
      return `<li class="logrow logbatch" data-logbatch="${logBatches.indexOf(b)}"><span class="logsw logico k-move"><svg viewBox="0 0 24 24" aria-hidden="true">${ACTION_ICO.move}</svg></span>
        <span class="logtxt"><span class="logname">${esc(L("Storage rearranged"))}</span><span class="logsub"><span class="logact k-move">${esc(Lp(new Set(b.map((x) => x.spool_id)).size, "{0} spool moved", "{0} spools moved"))}</span></span></span>
        <time class="logtime">${esc(t0 === t1 ? t1 : `${t0}–${t1}`)}</time></li>`;
    }
    const kind = ACTION_KIND[e.action] || "info";
    const detail = logDetail(e);
    const name = e.color_name ? `${esc(e.line)} ${esc(cname(e))}` : esc(detail || "–");
    const dot = e.color_name ? sw(e, "logsw") : `<span class="logsw logico k-${kind}"><svg viewBox="0 0 24 24" aria-hidden="true">${ACTION_ICO[kind]}</svg></span>`;
    return `<li class="logrow"${e.spool_id && e.color_name ? ` data-logspool="${e.spool_id}"` : ""}>${dot}<span class="logtxt"><span class="logname">${name}</span>
      <span class="logsub"><span class="logact k-${kind}">${esc(logLabel(e))}</span>${e.color_name && detail ? `<span class="logdet">${esc(detail)}</span>` : ""}</span></span>
      <time class="logtime">${esc(fmtTime(new Date(e.ts.replace(" ", "T"))))}</time></li>`;
  };
  $("#log").innerHTML = days.map((g) => `<li class="logday">${esc(g.d)}</li><li class="loggrp"><ul>${g.ev.map(row).join("")}</ul></li>`).join("")
    || `<li class="logday">${esc(L("no data yet"))}</li>`;
  $("#log").querySelectorAll("[data-logspool]").forEach((li) => (li.onclick = async () => {
    try { showSpool(await api(`api/spools/${li.dataset.logspool}`)); } catch (err) { toast(err.message); }
  }));
  $("#log").querySelectorAll("[data-logbatch]").forEach((li) => (li.onclick = () => logBatchShow(logBatches[+li.dataset.logbatch])));
}
// the moves of a rearrangement in the order they were made; a tap on one shows its spool
async function logBatchShow(b) {
  if (!b) return;
  const list = [...b].reverse();
  const html = `<ul class="logbatchlist">${list.map((e) => `<li${e.spool_id && e.color_name ? ` data-lbspool="${e.spool_id}"` : ""}>${e.color_name ? sw(e) : ""}<span class="grow"><span><b>${esc(e.line || "")}</b> ${esc(e.color_name ? cname(e) : "")}</span>
    <span class="sub">${esc(logLabel(e))}${logDetail(e) ? " · " + esc(logDetail(e)) : ""}</span></span>
    <time>${esc(fmtTime(new Date(e.ts.replace(" ", "T"))))}</time></li>`).join("")}</ul>`;
  const open = (ev) => { const li = ev.target.closest?.(".logbatchlist [data-lbspool]"); if (!li) return;
    document.querySelector(".dlgwrap [data-cancel], .dlgwrap .actions button")?.click();
    api(`api/spools/${li.dataset.lbspool}`).then(showSpool, (err) => toast(err.message)); };
  document.addEventListener("click", open);
  await ask(html, { block: true, title: `${L("Storage rearranged")} · ${Lp(new Set(b.map((x) => x.spool_id)).size, "{0} spool moved", "{0} spools moved")}`, ok: L("Close"), noCancel: true });
  document.removeEventListener("click", open);
}

