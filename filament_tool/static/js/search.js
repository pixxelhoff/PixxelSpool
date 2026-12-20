// Clicks and search
// ------------------------------------------------------------ clicks, search, live updates
document.addEventListener("click", async (e) => {
  const target = e.target.closest("[data-slot], [data-spool]");
  if (!target || !target.closest("#storage, #ams, .pext")) return;
  if (selMode && target.closest("#storage")) {
    const sid = e.target.closest("[data-spool]")?.dataset.spool;
    if (sid) { sel.has(sid) ? sel.delete(sid) : sel.add(sid); markSel(); }
    return;
  }
  if (pick) {
    const slotEl = e.target.closest("[data-slot]");
    if (!slotEl) return;
    const p = pick, sid = slotEl.dataset.slot;
    const other = p.swapFor && slotEl.matches(".slot:not(.free)") && overview.slots.find((x) => x.id === sid)?.spools.find((o) => o.in_cabinet);
    // #131: "Move" a spool from the reserve onto a storage slot while its color already has a place there: ask, as in
    // sort mode (#128), instead of failing with "already in the storage"
    const clash = p.swapFor && !p.swapFor.in_cabinet && colorClash(p.swapFor, sid, other?.id);
    // the spool there sits on the slot locked for its color: it stays unless the lock is lifted
    if (other && p.swapFor && other.id !== p.swapFor.id && !await askKept(slotById(sid), other)) return;
    // a slot locked for something else: ask first (cancelled = stays in pick mode)
    const who = p.swapFor || p.product; let force = who && other?.id !== p.swapFor?.id ? await lockOk(sid, who, other) : false;
    if (force === null) return;
    if (!force && other && other.id !== p.swapFor.id && p.swapFor.slot_id && p.unlocked !== p.swapFor.slot_id) { force = await lockOk(p.swapFor.slot_id, other, p.swapFor.in_cabinet && other.in_cabinet ? p.swapFor : null); if (force === null) return; }
    const fx = force ? ":force" : "";
    if (clash) {
      const a = p.swapFor, v = await askColorClash(a, clash, sid);
      if (!v) return;      // stays in pick mode
      pick = null; markPick();
      try {
        if (v === "swap") await spoolAction(a, "swapwith:" + clash.holder.id);
        else {
          await api(`api/spools/${clash.holder.id}/reserve`, { method: "POST" });
          if (other) await spoolAction(a, "swapwith:" + other.id + fx);
          else await p.onPick(sid, force);
        }
      } catch (err) { toast(tr(err.message)); }
      await refresh();
      return;
    }
    if (other && other.id !== p.swapFor.id) {
      const a = p.swapFor;
      if (!await askConfirm(L("Swap {0} ({1}) and {2} ({3})?", `${a.line} ${cname(a)}`, a.slot_id || "–", `${other.line} ${cname(other)}`, sid),
        { title: L("Place is taken"), ok: L("Swap") })) return;      // stays in pick mode: another slot can be chosen
      pick = null; markPick();
      try { await spoolAction(a, "swapwith:" + other.id + fx); } catch (err) { toast(tr(err.message)); }
      return;
    }
    pick = null; markPick();
    try { await p.onPick(sid, force); } catch (err) { toast(err.message); }
    return;
  }
  const spoolId = e.target.closest("[data-spool]")?.dataset.spool;
  if (spoolId) return showSpool(await api(`api/spools/${spoolId}`));
  const lk = e.target.closest("#storage [data-locked]"), lsl = lk && !SORT.on && slotById(lk.dataset.slot);
  if (lsl?.lock) lockedSlot(lsl);
  const kp = e.target.closest("#storage [data-kept]"), ksl = kp && !SORT.on && slotById(kp.dataset.slot);
  if (ksl?.keep) keptSlot(ksl);
});
// an empty slot kept free for a color on the way was tapped: what it waits for, and letting it go
async function keptSlot(sl) {
  const p = sl.keep;
  const v = await ask(`<div class="lockwhat">${sw(p)}<b>${esc(`${p.line} ${cname(p)}`)}</b></div>
    <p class="sub">${esc(L("This color is on the way. Tidying up kept the slot free for it: when the spool arrives and you scan it, it goes here. After that the slot is a normal slot again."))}</p>`,
    { html: true, block: true, cls: "simple stack", title: L("{0} is kept free", sl.id), ok: L("Got it"), noCancel: true, extra: [{ label: L("Release the slot"), value: "off" }] });
  if (v !== "off") return;
  try { await api("api/slots/keep", { method: "POST", body: { remove: [sl.id] } }); await refresh(); toast(L("The slot is free for every color again.")); }
  catch (e) { toast(tr(e.message)); }
}
document.addEventListener("keydown", (e) => { if ((e.key === "Enter" || e.key === " ") && e.target.matches?.("[data-locked], [data-kept]")) { e.preventDefault(); e.target.click(); } });

