// The storage view: cabinets, levels, slots
function slotHtml(sl) {
  const sp = sl.spools[0];
  const k = sl.lock, locked = k && !(k.auto && sp && lockFits(k, sp));      // a storage with fixed slots: the lock only shows on empty ones
  if (!sp && k) {
    const hex = k.product?.hex;
    return `<div class="slot free locked${SORT.on && sortTouched().has(sl.id) ? " sorted" : ""}" data-slot="${sl.id}" data-locked${hex ? ` style="--lk:${esc(hex.slice(0, 7))}"` : ""} role="button" tabindex="0"
      title="${esc(L("{0} is locked for {1}.", sl.id, lockName(k)))}">${lockIco(k)}<span class="id">${sl.id}</span><span class="nm">${brkName(k.product ? cname(k.product) : k.line || "")}</span></div>`;
  }
  // kept free for a color on the way: in the preview the plan's slots, otherwise the ones kept since the last tidying up
  const ord = !sp && (SORT.on && SORT.target && !SORT.before ? SORT.ordered?.[sl.id] : sl.keep);
  if (ord) return `<div class="slot free ordered" data-slot="${sl.id}"${ord === sl.keep ? ` data-kept role="button" tabindex="0"` : ""}${ord?.hex ? ` style="--oc:${esc(ord.hex.slice(0, 7))}"` : ""} title="${esc(L("Kept free for a color on the way") + ": " + ord.line + " " + cname(ord))}"><span class="id">${sl.id}</span><span class="no">${esc(ord.bambu_no ?? "")}</span><span class="nm"><span class="onm">${esc(cname(ord))}</span><span class="ost">${esc(L("ordered"))}</span></span></div>`;
  if (!sp) return `<div class="slot free${SORT.on && sortTouched().has(sl.id) ? " sorted" : ""}" data-slot="${sl.id}"><span class="id">${sl.id}</span><span class="nm"></span></div>`;
  const cls = ["slot", SORT.on && sortTouched().has(sl.id) ? "sorted" : "", SORT.sel === sp.id ? "picked" : "",
    SORT.target && ((SORT.hold || []).includes(sp.id) || SORT.pin?.[sp.id]) ? "pinned" : "", sp.status === "in_use" ? "inuse" : "", sp.tray_uid ? "" : "unscanned",
locked ? "haslock" : "", contOf(sp) ? "hascont" : "", sp.ams_slot ? "ams" : "", sp.needs_return ? "toreturn" : "", sp.is_refill ? "refill" : ""].join(" ");
  const style = sp.hex ? `${swBg(sp)};${textOnSp(sp)}` : "";
  // a spool on the external holder is marked "Ext." instead of "AMS"
  return `<div class="${cls}" style="${style}" data-slot="${sl.id}" data-spool="${sp.id}"${SORT.on && DRAG.matches ? ' draggable="true"' : ""}${sp.ams_slot ? ` data-ams="${/^AMS /.test(sp.ams_slot) ? "AMS" : esc(L("Ext."))}"` : ""}
    title="${title(sp)} (${esc(sp.bambu_no ?? "–")}) · ${STATUS[sp.status]}${sp.ams_slot ? " · " + esc(amsBadge(sp)) : ""}${sp.needs_return ? " · " + T("toReturn") : ""}${sp.is_refill ? " · " + L("Refill (no spool)") : ""}${k ? " · " + esc(L("locked for {0}", lockName(k))) : ""}${contOf(sp) ? " · " + esc(L("lies in {0}", contName(contOf(sp)))) : ""}">
    ${sp.is_refill ? `<span class="hatch"></span>` : ""}${locked ? lockIco(k) : ""}${contIco(contOf(sp))}<span class="id">${sl.id}</span><span class="no">${esc(sp.bambu_no ?? "")}</span>
    ${matTag(sp.line)}<span class="nm">${brkName(cname(sp))}</span></div>`;
}
// collapsed cabinets (and the shelf with the spare spools), remembered per device
let cabClosed; try { cabClosed = new Set(JSON.parse(pref("cabClosed", "[]"))); } catch (e) { cabClosed = new Set(); }
const cabCount = (key) => overview.slots.filter((s) => s.kind === "cabinet" && s.cabinet === key).reduce((n, s) => n + s.spools.length, 0);
const foldBits = (key, n) => `<span class="foldn">${cabClosed.has(key) ? esc(Lp(n, "{0} spool", "{0} spools")) : ""}</span><span class="chev">›</span>`;
const NARROW_STORAGE = matchMedia("(max-width: 700px)");
const detailWide = () => /iPhone|iPod/.test(navigator.userAgent) || /Android.*Mobile/.test(navigator.userAgent);
NARROW_STORAGE.addEventListener?.("change", () => overview && drawStorage());
// #177: storage with a front and a back row per level: which rows the grid shows (remembered per storage and device)
const SLOT_BACK = 100;
const isBack = (slotId) => { const b = LET().back; return !!slotId && slotId.endsWith(b) && /\d/.test(slotId.at(-b.length - 1) || ""); };
const frontOf = (slotId) => isBack(slotId) ? slotId.slice(0, -LET().back.length) : null;
const depthView = (key) => pref("depth-" + key, "both");
const depthSeg = (c) => c.depth === 2 ? `<span class="seg on-always depthseg" data-depth="${esc(c.key)}">${[["front", L("Front row")], ["back", L("Back row")], ["both", L("Both rows")]].map(([v, t]) =>
  `<button data-dv="${v}" class="${depthView(c.key) === v ? "on" : ""}">${t}</button>`).join("")}</span>` : "";
