// Devices and connections, Bambu Lab printers
// ------------------------------------------------------------ direct printer connection (Bambu Lab MQTT)
const BBSTATE = { connected: "✓ connected", error: "Error", off: "not set up" };
// Printers: list with on/off, edit and remove; the form adds a new one or edits one (bbEdit = "new" or id).
let bbCfg = { printers: [] }, bbEdit = null;
async function loadBambuCfg() {
  try { bbCfg = await api("api/bambu/config"); } catch (e) { return; }
  drawBambuCfg();
}
function bbStatus(p) {
  const st = p.state || {};
  return !p.on ? L("switched off") : L(BBSTATE[st.status] || st.status || "–") + (st.detail && st.status === "error" ? " · " + tr(st.detail) : "");
}
const bbOpen = new Set();       // printers unfolded in the options
// ------------------------------------------------------------ Options › Devices and connections: a card per device with its
// picture and how it stands; a tap opens the window with everything about this one device
var devOne = "", wrData = null, haPaired = null;      // devOne: the device the open window shows ("prn:…", "wr:…"), "" all
function devOnly(k) {
  if (devOne === k) return; const was = devOne; devOne = k;
  if (was.startsWith("prn:") || k.startsWith("prn:")) { if (!wiz.open && (bbCfg.printers || []).length) bbEdit = null; $("#bbOut").innerHTML = ""; drawBambuCfg(); }
  $("#readertool").classList.toggle("one", k.startsWith("wr:")); wrOnly();
}
const wrOnly = () => document.querySelectorAll("#wrList [data-wr]").forEach((li) => (li.hidden = devOne.startsWith("wr:") && "wr:" + li.dataset.wr !== devOne));
// in the window of one printer: its plug and whether it can be controlled, each with the way to change it
function devLines(p) {
  const st = SET(), plug = (st.plugs || {})[p.id], pr = (printerData?.printers || []).find((x) => x.id === p.id), on = st.lan_control === true;
  const line = (t, sub, go, label) => `<div class="ordline nowiz"><span>${esc(t)}<small class="ohint">${esc(sub)}</small></span><button type="button" class="small" data-devgo="${go}">${esc(label)}</button></div>`;
  return line(L("Advanced control"), !on ? L("off") : pr?.locked ? L("Developer mode off") : pr?.connected ? L("Can be controlled") : L("Not connected"), "lanopts", L(on ? "Show" : "Set up"))
    + line(L("Printer plug"), plug ? L("assigned") : L("not chosen yet"), "plugsec", L(plug ? "Change" : "Choose"));
}
function drawDevs() {
  const g = $("#devgrid"); if (!g || !overview) return;
  const ps = bbCfg.printers || [], wr = wrData?.readers || [], r = overview.reader || {}, ha = overview.ha || {}, ctl = SET().lan_control === true;
  const card = (k, pic, name, sub, st, cls) => `<button type="button" class="devcard" data-dev="${esc(k)}"><span class="devpic">${pic}</span><span class="devtx"><b>${esc(name)}</b><small>${esc(sub)}</small></span>${st ? `<span class="rtag ${cls}">${esc(st)}</span>` : ""}</button>`;
  const prn = ps.map((p) => { const s = p.state || {}, live = (printerData?.printers || []).find((x) => x.id === p.id);
    return card("prn:" + p.id, printerPic(p), p.name, [p.model && p.model !== p.name ? p.model : "", ctl && live?.connected && !live.locked ? L("Can be controlled") : "", (SET().plugs || {})[p.id] ? L("Plug") : ""].filter(Boolean).join(" · ") || L("Printer"),
      !p.on ? L("switched off") : s.status === "connected" ? L("connected") : s.status === "error" ? L("Error") : L("disconnected"), !p.on ? "" : s.status === "connected" ? "ok" : "bad"); });
  const wl = wr.map((x) => { if (x.kind === "scale") { const s = scaleState(x); return card("wr:" + x.id, icon("pixxelscale"), x.name, L("Scale and reader"), s.textContent, s.className); }
    if (x.kind === "clock") { const s = clockState(x); return card("wr:" + x.id, icon("pixelclock"), x.name, L("Display"), s.textContent, s.className); }
    return card("wr:" + x.id, icon("nfc"), x.name, [L("Wireless reader"), x.battery != null ? L("Battery {0} %", x.battery) : ""].filter(Boolean).join(" · "),
      x.online ? (x.nfc_missing ? L("NFC module not found") : x.nfc_shaky ? L("Loose contact") : L("online")) : x.asleep ? L("asleep") : L("disconnected"), x.online ? (x.nfc_missing ? "bad" : x.nfc_shaky ? "warn" : "ok") : x.asleep ? "" : "bad"); });
  // a reader on a cable: also without one as long as there is no other, "Options › NFC reader" is where the first one starts
  const ready = r.status === "ready", cable = ready || !wr.some((x) => x.kind !== "clock") ? [card("reader", icon("nfc"), L("NFC reader"), ready ? (r.kind === "pn532" ? "PN532" : L("USB reader")) : L("On a cable or wireless"), ready ? L("ready") : L("not set up"), ready ? "ok" : "")] : [];
  const on = ha.status === "connected", err = ha.status === "error", used = on || err || haPaired;
  const hac = card("ha", icon("home"), "Home Assistant", [on ? L("Sensors and plugs") : "", haPaired ? L("Integration") : ""].filter(Boolean).join(" · ") || L("Climate, plugs, dashboards"), err ? L("Error") : used ? L("connected") : L("not set up"), err ? "bad" : used ? "ok" : "");
  setHtml(g, prn.join("") + cable.join("") + wl.join("") + hac + `<button type="button" class="devcard devnew" data-dev="new"><span class="devpic">${icon("plus")}</span><span class="devtx"><b>${esc(L("Add a device"))}</b><small>${esc(L("Printer, reader, scale or clock"))}</small></span></button>`);
  $("#vpopts").classList.toggle("hostoff", !ps.length);      // no printer yet: nothing to stand in for
}
$("#devgrid").addEventListener("click", (e) => { const k = e.target.closest("[data-dev]")?.dataset.dev; if (k) openDev(k); });
document.addEventListener("click", (e) => { const b = e.target.closest("[data-devgo]"); if (b) { closeListDlg(true); openOpt(b.dataset.devgo); } });
function openDev(k) {
  if (k === "new") return addDev();
  if (k === "reader") return openOpt("readertool");
  if (k === "ha") return openOpt(overview?.ha?.status !== "connected" && haPaired ? "haouttool" : "hawin");
  const p = (bbCfg.printers || []).find((x) => "prn:" + x.id === k), r = (wrData?.readers || []).find((x) => "wr:" + x.id === k);
  if (!p && !r) return;
  openWin($(p ? "#bambutool" : "#readertool"), undefined, (p || r).name); devOnly(k);
}
async function addDev() {
  const opts = [["printer", "printer", L("Printer"), L("Bambu Lab, in your home network")], ["wreaders", "pixxelscale", L("Wireless reader or PixxelScale"), L("Pair a device or build one")],
    ["ngclock", "pixelclock", L("Pixel clock with AWTRIX NG"), L("TC001 or TC002: scans, scale and prints between its own apps")],
    ["readertool", "nfc", hostKind() === "haapp" ? L("USB reader on the server") : L("Reader on a cable"), L("Found by itself once it is plugged in")]];
  const sh = ordSheet(L("Add a device"), "", `<div class="scaleat devadd">${opts.map(([k, i, t, s]) => `<button type="button" data-add="${k}"><span class="sapic">${icon(i)}</span><span><b>${esc(t)}</b><small>${esc(s)}</small></span></button>`).join("")}</div>`, "", "devadddlg");
  sh.wrap.onclick = (e) => {
    const b = e.target.closest("[data-add]"); if (e.target === sh.wrap || e.target.closest("[data-ox]")) return sh.close(null); if (!b) return;
    sh.close(null); const k = b.dataset.add;
    if (k === "ngclock") return addNgClock();
    if (k !== "printer") return openOpt(k === "readertool" && hostKind() === "haapp" ? "srvreader" : k);
    openWin($("#bambutool"), undefined, L("Add printer")); devOnly("prn:"); $("#bbAdd").click();
  };
}
function drawBambuCfg() {
  const all = bbCfg.printers || [], ps = devOne.startsWith("prn:") && !wiz.open ? all.filter((p) => "prn:" + p.id === devOne) : all;
  drawDevs();
  if (!all.length && !bbEdit) bbEdit = "new";
  $("#bbList").innerHTML = ps.map((p) => `<li data-pid="${esc(p.id)}"><details class="ordrow"${bbOpen.has(p.id) || ps.length < all.length || devOne ? " open" : ""}><summary><span class="bbpic">${printerPic(p)}</span><span><b>${esc(p.name)}</b>${p.model && p.model !== p.name ? ` <span class="sub">${esc(p.model)}</span>` : ""}
      <small class="ohint">${esc(bbStatus(p))} · ${esc(p.ip)}</small></span>${CHEV}</summary>
      <div class="ordbody"><label class="ordline tgl"><span>${L("Use this printer")}</span><input type="checkbox" role="switch" data-bbon ${p.on ? "checked" : ""}><span class="tglui" aria-hidden="true"></span></label>
      <div class="actions"><button class="small" data-bbedit>${L("Edit")}</button><button class="small" data-bbpic>${L("Change picture")}</button>${p.image ? `<button class="small" data-bbstd>${L("Standard picture")}</button>` : ""}<button class="small danger" data-bbdel>${L("Remove")}</button></div>
      ${devLines(p)}<div class="ordline habline nowiz" data-habfor="${esc(p.id)}" hidden></div></div></details></li>`).join("");
  $("#bbList").hidden = !ps.length;
  drawHab();
  $("#bbList").querySelectorAll("li").forEach((li) => {
    const p = ps.find((x) => x.id === li.dataset.pid);
    li.querySelector("details").addEventListener("toggle", (e) => e.target.open ? bbOpen.add(p.id) : bbOpen.delete(p.id));
    li.querySelector("[data-bbon]").onchange = async (e) => {
      try { bbCfg = await api(`api/bambu/printers/${encodeURIComponent(p.id)}/on`, { method: "POST", body: { on: e.target.checked } }); } catch (err) { toast(tr(err.message)); }
      setTimeout(loadBambuCfg, 1500); drawBambuCfg(); setTimeout(refresh, 1500);
    };
    li.querySelector("[data-bbpic]").onclick = () => pickPrinterPic(p);
    const std = li.querySelector("[data-bbstd]");
    if (std) std.onclick = async () => { await api(`api/printer/${encodeURIComponent(p.id)}/image`, { method: "DELETE" }); await loadBambuCfg(); loadPrinter(); };
    li.querySelector("[data-bbedit]").onclick = () => { bbEdit = p.id; $("#bbOut").innerHTML = ""; drawBambuCfg(); fillBbForm(p); };
    li.querySelector("[data-bbdel]").onclick = async () => {
      if (!await askConfirm(L("Remove printer “{0}”? Spools in its AMS are marked to be put back.", p.name), { ok: L("Remove"), danger: true })) return;
      bbCfg = await api(`api/bambu/config?printer=${encodeURIComponent(p.id)}`, { method: "DELETE" });
      if (bbEdit === p.id) bbEdit = null;
      if (devOne) closeListDlg();
      drawBambuCfg(); refresh(); loadPrinter(); toast(L("Removed"));
    };
  });
  $("#bbForm").hidden = !bbEdit;
  $("#bbAddRow").hidden = !!bbEdit || !!devOne;
  $("#bbCancel").hidden = !all.length;
  $("#bbFormTitle").textContent = bbEdit === "new" ? (all.length ? L("Add another printer") : L("Set up printer")) : L("Edit printer");
}
// where the printer shows the three values. The menus differ: touch display (H2, X1, X2D, P2S …), the small display of
// the P1 and the one of the A1 (wiki.bambulab.com: find-sn, enable-lan-mode). The serial number tells the model.
const BB_FAM = { touch: "H2 · X1 · P2S", p1: "P1P · P1S", a1: "A1 · A1 mini" };
const bbFamOf = (sn) => { const s = String(sn || "").trim().slice(0, 3).toUpperCase(); return /^01[PS]$/.test(s) ? "p1" : /^(030|039|26A)$/.test(s) ? "a1" : /^(00M|00W|03W|094|31B|093|239|32X|331|20P|22E)$/.test(s) ? "touch" : ""; };
let bbFam = "";
// the ⓘ at the IP address, access code and serial number: first the model, then the way through its menu (data-bb: net or sn)
IHELP_FILL.bb = (b) => {
  const way = (...p) => p.map((x) => `<b>${x}</b>`).join(`<i aria-hidden="true">›</i>`), set = L("Settings"), k = b.dataset.bb;
  const hex = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.8 20 7.4v9.2l-8 4.6-8-4.6V7.4z"/><circle cx="12" cy="12" r="3.2"/></svg>`;
  const W = {
    touch: { net: way(hex, set, L("LAN Only")), sn: way(hex, set, L("Device and Serial Number")), note: L("Also for X2D, H3C and P3C. On an X1 with older firmware: {0} › “Network” and “General”.", hex) },
    p1: { net: way(hex, "WLAN"), sn: way(hex, L("Device")), note: k === "sn" ? L("With older firmware the serial number is at the very bottom of the settings.") : "" },
    a1: { net: way(set, L("LAN Only Mode")), sn: way(set, L("Device")), note: L("Scroll down in the settings. Also for the A2L.") } }[bbFam];
  return `<div class="bbwhere"><span class="bbwq">${L("Which printer do you have?")}</span>
    <div class="seg on-always" role="group">${Object.entries(BB_FAM).map(([f, v]) => `<button type="button" data-bbfam="${f}" class="${f === bbFam ? "on" : ""}" aria-pressed="${f === bbFam}">${v}</button>`).join("")}</div>
    ${W ? `<span class="bbwq bbon">${L("On the printer’s display:")}</span><div class="bbway">${W[k]}</div>${W.note ? `<p class="sub">${W.note}</p>` : ""}
      ${k === "net" ? `<p class="sub">${L("Only read the values there. The “LAN Only” switch can normally stay off: switched on, it disconnects the printer from Bambu Handy and the cloud.")}</p>` : ""}`
    : `<p class="sub">${L("Then you see here where its display shows the value.")}</p>`}</div>`;
};
document.addEventListener("click", (e) => {
  const b = e.target.closest("#ihelpPop [data-bbfam]"); if (!b || !ihelpAt) return;
  bbFam = b.dataset.bbfam; $("#ihelpPop .ihfill").innerHTML = IHELP_FILL.bb(ihelpAt); ihelpPlace();
});
$("#bbSerial").addEventListener("input", (e) => { bbFam = bbFamOf(e.target.value) || bbFam; });
function fillBbForm(p) {
  bbFam = bbFamOf(p?.serial);
  $("#bbName").value = p?.name || ""; $("#bbIp").value = p?.ip || ""; $("#bbSerial").value = p?.serial || ""; $("#bbCode").value = "";
  $("#bbCode").placeholder = L(p?.has_code ? "saved ✓ – enter a new one to change it" : "8 characters from the printer display");
}
// refresh the list when a printer's connection state changed (overview updates come often)
let bbSig = "";
function drawBambuInfo() {
  const sig = JSON.stringify((overview?.printers || []).map((p) => [p.id, p.status, p.detail]));
  if (sig === bbSig) return;
  bbSig = sig;
  if (view === "tools" || document.body.classList.contains("wizopen")) loadBambuCfg();
}
$("#bbAdd").onclick = () => { bbEdit = "new"; $("#bbOut").innerHTML = ""; fillBbForm(null); drawBambuCfg(); $("#bbName").focus(); };
$("#bbCancel").onclick = () => { bbEdit = null; drawBambuCfg(); };
$("#bbSave").onclick = async () => {
  const b = $("#bbSave"); b.disabled = true; b.textContent = L("Connecting …"); $("#bbOut").innerHTML = "";
  try {
    const r = await api("api/bambu/config", { method: "PUT", body: { id: bbEdit === "new" ? null : bbEdit, name: $("#bbName").value,
      ip: $("#bbIp").value, serial: $("#bbSerial").value, code: $("#bbCode").value } });
    $("#bbCode").value = ""; toast(L("Printer connected"));
    const s = r.summary || {}, j = s.job || {};
    $("#bbOut").innerHTML = `<p class="sub">✓ ${L("Connected. {0} AMS with {1} slots", s.ams_units || 0, s.trays || 0)}${s.nozzle ? ` · ${L("Nozzle")} ${esc(s.nozzle)}` : ""}${j.state ? ` · ${L("Status: {0}", esc(j.state))}` : ""}${j.name ? ` · ${esc(j.name)}` : ""}</p>`;
    bbEdit = null; bbCfg = { printers: r.printers }; drawBambuCfg(); setTimeout(loadBambuCfg, 2000); setTimeout(loadPrinter, 2500);
  } catch (e) { $("#bbOut").innerHTML = `<p class="sub"><b>${L("Not connected:")}</b> ${esc(e.message)}</p>`; }
  b.disabled = false; b.textContent = L("Test connection and save");
};
fillBbForm(null);
loadBambuCfg();