let searchT, searchN = 0;
$("#q").addEventListener("input", () => {
  clearTimeout(searchT);
  searchT = setTimeout(async () => {
    const q = $("#q").value, ul = $("#results"), no = ++searchN;
    if (!q.trim()) { ul.hidden = true; highlight(null); return; }
    const res = await api(`api/search?q=${encodeURIComponent(q)}`);
    if (no !== searchN) return;       // an answer that came late
    const own = res.spools.map((s) => `<li data-id="${s.id}">${sw(s)}<span>${title(s)}
      <span class="sub">${esc(s.bambu_no ?? "")}${s.status === "in_use" ? " · " + T("in_use") : ""}</span></span>
      <span class="loc">${esc(s.slot_id ?? "–")}</span></li>`);
    const miss = res.missing.map((p) => `<li class="miss">${sw(p)}<span>${title(p)}
      <span class="sub">${esc(p.bambu_no ?? "")}</span></span><span class="loc sub">${T("notOwned")}</span></li>`);
    ul.innerHTML = own.concat(miss).join("") || `<li class="sub">${T("nothing")}</li>`;
    ul.hidden = false;
    // only one hit: jump to its slot; several: the user picks one from the list
    if (res.spools.length === 1) highlight(res.spools[0].slot_id, true, res.spools[0].id); else highlight(null);
  }, 150);
});
$("#results").addEventListener("click", async (e) => {
  const li = e.target.closest("li[data-id]");
  if (!li) return;
  $("#results").hidden = true;
  if (view !== "storage") showView("storage");
  showSpool(await api(`api/spools/${li.dataset.id}`));
});
// short placeholder at rest, the full hint while the field has focus
$("#q").addEventListener("focus", () => { $("#q").placeholder = T("searchLong"); sizeSearch(); });
// medium widths: the opened field covers exactly the bar next to it (magnifier up to the end of the tabs)
function sizeSearch() {
  const s = $(".search"), n = $("#nav"), w = n.getBoundingClientRect().right - s.getBoundingClientRect().left;
  if (w > 200) s.style.setProperty("--grp", Math.round(w) + "px");
}
addEventListener("resize", () => sizeSearch());
$("#q").addEventListener("blur", () => { $("#q").placeholder = T("search"); });
// clearing the search (× button or Esc): empty field, no results, no highlighted slot, field closed
function clearSearch() {
  clearTimeout(searchT); $("#q").value = ""; $("#results").hidden = true; $("#qclear").hidden = true; highlight(null); $("#q").blur();
}
$("#q").addEventListener("keydown", (e) => { if (e.key === "Escape") clearSearch(); });
$("#q").addEventListener("input", () => { $("#qclear").hidden = !$("#q").value; });
$("#qclear").addEventListener("pointerdown", (e) => e.preventDefault());   // keep the focus until the click (the field would collapse first)
$("#qclear").onclick = clearSearch;
// Cmd/Ctrl+K or "/" opens the search from anywhere ("/" only when not typing in a field)
const typing = (el) => el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
document.addEventListener("keydown", (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); $("#q").focus(); return; }
  if (e.key === "/" && !e.metaKey && !e.ctrlKey && !e.altKey && !typing(document.activeElement) && !document.querySelector(".dlgwrap")) {
    e.preventDefault(); $("#q").focus();
  }
});
// arrow keys move through the search results, Enter opens the marked one
$("#q").addEventListener("keydown", (e) => {
  const ul = $("#results"); if (ul.hidden || !["ArrowDown", "ArrowUp", "Enter"].includes(e.key)) return;
  const items = [...ul.querySelectorAll("li[data-id], li.miss")]; if (!items.length) return;
  let i = items.findIndex((li) => li.classList.contains("kbd"));
  if (e.key === "Enter") { if (i >= 0 && items[i].dataset.id) { e.preventDefault(); items[i].click(); } return; }
  e.preventDefault();
  i = e.key === "ArrowDown" ? (i + 1) % items.length : (i <= 0 ? items.length - 1 : i - 1);
  items.forEach((li, k) => li.classList.toggle("kbd", k === i));
  items[i].scrollIntoView({ block: "nearest" });
});

