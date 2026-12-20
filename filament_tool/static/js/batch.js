// Storing many spools at once, reset
// ------------------------------------------------------------ bulk inventory, reset
let batch = { active: false, items: [] };
function batchLabel(r) {
  const o = r.product || r.spool;
  return o ? `${sw(o)}<span>${title(o)} <span class="sub">${esc(o.bambu_no ?? "")}</span></span>` : `<span>${esc(r.tag?.detailed_type ?? "?")}</span>`;
}
const manyKind = (r, spare) => (spare ? T("bSpare") : { new: T("bNew"), linked: T("bLinked"), known: T("bKnown"), unmapped: T("bUnknown"), duplicate: T("bDuplicate") }[r.kind] || "");
// Arrange › Store many spools, in the storage: 1 scan them (the server keeps the list, also over a restart), 2 preview:
// only into free slots or the whole storage in a new order (the new spools are in the reserve by then), 3 put them away:
// hold any spool to the reader and PixxelSpool shows its slot (tidying up, "empty first"), 4 where everything went
function drawBatch() {
  const bar = $("#batchbar"), away = !!batch.active && view !== "storage";      // on another page: a bar back to it
  bar.hidden = !away; document.body.classList.toggle("batching", away);
  if (away) bar.innerHTML = `<span class="grow">${esc(Lp(batch.items.length, "Storing many spools · {0} spool scanned", "Storing many spools · {0} spools scanned"))}</span>
    <button type="button" data-bopen style="background:var(--on-accent);color:var(--accent);font-weight:600">${L("Show")}</button>`;
  if (overview) drawSortBar();
}
// step 1, the card at the bottom: how many, the last ones; the whole list to take one off again
function manyCard() {
  const items = batch.items || [], n = items.length, gap = readerGap(), seen = new Set();
  const noRes = !overview?.slots.some((x) => x.kind === "overflow"), inCab = new Set((overview?.slots || []).filter((x) => x.kind === "cabinet").flatMap((x) => x.spools).map((x) => x.product_id));
  const rows = items.map((r, i) => {
    const pid = r.product?.id ?? r.spool?.product_id, spare = r.kind === "new" && (seen.has(pid) || !r.proposal?.in_cabinet);
    // no place: "already in storage" only when its color is there (or scanned before), else no free slot
    const what = r.kind === "known" && r.spool?.status === "empty" ? L("marked as empty")
      : (r.kind === "duplicate" && !seen.has(pid) && !inCab.has(pid)) || (spare && noRes) ? L("no free slot – no reserve") : manyKind(r, spare);
    if (pid) seen.add(pid);
    return `<li>${batchLabel(r)}<span class="tag badge">${esc(what)}</span>${batch.uids?.[i] ? `<button type="button" class="small iconbtn" data-bremove="${esc(batch.uids[i])}" title="${esc(L("Take off the list"))}" aria-label="${esc(L("Take off the list"))}">×</button>` : ""}</li>`;
  }).reverse();      // all of them, the newest on top; a long list scrolls
  return `<div class="tcard"><span class="tname"><b>${esc(n ? Lp(n, "{0} spool scanned", "{0} spools scanned") : L("Place the first spool on the reader"))}</b>
      <span class="sub">${esc(L("Place the spools on the reader one after the other. The list is kept, also over a restart."))}</span>
      ${gap ? `<span class="sub bgap">${esc(gap.text)} <button type="button" class="small" data-gap>${esc(gap.go)}</button></span>` : ""}</span></div>
    ${n ? `<ul class="batchlist bulklist">${rows.join("")}</ul>` : ""}`;
}
async function manyStart() {
  if (TIDY) { toast(L("First put away the spools of the last tidy-up.")); return tidyOpen(); }
  if (SORT.on) { if (!SORT.target && sortMoved().length) return toast(L("Apply or discard your changes first.")); await sortEnd(false); }
  try { batch = await api("api/batch/start", { method: "POST" }); } catch (e) { return toast(tr(e.message)); }
  panel = null; render(); if (view !== "storage") showView("storage"); drawBatch();
}
async function manyCancel() {
  const n = batch.items.length;
  if (n && !(await ask(Lp(n, "{0} scanned spool is not stored yet. It is dropped.", "{0} scanned spools are not stored yet. They are dropped."),
    { title: L("Cancel bulk inventory?"), ok: L("Discard"), cancel: L("Keep scanning"), danger: true }))) return;
  try { batch = await api("api/batch/cancel", { method: "POST" }); } catch (e) { return toast(tr(e.message)); }
  drawBatch();
}
// new spools in the result list can be marked as refill right away (only corrects the entry, empty spools stay as they are)
const batchRefill = (sp) => `<label class="tgl" title="${esc(L("Refill: filament without its own spool"))}"><input type="checkbox" role="switch" data-brefill="${sp.id}" ${sp.is_refill ? "checked" : ""}><span class="tglui" aria-hidden="true"></span>${T("refill")}</label>`;
document.addEventListener("change", async (e) => {
  const id = e.target.dataset?.brefill; if (!id) return;
  const on = e.target.checked;
  document.querySelectorAll(`[data-brefill="${id}"]`).forEach((c) => (c.checked = on));   // the list and the popup show the same spool
  try { await api(`api/spools/${id}`, { method: "PATCH", body: { is_refill: on ? 1 : 0 } }); refresh(); }
  catch (err) { toast(tr(err.message)); document.querySelectorAll(`[data-brefill="${id}"]`).forEach((c) => (c.checked = !on)); }
});
// step 1 → 2: the scanned spools are stored, the new ones in the reserve for now (colors on their way: from the order?)
async function manyNext() {
  let from = false;
  // spools without a place (no free slot, no reserve) are not stored: say so before
  const dup = batch.items.filter((r) => r.kind === "duplicate");
  if (dup.length && !(await ask(`<p>${esc(Lp(dup.length, "This spool has no place and is not stored (no free slot, no reserve):", "These spools have no place and are not stored (no free slot, no reserve):"))}</p>
      <ul class="batchlist">${dup.map((r) => `<li>${batchLabel(r)}</li>`).join("")}</ul>`, { block: true, cls: "stack", title: L("Not everything can be stored"), ok: L("Go on"), cancel: L("Back") }))) return;
  // spools marked as empty were scanned: store them again?
  const emp = batch.items.filter((r) => r.kind === "known" && r.spool?.status === "empty");
  let restore = [];
  if (emp.length) {
    const a = await ask(`<p>${esc(Lp(emp.length, "This spool is marked as empty:", "These spools are marked as empty:"))}</p>
      <ul class="batchlist">${emp.map((r) => `<li>${batchLabel(r)}</li>`).join("")}</ul><p>${esc(Lp(emp.length, "Store it again?", "Store them again?"))}</p>`,
      { block: true, cls: "stack", title: L("Marked as empty"), ok: L("Store again"), cancel: L("Back"), extra: [{ label: Lp(emp.length, "Leave it empty", "Leave them empty"), value: "empty" }] });
    if (a !== true && a !== "empty") return;
    if (a === true) restore = emp.map((r) => r.tag?.tray_uid).filter(Boolean);
  }
  if (!insights) { try { insights = await api("api/insights"); } catch (e) { /* no question */ } }
  const ord = [...new Map(batch.items.filter((r) => r.kind === "new" || r.kind === "linked").map((r) => [r.product?.id ?? r.spool?.product_id, r])).keys()]
    .map((id) => ordersOf(id)[0]).filter(Boolean);
  if (ord.length) {
    const a = await ask(`<p>${esc(L("You have ordered these colors and scanned spools of them now:"))}</p><ul class="batchlist">${ord.map((o) => `<li>${sw(o)}<span>${title(o)}</span></li>`).join("")}</ul>
      <p>${esc(L("Did these spools come with the order?"))}</p><p class="sub">${esc(L("If so, PixxelSpool ticks them off in the order and takes over the price."))}</p>`,
      { block: true, cls: "stack", title: L("From your order?"), ok: L("Yes, from the order"), cancel: L("Not now"), extra: [{ label: L("No, I had them before"), value: "had" }] });
    if (a !== true && a !== "had") return;
    from = a === true;
  }
  let r; try { r = await api("api/batch/finish", { method: "POST", body: { reserve: true, from_order: from, restore } }); } catch (e) { toast(tr(e.message)); return; }
  const info = { items: r.items, ids: r.items.filter((x) => x.action === "new" && x.spool).map((x) => x.spool.id), from };
  // spools of the stock scanned now (linked, stored again): they get their slot with the new ones, but are never discarded;
  // the tags of the new ones: an id given anew to another spool later is not taken for one of them
  info.linked = r.items.filter((x) => (x.action === "linked" || x.action === "restored") && x.spool).map((x) => x.spool.id);
  info.uids = Object.fromEntries(r.items.filter((x) => x.action === "new" && x.spool).map((x) => [x.spool.id, x.spool.tray_uid]));
  batch = { active: false, items: [] };
  if ((info.ids.length || r.items.some((x) => x.action === "restored")) && r.reserve) {
    // straight to the preview (no bar in between): where the spools are now, the new ones in the reserve
    Object.assign(SORT, { on: true, ops: [], noRes: false, cab: "", target: {}, batch: info,
      start: new Map([...overview.slots.flatMap((sl) => sl.spools.map((x) => [x.id, sl.id])), ...r.items.filter((x) => x.spool?.slot_id).map((x) => [x.spool.id, x.spool.slot_id])]) });
    drawBatch(); return manyPlan("gaps");
  }
  await refresh(); drawBatch();
  if (!info.ids.length) return manyDone(info);
  manyPutAway(info);
}
// the preview survives a reload: what was scanned, the way, the settings and the spools placed by hand
const manySave = () => setPref("manyprev", SORT.batch ? JSON.stringify({ ...SORT.batch, how: SORT.how, pin: SORT.pin || {}, hold: SORT.hold || [] }) : "");
const manyForget = () => setPref("manyprev", "");
async function manyResume() {
  let m; try { m = JSON.parse(pref("manyprev", "") || "null"); } catch (e) { m = null; }
  if (!m?.ids) return;
  // over: put away another way meanwhile, or something else runs now (a spool with the same id but another tag is not one of them)
  const res = new Map(overview.slots.filter((x) => x.kind !== "cabinet").flatMap((x) => x.spools).map((x) => [x.id, x]));
  const ids = m.ids.filter((id) => res.has(id) && (!m.uids?.[id] || res.get(id).tray_uid === m.uids[id])), linked = (m.linked || []).filter((id) => res.has(id));
  if (!ids.length || TIDY || batch.active || SORT.on) return manyForget();
  Object.assign(SORT, { on: true, ops: [], noRes: false, cab: "", target: {}, plan: null, batch: { items: m.items, ids, linked, uids: m.uids, from: m.from, mode: m.mode === "all" ? "all" : "gaps" },
    start: new Map(overview.slots.flatMap((sl) => sl.spools.map((x) => [x.id, sl.id]))), pin: m.pin || {}, hold: m.hold || [], sel: null, before: false });
  if (view !== "storage") showView("storage");
  await tidySuggest("", SORT.batch.mode === "gaps" ? gapsHow(manyScanned()) : m.how || null);
  if (!SORT.plan) await manyPlan(SORT.batch.mode);     // a hand-placed slot is no longer free: start the way anew
}
// step 2 "Later": the new spools are in the reserve by now (in the data); they stay there, or the scans are discarded
// the new spools still in the reserve, in the data (the storage shows the preview): SORT.start
// the scanned spools still in the reserve (new ones, those of the stock linked now, those stored again)
const manyWaiting = () => manyScanned().filter((id) => { const sl = slotById(SORT.start.get(id)); return sl && sl.kind !== "cabinet"; });
async function manyLater() {
  const ids = manyWaiting(), n = ids.length;
  if (!n) return sortEnd(false);
  // discarded: the whole list is undone (server), as if never scanned
  const its = SORT.batch?.items || [], cnt = (a) => its.filter((x) => x.action === a && x.spool).length;
  const nNew = cnt("new"), nLinked = cnt("linked"), nBack = cnt("restored");
  const undo = [nNew && Lp(nNew, "{0} new spool is removed again.", "{0} new spools are removed again."),
    nLinked && Lp(nLinked, "{0} spool of your stock loses the tag it got now.", "{0} spools of your stock lose the tag they got now."),
    nBack && Lp(nBack, "{0} spool is marked as empty again.", "{0} spools are marked as empty again.")].filter(Boolean);
  const v = await ask(`<p>${esc(Lp(n, "{0} scanned spool is in the reserve now, not on its slot yet.", "{0} scanned spools are in the reserve now, not on their slots yet."))}</p>
    <p class="sub">${esc(L("Discarded, everything goes back as if never scanned:"))}</p><ul class="sub">${undo.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>`,
    { block: true, cls: "stack", title: L("Put them away later?"), ok: L("Keep in the reserve"), cancel: L("Back to the preview"),
      extra: [{ label: L("Discard the scans"), value: "discard", danger: true }] });
  if (v === true) return sortEnd(false);        // says where they wait
  if (v !== "discard" || !SORT.batch) return;
  let r; try { r = await api("api/batch/discard", { method: "POST" }); } catch (err) { return toast(tr(err.message)); }
  let k = r.ok ? r.deleted + r.unlinked + r.emptied : 0;
  if (!r.ok) {        // a list stored before this existed: only its new spools (an id given anew to another spool meanwhile is not touched)
    const uids = SORT.batch.uids || {}, gone = (SORT.batch.ids || []).filter((id) => { const sp = allSpools().find((x) => x.id === id); return sp && (!uids[id] || sp.tray_uid === uids[id]); });
    if (gone.length) try { await api("api/spools/bulk", { method: "POST", body: { ids: gone, action: "delete" } }); } catch (err) { return toast(tr(err.message)); }
    k = gone.length;
  }
  SORT.batch = null; manyForget(); await sortEnd(false);
  toast(Lp(k, "{0} scanned spool discarded", "{0} scanned spools discarded"));
}
// only into free slots: the server follows the order the storage has now; the way set for tidying up counts when equal
const gapsHow = (ids) => ({ gaps: true, only: ids, by: TIDY_HOW.by || "color", groups: TIDY_HOW.groups || [] });
// the spools scanned now that wait in the reserve: the new ones and those of the stock linked now (an older one first)
const manyScanned = () => [...(SORT.batch?.ids || []), ...(SORT.batch?.linked || [])];
// step 2: only into free slots (the storage stays as it is) or the whole storage in a new order, as in Reorder
async function manyPlan(mode) {
  if (!SORT.batch) return;
  SORT.batch.mode = mode; SORT.batch.custom = false; SORT.pin = {}; SORT.hold = []; SORT.sel = null; SORT.before = false;
  if (mode === "gaps") return tidySuggest("", gapsHow(manyScanned()));
  // order anew: in the way the storage is ordered now (the gear changes it), not the way set when it was last tidied up
  let w = null;
  try { w = await api(`api/tidy/way?by=${encodeURIComponent(TIDY_HOW.by || "color")}&groups=${encodeURIComponent((TIDY_HOW.groups || []).join(","))}`); } catch (e) { /* the remembered way */ }
  // asis: the server also keeps per storage its own way, the gaps between the blocks and blocks on levels of their own
  await tidySuggest("", w ? { by: w.by, groups: w.groups || [], gap: +TIDY_HOW.gap || 0, rows: null, hue: w.hue ?? null, keep: false, res: !SORT.noRes, orders: TIDY_HOW.orders !== false, asis: true } : null);
}
// no reserve: the new spools have their slots already, putting them away only ticks them off
function manyPutAway(info) {
  const fin = info.ids.map((id) => { const sl = slotOf(id), sp = allSpools().find((x) => x.id === id); return sl && sp && { id, to: sl.id, sp: tidySp(sp), ams: false, park: null, out: false }; }).filter(Boolean);
  if (!fin.length) return manyDone(info);
  TIDY = { steps: [], done: [], mode: "empty", phase: "in", fin, placed: [], batch: info }; tidySave(); tidyOpen();
}
// step 4: where everything went, as a list to print
async function manyDone(info) {
  await refresh();
  const lbl = { new: T("bNew"), linked: T("bLinked"), known: T("bKnown"), unknown: T("bUnknown"), duplicate: T("bDuplicate"), restored: L("stored again") };
  const inCab = new Set(overview.slots.filter((x) => x.kind === "cabinet").flatMap((x) => x.spools).map((x) => x.product_id));
  const what = (x) => x.action === "duplicate" && !inCab.has(x.product?.id) ? L("no free slot – no reserve")
    : x.action === "known" && x.spool?.status === "empty" ? L("marked as empty") : lbl[x.action] || "";
  const idx = new Map(overview.slots.map((sl, i) => [sl.id, i])), at = (x) => (x.spool ? slotOf(x.spool.id) : null);
  const name = (sl) => (!sl ? "–" : sl.kind === "cabinet" ? sl.id : T("shelf", sl.cabinet, sl.row));
  const rows = [...info.items].sort((a, b) => (idx.get(at(a)?.id) ?? 1e9) - (idx.get(at(b)?.id) ?? 1e9)).map((x) => `<li><span class="where2">${esc(name(at(x)))}</span>
      ${x.spool ? batchLabel({ spool: x.spool }) : batchLabel({ product: x.product, tag: x.tag })}<span class="tag badge">${esc(what(x))}</span>${x.action === "new" && x.spool ? batchRefill(x.spool) : ""}</li>`);
  const n = info.ids.length, list = `<ul class="batchlist">${rows.join("")}</ul>`;
  const head = `<p>${esc(n ? Lp(n, "{0} new spool is stored.", "{0} new spools are stored.") : L("No new spool to store."))}${info.from && n ? " " + esc(L("Those from your order are ticked off there, with their price.")) : ""}</p>`;
  while ((await ask(head + list, { block: true, noCancel: true, title: L("Where the spools go"), ok: L("Done"), extra: [{ label: L("Print list"), value: "print" }] })) === "print")
    printList(L("Where the spools go"), list);
}
// print only this list (not the page behind it)
function printList(head, html) {
  $("#printonly")?.remove();
  const box = document.createElement("div"); box.id = "printonly"; box.innerHTML = `<h2>${esc(head)}</h2>${html}`;
  document.body.append(box); document.body.classList.add("printonly");
  addEventListener("afterprint", () => { box.remove(); document.body.classList.remove("printonly"); }, { once: true });
  window.print();
}
$("#batchstart").onclick = () => manyStart();
document.addEventListener("click", async (e) => {
  if (e.target.closest("#bulkmode")) return manyStart();
  if (e.target.closest("[data-bopen]")) { showView("storage"); return; }
  if (e.target.closest("[data-bcancel]")) return manyCancel();
  if (e.target.closest("[data-bnext]")) { e.target.closest("button").disabled = true; return manyNext().finally(() => drawSortBar()); }
  if (e.target.closest("#sortbar [data-gap]")) return openOpt("readertool");
  const rm = e.target.closest("[data-bremove]");
  if (rm) {
    const top = rm.closest(".bulklist")?.scrollTop || 0;      // the list stays where it was scrolled to
    try { batch = await api("api/batch/remove", { method: "POST", body: { uid: rm.dataset.bremove } }); } catch (err) { return toast(tr(err.message)); }
    drawBatch(); const l = $("#sortbar .bulklist"); if (l) l.scrollTop = top; return;
  }
  const md = e.target.closest("[data-bmode]"); if (md && SORT.batch && SORT.batch.mode !== md.dataset.bmode) return manyPlan(md.dataset.bmode);
  if (e.target.closest("[data-bdone]")) { if (manyWaiting().length) return manyLater(); const b = SORT.batch; SORT.batch = null; manyForget(); await sortEnd(false); return manyDone(b); }
});
$("#resetword").addEventListener("input", (e) => ($("#resetbtn").disabled = e.target.value.trim() !== "RESET"));
$("#factorybtn").onclick = async () => {
  const ok = await ask(`<p><b>${esc(L("Everything is deleted: storage, history, statistics, print archive and pictures, settings, printer, Home Assistant, password, sign-ins, push, automatic backups and logs."))}</b></p>
    <p>${esc(L("No backup is kept. PixxelSpool then starts like a new installation with the setup assistant. We recommend downloading a backup first under Options › Backup."))}</p>
    <p>${esc(L("Type RESET to confirm."))}</p>`, { block: true, warn: true, red: true, wait: 10, title: L("Reset to factory settings?"), ok: L("Delete everything"),
    input: { placeholder: "RESET" }, extra: [{ label: L("Back up first"), value: "backup" }] });
  if (ok === "backup") return openOpt("backuptool");
  if (ok == null) return;
  if (ok.trim().toUpperCase() !== "RESET") { toast(L("Please type {0} to confirm", "RESET")); return; }
  try {
    const r = await api("api/factory-reset", { method: "POST", body: { confirm: "RESET" } });
    if (r.restart) await waitRestart();
    else ask(L("Restart PixxelSpool now to finish the reset."), { noCancel: true, title: L("Reset to factory settings?") });
  } catch (e) { toast(tr(e.message)); }
};
$("#resetbtn").onclick = async () => {
  try {
    const r = await api("api/reset", { method: "POST", body: { confirm: $("#resetword").value.trim() } });
    $("#resetword").value = ""; $("#resetbtn").disabled = true; panel = null; render();
    toast(T("resetDone", r.removed, r.backup));
  } catch (e) { toast(e.message); }
};

setTimeout(bootDone, 4000);   // never stay hidden (server unreachable)
