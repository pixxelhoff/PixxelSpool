// Guide for the advanced control
// ------------------------------------------------------------ advanced control: wizard step, guide, card (WZ)
// what the printer settings are called and where they are: Bambu Lab wiki, "How to enable Developer Mode" and
// "How to enable LAN Mode" (wiki.bambulab.com/en/knowledge-sharing/…); what LAN-only mode and developer mode cost:
// the same pages and "Third-party Integration with Bambu Lab Products" (wiki.bambulab.com/en/software/third-party-integration)
const ADV_WHY = ["Turn on advanced control in the options first", "The printer allows this only in LAN-only mode with developer mode"];
const advBlocked = (x) => ADV_WHY.includes(x?.why) || advPwWhy(x?.why);      // only advanced control (or its password) is missing: the printer can be chosen
const ADV_WIKI = "https://wiki.bambulab.com/en/knowledge-sharing/enable-developer-mode";
const ADV_ICO = '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>';
// the wiki's groups: A series, P series (P1P/P1S), and "H2 series/P2S" with the X series (same screens); others: the wiki
const advGroup = (m) => {
  m = String(m || "").replace(/^Bambu Lab\s*/i, "").trim();
  return !m ? "" : /^A1( mini)?$/i.test(m) ? "a" : /^P1[PS]$/i.test(m) ? "p1" : /^(X1( Carbon|C|E)?|H2[DSC]( Pro)?|P2S)$/i.test(m) ? "hx" : "other";
};
// a printer as PixxelSpool knows it (id, or a printer / plan entry of the print archive)
function advPrinter(x) {
  const ps = printerData?.printers || [], id = typeof x === "string" ? x : x?.id, p = id ? ps.find((q) => q.id === id) : null;
  if (p) return { id: p.id, name: p.printer_name || p.model || p.id, model: p.model || "", locked: !!p.locked, connected: !!p.connected };
  return x && typeof x === "object" ? { id: x.id, name: x.name || x.model || "", model: x.model || "", locked: x.why === ADV_WHY[1] } : null;
}
// only what advanced control really unlocks (lanCtl / _ctl_printer): the light and everything else work without it
const advGains = () => [L("Print files from the print archive again"), L("Pause, resume or cancel a print and change its speed"),
  L("Set temperatures and fans, move the axes and extrude"), L("AMS: load and unload, read a slot again, tell the printer which spool is in it, start and stop drying")];
const advCosts = () => [
  [L("LAN-only mode"), L("The Bambu Handy app no longer works with this printer, prints can't be started from outside your home network and Bambu Lab's print history is not available. In Bambu Studio you add the printer again with its IP address and access code.")],
  [L("Developer mode"), L("The printer no longer connects to Bambu Cloud. Bambu Lab's authorization check is off: every program in your home network that knows the printer's access code can control it.")],
  [L("At your own risk"), L("The printer shows a risk notice you have to accept. Bambu Lab means this mode for advanced users who take care of the printer's security themselves.")]];
// the same list wherever advanced control is explained: setup assistant, the guide and the question when switching it on
const advCostsHtml = () => `<h4 class="advh">${esc(L("What it costs"))}</h4>
    <ul class="wizpoints advcost">${advCosts().map(([b, t]) => `<li><b>${esc(b)}</b><span>${esc(t)}</span></li>`).join("")}</ul>
    <p class="sub advback">${esc(L("You can go back at any time: turn off developer mode and LAN-only mode on the printer, and Bambu Handy and the cloud work as before."))}</p>`;
