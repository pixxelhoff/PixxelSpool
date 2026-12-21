// Printer cards
// Several printers: one tile per printer, printing ones first; the opened one shows the full card.
let pOpen = pref("pOpen", "");
// a single printer: collapsible too; open by default on large screens (iPad, Mac), closed on phones
const SMALL_SCREEN = matchMedia("(max-width: 700px), (max-height: 500px)").matches;
let pSingleOpen = pref("pSingleOpen", SMALL_SCREEN ? "0" : "1") === "1";
let pPageShut = pref("pPageShut", "0") === "1";     // phones: the printers' own page starts unfolded, the arrow folds it
const PACTIVE = ["running", "prepare", "pause", "slicing"];
function printersShown() {
  const all = printerData?.printers || [];
  const list = all.length > 1 ? all : all.filter((p) => p.connected || p.plug);     // with a plug: to switch it on
  const rank = (p) => (p.connected ? 0 : 2) + (PACTIVE.includes(p.state) ? 0 : 1);
  return [...list].sort((a, b) => rank(a) - rank(b));
}
function shownPrinter() {
  const list = printersShown().filter((p) => p.connected);
  if (view === "printerview") return pPageShut ? null : list.find((p) => p.id === pOpen) || list[0] || null;   // its own page
  return list.length === 1 ? (pSingleOpen ? list[0] : null) : list.find((p) => p.id === pOpen) || null;
}
// #110: the worst printer message decides the colour; quiet codes (no text, only a note) don't count
const loudMsgs = (p) => (p.messages || []).filter((m) => !m.quiet);
const msgCls = (p) => { const ls = loudMsgs(p).map((m) => m.level); return ls.includes("bad") ? "bad" : ls.includes("warn") ? "warn" : ls.length ? "info" : ""; };
// a finished or failed print that is hidden (its × or after "Show finished prints") no longer colours the card
function pcls(p) { return (p.state === "failed" && !p.job_done_old) || msgCls(p) === "bad" ? "bad" : p.state === "pause" || msgCls(p) === "warn" ? "warn" : p.state === "running" ? "ok" : ""; }
const hrs1 = (h) => String(Math.round(h * 10) / 10).replace(".", DEC());
// the icon of a printer message: its color says how serious it is, the card itself stays as calm as the tiles
const PM_ALERT = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4 2.8 19.5h18.4z"/><path d="M12 10v4.2M12 17v.01"/></svg>';
const PM_INFO = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8v.01"/></svg>';
function pfull(p) {
  const active = PACTIVE.includes(p.state);
  const areas = { "Motion system": L("Motion system"), "Mainboard / network": L("Mainboard / network"), AMS: "AMS", Toolhead: L("Toolhead"),
    Camera: L("Camera"), "AMS lite": "AMS lite", "AMS HT": "AMS HT", "Hotend rack": L("Hotend rack"), "Air filter": L("Air filter") };
  const area = (m) => m.area ? ` (${esc(areas[m.area] || m.area)})` : "";
  const msgs = (p.messages || []).length ? `<ul class="pmsgs">${p.messages.map((m) => m.quiet
    ? `<li class="quiet"><span class="grow sub">${L("Note without description")}${area(m)} · ${esc(m.code)}</span></li>`
    : `<li class="${esc(m.level)}"><span class="pmico">${m.level === "info" ? PM_INFO : PM_ALERT}</span>
      <span class="grow"><b>${m.text ? esc(m.text) : L("Bambu Lab has no description for this code. Check the printer or the wiki.") + area(m)}</b>${restartHelps(m) ? `<span class="sub">${esc(L("A restart of the printer often helps."))}</span>` : ""}<span class="sub pmfoot"><span>${esc(m.code)}</span><a href="${esc(m.url)}" target="_blank" rel="noopener">${L("Bambu wiki")} ↗</a></span></span>
      <button type="button" class="pmhide" data-pmhide="${esc(m.ecode)}" aria-label="${esc(L("Hide"))}" title="${esc(L("Hide"))}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7 7 17"/></svg></button></li>`).join("")}</ul>` : "";
  // a hotend's line shows what kind it is, beside the color last printed with it; on hover or tap the filament takes its place
  const nozKind = (n) => ({ "hardened steel": L("hardened"), "stainless steel": L("stainless") }[n.material] ?? tr(n.material || ""));
  // which hotend sits on the nozzle: "from Rack 5"; its rack slot: "empty · on Nozzle R"
  const noz = (n) => n.empty ? `<li class="empty"><span class="rpos">${esc(tr(n.where))}</span><span class="sub">${L("empty")}${n.on ? " · " + esc(L("on {0}", tr(n.on))) : ""}</span></li>`
    : `<li class="${n.filament && nozKind(n) ? "rswap" + (n.filament.length > (n.flow === "High Flow" ? 7 : 10) ? " rlong" : "") : ""}"${n.filament && nozKind(n) ? ' tabindex="0"' : ""}><span class="rpos">${esc(tr(n.where))}${n.from ? `<span class="sub">${esc(L("from {0}", n.from))}</span>` : ""}</span><b>${n.diameter != null ? n.diameter.toFixed(1).replace(".", DEC()) : "?"} mm${n.flow === "High Flow" ? ' <span class="sub">HF</span>' : ""}</b>
      <span class="rfil">${!n.color ? "" : n.product ? `<button type="button" class="rcol" data-rcol="${n.product}" aria-label="${esc([n.filament, L("Show")].filter(Boolean).join(": "))}">${sw(n.color)}</button>` : sw(n.color)}<span class="rtxt"><span class="sub">${esc(nozKind(n) || n.filament || "–")}</span>${n.filament && nozKind(n) ? `<span class="sub rname">${esc(n.filament)}</span>` : ""}</span></span>
      <span class="rh">${n.hours != null ? (n.hours >= 100 ? Math.round(n.hours) : hrs1(n.hours)) + " h" : "–"}</span></li>`;
  const rack = (p.rack || []).length ? `<details class="rack" ${rackOpen ? "open" : ""}><summary>${RACK_ICO}<span class="pgl">${L("Hotend-Rack")}</span></summary>
      <ul>${p.rack.map(noz).join("")}</ul></details>` : "";
  const showJob = active || ((p.state === "finish" || p.state === "failed") && !p.job_done_old);
  // the job's name, the same tiles as the folded card, temperatures as small tiles, folds as lists
  const can = lanCtl(p.id) && p.ctl, btns = active ? pprint(p) : "";      // with advanced control the speed has a row of its own below
  const meta = active ? [p.layers ? L("Layer {0}/{1}", Math.round(p.layer || 0), Math.round(p.layers)) : "", can ? "" : tr(p.speed)].filter(Boolean).join(" · ")
    : L(p.state === "finish" ? "Print finished" : "Print cancelled");
  const tv = (t) => `${Math.round(tconv(t.cur))}°${t.tar ? `<small>/${Math.round(tconv(t.tar))}°</small>` : ""}`;
  // a nozzle's tile: its diameter and kind below the temperature, the filament and running time on hover or tap
  const nozOf = (t) => (p.mounted || []).find((n) => n.where === t.label);
  // short, and broken only between the parts: "0.4 mm · hardened"
  const nozFoot = (n) => n ? [n.diameter != null ? `${n.diameter.toFixed(1).replace(".", DEC())} mm` : "", { "hardened steel": L("hardened"), "stainless steel": L("stainless") }[n.material] ?? tr(n.material || ""),
    n.flow === "High Flow" ? n.flow : ""].filter(Boolean).map((x, i) => `<span class="nw${i ? " nwmore" : ""}">${i ? " · " : ""}${esc(x)}</span>`).join("") : "";      // a narrow card shows the diameter, the rest is in the note
  const nozTip = (n) => n ? [{ "hardened steel": L("hardened"), "stainless steel": L("stainless") }[n.material] ?? tr(n.material || ""), n.flow === "High Flow" ? n.flow : "", n.filament || "", n.hours != null ? L("{0} h running time", hrs1(n.hours)) : ""].filter(Boolean).join(" · ") : "";
  const tiles = [...(p.temps || []).filter((t) => t.cur != null).map((t) => detTile(esc(tr(t.label)), tv(t), { foot: nozFoot(nozOf(t)), tip: nozTip(nozOf(t)) })), p.air ? detTile(L("Air"), esc(tr(p.air))) : "", addonTile(p)].filter(Boolean);
  // what the user operates hangs together: the name with pause and cancel, right below it speed and control; the hotend
  // rack comes after the nozzles' tiles
  const ctl = can ? `<div class="pgroup pctlgroup">${active ? `<label class="pgrow">${SPEED_ICO}<span class="pgl">${esc(L("Speed"))}</span>${pspeed(p)}</label>` : ""}<button type="button" class="pctlmore" data-pctlmore="${esc(p.id)}">${CTL_ICO}<span class="pgl">${esc(L("Control"))}</span><span class="chev">›</span></button>${active && p.ctl?.skip && ["running", "pause"].includes(p.state) ? `<button type="button" class="pctlmore" data-pskip="${esc(p.id)}">${SKIP_ICO}<span class="pgl">${esc(L("Skip objects"))}</span><span class="chev">›</span></button>` : ""}</div>` : "";
  return `${showJob ? `<div class="pjob pjobnew"><div class="pjobhead${btns ? " hasbtns" : ""}"><b class="grow jobname" role="button" tabindex="0" data-file="${esc(p.file || "")}" data-project="${esc(p.project || "")}" title="${esc(L("Tap to rename"))}">${esc(p.name || L("Print job"))}${p.project ? ` <span class="pprojtag">${esc(p.project)}</span>` : ""}</b>${meta ? `<span class="sub">${esc(meta)}</span>` : ""}${btns}${active ? "" : `<button type="button" class="pjobhide" data-jobhide="${esc(p.id)}" aria-label="${esc(L("Hide until the next print"))}" title="${esc(L("Hide until the next print"))}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7 7 17"/></svg></button>`}</div>
    ${ctl}${active ? jobTiles(p) : ""}</div>` : ctl}
    ${pcheck(p.id)}${msgs}${tiles.length ? `<div class="dtiles ptiles">${tiles.join("")}</div>` : ""}${rack ? `<div class="pgroup">${rack.replace('<details class="rack"', '<details class="rack dfold"')}</div>` : ""}${pext(p)}${pams(p, true)}`;
}
// add-ons as small icons in a tile: an AMS on its own power supply, the Filament Track Switch; a short note on hover or tap
const ADDON_ICO = {
  power: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13 2 4 14h7l-1 8 9-12h-7z"/></svg>',
  switch: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m18 14 4 4-4 4M18 2l4 4-4 4M2 18h2c1.5 0 2.7-.7 3.5-1.9l6-8.2C14.3 6.7 15.5 6 17 6h5M2 6h2c1.5 0 2.7.7 3.5 1.9M22 18h-5c-1.5 0-2.7-.7-3.5-1.9l-.5-.7"/></svg>',
};
function addonTile(p) {
  const pw = [...new Set((overview?.ams || []).filter((t) => t.printer === p.id && t.own_power).map(unitOf))].map((u) => tr(u)).join(", ");
  const side = { right: L("right"), left: L("left") };
  const ico = (k, tip) => `<span class="addon ${k}" tabindex="0" role="img" aria-label="${esc(tip)}" data-tip="${esc(tip)}">${ADDON_ICO[k]}</span>`;
  const icons = [pw ? ico("power", L("{0}: own power supply", pw)) : "",
    p.switch ? ico("switch", ["Track Switch", ...p.switch.lanes.map((l, i) => `${i + 1}: ${l.slot ? tr(l.slot) + (l.nozzle ? " → " + side[l.nozzle] : "") : L("empty")}`)].join(" · ")) : ""].filter(Boolean);
  return icons.length ? detTile(L("Add-ons"), `<span class="addons">${icons.join("")}</span>`, { cls: "addontile" }) : "";
}
// advanced control window (LAN-only mode with developer mode): moves by 10 and 1 mm and Home, as in Bambu Studio;
// "Z" is the bed, an A1 moves its gantry instead. Moving needs homed axes first.
const MOVE_ICO = { up: "M6 15l6-6 6 6", up2: "M6 13l6-6 6 6M6 19l6-6 6 6", dn: "M6 9l6 6 6-6", dn2: "M6 5l6 6 6-6M6 11l6 6 6-6" };
document.addEventListener("click", async (e) => {
  const b = e.target.closest("[data-pmove], [data-phome]"); if (!b || b.disabled) return;
  e.stopPropagation();
  b.disabled = true;
  try {
    if (b.dataset.phome) { await api("api/printer/home", { method: "POST", body: { printer: b.dataset.phome } }); toast(L("The printer homes its axes.")); }
    else await api("api/printer/move", { method: "POST", body: { printer: b.dataset.printer, axis: b.dataset.axis || "Z", step: Number(b.dataset.pmove) } });
  } catch (err) { toast(tr(err.message)); await loadPrinter(); }
  b.disabled = false;
}, true);
function pext(p) {
  const ext = (overview?.ams || []).filter((t) => isExt(t) && t.printer === p.id && extShown(t));
  // #119: folds like the hotend rack; most with an AMS never use the external holder (open by default only when a spool is assigned)
  const used = ext.filter((t) => t.spool).length, open = extOpen === "" ? used > 0 : extOpen === "1";
  return ext.length ? `<div class="ams open pext pextnew"><details class="pextd dfold" data-o="${open ? 1 : 0}" ${open ? "open" : ""}><summary>${L("External spools")} <span class="sub">${L("{0} of {1} used", used, ext.length)}</span></summary><ul>${ext.map(amsItem).join("")}</ul></details></div>` : "";
}
// the new design: progress and finishing time as two tiles (folded card and open card alike)
function jobTiles(p) {
  const pct = p.progress != null ? Math.max(0, Math.min(100, Math.round(p.progress))) : null, m = p.remaining_min;
  let end = "–", foot = "";
  if (m != null) {
    const d = new Date(Date.now() + m * 60000), tom = new Date(); tom.setDate(tom.getDate() + 1);
    end = fmtTime(d);
    const day = d.toDateString() === new Date().toDateString() ? "" : d.toDateString() === tom.toDateString() ? L("tomorrow") : fmtDay(d);
    foot = [day, L("{0} left", fmtMin(m))].filter(Boolean).map(esc).join(" · ");
  }
  return detTiles(detTile(L("Progress"), pct != null ? `${pct} %` : "–", { foot: pct != null ? `<span class="dbar"><i style="width:${pct}%"></i></span>` : "" }),
    detTile(L("Ends"), end, { foot }));
}
function pmini(p) {
  if (!p.connected) return p.status === "error" && p.detail ? `<div class="sub">${esc(tr(p.detail))}</div>` : "";
  if (!PACTIVE.includes(p.state)) return "";
  const j = (overview?.jobs || []).find((x) => x.printer === p.id && x.active);
  const bad = j ? j.rows.filter((r) => r.state === "tight" || r.state === "short").length : 0;
  return `<div class="pmini pminitiles">${jobTiles(p)}${bad ? `<p class="sub pminiwarn">⚠︎ ${L("Filament running low")}</p>` : ""}</div>`;
}
// #169: the printer's own picture (Options › Printer) or the drawn standard printer
const printerPic = (p) => p?.image ? `<img class="printerpic own" src="api/printer/${encodeURIComponent(p.id)}/image?v=${p.image}" alt="" aria-hidden="true">` : PRINTER_SVG;
// scale a chosen picture down to card size in the browser: at most PIMG_MAX px on the long side, WebP where the browser can write it
const PIMG_MAX = 160;
async function shrinkPicture(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = url; });
    const f = Math.min(1, PIMG_MAX / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(img.naturalWidth * f)); c.height = Math.max(1, Math.round(img.naturalHeight * f));
    const g = c.getContext("2d"); g.imageSmoothingQuality = "high"; g.drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise((ok) => c.toBlob(ok, "image/webp", 0.86));
    return blob && blob.type === "image/webp" ? blob : await new Promise((ok) => c.toBlob(ok, "image/png"));
  } finally { URL.revokeObjectURL(url); }
}
async function pickPrinterPic(p) {
  const inp = document.createElement("input"); inp.type = "file"; inp.accept = "image/*";
  inp.onchange = async () => {
    const f = inp.files?.[0]; if (!f) return;
    let blob;
    try { blob = await shrinkPicture(f); } catch (e) { return toast(L("Please choose a picture (PNG, JPEG or WebP)")); }
    const r = await fetch(`api/printer/${encodeURIComponent(p.id)}/image`, { method: "PUT", body: blob, headers: { "Content-Type": blob.type } });
    if (!r.ok) { let m = ""; try { const d = await r.json(); m = d.error || d.detail; } catch (e) {} return toast(tr(m) || L("Could not save")); }
    await loadBambuCfg(); loadPrinter(); toast(L("Picture saved"));
  };
  inp.click();
}
function drawPrinter() {
  const el = $("#printer"), list = printersShown(), multi = (printerData?.printers || []).length > 1;
  el.hidden = !list.length;
  const nb = document.querySelector('#nav [data-view="printerview"]'); if (nb) { nb.hidden = el.hidden; syncTabbar(); }
  // keep the camera nodes alive across redraws (moving them does not interrupt the stream)
  if (!cam.back && overview && printerData && PIP_ROOM.matches) { cam.back = true; const id = pipKept(); if (id && printerData.printers?.some((p) => p.id === id) && (SET().camera || "off") !== "off") camPip(id); }   // still there after a reload
  const tg = $("#pcamtoggle") || camToggle(), big = $("#camdlg:not([data-small])");
  const box = big ? cam.hold || document.createElement("div") : camCard();   // the large camera dialog keeps the real one
  tg.remove(); box.remove();
  if (el.hidden) { el.innerHTML = ""; el.append(tg); if (!big) el.append(box); else camBig(false); return syncCam(); }
  const open = shownPrinter();
  el.classList.toggle("multi", multi);
  // only what changed is replaced: a new card with every message of the printer made an open note flash (hover starts anew)
  el.querySelectorAll(".phead, .pminitiles, button, li, details").forEach((n) => { n.onclick = n.ontoggle = null; });
  patchHtml(el, list.map((p) => {
    const isOpen = open && p.id === open.id;
    const title = multi ? esc(p.printer_name) + (p.model && p.model !== p.printer_name ? ` <span class="sub">${esc(p.model)}</span>` : "") : `Bambu Lab ${esc(p.model || L("Printer"))}`;
    const doneOld = p.job_done_old && (p.state === "finish" || p.state === "failed");   // hidden: the printer is just ready
    const pill = p.connected ? `<span class="pill ${pcls(p)}">${esc(doneOld ? L("Ready") : tr(p.state_text))}</span>${loudMsgs(p).length ? ` <span class="pill ${msgCls(p)}">${Lp(loudMsgs(p).length, "{0} message", "{0} messages")}</span>` : ""}` : `<span class="pill">${esc(tr(p.status === "off" ? p.detail || "off" : "not connected"))}</span>`;
    const light = p.connected && p.light && (isOpen || !multi) && !PACTIVE.includes(p.state) ?   // hidden while printing: no accidental switch-off mid-print
       `<button class="plight ${p.light === "on" ? "on" : ""}" data-light="${esc(p.id)}" title="${esc(L(p.light === "on" ? "Turn light off" : "Turn light on"))}" aria-pressed="${p.light === "on"}">${LIGHT_SVG}<span class="vh">${L("Lamp")}</span></button>` : "";
    const pg = p.plug, pgOn = pg?.state === "on", pgOff = !pg || pg.state === "unavailable";
    const plug = pg ? `<button class="plight pplug ${pgOn ? "on" : ""}" data-plug="${esc(p.id)}"${pgOff ? " disabled" : ""} title="${esc(pgOff ? L("Plug not reachable") : L(pgOn ? "Switch plug off" : "Switch plug on"))} · ${esc(pg.name)}" aria-pressed="${pgOn}">${PLUG_SVG}<span class="vh">${L("Plug")}</span></button>` : "";
    return `<div class="pcard ${isOpen ? "open" : ""} ${p.connected ? "" : "off"}" data-pid="${esc(p.id)}">
      <div class="phead ${p.connected ? "fold" : ""}">${printerPic(p)}<div class="grow"><b>${title}</b><div>${pill}</div></div>${plug}${light}${p.connected ? `<span class="chev">›</span>` : ""}</div>
      ${isOpen ? `<div class="pcamslot"></div><div class="pinfo">${pfull(p)}</div>` : pmini(p) + pams(p, false)}</div>`;
  }).join(""));
  el.querySelectorAll("select").forEach((s) => { const o = s.querySelector("option[selected]"); if (o && !o.selected) s.value = o.value; });   // a kept list shows the printer's value, not the last pick
  const slot = el.querySelector(".pcard.open .pcamslot");
  (slot || el).append(tg, box);
  el.querySelectorAll(".phead.fold").forEach((h) => (h.onclick = (e) => {
    if (e.target.closest("[data-light], [data-plug]")) return;
    const id = h.parentElement.dataset.pid, opening = !h.parentElement.classList.contains("open");
    if (view === "printerview") { pPageShut = !opening; setPref("pPageShut", opening ? "0" : "1"); }
    if (multi) { pOpen = opening ? id : ""; setPref("pOpen", pOpen); }
    else if (view !== "printerview") { pSingleOpen = !pSingleOpen; setPref("pSingleOpen", pSingleOpen ? "1" : "0"); }
    if (opening) cam.open = !camOff();   // an unfolded card shows the camera, unless it was closed with its ×
    // the cards take their new height, the unfolded one fades its content in
    const before = new Map([...el.querySelectorAll(".pcard")].map((c) => [c.dataset.pid, c.getBoundingClientRect().height]));
    // the light button goes with the open card: it fades out on the card that folds and in on the one that opens
    const lamps = new Map([...el.querySelectorAll(".pcard")].map((c) => {
      const lb = c.querySelector(":scope > .phead > .plight"), hr = c.querySelector(":scope > .phead").getBoundingClientRect(), r = lb?.getBoundingClientRect();
      return [c.dataset.pid, lb && { node: lb, left: r.left - hr.left, top: r.top - hr.top }];
    }));
    drawPrinter();
    el.querySelectorAll(".pcard").forEach((c) => {
      const h0 = before.get(c.dataset.pid); if (h0 == null) return;
      slideHeight(c, h0, c.getBoundingClientRect().height);
      if (opening && c.dataset.pid === id) fadeInParts([...c.querySelectorAll(":scope > .pcamslot, :scope > .pinfo")]);
      if (CALM.matches) return;
      const was = lamps.get(c.dataset.pid), now = c.querySelector(":scope > .phead > .plight"), head = c.querySelector(":scope > .phead");
      const pop = [{ opacity: 0, transform: "scale(.6)" }, { opacity: 1, transform: "none" }];
      if (now && !was) now.animate(pop, { duration: 260, delay: 60, easing: "cubic-bezier(.2,.8,.3,1)", fill: "backwards" });
      else if (was && !now && head) {      // gone already: a copy at its old place fades out
        const ghost = was.node; ghost.disabled = true; ghost.removeAttribute("data-light"); ghost.setAttribute("aria-hidden", "true");
        Object.assign(ghost.style, { position: "absolute", left: was.left + "px", top: was.top + "px", margin: 0, pointerEvents: "none" });
        head.append(ghost);
        ghost.animate(pop.slice().reverse(), { duration: 200, easing: "ease-in", fill: "forwards" }).onfinish = () => ghost.remove();
      }
    });
  }));
  // the tiles of a folded card open it, like its head
  el.querySelectorAll(".pminitiles").forEach((t) => (t.onclick = () => t.closest(".pcard")?.querySelector(".phead.fold")?.click()));
  el.querySelectorAll("[data-light]").forEach((lb) => (lb.onclick = async (e) => {
    e.stopPropagation();
    const p = list.find((x) => x.id === lb.dataset.light), on = p.light !== "on"; lb.disabled = true;
    try { await api("api/printer/light", { method: "POST", body: { on, printer: p.id } }); p.light = on ? "on" : "off"; drawPrinter(); setTimeout(loadPrinter, 2500); }
    catch (err) { toast(err.message); lb.disabled = false; }
  }));
  // the printer's plug in Home Assistant (Options › Home Assistant); off while it prints only after asking
  el.querySelectorAll("[data-plug]").forEach((pb) => (pb.onclick = async (e) => {
    e.stopPropagation();
    const p = list.find((x) => x.id === pb.dataset.plug), on = p.plug?.state !== "on";
    pb.disabled = true;
    const send = (force) => api("api/printer/plug", { method: "POST", body: { printer: p.id, on, force } });
    try {
      // the server knows whether it prints: only then it asks back, and off goes through after a yes
      await send(false).catch(async (err) => {
        const printing = err.message === tr("The printer is printing");
        if (!printing && err.message !== tr("The printer's state is unknown: switch it off anyway?")) throw err;
        const q = printing ? L("{0} is printing. Switch its plug off anyway? The print will be lost.", p.printer_name)
          : L("The state of {0} is unknown: it could be printing. Switch its plug off anyway?", p.printer_name);
        if (!await ask(q, { warn: true, title: L("Switch plug off"), ok: L("Switch off") })) throw null;
        return send(true);
      });
      p.plug.state = on ? "on" : "off"; drawPrinter(); setTimeout(loadPrinter, 3000);
    } catch (err) { if (err) toast(err.message); pb.disabled = false; }
  }));
  el.querySelectorAll(".pcheck li[data-spool]").forEach((li) => (li.onclick = async () => showSpool(await api(`api/spools/${li.dataset.spool}`))));
  // the × on a finished or failed print: hidden until the next print starts (the server remembers it)
  el.querySelectorAll("[data-jobhide]").forEach((b) => (b.onclick = async (e) => {
    e.stopPropagation(); b.disabled = true;
    try { await api(`api/printer/${encodeURIComponent(b.dataset.jobhide)}/job_done/hide`, { method: "POST" }); await loadPrinter(); }
    catch (err) { toast(tr(err.message)); b.disabled = false; }
  }));
  // the swatch of a hotend: the spool of that color (with several the one in this printer or taken out), else the color's card
  el.querySelectorAll("[data-pmhide]").forEach((b) => (b.onclick = async (e) => {      // until the printer takes it back
    e.stopPropagation();
    const body = { printer: b.closest(".pcard")?.dataset.pid, ecode: b.dataset.pmhide }, put = async (on) => {
      try { await api("api/printer/messages/hide", { method: "POST", body: { ...body, on } }); } catch (err) { toast(tr(err.message)); return false; }
      await loadPrinter(); return true;
    };
    b.disabled = true;
    if (await put(true)) toast(L("Hidden. If the printer reports it again, it shows up again."), { label: L("Undo"), run: () => put(false) }); else b.disabled = false;
  }));
  el.querySelectorAll("[data-rcol]").forEach((b) => (b.onclick = async (e) => {
    e.stopPropagation();
    const id = +b.dataset.rcol, pid = b.closest(".pcard")?.dataset.pid, all = spoolsOf(id).filter((s) => s.status !== "empty");
    const one = (f) => { const l = all.filter(f); return l.length === 1 ? l[0] : null; };
    const sp = one(() => true) || one((s) => s.ams_slot && s.printer_id === pid) || one((s) => s.ams_slot || s.status === "in_use");
    if (!sp) return openColor(id);
    try { const full = await api(`api/spools/${sp.id}`); if (view !== "storage") showView("storage"); showSpool(full); } catch (err) { toast(tr(err.message)); }
  }));
  const d = el.querySelector("details.rack");
  if (d) d.ontoggle = () => { rackOpen = d.open; setPref("rackOpen", rackOpen ? "1" : "0"); };
  el.querySelectorAll("details.pextd").forEach((x) => (x.ontoggle = () => { if (x.open !== (x.dataset.o === "1")) { x.dataset.o = x.open ? 1 : 0; extOpen = x.open ? "1" : "0"; setPref("extOpen", extOpen); } }));
  fitJobNames();
  syncCam();
}
setInterval(() => { if (!document.hidden && (view === "storage" || view === "printerview" || cam.pip)) loadPrinter(); }, 10000);
// phones: the printer card has its own page in the menu instead of sitting in the storage view
// there everything is unfolded (card, camera, AMS); the camera stops again when the page is left
function placePrinter() {
  const el = $("#printer"), ams = $("#ams"), page = $("#printerview");
  if (view === "printerview") {
    if (el.parentElement !== page) { page.append(el, ams); cam.open = !camOff(); }
  } else if (el.parentElement === page) $("#panel").after(el, ams);   // the camera stops by itself while its card is out of sight
  if (printerData) drawPrinter();
  if (overview) drawAms();
}
// to the printer card, unfolded: on phones its own page, wide the card in the storage view. ctl: and its window "Control",
// of a printer that can be controlled (also as links: "view:printerview", "view:control")
function showPrinter(ctl = false) {
  const list = printersShown().filter((p) => p.connected), can = (p) => lanCtl(p.id) && p.ctl, page = NARROW_STORAGE.matches ? "printerview" : "storage";
  const mine = list.filter((p) => !ctl || can(p)), p = mine.find((x) => x.id === pOpen) || mine[0] || list[0];
  if (p) { if (shownPrinter()?.id !== p.id) cam.open = !camOff(); pOpen = p.id; pSingleOpen = true; pPageShut = false; }
  showView(page); if (view !== page) return;       // something is still being edited: asked first
  const r = $("#printer").getBoundingClientRect(); if (r.top < 0 || r.top > innerHeight / 2) $("#printer").scrollIntoView({ block: "start" });
  if (ctl && p && can(p)) openCtl(p.id);
}
// wide (turned, unfolded) the printer sits in the storage view; narrow again, its own page comes back if nothing else was opened meanwhile
let printerBack = null;
NARROW_STORAGE.addEventListener?.("change", (e) => {
  if (!e.matches && view === "printerview") { printerBack = scrollY; showView("storage"); }
  else if (e.matches && printerBack != null && view === "storage") { const y = printerBack; printerBack = null; showView("printerview"); requestAnimationFrame(() => window.scrollTo(0, y)); }
  else printerBack = null;
  placeClimate();
});
// phones: the climate card sits below the cabinets instead of above them
function placeClimate() {
  const c = $("#climate");
  if (NARROW_STORAGE.matches) { if (c.parentElement !== $("#storage")) $("#logwrap").before(c); }
  else if (c.parentElement !== $(".side")) $(".side").append(c);
}
placeClimate();
loadPrinter();

