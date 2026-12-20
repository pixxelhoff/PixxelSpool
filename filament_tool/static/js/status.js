// Donation note, links to a place in the app, status menu
// ------------------------------------------------------------ donations: one-time note after two hours of use, always in Options › About
const DONATE = window.PS_DONATE || {};
function donateBody(once) {
  const links = [DONATE.github && `<a class="btn primary" href="https://github.com/sponsors/${encodeURIComponent(DONATE.github)}" target="_blank" rel="noopener">${icon("heart")}${L("GitHub Sponsors")}</a>`,
    DONATE.kofi && `<a class="btn" href="https://ko-fi.com/${encodeURIComponent(DONATE.kofi)}" target="_blank" rel="noopener">${icon("cup")}Ko-fi</a>`].filter(Boolean);
  const goal = (ico, name, text, now) => `<li class="${now ? "now" : ""}"><span class="dnico">${icon(ico)}</span>
    <div><div class="dnname"><b>${name}</b>${now ? `<span class="goalnow">${L("first goal")}</span>` : ""}</div><span class="sub">${text}</span></div></li>`;
  return `<div class="donate">
    <div class="dnhero"><div class="dnlogo"><img src="static/icon-180.png" alt=""><span class="dnheart">${icon("heart")}</span></div>
      <h3>${L("Support PixxelSpool")}</h3>
      <p>${L("PixxelSpool is free and stays free. I build it in my spare time as a hobby project.")}</p></div>
    <p class="dnlead">${L("If it makes your life with filament easier, I would be glad about a small donation. Every cent goes completely into the project, for these goals:")}</p>
    <ol class="dngoals">
      ${goal("lock", L("Apple developer license"), L("99 € a year, so the Mac app opens without a security warning and apps for iPhone and iPad (iOS and iPadOS) become possible."), true)}
      ${goal("printer", L("Bambu Lab A1 mini"), L("About 200–250 €. A second printer with AMS lite, to test PixxelSpool on it and make it work well there."))}
      ${goal("globe", L("A printer from another brand"), L("About 300–400 €. To test PixxelSpool with a printer that is not from Bambu Lab and make it work there too."))}
    </ol>
    ${links.length ? `<div class="links">${links.join("")}</div>` : ""}
    ${once ? `<p class="sub donatenote">${L("Thank you for using PixxelSpool! You can find this note any time under Options › About.")}</p>` : ""}
  </div>`;
}
const showDonate = (once = false) => {
  const r = ask(donateBody(once), { block: true, cls: "donatedlg", noCancel: true, ok: once ? L("Not now") : L("Close") });
  requestAnimationFrame(() => document.querySelector(".donatedlg")?.scrollTo(0, 0));   // the focused button below must not scroll the head away
  return r;
};
// counts minutes while the app is open and visible; stops for good once the note was shown (on any device)
const useTimer = setInterval(async () => {
  const st = overview?.settings;
  if (!st) return;
  if (st.donate_done) return clearInterval(useTimer);
  let wizOpen = false; try { wizOpen = wiz.open; } catch (e) {}
  if (document.visibilityState !== "visible" || !st.setup_done || wizOpen || document.body.classList.contains("locked")) return;
  try {
    const r = await api("api/usage", { method: "POST", body: { minutes: 1, ready: !document.querySelector(".dlgwrap") } });
    if (r.done) { st.donate_done = true; clearInterval(useTimer); }
    if (r.show) showDonate(true);
  } catch (e) { /* offline: try again next minute */ }
}, 60000);
// scanned label: #slot=L-1-03 opens that slot, #spool=12 that spool, #color=5 that color's card (#130)
// the card of one color (from a label, a spool or a print): stock, minimum, your spools, shopping list
async function openColor(pid) {
  try {
    if (!catalogData) catalogData = await api("api/catalog");
    let p = catalogData.flatMap((l) => l.products).find((x) => x.id === pid);
    if (!p) {   // other brands are not in the Colors view: build the card from the product list
      const q = (await api("api/products")).find((x) => x.id === pid);
      if (q) p = { ...q, owned: spoolsOf(pid).length, ever: spoolsOf(pid).length > 0 };
    }
    if (!p) return toast(L("This color doesn't exist any more."));
    openCatSheet(pid, p);
  } catch (e) { toast(tr(e.message)); }
}
function showDryList() {   // #191: the list "Drying recommended" in the storage view, opened
  showView("storage"); dryOpen = true; if (insights) drawInsights();
  setTimeout(() => $("#drynote")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
}
function showQueue() {    // a notice "Next in the queue": the print view with the queue on top
  showView("print"); setTimeout(() => $("#pqueue")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
}
// what a link or a push opens is in the part after "#". In Home Assistant it is in the address of HA's page around this
// one: taken from there too (only what is known here, the rest belongs to HA), HA's own state of the entry stays
const LINK_HASH = /^#(?:queue|dry|vprinter|(?:slot|spool|color)=.+|go=(?:print|order|shop)%3A.*)$/i;
let linkWait = "";      // came before the page had its data
function takeHash() {
  for (const w of INGRESS && window.parent !== window ? [window, window.parent] : [window]) {
    try {
      const h = w.location.hash; if (!LINK_HASH.test(h)) continue;
      w.history.replaceState(w === window ? null : w.history.state, "", w.location.pathname + w.location.search);
      return h;
    } catch (e) { /* a page of another origin around this one */ }
  }
  return "";
}
async function openSlotHash(link) {
  if (!overview) { if (typeof link === "string") linkWait = link; return; }
  const hash = typeof link === "string" ? link : takeHash() || linkWait; linkWait = "";
  if (!LINK_HASH.test(hash)) return;
  if (lapSheet) closeLapse();       // would stand in front of it; amounts being entered stay
  if (printSheet && ![...printSheet.el.querySelectorAll("input")].some((x) => x.value !== x.defaultValue)) closePrintSheet();
  if (hash === "#dry") return showDryList();
  if (hash === "#queue") return showQueue();
  if (hash === "#vprinter") return openOpt("vpopt");     // from the link in the card under Home Assistant: the setup steps
  const go = hash.match(/^#go=(print|order|shop)%3A(.*)$/i);      // a push: opens what the bell entry opens
  if (go) return openLink(go[1].toLowerCase(), decodeURIComponent(go[2]));
  const co = hash.match(/^#color=(\d+)$/);
  if (co) { showView("catalog"); return openColor(+co[1]); }
  const sp = hash.match(/^#spool=(\d+)$/);
  if (sp) {
    showView("storage");
    try { showSpool(await api(`api/spools/${sp[1]}`)); } catch (e) { toast(L("This spool doesn't exist any more.")); }
    return;
  }
  const m = hash.match(/^#slot=(.+)$/); if (!m) return;
  const id = decodeURIComponent(m[1]), sl = overview.slots.find((x) => x.id === id);
  if (!sl) return toast(L("Slot {0} doesn't exist", id));
  showView("storage");
  if (sl.spools.length) showSpool(sl.spools[0], null, sl.spools.length > 1 ? L("There are {1} spools on {0}.", esc(id), sl.spools.length) : "");
  else { highlight(id); toast(L("Slot {0} is free", id)); }
}
window.addEventListener("hashchange", () => openSlotHash());
// a push tapped while the page is open: the service worker says what to open
navigator.serviceWorker?.addEventListener("message", (e) => { if (LINK_HASH.test(e.data?.open || "")) openSlotHash(e.data.open); });
addEventListener("DOMContentLoaded", () => {      // HA's app changes the address of HA's page with an event of its own
  if (!INGRESS || window.parent === window) return;
  const off = new AbortController();
  try { for (const t of ["hashchange", "location-changed"]) window.parent.addEventListener(t, () => openSlotHash(), { signal: off.signal }); } catch (e) { return; }
  addEventListener("pagehide", () => off.abort());
});
// remaining filament: red at or below the "low" threshold from the options, amber up to twice that, else green
const remainCls = (p) => { const low = +(SET().low_remain_pct ?? 5) || 5; return p <= low ? "rbad" : p <= Math.max(20, low * 2) ? "rwarn" : "rok"; };
// "not set up" = nothing configured yet (switched off on purpose still counts as set up): show no status for it
const notSetUp = (x) => !x || (x.status === "off" && (!x.detail || /not set up/.test(x.detail)));
const hasPrinter = () => (overview?.printers || []).some((p) => !notSetUp(p));
function drawStats() {
  const s = overview.stats;
  if (!panel && !!$("#byhand") !== noReader() && !$("#panel")._leave) paint();      // a reader was connected or is gone: with or without "Add manually"
  // desktop: "Status" button with a popup (reader, HA, stock numbers); the dot shows whether everything runs
  const st = $("#stats"), rd = $("#reader"), ha = $("#ha");
  const bb = overview?.bambu || {};
  const pr = { className: bb.status === "connected" ? "ok" : bb.status === "error" ? "bad" : "",
    textContent: L(bb.status === "connected" ? "Printer connected locally" : bb.status === "error" ? "Printer: error" : "Printer off"),
    title: bb.status !== "connected" && bb.detail ? tr(bb.detail) : "" };
  const rs = remoteSt;   // remote access (Tailscale), only when installed
  const rm = !rs || !rs.installed ? null : rs.state === "Running"
    ? { className: "ok", textContent: L("Remote access on") + (rs.https ? " · HTTPS" : ""), title: rs.host || "" }
    : rs.state === "error" ? { className: "bad", textContent: L("Remote access: error"), title: rs.detail ? tr(rs.detail) : "" }
    : { className: "", textContent: L("Remote access off"), title: "" };
  // #126: reader on a cable and wireless readers each get their own line; a line only when there is something to say
  const rdr = overview?.reader || {}, wr = overview?.wreaders || {};
  const wired = { className: { ready: "ok", disconnected: "bad", missing: "bad" }[rdr.status] || "", textContent: rdr.status === "ready" ? L("ready") : rdr.status === "disconnected" ? L("disconnected") : L(I18N.en.reader[rdr.status] || rdr.status || ""), title: tr(rdr.detail || "") };   // short words: the line already says which reader
  const haOnly = hostKind() === "haapp";      // Home Assistant app: the wireless reader is the usual way, a USB reader on the server an extra
  const showWired = haOnly ? !["missing", "starting"].includes(rdr.status) : (!wr.paired || rdr.status !== "missing");     // only wireless readers: no red "no reader" line
  const wbat = wr.battery != null ? ` · ${wr.charging ? "⚡" : ""}${wr.battery} %` : "";
  const wmiss = wr.nfc_missing || [];   // firmware 0.5.2: awake, but its NFC module does not answer (loose contact)
  const scl = scales().map((c) => ({ name: c.name, ...scaleState(c) }));
  const onlyScale = wr.paired && scl.length === wr.paired;       // a PixxelScale has its own line and reads tags as well
  const wrl = onlyScale ? null : !wr.paired ? (haOnly ? { className: "", textContent: L("not set up") } : null) : wmiss.length ? { className: "bad", textContent: L("NFC module not found") + wbat, title: wmiss.join(", ") + " · " + L("Check the wires to the NFC module (PN532). The reader keeps looking for it.") }
    : wr.nfc_shaky?.length ? { className: "warn", textContent: L("Loose contact") + wbat, title: wr.nfc_shaky.join(", ") + " · " + L("The wires to the NFC module (PN532) have a loose contact.") }
    : wr.online ? { className: "ok", textContent: L("ready") + wbat }
    : wr.asleep ? { className: "warn", textContent: L("asleep") + wbat } : { className: "bad", textContent: L("disconnected") };
  // the dot counts the readers together: one ready reader is enough (green), an asleep one is orange, red only when none works
  const rank = { ok: 2, warn: 1 }, readers = [showWired ? wired : null, wrl, ...scl].filter(Boolean);
  const bestReader = readers.reduce((a, b) => (!a || (rank[b.className] || 0) > (rank[a.className] || 0) ? b : a), null);
  const lines = [bestReader, pr.className && hasPrinter() ? pr : null].filter(Boolean);
  const bad = lines.some((x) => x.className === "bad") || ha.classList.contains("bad");
  const ok = !bad && lines.every((x) => x.className === "ok");
  const warn = !bad && !ok && lines.some((x) => x.className === "warn");
  // occupancy: the bar stays green (a full storage is nothing bad), only the number turns amber from 70 % and red from 90 %
  const pct = s.cabinet_slots ? Math.round(100 * s.cabinet_used / s.cabinet_slots) : 0;
  const lvl = pct >= 90 ? "bad" : pct >= 70 ? "warn" : "ok";
  const ord = orderedNeed(), ordPct = s.cabinet_slots ? Math.min(100 - Math.min(100, pct), 100 * ord / s.cabinet_slots) : 0;    // hatched: ordered colors that will need a slot
  const capBar = (cls = "") => `<span class="capbar ok ${cls}" title="${esc(L("{0} of {1} slots in use", s.cabinet_used, s.cabinet_slots) + (ord ? " · " + Lp(ord, "{0} ordered color still needs a slot", "{0} ordered colors still need a slot") : ""))}"><i style="width:${Math.min(100, pct)}%"></i>${ordPct > 0 ? `<i class="ord" style="width:${ordPct.toFixed(1)}%"></i>` : ""}</span>`;
  const conn = (label, el, text) => { const c = (el.className || "").replace("pill", "").trim();
    return `<li class="conn"><i class="dot ${c}"></i><span class="grow">${esc(label)}</span><span class="sub" title="${esc(el.title || "")}">${esc(text ?? el.textContent.replace(/^HA\s*/, ""))}</span></li>`; };
  const onOff = (el) => L(el.className === "ok" ? "connected" : el.className === "bad" ? "Error" : "off");
  const nums = [[s.spools, L("Spools")], [s.overflow, L("reserve")], [s.in_ams || 0, L("in the AMS")], [SET().empty_spools ?? 0, L("empty spools")]];
  const body = `<div class="capsec"><div class="caprow"><b>${L("Storage")}</b><span class="sub">${L("{0} of {1} slots", s.cabinet_used, s.cabinet_slots)} · <b class="cap-${lvl}">${pct} %</b></span></div>${capBar("big")}${s.cabinet_locked ? `<p class="sub caplock">${LOCK_ICO}${esc(Lp(s.cabinet_locked, "{0} empty slot is locked", "{0} empty slots are locked"))}</p>` : ""}
      <div class="capnums">${nums.map(([n, t]) => `<span><b>${n}</b><span class="sub">${esc(t)}</span></span>`).join("")}</div>
      ${s.unscanned ? `<p class="sub"><a href="#" class="statlink" data-unscanned>${esc(Lp(s.unscanned, "{0} spool not scanned yet", "{0} spools not scanned yet"))} ›</a></p>` : ""}</div>
    <ul class="conns">${hasPrinter() ? conn(L("Printer"), pr, onOff(pr)) : ""}${showWired ? conn(L("Reader on a cable"), wired) : ""}${wrl ? conn(L("NFC wireless reader"), wrl) : ""}${scl.map((c) => conn(c.name, c)).join("")}${notSetUp(overview.ha) ? "" : conn("Home Assistant", ha)}${rm ? conn(L("Remote access"), rm, L(rm.className === "ok" ? "on" : rm.className === "bad" ? "Error" : "off") + (rs.https && rm.className === "ok" ? " · HTTPS" : "")) : ""}</ul>${verRow()}`;
  const wasOpen = st.classList.contains("open");
  st.innerHTML = `<button class="statsfold" aria-expanded="${wasOpen}"><i class="dot ${bad ? "bad" : ok ? "ok" : warn ? "warn" : ""}"></i>${L("Status")} <span class="chev">›</span></button>
    <div class="statsbody">${body}</div>`;
  st.querySelector(".statsfold").onclick = (e) => { e.stopPropagation(); $("#bell").classList.remove("open"); st.classList.toggle("open"); e.currentTarget.setAttribute("aria-expanded", st.classList.contains("open")); fitPop(st.querySelector(".statsbody")); };   // one menu at a time
  // "More" menu: status at the top, always open (the main views moved to the tab bar, so there is room)
  $("#navstatus").innerHTML = `<div class="navhead"><b>${L("Status")}</b></div>${body}`;
}
// status menu: running version, result of the last update check and a round arrow to check now
const RELOAD_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.34-5.66"/><path d="M20 4v5h-5"/></svg>`;
let verChecking = false;
function verRow() {
  if (!updSt) return "";
  const c = overview?.host?.kind === "haapp" ? null : updSt.check;   // Home Assistant app: HA brings the updates
  const what = verChecking ? L("Checking for updates …") : !c ? "" : c.available ? `<a href="#" class="statlink" data-goupd>${esc(L("Update {0} available", c.latest))}</a>`
    : c.error ? L("Check not possible") : L("up to date");
  return `<div class="verrow"><span class="grow"><a class="verlink" translate="no" href="${esc(document.querySelector('a.btn[href^="https://github.com/"]')?.getAttribute("href") || "https://github.com")}" target="_blank" rel="noopener">PixxelSpool ${esc(updSt.current)}</a>${what ? ` · ${what}` : ""}</span>
    ${overview?.host?.kind === "haapp" ? "" : `<button class="verchk${verChecking ? " spin" : ""}" data-vercheck title="${esc(L("Check for updates"))}" aria-label="${esc(L("Check for updates"))}">${RELOAD_SVG}</button>`}</div>`;
}
// "n spools not scanned yet" (status, Arrange menu): these stand out in the storage, all others fade, until "Hide";
// a spool scanned meanwhile drops out by itself. Only one spool: its card opens.
let UNSCAN = false;
const unscannedOf = () => [...overview.slots.flatMap((sl) => sl.spools.map((sp) => ({ sp, sl }))), ...(overview.loose || []).map((sp) => ({ sp }))].filter(({ sp }) => !sp.tray_uid);
const unscanLabel = (n) => Lp(n, "{0} spool not scanned yet", "{0} spools not scanned yet");
function markUnscanned() {
  const ids = new Set(overview ? unscannedOf().map(({ sp }) => sp.id) : []);
  if (UNSCAN && !ids.size) { UNSCAN = false; toast(L("All spools are scanned.")); }
  if (UNSCAN && tidyMode()) UNSCAN = false;      // off while arranging: there the storage shows the new order
  document.body.classList.toggle("unscanview", UNSCAN);
  document.querySelectorAll("#storage [data-spool]").forEach((e) => e.classList.toggle("us", UNSCAN && ids.has(+e.dataset.spool)));
  const b = $("#unscanview");
  if (b) { b.hidden = !ids.size; b.textContent = L("Highlight unscanned spools"); b.setAttribute("aria-checked", UNSCAN); b.classList.toggle("on", UNSCAN); }
  const bar = $("#unscanbar");
  if (UNSCAN) { bar.innerHTML = `<b>${esc(unscanLabel(ids.size))}</b><button type="button" data-unscanoff>${esc(L("Hide"))}</button>`; if (bar.hidden) fadeShow(bar); }
  else if (!bar.hidden) fadeHide(bar);
}
function unscanOn(on) {
  UNSCAN = on;
  if (on && document.body.classList.contains("lockview")) { document.body.classList.remove("lockview"); markLocks(); }   // one highlight at a time
  if (!on) return markUnscanned();
  if (view !== "storage") showView("storage");
  const list = unscannedOf();
  let unfold = false;      // folded cabinets / reserve shelves holding one of them open up
  list.forEach(({ sl }) => { if (!sl) return; const k = sl.kind === "overflow" ? "overflow" : sl.cabinet; if (cabClosed.delete(k)) unfold = true; });
  if (unfold) setPref("cabClosed", JSON.stringify([...cabClosed]));
  drawStorage();
  list.flatMap(({ sp }) => [...document.querySelectorAll(`#storage [data-spool="${sp.id}"]`)]).find((el) => el.offsetParent)?.scrollIntoView({ behavior: "smooth", block: "center" });
}
async function showUnscanned() {
  $("#stats").classList.remove("open"); closeNav();
  const list = unscannedOf();
  if (!list.length) return;
  if (list.length === 1) { if (view !== "storage") showView("storage"); return showSpool(await api(`api/spools/${list[0].sp.id}`)); }
  if (tidyMode()) return toast(unscanLabel(list.length));
  unscanOn(true);
}
document.addEventListener("click", async (e) => {
  if (e.target.closest("[data-unscanned]")) { e.preventDefault(); e.stopPropagation(); return showUnscanned(); }
  if (e.target.closest("#unscanview")) { if (tidyMode()) return; return unscanOn(!UNSCAN); }
  if (e.target.closest("[data-unscanoff]")) return unscanOn(false);
  if (e.target.closest("[data-goupd]")) { e.preventDefault(); $("#stats").classList.remove("open"); closeNav(); showView("tools"); openOpt("updatetool"); return; }
  if (!e.target.closest("[data-vercheck]") || verChecking) return;
  e.stopPropagation();
  verChecking = true; drawStats();
  const t0 = Date.now();
  try { updSt = await api("api/update", { method: "POST", body: { action: "check" } }); }
  catch (err) { updSt = { ...updSt, check: { error: err.message } }; }
  await new Promise((r) => setTimeout(r, Math.max(0, 700 - (Date.now() - t0))));   // let the arrow turn at least once
  verChecking = false; drawStats(); drawUpdate(); drawOptSums();
}, true);
document.addEventListener("click", (e) => {
  if (!e.target.closest("#stats")) $("#stats").classList.remove("open");
  if (!e.target.closest("#bell")) $("#bell").classList.remove("open");
});
document.addEventListener("keydown", (e) => { if (e.key === "Escape") { $("#stats").classList.remove("open"); $("#bell").classList.remove("open"); if (document.body.classList.contains("navopen")) { closeNav(); $("#tabmore")?.focus(); } } });

