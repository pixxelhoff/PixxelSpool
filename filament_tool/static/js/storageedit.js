// Setting up storages
// ------------------------------------------------------------ cabinet layout editor
// pieces of the editor cards: delete icon, +/- stepper, two-way segment, switch row, slot code chips
const CE_TRASH = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 7h15M9.5 7V4.8h5V7M6.5 7l.9 12.2h9.2L17.5 7M10.2 10.8v5.2M13.8 10.8v5.2"/></svg>';
const ceDel = (attr, off) => `<button type="button" class="ceicon" ${attr}${off ? " disabled" : ""} title="${esc(L("Delete"))}" aria-label="${esc(L("Delete"))}">${CE_TRASH}</button>`;
const ceStep = (attr, v, min, max, ph = "") => `<span class="cestep"><button type="button" data-step="-1" aria-label="${esc(L("Decrease"))}">−</button>` +
  `<input ${attr} type="number" min="${min}" max="${max}" inputmode="numeric" value="${v ?? ""}" placeholder="${esc(ph)}"><button type="button" data-step="1" aria-label="${esc(L("Increase"))}">+</button></span>`;
const ceSeg = (f, cur, opts) => `<div class="seg on-always ceseg" role="group">${opts.map(([v, t, tip]) =>
  `<button type="button" data-seg="${f}" data-v="${v}" class="${String(cur) === String(v) ? "on" : ""}"${tip ? ` title="${esc(tip)}"` : ""}>${t}</button>`).join("")}</div>`;
const ceRow = (attr, on, title, hint) => `<label class="tgl cerow"><span class="cerowt">${title}${hint ? `<small>${hint}</small>` : ""}</span>` +
  `<input type="checkbox" role="switch" ${attr} ${on ? "checked" : ""}><span class="tglui" aria-hidden="true"></span></label>`;
