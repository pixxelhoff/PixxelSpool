// The spool panel, a scanned spool
async function systemAction(action) {
  if (!await askConfirm(T(action === "poweroff" ? "sysConfirmPoweroff" : "sysConfirmReboot"), { ok: action === "poweroff" ? T("sysPoweroff") : T("sysReboot"), danger: action === "poweroff" })) return;
  try { await api("api/system", { method: "POST", body: { action } }); toast(T("sysDone")); }
  catch (e) { toast(e.message); }
}
$("#sysreboot").onclick = () => systemAction("reboot");
// after a restart: wait until PixxelSpool answers again, then reload (a fixed wait is too short in Home Assistant)
async function waitRestart() {
  toast(L("PixxelSpool is restarting …"));
  const t0 = Date.now();
  await new Promise((r) => setTimeout(r, 4000));
  while (Date.now() - t0 < 120000) {
    try { const r = await fetch("api/overview", { cache: "no-store" }); if (r.ok) { location.reload(); return; } } catch (e) {}
    await new Promise((r) => setTimeout(r, 2000));
  }
  toast(hostKind() === "haapp" ? L("PixxelSpool is not responding. If it does not come back, start it in Home Assistant under Settings › Apps › PixxelSpool.")
    : L("PixxelSpool is not responding. Please reload the page."));
}
$("#sysrestart").onclick = async () => {
  if (!await askConfirm(L("Restart PixxelSpool now? The page will be unavailable for about 20 seconds."), { ok: L("Restart") })) return;
  try { await api("api/system", { method: "POST", body: { action: "restart" } }); } catch (e) { toast(e.message); return; }
  await waitRestart();
};
$("#syspoweroff").onclick = () => systemAction("poweroff");
// Pi-only controls (power buttons, PN532 wiring help, Tailscale setup) are hidden in the Windows app
function drawHost() {
  const h = overview?.host || {};
  if (!h.kind) return;
  $("#sysreboot").hidden = $("#syspoweroff").hidden = !h.power;
  $("#sysrestart").hidden = !h.restart; $("#systool").classList.toggle("hostoff", !h.restart && !h.power); if (!h.restart && !h.power) $("#systool").hidden = true;
  if (h.kind === "haapp") $("#srvreader").after($("#amsreads"));      // no reader on a cable there: the wireless one comes first
  document.querySelectorAll('[data-rmode="pn532"]').forEach((b) => (b.hidden = !h.pn532));
  document.querySelectorAll(".pi-only").forEach((el) => (el.hidden = h.kind !== "pi"));
  if (h.kind === "haapp") try { const f = window.frameElement; if (f?.title) { f.setAttribute("aria-label", f.title); f.removeAttribute("title"); } } catch (e) {}      // Home Assistant's tooltip over the whole page
  document.body.dataset.host = h.kind;
  const t = $("#systool .otitle");
  if (t && h.kind !== "pi") { t.textContent = L("Restart PixxelSpool"); delete t.dataset.t; }
  const intro = $("#systool .foldbody > p.sub");
  if (intro && h.kind !== "pi") delete intro.dataset.t;
  if (intro && h.kind !== "pi") intro.textContent = L("A restart helps when the reader or the printer stops responding.");
  // Home Assistant app: no Tailscale (HA has its own remote access); hostoff keeps the options search from showing it
  if (h.remote === false) { $("#remotetool").classList.add("hostoff"); $("#remotetool").hidden = true; }
  document.querySelectorAll("#updopts .noha").forEach((el) => (el.hidden = h.kind === "haapp"));
  $("#updopts").classList.toggle("hostoff", h.kind === "haapp"); if (h.kind === "haapp") $("#updopts").hidden = true;
  const upd = $("#updintro");
  if (upd && h.self_update === false) upd.textContent = h.kind === "haapp"
    ? L("New versions come through Home Assistant: Settings › Apps › PixxelSpool. Your data stays unchanged.")
    : h.kind === "docker"
    ? L("New versions come as a new Docker image. PixxelSpool tells you about them; your data in the volume stays unchanged.")
    : L("New versions come straight from GitHub. PixxelSpool tells you about them and links to the download; install it over the old version. Your data stays unchanged.");
}
function tagDetails(t) {
  if (!t) return "";
  return `<dl><dt>${T("variant")}</dt><dd>${esc(t.variant_id)} / ${esc(t.material_id)}</dd>
    <dt>${T("weight")}</dt><dd>${fmtW(t.weight_g)} · ${esc(t.length_m)} m</dd>
    <dt>${T("nozzle")}</dt><dd>${fmtT(t.hotend_min_c, t.hotend_max_c)}${t.bed_temp_c ? ` · ${T("bed")} ${fmtT(t.bed_temp_c)}` : ""}</dd>
    <dt>${T("drying")}</dt><dd>${fmtT(t.drying_temp_c)}, ${esc(t.drying_time_h)} h</dd></dl>${serialFold(t.tray_uid)}`;
}
function serialFold(uid) {
  return uid ? `<details class="serial"><summary>${T("serial")}</summary><code>${esc(uid)}</code></details>` : "";
}
const money = (v) => v == null ? "–" : Number(v).toLocaleString(NUMLOC(), { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + "\u00a0" + CUR();
// dates in the format from the options; a plain day ("2026-12-09") is that day here, not midnight UTC
const toDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v)) ? parseDay(v) : new Date(String(v).replace(" ", "T"));
const dateShort = (v) => v ? fmtDay(toDate(v)) : "";
// STA-11: with the year when it is not this year (a print of last December is not the coming one)
const dateTimeShort = (v) => { if (!v) return ""; const d = toDate(v); return (d.getFullYear() === new Date().getFullYear() ? fmtDayShort(d) : fmtDay(d)) + " " + fmtTime(d); };
// "lasts about …": filament left of this color (all spools) divided by the usage per day of the recent prints
function reachText(pid) {
  if (SET().show_reach === false) return "";   // switched off in page Shopping
  const rate = insights?.usage?.rate?.[pid]; if (!rate) return "";
  const left = spoolsOf(pid).reduce((a, sp) => a + (gramsLeft(sp) ?? 0), 0); if (!left) return "";
  const d = left / rate;
  return d < 1.5 ? L("less than 2 days") : d < 14 ? Lp(Math.round(d), "about {0} day", "about {0} days")
    : d < 60 ? Lp(Math.round(d / 7), "about {0} week", "about {0} weeks") : d < 730 ? Lp(Math.round(d / 30), "about {0} month", "about {0} months") : L("more than 2 years");
}
// remaining filament: grams of the full weight and percent; weighed = filament only (scale reading minus the
// empty spool), used for the grams while the percent still matches (a weighed spool knows tenths: a small print counts, too)
function restOf(s) {
  const full = s.weight_g || s.net_g || 1000, pct = spoolPct(s);   // an unopened spool counts as full
  const wnet = s.measured_g != null ? Math.max(0, s.measured_g - (s.spool_g ?? SET().spool_g_default ?? 250)) : null;
  const wpct = wnet == null ? null : Math.min(100, wnet * 100 / full), still = wpct != null && (s.weighed && s.remain_pct != null ? Math.abs(s.remain_pct - wpct) < .06 : pct === Math.round(wpct));
  const g = pct == null ? null : still ? wnet : Math.round(full * (s.weighed && s.remain_pct != null ? s.remain_pct : pct) / 100);
  return { full, pct, wnet, g };
}
async function editPrice(s) {
  const save = async (v) => {
    try { const sp = await api(`api/spools/${s.id}/price`, { method: "POST", body: { price: v } }); if (panel?.kind === "spool" && panel.spool.id === s.id) { panel.spool = sp; render(); } toast(L("Saved")); return true; }
    catch (e) { toast(tr(e.message)); return false; }
  };
  const pr = ask(`<div class="pricefield"><input id="pricein" inputmode="decimal" data-money aria-label="${esc(L("Price of this spool"))}" value="${esc(priceStr(s.price))}" placeholder="${esc(s.line_price != null ? L("Line: {0}", money(s.line_price)) : L("e.g. 19.99"))}" autocomplete="off"><span class="cur">${esc(CUR())}</span></div>
    ${s.price != null && s.order_id && !s.price_own ? `<p class="sub">${esc(L("Taken from your order."))}</p>`
      : s.price == null && s.line_price != null ? `<p class="sub">${esc(L("Shown so far: the list price of {0}.", s.line))}</p>` : ""}
    ${s.price != null ? `<div class="dlgquick"><button type="button" class="small" data-dx="0">${L("Use the line price")}</button></div>` : ""}`,
    { block: true, cls: "spedit", title: L("Price of this spool"), ok: L("Save"), extra: [{ hidden: true, value: { line: true } }], before: () => save($("#pricein").value.trim()) });
  const inp = $("#pricein");
  inp.onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); inp.closest(".dlg").querySelector("[data-dok]").click(); } };
  inp.select();
  if ((await pr)?.line) await save("");
}
const amsTag = (s) => !!s.tray_uid && !s.tray_uid.startsWith("NFC-");
const spoolNote = (s) => (s.note && s.note !== "manuell erfasst" ? s.note : "");
function factRows(s) {
  const price = s.price ?? s.line_price, r = restOf(s);
  const reach = s.status !== "empty" ? reachText(s.product_id) : "";
  return [
    reach ? detRow(L("Lasts"), `<span>${esc(reach)} <span class="sub" title="${esc(L("All spools of this color, at your usage of the last {0} days", insights.usage.rate_days))}">(${esc(L("this color"))})</span></span>`) : "",
    s.measured_at && r.wnet != null ? detRow(L("Weighed"), `<span>${fmtW(r.wnet)} · ${ageVal(s.measured_at)}</span>`) : "",
    // weighed: the weight counts, not the AMS. Only where the AMS could measure (a Bambu tag) there is something to choose
    s.weighed && amsTag(s) && s.status !== "empty" ? detRow(L("Remaining amount"), esc(L("by weight")), { fit: true, mark: "pen", attr: 'data-act="amsvalue"' }) : "",
    detRow(L("Price"), price != null ? money(price) + (s.price == null ? ` <span class="sub" title="${esc(L("Price of the line, set for all its colors. Tap to enter what this spool cost."))}">(${L("list price")})</span>` : "") : `<span class="sub">${L("not set")}</span>`, { fit: true, mark: "pen", attr: 'data-act="price"' }),
    detRow(L("Minimum stock"), minStock(s.product_id) ? esc(Lp(minStock(s.product_id), "{0} spool", "{0} spools")) : `<span class="sub">${L("none")}</span>`, { fit: true, mark: "pen", attr: 'data-act="minstock"' }),
    // OPT-3: the note (e.g. storage place, batch and comment from an import); "manuell erfasst" was an old fixed text
    detRow(L("Note"), spoolNote(s) ? `<span class="spnote">${esc(spoolNote(s))}</span>` : `<span class="sub">${L("no note")}</span>`, { mark: "pen", attr: 'data-act="note"' }),
  ];
}
// what the Bambu tag says (or the brand of other spools), and the way to all spools of this color
function infoRows(s, t) {
  const n = spoolsOf(s.product_id).length, uid = t?.tray_uid || s.tray_uid;   // the serial folds out as the last row
  return [
    s.brand ? detRow(L("Brand"), `${esc(s.brand)}${s.sku ? ` · ${esc(s.sku)}` : ""}`) : "",
    t ? detRow(T("variant"), `${esc(t.variant_id)} / ${esc(t.material_id)}`) : "",
    t ? detRow(T("weight"), `${fmtW(t.weight_g)} · ${esc(t.length_m)} m`) : s.tray_uid && (s.weight_g || s.net_g) ? detRow(T("weight"), `${fmtW(s.weight_g || s.net_g)}`) : "",
    t ? detRow(T("nozzle"), `${fmtT(t.hotend_min_c, t.hotend_max_c)}${t.bed_temp_c ? ` · ${T("bed")} ${fmtT(t.bed_temp_c)}` : ""}`) : "",
    t ? detRow(T("drying"), `${fmtT(t.drying_temp_c)}, ${esc(t.drying_time_h)} h`) : s.dry_temp ? detRow(L("Drying"), `${fmtT(s.dry_temp)}${s.dry_hours ? ", " + esc(s.dry_hours) + " h" : ""}`) : "",
    detRow(L("This color"), n ? esc(Lp(n, "{0} spool", "{0} spools")) : "", { mark: "chev", attr: 'data-act="color"' }),
    uid ? `<details class="drow dserial"><summary><span class="dlab">${T("serial")}</span>${CHEV}</summary><code>${String(uid).match(/.{1,8}/g).map((g) => `<span>${esc(g)}</span>`).join("")}</code></details>` : "",
  ];
}
// #177: a spool in the back row with another spool in front of it
function hiddenNote(s) {
  if (s.status === "empty" || s.ams_slot || !isBack(s.slot_id)) return "";
  const f = frontOf(s.slot_id), sp = overview?.slots.find((x) => x.id === f)?.spools[0];
  return `<div class="msg backnote">${sp ? L("Back row, behind {0}: take {1} out first.", esc(`${sp.line} ${cname(sp)}`), esc(f)) : esc(L("Back row, the slot in front ({0}) is free.", f))}</div>`;
}
// "…" menus: open on their button, close on a tap outside or on one of their entries
document.addEventListener("click", (e) => {
  const b = e.target.closest(".morebtn");
  document.querySelectorAll(".moremenu > .menu[data-on]").forEach((m) => { if (m.parentElement !== b?.parentElement) menuShow(m, false); });
  if (b) menuShow(b.nextElementSibling, !b.nextElementSibling.dataset.on);
  else if (e.target.closest(".moremenu > .menu > *")) menuShow(e.target.closest(".menu"), false);
});
// the menu springs out of its button and shrinks back into it (like the bell and the tab bar's More);
// the origin stays inside the menu, Safari draws glass that grows from outside its box in the wrong place
function menuShow(m, on) {
  const b = m.previousElementSibling;
  m._anim?.cancel(); m._anim = null;
  b?.setAttribute("aria-expanded", on);
  if (on) { m.dataset.on = "1"; m.hidden = false; placeMenu(m); } else delete m.dataset.on;
  if (m.hidden || !m.isConnected || CALM.matches) { m.hidden = !on; return; }
  const r = m.getBoundingClientRect(), hb = b.getBoundingClientRect();
  m.style.transformOrigin = `${Math.max(0, Math.min(r.width, hb.left + hb.width / 2 - r.left))}px ${m.classList.contains("up") ? r.height : 0}px`;
  const shut = { opacity: 0, transform: "translateY(" + (m.classList.contains("up") ? 6 : -6) + "px) scale(.45)" }, open = { opacity: 1, transform: "none" };
  if (on) m._anim = m.animate([shut, open], { duration: 420, easing: "cubic-bezier(.3,1.25,.5,1)" });
  else {
    const a = m._anim = m.animate([open, shut], { duration: 160, easing: "cubic-bezier(.4,0,.9,.6)", fill: "forwards" });
    a.onfinish = () => { if (m._anim !== a) return; m.hidden = true; a.cancel(); m._anim = null; };
  }
}
// a menu opens below its button, flush right. Where its card or the window cuts it off (e.g. a "…" button near the
// left edge of the spool card in the side column, which scrolls and clips), it moves sideways until it fits,
// and opens above the button if there is no room below
function placeMenu(m) {
  m.classList.remove("up"); m.style.left = m.style.right = "";
  let box = { left: 0, top: 0, right: innerWidth, bottom: innerHeight };
  for (let n = m.parentElement.parentElement; n && n !== document.body; n = n.parentElement) {
    if (getComputedStyle(n).overflow !== "visible") {
      const r = n.getBoundingClientRect();
      box = { left: Math.max(box.left, r.left), top: Math.max(box.top, r.top), right: Math.min(box.right, r.right), bottom: Math.min(box.bottom, r.bottom) };
    }
  }
  const host = m.parentElement.getBoundingClientRect(), r = m.getBoundingClientRect();
  const left = Math.max(box.left + 4, Math.min(r.left, box.right - 4 - r.width));
  if (Math.round(left) !== Math.round(r.left)) { m.style.left = `${left - host.left}px`; m.style.right = "auto"; }
  if (r.bottom > box.bottom - 4 && host.top - box.top > r.height + 10) m.classList.add("up");
}
// a row with a single switch: a tap on its text flips the switch too (the switch alone is a small target)
document.addEventListener("click", (e) => {
  const row = e.target.closest?.(".optrow"); if (!row || e.target.closest("button, a, input, select, textarea, label, summary")) return;
  const ctl = row.querySelectorAll("button, a, input, select, textarea"), sw = row.querySelector(":scope > .tgl > input[type=checkbox]");
  if (sw && ctl.length === 1 && !sw.disabled) sw.click();
});
// one layout for spools, colors and prints (the classic view of beta.19 is gone since 1.1)
try { localStorage.removeItem("detailView"); } catch (e) { /* private mode */ }
function renderSpool(el, p) {
  const s = p.spool, empty = s.status === "empty", used = usedUp(s), r = restOf(s);
  const badges = [
    s.status === "in_use" && !s.ams_slot ? `<span class="badge warn">${STATUS.in_use}</span>` : "",
    s.is_refill ? `<span class="badge">${T("refill")}</span>` : "",
    s.tray_uid || empty ? "" : `<span class="badge warn">${T("unscanned")}</span>`,
    s.needs_return && !used ? `<span class="badge warn">${T("toReturn")}</span>` : "",
    p.note ? `<span class="badge info">${esc(T(p.note))}</span>` : "",
  ].join("");
  // one main step as a big button (at most a second one next to it), everything else in the "…" menu as in iOS
  let sib = !s.in_cabinet && !empty && overview?.slots.flatMap((x) => x.spools)
    .find((o) => o.product_id === s.product_id && o.in_cabinet && o.id !== s.id);
  // in a storage with several spools per color it gets a free slot next to it instead of swapping
  const sibSl = sib && overview.slots.find((x) => x.id === sib.slot_id);
  if (sibSl && multiSlot(sibSl) && overview.slots.some((x) => x.kind === "cabinet" && x.cabinet === sibSl.cabinet && !x.spools.some((o) => o.in_cabinet))) sib = null;
  const live = !empty && !s.in_cabinet && s.slot_id ? `<button data-act="live" title="${sib ? L("Swaps with the spool on {0}", esc(sib.slot_id)) : L("Gets a free fixed slot")}">${L("To live stock")}${sib ? `<small>${L("swap with {0}", esc(sib.slot_id))}</small>` : ""}</button>` : "";
  // a refill that was never opened and is not in the AMS cannot be used up
  const canEmpty = !empty && !used && !(s.is_refill && !s.ams_slot && !s.opened_at);
  const markEmpty = canEmpty ? `<button class="danger" data-act="empty">${L("Mark as empty")}</button>` : "";
  const markEmptyShort = canEmpty ? `<button class="danger" data-act="empty" title="${esc(L("Mark as empty"))}">${T("markEmpty")}</button>` : "";   // next to the main button: just "Empty"
  const move = `<button data-act="move" title="${esc(L("Choose a new slot for the spool."))}">${T("move")}</button>`;
  // what "Put back" does, shown when the pointer rests on it
  const retTip = esc(s.slot_id && s.in_cabinet ? L("Out of the AMS: the spool goes back to its slot {0}.", s.slot_id) : L("Out of the AMS: the spool gets a free slot in the storage."));
  let moveMain = false;
  const main = [], more = [];
  // #85: the AMS says it is empty -> checking it out is the main step, putting it back stays possible
  if (used) { main.push(`<button class="primary danger" data-act="empty" title="${esc(L("Marks the spool as used up; it no longer counts in the stock."))}">${L("Empty – remove")}</button>`, `<button data-act="return" title="${retTip}">${T("ret")}</button>`); more.push(move); }
  else if (s.status === "in_use") { main.push(`<button class="primary" data-act="return" title="${retTip}">${T("ret")}</button>`, markEmptyShort); more.push(move, live); }
  else if (empty) main.push(`<button class="primary" data-act="return" title="${esc(L("Marked as empty by mistake: the spool comes back into the storage and gets a free slot."))}">${T("restore")}</button>`);
  else { main.push(move.replace("<button", '<button class="primary"'), live); more.push(markEmpty); moveMain = true; }
  const lock = !empty && s.in_cabinet ? slotById(s.slot_id)?.lock : null;
  if (!empty && s.in_cabinet) more.push(`<button data-act="lock" title="${esc(L("Keeps the slot for this color, even when the spool is empty"))}">${L(lock ? "Change slot lock" : "Lock slot")}</button>`);
  if (!empty && s.in_cabinet && overview.slots.some((x) => x.kind === "overflow")) more.push(`<button data-act="reserve" title="${L("Moves to the reserve, frees the fixed slot")}">${L("Move to reserve")}</button>`);
  if (!empty && s.opened_at && !s.dryer_until && SET().dry_on !== false) more.push(`<button data-act="dryer" title="${esc(L("PixxelSpool keeps the time and marks the spool as dried when it is over"))}">${L("Dry now")}</button>`);
  if (!empty && !s.is_refill) more.push(`<button data-act="weigh" title="${L("Weigh the spool to find out what's left")}">${L("Weigh")}</button>`);
  if (!s.tray_uid && !empty) more.push(`<button data-act="linktag" title="${L("Stick an NFC sticker on the spool and link it here")}">${L("Add tag")}</button>`);
  if (!empty) more.push(`<a class="btn" href="labels?mode=spools&spool=${s.id}">${L("Print label")}</a>`);
  more.push(`<button data-act="card">${L("Share profile card")}</button>`);
  if (s.ams_bound && s.ams_slot) more.push(`<button data-act="unassign" title="${esc(L("Assigned to the wrong AMS slot? This undoes it."))}">${L("Undo AMS assignment")}</button>`);
  if (String(s.tray_uid || "").startsWith("NFC-")) more.push(`<button data-act="unlinktag">${L("Remove sticker tag")}</button>`);
  if (s.status === "stored") more.push(`<button data-act="take" title="${L("Only needed if the spool doesn't go into the AMS")}">${L("Take out without AMS")}</button>`);
  more.push(`<button class="danger" data-act="delete" title="${esc(L("Removes the spool for good, without counting an empty spool"))}">${L("Delete spool")}</button>`);
  const other = LANG === "de" ? s.name_en : s.name_de;
  // tiles: where it belongs (tap = move) and what is left (tap = weigh)
  const placeFoot = s.ams_slot ? esc(amsBadge(s)) : empty ? "" : s.in_cabinet ? T("cabinet") : s.slot_id ? T("overflow") : "";
  const tPlace = detTile(L("Place"), empty ? T("empty") : (lock ? lockIco(lock) : "") + esc(s.slot_id ?? "–"), { foot: lock && !s.ams_slot ? `<span title="${esc(L("locked for {0}", lockName(lock)))}">${esc(L("Locked"))}</span>` : placeFoot, ...(empty || moveMain ? {} : { attr: 'data-act="move"', mark: "pen" }), cls: "dplace" });
  const canWeigh = !empty && !s.is_refill;
  const tRest = detTile(L("Remaining"), empty || s.ran_out ? fmtW(0) : r.g != null ? `<span class="restnow ${remainCls(r.pct)}">${gkg(r.g)}</span>` : "–",
    { foot: empty || s.ran_out ? "" : r.pct != null ? `<span title="${esc(L("Full spool: {0}", gkg(r.full)))}">${r.pct} %</span><span class="dbar"><i class="${remainCls(r.pct)}" style="width:${r.pct}%"></i></span>` : esc(L("unknown")),
      ...(canWeigh ? { attr: 'data-act="weigh"', mark: "pen" } : {}) });
  el.innerHTML = `${detHead(`<button class="swbtn" data-swzoom aria-label="${esc(L("Show colour large"))}">${sw(s, "lg")}</button>`, title(s),
      `<span class="spno" tabindex="0" data-tip="${esc(L("Number of this spool in PixxelSpool: tells spools of the same color apart. Also on the spool label."))}">#${s.id}</span> · ${s.brand ? esc(s.brand) + (s.sku ? " " + esc(s.sku) : "") : "Bambu " + esc(s.bambu_no ?? "–")}${other && other !== cname(s) ? ` · ${esc(other)}` : ""}`)}
    ${badges ? `<div class="dbadges">${badges}</div>` : ""}
    ${used ? `<div class="msg">${s.ran_out ? esc(L("Ran out during a print on {0}.", dateTimeShort(s.ran_out))) : L("According to the AMS the spool is empty.")} ${L("Not empty after all? Weigh it or put it back.")}</div>`
      : !empty && s.remain_pct != null && s.remain_pct <= SET().low_remain_pct ? `<div class="msg">${amsTag(s) && !s.weighed ? T("lowRemain") : L("Spool almost empty")}</div>` : ""}
    ${s.dryer_until ? `<div class="msg">${esc(L("In the dryer until {0}.", dateTimeShort(s.dryer_until)))} <div class="actions"><button data-act="dryerstop">${L("Take out now")}</button></div></div>`
      : (insights?.drying || []).some((d) => d.id === s.id) ? `<div class="msg">${L("Open for {0} days – drying recommended.", insights.drying.find((d) => d.id === s.id).open_days)} <div class="actions"><button data-act="dryer">${L("Dry now")}</button><button data-act="dried">${L("Dried")}</button></div></div>` : ""}
    ${hiddenNote(s)}
    ${p.msg ? `<div class="msg">${typeof p.msg === "function" ? p.msg() : p.msg}</div>` : ""}
    ${p.note === "linkedNote" && p.tag && !s.in_cabinet && slotById(s.slot_id)?.kind === "overflow"
      ? `<div class="actions"><button data-act="notmine">${L("No, it's a new spool")}</button></div>` : ""}
    ${tidyStepOf(s.id) >= 0 ? `<div class="msg tidymsg">${TIDY.steps[tidyStepOf(s.id)].hold ? esc(L("Tidy up: take it out and hold it for a moment, it comes back shortly."))
      : L("Tidy up: goes to {0}", `<b>${esc(TIDY.steps[tidyStepOf(s.id)].to)}</b>`)}${
      tidyReady(tidyStepOf(s.id)) ? `<div class="actions"><button class="primary" data-tidystep="${tidyStepOf(s.id)}">${T("done")}</button></div>`
        : `<span class="sub"> · ${esc(L("that slot has to be free first (see Reorganize)"))}</span>`}</div>` : ""}
    ${detMain(main, more)}
    ${detTiles(tPlace, tRest)}
    ${detList(ageRows(s))}
    ${detList(dryRows(s))}
    ${detList(factRows(s))}
    ${s.opened_at && !s.is_refill ? "" : `<div class="dlist"><div class="drow tglrow">${refillSwitch(s.is_refill)}</div></div>`}
    ${detList(infoRows(s, p.tag))}`;
  highlight(s.slot_id, true, s.id);
  document.querySelectorAll(".tidyto").forEach((x) => x.classList.remove("tidyto"));
  if (tidyStepOf(s.id) >= 0 && !TIDY.steps[tidyStepOf(s.id)].hold) document.querySelector(`.slot[data-slot="${CSS.escape(TIDY.steps[tidyStepOf(s.id)].to)}"]`)?.classList.add("tidyto");
  bindSpool(el, p);
  el.querySelector("[data-tidystep]")?.addEventListener("click", (e) => { e.currentTarget.disabled = true; tidyDo(+e.currentTarget.dataset.tidystep); });
}
function bindSpool(el, p) {
  const s = p.spool;
  el.querySelectorAll("[data-age]").forEach((a) => (a.onclick = (ev) => {
    ev.stopPropagation(); setPref("dateMode", ageAgo() ? "date" : "ago");
    const y = el.scrollTop, i = [...el.querySelectorAll("[data-age]")].indexOf(a);   // same place, same date focused
    render(); el.scrollTop = y; el.querySelectorAll("[data-age]")[i]?.focus({ preventScroll: true });
  }));
  el.querySelectorAll("[data-act]").forEach((b) => (b.onclick = () => spoolAction(s, b.dataset.act)));
  if ($("#refill")) $("#refill").onchange = async (e) => {
    const on = e.target.checked, body = { is_refill: on ? 1 : 0 };
    // marking a spool as refill only corrects the entry. Only the way back (the refill now sits on
    // an empty spool from the stock) uses up an empty spool, and only if the user says so.
    const c = +(SET().empty_spools ?? 0);
    if (!on && c > 0) {
      body.used_empty_spool = await ask(L("Did you put this refill onto an empty spool from your stock?") +
        `<span class="dlgnote">${esc(L("Empty spools for refills: {0} → {1}", c, c - 1))}</span>`,
        { html: true, title: L("Refill"), ok: L("Yes, an empty spool"), cancel: L("No") });
    }
    try { panel.spool = await api(`api/spools/${s.id}`, { method: "PATCH", body }); }
    catch (err) { e.target.checked = !on; toast(tr(err.message)); return; }
    if (body.used_empty_spool) refresh();
    const p0 = panel; setTimeout(() => { if (panel === p0) render(); }, 260);   // after the switch animation: "Wiegen" only without refill
  };
  el.querySelectorAll("[data-edit]").forEach((a) => (a.onclick = (ev) => { ev.preventDefault(); editDate(s, a.dataset.edit); }));
  if (p.after) p.after();
}
async function spoolAction(s, act, sure = false) {
  // beta.2: marking empty happens right away; the message offers "Undo" for a few seconds instead of asking first
  try {
    if (act === "card") return shareCard(s);
    if (act === "color") return openColor(s.product_id);
    if (act === "lock") { if (await lockDialog([s])) showSpool(await api(`api/spools/${s.id}`)); return; }
    if (act === "minstock") { if (await askMinStock(s.product_id, `${s.line} ${cname(s)}`)) render(); return; }
    if (act === "note") {      // OPT-3
      const v = await ask(L("Note for this spool, e.g. where it lies or its batch:"), { title: L("Note"), input: { value: spoolNote(s), placeholder: L("Note") } });
      if (v == null || v === false) return;
      showSpool(await api(`api/spools/${s.id}`, { method: "PATCH", body: { note: v.trim() || null } })); toast(L("Saved")); return;
    }
    if (act === "container") {
      const cur = s.container || "";
      const v = await ask(L("Where does the spool lie? Its storage slot stays the same."), { title: L("Lies in"),
        choices: [...CONTS().map((c) => ({ label: contName(c), value: c.id, ico: contIco(c) })), { label: L("Open"), value: "" }].map((x) => ({ ...x, on: x.value === cur })) });
      if (v === false || v === cur) return;
      const id = v;
      showSpool(await api(`api/spools/${s.id}/container`, { method: "POST", body: { container: id } }));
      toast(L("Saved")); return;
    }
    if (act === "dryer") {
      const h = await ask(L("How many hours does the spool stay in the dryer?"), { title: L("Dry now"), ok: L("Start"),
        input: { type: "text", inputmode: "decimal", value: String(s.dry_hours || 8), suffix: "h" } });
      if (h === null || h === false) return;
      showSpool(await api(`api/spools/${s.id}/dryer`, { method: "POST", body: { hours: h } }));
      toast(L("PixxelSpool tells you when it is done.")); return;
    }
    if (act === "dryerstop") {
      showSpool(await api(`api/spools/${s.id}/dryer`, { method: "POST", body: { hours: 0 } })); return;
    }
    if (act === "delete") {
      if (!await askConfirm(esc(L("Delete {0} permanently?", `${s.line} ${cname(s)}`)) +
        `<span class="dlgnote">${esc(L("Meant for spools added by mistake or given away. Unlike “Empty”, the counter of empty spools does not change and the spool disappears from storage and statistics. A backup is made first."))}</span>`,
        { ok: L("Delete"), danger: true, html: true, title: L("Delete spool") })) return;
      await api(`api/spools/${s.id}`, { method: "DELETE" });
      panel = null; render(); highlight(null); await refresh(); toast(L("Spool deleted"));
      return;
    }
    if (act === "move") {
      const lift = s.in_cabinet ? await askKept(slotById(s.slot_id), s, true) : true;
      if (!lift) return;
      pick = { label: T("pickMove", `${s.line} ${cname(s)}`), swapFor: s, unlocked: lift === "unlock" ? s.slot_id : null, onPick: async (slot, force) => {
        if (lift === "unlock") await api("api/slots/lock", { method: "POST", body: { slots: [s.slot_id], for: null } });
        showSpool(await api(`api/spools/${s.id}/move`, { method: "POST", body: { slot_id: slot, manual: true, force: !!force } }));
        toast(T("movedTo", slot)); } };
      if (view !== "storage") showView("storage");
      return markPick();
    }
    if (act === "amsvalue") {
      if (!await ask(L("Since you weighed this spool, PixxelSpool subtracts every print from its weight. The rough reading of the AMS does not count. Use the AMS reading again?"),
        { title: L("Remaining amount"), ok: L("Use the AMS reading") })) return;
      const sp = await api(`api/spools/${s.id}/ams-value`, { method: "POST" }); await refresh(); showSpool(sp); return;
    }
    if (act === "weigh") {
      const tare = s.spool_g ?? SET().spool_g_default ?? 250, net = s.weight_g || s.net_g || 1000;
      const noTare = !!s.brand && s.spool_g == null;   // other brands: the empty weight is only known if the user entered it
      // "With spool" (weighed, the empty spool weight is subtracted) or "Filament only" (what is left, e.g. from the slicer)
      let mode = pref("weighMode", "gross");
      const pr = ask(`<span class="seg on-always wmode" role="group"><button type="button" data-wm="gross">${L("With spool")}</button><button type="button" data-wm="net">${L("Filament only")}</button></span>
        <span class="wm-gross">${esc(scales().some(scaleReady) ? L("Put the spool on a scale and enter the weight, or hang it on the PixxelScale.") : L("Put the spool on the scale and enter the weight."))}${scales().filter(scaleReady).map((c) => `<button type="button" class="scaletake" data-scaletake="${esc(c.id)}" hidden></button>`).join("")}<span class="dlgnote">${esc(L("The empty spool weight is subtracted: {0} g. Full spool: {1} g of filament.", tare, net).replace(/(\d) g\b/g, "$1\u00a0g"))}</span>
        ${noTare ? `<span class="dlgnote warnnote">${esc(L("No empty spool weight is set for {0}, so {1} g is assumed. The result can be off by quite a bit.", s.line, tare))}</span>` : ""}</span>
        <span class="wm-net">${esc(L("Enter how much filament is left, e.g. as the slicer shows it."))}<span class="dlgnote">${esc(L("Full spool: {0} g of filament.", net))}</span></span>${amsTag(s) ? `<span class="dlgnote">${esc(L("From then on this weight counts instead of the rough reading of the AMS, and PixxelSpool subtracts every print."))}</span>` : ""}`,
        { title: `${s.line} ${cname(s)}`, html: true, ok: L("Apply"), input: { type: "number", inputmode: "numeric", placeholder: WUNIT() === "oz" ? "22.6" : L("e.g. 640"), suffix: WSYM() },
          extra: noTare ? [{ label: L("Enter empty spool weight"), value: { tare: true } }] : [] });
      const dlg = document.body.lastElementChild, show = () => {
        dlg.querySelectorAll("[data-wm]").forEach((b) => b.classList.toggle("on", b.dataset.wm === mode));
        dlg.querySelector(".wm-gross").hidden = mode !== "gross"; dlg.querySelector(".wm-net").hidden = mode !== "net";
        const f = dlg.querySelector("#dlginput"); f.placeholder = mode === "net" ? (WUNIT() === "oz" ? "10.5" : L("e.g. 300")) : (WUNIT() === "oz" ? "22.6" : L("e.g. 640")); f.focus();
        const tb = dlg.querySelector("[data-dx]"); if (tb) tb.hidden = mode !== "gross";
      };
      dlg.querySelectorAll("[data-wm]").forEach((b) => (b.onclick = (e) => { e.stopPropagation(); mode = b.dataset.wm; setPref("weighMode", mode); show(); }));
      show();
      dlg.querySelectorAll("[data-scaletake]").forEach((b) => {
        let d = scaleOf(b.dataset.scaletake);
        const draw = () => { const ok = d?.online && d.on && d.steady && d.grams > 0; b.hidden = !d?.on; b.disabled = !ok; b.innerHTML = `${icon("pixxelscale")}<span>${esc(d?.name || "")}</span><b>${ok ? (WUNIT() === "oz" ? scaleKg(d, scaleAll(d)) : fmtW(scaleAll(d))) : "…"}</b>`; };
        const stop = scaleWatch(b.dataset.scaletake, (x) => { d = x; draw(); }); draw(); pr.then(stop);
        b.onclick = (e) => { e.preventDefault(); e.stopPropagation(); const f = dlg.querySelector("#dlginput"); f.value = inW(scaleAll(d)); f.focus(); };
      });
      const v = await pr;
      if (v?.tare) { editBrandLine(s.line_id); return; }
      if (v == null || !String(v).trim()) return;
      // OPT-8: less than the empty spool weighs: most likely what is left (e.g. from the slicer), not the scale's value
      if (mode === "gross" && outW(v) != null && outW(v) < tare) {
        if (!await ask(L("That is less than the empty spool weighs ({0}). Did you mean “Filament only”?", fmtW(tare)), { title: L("Weigh"), ok: L("Use as filament only") })) return;
        mode = "net";
      }
      const r = await api(`api/spools/${s.id}/weigh`, { method: "POST", body: mode === "net" ? { net_g: outW(v) ?? "" } : { gross_g: outW(v) ?? "" } });
      await refresh(); showSpool(r.spool, null, () => esc(L("Weighed: {0} g left ({1} %).", r.rest_g, r.pct)));
      return;
    }
    if (act === "price") return editPrice(s);
    if (act === "linktag") {
      await api(`api/spools/${s.id}/linktag`, { method: "POST", body: {} });
      const msg = () => `<span class="upbusy"><span class="spin"></span> ${L("Now place the sticker on the reader …")}</span><div class="actions"><button id="linkcancel">${L("Cancel")}</button></div>`;
      const after = () => { const b = $("#linkcancel"); if (b) b.onclick = async () => { await api("api/linktag/cancel", { method: "POST" }); showSpool(s); }; };
      panel = { kind: "spool", spool: s, msg, after }; render();
      clearTimeout(spoolAction.t);
      spoolAction.t = setTimeout(() => { if (panel?.kind === "spool" && panel.spool.id === s.id && panel.msg === msg) { panel.msg = L("No sticker detected. Please try again."); render(); } }, 90000);
      return;
    }
    if (act === "unassign") {
      const r = await api(`api/spools/${s.id}/unassign`, { method: "POST" });
      await refresh(); showSpool(r.spool, null, () => esc(L("Assignment undone.")));
      return;
    }
    if (act === "notmine") {      // linked with the unscanned spool in the reserve, but it is a new one: that one keeps no tag
      const r = await api(`api/spools/${s.id}/notmine`, { method: "POST", body: { tag: panel.tag } });
      await refresh(); showSpool(r, null, () => esc(L("Stored as a new spool on {0}.", tr(r.slot_id || "–"))));
      return;
    }
    if (act === "unlinktag") {
      if (!await askConfirm(L("Remove the sticker tag from this spool? The sticker can then be used for another spool."), { ok: L("Unlink") })) return;
      const r = await api(`api/spools/${s.id}/unlinktag`, { method: "POST" });
      await refresh(); showSpool(r.spool, null, () => esc(L("Tag removed.")));
      return;
    }
    // what "empty" does, before it happens (it can be undone right after, in the message at the bottom)
    if (act === "empty" && SET().ask_empty !== false && !await askEmpty(`<p>${esc(L("The spool then counts as used up:"))}</p><ul class="dlglist">
        ${s.in_cabinet && s.slot_id ? `<li>${esc((() => {
          const lk = overview.slots.find((x) => x.id === s.slot_id)?.lock;      // a locked slot stays kept for its color or line
          return !lk ? L("Its slot {0} becomes free for another spool.", s.slot_id)
            : lk.product ? L("Its slot {0} stays kept for this color: the next spool of it goes there again.", s.slot_id)
            : L("Its slot {0} stays kept for {1}: only spools of this line go there.", s.slot_id, lk.line || s.line);
        })())}</li>` : ""}
        <li>${esc(L("It no longer counts as stock."))}</li>
        <li>${esc(L("Last spool of this color or below the minimum stock? Then it is on the shopping list."))}</li>
        <li>${esc(L("It stays in the statistics and the history."))}</li></ul>${emptyHint(countsEmpty(s) ? 1 : 0)}${NOASK}`,
      { title: L("Mark {0} as empty?", `${s.line} ${cname(s)}`), ok: L("Empty"), danger: true, html: true })) return;
    if (act.startsWith("swapwith:")) {
      const [, oid, force] = act.split(":");
      const res = await api(`api/spools/${s.id}/swapwith`, { method: "POST", body: { other: +oid, force: !!force } });
      // a reserve by its name (tidyTo), not its code
      await refresh(); showSpool(res.spool, null, L("Swapped: this spool now belongs on <b>{0}</b>, the other one on <b>{1}</b>.", esc(tidyTo(res.spool.slot_id)), esc(tidyTo(res.other.slot_id))));
      return;
    }
    const res = await api(`api/spools/${s.id}/${act}`, { method: "POST" });
    if (act === "reserve") { await refresh(); showSpool(res.spool, null, L("To reserve: put the spool on <b>{0}</b>. Slot <b>{1}</b> is now free.", esc(tidyTo(res.spool.slot_id)), esc(res.freed))); return; }
    if (act === "live") { await refresh(); showSpool(res.spool, null, L("To live stock: hang the spool on <b>{0}</b>.", esc(tidyTo(res.spool.slot_id))) + (res.other ? " " + L("The spool that was there goes to <b>{0}</b>.", esc(tidyTo(res.other.slot_id))) : "")); return; }
    if (act === "swap") { await refresh(); showSpool(res.spool, null, L("Swapped: this spool now belongs on <b>{0}</b>, the other one on <b>{1}</b>.", esc(tidyTo(res.spool.slot_id)), esc(tidyTo(res.other.slot_id)))); return; }
    if (act === "empty") {
      // its storage slot, or its reserve: undo puts it back there, not onto a storage slot it had left (AMS)
      const before = s.slot_id && (s.in_cabinet || slotById(s.slot_id)?.kind !== "cabinet") ? s.slot_id : null;
      toast(L("{0} marked as empty", `${s.line} ${cname(s)}`), { label: L("Undo"), run: async () => {
        try {
          // back onto its old slot if that is still free (a reserve always takes it), otherwise PixxelSpool proposes one (like "Put back")
          const sl = before && overview.slots.find((x) => x.id === before);
          const sp = sl && (sl.kind !== "cabinet" || !sl.spools.length)
            ? await api(`api/spools/${s.id}/move`, { method: "POST", body: { slot_id: before } })
            : await api(`api/spools/${s.id}/return`, { method: "POST" });
          await refresh(); showSpool(sp); toast(L("Undone"));
        } catch (e) { toast(tr(e.message)); }
      } });
      const msg = () => T("emptied") + " " + (res.successor
        ? `${esc(T("successor", res.successor.slot_id))}<div class="actions"><button class="primary" id="promote">${esc(T("promote", res.freed_slot))}</button></div>`
        : res.freed_slot ? esc(T("freed", res.freed_slot)) : "");
      const after = () => {
        const b = $("#promote");
        if (b) b.onclick = async () => showSpool(
          await api(`api/spools/${res.successor.id}/move`, { method: "POST", body: { slot_id: res.freed_slot } }), null, T("promoted"));
      };
      panel = { kind: "spool", spool: res.spool, msg, after }; render();
      return;
    }
    showSpool(res); toast(act === "take" ? T("taken") : act === "dried" ? L("Marked as dried") : T("putBack"));
  } catch (e) { toast(e.message); }
}
function showSpool(spool, tag = null, msg = "", note = "") { panel = { kind: "spool", spool, tag, msg, note }; render(); revealPanel(); }
// the spool info sits at the top of the left column: bring it into view when the column was scrolled down
// (Mac: the column scrolls on its own; touch with two columns: it moves with the page)
function revealPanel() {
  const el = $("#panel"), side = el?.closest(".side");
  if (!side || !el.getClientRects().length) return;
  const behavior = CALM.matches ? "auto" : "smooth";
  if (/auto|scroll/.test(getComputedStyle(side).overflowY) && side.scrollHeight > side.clientHeight) { if (side.scrollTop > 0) side.scrollTo({ top: 0, behavior }); return; }
  const top = el.getBoundingClientRect().top, head = $("header")?.getBoundingClientRect().bottom || 0;
  if (top < head) window.scrollBy({ top: top - head - 8, behavior });
}

const lastTyped = {};   // last price typed per line (for several spools of one delivery in a row)
function renderNew(el, p) {
  const pr = p.product, t = p.tag;
  // delivery scan with "all into the reserve" (idea by mohoel): the spare place instead of a free rod
  const toRes = !!(deliv?.reserve && p.in_cabinet && p.reserve_id), slot = toRes ? p.reserve_id : p.slot_id;
  const ord = ordersOf(pr.id)[0];        // #64: price from the order (#69: the one being scanned, else the oldest)
  el.innerHTML = `<div class="head">${sw(pr.hex || pr.colors ? pr : "#" + t.color_rgba.slice(0, 6), "lg")}<div>
    <h3>${title(pr)}</h3><div class="sub">${T("newSpool")} · ${pr.brand ? esc(pr.brand) : "Bambu " + esc(pr.bambu_no ?? "–")}</div></div></div>
    <div class="sub">${p.in_cabinet && !toRes ? T("proposeCab") : p.full ? (p.blocked ? L("The free slots are kept for other colors or materials → reserve") : L("Storage full → reserve")) : T("proposeOverflow")}</div>
    <div class="where">${esc(slot)}</div>
    ${p.swap && !toRes ? `<div class="msg swapmsg">${L("Storage full: {0} ({1}) goes into the reserve {2}, {3} becomes free.", `<b>${esc(p.swap.name)}</b>`,
      esc(Lp(Math.floor(p.swap.days / 30), "{0} month not used", "{0} months not used")), `<b>${esc(p.swap.reserve_id)}</b>`, `<b>${esc(p.swap.slot_id)}</b>`)}</div>` : ""}
    ${p.older && p.in_cabinet && !toRes ? `<div class="msg">${L("An older spool of this color waits in the reserve ({0}). Better put that one on {1} and this new one into the reserve.", `<b>${esc(tr(p.older))}</b>`, `<b>${esc(p.slot_id)}</b>`)}</div>` : ""}
    <div class="spoolopts">${refillSwitch(!!ord?.refill)}</div>
    <label class="pricein"><span class="sub">${L("Price (optional)")}</span><input id="newprice" inputmode="decimal" data-money value="${esc(ord?.price != null ? priceStr(ord.price) : lastTyped[pr.line] || "")}" placeholder="${esc(p.lastPrice != null ? L("last {0}", priceStr(p.lastPrice)) : "–")}"> ${esc(CUR())}</label>
    ${ord?.price != null ? `<p class="sub">${L("Price from your order (shipping and credits included).")}</p>` : ""}
    <div class="actions"><button class="primary" id="store">${T("storeHere")}</button>
      ${p.in_cabinet && p.reserve_id && !toRes ? `<button id="toreserve">${L("To reserve")}</button>` : ""}<button id="other">${T("otherSlot")}</button></div>
    ${p.msg ? `<div class="msg err">${esc(p.msg)}</div>` : ""}${tagDetails(t)}`;
  highlight(slot);
  if (p.lastPrice === undefined) api(`api/prices/last/${pr.id}`).then((r) => { if (panel === p) { p.lastPrice = r.price; const i = $("#newprice"); if (i && r.price != null) i.placeholder = L("last {0}", priceStr(r.price)); } }).catch(() => {});
  const doStore = async (slotId, manual = false, force = false) => {
    // #180: a color of an open order, scanned outside the delivery scan: a spare you had before, or from the order?
    let notOrdered = false, from = ord;
    // BES-1: the order may have been finished or deleted meanwhile (on another device): look again
    if (ord) insights = await api("api/insights").catch(() => insights);
    if (ord && !ordersOf(pr.id).length) from = null;
    else if (ord && !deliv) {
      from = await askWhichOrder(pr.id, { intro: `<p><b>${esc(pr.line)} ${esc(cname(pr))}</b></p>`,
        no: p.seed_slot ? esc(L("If not, it is linked with your unscanned spool on slot {0}.", p.seed_slot)) : "" });
      if (from === null) return;
      notOrdered = !from;
    }
    try {
      let price = ($("#newprice")?.value || "").trim();
      let refill = !!$("#refill")?.checked;
      if (from !== ord) {          // price and refill were only filled in from another order
        if (ord.price != null && price === priceStr(ord.price)) price = "";
        if (refill === !!ord.refill) refill = !!(from && from.refill);
      }
      if (price) lastTyped[pr.line] = price; else delete lastTyped[pr.line];
      const s = await api("api/spools", { method: "POST",
        body: { tag: t, product_id: pr.id, slot_id: slotId, is_refill: refill, price, manual, force, not_ordered: notOrdered, order: from ? from.order || "" : undefined, link: notOrdered && !!p.seed_slot,
          swap: p.swap && slotId === p.swap.slot_id ? p.swap : null } });
      // delivery scan: remember where each spool went, the bar lists it
      if (s.linked) return showSpool(s, t, () => esc(T("linked")), "linkedNote");
      if (deliv && (from?.order || "") === deliv.order) delivWhere(pr.id, s.slot_id || slotId);
      delivStored(s, t); toast(T("storedIn", s.slot_id || slotId));
    } catch (e) { panel.msg = e.message; render(); }
  };
  const once = (b, id) => { b.disabled = true; doStore(id).finally(() => (b.disabled = false)); };      // a double tap stores one spool
  $("#store").onclick = (e) => once(e.currentTarget, slot);
  if ($("#toreserve")) $("#toreserve").onclick = (e) => once(e.currentTarget, p.reserve_id);
  $("#other").onclick = () => { pick = { label: T("pickNew"), product: { ...pr, product_id: pr.id }, onPick: (sid, force) => doStore(sid, sid !== slot, force) }; if (view !== "storage") showView("storage"); markPick(); };
}

// retrofitted sticker tag (NTAG): link it to a spool without a tag
function renderPlain(el, p) {
  const q = (p.q || "").toLowerCase();
  const list = (p.unlinked || []).filter((s) => !q || `${s.line} ${cname(s)} ${s.bambu_no ?? ""} ${s.slot_id ?? ""}`.toLowerCase().includes(q));
  el.innerHTML = `<div class="head"><span class="nfcbadge">NFC</span><div><h3>${L("New sticker tag")}</h3>
    <div class="sub">${L("ID {0}", esc(p.tag.uid))}</div></div></div>
    ${p.msg ? `<div class="msg err">${esc(p.msg)}</div>` : ""}
    ${(p.unlinked || []).length ? `<p>${L("Which spool gets this tag?")}</p>
      <input id="plainq" type="search" placeholder="${esc(L("Search …"))}" value="${esc(p.q || "")}">
      <ul class="plainlist">${list.map((s) => `<li data-id="${s.id}">${sw(s)}<span class="grow">${title(s)}<span class="sub">${esc(s.slot_id ?? "–")}${s.bambu_no ? " · " + esc(s.bambu_no) : ""}</span></span><span class="chev">›</span></li>`).join("") || `<li class="sub">${L("Nothing found")}</li>`}</ul>`
      : `<p class="sub">${L("All spools in storage already have a tag.")}</p>`}
    <p class="sub">${L("Spool missing? Create it under Options → Add spool manually, then place the sticker again.")}</p>`;
  highlight(null);
  const qi = $("#plainq");
  if (qi) qi.oninput = () => { p.q = qi.value; const pos = qi.selectionStart; renderPlain(el, p); const n = $("#plainq"); n.focus(); n.setSelectionRange(pos, pos); };
  el.querySelectorAll(".plainlist li[data-id]").forEach((li) => (li.onclick = async () => {
    try {
      const r = await api(`api/spools/${li.dataset.id}/linktag`, { method: "POST", body: { tag: p.tag } });
      await refresh(); showSpool(r.spool, null, () => esc(L("Tag linked. From now on, just place it on the reader to find this spool.")));
    } catch (e) { p.msg = e.message; renderPlain(el, p); }
  }));
}
function renderUnmapped(el, p) {
  const t = p.tag, hex = "#" + t.color_rgba.slice(0, 6);
  // nothing chosen yet (a wrong color would stick to every spool with this tag), the most similar ones first
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(String(h).slice(i, i + 2), 16)), far = (c) => /^#[0-9a-f]{6}/i.test(c.hex || "") ? Math.hypot(...rgb(c.hex).map((v, i) => v - rgb(hex)[i])) : 999;
  const same = p.candidates.filter((c) => c.line === t.detailed_type).sort((a, b) => far(a) - far(b));
  const opts = (list) => list.map((c) => `<option value="${c.id}">${esc(c.bambu_no ?? "–")} · ${esc(cname(c))}` +
    `${c.mapped ? ` (${T("alreadyMapped")})` : ""}</option>`).join("");
  el.innerHTML = `<div class="head">${sw(hex, "lg")}<div><h3>${esc(t.detailed_type)}</h3>
    <div class="sub">${hex} · ${T("variant")} ${esc(t.variant_id)}</div></div></div>
    <p>${T("unknownColor")}</p>
    <div class="field">${L("Color")}<select id="prod"><option value="">${esc(L("Please choose a color"))}</option>
      ${same.length ? `<optgroup label="${esc(t.detailed_type)}">${opts(same)}</optgroup>` : ""}
      <optgroup label="${T("allOthers")}">${opts(p.candidates.filter((c) => c.line !== t.detailed_type))}</optgroup>
    </select></div>
    <div class="actions"><button class="primary" id="map">${T("assign")}</button></div>
    <div class="field">${T("orNew")}</div>
    <div class="field">${T("colorName")}<input id="np-name"></div>
    <div class="field">${T("bambuNo")}<input id="np-no" inputmode="numeric"></div>
    <div class="actions"><button id="create">${T("create")}</button></div>
    ${p.msg ? `<div class="msg err">${esc(p.msg)}</div>` : ""}${tagDetails(t)}`;
  highlight(null);
  const send = async (body) => {
    try { handleScan(await api("api/map", { method: "POST", body: { tag: t, ...body } })); }
    catch (e) { panel.msg = e.message; render(); }
  };
  $("#map").onclick = () => $("#prod").value ? send({ product_id: Number($("#prod").value) }) : toast(L("Please choose a color"));
  $("#create").onclick = () => {
    const name = $("#np-name").value.trim();
    if (!name) return toast(T("needName"));
    send({ new_product: { line: t.detailed_type, color_name: name, bambu_no: $("#np-no").value.trim() } });
  };
}

// "Store automatically" in the delivery bar: one spool after the other, each gets its slot when it is its turn
let autoQ = Promise.resolve();
const autoDone = new Map();      // chip -> when it was stored: both sides of a spool scanned quickly are one spool
async function autoStore(tag, product) {
  const s = await api("api/spools", { method: "POST", body: { tag, product_id: product.id, auto: deliv?.reserve ? "reserve" : "slot", prefer: deliv?.order || "" } });
  autoDone.set(tag.tray_uid, Date.now());
  if (deliv) {
    if (deliv.missed) deliv.missed = deliv.missed.filter((m) => m.tag.tray_uid !== tag.tray_uid);
    if ((s.order_id || "") === deliv.order && !deliv.where?.[product.id]?.includes(s.slot_id)) delivWhere(product.id, s.slot_id);
    setPref("deliv", JSON.stringify(deliv));
  }
  insights = await api("api/insights").catch(() => insights);
  delivStored(s, tag);
}
// a spool was stored: its card. Phones stay on the delivery bar, the sheet would cover the storage after every spool
let delivLast = null;
function delivStored(s, tag) {
  if (deliv) delivLast = { id: s.id, slot: s.slot_id, name: cname(s), hex: s.hex, colors: s.colors };
  if (deliv && sheetMode($("#panel"))) { panel = null; render(); highlight(s.slot_id); drawDelivery(); } else showSpool(s, tag);
}
const delivMissing = (pid) => (insights?.shopping?.noted || []).some((x) => x.id === pid && x.state === "ordered" && (x.order || "") === deliv?.order);
// the next spool was scanned before this one was stored: it must not get lost without a word
function missedNew(tag) {
  const p = panel; if (p?.kind !== "new" || p.tag.tray_uid === tag?.tray_uid) return;
  if (!deliv) return toast(L("{0} was not stored. Scan the spool again.", cname(p.product)));
  deliv.missed = [...(deliv.missed || []).filter((m) => m.tag.tray_uid !== p.tag.tray_uid), { tag: p.tag, product: { id: p.product.id, line: p.product.line, name_de: p.product.name_de, name_en: p.product.name_en, color_name: p.product.color_name } }];
  setPref("deliv", JSON.stringify(deliv)); beep(false);
}

function handleScan(r) {
  if (r.kind === "new" && deliv?.auto && !r.proposal.swap) {      // a spool that has to make room first is a question for the user
    const at = Date.now();
    autoQ = autoQ.then(async () => {
      if (autoDone.get(r.tag.tray_uid) >= at) return;        // stored while this scan was waiting
      if (!deliv?.auto || !delivMissing(r.product.id)) return showScan(r);       // not (or no longer) missing from this delivery
      missedNew(r.tag);
      try { await autoStore(r.tag, r.product); } catch (e) { showScan(r); panel.msg = tr(e.message); render(); }
    });
    return;
  }
  showScan(r);
}
function showScan(r) {
  missedNew(r.tag);
  if (deliv?.missed?.length && r.tag) { deliv.missed = deliv.missed.filter((m) => m.tag.tray_uid !== r.tag.tray_uid); setPref("deliv", JSON.stringify(deliv)); }
  pick = null; markPick();
  // tidying up: a scanned spool stays in the list, its step comes to the top with where it goes
  if (TIDY && TIDY_OPEN && (r.kind === "known" || r.kind === "linked") && r.spool) {
    if (TIDY.mode === "empty") { tidyScanEmpty(r.spool); return; }
    const i = tidyStepOf(r.spool.id);
    TIDY.focus = i >= 0 ? r.spool.id : null; tidySave();
    if (i < 0) toast(L("{0} stays where it is.", cname(r.spool)));
    if (view !== "storage") showView("storage");
    drawStorage(); drawSortBar(); tidyShow(); return;
  }
  if (view !== "storage") showView("storage");
  if (r.kind === "known") showSpool(r.spool, r.tag, r.msg ? () => esc(tr(r.msg)) : "", "known");
  else if (r.kind === "linked") showSpool(r.spool, r.tag, () => esc(T("linked")), "linkedNote");
  else if (r.kind === "new") { panel = { kind: "new", tag: r.tag, product: r.product, ...r.proposal }; render(); }
  else if (r.kind === "duplicate") { panel = null; render(); ask(tr(r.msg), { title: title(r.product), noCancel: true, warn: true }); }
  else if (r.kind === "unmapped") { panel = { kind: "unmapped", tag: r.tag, candidates: r.candidates }; render(); }
  else if (r.kind === "plain") { panel = { kind: "plain", tag: r.tag, unlinked: r.unlinked, msg: r.msg ? tr(r.msg) : "" }; render(); }
}

