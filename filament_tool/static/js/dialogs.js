// Dialogs, the side panel as a sheet
// ------------------------------------------------------------ side panel
// refill (spool without its own reel) as a switch
const refillSwitch = (on) => `<label class="tgl" title="${esc(L("Refill: filament without its own spool"))}"><input type="checkbox" role="switch" id="refill" ${on ? "checked" : ""}><span class="tglui" aria-hidden="true"></span>${T("refill")}</label>`;
// release notes (CHANGELOG excerpt) as simple formatted text: version and section headings, bullets, bold, code
function mdNotes(md) {
  const inl = (t) => esc(t).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/`([^`]+)`/g, "<code>$1</code>").replace(/\n/g, "<br>");
  const out = []; let li = null, inList = false, para = [];
  // a long list (a big release) shows the titles, a tap opens the text
  const long = String(md || "").length > 3000;
  const item = (t) => { const m = long && t.match(/^\*\*(.+?):?\*\*:?\s*(\S[\s\S]*)$/); return m ? `<li class="fold"><details><summary>${inl(m[1])}</summary>${inl(m[2])}</details></li>` : `<li>${inl(t)}</li>`; };
  const flush = () => { if (li != null) { out.push(item(li)); li = null; } };
  // lines wrapped in the file belong to one paragraph, only an empty line ends it
  const endPara = () => { if (para.length) { out.push(`<p>${inl(para.join(" "))}</p>`); para = []; } };
  const close = () => { endPara(); flush(); if (inList) { out.push("</ul>"); inList = false; } };
  for (const raw of String(md || "").split("\n")) {
    const line = raw.trimEnd();
    if (li != null && /^\s+-\s+/.test(line)) { li += "\n" + line.replace(/^\s+-\s+/, "• "); continue; }     // a point below a point stays with it
    if (/^\s*-\s+/.test(line)) { endPara(); flush(); if (!inList) { out.push("<ul>"); inList = true; } li = line.replace(/^\s*-\s+/, ""); continue; }
    if (li != null && /^\s+\S/.test(line)) { li += " " + line.trim(); continue; }
    if (para.length && /^[^#\s]/.test(line)) { para.push(line.trim()); continue; }
    close();
    if (/^##\s/.test(line)) out.push(`<h4>${inl(line.replace(/^##\s+/, "").replace(/[[\]]/g, ""))}</h4>`);
    else if (/^###\s/.test(line)) out.push(`<h5>${inl(line.replace(/^###\s+/, ""))}</h5>`);
    else if (line.trim()) para = [line.trim()];
  }
  close();
  return out.join("");
}
// ------------------------------------------------------------ own dialogs instead of the browser's confirm()/prompt()
// ask(text, {ok, cancel, danger, title, input: {value, placeholder, suffix, inputmode}, extra: [{label, value}]})
// resolves with true/false, or with the typed text / null when there is an input, or with an extra button's value
// choices: [{label, value, on}] instead of OK: one of several, what applies now (on) is highlighted, "Cancel" apart below
// line under an "empty" question: the empty reel goes to the counter of empty spools (for refills)
// an empty spool that counts for refills: a spool (not a loose refill), Bambu or an other brand whose spools take refills
const countsEmpty = (s) => (!s.is_refill || !!s.ams_slot) && (!s.brand || !!s.count_empty);
// "Mark as empty" for one spool asks first, unless switched off there ("Don't ask again") or in Options › Used-up spools
const NOASK = `<label class="noask"><input type="checkbox" id="noask"> ${L("Don't ask again")}</label>`;
async function askEmpty(text, o) {
  const ok = await askConfirm(text, o);
  if (ok && document.querySelector("#noask")?.checked) { await saveSettings({ ask_empty: false }); toast(L("Won't ask again. You can switch it back on in Options › Used-up spools.")); }
  return ok;
}
const emptyHint = (n = 1) => { if (!n) return ""; const c = +(SET().empty_spools ?? 0); return `<span class="dlgnote">${esc(L("Empty spools for refills: {0} → {1}", c, c + n))}</span>`; };
// Filament check at print start: a filament that does not suit the nozzle or the printer (data per Bambu Lab line).
// Shown once per print; "Don't show again" switches it off (Options › Printer).
// the same wording as the line notes in the catalog (i)
const FIT_TEXT = {
  n02: { no: "Not for the 0.2 mm nozzle", norec: "0.2 mm nozzle not recommended" },
  steel: { no: "Needs a hardened steel nozzle, not for stainless steel", norec: "Stainless steel nozzle not recommended, use a hardened one" },
  encl: { no: "Needs an enclosed printer" },
  ams: { no: "External spool only, not for any AMS" },
  ht: { no: "Only for the AMS HT, not for AMS 2 Pro, AMS or AMS lite" },
  lite: { no: "Not for the AMS lite" },
};
let fitAsking = false;
async function checkFit() {
  if (fitAsking || SET().fit_warn === false) return;
  let seen = []; try { seen = JSON.parse(localStorage.getItem("fitSeen") || "[]"); } catch (e) {}
  const j = (overview?.jobs || []).find((x) => x.active && x.fit?.length && !seen.includes(`${x.printer}|${x.task || x.name}`));
  if (!j) return;
  localStorage.setItem("fitSeen", JSON.stringify([...seen, `${j.printer}|${j.task || j.name}`].slice(-30)));
  const rows = j.fit.map((f) => `<li><span class="sw" style="background:${esc(f.hex || "#ccc")}"></span><div><b>${esc([f.line, f.color].filter(Boolean).join(" "))}</b>
    <span class="sub">${esc(traySlot(f.slot, j.printer))}</span><br>${f.issues.map((i) => `<span class="${i.level === "no" ? "fitno" : "fitrec"}">${esc(L(FIT_TEXT[i.code]?.[i.level] || i.code))}</span>`).join(" · ")}</div></li>`).join("");
  fitAsking = true;
  const off = await noteOnce(`<p>${esc(L("The print {0} uses filament that does not suit the nozzle or the printer:", j.name || L("Print job")))}</p><ul class="fitlist">${rows}</ul>`,
    { title: L("Check the filament"), warn: true });
  fitAsking = false;
  if (off) { await saveSettings({ fit_warn: false }); toast(L("Switched off. You can switch it on again in Options › Printer card.")); }
}
// one-time notes: the text, "Don't show again" and OK, the same everywhere; resolves true when "Don't show again" was ticked
async function noteOnce(html, { title, warn } = {}) {
  const t = ask(`${html}<label class="chk noagain"><input type="checkbox"><span>${esc(L("Don't show again"))}</span></label>`,
    { block: true, noCancel: true, title, warn, ok: L("OK") });
  const box = [...document.querySelectorAll(".dlgwrap .noagain input")].pop();
  await t;
  return !!box?.checked;
}
// beta.18: after an order: is there a slot in the storage for every new color on the way? (more spools of a color
// that already has a slot go to the reserve and need none)
// ordered colors that have no spool in a storage slot yet: each will need a slot of its own
function orderedNeed() {
  if (!overview?.slots) return 0;
  const placed = new Set(overview.slots.flatMap((sl) => sl.spools).filter((sp) => sp.in_cabinet).map((sp) => sp.product_id));
  for (const sl of overview.slots) if (sl.lock?.product && !sl.spools.length) placed.add(sl.lock.product.id);     // its slot waits for it
  return new Set((insights?.shopping?.noted || []).filter((p) => p.state === "ordered" && !placed.has(p.id)).map((p) => p.id)).size;
}

async function spaceInfo() {
  const s = overview?.stats;
  if (SET().space_warn === false || !s?.cabinet_slots) return;
  const need = orderedNeed();
  const free = Math.max(0, s.cabinet_slots - s.cabinet_used - (s.cabinet_locked || 0));
  if (need <= free) return;
  const off = await noteOnce(`<p>${esc(Lp(need, "{0} new color is on the way, it needs its own slot in the storage.", "{0} new colors are on the way, each needs its own slot in the storage."))}
    ${esc(free ? Lp(free, "Only {0} slot is free.", "Only {0} slots are free.") : L("No slot is free."))}</p>
    <p class="sub">${esc(L("Colors without a slot go to the reserve until you make room."))}</p>`, { title: L("Not enough room in the storage"), warn: true });
  if (off) { await saveSettings({ space_warn: false }); toast(L("Switched off. You can switch it on again in the settings of the page Shopping.")); }
}

function ask(text, o = {}) {
  return new Promise((resolve) => {
    const prev = document.activeElement;
    const wrap = document.createElement("div"); wrap.className = "dlgwrap";
    const inp = o.input ? `<div class="dlgin"><input id="dlginput" type="${o.input.type || "text"}" ${o.input.inputmode ? `inputmode="${o.input.inputmode}"` : ""}${o.input.money ? " data-money" : ""} value="${esc(o.input.value ?? "")}" placeholder="${esc(o.input.placeholder ?? "")}" autocomplete="${o.input.type === "password" ? "current-password" : "off"}">${o.input.suffix ? `<span>${esc(o.input.suffix)}</span>` : ""}</div>` : "";
    const warnIco = o.warn ? `<span class="dlgwarn" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.3 3.9 1.8 18.5A2 2 0 0 0 3.5 21.5h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4.5"/><path d="M12 17.5h.01"/></svg></span>` : "";
    wrap.innerHTML = `<div class="dlg askdlg${o.block ? "" : " simple"}${o.cls ? " " + o.cls : ""}${o.warn ? " warn" : ""}${o.red ? " red" : ""}" role="dialog" aria-modal="true">${warnIco}${o.title ? `<h3>${esc(o.title)}</h3>` : ""}${o.block ? text : `<p>${o.html ? text : esc(text)}</p>`}${inp}${o.choices ? `<div class="dlgpick">${o.choices.map((x, i) => `<button data-dp="${i}" aria-pressed="${!!x.on}"${x.on || x.danger ? ` class="${x.on ? "on" : "danger"}"` : ""}>${x.ico || ""}${x.sub || x.rec ? `<span class="dpt">${x.rec ? `<span class="dprec">${esc(L("recommended"))}</span>` : ""}<b>${esc(x.label)}</b>${x.sub ? `<small>${esc(x.sub)}</small>` : ""}</span>` : esc(x.label)}</button>`).join("")}</div>` : ""}
      <div class="actions">${(o.extra || []).map((x, i) => x.hidden ? "" : `<button data-dx="${i}"${x.danger ? ' class="danger"' : ""}>${esc(x.label)}</button>`).join("")}<span class="grow"></span>
      ${o.noCancel ? "" : `<button data-dc>${esc(o.cancel || L("Cancel"))}</button>`}${o.choices ? "" : `<button data-dok class="${o.danger || o.red ? "danger solid" : o.warn ? "warnbtn" : "primary"}">${esc(o.ok || L("OK"))}</button>`}</div></div>`;
    document.body.append(wrap);
    requestAnimationFrame(() => wrap.classList.add("in"));
    const field = wrap.querySelector("#dlginput"), okBtn = wrap.querySelector("[data-dok]");
    let wait = o.wait | 0, waitT = null;     // o.wait: the OK button can only be pressed after this many seconds
    if (wait > 0) {
      const tick = () => { okBtn.disabled = wait > 0; okBtn.textContent = (o.ok || L("OK")) + (wait > 0 ? ` (${wait})` : ""); if (wait-- > 0) waitT = setTimeout(tick, 1000); };
      tick();
    }
    // a long dialog opens at its top: the button at the bottom gets the focus without scrolling there
    (field || (wait > 0 ? wrap.querySelector("[data-dc]") : okBtn) || okBtn || wrap.querySelector(".dlgpick .on, .dlgpick button")).focus({ preventScroll: !field }); field?.select();
    const done = (v) => { clearTimeout(waitT); document.removeEventListener("keydown", key, true); wrap.classList.remove("in"); setTimeout(() => wrap.remove(), 180); prev?.focus?.({ preventScroll: true }); resolve(v); };
    const okv = () => (o.input ? field.value : true), nov = o.input ? null : false;
    // o.before: run on OK while the dialog stays open (the button waits); the dialog closes only when it gives true
    const submit = async () => {
      if (okBtn.disabled) return;
      if (!o.before) return done(okv());
      okBtn.disabled = true; okBtn.classList.add("busy"); let ok = false;
      try { ok = await o.before(); } catch (e) {}
      okBtn.classList.remove("busy"); okBtn.disabled = false;
      if (ok) done(okv());
    };
    const key = (e) => { if ([...document.querySelectorAll(".dlgwrap")].pop() !== wrap) return;      // a window on top of this one has the keys
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); if (!o.esc?.()) done(nov); } else if (e.key === "Enter" && (field || document.activeElement === wrap.querySelector("[data-dok]"))) { e.preventDefault(); submit(); } };
    document.addEventListener("keydown", key, true);
    wrap.onclick = (e) => {
      if ((e.target === wrap && !o.keep) || e.target.closest("[data-dc]")) return done(nov);      // o.keep: a tap beside it does not close it
      if (e.target.closest("[data-dok]")) return submit();
      const p = e.target.closest("[data-dp]"); if (p) return done(o.choices[+p.dataset.dp].value);
      const x = e.target.closest("[data-dx]"); if (x) done(o.extra[+x.dataset.dx].value);
    };
  });
}
const askConfirm = (text, o) => ask(text, o);
// iOS hands a swipe on a sheet or dialog that has nothing to scroll on to the page behind it. Vertical swipes
// there stay where they are: a part that can scroll still scrolls (overscroll-behavior keeps it from passing on),
// everything else does nothing. The page above a spool sheet still scrolls. The same goes for the open menu (☰ / More).
{
  let x0 = 0, y0 = 0;
  const canScroll = (n, stop) => {
    for (; n && n !== stop; n = n.parentElement) {
      if (n.scrollHeight > n.clientHeight + 1 && /(auto|scroll)/.test(getComputedStyle(n).overflowY)) return true;
    }
    return false;
  };
  document.addEventListener("touchstart", (e) => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
  document.addEventListener("touchmove", (e) => {
    if (e.touches.length > 1) return;
    const t = e.target, b = document.body.classList;
    if (t.closest?.("#tabbar")) return e.preventDefault();   // a swipe on the tab bar scrolled the page behind it
    const box = t.closest?.(".dlgwrap, .swzoom, #wizard") || (b.contains("sheet") && t.closest?.("aside#panel")) || (b.contains("navopen") && t.closest?.("#nav, #navdim"));
    if (!box || getComputedStyle(box).position !== "fixed") return;
    const dx = e.touches[0].clientX - x0, dy = e.touches[0].clientY - y0;
    if (Math.abs(dy) <= Math.abs(dx)) return;   // sideways: rows of chips and the like scroll as before
    if (!canScroll(t, box.parentElement)) e.preventDefault();
  }, { passive: false });
  // mouse wheel / trackpad in a dialog (also the colour zoom and the setup wizard): a box that can still scroll that way scrolls, the page behind never does
  // (it took over once the box reached its end, e.g. at the end of the changelog)
  document.addEventListener("wheel", (e) => {
    const box = e.target.closest?.(".dlgwrap, .swzoom, #wizard");
    if (!box || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
    for (let n = e.target; n && n !== box.parentElement; n = n.parentElement) {
      if (n.scrollHeight > n.clientHeight + 1 && /(auto|scroll)/.test(getComputedStyle(n).overflowY)
          && (e.deltaY > 0 ? n.scrollTop + n.clientHeight < n.scrollHeight - 1 : n.scrollTop > 0)) return;
    }
    e.preventDefault();
  }, { passive: false });
}
// 1.1: the spool card comes and goes with a movement. Phones: the sheet glides up from the bottom and back down
// (a gap keeps the place of the small panel, so the page does not jump). Wider screens: the panel takes its new size
// at once and only its content fades (animating the height made every glass card below re-blur each frame and stutter
// in WebKit). Redraws of an open card (refresh, edits) stay still.
function render() {
  const el = $("#panel");
  if (el._leave) { if (!panel) return; el._leave(); }   // a card is leaving: let it, unless a new one opens
  const had = !!el._card, calm = CALM.matches || !el.getClientRects().length;
  if (had && !panel && !calm) return leaveCard(el);
  const r0 = el.getBoundingClientRect(), cs0 = getComputedStyle(el), inFlow = cs0.position !== "fixed";
  // another spool (scanned, or tapped) while a card is open: its content fades in instead of jumping
  const key = panel ? [panel.kind, panel.spool?.id, panel.product?.id, panel.tag?.tray_uid].join("|") : "", swap = had && panel && el._key !== key && !calm;
  // the old card stays as a copy on top and fades out, the new one fades in: only opacity, which the graphics chip does
  // on its own (growing the glass card with the page measured anew in every frame was too slow)
  const ghost = swap ? Object.assign(document.createElement("div"), { className: "panelghost", inert: true }) : null;
  if (ghost) ghost.append(...[...el.children].filter((x) => !x.matches(".sheetclose")).map((x) => x.cloneNode(true)));
  const top0 = el.scrollTop;
  paint(); el._card = !!panel; el._key = key;
  if (!had && panel && inFlow && sheetMode(el)) holdPlace(el, r0.height, cs0);
  if (!had && panel && !calm) enterCard(el);
  else if (swap) {
    ghost.style.cssText = `position:absolute;inset:0;overflow:hidden;padding:${cs0.padding};pointer-events:none;z-index:2`;
    if (getComputedStyle(el).position === "static") ghost.style.cssText = "display:none";
    el.append(ghost); ghost.scrollTop = top0;
    ghost.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 140, easing: "ease-out", fill: "forwards" }).finished.then(() => ghost.remove(), () => ghost.remove());
    setTimeout(() => ghost.remove(), 500);      // also when the page runs no animations (in the background)
    [...el.children].filter((x) => x !== ghost && !x.matches(".sheetclose")).forEach((x) =>
      x.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, delay: 40, easing: "ease-out", fill: "backwards" }));
  }
}
const sheetMode = (el) => getComputedStyle(el).position === "fixed";
// the small panel became the sheet: an empty block of its size stays where it was (removed when the sheet closes)
function holdPlace(el, h, cs) {
  const gap = document.createElement("div"); gap.className = "panelgap"; gap.setAttribute("aria-hidden", "true");
  Object.assign(gap.style, { height: h + "px", marginTop: cs.marginTop, marginBottom: cs.marginBottom });
  el.after(gap);
}
function enterCard(el) {
  if (sheetMode(el)) { el.animate([{ transform: "translateY(105%)" }, { transform: "none" }], { duration: 440, easing: "cubic-bezier(.32,.72,0,1)" }); return; }
  const parts = [...el.children].filter((x) => !x.matches(".sheetclose"));
  parts.forEach((x) => x.animate([{ opacity: 0, transform: "translateY(6px)" }, { opacity: 1, transform: "none" }], { duration: 220, easing: "cubic-bezier(.2,.8,.3,1)" }));
}
function leaveCard(el) {
  el._card = false; el.style.pointerEvents = "none";
  const sheet = sheetMode(el), anims = [];
  let live = true;
  const done = (now) => {
    if (!live) return; live = false; el._leave = null;
    anims.forEach((a) => a.cancel()); el.style.pointerEvents = "";
    if (now) return;                                   // a new card takes over (render goes on)
    paint();
    if (!sheet) [...el.children].forEach((x) => x.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180, easing: "ease-out" }));
  };
  el._leave = () => done(true);
  if (sheet) anims.push(el.animate([{ transform: "none" }, { transform: "translateY(105%)" }], { duration: 280, easing: "cubic-bezier(.4,0,1,1)", fill: "forwards" }));
  else [...el.children].forEach((x) => anims.push(x.animate([{ opacity: 1 }, { opacity: 0, transform: "translateY(-4px)" }], { duration: 120, easing: "ease-in", fill: "forwards" })));
  const end = () => done(false);
  anims[0] ? (anims[0].onfinish = end) : end();
  setTimeout(end, 450);   // never stay half gone (a hidden tab fires onfinish late)
}
const noReader = () => ["missing", "disconnected"].includes(overview?.reader?.status) && !overview?.wreaders?.paired && !scales().length;
function paint() {
  const p = panel, el = $("#panel");
  document.body.classList.toggle("sheet", !!p);
  if (!p) document.querySelectorAll(".panelgap").forEach((g) => g.remove());
  if (deliv) drawDelivery();      // a scanned spool of the delivery shows up there before it is stored
  if (!p) {
    el.innerHTML = `<div class="idle"><span class="big" aria-hidden="true">◎</span><h3>${T("idleTitle")}</h3></div>${noReader() ? `<button type="button" class="small byhand" id="byhand">${esc(L("Add manually"))}</button>` : ""}`;
    if ($("#byhand")) $("#byhand").onclick = () => openOpt("manualtool");
    return;
  }
  if (p.kind === "spool") { renderSpool(el, p); fitRows(el); }
  else if (p.kind === "new") renderNew(el, p);
  else if (p.kind === "unmapped") renderUnmapped(el, p);
  else if (p.kind === "plain") renderPlain(el, p);
  // on phones the panel is a bottom sheet, closed with ×
  el.insertAdjacentHTML("afterbegin", `<button class="sheetclose" aria-label="${T("close")}">×</button>`);
  el.querySelector(".sheetclose").onclick = () => { panel = null; render(); highlight(null); };
  if (matchMedia("(max-width: 700px)").matches) el.scrollTop = 0;
}
addEventListener("keydown", (e) => {   // Esc closes the spool card like the ×
  if (e.key !== "Escape" || !panel || tour || document.body.classList.contains("wizopen") || e.target.closest?.("input, textarea, select")) return;
  panel = null; render(); highlight(null);
});
