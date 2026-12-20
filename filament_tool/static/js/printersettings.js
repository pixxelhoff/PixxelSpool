// Options of the printers: advanced control, archive, virtual printer, button at the printer
// advanced control: switched on only after the user knows what LAN-only mode costs
// advanced control and remote access only with an app password (server: password_needed): the way to set one
async function needPassword(text) {
  if (wiz.open) {     // the password step comes right before: back there
    if (await ask(text, { title: L("App password needed"), ok: L("Back to the password") })) { const k = WIZ.findIndex((x) => x.borrow === "#authtool"); if (k >= 0) { wiz.dir = -1; wiz.i = k; drawWizard(); } }
    return;
  }
  if (await ask(text, { title: L("App password needed"), ok: L("Set password") })) openOpt("authtool");
}
$("#lanctl").onchange = async () => {
  const on = $("#lanctl").checked;
  if (on && authSt?.needed && !authSt.enabled) {
    $("#lanctl").checked = false;
    return needPassword(L("With advanced control PixxelSpool can heat, move and stop your printers. So it is only available with an app password: otherwise anyone in your network could do that too.")
      + (hostKind() === "haapp" ? " " + L("In the Home Assistant app you can instead switch off direct access in the app's configuration: then only Home Assistant's sidebar opens PixxelSpool.") : ""));
  }
  if (on && !await askConfirm(`${esc(L("Advanced control needs LAN-only mode and developer mode on the printer."))}</p>
    ${advCostsHtml()}
    <p>${advPathLines()}</p>
    <p class="liab">${esc(L("PixxelSpool then sends commands straight to your printer: temperatures, fans, axes, loading and unloading. Bambu does not officially support this. Use at your own risk; we accept no liability for damage to the printer, accessories or prints."))}`,
    { html: true, cls: "lanask", title: L("Turn on advanced control?"), ok: L("Turn on") })) { $("#lanctl").checked = false; return; }
  await saveSettings({ lan_control: on }); await loadPrinter(); drawHab(); drawQueue();
};
// advanced control on: each printer with what it allows, read from its own status (nothing is sent)
function drawLanPrinters() {
  const box = $("#lanprn"); if (!box) return;
  const ps = printerData?.printers || [];
  box.hidden = SET().lan_control !== true || !ps.length;
  if (box.hidden) return;
  const st = (p) => !p.connected ? ["off", L("Not connected")] : p.locked ? ["warn", L("Developer mode off")] : ["ok", L("Can be controlled")];
  box.innerHTML = ps.map((p) => { const [k, t] = st(p); return `<div class="optrow"><span>${esc(p.printer_name || p.model || p.id)}${k === "warn" ? `<small class="ohint">${esc(L("To control it, on the printer: {0}, then developer mode.", advPath(p.model)))}</small>` : ""}</span><span class="lanst ${k}">${esc(t)}</span></div>`; }).join("");
}
$("#exthide").onchange = async () => { await saveSettings({ show_ext: !$("#exthide").checked }); drawAms(); drawPrinter(); };
$("#jobdoneh").onchange = async () => { await saveSettings({ job_done_h: +$("#jobdoneh").value }); };
$("#arcon").onchange = async () => { await saveSettings({ archive: $("#arcon").checked }); };
$("#arcgb").onchange = async () => {
  // ARC-1: less room deletes the files printed longest ago right away: say which, and only after a yes
  const gb = +$("#arcgb").value, was = +(SET().archive_gb ?? 5);
  if (gb < was) {
    // the server says which (only as many as needed, the ones printed longest ago first; 3D previews counted along)
    let d = null; try { d = await api(`api/archive?fit=${gb}`); } catch (e) {}
    const gone = d?.gone || [];
    if (gone.length) {
      const names = gone.map((f) => `<li><span>${esc(fileStem(f.name || ""))}</span><span class="sub">${esc(fmtSize(f.size || 0))}</span></li>`).join("");
      if (!await askConfirm(`<p>${esc(Lp(gone.length, "This deletes {0} file for good ({1}), the one printed longest ago:", "This deletes {0} files for good ({1}), the ones printed longest ago:", fmtSize(gone.reduce((n, f) => n + (f.size || 0), 0))))}</p><ul class="arcgone">${names}</ul>`,
        { title: L("Less room for print files?"), ok: L("Delete"), danger: true, block: true })) { $("#arcgb").value = String(was); return; }
    }
  }
  await saveSettings({ archive_gb: gb }); setTimeout(loadArchive, 1500);
};
$("#arcbak").onchange = async () => { await saveSettings({ archive_backup: $("#arcbak").checked }); };
// ------------------------------------------------------------ virtual printer (prototype): Bambu Studio sends to PixxelSpool
let vpData = null;
async function loadVp() {
  try { vpData = await api("api/vprinter"); } catch { return; }
  drawVp();
}
let vpOs = /Win/.test(navigator.platform || navigator.userAgent) ? "win" : "mac";
function drawVp() {
  const d = vpData; if (!d) return;
  $("#vpon").checked = d.on;
  const port = /^port:(\d+)$/.exec(d.error || "")?.[1];
  const refused = d.on && d.refused && !d.clients;
  // the compact row in Options › Virtual printer: on/off, what it does now, the details in a window
  const st = $("#vpstate");
  st.textContent = !d.on ? L("Send from Bambu Studio straight into the print queue.")
    : port ? L("Port {0} is used by another app", port) : d.error ? L("Not running: {0}", d.error)
    : refused ? L("Bambu Studio does not trust it: add the certificate again")
    : d.running ? (d.clients ? L("Running · Bambu Studio is connected") : L("Running · waiting for Bambu Studio")) : L("Starting …");
  st.classList.toggle("warn", !!(d.on && (port || d.error || refused)));
  const box = $("#vpinfo");
  if (!box) return;
  const state = !d.on ? "" : port ? `<p class="warn">${esc(L("Port {0} is used by another app, e.g. the Mosquitto broker in Home Assistant. Bambu Studio only uses this port: turn it off there (in Mosquitto: Settings → Network, empty the field {0}), then switch this on again.", port))}</p>`
    : d.error ? `<p class="warn">${esc(L("Not running: {0}", d.error))}</p>`
    : `<p class="sub">${esc(d.running ? (d.clients ? L("Running · Bambu Studio is connected") : L("Running · waiting for Bambu Studio")) : L("Starting …"))}</p>`;
  const last = d.last ? `<p class="sub">${esc(L("Last received: {0}", d.last.name))} · ${esc(d.last.at)}</p>` : "";
  const refusedP = refused ? `<p class="warn">${esc(L("Bambu Studio does not trust the virtual printer. Add the certificate again (see below): an update of Bambu Studio removes it."))}</p>` : "";
  const devs = d.devices || [];
  const many = devs.length > 1;
  // every value a button: a click copies it (to paste it into Bambu Studio)
  const cp = (v) => `<button type="button" class="vpcp" data-copy="${esc(v)}" title="${esc(L("Copy"))}" translate="no">${esc(v)}<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/></svg></button>`;
  const dl = `<dl class="vpdl"><dt>${esc(L("IP address"))}</dt><dd>${cp(d.ip)}</dd>
    <dt>${esc(L("Access code"))}</dt><dd>${cp(d.code)}</dd>
    ${devs.map((x) => many ? `<dt>${esc(x.model)}</dt><dd>${cp(x.name)}${cp(x.serial)}</dd>` : `<dt>${esc(L("Serial number"))}</dt><dd>${cp(x.serial)}</dd>`).join("")}</dl>
    ${many ? `<p class="sub">${esc(L("One virtual printer per model of your printers: Bambu Studio only sends a file to a printer of the model it was sliced for. Add each one you need."))}</p>` : ""}`;
  const mac = vpOs === "mac";
  const steps = mac ? [
    L("Quit Bambu Studio."),
    L("In the Finder, open Programs, right-click Bambu Studio › Show Package Contents, then Contents › Resources › cert."),
    L("Drag the file printer.cer from there onto the field below. PixxelSpool keeps the original and gives you a new printer.cer (in Downloads)."),
    L("Drag the new printer.cer into the folder cert and choose Replace. The Mac asks for your password or for permission to change the app: allow it."),
  ] : [
    L("Quit Bambu Studio (also in the notification area next to the clock)."),
    L("In Explorer, open the folder C:\\Program Files\\Bambu Studio\\resources\\cert."),
    L("Drag the file printer.cer from there onto the field below. PixxelSpool keeps the original and gives you a new printer.cer (in Downloads)."),
    L("Copy the new printer.cer into the folder cert and choose Replace. Windows asks for administrator permission: allow it."),
  ];
  const drop = `<label class="vpcer" id="vpcer"><input type="file" accept=".cer,.pem,.crt" hidden>${esc(L("Drop printer.cer here or choose it"))}</label>
    ${INGRESS && d.port ? `<p class="sub">${esc(L("No download inside Home Assistant? Open PixxelSpool in the browser and do it there:"))} <a href="http://${esc(d.ip)}:${esc(String(d.port))}/#vprinter" target="_blank" rel="noopener" translate="no">${esc(d.ip)}:${esc(String(d.port))}</a></p>` : ""}`;
  const orig = d.original ? `<p class="sub vporig">${esc(L("Original printer.cer kept ({0}). To undo everything, put it back into the folder cert:", d.original.at))} <a class="linkbtn" href="api/vprinter/original" download="printer.cer">${esc(L("Download original"))}</a></p>`
    : `<p class="sub vporig">${esc(L("PixxelSpool keeps the original file when you drop it here. Make a copy of it yourself too, e.g. on the desktop."))}</p>`;
  const html = `<div class="vpwarn"><b>${esc(L("One-time setup"))}</b>
      <p>${esc(L("So that Bambu Studio sees PixxelSpool as a printer, you replace one certificate file in Bambu Studio once. PixxelSpool keeps the original. After an update of Bambu Studio this step is needed again; PixxelSpool tells you when. Bambu Lab does not officially support this."))}</p>
      <p>${esc(L("It also works without any setup: slice in Bambu Studio, export the file (File › Export › Export plate sliced file) and load it in Check 3MF. From there it goes into the queue as well."))} <a href="#" data-vptmf>${esc(L("Open Check 3MF"))}</a></p></div>
    <div class="optcard">
      <div class="optrow"><span>${esc(L("Receive prints from Bambu Studio"))}<small class="ohint">${esc(L("PixxelSpool shows up as a printer. What you send to it goes into the print queue instead of being printed."))}</small></span><label class="tgl"><input type="checkbox" role="switch" data-vpon${d.on ? " checked" : ""} aria-label="${esc(L("Receive prints from Bambu Studio"))}"><span class="tglui" aria-hidden="true"></span></label></div>
      <div class="optrow"><span>${esc(L("Name in Bambu Studio"))}</span><input type="text" id="vpname" maxlength="32" autocomplete="off" placeholder="${esc(d.name)}"></div>
      ${d.on ? `<div class="vpstat">${state}${refusedP}${dl}${last}</div>` : ""}
    </div>
    <h4>${esc(L("Set up Bambu Studio"))}</h4>
    <div class="seg on-always vpos"><button type="button" data-vpos="mac"${mac ? ' class="on"' : ""}>macOS</button><button type="button" data-vpos="win"${mac ? "" : ' class="on"'}>Windows</button></div>
    <ol class="vpsteps">${steps.map((t, i) => `<li>${esc(t)}${i === 2 ? drop + orig : ""}</li>`).join("")}
      <li>${esc(many ? L("Start Bambu Studio. The virtual printers show up in the device list; connect each with the access code above. If one does not show up: add it with the IP address.") : L("Start Bambu Studio. The virtual printer shows up in the device list; connect with the access code above. If it does not show up: add it with the IP address."))}</li>
      <li>${esc(L("Slice for your printer and send or print to the virtual printer of the same model: the file lands in the print queue."))}</li></ol>
    <p class="sub">${esc(L("An update of Bambu Studio puts the old file back: then do steps 1 to 4 again. PixxelSpool tells you when that is needed."))}</p>
    <p><a class="linkbtn" href="api/vprinter/ca.pem" download>${esc(L("Only the certificate (to add it yourself)"))}</a></p>
    ${d.events?.length ? `<details class="tmfinfo"><summary>${esc(L("What happened"))}</summary><pre class="vplog" translate="no">${esc(d.events.join("\n"))}</pre></details>` : ""}`;
  const keepOpen = box.querySelector("details")?.open, nameFocus = document.activeElement?.id === "vpname";
  // while the name is being typed the box is not built again (that would take the focus and the text): it catches up on blur
  if (nameFocus) { box._late = true; return; }
  box._late = false;
  if (box._h !== html) { box._h = html; box.innerHTML = html; if (keepOpen) box.querySelector("details")?.setAttribute("open", ""); }
  const nm = $("#vpname"); if (nm && !nameFocus) nm.value = d.name_own ? d.name : "";
}
function openVp() {
  openListDlg("vptool");
  loadVp();
}
// printer.cer of the slicer + our CA, put together in the browser (the slicer's file is not sent anywhere)
async function vpCombine(f) {
  try {
    if (!f || f.size > 1048576) throw new Error(L("This is not Bambu Studio's printer.cer."));
    const own = (await f.text()).replace(/\r\n/g, "\n");
    if (!/-----BEGIN CERTIFICATE-----/.test(own)) throw new Error(L("This is not Bambu Studio's printer.cer."));
    // only a real certificate goes into the file (not an error page or the login of a proxy)
    const res = await fetch("api/vprinter/ca.pem").catch(() => null);
    const ca = res?.ok ? ((await res.text()).match(/-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/) || [])[0] : null;
    if (!ca) throw new Error(L("The certificate of PixxelSpool could not be loaded. Nothing was changed: try again."));
    const blocks = own.match(/-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/g) || [];
    const norm = (b) => b.replace(/\s+/g, "");
    if (blocks.some((b) => norm(b) === norm(ca))) return toast(L("The certificate is already in this file."), null, 6000);
    await api("api/vprinter/original", { method: "PUT", body: { text: own } }).then((d) => { vpData = d; drawVp(); }).catch(() => {});
    const out = own.replace(/\s*$/, "\n") + ca + "\n";
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([out], { type: "application/x-x509-ca-cert" }));
    a.download = "printer.cer"; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    toast(L("Downloaded: printer.cer – now replace the old file with it"), null, 8000);
  } catch (e) { toast(e.message, null, 6000); }
}
$("#vpinfo").addEventListener("change", (e) => { if (e.target.closest("#vpcer")) { vpCombine(e.target.files[0]); e.target.value = ""; } });
$("#vpinfo").addEventListener("dragover", (e) => { const z = e.target.closest("#vpcer"); if (z) { e.preventDefault(); z.classList.add("over"); } });
$("#vpinfo").addEventListener("dragleave", (e) => e.target.closest("#vpcer")?.classList.remove("over"));
$("#vpinfo").addEventListener("drop", (e) => { const z = e.target.closest("#vpcer"); if (!z) return; e.preventDefault(); z.classList.remove("over"); vpCombine(e.dataTransfer.files[0]); });
// ------------------------------------------------------------ next-print button (habuttons.py): in the window of each printer
let habData = null, habPoll = null;
async function loadHab() {
  try { habData = await api("api/habuttons"); } catch { return; }
  drawHab();
}
function drawHab() {
  const d = habData, rows = document.querySelectorAll("#bbList [data-habfor]");
  rows.forEach((row) => {
    row.hidden = !d || SET().ha_on === false;
    if (row.hidden) return;
    const pid = row.dataset.habfor, b = d.buttons.find((x) => x.printer === pid), learning = d.learning.includes(pid);
    const what = learning ? `<b class="hablearn">${esc(L("Press the button now …"))}</b>`
      : b ? esc(b.name ? `${b.name} · ${b.label}` : b.label)
      : esc(L("A wireless button from Home Assistant starts the next print of the queue on this printer."));
    // the print starts without anyone looking at the plate: an orange line, the liability in its ⓘ
    const wt = L("Only press it when the build plate is empty."), wi = wt.lastIndexOf(" ") + 1;
    const warn = `<small class="ohint habwarn">${esc(wt.slice(0, wi))}<span class="nowrap ihn">${esc(wt.slice(wi))}<button type="button" class="ihelp" data-ihelp="${esc(L("PixxelSpool cannot see the build plate: the print starts right away. If something is still on it, the nozzle can run into it and damage the printer, the plate or the print. Use at your own risk; we accept no liability for damage to the printer, accessories or prints."))}" aria-label="${esc(L("More"))}">ⓘ</button></span></small>`;
    const err = b && !d.connected && d.error ? `<small class="ohint warn">${esc(L("No connection to Home Assistant: {0}", d.error))}</small>` : "";
    // starting a print needs the advanced control (and the printer in LAN-only mode with developer mode): say so, keep it usable
    const locked = SET().lan_control === true && (printerData?.printers || []).find((x) => x.id === pid)?.locked;
    const adv = advPwMissing() ? `<small class="ohint habadv">${esc(L("Starts prints only with an app password."))} <a href="#" data-pwset>${esc(L("Set password"))}</a></small>`
      : lanCtl(pid) ? "" : `<small class="ohint habadv">${esc(locked ? L("Starts prints only once this printer is in LAN-only mode with developer mode.")
      : L("Starts prints only with the advanced control. It is off for now."))} <a href="#" data-advguide="${esc(pid)}">${esc(L("How to turn it on"))}</a></small>`;
    // the button comes from Home Assistant: without a connection there is nothing to teach yet, the way there instead
    const noHa = !b && !learning && haCfg && !haCfg.managed && !(haCfg.url && haCfg.has_token);
    const act = noHa ? `<button class="small" data-hago>${esc(L("Connect Home Assistant"))}</button>`
      : learning ? `<button class="small" data-habstop>${esc(L("Cancel"))}</button>`
      : `<button class="small" data-hablearn="${esc(pid)}">${esc(b ? L("Teach another") : L("Teach a button"))}</button>`
        + (b ? `<button class="small ghost" data-habdel="${esc(pid)}">${esc(L("Remove"))}</button>` : "");
    const html = `<span><span class="habtitle">${esc(L("Next-print button"))}</span><small class="ohint">${what}${noHa ? " " + esc(L("Connect Home Assistant first to teach one.")) : ""}</small>${warn}${adv}${err}</span><div class="habact">${act}</div>`;
    if (row._h !== html) { row._h = html; row.innerHTML = html; }
  });
  clearTimeout(habPoll);
  if (d?.learning.length) habPoll = setTimeout(async () => {
    const had = d.learning[0];
    try { habData = await api("api/habuttons"); } catch { return; }
    if (!habData.learning.length && habData.buttons.some((x) => x.printer === had)) toast(L("Button taught"));
    else if (!habData.learning.length) toast(L("No button pressed"));
    drawHab();
  }, 1500);
}
$("#bbList").addEventListener("click", async (ev) => {
  const t = ev.target.closest("[data-habfor] button"); if (!t) return;
  if ("hago" in t.dataset) return openOpt("hatool");
  try {
    if (t.dataset.hablearn) habData = await api("api/habuttons/learn", { method: "POST", body: { printer: t.dataset.hablearn } });
    else if ("habstop" in t.dataset) habData = await api("api/habuttons/stop", { method: "POST", body: {} });
    else if (t.dataset.habdel) habData = await api("api/habuttons/" + encodeURIComponent(t.dataset.habdel), { method: "DELETE" });
    drawHab();
  } catch (e) { toast(e.message); }
});
async function saveVp(body) {
  try { vpData = await api("api/vprinter", { method: "PUT", body }); drawVp(); }
  catch (e) { toast(e.message); }
}
$("#vpon").onchange = () => saveVp({ on: $("#vpon").checked });
$("#vpsetup").onclick = openVp;
$("#vpinfo").addEventListener("change", (e) => {
  if (e.target.matches("[data-vpon]")) saveVp({ on: e.target.checked });
  else if (e.target.id === "vpname") saveVp({ name: e.target.value });
});
$("#vpinfo").addEventListener("focusout", (e) => { if (e.target.id === "vpname" && $("#vpinfo")._late) setTimeout(drawVp); });   // what came in while typing
$("#vpinfo").addEventListener("click", (e) => {
  const c = e.target.closest("[data-copy]");
  if (c) { copyText(c.dataset.copy); return; }
  const os = e.target.closest("[data-vpos]");
  if (os) { vpOs = os.dataset.vpos; drawVp(); return; }
  if (e.target.closest("[data-vptmf]")) { e.preventDefault(); closeListDlg(); showView("print"); openListDlg("tmf"); }
});
document.querySelectorAll("[data-amsview]").forEach((b) => (b.onclick = async () => { await saveSettings({ ams_view: b.dataset.amsview }); drawAms(); }));
$("#fitwarn").onchange = async () => { await saveSettings({ fit_warn: $("#fitwarn").checked }); };
$("#askempty").onchange = async () => { await saveSettings({ ask_empty: $("#askempty").checked }); };
$("#spacewarn").onchange = async () => { await saveSettings({ space_warn: $("#spacewarn").checked }); };
$("#invauto").onchange = async () => { await saveSettings({ invoice_auto: $("#invauto").checked }); };
$("#invremind").onchange = async () => { await saveSettings({ invoice_remind: $("#invremind").checked }); };
$("#budgetIn").onchange = async () => {
  const v = plainNum($("#budgetIn").value);
  if (v && !(+v >= 0)) { toast(L("Enter an amount")); return; }
  await saveSettings({ budget: +v || 0 }); loadOrders();
};
$("#calmset").onchange = () => { setPref("calm", $("#calmset").checked ? "1" : "0"); applyCalm(); };
$("#knobglass").onchange = () => { setPref("knobGlass", $("#knobglass").checked ? "1" : "0"); applyCalm(); };
$("#hlpulse").onchange = () => { setPref("hlPulse", $("#hlpulse").checked ? "1" : "0"); applyCalm(); };
$("#hldim").onchange = () => { setPref("hlDim", $("#hldim").checked ? "1" : "0"); applyCalm(); };
$("#v3ddetail").onchange = () => setPref("v3dDetail", $("#v3ddetail").value);
$("#showreach").onchange = async () => { await saveSettings({ show_reach: $("#showreach").checked }); if (panel) render(); drawInsights(); };
$("#showdisc").onchange = async () => { await saveSettings({ show_discontinued: $("#showdisc").checked }); drawCatalog(); };