const advWiki = () => `<p class="sub advsrc">${esc(L("Source:"))} <a href="${ADV_WIKI}" target="_blank" rel="noopener">Bambu Lab Wiki</a></p>`;
function advWizBody() {
  const on = SET().lan_control === true, ok = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  return `<h4 class="advh">${esc(L("What PixxelSpool can do with it"))}</h4>
    <ul class="wizpoints advgain">${advGains().map((t) => `<li>${ok}<span>${esc(t)}</span></li>`).join("")}</ul>
    ${advCostsHtml()}
    ${advWiki()}
    ${on ? `<p class="advon">${ok}${esc(L("Advanced control is on."))}</p>` : ""}
    <div class="actions advact"><button type="button" data-advguide>${esc(L("Show me how"))}</button></div>`;
}
// where LAN-only mode is on the printer (wiki, see above), for the risk question behind the option and its printer list
const advPath = (m) => ({ a: "Settings › LAN Only Mode", p1: "Settings › WLAN › LAN Only Mode", hx: "Settings › LAN Only" })[advGroup(m)] || L("Settings › LAN Only (on some models under WLAN)");
function advPathLines() {
  const ps = printerData?.printers || [], by = new Map();
  ps.forEach((p) => { const k = advPath(p.model); by.set(k, [...(by.get(k) || []), p.model || p.printer_name || p.id]); });
  if (by.size < 2) return esc(L("On the printer: {0}, then developer mode.", [...by.keys()][0] || advPath("")));
  const sep = ", ";
  return [...by].map(([k, ms]) => esc(L("{0}: {1}, then developer mode.", [...new Set(ms)].join(sep), k))).join("<br>");
}
// the guide: per printer model where LAN-only mode and developer mode are on the printer, then the option here
const ADV_STEPS = {
  a: () => [L("On the printer screen tap Settings and scroll to “LAN Only Mode” (page 3)."), L("Turn on “LAN Only Mode”. The switch turns green."),
    L("Turn on “Developer Mode”, read the notice, tick the confirmation and tap “Enable”.")],
  p1: () => [L("On the printer open Settings › WLAN."), L("Select “LAN Only Mode” and confirm with “Yes”. It then shows ON."),
    L("Scroll down to “Developer Mode”, select it and read the notice to the end, then select “Enable”. It then shows ON.")],
  hx: () => [L("On the printer screen open Settings on the left, then Settings › “LAN Only”."), L("Turn on LAN Only mode. Whether you also turn on LAN mode liveview is up to you."),
    L("Turn on “Developer Mode”, read the notice and risk warning, tick the confirmation and tap “Enable Developer Mode”. The switch turns green.")],
  other: () => [L("On the printer open the settings and look for “LAN Only” (on some models under WLAN)."), L("Turn on LAN Only mode, then “Developer Mode”, and accept the notice.")],
};
const ADV_MODELS = [["a", "A1 / A1 mini"], ["p1", "P1P / P1S"], ["hx", "X1 / H2 / P2S"], ["other", ""]];
async function showAdvancedGuide(printer) {
  const ps = printerData?.printers || [];
  const p = advPrinter(printer) || (ps.length === 1 ? advPrinter(ps[0].id) : null);
  const st = { g: advGroup(p?.model) || (!p && ps.length ? advGroup(ps[0].model) : "") || "", go: false };
  const inWiz = () => { try { return wiz.open; } catch (e) { return false; } };
  const steps = () => {
    const on = SET().lan_control === true, n = (i, t) => `<li><span class="bhn">${i}</span><div><p>${t}</p></div></li>`;
    const prn = st.g ? (ADV_STEPS[st.g] || ADV_STEPS.other)() : [];
    const studio = L("Bambu Studio: connect the printer again with its access code (Device › printer list). The printer shows the code where you turned on LAN Only mode.");
    const opt = on ? `<p class="advon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>${esc(L("Advanced control is on."))}</p>${p?.locked ? `<p class="sub">${esc(L("{0} still refuses commands: check developer mode on the printer.", p.name))}</p>` : ""}`
      : `<p>${esc(L("Options › Advanced control: turn it on and confirm."))}</p><div class="actions"><button type="button" class="primary" data-advopt>${esc(inWiz() ? L("Turn on advanced control") : L("Open this option"))}</button></div>`;
    return !st.g ? `<p class="sub">${esc(L("Choose your printer model first."))}</p>` : `<h4>${esc(L("On the printer"))}</h4>
      <ol class="phsteps">${prn.map((t, i) => n(i + 1, esc(t))).join("")}${st.g === "other" ? `<li class="advwiki"><span class="bhn">i</span><div><p>${esc(L("The exact steps for each model are in Bambu Lab's guide:"))} <a href="${ADV_WIKI}" target="_blank" rel="noopener">Bambu Lab Wiki</a></p></div></li>` : ""}${n(prn.length + 1, esc(studio))}</ol>
      <h4>${esc(L("In PixxelSpool"))}</h4><ol class="phsteps"><li><span class="bhn">${prn.length + 2}</span><div>${opt}</div></li></ol>`;
  };
  const pick = `<label class="optrow advmodel"><span>${esc(p ? p.name : L("Printer model"))}</span><select data-advm aria-label="${esc(L("Printer model"))}">
    ${st.g ? "" : `<option value="">${esc(L("Choose"))}</option>`}${ADV_MODELS.map(([k, t]) => `<option value="${k}"${k === st.g ? " selected" : ""}>${esc(t || L("Other model"))}</option>`).join("")}</select></label>`;
  const pr = ask(`<div class="advguide"><p class="sub">${esc(L("Advanced control needs LAN-only mode and developer mode on the printer."))}</p>
    <div class="advcols"><div class="advcolcost">${advCostsHtml()}</div><div class="advcolsteps">${pick}<div data-advsteps>${steps()}</div>${advWiki()}</div></div></div>`,
    { block: true, title: L("Turn on advanced control"), cls: "advguidedlg", ok: L("Close"), noCancel: true });
  const dlg = [...document.querySelectorAll(".advguidedlg")].pop();
  dlg.querySelector("[data-advm]").onchange = (e) => { st.g = e.target.value; dlg.querySelector("[data-advsteps]").innerHTML = steps(); };
  dlg.addEventListener("click", (e) => { if (e.target.closest("[data-advopt]")) { st.go = true; dlg.querySelector("[data-dok]").click(); } });
  await pr;
  if (!st.go) return;
  if (inWiz()) {      // the switch itself, with its question about the risks (#lanctl)
    $("#lanctl").checked = true; await $("#lanctl").onchange();
    if ($("#wizadv")) $("#wizadv").innerHTML = advWizBody();
    wizSync(); return;
  }
  // from a dialog (print archive): close it, then the option, highlighted
  document.querySelectorAll(".dlgwrap [data-dc]").forEach((b) => b.click());
  if (typeof closePrintSheet === "function") closePrintSheet();
  openOpt("lanctl");
  const row = $("#lanctl").closest(".optrow");
  row.scrollIntoView({ block: "center" }); row.classList.remove("advflash"); void row.offsetWidth; row.classList.add("advflash");
}
// the print archive's file dialog when the chosen printer has no advanced control: a calm card instead of "Start print"
// (called by the dialog for the chosen printer that cannot print; ctx: {sha, plan, dlg, okBtn}, not needed here)
function advancedMissingCard(printer, ctx = {}) {
  const why = printer && typeof printer === "object" && "why" in printer ? printer.why : null;
  if (advPwWhy(why)) return `<div class="advcard" role="note"><span class="advico" aria-hidden="true"><svg viewBox="0 0 24 24">${WIZICON.lock}</svg></span><div>
    <b>${esc(L("Printing needs an app password"))}</b>
    <p class="sub">${esc(tr(why))}</p>
    <button type="button" class="small" data-pwset>${esc(L("Set password"))}</button></div></div>`;
  const p = advPrinter(printer), off = !!p && (why != null ? ADV_WHY.includes(why) : !lanCtl(p.id));
  if (!off) return "";      // "Start print" is hidden while the card shows (style.css: :has(.advcard))
  const locked = SET().lan_control === true || why === ADV_WHY[1];
  return `<div class="advcard" role="note"><span class="advico" aria-hidden="true"><svg viewBox="0 0 24 24">${ADV_ICO}</svg></span><div>
    <b>${esc(L("Printing again needs the advanced control"))}</b>
    <p class="sub">${esc(locked ? L("{0} is not in LAN-only mode with developer mode yet.", p.name) : L("With it PixxelSpool sends the file to {0} and starts the print. It is off for now.", p.name))}</p>
    <button type="button" class="small" data-advguide="${esc(p.id || "")}">${esc(L("How to turn it on"))}</button></div></div>`;
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-advguide]"); if (!b) return;
  e.preventDefault(); showAdvancedGuide(b.dataset.advguide || undefined);
});
// the advanced control is on, but the server refuses it without an app password (main._adv_pw_error)
function advPwWhy(why) {
  return why === "Advanced control needs an app password: set one in Options › System first."
    || why === "Advanced control needs an app password, or direct access switched off in the app's configuration in Home Assistant.";
}
function advPwMissing() { return SET().lan_control === true && !!authSt?.needed && !authSt.enabled; }
// "Set password": out of a dialog (print archive) or a card, to Options › System › Password
document.addEventListener("click", (e) => {
  if (!e.target.closest("[data-pwset]")) return;
  e.preventDefault();
  document.querySelectorAll(".dlgwrap [data-dc]").forEach((b) => b.click());
  if (typeof closePrintSheet === "function") closePrintSheet();
  if (listDlg) closeListDlg(true);
  openOpt("authtool");
});
// the print archive is off (queue, Check 3MF): to its switch in Options › Print archive
document.addEventListener("click", (e) => {
  if (!e.target.closest("[data-arcopt]")) return;
  e.preventDefault();
  document.querySelectorAll(".dlgwrap [data-dc]").forEach((b) => b.click());
  if (listDlg) closeListDlg(true);
  openOpt("arcon");
  const row = $("#arcon").closest(".optrow");
  row.scrollIntoView({ block: "center" }); row.classList.remove("advflash"); void row.offsetWidth; row.classList.add("advflash");
});
