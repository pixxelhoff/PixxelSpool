// Moving spools by hand in the storage
// #85: taken out of the AMS and the AMS last reported 0 % -> most likely used up, not to be put back
// or the printer said so: it ran out during a print
function usedUp(sp) { return sp.status === "in_use" && (sp.remain_pct === 0 || !!sp.ran_out); }
function matTag(line) {
  return line ? `<span class="mat">${esc(line)}</span>` : "";
}
// beta.2: on a computer (mouse) spools can be sorted by dragging, but only after "Sort" is switched on. Moves (free slot)
// and swaps (taken slot) are only planned and shown; nothing changes until "Apply" (#23: too easy to move by accident)
const DRAG = matchMedia("(hover: hover) and (pointer: fine)");
const SORT = { on: false, ops: [], start: new Map() };
let dragId = null;
function sortApplyOp(op) {   // planned change on the local copy of the slots (also replayed after every refresh)
  const sl = overview.slots, from = sl.find((x) => x.spools.some((s) => s.id === op.id)), to = sl.find((x) => x.id === op.slot);
  if (!from || !to || from === to) return;
  const sp = from.spools.find((s) => s.id === op.id);
  const a = from.lock, b = to.lock, own = (k, x) => k?.product && k.product.id === x?.product_id;
  if (from.kind === "cabinet" && to.kind === "cabinet") {     // a lock for its color goes along (server: _carry_locks)
    const ot = op.kind === "swap" ? to.spools.find((s) => s.id === op.other) : null, ga = own(a, sp) && (!b || own(b, ot)), gb = own(b, ot) && (!a || own(a, sp));
    if (ga || gb) { to.lock = ga ? a : undefined; from.lock = gb ? b : undefined; }
  }
  if (op.kind === "swap") {
    const ot = to.spools.find((s) => s.id === op.other); if (!ot) return;
    from.spools = from.spools.map((s) => (s === sp ? ot : s)); to.spools = to.spools.map((s) => (s === ot ? sp : s));
    ot.slot_id = from.id;
  } else {
    from.spools = from.spools.filter((s) => s !== sp); to.spools = [...to.spools, sp];
  }
  sp.slot_id = to.id;
}
const sortReplay = () => { if (SORT.target) tidyApplyLocal(SORT.target); SORT.ops.forEach(sortApplyOp); };
// the order PixxelSpool suggests (spool id -> slot) shown on the local copy of the slots, like planned drags
function tidyApplyLocal(target) {
  const where = new Map(overview.slots.flatMap((sl) => sl.spools.map((sp) => [sp.id, [sl, sp]])));
  const moving = [];
  for (const [id, to] of Object.entries(target)) {
    const e = where.get(+id); if (!e || e[0].id === to) continue;
    e[0].spools = e[0].spools.filter((x) => x !== e[1]); moving.push([e[1], to]);
  }
  for (const [sp, to] of moving) { const t = overview.slots.find((x) => x.id === to); if (t) { t.spools = [...t.spools, sp]; sp.slot_id = to; } }
}
// #55: the count and the marks show the net result: a spool moved there and back again is no change
// "Before" only shows the storage as it is: the moves of the plan stay (counted from the last "After")
const sortMoved = () => SORT.before && SORT.movedAfter ? SORT.movedAfter : (SORT.movedAfter = overview.slots.flatMap((sl) => sl.spools.filter((s) => SORT.start.has(s.id) && SORT.start.get(s.id) !== sl.id)
  .map((s) => ({ id: s.id, slot: sl.id, from: SORT.start.get(s.id) }))));