document.addEventListener("click", (e) => {
  const b = e.target.closest(".depthseg [data-dv]"); if (!b) return;
  e.stopPropagation(); setPref("depth-" + b.closest(".depthseg").dataset.depth, b.dataset.dv); drawStorage();
}, true);
// the slot grid of one storage (also used for the preview in "Set up storage"); dv: which rows of a two-row storage
// #177: two rows per level: the back row above the front row (as seen from the front), or only one of them
function cabGrid(c, slots, dv, attrs = "") {
  const rows = Array.from({ length: +c.rows || 0 }, (_, k) => k + 1);
  const wide = c.per_row > 6, half = Math.ceil(c.per_row / 2);
  // option "beside": upper and lower part side by side, each with a heading; fitCabs stacks them again when too narrow
  const beside = c.lower_beside && c.lower_from > 1 && c.lower_from <= c.rows;
  const zone = (a, b, cls = "") => `<div class="zonesep${cls}">${esc(L(c.unit === "level" ? "Level" : c.unit === "box" ? "Box" : "Rod"))} ${rowLab(c, a)}${b > a ? "–" + rowLab(c, b) : ""}</div>`;
  const line = (r, back, low) => {
    // every position of the widest level: a removed slot or a shorter level leaves an empty space
    const by = new Map(slots.filter((s) => s.row === r && (s.pos > SLOT_BACK) === back).map((s) => [back ? s.pos - SLOT_BACK : s.pos, s]));
    const ss = Array.from({ length: c.per_row }, (_, k) => by.get(k + 1) || null);
    const so = (x) => slotOpt(c, r, x.pos);
    const lab = rowLab(c, r) + (back ? LET().back : c.depth === 2 && dv === "both" ? LET().front : "");
    const tip = `${L(c.unit === "level" ? "Level" : c.unit === "box" ? "Box" : "Rod")} ${rowLab(c, r)}${c.depth === 2 ? " · " + L(back ? "back" : "front") : ""}`;
    return `<div class="rowlabel${low ? " lower" : ""}${back ? " backlab" : c.depth === 2 && dv === "both" ? " frontlab" : ""}" title="${esc(tip)}">${lab}</div>` +
      ss.map((s, i) => (wide && i === half ? `<div class="rowlabel split"></div>` : "") + (!s ? `<div class="slotgap" aria-hidden="true"></div>` :
        slotHtml(s).replace('class="', `class="${low ? "lower " : ""}${back ? "back " : c.depth === 2 && dv === "both" ? "front " : ""}${so(s).dry ? "drybox " : ""}`)
          .replace('<span class="id">', so(s).dry ? `${DROP_ICO}<span class="id">` : '<span class="id">')
          .replace('<span class="nm"></span>', so(s).mats?.length ? `<span class="nm">${esc(so(s).mats.map(matName).join(", "))}</span>` : '<span class="nm"></span>'))).join("");
  };
  const rowsHtml = (rs) => rs.map((r) => {
    const low = c.lower_from && r >= c.lower_from;
    return (!beside && c.lower_from && r === c.lower_from && r > 1 ? zone(r, c.rows) : "") +
      (dv !== "front" ? line(r, true, low) : "") + (dv !== "back" ? line(r, false, low) : "");
  }).join("");
  const gridCls = `grid ${wide ? "cabwide" : "cabnarrow"}`, gridSt = `style="--cols:${c.per_row};--half:${half}"`;
  return beside
    ? `<div ${attrs} class="cabbeside" ${gridSt}>` +
      `<div class="${gridCls}" ${gridSt}>${zone(1, c.lower_from - 1, " uphead")}${rowsHtml(rows.filter((r) => r < c.lower_from))}</div>` +
      `<div class="${gridCls}" ${gridSt}>${zone(c.lower_from, c.rows)}${rowsHtml(rows.filter((r) => r >= c.lower_from))}</div></div>`
    : `<div ${attrs} class="${gridCls}" ${gridSt}>${rowsHtml(rows)}</div>`;
}
var FROZEN = false;     // var: drawStorage can run before this line
// a copy of how it looked lies over the redrawn element and fades out: a crossfade without view transitions (those
// snapshot the glass bars, which lost their blur and jumped back at the end)
function ghostFade(el) {
  if (calmOn() || view !== "storage" || !el.offsetHeight || el.nextElementSibling?.classList.contains("ghostfade")) return;
  const g = el.cloneNode(true);
  // it keeps the id for the styles; it comes after the real one, so lookups by id still find the real one
  g.classList.add("ghostfade"); g.setAttribute("aria-hidden", "true"); g.inert = true;
  Object.assign(g.style, { position: "absolute", left: el.offsetLeft + "px", top: el.offsetTop + "px", width: el.offsetWidth + "px", margin: 0, pointerEvents: "none" });
  el.after(g);
  requestAnimationFrame(() => g.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 420, easing: "ease" }).finished.then(() => g.remove(), () => g.remove()));
  setTimeout(() => g.remove(), 1200);     // a page in the background runs no animations: never leave the copy lying there
}
function drawStorage() {
  if (FROZEN) return;
  document.body.classList.toggle("cabdetail", cabMode === "detail");
  // wide screens have no compact/detail difference: there the switch is just cabinet view / list
  // phones in landscape (iPhone Duo unfolded) also get compact/detail: wide cabinets have small tiles there too
  const narrow = NARROW_STORAGE.matches || detailWide(), shown = !narrow && cabMode === "detail" ? "compact" : cabMode;
  document.body.classList.toggle("detailable", narrow && !NARROW_STORAGE.matches);
  document.querySelectorAll("[data-mode]").forEach((b) => b.classList.toggle("on", b.dataset.mode === shown));
  document.querySelectorAll('[data-mode="compact"]').forEach((cb) => { cb.textContent = narrow ? T("viewCompact") : L("Grid"); });
  const asList = cabMode === "list" && !pick;          // choosing a slot needs the cabinet grid
  $("#spoollist").hidden = !asList;
  $("#cabmode").hidden = false; $("#selmode").hidden = false;
  ordMenu(asList || !CABS().length);   // every device: the order suggestion works without a mouse, dragging only with one
  $("#today").hidden = !$("#today .tchip");
  $("#cabs").hidden = asList;
  $("#ovhead").hidden = asList || !overview.slots.some((s) => s.kind === "overflow");
  const cabs = CABS();
  // phones: one "View" menu instead of the grid/list and front/back switches (they need a row of their own there)
  const viewMenu = (c) => `<span class="moremenu viewmenu"><button type="button" class="morebtn small" aria-haspopup="menu">${L("View")} ▾</button><div class="menu" role="menu" hidden>
    <div class="cabmode">${[["compact", narrow ? T("viewCompact") : L("Grid")], ...(c.per_row > 6 ? [["detail", T("viewDetail")]] : []), ["list", T("viewList")]].map(([m, t]) =>
      `<button data-mode="${m}" class="${shown === m ? "on" : ""}">${esc(t)}</button>`).join("")}</div>
    ${c.depth === 2 && shown !== "list" ? `<div class="depthseg" data-depth="${esc(c.key)}">${[["front", L("Front row")], ["back", L("Back row")], ["both", L("Both rows")]].map(([v, t]) =>
      `<button data-dv="${v}" class="${depthView(c.key) === v ? "on" : ""}">${t}</button>`).join("")}</div>` : ""}</div></span>`;
  $("#depth0")?.remove(); $("#view0")?.remove();
  if (asList) {
    $("#overflow").hidden = true;
    // phones: "View" next to "Select" in the list too, else there is no way back to the grid there
    if (cabs[0]) $("#selmode").insertAdjacentHTML("afterend", viewMenu(cabs[0]).replace('class="moremenu', 'id="view0" class="moremenu'));
    drawSpoolList();
    markPick(); markSel();
    return;
  }
  $("#cabtitle0").innerHTML = cabs[0] ? esc(cabTitle(cabs[0].key)) + climChip(cabs[0].key) + foldBits(cabs[0].key, cabCount(cabs[0].key)) : "";
  if (cabs[0] && !cabClosed.has(cabs[0].key) && cabs[0].depth === 2) $("#selmode").insertAdjacentHTML("beforebegin", depthSeg(cabs[0]).replace('class="seg', 'id="depth0" class="seg'));
  if (cabs[0] && !cabClosed.has(cabs[0].key)) $("#selmode").insertAdjacentHTML("afterend", viewMenu(cabs[0]).replace('class="moremenu', 'id="view0" class="moremenu'));
  $("#cabtitle0").className = "cabfold" + (cabs[0] && !cabClosed.has(cabs[0].key) ? " open" : "");
  if (cabs[0]) $("#cabtitle0").dataset.fold = cabs[0].key;
  // another stage of arranging (preview, before / after, moving, done): the old storage fades out over the new one
  const vkey = String(tidyMode()) + (SORT.before ? "b" : "");
  if ($("#cabs")._vkey != null && $("#cabs")._vkey !== vkey) { ghostFade($("#cabs")); $("#cabs").innerHTML = ""; }
  $("#cabs")._vkey = vkey;
  patchHtml($("#cabs"), cabs.map((c, ci) => {
    const slots = overview.slots.filter((s) => s.kind === "cabinet" && s.cabinet === c.key);
    const shut = cabClosed.has(c.key), wide = c.per_row > 6;
    // every cabinet gets the same view switch (it changes all cabinets at once)
    // grid/list switch only next to open cabinets
    return (ci ? `<div class="cabhead"><h2 class="cabfold${shut ? "" : " open"}" data-fold="${esc(c.key)}">${esc(cabTitle(c.key))}${climChip(c.key)}${foldBits(c.key, cabCount(c.key))}</h2><span class="cabtools">${shut ? "" : depthSeg(c) + `<button class="small selbtn">${L("Select")}</button>` + viewMenu(c) + $("#cabmode").outerHTML.replace(' id="cabmode"', "").replace(/ hidden(="")?/, "").replace(" nodetail", "").replace(/cabmode(?=[ "])/, wide ? "cabmode" : "cabmode nodetail")}</span></div>` : "") +
      cabGrid(c, slots, c.depth === 2 ? depthView(c.key) : "front", `id="cab-${esc(c.key)}" ${shut ? "hidden" : ""}`);
  }).join(""));
  $("#overflow").innerHTML = overview.slots.filter((s) => s.kind === "overflow").map((sl) =>
    `<div class="shelf" data-slot="${sl.id}"><b><span>${T("shelf", sl.cabinet, sl.row)}</span><span class="sub">${T("spools", sl.spools.length)}</span></b>` +
    sl.spools.map((sp) => `<div class="chip${SORT.on && SORT.start.has(sp.id) && SORT.start.get(sp.id) !== sl.id ? " sorted" : ""}${SORT.sel === sp.id ? " picked" : ""}" data-spool="${sp.id}"${SORT.on && DRAG.matches ? ' draggable="true"' : ""}>${sw(sp)}${title(sp)}
      <span class="sub">${esc(sp.bambu_no ?? "")}${sp.is_refill ? " · " + T("refill") : ""}</span></div>`).join("") +
    `</div>`).join("");
  const ovN = overview.slots.filter((s) => s.kind === "overflow").reduce((n, s) => n + s.spools.length, 0);
  $("#overflow").hidden = cabClosed.has("overflow");
  $("#overflown").textContent = cabClosed.has("overflow") ? Lp(ovN, "{0} spool", "{0} spools") : "";
  document.querySelector('[data-fold="overflow"]').classList.toggle("open", !cabClosed.has("overflow"));
  // the switch above the first cabinet only while it is open; "Select" while any cabinet or the reserve is open
  $("#cabmode").hidden = !cabs[0] || cabClosed.has(cabs[0].key);
  // cabinets with up to 6 slots per row look the same in compact and detail: there the switch is just grid / list
  $("#cabmode").classList.toggle("nodetail", !!cabs[0] && cabs[0].per_row <= 6);
  document.querySelectorAll(".cabmode.nodetail:not(.lenscopy)").forEach((m) => {
    const b = m.querySelector('[data-mode="compact"]'); b.textContent = L("Grid"); b.classList.toggle("on", cabMode !== "list");
  });
  // "Select" next to every open cabinet and the open reserve, so nobody has to scroll up for it
  $("#selmode").hidden = !cabs[0] || cabClosed.has(cabs[0].key);
  $("#ovhead .selbtn").hidden = cabClosed.has("overflow");
  markPick(); markSel();
  if (panel?.kind === "spool") highlight(panel.spool.slot_id, false, panel.spool.id);
  fitCabs(); markBlocks(); markTidy(); markLocks(); markUnscanned();
}
// the preview of tidying up: where each block (a line, or a material with its look) starts and ends: every tile of a
// block gets a frame in the block's color (six colors taking turns), its name is in the tooltip.
// Storing many spools only into free slots orders nothing: there just the new spools get a frame.
function markBlocks() {
  const on = SORT.on && SORT.target && !SORT.before, gaps = on && SORT.batch?.mode === "gaps";
  document.querySelectorAll("#storage .slot.blk").forEach((t) => { t.classList.remove("blk"); t.removeAttribute("data-b"); });
  document.querySelectorAll("#overflow .chip.nw").forEach((t) => t.classList.remove("nw"));
  document.body.classList.toggle("newonly", !!gaps && SORT.sel == null);      // the rest fades; while placing a spool by hand all slots show
  if (!on) return;
  if (gaps) {
    const ids = new Set(SORT.batch.ids || []), bySlot = new Map(overview.slots.map((x) => [x.id, x]));
    document.querySelectorAll("#storage .slot[data-slot]").forEach((t) => {
      const sp = bySlot.get(t.dataset.slot)?.spools?.[0];
      if (sp && ids.has(sp.id)) { t.classList.add("blk"); t.dataset.b = "new"; }
    });
    document.querySelectorAll("#overflow .chip[data-spool]").forEach((t) => t.classList.toggle("nw", ids.has(+t.dataset.spool)));   // spares staying in the reserve
    return;
  }
  const looks = Object.fromEntries(tidyLooks()), byColor = SORT.how?.by === "color" || SORT.how?.by === "mix", mix = SORT.how?.by === "mix", groups = new Set(SORT.how?.groups || []);
  const keyOf = (sp) => {
    if (!byColor) return [sp.line, (sp.line || "").replace(/^(PLA|PETG|ABS|ASA|TPU)[\s-]+(?=\S)/, "") || sp.line];
    const mat = mix ? "" : (sp.line || "").split(/[\s-]/)[0], lk = lookOf(sp), g = groups.has(lk) ? lk : "";
    return [mat + "|" + g, g ? looks[g] : mat || L("Colors")];
  };
  const bySlot = new Map(overview.slots.map((x) => [x.id, x]));
  let cab = null, last = null, n = 0;
  document.querySelectorAll("#storage .slot[data-slot]").forEach((t) => {
    const sl = bySlot.get(t.dataset.slot); if (!sl || sl.kind !== "cabinet") return;
    if (sl.cabinet !== cab) { cab = sl.cabinet; last = null; n = 0; }
    const sp = sl.spools[0]; if (!sp) return;
    const [k, label] = keyOf(sp);
    if (k !== last) { n++; last = k; }
    t.classList.add("blk"); t.dataset.b = n % 6; t.title = label + " · " + t.title;
  });
}
// wide screens with little room for the cabinet (iPhone Duo unfolded in landscape, camera column beside it):
// when a slot gets too narrow for the detail text, that cabinet switches to the compact tiles (color and number)
function fitCabs() {
  // side by side only while every slot stays at least 84 px wide (the full-size slot is 104 px), else stacked as usual
  document.querySelectorAll("#cabs .cabbeside").forEach((b) => {
    const w = b.clientWidth; if (!w) return;
    const cols = +getComputedStyle(b).getPropertyValue("--cols") || 1;
    b.classList.toggle("stack", NARROW_STORAGE.matches || ((w - 28) / 2 - 28 - 5 * cols) / cols < 84);
  });
  if (NARROW_STORAGE.matches) document.querySelectorAll("#cabs .grid.tight").forEach((g) => g.classList.remove("tight"));
  else document.querySelectorAll("#cabs .grid").forEach((g) => {
    const w = g.clientWidth; if (!w) return;
    const cols = +getComputedStyle(g).getPropertyValue("--cols") || 1;
    g.classList.toggle("tight", (w - 28) / cols < 64);
  });
  // the tiles' height is calculated from the width of the grid (style.css): Safari does not update it by itself
  document.querySelectorAll("#cabs .grid").forEach((g) => { const w = g.clientWidth; if (w) g.style.setProperty("--gw", w + "px"); });
  fitNums();
}
// compact tiles on small phones (iPhone Duo folded): when a spool number no longer fits its tile,
// that cabinet shows the colors only instead of cut-off numbers
function fitNums() {
  const detail = document.body.classList.contains("cabdetail");
  document.querySelectorAll("#cabs .grid").forEach((g) => {
    g.classList.remove("nonum", "nocode");
    if (detail || g.hidden) return;
    // the same for the codes of empty slots (they are drawn by the style sheet, so their width is worked out)
    const free = [...g.querySelectorAll(".slot.free")].sort((a, b) => b.dataset.slot.length - a.dataset.slot.length)[0];
    if (free?.offsetWidth) g.classList.toggle("nocode", free.dataset.slot.length * .58 * parseFloat(getComputedStyle(free, "::after").fontSize) > free.offsetWidth - 2);
    for (const n of g.querySelectorAll(".slot .no")) if (n.offsetWidth && (n.scrollWidth > n.clientWidth + 1 || n.offsetWidth > n.parentElement.clientWidth)) { g.classList.add("nonum"); break; }
  });
}
if (window.ResizeObserver) new ResizeObserver(() => fitCabs()).observe($("#cabs"));