// the slot codes of a storage or reserve as a short example under the field for its code
const ceSample = (...codes) => ceSample0(...codes.map((x) => x && x.replaceAll("-", "\u2011")));      // a code never breaks at its hyphens
const ceSample0 = (a, b, back) => back ? L("e.g. {0} to {1}, back {2}", a, b || a, back) : b && b !== a ? L("e.g. {0} to {1}", a, b) : L("e.g. {0}", a);
// the +/- buttons change the field and then act like typing into it
function ceSteppers(box) {
  box.querySelectorAll(".cestep [data-step]").forEach((b) => (b.onclick = () => {
    const i = b.parentNode.querySelector("input"), v = Math.min(+i.max, Math.max(+i.min, Math.trunc(+i.value || 0) + +b.dataset.step));
    if (String(v) === i.value) return;
    i.value = v; i.dispatchEvent(new Event("change"));
  }));
}
// slots of one level (rod, box): its own number, else "slots per level"; the options of one slot (off, gap, dry, mats).
// A back slot has its own options when they are stored ("row-<100 + position>"), else those of the front slot before it
const lvSlots = (c, r) => (c.levels?.length >= r ? +c.levels[r - 1] : +c.per_row) || 0;
const slotOpt = (c, r, p) => { const o = c.slot_opts || {}; return (p > SLOT_BACK && `${r}-${p}` in o ? o[`${r}-${p}`] : o[`${r}-${p % SLOT_BACK}`]) || {}; };
const slotSides = (c, p) => c.depth === 2 ? [p, SLOT_BACK + p] : [p];
// a column of the storage nobody uses: removed in the front and (with two rows) in the back
const colOff = (c, r, p, f = "off") => slotSides(c, p).every((q) => slotOpt(c, r, q)[f]);
// the number of a slot: a place taken up by something else (gap) is not counted, 1 2 3 [crate] 4 5 6 (as db.slot_number)
function slotNum(c, r, p) {
  p %= SLOT_BACK; let n = p;
  for (let q = 1; q < p; q++) if (colOff(c, r, q, "gap")) n--;
  return n;
}
const cabCode = (c, r, p) => `${c.code || "?"}-${rowLab(c, r)}-${c.per_row >= 10 ? String(slotNum(c, r, p)).padStart(2, "0") : slotNum(c, r, p)}${p > SLOT_BACK ? LET().back : ""}`;
// every usable slot of a storage as [row, position], the front ones first
function cabSlots(c) {
  const out = [];
  for (const back of c.depth === 2 ? [0, SLOT_BACK] : [0]) for (let r = 1; r <= +c.rows; r++) for (let p = 1; p <= lvSlots(c, r); p++) if (!slotOpt(c, r, back + p).off) out.push([r, back + p]);
  return out;
}
const cabSlotCount = (c) => cabSlots(c).length;
// ---- the storages as pictures (the view counts, not buttons and fields)
// the colours of the spools in a storage, "row-position" -> colour
const cabOcc = (c) => new Map((overview?.slots || []).filter((s) => c.key && s.cabinet === c.key && s.kind === "cabinet" && s.spools.length).map((s) => [`${s.row}-${s.pos}`, cssCol(s.spools[0].hex)]));
// a storage drawn small: shelf boards, rods or boxes with round spools; without levels yet a faint example
function cabPic(c) {
  const unit = c.unit || "rod", some = +c.rows > 0 && +c.per_row > 0, W = 200, H = 108, f = (n) => n.toFixed(1);
  const x = some ? c : { ...c, rows: unit === "rod" ? 1 : unit === "box" ? 2 : 3, per_row: unit === "box" ? 4 : 5, levels: [], slot_opts: {} };
  const R = Math.min(+x.rows, 8), P = Math.min(14, Math.max(...Array.from({ length: R }, (_, k) => lvSlots(x, k + 1)))), occ = some ? cabOcc(c) : new Map(), deep = c.depth === 2 && unit !== "box";
  const r = Math.min(13, (W - 26) / P / 2 - .8, (H - 14) / R / (deep ? 2.9 : 2.3) - .8), st = 2 * r + 1.8, rh = Math.min((H - 10) / R, st * (deep ? 1.5 : 1) + 7);
  const w = P * st + 10, x0 = (W - w) / 2, y0 = (H - R * rh) / 2;
  const disc = (cx, cy, hex, back) => `<g${back ? ' opacity=".5"' : ""}><circle class="${hex ? "cpon" : "cpfree"}" cx="${f(cx)}" cy="${f(cy)}" r="${f(r)}"${hex ? ` style="fill:${hex}"` : ""}/>${hex ? `<circle class="cphub" cx="${f(cx)}" cy="${f(cy)}" r="${f(r * .36)}"/>` : ""}</g>`;
  let out = unit === "level" ? `<rect class="cpbody" x="${f(x0)}" y="${f(y0)}" width="${f(w)}" height="${f(R * rh)}" rx="5"/>` : "";
  for (let k = 1; k <= R; k++) {
    const y = y0 + k * rh, cy = unit === "rod" ? y - rh / 2 : y - r - 1.6;
    if (unit === "level" && k < R) out += `<path class="cpline" d="M${f(x0)} ${f(y)}h${f(w)}"/>`;
    if (unit === "rod") out += `<path class="cpline" d="M${f(x0 - 4)} ${f(cy)}h${f(w + 8)}"/><path class="cpline" d="M${f(x0 - 4)} ${f(cy - 5)}v10M${f(x0 + w + 4)} ${f(cy - 5)}v10"/>`;
    if (unit === "box") out += `<rect class="cpbody" x="${f(x0)}" y="${f(y - rh + 2)}" width="${f(w)}" height="${f(rh - 3)}" rx="4"/><path class="cpline" d="M${f(x0 + 3)} ${f(y - rh + 2)}h${f(w - 6)}"/>`;
    for (let q = 1; q <= Math.min(P, lvSlots(x, k)); q++) {
      const cx = x0 + 5 + (q - .5) * st;
      if (deep && !slotOpt(x, k, SLOT_BACK + q).off) out += disc(cx + r * .3, cy - r * .85, occ.get(`${k}-${SLOT_BACK + q}`), true);
      if (!slotOpt(x, k, q).off) out += disc(cx, cy, occ.get(`${k}-${q}`));
    }
  }
  return `<svg class="cabpict${some ? "" : " ghost"}" viewBox="0 0 ${W} ${H}" aria-hidden="true">${out}</svg>`;
}
// a reserve drawn small: crates, the spools in them look over the edge
function resPic(r) {
  const sp = (overview?.slots || []).filter((s) => r.key && s.kind === "overflow" && s.cabinet === r.key).flatMap((s) => s.spools).slice(0, 12), n = Math.min(3, +r.areas || 1), w = n === 1 ? 92 : 56;
  let out = "";
  for (let k = 0; k < n; k++) {
    const x = 100 - (n * w + (n - 1) * 8) / 2 + k * (w + 8), mine = sp.filter((_, i) => i % n === k).slice(0, n === 1 ? 5 : 3), d = n === 1 ? 15 : 14;
    mine.forEach((q, i) => { const cx = x + w / 2 + (i - (mine.length - 1) / 2) * d; out += `<circle class="cpon" cx="${cx}" cy="50" r="13" style="fill:${cssCol(q.hex)}"/><circle class="cphub" cx="${cx}" cy="50" r="4.6"/>`; });
    if (!mine.length) for (let i = 0; i < (n === 1 ? 4 : 2); i++) out += `<circle class="cpfree" cx="${x + w / 2 + (i - (n === 1 ? 1.5 : .5)) * 21}" cy="50" r="12"/>`;
    out += `<rect class="cpcrate" x="${x}" y="50" width="${w}" height="40" rx="5"/><path class="cpline" d="M${x} 63.5h${w}M${x} 76.5h${w}"/>`;
  }
  return `<svg class="cabpict${sp.length ? "" : " nospool"}" viewBox="0 0 200 108" aria-hidden="true">${out}</svg>`;
}
// which card is open ("c0" = first storage, "r1" = second reserve): one at a time. All closed is the overview,
// so it is plain that a cabinet, boxes and reserves stand side by side.
let cedOpen = null;
const cedEach = new Set();      // storages whose levels are set one by one (also when they are still equal)
const cedMore = new Set();      // cards with "More settings" unfolded
// The tiles always stay where they are, the open card stands below them (with two storages everything jumped
// around). "on" marks the tile whose card is open.
function cedToggle(id) { const was = cedOpen; cedOpen = cedOpen === id ? null : id; drawCabEditor(); cedOpen ? cedShow() : requestAnimationFrame(() => document.querySelector(`.cedtile[data-ced="${was}"]`)?.scrollIntoView({ block: "nearest", behavior: "smooth" })); }
const cedTile = (id, pic, name, sub, todo) => `<button type="button" class="cedtile${todo ? " todo" : ""}${cedOpen === id ? " on" : ""}" data-ced="${id}" aria-expanded="${cedOpen === id}">${pic}<b>${esc(name)}</b><span class="sub">${sub}</span></button>`;
const cedAdd = (id, title, sub) => `<button type="button" class="cedtile cedadd" id="${id}"><span class="cedplus" aria-hidden="true">+</span><b>${title}</b><span class="sub">${sub}</span></button>`;
const cedHead = (id, name, sub, del) => `<div class="cehead"><button type="button" class="cedclose" data-ced="${id}" aria-expanded="true"><span class="cetitle"><b>${esc(name)}</b><span class="sub">${sub}</span></span><svg class="cedchev" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 15l6-6 6 6"/></svg></button>${del}</div>`;
const cedFold = (id, sum, body) => `<details class="cedmore" data-more="${id}"${cedMore.has(id) ? " open" : ""}><summary><span>${L("More settings")}</span>${sum ? `<small>${esc(sum)}</small>` : ""}</summary><div>${body}</div></details>`;
// the code of a new storage or reserve comes from its name: the first letter no other code starts with
function autoCode(name, others) {
  const taken = new Set(others.map((c) => String(c || "")[0]).filter(Boolean)), res = LET().res;
  return [...String(name || "").toUpperCase().replace(/[^A-ZÄÖ]/g, ""), ..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"].find((x) => !taken.has(x) && x !== res) || "";
}
// a name nobody uses yet: "Cabinet", "Cabinet 2" …
const freeName = (base, list) => { const has = new Set(list.map((x) => (x.name || "").trim().toLowerCase())); let n = base; for (let k = 2; has.has(n.toLowerCase()); k++) n = `${base} ${k}`; return n; };
function cedBind(box) {
  box.querySelectorAll("[data-ced]:not(.cabedit)").forEach((b) => (b.onclick = () => cedToggle(b.dataset.ced)));
  box.querySelectorAll("[data-more]").forEach((d) => (d.ontoggle = () => (d.open ? cedMore.add(d.dataset.more) : cedMore.delete(d.dataset.more))));
}
let cabDraft = null;   // working copy while there are unapplied changes
const cabGone = new Set();      // storages deleted here; another one that is missing in the copy came from another device
let resDraft = null;   // #174: the same for the reserves without storage unit
function resEdits() { return resDraft || JSON.parse(JSON.stringify(SET().reserves || [])); }
// beta.18: every reserve is an entry of its own: it belongs to a storage (e.g. a spare compartment in the cabinet)
// or stands on its own (e.g. a box in the basement)
// While a redraw replaces the fields, an edited field that still has the focus fires its change event; redrawing
// inside that throws "Failed to set innerHTML … blur handler" (Safari keeps the focus when a button is clicked).
// Such a nested redraw is done right after the current one instead.
function oneDraw(state, fn) {
  if (state.busy) { state.again = true; return; }
  state.busy = true;
  try { fn(); } finally { state.busy = false; }
  if (state.again) { state.again = false; oneDraw(state, fn); }
}
// "What goes in here?": everything, or material groups (a storage that names a material is filled first);
// "Dry place": the drying clock runs half as fast there (stops with a humidity sensor below the limit)
const MAT_GROUPS = ["PLA", "PETG", "TPU", "ABS", "PA", "SUP", "OTHER"];
const MAT_SENS = MAT_GROUPS.filter((g) => g !== "PLA");
const matName = (g) => ({ ABS: "ABS/ASA", PA: L("PA/PC & technical"), SUP: L("Support/PVA"), OTHER: L("Other") }[g] || g);
// short enough for a tile: "everything except PLA", "PETG, TPU", "PETG, TPU +2"
const matShort = (m) => MAT_SENS.length === m.length && !m.includes("PLA") ? L("everything except PLA") : m.length > 3 ? m.slice(0, 2).map(matName).join(", ") + " +" + (m.length - 2) : m.map(matName).join(", ");
// "What goes in here?": first everything or only some, the material chips only for "only some" (one tap on
// "Moisture-sensitive" lit up six chips at once, that was a fright). Open "only some" with nothing picked yet is kept in matOnly.
const matOnly = new Set();
function ceMats(attr, mats, title, note = "") {
  const m = mats || [], all = !m.length, open = !all || matOnly.has(attr);
  const missing = MAT_SENS.filter((g) => !m.includes(g));
  return `<div class="cesec">${withI(title, ihelp(L("PixxelSpool puts a spool first into a storage that names its material, then into one that takes everything, then into the reserve. Example: a closed box for PETG and TPU, an open shelf for everything else."), "mats"))}</div>${note ? `<p class="sub cesecnote">${note}</p>` : ""}
    <div class="cematsbox" ${attr}><div class="seg on-always ceseg matseg" role="group"><button type="button" data-mat="*" class="${open ? "" : "on"}">${L("Everything")}</button><button type="button" data-mat="+" class="${open ? "on" : ""}">${L("Only some materials")}</button></div>
    ${open ? `<div class="cemats">${MAT_GROUPS.map((g) => `<button type="button" data-mat="${g}" class="mchip${m.includes(g) ? " on" : ""}" aria-pressed="${m.includes(g)}">${m.includes(g) ? "✓ " : ""}${esc(matName(g))}</button>`).join("")}</div>
${missing.length && m.length + missing.length < MAT_GROUPS.length ? `<div class="matquick"><button type="button" data-mat="~">${icon("drop")}${esc(L("All moisture-sensitive ones"))}</button><span class="sub">${esc(L("everything except PLA"))}</span></div>` : ""}` : ""}</div>`;
}
function matToggle(mats, v, key) {
  if (v === "*") { matOnly.delete(key); return []; }
  if (v === "+") { matOnly.add(key); return [...(mats || [])]; }
  const m = new Set(mats || []);
  if (v === "~") MAT_SENS.forEach((g) => m.add(g)); else m.has(v) ? m.delete(v) : m.add(v);
  if (m.size === MAT_GROUPS.length) { matOnly.delete(key); return []; }     // all of them is the same as everything
  matOnly.add(key);
  return MAT_GROUPS.filter((g) => m.has(g));
}
const dryRow = (attr, on) => ceRow(attr, on, "<span>" + withI(L("Is this place dry?"), ihelp(L("PixxelSpool counts how long an opened spool takes up moisture and then suggests drying it. With a humidity sensor below the limit the counting pauses.\n\nUnopened spools are left out: counting starts when you mark a spool as opened or it goes into the AMS for the first time."), "dry")) + "</span>", L("Closed, with desiccant or a dehumidifier: opened spools have to be dried only after twice the time, with a humidity sensor below the limit not at all. Unopened spools never count."));
// Safari moves the page up when the open card is replaced (the page is short for a moment). The place on the page stays:
// the editors keep their height meanwhile and the scroll position is set again. A control that was tapped keeps its
// place on the screen, also while the picture above it grows.
const CED_ATTR = ["data-step", "data-cbn", "data-d", "data-mat", "data-seg", "data-v", "data-f", "data-rf", "data-shape", "data-each", "data-cbt"];
function cedSig(el) {
  const card = el?.closest?.(".cabedit"); if (!card) return "";
  const own = CED_ATTR.filter((a) => el.hasAttribute(a)).map((a) => `[${a}="${CSS.escape(el.getAttribute(a))}"]`).join("");
  const f = el.hasAttribute("data-step") && el.parentNode.querySelector("input"), fa = f && ["data-f", "data-rf"].find((a) => f.hasAttribute(a));
  return own && `.cabedit[data-ced="${card.dataset.ced}"] ${fa ? `.cestep:has([${fa}="${f.getAttribute(fa)}"]) ` : ""}${own}`;
}
let cedTap = null, cedKeep = false;      // the control tapped last
document.addEventListener("click", (e) => { cedTap = e.target.closest?.(".cabedit") ? e.target.closest("button, input, select") : null; }, true);
function keepView(fn) {
  if (cedKeep) return fn();
  cedKeep = true;
  const eds = [$("#cabeditor"), $("#reseditor")].filter(Boolean), sc = wiz.open ? $("#wizbody") : document.scrollingElement, y = sc?.scrollTop;
  const el = cedTap?.isConnected ? cedTap : null, sig = cedSig(el), top = el?.getBoundingClientRect().top, focused = el && document.activeElement === el;
  const before = cabSnap();
  eds.forEach((e) => (e.style.minHeight = e.offsetHeight + "px"));
  try { fn(); } finally {
    eds.forEach((e) => (e.style.minHeight = "")); cedKeep = false;
    if (sc) sc.scrollTop = y;
    const ms = cabFlip(before), now = sig && $(sig);
    if (now && focused && now.matches("button, input[type=checkbox]")) now.focus({ preventScroll: true });
    if (now && sc) {
      const hold = () => { const d = now.isConnected ? now.getBoundingClientRect().top - top : 0; if (Math.abs(d) > .5) sc.scrollTop += d; };
      hold();
      if (ms) { const t0 = performance.now(), tick = () => { if (!now.isConnected) return; hold(); if (performance.now() - t0 < ms + 40) requestAnimationFrame(tick); }; requestAnimationFrame(tick); }
    }
  }
}
function drawResEditor() { oneDraw(drawResEditor, () => keepView(drawResEditorNow)); }
function drawResEditorNow() {
  $("#cabreset").hidden = !cabDraft && !resDraft;     // "Discard" only while there are changes
  $("#cabapply").disabled = !cabDraft && !resDraft;
  const box = $("#reseditor"); if (!box) return;
  const list = resEdits(), cabs = cabEdits().filter(cabRef);
  const occ = (key) => (overview?.slots || []).filter((s) => s.kind === "overflow" && s.cabinet === key).reduce((n, s) => n + s.spools.length, 0);
  let card = "";
  const tiles = list.map((r, i) => {
    const id = "r" + i, at = r.cab && cabs.find((c) => cabRef(c) === r.cab), n = occ(r.key);
    const sub = `${esc(at ? L("in {0}", cabCall(at)) : L("place of its own"))}${+r.areas > 1 ? " · " + esc(Lp(+r.areas, "{0} reserve area", "{0} reserve areas")) : ""}${n ? " · " + esc(Lp(n, "{0} spool", "{0} spools")) : ""}`;
    const tile = cedTile(id, resPic(r), r.name || L("New reserve"), sub); if (cedOpen !== id) return tile;
    const more = [r.dry ? L("dry") : "", r.rare ? L("rarely used colors") : ""].filter(Boolean).join(" · ");
    card = `<div class="cabedit resedit" data-ri="${i}" data-ced="${id}">
      ${cedHead(id, r.name || L("New reserve"), sub, ceDel(`data-rdel="${i}"`))}
      <div class="cedbody"><div class="cedview">${resPic(r)}</div>
      <div class="cedside">
        <label>${L("Name")}<input data-rf="name" value="${esc(r.name || "")}" maxlength="24" placeholder="${L("e.g. Box in the basement")}"></label>
        <label>${L("Where is it?")}<select data-rf="cab"><option value="">${L("Own place")}</option>${cabs.map((c) => `<option value="${esc(cabRef(c))}" ${r.cab === cabRef(c) ? "selected" : ""}>${esc(L("in {0}", cabCall(c)))}</option>`).join("")}</select></label>
        <label>${L("How many crates or compartments?")}${ceStep('data-rf="areas"', r.areas || 1, 1, 99)}</label>
      </div></div>
      ${ceMats(`data-rmats="${i}"`, r.mats, L("What goes into this reserve?"))}
      ${cedFold(id, more, `<div class="celist">${dryRow('data-rf="dry"', r.dry)}${ceRow('data-rf="rare"', r.rare, L("Move rarely used colors here?"), L("When the storage is full and a new color comes, a color not printed for some months (3 unless you set otherwise) moves here and frees its slot. Printed again, it gets a free slot in storage. This includes unopened spools: for them the time counts from their arrival."))}</div>
        <div class="cegrid">${r.rare ? `<label>${L("Rarely used after (months)")}${ceStep('data-rf="rare_months"', r.rare_months || 3, 1, 12)}</label>` : ""}
        <label>${L("Code for slot codes")}<input data-rf="code" value="${esc(r.code || "")}" maxlength="3" autocapitalize="characters" placeholder="${L("e.g. K")}"><small class="cehint">${esc(ceSample(`${LET().res}-${r.code || "?"}1`, (+r.areas || 1) > 1 ? `${LET().res}-${r.code || "?"}${+r.areas}` : ""))}</small></label></div>`)}
      <div class="cedfoot"><button type="button" data-ced="${id}">${L("Collapse")}</button></div></div>`;
    return tile;
  }).join("");
  box.innerHTML = `<h4>${withI(L("Reserves"), ihelp(L("A place without fixed slots. This goes in there:\n• further spools of a color that already has its slot\n• new spools when the storage is full\n• colors you rarely use, if you switch that on\n• everything you put there yourself, e.g. stock or opened leftovers\nWhen a spool on its slot is used up, PixxelSpool suggests the one from the reserve."), "reserve"))}</h4>
    <p class="sub">${L("For every spool without a fixed slot: stock, doubles, or when the storage is full. Just put them in.")}</p>
    <div class="cedgrid">${tiles}${cedAdd("resadd", L("Add reserve"), L("e.g. a crate in the corner or a box in the basement"))}${card}</div>`;
  cedBind(box);
  $("#resadd").onclick = () => addRes();
  ceSteppers(box);
  box.querySelectorAll("[data-rf]").forEach((el) => (el.onchange = () => {
    const d = resEdits(), i = +el.closest("[data-ri]").dataset.ri, f = el.dataset.rf;
    const own = !SET().reserves?.some((x) => x.key === d[i].key && x.code === d[i].code), rest = d.filter((_, k) => k !== i).map((x) => x.code);
    if (f === "name" && own && d[i].code === autoCode(d[i].name, rest)) d[i].code = autoCode(el.value, rest);      // a new one: the code follows the name
    d[i][f] = el.type === "checkbox" ? el.checked : f === "areas" ? +el.value || 1 : f === "rare_months" ? Math.min(12, Math.max(1, +el.value || 3)) : f === "code" ? el.value.toUpperCase().trim() : el.value;
    // a reserve in a storage takes over its dry place and materials (can be changed afterwards)
    if (f === "cab" && el.value) { const c = cabEdits().find((x) => cabRef(x) === el.value); if (c) { d[i].dry = !!c.dry; d[i].mats = [...(c.mats || [])]; } }
    resDraft = d; drawResEditor(); notApplied();
  }));
  box.querySelectorAll("[data-rmats] [data-mat]").forEach((b) => (b.onclick = () => {
    const d = resEdits(), i = +b.closest("[data-rmats]").dataset.rmats;
    d[i].mats = matToggle(d[i].mats, b.dataset.mat, `data-rmats="${i}"`); resDraft = d; drawResEditor(); notApplied();
  }));
  box.querySelectorAll("[data-rdel]").forEach((b) => (b.onclick = () => {
    const d = resEdits(); d.splice(+b.dataset.rdel, 1); resDraft = d; cedOpen = null; drawResEditor(); notApplied();
  }));
}
// reserves that belong to a storage
// a new storage has no key before it is saved: until then "tmp" stands for it, the server puts the real key in its place
const cabRef = (c) => c.key || c.tmp || "";
const cabCall = (c) => c.name?.trim() || c.code || L("New storage");
const resIn = (key, list = resEdits()) => key ? list.filter((r) => r.cab === key) : [];
function cabEdits() { return cabDraft || JSON.parse(JSON.stringify(CABS())); }
function spoolsIn(key) { return (overview?.slots || []).filter((s) => s.cabinet === key).reduce((n, s) => n + s.spools.length, 0); }
function occupiedIn(key) { return (overview?.slots || []).filter((s) => s.cabinet === key && s.spools.length).length; }
// in the setup assistant "Next" saves, so there is no "not applied yet" note there
function notApplied() { drawLetEdit(); $("#cabapply").disabled = $("#cabreset").hidden = !cabDraft && !resDraft; $("#cabmsg").innerHTML = wiz.open ? "" : `<p class="sub">${L("Not applied yet. Your spools stay assigned, a backup is made first.")}</p>`; }
// setup assistant on a new installation: the storage form starts empty instead of showing the default storage
function blankCabDraft() {
  const c = CABS();
  if (SET().setup_done || c.length !== 1 || (overview?.stats?.spools ?? 0) > 0) return;
  const d = c[0];
  if (d.code !== "S" || d.name !== "1" || d.rows !== 3 || d.per_row !== 6) return;
  cabDraft = [{ ...d, unit: "level", name: "", code: "", label: "", rows: "", per_row: "" }];
  // the reserve of that default storage goes too: a reserve is only there when the user adds one
  const r = SET().reserves || [];
  if (r.length === 1 && r[0].cab === d.key && r[0].code === d.code) resDraft = [];
}
const cabFilled = (c) => c.name?.trim() && c.code?.trim() && +c.rows > 0 && +c.per_row > 0;
// required fields still empty: a pop-up names them per storage, the fields are marked and the first one gets the focus
async function cabMissingAsk() {
  const need = [["name", "Name"], ["code", "Code for slot codes"], ["rows", null]];
  const lab = (c, f) => f === "rows" ? L("Choose whether it is a cabinet, a rod or boxes") : L(need.find((x) => x[0] === f)[1]);
  const empty = (c, f) => f === "rows" ? !(+c.rows > 0 && +c.per_row > 0) : !String(c[f] ?? "").trim();
  const list = cabEdits(), lines = [];
  list.forEach((c, i) => {
    const miss = empty(c, "rows") ? ["rows"] : need.map(([f]) => f).filter((f) => empty(c, f));      // name and code come with the shape
    if (!miss.length) return;
    lines.push(`<li><b>${esc(c.name?.trim() || L("Storage {0}", i + 1))}:</b> ${miss.map((f) => esc(lab(c, f))).join(", ")}</li>`);
  });
  await ask(`<p>${esc(L("A few details are still missing:"))}</p><ul class="missinglist">${lines.join("")}</ul>`,
    { block: true, noCancel: true, title: L("Not complete yet"), ok: L("Fill in") });
  const bad = list.findIndex((c) => need.some(([f]) => empty(c, f)));
  if (bad < 0) return;
  cedOpen = "c" + bad; drawCabEditor();
  need.filter(([f]) => empty(list[bad], f)).forEach(([f]) => $("#cabeditor").querySelector(f === "rows" ? ".cedshapes" : `[data-f="${f}"]`)?.classList.add("missing"));
  if (empty(list[bad], "code")) { const m = $("#cabeditor").querySelector(".cedmore"); if (m) m.open = true; }
  const first = $("#cabeditor").querySelector(".missing");
  if (first) { first.scrollIntoView({ block: "center", behavior: "smooth" }); first.focus({ preventScroll: true }); }
}
function drawCabEditor() { oneDraw(drawCabEditor, () => keepView(drawCabEditorNow)); }
function drawCabEditorNow() {
  drawResEditor();
  const list = cabEdits();
  let card = "";
  const tiles = list.map((c, i) => {
    const id = "c" + i, unit = c.unit || "rod", lvl = unit === "level", box = unit === "box", some = +c.rows > 0 && +c.per_row > 0;
    const occ = c.key ? occupiedIn(c.key) : 0, res = resIn(cabRef(c));
    const what = [c.mats?.length ? matShort(c.mats) : "", occ ? L("{0} used", occ) : ""], list1 = (x) => esc(x.filter(Boolean).join(" · "));
    const tile = cedTile(id, cabPic(c), c.name || L("New storage"), some ? list1([box ? Lp(+c.rows, "{0} box", "{0} boxes") : "", Lp(cabSlotCount(c), "{0} slot", "{0} slots"), ...what]) : esc(L("Tap to set it up")), !some);
    if (cedOpen !== id) return tile;
    const sub = list1(what);
    const head = cedHead(id, c.name || L("New storage"), some ? sub : "", list.length < 2 ? "" : ceDel(`data-cedel="${i}"`));
    const shape = (u, name) => `<button type="button" data-shape="${u}" class="${some && unit === u ? "on" : ""}" aria-pressed="${some && unit === u}">${cabPic({ unit: u })}<span>${name}</span></button>`;
    const shapes = `<div class="cedshapes" role="group">${shape("level", L("Cabinet or shelf"))}${shape("rod", L("Rod"))}${shape("box", L("Boxes"))}</div>`;
    // a new storage: first only the one question
    if (!some) { card = `<div class="cabedit" data-i="${i}" data-ced="${id}">${head}<h5 class="cedq">${L("Where do you store your spools?")}</h5>${shapes}</div>`; return tile; }
    const codes = cabSlots(c).filter(([, p]) => p < SLOT_BACK).map(([r, p]) => cabCode(c, r, p)), sample = ceSample(codes[0] || cabCode(c, 1, 1), codes.at(-1), c.depth === 2 ? cabCode(c, 1, SLOT_BACK + 1) : "");
    const each = cedEach.has(id) || !!c.levels?.length;
    const more = [c.depth === 2 ? L("2 rows") : "", c.dry ? L("dry") : "", c.multi ? L("several spools of one color") : "", c.lock ? L("fixed slots") : ""].filter(Boolean).join(" · ");
    card = `<div class="cabedit" data-i="${i}" data-ced="${id}">${head}
      <div class="cedbody"><div class="cedview">${cabBuild(c, each)}</div>
      <div class="cedside">
        <label>${L("Name")}<input data-f="name" value="${esc(c.name)}" maxlength="24" placeholder="${L("e.g. Cabinet")}"></label>
        ${shapes}
        <label>${L(box ? "How many boxes?" : lvl ? "How many levels?" : "How many rods?")}${ceStep('data-f="rows"', c.rows, 1, 26)}</label>
        ${each ? "" : `<label>${L(box ? "How many spools fit in one box?" : lvl ? "How many spools fit side by side on a level?" : "How many spools fit on a rod?")}${ceStep('data-f="per_row"', c.per_row, 1, 40)}</label>`}
        <button type="button" class="linkbtn" data-each>${L(each ? "The same number everywhere" : "Not the same number everywhere?")}</button>
      </div></div>
      ${ceMats(`data-cmats="${i}"`, c.mats, L("What goes into this storage?"), L("Applies to all slots. To set a single slot differently, tap it in the picture."))}
      ${cedFold(id, more, `<div class="celist">${box ? "" : ceRow('data-f="depth"', c.depth === 2, L("Do spools stand in two rows, one behind the other?"), L("Every slot then gets a back slot. New spools go to the front first."))}${dryRow('data-f="dry"', c.dry)}${ceRow('data-f="multi"', c.multi, L("Store several spools of the same color here?"), L("Otherwise further spools go in the reserve."))}${ceRow('data-f="lock"', c.lock, L("Does every color keep its slot here?"), L("The slot stays free for its color, even when the spool is empty. New colors get a slot of their own as long as there is room."))}${ceRow('data-f="line_rows"', c.line_rows, L(box ? "Start each line in a new box?" : unit === "rod" ? "Start each line on a new rod?" : "Start each line on a new level?"), L("E.g. PLA Basic on level 1, PLA Matte from level 2 on, even if level 1 still has room. Used for new spools and when tidying up."))}${c.lower_from ? ceRow('data-f="lower_beside"', c.lower_beside, L("Show the lower part on the right"), L("Only when the screen is wide enough.")) : ""}</div>
        <div class="cegrid">
          <label>${L("Code for slot codes")}<input data-f="code" value="${esc(c.code)}" maxlength="3" autocapitalize="characters" placeholder="${L("e.g. S")}"><small class="cehint">${esc(sample)}</small></label>
          <label>${L("Purpose / label")}<input data-f="label" value="${esc(c.label || "")}" maxlength="24" placeholder="${L("e.g. PLA")}"></label>
          <label>${L("Numbering")}${ceSeg("numbering", c.numbering === "alpha" ? "alpha" : "num", [["num", "1, 2, 3"], ["alpha", "A, B, C"]])}</label>
          ${+c.rows > 1 ? `<label><span>${withI(L(lvl ? "Divider above level" : box ? "Divider above box" : "Divider above rod"), ihelp(L("Splits the storage into an upper and a lower part, for example when other materials lie at the bottom. On wide screens the lower part can stand beside it on the right."), "line"))}</span><select data-f="lower_from"><option value="0">${L("no divider")}</option>${Array.from({ length: Math.max(0, c.rows - 1) }, (_, k) => k + 2).map((r) => `<option value="${r}" ${c.lower_from === r ? "selected" : ""}>${rowLab(c, r)}</option>`).join("")}</select></label>` : ""}
        </div>`)}
      <div class="cedfoot"><button type="button" data-ced="${id}">${L("Collapse")}</button></div></div>`;
    return tile;
  }).join("");
  const ready = list.filter((c) => +c.rows > 0 && +c.per_row > 0), total = ready.reduce((n, c) => n + cabSlotCount(c), 0);
  $("#cabeditor").innerHTML = `<h4 class="cedtitle">${L("Your storages")}${ready.length ? `<span class="cedtotal">${ready.length > 1 ? esc(Lp(ready.length, "{0} storage unit", "{0} storage units")) + " · " : ""}<b data-count="${total}">${esc(Lp(total, "{0} slot", "{0} slots"))}</b></span>` : ""}</h4>
    <p class="sub">${L("Each place is a storage of its own: a cabinet, a rod on the wall, a stack of boxes.")}</p>
    <div class="cedgrid">${tiles}${cedAdd("cabadd", L("Add another storage"), L("e.g. a rod on the wall or a few boxes"))}${card}</div>`;
  cedBind($("#cabeditor"));
  $("#cabadd").onclick = () => addCab();
  $("#cabeditor").querySelectorAll("[data-shape]").forEach((b) => (b.onclick = () => {
    const i = +b.closest(".cabedit").dataset.i, d = cabEdits(), c = d[i], u = b.dataset.shape;
    if (b.classList.contains("on")) return;
    const names = { level: L("Cabinet"), rod: L("Rod"), box: L("Boxes") }, some = +c.rows > 0 && +c.per_row > 0, rest = d.filter((_, k) => k !== i);
    const set = { unit: u };
    if (!some) Object.assign(set, { rows: { level: 3, rod: 1, box: 2 }[u], per_row: { level: 6, rod: 8, box: 4 }[u], levels: [], slot_opts: {} });      // something to see right away, the two numbers fit it to the real one
    if (u === "box") set.depth = 1;
    if (!c.name?.trim() || Object.values(names).some((n) => new RegExp(`^${n}( \\d+)?$`).test(c.name)) && (!c.key || !SET().setup_done)) set.name = freeName(names[u], rest);
    cabSet(i, set);
  }));
  $("#cabeditor").querySelectorAll("[data-each]").forEach((b) => (b.onclick = () => {
    const card = b.closest(".cabedit"), id = card.dataset.ced, c = cabEdits()[+card.dataset.i];
    if (cedEach.has(id) || c.levels?.length) { cedEach.delete(id); if (c.levels?.length) return cabSet(+card.dataset.i, "per_row", c.per_row); } else cedEach.add(id);
    drawCabEditor();
  }));
  const ed = $("#cabeditor");
  ceSteppers(ed);
  ed.querySelectorAll("[data-cmats] [data-mat]").forEach((b) => (b.onclick = () => {
    const i = +b.closest("[data-cmats]").dataset.cmats; cabSet(i, "mats", matToggle(cabEdits()[i].mats, b.dataset.mat, `data-cmats="${i}"`));
  }));
  ed.querySelectorAll("[data-seg]").forEach((b) => (b.onclick = (e) => {
    if (e.target.closest(".ihelp")) return;      // the ⓘ in "Boxes" only explains
    if (b.classList.contains("on")) return;
    cabSet(+b.closest(".cabedit").dataset.i, b.dataset.seg, b.dataset.seg === "depth" ? +b.dataset.v : b.dataset.v);
  }));
  ed.querySelectorAll("[data-f]").forEach((el) => (el.onchange = () => {
    const f = el.dataset.f;
    cabSet(+el.closest(".cabedit").dataset.i, f, f === "depth" ? (el.checked ? 2 : 1) : el.type === "checkbox" ? el.checked : el.type === "number" && el.value === "" ? "" : el.type === "number" || f === "lower_from" || f === "depth" ? +el.value : f === "code" ? el.value.toUpperCase().trim() : el.value);
  }));
  // the plan of the slots: − / + per level, a further level, a slot's own options
  ed.querySelectorAll("[data-cbn]").forEach((b) => (b.onclick = () => {
    const i = +b.closest(".cabedit").dataset.i, c = cabEdits()[i], r = +b.dataset.cbn;
    const lv = Array.from({ length: +c.rows }, (_, k) => lvSlots(c, k + 1));
    lv[r - 1] = Math.max(1, Math.min(40, lv[r - 1] + +b.dataset.d));
    cabSet(i, { levels: lv });
  }));
  ed.querySelectorAll("[data-cbv]").forEach((inp) => (inp.onchange = () => {
    const i = +inp.closest(".cabedit").dataset.i, c = cabEdits()[i], r = +inp.dataset.cbv;
    const lv = Array.from({ length: +c.rows }, (_, k) => lvSlots(c, k + 1));
    lv[r - 1] = Math.max(1, Math.min(40, Math.round(+inp.value) || lv[r - 1]));
    cabSet(i, { levels: lv });
  }));
  ed.querySelectorAll("[data-cbt]").forEach((b) => (b.onclick = async (e) => {
    const i = +b.closest(".cabedit").dataset.i, o = await slotMenu(cabEdits()[i], b.dataset.cbt, !!e.target.closest(".cvback"));
    if (o) cabSet(i, o);
  }));
  function cabSet(i, f, v) {
    const d = cabEdits(), before = { ...d[i] };
    if (typeof f === "object") Object.assign(d[i], f); else d[i][f] = v;
    if (f === "rows") { d[i].rows = Math.max(1, Math.min(26, +v || 1)); if (d[i].lower_from > d[i].rows) d[i].lower_from = 0; }
    if (f === "per_row") { d[i].per_row = Math.max(1, Math.min(40, +v || 1)); d[i].levels = []; }      // "slots per level" sets every level
    cabNorm(d[i]);
    // a new storage: its code follows the name (an applied one keeps it, its labels may be printed)
    const rest = d.filter((_, k) => k !== i).map((x) => x.code);
    if (!d[i].code || (d[i].name !== before.name && (!before.key || !SET().setup_done) && before.code === autoCode(before.name, rest))) d[i].code = autoCode(d[i].name, rest);
    // its reserves follow a new code or name while they still carry the old one (e.g. in the setup assistant)
    if ((d[i].code !== before.code || d[i].name !== before.name) && resIn(cabRef(before)).length) {
      const r = resEdits();
      resIn(cabRef(before), r).forEach((x) => {
        if (x.code === before.code) x.code = d[i].code;
        if ( x.name === `Reserve ${before.name}`) x.name = `Reserve ${d[i].name}`.slice(0, 24);
      });
      resDraft = r;
    }
    cabDraft = d; drawCabEditor(); notApplied();
  }
  $("#cabeditor").querySelectorAll("[data-cedel]").forEach((b) => (b.onclick = () => {
    const d = cabEdits(), c = d[+b.dataset.cedel];
    const n = c.key ? spoolsIn(c.key) : 0;
    if (n) { ask(L("“{0}” still holds {1} spools. Move them to another slot or check them out first, then the storage can be deleted.", c.name || c.code, n), { noCancel: true }); return; }
    // its reserves stay, with a place of their own
    if (resIn(cabRef(c)).length) { const r = resEdits(); resIn(cabRef(c), r).forEach((x) => (x.cab = "")); resDraft = r; }
    if (c.key) cabGone.add(c.key);
    d.splice(+b.dataset.cedel, 1); cabDraft = d; cedOpen = null; cedEach.clear(); cedMore.clear(); drawCabEditor(); notApplied();
  }));
}
// levels and slot options stay consistent: as many levels as "rows", options only for slots that exist
function cabNorm(c) {
  const R = +c.rows || 0;
  if (c.levels?.length) {
    const lv = c.levels.slice(0, R); while (lv.length < R) lv.push(lv.at(-1) ?? +c.per_row);
    if (new Set(lv).size === 1) { c.per_row = lv[0]; c.levels = []; } else { c.levels = lv; c.per_row = Math.max(...lv); }
  }
  if (c.slot_opts) {
    c.slot_opts = { ...c.slot_opts };
    for (const k of Object.keys(c.slot_opts)) { const [r, p] = k.split("-").map(Number); if (r > R || p % SLOT_BACK > lvSlots(c, r) || (p > SLOT_BACK && c.depth !== 2)) delete c.slot_opts[k]; }
  }
}
// the storage drawn large: boards, rods or boxes with its slots. Taken slots show their spool, a tap on a slot opens
// its options. With "each" every level has − and + of its own beside it. Removed slots are one grey block; then the
// slots show their numbers. data-k names every part, so that cabFlip can move it to its new place.
function cabBuild(c, each) {
  const u = c.unit || "rod", unit = u === "box" ? "Box" : u === "level" ? "Level" : "Rod", R = +c.rows || 0, occ = cabOcc(c), deep = c.depth === 2 && u !== "box";
  const P = Math.max(1, ...Array.from({ length: R }, (_, k) => lvSlots(c, k + 1))), cols = Math.min(P, P > 12 && P % 2 === 0 && P <= 24 ? P / 2 : 12);
  const nums = Object.values(c.slot_opts || {}).some((o) => o.off);
  const tipOf = (r, p) => { const o = slotOpt(c, r, p); return [o.off ? L("removed") : cabCode(c, r, p), !o.off && o.dry ? L("Dry box") : "", !o.off && o.mats?.length ? o.mats.map(matName).join(", ") : ""].filter(Boolean).join(" · "); };
  const cls = (o, hex) => `${o.off ? " off" : ""}${o.dry && !o.off ? " dry" : ""}${o.mats?.length && !o.off ? " mats" : ""}${hex && !o.off ? " on" : ""}`;
  const bg = (k) => `<i class="cvbg" data-k="${k}"></i>`;
  const rows = Array.from({ length: R }, (_, k) => k + 1).map((r) => {
    const n = lvSlots(c, r); let slots = "";
    for (let p = 1; p <= n; p++) {
      if (colOff(c, r, p)) {      // neighbours in the same line of the picture become one block
        const a = p; while (p < n && p % cols && colOff(c, r, p + 1)) p++;
        const t = esc(Lp(p - a + 1, "{0} slot removed", "{0} slots removed"));
        slots += `<button type="button" class="cvgap" data-k="g${r}-${a}" data-cbt="${r}-${a}" style="grid-column:span ${p - a + 1}" title="${t}" aria-label="${t}"></button>`;
        continue;
      }
      const o = slotOpt(c, r, p), b = deep ? slotOpt(c, r, SLOT_BACK + p) : {}, hex = occ.get(`${r}-${p}`), bhex = occ.get(`${r}-${SLOT_BACK + p}`), tip = tipOf(r, p), btip = deep ? tipOf(r, SLOT_BACK + p) : "";
      slots += `<button type="button" class="cvs${cls(o, hex)}" data-k="s${r}-${p}" data-cbt="${r}-${p}" title="${esc(tip)}" aria-label="${esc(tip + (btip ? ", " + btip : ""))}"${hex ? ` style="--c:${hex}"` : ""}>` +
        `${deep ? `<i class="cvback${cls(b, bhex)}" title="${esc(btip)}"${bhex ? ` style="--c:${bhex}"` : ""}>${b.dry && !b.off ? DROP_ICO : ""}</i>` : ""}<i class="cvdisc"></i>${o.dry && !o.off ? DROP_ICO : ""}` +
        `${o.off ? "" : o.mats?.length ? `<small>${esc(o.mats.length > 1 ? o.mats[0] + "+" : o.mats[0])}</small>` : nums ? `<small class="cvnum">${slotNum(c, r, p)}</small>` : ""}</button>`;
    }
    const lab = rowLab(c, r), aria = esc(L(unit) + " " + lab);
    return `<div class="cvrow${+c.lower_from === r ? " split" : ""}">${u === "level" && r > 1 ? `<i class="cvbg cvline" data-k="d${r}"></i>` : ""}${+c.lower_from === r ? `<i class="cvsplit" data-k="split"></i>` : ""}<span class="cvlab" data-k="l${r}" title="${aria}">${esc(lab)}</span><div class="cvslots" style="--n:${cols}">${u === "level" ? "" : bg(u + r)}${slots}</div>${each ? `<span class="cbstep" data-k="n${r}"><button type="button" data-cbn="${r}" data-d="-1" ${n <= 1 ? "disabled" : ""} aria-label="${esc(L("Fewer slots"))} ${aria}">−</button>` +
      `<input type="number" inputmode="numeric" min="1" max="40" value="${n}" data-cbv="${r}" aria-label="${aria}"><button type="button" data-cbn="${r}" data-d="1" ${n >= 40 ? "disabled" : ""} aria-label="${esc(L("More slots"))} ${aria}">+</button></span>` : ""}</div>`;
  }).join("");
  const count = cabSlotCount(c), levels = u === "box" ? Lp(R, "{0} box", "{0} boxes") : u === "level" ? Lp(R, "{0} level", "{0} levels") : Lp(R, "{0} rod", "{0} rods");
  return `<div class="cabview ${u}${each ? " each" : ""}${deep ? " deep" : ""}"><div class="cvframe">${u === "level" ? bg("level") : ""}${rows}</div></div>
    <p class="cvcount">${esc(levels)} · <b data-count="${count}">${esc(Lp(count, "{0} slot", "{0} slots"))}</b></p>
    <p class="sub cvhint">${esc(L(deep ? "Tap a slot in front or behind to remove it, make it a dry box or keep it for one material." : "Tap a slot to remove it, make it a dry box or keep it for one material."))}</p>`;
}
// where every part of the open picture stands (cabSnap, before a redraw), and from there to its new place (cabFlip):
// new slots pop up, removed ones shrink away, the frame grows or shrinks along. Returns how long that takes.
function cabSnap() {
  const card = $("#cabeditor .cabedit"), view = card?.querySelector(".cabview"); if (!view) return null;
  const o = view.getBoundingClientRect(), parts = new Map();
  view.querySelectorAll("[data-k]").forEach((el) => { const r = el.getBoundingClientRect(); parts.set(el.dataset.k, { el, x: r.left - o.left + view.scrollLeft, y: r.top - o.top, w: r.width, h: r.height }); });
  return { id: card.dataset.ced, cls: view.className, h: o.height, left: view.scrollLeft, parts, counts: [...$("#cabeditor").querySelectorAll("[data-count]")].map((b) => b.dataset.count) };
}
function cabFlip(old) {
  if (!old) return 0;
  const card = $("#cabeditor .cabedit"), view = card?.querySelector(".cabview");
  if (!view || card.dataset.ced !== old.id) return 0;
  view.scrollLeft = old.left;
  if (document.documentElement.classList.contains("calm") || !view.animate || view.querySelectorAll("[data-k]").length > 500) return 0;
  const O = { duration: 340, easing: "cubic-bezier(.22,.8,.3,1)" }, now = cabSnap(), unit = (c) => c.match(/\b(level|rod|box)\b/)?.[0], same = unit(old.cls) === unit(now.cls);
  let moved = false;
  for (const [k, n] of now.parts) {
    const a = old.parts.get(k), isBg = n.el.matches(".cvbg, .cvsplit"), isSlot = n.el.matches(".cvs, .cvgap");
    if (!a || (isBg && !same)) { moved = true; n.el.animate(isSlot ? [{ opacity: 0, transform: "scale(.3)" }, { opacity: 1, transform: "none" }] : [{ opacity: 0 }, { opacity: 1 }], O); continue; }
    const dx = a.x - n.x, dy = a.y - n.y;
    if (Math.abs(dx) < .5 && Math.abs(dy) < .5 && Math.abs(a.w - n.w) < .5 && Math.abs(a.h - n.h) < .5) continue;
    moved = true;
    if (isBg) { const l = n.el.offsetLeft, t = n.el.offsetTop; n.el.animate([{ left: l + dx + "px", top: t + dy + "px", width: a.w + "px", height: a.h + "px" }, { left: l + "px", top: t + "px", width: n.w + "px", height: n.h + "px" }], O); }
    else n.el.animate([{ transformOrigin: "0 0", transform: `translate(${dx}px,${dy}px)${isSlot ? ` scale(${a.w / n.w},${a.h / n.h})` : ""}` }, { transformOrigin: "0 0", transform: "none" }], O);
  }
  for (const [k, a] of old.parts) {
    if (now.parts.has(k)) continue;
    moved = true;
    const g = a.el, isBg = g.matches(".cvbg, .cvsplit"), isSlot = g.matches(".cvs, .cvgap");
    if (isBg && !same) continue;
    g.removeAttribute("data-k"); g.removeAttribute("data-cbt"); g.setAttribute("aria-hidden", "true"); g.tabIndex = -1; g.classList.add("cvghost");
    Object.assign(g.style, { left: a.x + "px", top: a.y + "px", width: a.w + "px", height: a.h + "px" });
    isBg ? view.prepend(g) : view.append(g);
    g.animate(isSlot ? [{ opacity: 1, transform: "none" }, { opacity: 0, transform: "scale(.3)" }] : [{ opacity: 1 }, { opacity: 0 }], { ...O, duration: 240, fill: "forwards" }).onfinish = () => g.remove();
  }
  if (Math.abs(old.h - now.h) > .5) {
    view.classList.add("moving");
    const an = view.animate([{ height: old.h + "px" }, { height: now.h + "px" }], O); an.onfinish = an.oncancel = () => view.classList.remove("moving");
  }
  // the number of slots: a short nudge when it changed
  [...$("#cabeditor").querySelectorAll("[data-count]")].forEach((b, i) => { if (old.counts[i] !== undefined && old.counts[i] !== b.dataset.count) b.animate([{ transform: "scale(1.28)", color: "var(--accent)" }, { transform: "none" }], { duration: 420, easing: "ease-out" }); });
  return moved ? O.duration : 0;
}
const DROP_ICO = '<svg class="dropico" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3c3.5 4.5 6 7.6 6 11a6 6 0 0 1-12 0c0-3.4 2.5-6.5 6-11z"/></svg>';
// The window of one slot (with two rows: of the front and of the back slot): dry box, only some materials, remove it or
// several side by side. On removed slots: use them again, count on behind them or not. Resolves with what changes in
// the storage, or null.
async function slotMenu(c, key, back) {
  const r = +key.split("-")[0], N = lvSlots(c, r), deep = c.depth === 2, D = deep ? [0, SLOT_BACK] : [0], applied = !!c.key && !!SET().setup_done;
  let p = +key.split("-")[1], side = back && deep ? 1 : 0, n = 1, both = false;
  const at = (q, d) => ({ ...slotOpt(c, r, d + q) }), gone = colOff(c, r, p);
  if (gone) { while (p > 1 && colOff(c, r, p - 1)) p--; while (p + n <= N && colOff(c, r, p + n)) n++; both = true; }
  const o = D.map((d) => at(p, d)), later = (q) => { for (let x = q + 1; x <= N; x++) if (!colOff(c, r, x)) return true; return false; };
  let count = gone && colOff(c, r, p, "gap");
  const off = () => !!o[side].off;
  // as many as stand side by side in the same state
  const max = () => { let k = 1; while (p + k <= N && (both && !off() ? !colOff(c, r, p + k) : !!slotOpt(c, r, D[side] + p + k).off === off())) k++; return k; };
  const chips = () => `<button type="button" data-mat="*" class="mchip${!o[side].mats?.length ? " on" : ""}">${L("Everything")}</button>` +
    MAT_GROUPS.map((g) => `<button type="button" data-mat="${g}" class="mchip${o[side].mats?.includes(g) ? " on" : ""}">${esc(matName(g))}</button>`).join("");
  const title = () => gone ? L("Removed slots") : off() ? L("Removed slot") : L("Slot {0}", cabCode(c, r, D[side] + p));
  const label = () => off() ? (n > 1 ? L("Use {0} slots again", n) : L("Use the slot again")) : n > 1 ? L("Remove {0} slots", n) : L("Remove slot");
  const body = () => `${deep && !gone ? `<div class="seg on-always ceseg sideseg" role="group">${[L("Front"), L("Behind")].map((t, i) => `<button type="button" data-side="${i}" class="${side === i ? "on" : ""}">${t}</button>`).join("")}</div>` : ""}
    ${off() ? `<p class="sub">${esc(L(gone ? "Something else stands here, or the place stays empty." : "This slot is removed."))}${gone && applied && count && later(p + n - 1) ? " " + esc(L("When you use the slots again, the ones behind them get new numbers.")) : ""}</p>` :
    `<div class="celist">${ceRow('data-so="dry"', o[side].dry, L("Is this slot a dry box?"), L("Closed, with desiccant: drying becomes due here only after twice the time."))}</div>
    <div class="cesec">${L("What goes in here?")}</div><div class="cemats">${chips()}</div>
    <div class="cesec">${L("Does something else stand here, e.g. a crate?")}</div>`}
    ${gone ? (later(p + n - 1) ? `<div class="celist">${ceRow('data-so="count"', count, L("Count on behind the gap?"), esc(gapLine(c, r, p, n, true)) + "<br>" + esc(L("Otherwise: {0}", gapLine(c, r, p, n, false))))}</div>` : "") :
    `<div class="celist"><div class="cerow slotn"><span class="cerowt">${L(off() ? "How many slots side by side come back?" : "How many slots side by side go?")}</span>${ceStep('data-so="n"', n, 1, max())}</div>${deep && !off() ? ceRow('data-so="both"', both, L(side ? "Also the ones in front?" : "Also the ones behind?"), "") : ""}</div>`}`;
  const pr = ask(`<div class="slotmenu">${body()}</div>`, { block: true, noCancel: true, title: title(), ok: L("Done"), cls: "slotdlg", extra: [{ label: label(), value: "off", danger: !off() }] });
  const dlg = [...document.querySelectorAll(".slotdlg")].at(-1), box = dlg?.querySelector(".slotmenu");
  const bind = () => {
    box.querySelectorAll("[data-mat]").forEach((b) => (b.onclick = () => { o[side].mats = b.dataset.mat === "*" ? [] : matToggle(o[side].mats, b.dataset.mat); draw(); }));
    box.querySelectorAll("[data-side]").forEach((b) => (b.onclick = () => { side = +b.dataset.side; n = 1; both = false; draw(); }));
    const on = (k, f) => { const e = box.querySelector(`[data-so="${k}"]`); if (e) e.onchange = () => f(e); };
    on("dry", (e) => (o[side].dry = e.checked)); on("count", (e) => (count = e.checked));
    on("both", (e) => { both = e.checked; n = Math.min(n, max()); draw(); });
    on("n", (e) => { n = Math.min(max(), Math.max(1, Math.round(+e.value) || 1)); draw(); });
    ceSteppers(box);
  };
  const draw = () => {
    box.innerHTML = body(); dlg.querySelector("h3").textContent = title();
    const b = dlg.querySelector('[data-dx="0"]'); b.textContent = label(); b.classList.toggle("danger", !off()); bind();
  };
  if (box) bind();
  const v = await pr;
  if (v !== "off" && v !== true) return null;
  // front and back of every column, changed and then written again: a back slot only where it differs from the front
  const cols = Array.from({ length: N + 1 }, (_, q) => D.map((d) => at(q, d))), out = { ...(c.slot_opts || {}) }, set = { slot_opts: out };
  cols[p] = o;
  const was = Array.from({ length: N + 1 }, (_, q) => q > 0 && colOff(c, r, q)), remove = !off();
  if (v === "off") for (let q = p; q < p + n; q++) (both ? D.map((_, i) => i) : [side]).forEach((i) => { if (remove) cols[q][i].off = true; else { delete cols[q][i].off; delete cols[q][i].gap; } });
  const full = (q) => cols[q].every((x) => x.off), fresh = []; for (let q = 1; q <= N; q++) if (full(q) && !was[q]) fresh.push(q);
  if (fresh.length) {
    let go = true;      // a storage in use: new numbers only when wanted (asked once)
    if (applied && Array.from({ length: N }, (_, k) => k + 1).some((q) => q > fresh[0] && !full(q))) {
      if (c.gap_ask === undefined) c.gap_ask = await gapAsk(c, r, fresh[0], fresh.length);
      go = c.gap_ask; set.gap_ask = go;
    }
    fresh.forEach((q) => cols[q].forEach((x) => { if (go) x.gap = true; else delete x.gap; }));
  } else if (gone && v === true) for (let q = p; q < p + n; q++) cols[q].forEach((x) => { if (count) x.gap = true; else delete x.gap; });
  const clean = (x) => ({ ...(x.off ? { off: true } : {}), ...(x.off && x.gap ? { gap: true } : {}), ...(x.dry ? { dry: true } : {}), ...(x.mats?.length ? { mats: x.mats } : {}) });
  for (let q = 1; q <= N; q++) {
    const [f, b] = cols[q].map(clean), fk = `${r}-${q}`, bk = `${r}-${SLOT_BACK + q}`;
    if (Object.keys(f).length) out[fk] = f; else delete out[fk];
    if (b && JSON.stringify(b) !== JSON.stringify(f)) out[bk] = b; else delete out[bk];
  }
  return set;
}
// the numbers of a level with a gap of n slots from position p on: "1 2 3 ▢ 4 5 6" counted on, or "1 2 3 ▢ 7 8 9"
function gapLine(c, r, p, n, on) {
  const x = { ...c, depth: 1, slot_opts: {} }, N = lvSlots(c, r);
  for (let q = 1; q <= N; q++) if (q >= p && q < p + n) x.slot_opts[`${r}-${q}`] = on ? { off: true, gap: true } : { off: true }; else if (colOff(c, r, q)) x.slot_opts[`${r}-${q}`] = colOff(c, r, q, "gap") ? { off: true, gap: true } : { off: true };
  const out = []; for (let q = 1; q <= N; q++) { const o = slotOpt(x, r, q); if (!o.off) out.push(slotNum(x, r, q)); else if (out.at(-1) !== "▢") out.push("▢"); }
  return out.join(" ");
}
// removing slots of a storage in use: new numbers behind the gap, or keep them
const gapAsk = (c, r, p, n) => ask(`<p>${esc(L("Which numbers should the slots behind the gap have?"))}</p>
  <div class="gapask"><div><b>${esc(L("Count on"))}</b><code>${esc(gapLine(c, r, p, n, true))}</code><small>${esc(L("The spools move along by themselves. Print the labels of this level again."))}</small></div>
  <div><b>${esc(L("Keep the numbers"))}</b><code>${esc(gapLine(c, r, p, n, false))}</code><small>${esc(L("The labels stay right, some numbers are missing."))}</small></div></div>`,
  { block: true, title: L("Numbers behind the gap"), ok: L("Count on"), cancel: L("Keep the numbers") });
// "?" next to the storage intro: what a storage is, with two drawn examples
const HELP_COLORS = ["#e5484d", "#f5a524", "#f2d544", "#46a758", "#12a594", "#3e82f7", "#8e4ec6", "#e93d82", "#8d6e63", "#f4f4f2", "#2b2b2b", "#9aa0a6"];
// spools seen from the front as they stand on a shelf or hang on a rod: edge on, the filament between two flanges
function helpSpool(x, y, w, h, i, id) {
  const fw = Math.max(1.4, w * 0.13), fh = h * 0.84;
  return `<g class="hsp"><rect class="fil" x="${(x + fw - 0.5).toFixed(2)}" y="${(y - fh / 2).toFixed(2)}" width="${(w - 2 * fw + 1).toFixed(2)}" height="${fh.toFixed(2)}" fill="${HELP_COLORS[i % HELP_COLORS.length]}"/>` +
    `<rect class="cyl" x="${(x + fw - 0.5).toFixed(2)}" y="${(y - fh / 2).toFixed(2)}" width="${(w - 2 * fw + 1).toFixed(2)}" height="${fh.toFixed(2)}" fill="url(#${id})"/>` +
    `<rect class="fl" x="${x}" y="${(y - h / 2).toFixed(2)}" width="${fw.toFixed(2)}" height="${h}" rx="${(fw / 2).toFixed(2)}"/>` +
    `<rect class="fl" x="${(x + w - fw).toFixed(2)}" y="${(y - h / 2).toFixed(2)}" width="${fw.toFixed(2)}" height="${h}" rx="${(fw / 2).toFixed(2)}"/></g>`;
}
// light from above: the round filament body is lighter at the top, darker at the bottom
const helpDefs = (id, dir = "v") => `<defs><linearGradient id="${id}" x1="0" y1="0" x2="${dir === "h" ? 1 : 0}" y2="${dir === "h" ? 0 : 1}">
  <stop offset="0" stop-color="#fff" stop-opacity=".38"/><stop offset=".35" stop-color="#fff" stop-opacity=".06"/>
  <stop offset=".7" stop-color="#000" stop-opacity=".06"/><stop offset="1" stop-color="#000" stop-opacity=".3"/></linearGradient></defs>`;
function cabHelpPic(kind) {
  if (kind === "depth") {      // #177: one level from above, a back and a front row (each spool a narrow strip)
    let out = helpDefs("hcyl-d", "h") + `<rect class="body" x="66" y="4" width="186" height="68" rx="7"/>`;
    for (let k = 0; k < 7; k++) {
      const x = 78 + k * 24.5;
      out += `<g opacity=".5"><rect class="fil" x="${x}" y="10" width="15" height="25" rx="2" fill="${HELP_COLORS[(k * 7 + 3) % 12]}"/><rect class="cyl" x="${x}" y="10" width="15" height="25" rx="2" fill="url(#hcyl-d)"/></g>` +
        `<rect class="fil" x="${x}" y="41" width="15" height="25" rx="2" fill="${HELP_COLORS[(k * 7 + 1) % 12]}"/><rect class="cyl" x="${x}" y="41" width="15" height="25" rx="2" fill="url(#hcyl-d)"/>`;
    }
    out += `<text class="dimt" x="32" y="26">${esc(L("back"))}</text><text class="dimt" x="32" y="57">${esc(L("front"))}</text>`;
    return `<svg class="cabpic" viewBox="0 0 260 76" aria-hidden="true">${out}</svg>`;
  }
  if (kind === "rod") {        // a rod on the wall, seen from the front: two brackets, the spools threaded on it side by side
    let out = helpDefs("hcyl-r") + `<path class="rod" d="M12 41h236"/>` +
      `<rect class="bracket" x="15" y="6" width="7" height="44" rx="3.5"/><rect class="bracket" x="238" y="6" width="7" height="44" rx="3.5"/>`;
    for (let i = 0; i < 8; i++) out += helpSpool(33 + i * 24.6, 41, 21, 64, i * 5 + 2, "hcyl-r");
    out += `<path class="dim" d="M33 82v4h195v-4"/><text class="dimt" x="130.5" y="99">8</text>`;
    return `<svg class="cabpic" viewBox="0 0 260 104" aria-hidden="true">${out}</svg>`;
  }
  const X = 30, W = 222, CW = W / 3, RH = 38, Y = 6;
  let out = helpDefs("hcyl-g") + `<rect class="body" x="${X}" y="${Y}" width="${W}" height="${RH * 3}" rx="6"/>`;
  for (let r = 1; r < 3; r++) out += `<path class="board" d="M${X} ${Y + r * RH}h${W}"/>`;
  for (let c = 1; c < 3; c++) out += `<path class="board" d="M${X + c * CW} ${Y}v${RH * 3}"/>`;
  for (let r = 0; r < 3; r++) {
    out += `<circle class="lvl" cx="13" cy="${Y + r * RH + RH / 2}" r="9"/><text class="lvlt" x="13" y="${Y + r * RH + RH / 2 + 3.6}">${r + 1}</text>`;
    for (let c = 0; c < 3; c++) for (let k = 0; k < 4; k++)     // standing on the board: the bottom of the compartment
      out += helpSpool(X + c * CW + 8 + k * 15.2, Y + (r + 1) * RH - 15.5, 13, 29, (r * 5 + c * 4 + k) * 7, "hcyl-g");
  }
  out += `<rect class="hl" x="${X - 3}" y="${Y - 3}" width="${W + 6}" height="${RH + 6}" rx="8"/>` +
    `<rect class="hlpill" x="${X + W + 7}" y="${Y + RH / 2 - 9}" width="26" height="18" rx="9"/><text class="hlt" x="${X + W + 20}" y="${Y + RH / 2 + 4}">12</text>` +
    `<path class="dim" d="M${X + 6} ${Y + RH * 3 + 7}v4h${CW - 12}v-4"/><text class="dimt" x="${X + CW / 2}" y="${Y + RH * 3 + 24}">4</text>`;
  return `<svg class="cabpic" viewBox="0 0 290 150" aria-hidden="true">${out}</svg>`;
}
// "?" in storage setup: first the short film with examples; "All details" opens the long text with every switch
async function storageFilm() {
  const p = ask(`<div class="stfilm"></div>`, { title: L("Setting up storage"), block: true, noCancel: true, ok: L("Got it"), cls: "helpdlg filmdlg",
    extra: [{ label: L("All details"), value: "more" }] });
  const host = [...document.querySelectorAll(".stfilm")].at(-1);
  const stop = mountIntro(host, { film: "storage" });
  const v = await p; stop();
  if (v === "more") cabHelpText();
}
$("#cabhelp").onclick = (e) => { e.stopPropagation(); storageFilm(); };
function cabHelpText() {
  const card = (pic, title, text) => `<section class="hcard"><div class="hstage">${pic}</div><h4>${title}</h4><p class="sub">${text}</p></section>`;
  const row = (ico, title, text) => `<div class="hrow"><span class="hico" aria-hidden="true"><svg viewBox="0 0 24 24">${ico}</svg></span><div><h4>${title}</h4><p class="sub">${text}</p></div></div>`;
  ask(`<div class="cabhelp">
    <p class="hlead">${L("A storage is any place where your spools have a fixed spot – a cabinet, a shelf unit, a rod on the wall or a stack of boxes. You choose the name.")}</p>
    <p class="hlead">${L("First choose what it is: a <b>cabinet</b>, a <b>rod</b> or <b>boxes</b>. Then enter how many levels it has and how many spools fit side by side. The picture grows along.")}</p>
    ${card(cabHelpPic("grid"), L("Example: shelf unit with 3 × 3 compartments"), L("4 spools fit in each compartment, so one level holds 3 × 4 = 12. Set up: <b>3 levels</b> with <b>12 slots</b> each."))}
    ${card(cabHelpPic("rod"), L("Example: a rod on the wall"), L("Set up: <b>1 rod</b> with as many spools as fit on it, here <b>8</b>."))}
    ${card(cabHelpPic("depth"), L("Two rows one behind the other"), L("If spools stand in two rows on one level, turn on the question about <b>two rows</b> under “More settings”. The back slots end in {0}, e.g. {1}. New spools go to the front first, to the back only when the front is full. Above the storage you switch between front, back and both.", esc(LET().back), esc(`S-1-3${LET().back}`)))}
    <div class="hrows">
      ${row('<rect x="3" y="5" width="8" height="6" rx="1.5"/><rect x="13" y="5" width="8" height="6" rx="1.5"/><rect x="3" y="13" width="8" height="6" rx="1.5"/><rect x="13" y="13" width="8" height="6" rx="1.5"/>', L("Boxes"), L("With “Boxes” every box is a place of its own with a code and a label. You enter how many boxes there are and how many spools fit in one."))}
      ${row('<path d="M4 7h16M4 12h10M4 17h7"/><circle cx="18" cy="16" r="3"/>', L("What goes in here?"), L("Choose which materials belong in a storage, e.g. PLA on the open shelf, PETG and TPU in the closed box. New spools are then proposed for the right storage. “Everything” takes all materials."))}
      ${row('<rect x="3" y="5" width="5" height="6" rx="1.3"/><rect x="10" y="5" width="5" height="6" rx="1.3"/><rect x="17" y="5" width="4" height="6" rx="1.3" stroke-dasharray="2 1.6"/><rect x="3" y="13" width="5" height="6" rx="1.3"/><rect x="10" y="13" width="5" height="6" rx="1.3"/>', L("Slots"), L("Not the same number everywhere? Then each level gets its own − and + in the picture. Tap a slot to make it a dry box, keep it for certain materials or remove it, also several side by side where a crate stands. With two rows the front and the back slot are set one by one."))}
      ${row('<path d="M12 3c3.5 4.5 6 7.6 6 11a6 6 0 0 1-12 0c0-3.4 2.5-6.5 6-11z"/><path d="M4 4l16 16"/>', L("Dry place"), L("Closed, with desiccant or a dehumidifier: here it takes twice as long until PixxelSpool suggests drying an opened spool."))}
      ${row('<circle cx="7" cy="12" r="4"/><circle cx="17" cy="12" r="4"/><path d="M7 12h.01M17 12h.01"/>', L("Several spools of one color"), L("When switched on, a further spool of a color gets a slot next to it in this storage. Otherwise each color has one slot and further spools of it go in the reserve. You set this for each storage."))}
      ${row('<path d="M4 6h16M4 18h16"/><path d="M3 12h18" stroke-dasharray="3 2.5"/>', L("Divider"), L("A divider splits a storage into an upper and a lower part, e.g. when the lower rods hold other materials. On a wide screen the lower part can stand on the right beside the upper part."))}
      ${row('<path d="M4 8l8-4 8 4v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"/><path d="M4 8h16M10 12h4"/>', L("Reserve"), L("Reserves have no fixed slots and no order. They take further spools of a color that already has its slot, new spools when the storage is full, and everything you put there yourself, e.g. stock. Add them below the storages with “Add reserve”: one that belongs to a storage (a spare compartment in the cabinet) or one with a place of its own (e.g. a box in the basement).") + " " + L("With “Move rarely used colors here?” a reserve also makes room when the storage is full: a color not printed for some months (3 unless you set otherwise) moves there, and comes back when you print it again."))}
    </div>
  </div>`, { title: L("Setting up storage"), block: true, noCancel: true, ok: L("Got it"), cls: "helpdlg" });
}
function addRes() {
  const d = resEdits(), name = freeName(L("Reserve"), d);
  d.push({ key: "", code: autoCode(name, d.map((x) => x.code)), name, areas: 1, dry: false, mats: [], cab: "" });
  resDraft = d; cedOpen = "r" + (d.length - 1); drawCabEditor(); notApplied(); cedShow();
}
function addCab() {
  const d = cabEdits();   // a new storage first asks what it is
  d.push({ key: "", tmp: "new" + Date.now(), code: "", name: "", label: "", unit: "level", rows: "", per_row: "", numbering: "num", dry: false, mats: [], lower_from: 0, lower_beside: false, depth: 1, multi: false });
  cabDraft = d; cedOpen = "c" + (d.length - 1); drawCabEditor(); notApplied(); cedShow();
}
// scrolls only when hardly anything of the open card is on the screen, and never so far that its tile is gone
function cedShow() {
  requestAnimationFrame(() => {
    const card = document.querySelector(`.cabedit[data-ced="${cedOpen}"]`), tile = document.querySelector(`.cedtile[data-ced="${cedOpen}"]`); if (!card || !tile) return;
    const sc = wiz.open ? $("#wizbody") : document.scrollingElement, b = wiz.open ? sc.getBoundingClientRect() : { top: ($("header")?.getBoundingClientRect().bottom || 0), bottom: innerHeight };
    const want = card.getBoundingClientRect().top - (b.bottom - Math.min(420, (b.bottom - b.top) * .7)), most = tile.getBoundingClientRect().top - b.top - 12;
    const by = Math.min(want, most); if (by > 0 || most < 0) sc.scrollBy({ top: most < 0 ? most : by, behavior: CALM.matches ? "auto" : "smooth" });
  });
}