function sortSummary() {        // "2 spools swapped, 1 spool moved"
  const m = sortMoved(), sw = m.filter((a) => m.some((b) => b.from === a.slot && b.slot === a.from)).length, mv = m.length - sw;
  return [sw ? Lp(sw, "{0} spool swapped", "{0} spools swapped") : "", mv ? Lp(mv, "{0} spool moved", "{0} spools moved") : ""].filter(Boolean).join(", ");
}
const sortTouched = () => new Set(sortMoved().flatMap((m) => [m.slot, m.from]));
const GEAR_SVG = '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.6 1.6 0 0 0-1-1.5 1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.6 1.6 0 0 0 1.5-1 1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 1.8.3H9a1.6 1.6 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0-.3 1.8V9a1.6 1.6 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1z"/></svg></svg>';
// "Arrange" in the storage head: suggest a new order, or move spools by hand
function ordMenu(off) {
  const m = $("#ordmenu"); if (!m) return;
  m.hidden = off;
  if (!m.firstChild) m.innerHTML = `<button type="button" class="morebtn small" aria-haspopup="menu">${L("Arrange")} ▾</button><div class="menu" role="menu" hidden>
    <button type="button" id="tidymode" role="menuitem">${L("Reorder")}<small>${L("PixxelSpool suggests a new order for the storage")}</small></button>
    <button type="button" id="bulkmode" role="menuitem">${L("Store many spools")}<small>${L("Scan new spools, PixxelSpool finds their slots")}</small></button>
    <button type="button" id="sortmode" role="menuitem">${L("Move")}</button>
    <button type="button" id="lockview" role="menuitemcheckbox" aria-checked="false">${L("Highlight locked slots")}</button>
    <button type="button" id="unscanview" role="menuitemcheckbox" aria-checked="false" hidden></button></div>`;
}
// Arrange › Show locked slots: the locked ones stand out, all others fade (until switched off again)
function markLocks() {
  if (document.body.classList.contains("lockview") && tidyMode()) document.body.classList.remove("lockview");     // off while arranging: there the storage shows the new order
  const on = document.body.classList.contains("lockview");
  document.querySelectorAll("#cabs .slot[data-slot]").forEach((e) => e.classList.toggle("lk", on && !!slotById(e.dataset.slot)?.lock));
  const b = $("#lockview"); if (b) { b.setAttribute("aria-checked", on); b.classList.toggle("on", on); }
}
// one mode for arranging, the storage stays the work surface: 2 = preview, 3 = moving the spools, "move" = by hand
// 1 = scanning many spools (Store many spools)
const tidyMode = () => (batch.active && view === "storage" ? 1 : SORT.on ? (SORT.target ? 2 : "move") : TIDY && TIDY_OPEN ? 3 : 0);
let TIDY_OPEN = false, TIDY_LIST = false;
function tidySteps(cur) {
  // storing many spools: the same steps, the first is scanning (step 1 of "Reorder" is choosing the order)
  const bulk = (cur === 1 && tidyMode() === 1) || !!SORT.batch || !!TIDY?.batch;
  const st = bulk ? [[1, L("Scan")], [2, L("Preview")], [3, L("Put them away")]] : [[1, L("Arrangement")], [2, L("Preview")], [3, L("Move the spools")]];
  return `<ol class="tsteps" aria-label="${esc(L("Step {0} of {1}", cur, 3))}">${st.map(([k, t]) => {
    const inner = `<i>${k < cur ? "✓" : k}</i><span>${esc(t)}</span>`;
    return `<li class="${k === cur ? "on" : k < cur ? "done" : ""}"${k === cur ? ' aria-current="step"' : ""}>${k === 1 && cur === 2 && !bulk ? `<button type="button" data-thset title="${esc(L("Settings"))}">${inner}</button>` : inner}</li>`;
  }).join("")}</ol>`;
}
// a bar that is no longer needed fades out instead of vanishing at once (then: when it is gone)
// a bar in the page flow (not a floating one) also folds away / opens: the content below glides instead of jumping
const inFlow = (el) => !/fixed|absolute/.test(getComputedStyle(el).position);
function foldAnim(el, open) {
  const cs = getComputedStyle(el), h = el.offsetHeight, full = { height: h + "px", paddingTop: cs.paddingTop, paddingBottom: cs.paddingBottom, marginBottom: cs.marginBottom },
    none = { height: "0px", paddingTop: "0px", paddingBottom: "0px", marginBottom: "0px" };
  el.style.overflow = "hidden";
  const a = el.animate(open ? [none, full] : [full, none], { duration: 280, easing: "cubic-bezier(.2,.8,.3,1)", fill: open ? "none" : "forwards" });
  if (open) a.finished.then(() => (el.style.overflow = ""), () => {});
  return a;
}
function fadeHide(el, then) {
  if (el.hidden || el.classList.contains("fadeout")) return;
  el.classList.add("fadeout");
  el._fold?.cancel(); el._fold = !calmOn() && el.offsetHeight && inFlow(el) ? foldAnim(el, false) : null;
  clearTimeout(el._fade); el._fade = setTimeout(() => { el.hidden = true; el.classList.remove("fadeout"); el._fold?.cancel(); el._fold = null; el.style.overflow = ""; then?.(); }, 280);
}
function fadeShow(el) {
  const was = el.hidden || el.classList.contains("fadeout");
  clearTimeout(el._fade); el._fold?.cancel(); el._fold = null; el.style.overflow = "";
  el.classList.remove("fadeout"); el.hidden = false;
  // measured once the caller has filled it (same task, before the next frame)
  if (was && !calmOn()) queueMicrotask(() => { if (!el.hidden && el.offsetHeight && inFlow(el)) el._fold = foldAnim(el, true); });
}
// a bar that changes while it is shown: parts that stay are kept (a switch keeps its gliding knob), new parts fade in,
// and the bar grows or shrinks to its new size instead of jumping
function barSet(bar, html) {
  if (bar._html === html && bar.childElementCount) return;
  bar._html = html;
  const t = document.createElement("div"); t.innerHTML = html;
  const live = !calmOn() && !bar.hidden && !bar.classList.contains("fadeout") && bar.offsetHeight > 0;
  if (!live || !bar.childElementCount) { bar.replaceChildren(...t.childNodes); return; }
  const r0 = bar.getBoundingClientRect(), old = [...bar.children], labels = (g) => [...g.querySelectorAll(":scope > button")].map((b) => b.textContent).join("|");
  const fresh = [];
  const out = [...t.children].map((n, i) => {
    const o = old[i];
    if (o && o.outerHTML === n.outerHTML) return o;
    if (o && o.matches(".seg") && n.matches(".seg") && labels(o) === labels(n)) {     // the same switch: only the chosen button changes
      const ob = o.querySelectorAll(":scope > button"), nb = n.querySelectorAll(":scope > button");
      ob.forEach((b, j) => { if (b.className !== nb[j].className) b.className = nb[j].className; });
      return o;
    }
    fresh.push(n); return n;
  });
  bar.replaceChildren(...out);
  const r1 = bar.getBoundingClientRect();
  // in the flow above the storage the page follows instead of the bar growing slowly
  if (!keepPlace(bar, r1.height - r0.height) && (Math.abs(r1.height - r0.height) > 1 || Math.abs(r1.width - r0.width) > 1)) {
    bar.style.overflow = "hidden";
    bar.animate([{ height: r0.height + "px", width: r0.width + "px" }, { height: r1.height + "px", width: r1.width + "px" }], { duration: 300, easing: "cubic-bezier(.2,.8,.3,1)" })
      .finished.then(() => (bar.style.overflow = ""), () => {});
  }
  fresh.forEach((n) => n.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 240, easing: "ease" }));
}
// a bar in the flow above the storage (Select, Move: sticky) that changes its height pushes the spools down or pulls
// them up under the finger, the next tap hit another spool: the page scrolls by as much instead. True if it did.
function keepPlace(bar, d) {
  if (Math.abs(d) <= 1 || bar.hidden || getComputedStyle(bar).position !== "sticky") return false;
  window.scrollBy({ top: d, behavior: "instant" });
  return true;
}
// arranging (preview, moving the spools) hides the head and the boxes above the storage: the storage stays where it is
// on the screen, the page scrolls by what came or went above it, and what comes back fades in
function arrangeTo(on) {
  if (document.body.classList.contains("arranging") === on) return;
  const ref = $("#cabs"), y0 = view === "storage" && ref?.offsetHeight ? ref.getBoundingClientRect().top : null;
  document.body.classList.toggle("arranging", on);
  if (y0 != null) { const d = ref.getBoundingClientRect().top - y0; if (Math.abs(d) > 1) window.scrollBy({ top: d, behavior: "instant" }); }
  if (!on && !calmOn()) document.querySelectorAll("header, #tabbar, #today, #returns, #jobnote, #drynote, #ordmenu, #selmode")
    .forEach((e) => e.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 320, easing: "ease" }));
}
function drawModeBar() {
  const m = tidyMode();
  // moving spools by hand works like "Select": one bar above the storage, the page stays as it is; the preview and
  // moving the spools of tidying up are a work surface of their own (head bar, bar at the bottom)
  const surface = !!m && m !== "move";
  arrangeTo(surface); document.body.classList.toggle("moving", m === "move");
  let bar = $("#modebar");
  if (!bar) {
    bar = document.createElement("div"); bar.id = "modebar"; bar.className = "modebar"; document.body.append(bar);
    // a long button text in two lines makes the bar higher than the head it stands for: the page moves down by as much (--modeh in style.css)
    if (window.ResizeObserver) new ResizeObserver(() => document.documentElement.style.setProperty("--modeh", `${bar.offsetHeight}px`)).observe(bar);
  }
  const n = sortMoved().length;
  const btn = ([k, t, cls = ""]) => `<button type="button" class="${cls}" ${k}>${esc(t)}</button>`;
  // ROB-9: on phones "Stop tidying" / "Stop putting away" is just "End", so the bar stays one line
  const endBtn = (t) => `<button type="button" class="link" data-tidyend aria-label="${esc(t)}"><span class="mlong">${esc(t)}</span><span class="mshort" aria-hidden="true">${esc(L("End"))}</span></button>`;
  if (!surface) fadeHide(bar, () => { bar.innerHTML = ""; bar._html = ""; });
  else { const bulk = !!SORT.batch; fadeShow(bar); barSet(bar, `<span class="ml">${m === 3 ? endBtn(TIDY?.batch ? L("Stop putting away") : L("Stop tidying")) : btn(m === 1 ? ["data-bcancel", L("Cancel"), "link"] : ["data-sortx", bulk ? L("Later") : L("Cancel"), "link"])}</span>
    <span class="mm">${m === "move" ? `<b>${esc(L("Move"))}</b>` : tidySteps(m)}</span>
    <span class="mr">${m === 1 ? (batch.items.length ? btn(["data-bnext", L("Next"), "primary"]) : "")
      : btn(m === 3 ? ["data-tidyclose", L("Later"), "link"]
      : m === 2 ? (n ? ["data-tidygo", bulk ? L("Put them away") : L("Move the spools"), "primary"] : bulk ? ["data-bdone", L("Done"), "link strong"] : ["data-tidykeep", L("Done"), "link strong"])
      : n ? ["data-sortok", L("Apply"), "primary"] : ["data-sortx", L("Done"), "link strong"])}</span>`); }
  // tidying up was left for later: a small pill brings you back
  let pill = $("#tidypill");
  if (!pill) { pill = document.createElement("button"); pill.type = "button"; pill.id = "tidypill"; pill.className = "tidypill"; pill.dataset.tidyopen = ""; document.body.append(pill); }
  if (!TIDY || TIDY_OPEN || SORT.on) fadeHide(pill, barRoom); else { fadeShow(pill); barRoom(); }
  if (TIDY && !TIDY_OPEN && !SORT.on) pill.innerHTML = `<span class="dot"></span><b>${esc(TIDY.batch ? L("Put them away") : L("Move the spools"))}</b><span>${esc(TIDY.mode === "empty" ? L("{0} of {1} put away", TIDY.placed.length, TIDY.fin.length) : L("{0} of {1} done", TIDY.done.length, TIDY.steps.length))}</span><span class="chev">›</span>`;
}
function drawSortBar() {
  document.body.classList.toggle("sorting", SORT.on);
  drawModeBar();
  const m = tidyMode();
  const bar = $("#sortbar"); if (!bar) return;
  document.body.classList.toggle("tidyprev", m === 2 && !SORT.before);
  if (!m) { fadeHide(bar, () => { bar.innerHTML = ""; bar._html = ""; bar.classList.remove("preview", "work"); }); return; }
  fadeShow(bar);
  // from the preview to moving the spools: the bar changes its look, its new content fades in
  if (bar.classList.contains("work") !== (m === 3 || m === 1)) bar._html = "";
  bar.classList.toggle("preview", m === 2); bar.classList.toggle("work", m === 3 || m === 1);
  if (m === 1) { barSet(bar, manyCard()); return; }
  if (m === 3) { barSet(bar, tidyCard()); return; }
  const n = sortMoved().length;
  const selSp = SORT.sel != null && overview.slots.flatMap((x) => x.spools).find((x) => x.id === SORT.sel);
  if (m === "move") {      // the same bar as "Select": what to do (or what changed) on the left, the buttons on the right
    barSet(bar, `<b>${n ? esc(sortSummary())
      : selSp ? `${esc(cname(selSp))} ${esc(L("selected: tap the slot where it should go."))}`
      : esc(DRAG.matches ? L("Drag a spool onto its new slot. A spool there swaps.") : L("Tap a spool, then the slot where it should go. A spool there swaps."))}</b>
      <span class="selacts">${n ? `<button type="button" data-sortx>${L("Discard")}</button><button type="button" class="on" data-sortok>${L("Apply")}</button>`
        : `<button type="button" class="on" data-sortx>${L("Done")}</button>`}</span>`);
    return;
  }
  // placed by you: only what the plan really follows (a slot that is not free, or "only into free slots" with an older spool, is not)
  const fixedN = Object.entries(SORT.pin || {}).filter(([k, v]) => SORT.target?.[k] === v).length + (SORT.hold || []).length, tightNames = (SORT.tight || []).join(", ");
  // storing many spools: how many new ones go to a slot, how many of the storage move along, how many more come from the
  // reserve, how many new ones stay in the reserve
  const bulk = SORT.batch, moving = new Set(sortMoved().map((x) => x.id)), newN = bulk ? bulk.ids.filter((id) => moving.has(id)).length : 0;
  const fromRes = bulk ? [...moving].filter((id) => !bulk.ids.includes(id) && slotById(SORT.start.get(id))?.kind !== "cabinet").length : 0;
  const along = bulk ? moving.size - newN - fromRes : 0, stay = bulk ? bulk.ids.length - newN : 0, gapsMode = bulk?.mode === "gaps";
  const notes = [
    selSp ? `<b>${esc(cname(selSp))}</b> ${esc(L("selected: tap the slot where it should go."))}` : "",
    !selSp && !SORT.before && fixedN ? esc(Lp(fixedN, "{0} spool placed by you.", "{0} spools placed by you.")) : "",
    SORT.tight?.length && !SORT.step1 ? esc((SORT.how?.by || "line") === "line" ? L("{0}: not enough levels for one line each, lines share levels there.", tightNames)
      : L("{0}: not enough levels for one block each, blocks share levels there.", tightNames)) : "",
    SORT.res && !SORT.step1 && !bulk ? esc(Lp(SORT.res, "{0} of them comes from the reserve.", "{0} of them come from the reserve.")) : "",
    bulk && stay ? esc(Lp(stay, "{0} new spool stays in the reserve.", "{0} new spools stay in the reserve.")) : "",
    // spools from the reserve the plan has no free slot for (the dialog offered to sort them in)
    !bulk && SORT.left && !SORT.before ? esc(Lp(SORT.left, "{0} spool stays in the reserve: there is no free slot for it.", "{0} spools stay in the reserve: there is no free slot for them.")) : "",
    !bulk && SORT.leftOrd && !SORT.before ? esc(Lp(SORT.leftOrd, "{0} ordered color finds no free slot yet.", "{0} ordered colors find no free slot yet.")) : "",
  ].filter(Boolean);
  const head = bulk ? (newN || along || fromRes ? [newN ? Lp(newN, "{0} new spool goes to its slot.", "{0} new spools go to their slots.") : "",
    along ? Lp(along, "{0} spool of the storage moves along.", "{0} spools of the storage move along.") : "",
    fromRes ? Lp(fromRes, "{0} more spool comes from the reserve.", "{0} more spools come from the reserve.") : ""].filter(Boolean).join(" ") : L("Everything is already in order."))
    : n ? Lp(n, "{0} spool moves.", "{0} spools move.") : L("Everything is already in order.");
  barSet(bar, `${bulk ? `<div class="bmode"><span class="seg on-always" role="group"><button type="button" data-bmode="gaps" class="${gapsMode ? "on" : ""}">${L("Only into free slots")}</button><button type="button" data-bmode="all" class="${gapsMode ? "" : "on"}">${L("Order anew")}</button></span>
      <span class="sub">${esc(gapsMode ? L("The storage stays as it is, the new spools have a frame.") : bulk.custom ? L("The whole storage in order, sorted the way you chose.") : L("The whole storage in order, sorted as it is now."))}</span></div>` : ""}
    ${notes.length ? `<div class="gnotes sub">${notes.join("<br>")}</div>` : ""}
    <span class="seg on-always tbab" role="group"><button type="button" data-thab="1" class="${SORT.before ? "on" : ""}">${L("Before")}</button><button type="button" data-thab="0" class="${SORT.before ? "" : "on"}">${L("After")}</button></span>
    <span class="grow"><b>${esc(head)}</b>
      <span class="sub">${esc(SORT.before ? L("This is how it looks now.") : L("Not quite right? Tap a spool, then the slot where it should go."))}</span></span>
    ${selSp ? tidySelBtn(selSp) : ""}
    ${gapsMode ? "" : `<button type="button" class="small iconbtn" data-thset title="${esc(L("Settings"))}" aria-label="${esc(L("Settings"))}">${GEAR_SVG}</button>`}`);
}
async function sortEnd(apply) {
  if (SORT.batch) { SORT.batch = null; manyForget(); toast(L("The new spools wait in the reserve. Arrange › Reorder puts them in their slots.")); }
  const ops = sortMoved().length ? SORT.ops : [], n = sortMoved().length, said = sortSummary(); SORT.on = false; SORT.ops = []; SORT.target = null;
  SORT.how = null; SORT.pin = {}; SORT.hold = []; SORT.sel = null; SORT.before = false; SORT.step1 = false;
  if (apply && ops.length) {
    // the grid already shows the new order: it stays as it is while the changes are saved one by one, else the
    // spools would be seen wandering step by step
    let failed = false; FROZEN = true; drawSortBar();
    document.querySelectorAll("#storage .slot.sorted, #storage .slot.picked").forEach((t) => t.classList.remove("sorted", "picked"));
    for (const [i, op] of ops.entries()) {
      try {     // a lock is lifted together with the move: when the move fails, it stays
        const un = op.unlock ? { unlock: op.unlock } : {};
        if (op.kind === "swap") await api(`api/spools/${op.id}/swapwith`, { method: "POST", body: { other: op.other, force: !!op.force, ...un } });
        else await api(`api/spools/${op.id}/move`, { method: "POST", body: { slot_id: op.slot, manual: true, force: !!op.force, ...un } });
      } catch (err) {
        toast(`${tr(err.message).replace(/([^.!?…])$/, "$1.")} ${Lp(ops.length - i, "{0} change was not saved.", "{0} changes were not saved.")}`); failed = true; break;
      }
    }
    FROZEN = false;
    if (!failed && n) toast(said);
  }
  drawSortBar(); await refresh();
}
document.addEventListener("click", (e) => {
  if (e.target.closest("#lockview")) {
    const n = overview.slots.filter((x) => x.lock).length, on = !document.body.classList.contains("lockview");
    if (on && !n) {     // nothing to highlight: what locking is and how it works, instead of a short message
      const way = (ico, t, how) => `<li><span class="lhico">${ico}</span><span><b>${esc(t)}</b><small>${esc(how)}</small></span></li>`;
      ask(`<div class="lhhead"><span class="lhbig">${LOCK_ICO}</span><p>${esc(L("No slot is locked yet."))}</p></div>
        <p class="sub lhwhy">${esc(L("A locked slot waits for one color or for every color of a line, even when the spool is empty. When tidying up, the spool stays there, and no other color is put there."))}</p>
        <h4 class="lhh">${esc(L("How to lock a slot"))}</h4><ul class="lockhow">
        ${way(LOCK_ICO, L("One spool"), L("Tap it, then “…” › Lock slot"))}
        ${way('<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="8" height="8" rx="2"/><rect x="13" y="3" width="8" height="8" rx="2"/><rect x="3" y="13" width="8" height="8" rx="2"/><path d="M15 17l2 2 4-4"/></svg>', L("Several at once"), L("Select, tap the spools, then Lock slot"))}
        ${way('<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="2.5"/><path d="M3 9h18M3 15h18M9 3v18M15 3v18"/></svg>', L("A whole storage"), L("Options › Storage › “Does every color keep its slot here?”"))}</ul>`,
        { html: true, block: true, cls: "simple stack lockhelp", title: L("Lock slots"), noCancel: true, ok: L("Got it") });
      return;
    }
    if (on && UNSCAN) unscanOn(false);      // one highlight at a time
    document.body.classList.toggle("lockview", on); markLocks();
    if (on) toast(Lp(n, "{0} slot is locked", "{0} slots are locked"), { label: L("Hide"), run: () => { document.body.classList.remove("lockview"); markLocks(); } });
    return;
  }
  if (e.target.closest("#sortmode")) {
    if (SORT.on) { sortEnd(false); return; }
    if (TIDY) return tidyOpen();
    SORT.on = true; SORT.ops = []; SORT.start = new Map(overview.slots.flatMap((sl) => sl.spools.map((s) => [s.id, sl.id])));
    drawSortBar(); drawStorage(); return;
  }
  if (e.target.closest("[data-sortx]")) { if (SORT.batch) manyLater(); else sortEnd(false); }
  if (e.target.closest("[data-sortok]")) sortEnd(true);
  if (e.target.closest("[data-tidy], #tidymode")) { if (SORT.on && !SORT.target && sortMoved().length) return toast(L("Apply or discard your changes first."));
    if (TIDY) return tidyOpen(); tidyStart(); }
  if (e.target.closest("[data-tidygo]")) tidyGo();
  if (e.target.closest("[data-tidykeep]")) keepOrdered().then(() => sortEnd(false));     // nothing moves: the slots for colors on the way are kept all the same
  if (e.target.closest("[data-thset]")) tidyStart(SORT.cab || "");
  if (e.target.closest("[data-thhold]")) tidyHoldSel();
  if (e.target.closest("[data-thlock]")) tidyLockSel();
  // "Before" / "After": the storage crossfades from one to the other (drawStorage), the knob glides
  const ab = e.target.closest("[data-thab]"); if (ab && SORT.before !== (ab.dataset.thab === "1")) { SORT.before = ab.dataset.thab === "1"; SORT.sel = null; refresh().then(drawSortBar); }
});
document.addEventListener("change", (e) => {
  if (e.target.closest("[data-tidycab]")) SORT.cab = e.target.value;
  if (e.target.closest("[data-tidyres]")) { SORT.noRes = !e.target.checked; tidySuggest(SORT.cab || ""); }
});
// new spools were scanned into the reserve: put the whole storage in order with them, every spool is moved only once
// ids (BES-11, after a delivery): only these spools go into free slots, the rest of the storage stays as it is
async function sortIn(ids = null) {
  panel = null; render(); if (view !== "storage") showView("storage");
  SORT.on = true; SORT.ops = []; SORT.noRes = false; SORT.cab = ""; SORT.how = null; SORT.pin = {}; SORT.hold = []; SORT.step1 = false;
  SORT.start = new Map(overview.slots.flatMap((sl) => sl.spools.map((s) => [s.id, sl.id])));
  await tidySuggest("", ids?.length ? gapsHow(ids) : null);
}

