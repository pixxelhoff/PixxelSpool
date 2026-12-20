// Stock check
// ------------------------------------------------------------ guided stock check
let audit = { active: false, order: [], idx: 0, seen: {}, unknown: 0, last: null };
let auditReport = false;
// every spool in stock, also the ones without a slot (in the AMS with "give their slot free")
const allSpools = () => [...(overview?.slots || []).flatMap((x) => x.spools), ...(overview?.loose || [])];
// a reserve spool found on a storage slot while the same filament already has its own storage slot: it can't be booked there
function auditBlocked(sp, to) {
  const slot = (overview?.slots || []).find((x) => x.id === to);
  if (!slot || slot.kind !== "cabinet" || multiSlot(slot)) return null;
  return allSpools().find((x) => x.id !== sp.id && x.product_id === sp.product_id && x.in_cabinet && x.slot_id !== to) || null;
}
// the spool PixxelSpool has on that storage slot (booking the found one there swaps the two)
const auditHolder = (id, to) => (overview?.slots || []).find((x) => x.id === to)?.spools.find((x) => x.in_cabinet && x.id !== id) || null;
// ... and it was found right there: the slot is taken for real, the other spool goes back to its own slot
function auditTaken(id, to) {
  const h = auditHolder(id, to), st = h && audit.seen[h.id];
  return st && st.kind !== "missing" && st.found_at === to ? h : null;
}
function auditMisplaced(sp, at, short) {
  const twin = auditBlocked(sp, at), taken = !twin && auditTaken(sp.id, at);
  if (taken) return short ? `<span class="sub">${L("back to {0}", esc(sp.slot_id ?? "–"))}</span>`
    : `<div class="msg">${L("{0} belongs on <b>{1}</b> according to PixxelSpool, but is here on <b>{2}</b>.", title(sp), esc(sp.slot_id ?? "–"), esc(at))}
        ${L("{0} was found on <b>{1}</b> as well, so put this spool back on <b>{2}</b>.", title(taken), esc(at), esc(sp.slot_id ?? "–"))}</div>`;
  // a storage spool (its color has a second slot in a storage with several spools per color): back to its own slot
  if (twin && sp.in_cabinet) return short ? `<span class="sub">${L("back to {0}", esc(sp.slot_id ?? "–"))}</span>`
    : `<div class="msg">${L("{0} belongs on <b>{1}</b> according to PixxelSpool, but is here on <b>{2}</b>.", title(sp), esc(sp.slot_id ?? "–"), esc(at))}
        ${L("The same filament has another slot on <b>{0}</b>, so it can't be booked here. Put it back on <b>{1}</b>.", esc(twin.slot_id), esc(sp.slot_id ?? "–"))}</div>`;
  if (twin) return short ? `<span class="sub">${L("back to the reserve")}</span>`
    : `<div class="msg">${L("{0} is a reserve spool and belongs in the reserve (<b>{1}</b>). The same filament already has its slot on <b>{2}</b>, so put this spool back in the reserve.", title(sp), esc(sp.slot_id ?? "–"), esc(twin.slot_id))}</div>`;
  return short ? `<button class="small" data-arebook="${sp.id}">${L("Book to {0}", esc(at))}</button>`
    : `<div class="msg">${L("{0} belongs on <b>{1}</b> according to PixxelSpool, but is here on <b>{2}</b>.", title(sp), esc(sp.slot_id ?? "–"), esc(at))}
        <div class="actions"><button class="small" data-arebook="${sp.id}">${L("Book here ({0})", esc(at))}</button></div></div>`;
}
// taken out for printing (e.g. on the external holder): not on its slot, but not missing either
const auditOut = (sp) => !sp.ams_slot && sp.status === "in_use";
function auditSpool(sp, here) {
  const st = audit.seen[sp.id];
  const mark = sp.ams_slot ? `<span class="badge info">${L("in AMS {0}", esc(amsWhere(sp)))}</span>`
    : auditOut(sp) && !st ? `<span class="badge info">${esc(L("taken out"))}</span>`
    : st?.kind === "missing" ? `<span class="badge bad">${L("missing")}</span>`
    : st ? `<span class="badge ok">✓ ${st.kind === "misplaced" ? L("found on {0}", esc(st.found_at ?? "")) : L("here")}</span>` : "";
  const btn = sp.ams_slot ? "" : st ? `<button class="small" data-aundo="${sp.id}">${L("Undo")}</button>`
    : `<button class="small" data-aok="${sp.id}" data-at="${esc(here ?? "")}">${L("Lies here")}</button><button class="small" data-amiss="${sp.id}">${L("Missing")}</button>`;
  return `<li>${sw(sp)}<span class="grow">${title(sp)} <span class="sub">${esc(sp.bambu_no ?? "")}${sp.tray_uid ? "" : " · " + L("no chip")}</span><br>${mark}</span><span class="abtns">${btn}</span></li>`;
}
// what the last scan found, with what can be done about it
function auditLastHtml(last) {
  return !last ? ""
    : last.kind === "unknown" ? `<div class="msg">${L("PixxelSpool doesn't know this tag yet. Scan the spool normally once the check is done: PixxelSpool then links the tag to its spool or stores it as a new one.")}</div>`
    : last.kind === "ok" ? `<div class="msg okmsg">✓ ${L("{0} is in the right place.", title(last.spool))}</div>`
    // on its slot, but booked as taken out or in the AMS: put back here
    : last.kind === "out" ? `<div class="msg">${last.spool.ams_slot ? L("{0} lies here, but PixxelSpool has it in AMS {1}.", title(last.spool), esc(amsWhere(last.spool)))
        : L("{0} lies here, but PixxelSpool has it as taken out.", title(last.spool))}
        <div class="actions"><button class="small" data-aput="${last.spool.id}">${T("ret")}</button></div></div>`
    // marked as empty by mistake: store it again
    : last.kind === "empty" ? `<div class="msg">${L("{0} lies here, but is marked as empty.", title(last.spool))}
        <div class="actions"><button class="small" data-arestore="${last.spool.id}">${T("restore")}</button></div></div>`
    // an unknown tag, and an unscanned spool of its color is booked on another slot: that one? (asked once)
    : last.kind === "guess" ? ((last.spools?.length || 0) > 1   // several of its color on other slots: pick the slot it came from
      ? `<div class="msg">${title(last.spool)}: ${L("Is this the spool from one of these slots?")}
        <div class="actions">${last.spools.map((x) => `<button class="small" data-aguess="1" data-asid="${x.id}">${esc(x.slot_id ?? "–")}</button>`).join("")}<button class="small" data-aguess="0">${L("No")}</button></div></div>`
      : `<div class="msg">${title(last.spool)}: ${L("Is this the spool from {0}?", `<b>${esc(last.spool.slot_id ?? "–")}</b>`)}
        <div class="actions"><button class="small primary" data-aguess="1">${L("Yes")}</button><button class="small" data-aguess="0">${L("No")}</button></div></div>`)
    // scanned in the round of the free slots: book it on the slot it lies on
    : last.kind === "free" ? `<div class="msg">${L("{0} found. Tap the slot it lies on to book it there.", title(last.spool))}
        <div class="actions"><button class="small" data-aelse="${last.spool.id}">${L("Choose slot")}</button></div></div>`
    : auditMisplaced(last.spool, last.found_at);
}
// the end of the walk: spools on free slots (the walk only goes to slots with a spool), scanned one after the other
function drawAuditFree() {
  const found = allSpools().filter((x) => audit.seen[x.id]?.kind === "free");
  $("#auditbox").innerHTML = `<div class="auditnow">
    <div class="auditprog"><b>${L("Spools on free slots")}</b><span class="sub">${L("{0} checked", Object.keys(audit.seen).length)}${audit.unknown ? " · " + L("{0} unknown", audit.unknown) : ""}</span></div>
    <p class="sub">${L("Place each spool that lies on a free slot on the reader, then tap the slot it lies on.")}</p>
    ${found.length ? `<ul class="shop audititems">${found.map((sp) => `<li>${sw(sp)}<span class="grow">${title(sp)}<br><span class="sub">${L("should be on {0}", `<b>${esc(sp.slot_id ?? "–")}</b>`)}</span></span>
      <span class="abtns"><button class="small" data-aelse="${sp.id}">${L("Choose slot")}</button></span></li>`).join("")}</ul>` : ""}
    ${auditLastHtml(audit.last?.kind === "free" ? null : audit.last)}
    <div class="actions"><button class="primary" id="afreedone">${L("Done")}</button><span class="grow"></span><button id="astop">${L("Cancel")}</button></div></div>`;
  bindAudit();
}
let auditAuto = false;   // set by a scan or a button on the current slot: when the slot is then complete, go on by itself
let auditNext = null;    // the timer for that
function drawAudit() {
  if (!overview) return;       // the page was just opened: refresh() draws it once the spools are known
  const box = $("#auditbox");
  $("#auditstart").hidden = audit.active;
  document.body.classList.toggle("auditing", !!audit.active);
  if (!audit.active) { if (!auditReport) box.innerHTML = ""; return; }
  const sps = allSpools();
  if (auditReport) return drawAuditReport();
  if (audit.free === "on") return drawAuditFree();
  if (!audit.order.length) {   // nothing stored yet: nothing to walk through
    box.innerHTML = `<div class="auditnow"><p class="sub">${L("There are no spools in storage yet, so there is nothing to check.")}</p>
      <div class="actions"><button id="astop">${L("Close")}</button></div></div>`;
    bindAudit(); return;
  }
  const here = audit.order[audit.idx], n = audit.order.length, lastSlot = audit.idx >= n - 1;
  const exp = sps.filter((x) => x.slot_id === here);
  const open = exp.filter((x) => !x.ams_slot && !auditOut(x) && !audit.seen[x.id]);
  const last = audit.last;
  const what = exp.length === 1 ? L("the spool") : L("the spools");
  const hint = open.length ? L("Place {0} from <b>{1}</b> on the reader or tap “Lies here”. If a spool is not there, tap “Missing”.", what, esc(here ?? "–"))
    : exp.length ? (lastSlot ? L("All slots checked.") : L("Slot done, next slot …")) : L("Nothing should be here.");
  const lastHtml = auditLastHtml(last);
  const done = Object.keys(audit.seen).length;
  const fwd = lastSlot ? `<button class="primary" id="areport">${L("Evaluate")}</button>`
    : open.length ? `<button id="askip">${L("Skip")}</button>` : `<button class="primary" id="anext">${L("Next")}</button>`;
  box.innerHTML = `<div class="auditnow">
    <div class="auditprog"><b>${L("Slot {0} of {1}: {2}", audit.idx + 1, n, esc(here ?? "–"))}</b><span class="sub">${L("{0} checked", done)}${audit.unknown ? " · " + L("{0} unknown", audit.unknown) : ""}</span></div>
    <div class="bar"><i style="width:${n ? Math.round((audit.idx + (open.length ? 0 : 1)) / n * 100) : 0}%"></i></div>
    <ul class="shop audititems">${exp.map((sp) => auditSpool(sp, here)).join("") || `<li class="sub">${L("Nothing should be here.")}</li>`}</ul>
    <p class="sub">${hint}</p>
    ${lastHtml}
    <div class="actions">
      <button id="aprev" ${audit.idx ? "" : "disabled"}>${L("Back")}</button>
      ${fwd}
      <span class="grow"></span>
      ${lastSlot ? "" : `<button id="areport">${L("Evaluate now")}</button>`}
      <button id="astop">${L("Cancel")}</button>
    </div></div>`;
  bindAudit();
  // slot complete after a scan or a button: on to the next one by itself (not when only looking back)
  if (auditAuto && !open.length && exp.length && !lastSlot && (!last || last.kind === "ok")) {
    auditAuto = false;
    const at = audit.idx;
    clearTimeout(auditNext);
    auditNext = setTimeout(async () => { if (audit.active && !auditReport && audit.idx === at) { audit = await api("api/audit/goto", { method: "POST", body: { idx: at + 1 } }); drawAudit(); } }, 900);
  }
  auditAuto = false;
}
// the result so far: what was not found, what lies in the wrong place, how many are right
function auditResult() {
  const sps = allSpools();
  const skipped = new Set(audit.skipped || []);
  // checked: every slot left behind on the way (also after going back), the furthest one once the end is reached or
  // something was found or confirmed there
  const far = Math.max(audit.reached ?? 0, audit.idx), front = audit.order[far];
  const touched = far >= audit.order.length - 1 || Object.entries(audit.seen).some(([id, st]) =>
    st.found_at === front || (st.kind === "missing" && sps.some((x) => x.id === +id && x.slot_id === front)));
  const upto = far + (touched ? 1 : 0), visited = new Set(audit.order.slice(0, upto).filter((x) => !skipped.has(x)));
  // not found: marked "Missing", or not seen on a slot that was checked (not skipped)
  const missing = sps.filter((x) => !x.ams_slot && (audit.seen[x.id]?.kind === "missing" || (visited.has(x.slot_id) && !auditOut(x) && !audit.seen[x.id])));
  const mis = sps.filter((x) => (audit.seen[x.id]?.kind === "misplaced" && audit.seen[x.id].found_at !== x.slot_id) || audit.seen[x.id]?.kind === "free");
  // found, but booked as taken out (in use, in the AMS): "Book as put back"
  const outs = sps.filter((x) => audit.seen[x.id] && audit.seen[x.id].kind !== "missing" && (x.status === "in_use" || x.ams_slot));
  const ok = sps.filter((x) => audit.seen[x.id] && audit.seen[x.id].kind !== "missing" && !mis.includes(x)).length;
  const unchecked = [...skipped].filter((sl) => sps.some((x) => x.slot_id === sl && !x.ams_slot && !auditOut(x) && !audit.seen[x.id])).length;
  return { missing, mis, ok, unchecked, upto, outs };
}
function drawAuditReport() {
  const { missing, mis, ok, unchecked, upto, outs } = auditResult();
  $("#auditbox").innerHTML = `<div class="auditnow">
    <div class="auditsum">
      <span class="${ok ? "ok" : ""}"><b>${ok}</b>${L("correct")}</span>
      <span class="${mis.length ? "warn" : ""}"><b>${mis.length}</b>${L("in the wrong place")}</span>
      <span class="${missing.length ? "bad" : ""}"><b>${missing.length}</b>${L("not found")}</span>
      ${unchecked ? `<span><b>${unchecked}</b>${L("skipped")}</span>` : ""}
      ${audit.unknown ? `<span><b>${audit.unknown}</b>${L("unknown tags")}</span>` : ""}</div>
    ${upto && upto < audit.order.length ? `<p class="sub">${L("Checked up to slot {0} ({1} of {2}).", esc(audit.order[upto - 1]), upto, audit.order.length)}</p>` : ""}
    ${mis.length ? `<h4>${L("In the wrong place")}</h4><ul class="shop">${mis.map((sp) => audit.seen[sp.id].kind === "free"
      ? `<li>${sw(sp)}<span class="grow">${title(sp)}<br><span class="sub">${L("belongs on {0} · lies on a free slot", `<b>${esc(sp.slot_id ?? "–")}</b>`)}</span></span>
      <button class="small" data-aelse="${sp.id}">${L("Choose slot")}</button></li>`
      : `<li>${sw(sp)}<span class="grow">${title(sp)}<br><span class="sub">${L("belongs on {0} · lies on {1}", `<b>${esc(sp.slot_id)}</b>`, `<b>${esc(audit.seen[sp.id].found_at)}</b>`)}</span></span>
      ${auditMisplaced(sp, audit.seen[sp.id].found_at, true)}</li>`).join("")}</ul>` : ""}
    ${outs.length ? `<h4>${L("Found, but booked as taken out")}</h4><ul class="shop">${outs.map((sp) => `<li>${sw(sp)}<span class="grow">${title(sp)}<br><span class="sub">${sp.ams_slot ? L("in AMS {0}", esc(amsWhere(sp))) : esc(L("taken out"))}</span></span>
      <button class="small" data-aputr="${sp.id}">${L("Book as put back")}</button></li>`).join("")}</ul>
      ${outs.length > 1 ? `<div class="actions"><button class="small" id="aputall">${L("Book all as put back")}</button></div>` : ""}` : ""}
    ${missing.length ? `<h4>${L("Not found")}</h4><ul class="shop">${missing.map((sp) => `<li>${sw(sp)}<span class="grow">${title(sp)}<br><span class="sub">${L("should be on {0}", `<b>${esc(sp.slot_id)}</b>`)}</span></span>
      <span class="abtns"><button class="small" data-aok="${sp.id}" data-at="${esc(sp.slot_id)}">${L("Found it")}</button>
      <button class="small" data-aelse="${sp.id}" title="${esc(L("It lies on another slot: tap that slot in the storage."))}">${L("Elsewhere …")}</button>
      <button class="small danger" data-aempty="${sp.id}">${L("Mark as empty")}</button>
      <button class="small danger" data-adel="${sp.id}" title="${esc(L("Lost or given away: the counter of empty spools stays as it is."))}">${L("Delete")}</button></span></li>`).join("")}</ul>` : ""}
    ${ok && !mis.length && !missing.length && !audit.unknown ? `<p>${L("Everything matches.")}</p>` : ""}
    <div class="actions"><button id="aback">${L("Continue checking")}</button><button class="primary" id="astop">${L("Finish check")}</button></div></div>`;
  bindAudit();
}
function bindAudit() {
  const q = (sel, fn) => $("#auditbox").querySelectorAll(sel).forEach((b) => (b.onclick = async () => { try { await fn(b); } catch (e) { toast(tr(e.message)); } }));
  const go = async (idx) => { audit = await api("api/audit/goto", { method: "POST", body: { idx } }); drawAudit(); };
  q("#aprev", () => go(audit.idx - 1));
  q("#anext", () => go(audit.idx + 1));
  q("#askip", async () => { audit = await api("api/audit/goto", { method: "POST", body: { idx: audit.idx + 1, skip: true } }); drawAudit(); });
  q("#areport", async () => {
    // at the end of the walk, once: spools on free slots are never walked to, so ask for them
    if (audit.idx >= audit.order.length - 1 && !audit.free) {
      const v = await ask(L("Are there spools lying on free slots? Scan them now."), { title: L("Spools on free slots?"), ok: L("Scan them"), cancel: L("Skip") });
      try { audit = await api("api/audit/free", { method: "POST", body: { on: v === true } }); } catch (e) { return toast(e.message); }
      if (v === true) return drawAudit();
    }
    auditReport = true; drawAudit();
  });
  q("#afreedone", async () => {
    try { audit = await api("api/audit/free", { method: "POST", body: { on: false } }); } catch (e) { return toast(e.message); }
    auditReport = true; drawAudit();
  });
  q("[data-aguess]", async (b) => {
    auditAuto = b.dataset.aguess === "1";
    const body = { yes: b.dataset.aguess === "1" }; if (b.dataset.asid) body.spool_id = +b.dataset.asid;
    try { audit = await api("api/audit/guess", { method: "POST", body }); await refresh(); drawAudit(); }
    catch (e) { toast(e.message); audit = await api("api/audit").catch(() => audit); drawAudit(); }
  });
  // found, but booked as taken out: back in its place (as "Put back" on the spool card)
  const putBack = async (ids) => {
    try { for (const id of ids) await api(`api/spools/${id}/return`, { method: "POST" }); } catch (e) { toast(e.message || String(e)); }
    await refresh(); drawAudit();
  };
  q("[data-aputr]", (b) => putBack([+b.dataset.aputr]));
  q("#aputall", () => putBack(auditResult().outs.map((x) => x.id)));
  q("#aback", () => { auditReport = false; drawAudit(); });
  q("#astop", async () => {
    // the progress and the open findings are gone afterwards: ask first
    const r = auditReport ? auditResult() : null, open = r ? r.missing.length + r.mis.length : 0, n = Object.keys(audit.seen).length;
    if (r ? open && !(await ask(Lp(open, "{0} spool was not found or is in the wrong place. PixxelSpool keeps it as it is.", "{0} spools were not found or are in the wrong place. PixxelSpool keeps them as they are."),
      { title: L("Finish check?"), ok: L("Finish check"), cancel: L("Back") }))
      : n && !(await ask(Lp(n, "{0} spool is checked already. The result is dropped.", "{0} spools are checked already. The result is dropped."),
        { title: L("Cancel stock check?"), ok: L("Discard"), cancel: L("Continue checking"), danger: true }))) return;
    auditReport = false; audit = await api("api/audit/stop", { method: "POST" }); drawAudit();
  });
  q("[data-aok]", async (b) => { auditAuto = !auditReport; audit = await api("api/audit/confirm", { method: "POST", body: { spool_id: +b.dataset.aok, found_at: b.dataset.at } }); drawAudit(); });
  q("[data-amiss]", async (b) => { auditAuto = true; audit = await api("api/audit/confirm", { method: "POST", body: { spool_id: +b.dataset.amiss, missing: true } }); drawAudit(); });
  q("[data-aundo]", async (b) => { audit = await api("api/audit/confirm", { method: "POST", body: { spool_id: +b.dataset.aundo, undo: true } }); drawAudit(); });
  q("[data-arebook]", async (b) => {
    const id = +b.dataset.arebook, to = audit.seen[id]?.found_at, sp = allSpools().find((x) => x.id === id);
    // the slot may still belong to another spool (e.g. one that is in the AMS right now): then both swap places
    const holder = auditHolder(id, to), hs = holder && audit.seen[holder.id];
    if (auditTaken(id, to)) return drawAudit();     // found there meanwhile: the message says what to do
    // not found there: it would be booked onto this spool's place unseen, so ask, and it stays "not found"
    const lost = holder && !holder.ams_slot && !auditOut(holder) && (!hs || hs.kind === "missing");
    if (lost && !(await ask(L("{0} is booked on {1}, but was not found there. Swap the two? {0} is then booked on {2} and stays on the list of spools not found.",
      `${holder.line} ${cname(holder)}`, to, sp?.slot_id ?? "–"), { title: L("Place is taken"), ok: L("Swap") }))) return;
    // a slot locked for another filament: ask to unlock it (as moving by hand does) instead of failing
    if (sp && await lockOk(to, sp, holder) === null) return;
    if (sp && holder && sp.slot_id && await lockOk(sp.slot_id, holder, sp.in_cabinet && holder.in_cabinet ? sp : null) === null) return;
    try {
      let msg = L("Booked to {0}", to);
      if (holder) {
        const r = await api(`api/spools/${id}/swapwith`, { method: "POST", body: { other: holder.id } });
        msg = L("Booked to {0}. {1} now belongs on {2}.", to, `${r.other.line} ${cname(r.other)}`, r.other.slot_id);
        if (lost) await api("api/audit/confirm", { method: "POST", body: { spool_id: holder.id, missing: true } });
      } else await api(`api/spools/${id}/move`, { method: "POST", body: { slot_id: to } });
      await api("api/audit/confirm", { method: "POST", body: { spool_id: id, found_at: to } });
      toast(msg); await refresh(); audit = await api("api/audit"); drawAudit();
    } catch (e) { toast(e.message || String(e)); }
  });
  q("[data-aput]", async (b) => {
    const id = +b.dataset.aput;
    try {
      const sp = await api(`api/spools/${id}/return`, { method: "POST" });
      auditAuto = true; await refresh();
      audit = await api("api/audit/confirm", { method: "POST", body: { spool_id: id, found_at: sp.slot_id } }); drawAudit();
    } catch (e) { toast(e.message || String(e)); }
  });
  q("[data-arestore]", async (b) => {
    const id = +b.dataset.arestore, at = audit.last?.found_at, sl = slotById(at);
    try {
      // into the reserve where it lies, else PixxelSpool gives it a slot (as "Store again" does)
      const sp = sl && sl.kind !== "cabinet" ? await api(`api/spools/${id}/move`, { method: "POST", body: { slot_id: at } })
        : await api(`api/spools/${id}/return`, { method: "POST" });
      toast(L("Booked to {0}", sp.slot_id)); await refresh();
      audit = await api("api/audit/confirm", { method: "POST", body: { spool_id: id, found_at: sp.slot_id } }); drawAudit();
    } catch (e) { toast(e.message || String(e)); }
  });
  // not found where it should be, but on a slot the walk never comes to (a free one): pick that slot in the storage
  q("[data-aelse]", (b) => {
    const sp = allSpools().find((x) => x.id === +b.dataset.aelse); if (!sp) return;
    pick = { label: L("Tap the slot where {0} lies", `${sp.line} ${cname(sp)}`), product: sp, onPick: async (slot, force) => {
      await api(`api/spools/${sp.id}/move`, { method: "POST", body: { slot_id: slot, manual: true, force: !!force } });
      audit = await api("api/audit/confirm", { method: "POST", body: { spool_id: sp.id, found_at: slot } });
      toast(L("Booked to {0}", slot)); await refresh(); openOpt("audittool"); drawAudit(); } };
    showView("storage"); markPick();
  });
  // gone for good (lost, given away): delete it, the counter of empty spools stays
  q("[data-adel]", async (b) => {
    const sp = allSpools().find((x) => x.id === +b.dataset.adel); if (!sp) return;
    if (!await askConfirm(esc(L("Delete {0} permanently?", `${sp.line} ${cname(sp)}`)) +
      `<span class="dlgnote">${esc(L("Meant for spools added by mistake or given away. Unlike “Empty”, the counter of empty spools does not change and the spool disappears from storage and statistics. A backup is made first."))}</span>`,
      { ok: L("Delete"), danger: true, html: true, title: L("Delete spool") })) return;
    try { await api(`api/spools/${sp.id}`, { method: "DELETE" }); await refresh(); drawAudit(); toast(L("Spool deleted")); } catch (e) { toast(e.message || String(e)); }
  });
  q("[data-aempty]", async (b) => {
    const sp0 = allSpools().find((x) => x.id === +b.dataset.aempty);
    if (SET().ask_empty !== false && !await askEmpty(esc(L("Mark spool as empty?")) + emptyHint(sp0 && countsEmpty(sp0) ? 1 : 0) + NOASK, { ok: L("Empty"), danger: true, html: true })) return;
    try { await api(`api/spools/${b.dataset.aempty}/empty`, { method: "POST" }); await refresh(); drawAudit(); } catch (e) { toast(e.message || String(e)); }
  });
}
$("#auditstart").onclick = async () => {
  // in the middle of tidying up, the scans would go to the check instead: first finish that (as for the bulk inventory)
  if (TIDY) { toast(L("First put away the spools of the last tidy-up.")); return tidyOpen(); }
  if (SORT.on) { if (!SORT.target && sortMoved().length) return toast(L("Apply or discard your changes first.")); await sortEnd(false); }
  // the stock check ends a running bulk inventory: its scanned spools would be lost, so ask (as "Cancel" there does)
  const n = batch.active ? batch.items.length : 0;
  if (n && !(await ask(Lp(n, "{0} scanned spool is not stored yet. It is dropped.", "{0} scanned spools are not stored yet. They are dropped."),
    { title: L("Cancel bulk inventory?"), ok: L("Discard"), cancel: L("Keep scanning"), danger: true }))) return;
  auditReport = false;
  // already running (started on another page): the page joins it instead
  try { audit = await api("api/audit/start", { method: "POST", body: { drop_batch: n > 0 } }); }
  catch (e) { toast(e.message); audit = await api("api/audit").catch(() => audit); }
  drawAudit();
};
api("api/audit").then((a) => { audit = a; drawAudit(); }).catch(() => {});

