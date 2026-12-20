// Push messages, network backup
// ------------------------------------------------------------ push notifications
let pushSt = null, pushHa = null, pushMine = null;   // pushMine: this device's subscription endpoint or null
const PUSH_KINDS = [["print", "Print finished, cancelled, paused"], ["printer", "Printer errors"], ["job", "Not enough filament for the print"],
  ["stock", "Spool almost empty"], ["newspool", "New Bambu Lab spool in the AMS"], ["removed", "Spool taken out of the AMS (with its storage slot)"], ["climate", "Humidity in storage or AMS"], ["dry", "Spools to dry"], ["minstock", "Color below the minimum stock"], ["invoice", "Invoice of an order still missing"], ["budget", "Monthly budget"], ["parts", "Spare parts"], ["room", "Room air too bad"], ["reader", "Reader battery low"], ["backup", "Network backup failed"], ["update", "New version"]];
// the same in groups, as the options show them
const PUSH_GROUPS = [["Prints", ["print", "printer", "job"]], ["Filament", ["stock", "minstock", "newspool", "removed", "dry"]], ["Orders", ["invoice", "budget", "parts"]], ["Humidity and room air", ["climate", "room"]], ["PixxelSpool", ["reader", "backup", "update"]]];
const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const isStandalone = () => window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
// Options › Alerts: the last messages of the printers, each one can be switched off (notices.messages). The list has a
// window of its own, the options only say how many are switched off
let msgItems = null, msgDlg = null;
async function loadMsgs() { try { drawMsgs((await api("api/printer/messages")).items); } catch (e) { /* offline */ } }
function msgRows(items) {
  const row = (m) => {
    const t = m.text || L("Message {0} without a description", m.code), sub = [m.printer, ago(m.last), m.week ? L("{0} times in 7 days", m.week) : L("not in the last 7 days")].filter(Boolean).join(" · ");
    return `<div class="optrow msgrow${m.off ? " off" : ""}"><span><span class="msgt" title="${esc(t)}">${esc(t)}</span><small class="ohint">${esc(sub)}</small></span><label class="tgl"><input type="checkbox" role="switch" data-msg="${esc(m.ecode)}"${m.off ? "" : " checked"} aria-label="${esc(t)}"><span class="tglui" aria-hidden="true"></span></label></div>`;
  };
  // the ones switched off stay below for good, so each can be switched on again
  const on = items.filter((m) => !m.off), off = items.filter((m) => m.off);
  return (on.length ? `<h4>${esc(L("The last messages"))}</h4><div class="optcard">${on.map(row).join("")}</div>` : "")
    + (off.length ? `<h4>${esc(L("Switched off"))}</h4><div class="optcard">${off.map(row).join("")}</div>` : "");
}
function drawMsgs(items) {
  msgItems = items;
  const off = items.filter((m) => m.off).length;
  $("#msgsum").textContent = !items.length ? L("none yet") : off ? L("{0} switched off", off) : L("all on");
  $("#msgopen").disabled = !items.length;
  if (msgDlg?.isConnected) setHtml(msgDlg, msgRows(items));
}
$("#msgopen").onclick = () => {
  const pr = ask(`<div class="msgwin"><p class="sub">${esc(L("A message you switch off no longer shows up in PixxelSpool: not in the bell, not as a push and not on the printer card. It stays here until you switch it on again. The printer itself still shows it."))}</p><div data-msgs></div></div>`,
    { block: true, title: L("Printer messages"), ok: L("Done"), noCancel: true });
  msgDlg = [...document.querySelectorAll(".dlgwrap [data-msgs]")].pop();
  setHtml(msgDlg, msgRows(msgItems || []));
  msgDlg.onchange = async (e) => {
    const c = e.target.closest("[data-msg]"); if (!c) return;
    try { drawMsgs((await api("api/printer/messages", { method: "POST", body: { ecode: c.dataset.msg, off: !c.checked } })).items); }
    catch (err) { toast(tr(err.message)); c.checked = !c.checked; }
  };
  return pr;
};
async function loadPush() {
  try { pushSt = await api("api/push"); } catch (e) { return; }
  pushMine = null;
  try {
    const reg = "serviceWorker" in navigator && await navigator.serviceWorker.getRegistration("./");
    const sub = reg && reg.pushManager && await reg.pushManager.getSubscription();
    if (sub) pushMine = sub.endpoint;
  } catch (e) { /* no push support in this browser */ }
  drawPush(); drawOptSums();
  loadPushHa();
}
// asks Home Assistant, can take a moment; again whenever it is switched on or off or connected in the options
async function loadPushHa() {
  if (!pushSt) return;
  try { pushHa = await api("api/push/ha"); drawPush(); drawOptSums(); } catch (e) { /* stays as it was */ }
}
// messages through the Home Assistant app: shown once Home Assistant is connected
function pushHaBox() {
  const h = pushHa;
  if (!h || (h.why === "not set up" && !h.phones.length)) return "";
  const rows = h.phones.map((p) => `<div class="optrow"><span>${esc(p.name)}${!p.on ? "" : `<small class="ohint">${
      !p.known ? L("Home Assistant doesn't know this phone any more") : p.error ? esc(tr(p.error)) : p.last_ok ? L("last delivered {0}", dateShort(p.last_ok)) : ""}</small>`}</span>
      <span class="inline">${p.on && h.on ? `<button class="small" data-hatest="${esc(p.id)}">${L("Test")}</button>` : ""}<label class="tgl"><input type="checkbox" role="switch" data-haphone="${esc(p.id)}" aria-label="${esc(p.name)}" ${p.on ? "checked" : ""} ${h.on || p.on ? "" : "disabled"}><span class="tglui" aria-hidden="true"></span></label></span></div>`).join("");
  const note = !h.on ? L("Home Assistant is switched off in PixxelSpool, so nothing is sent this way. Switch it on under Devices and connections › Home Assistant.")
    : h.why ? esc(tr(h.why)) : !h.phones.length ? L("Home Assistant doesn't know a phone yet. Install the Home Assistant app on your phone, sign in and allow notifications.")
    : pushSt.devices.length && h.phones.some((p) => p.on) ? L("Is one of these phones also under “Registered devices”? Then messages arrive twice on it.") : "";
  return `<section class="wide"><h4>${L("Through the Home Assistant app")}</h4><div class="optcard">${rows}${note ? `<p class="sub crnote">${note}</p>` : ""}</div>
    <p class="sub">${L("The Home Assistant app on your phone shows the messages, no HTTPS address needed. They go through Home Assistant's push service and are not end-to-end encrypted.")}</p></section>`;
}
const pushDevs = () => pushSt.devices.length + (pushHa ? pushHa.phones.filter((p) => p.on).length : pushSt.ha_phones || 0);
function pushBlocker() {
  if (!window.isSecureContext) {
    const url = remoteSt?.https && remoteSt.url;
    if (hostKind() === "haapp") return L("Push only works via an HTTPS address.");
    return L("Push only works via the HTTPS address.") + (url ? ` <a href="${esc(url)}">${esc(url)}</a>` : " " + L("Enable the HTTPS address under Remote access first."));
  }
  if (isIOS() && !isStandalone()) return L("On an iPhone: first add this page via “Share › Add to Home Screen” and open PixxelSpool from there.");
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) return L("This browser does not support push notifications.");
  if (typeof Notification !== "undefined" && Notification.permission === "denied") return L("Notifications are blocked for PixxelSpool. Please allow them in your phone or browser settings.");
  return "";
}
function drawPush() {
  const box = $("#pushbox"), st = pushSt; if (!box || !st) return;
  const block = pushBlocker();
  const devs = st.devices.map((d) => `<div class="optrow"><span>${esc(d.name || L("Device"))}<small class="ohint">${L("since {0}", dateShort(d.created))}${d.error ? " · " + esc(d.error) : d.last_ok ? " · " + L("last delivered {0}", dateShort(d.last_ok)) : ""}</small></span>
      <span class="inline"><button class="small" data-ptest="${d.id}">${L("Test")}</button><button class="small danger" data-pdel="${d.id}">${L("Remove")}</button></span></div>`).join("");
  const kinds = PUSH_KINDS.filter(([k]) => k !== "dry" || SET().dry_on !== false);
  const ha = pushHaBox(), haWay = !!(ha && pushHa.on && pushHa.phones.length);   // with the other way there, the obstacle is only a note
  box.innerHTML = `${block && !haWay ? `<div class="msg">${block}</div>` : ""}<div class="optgroups">${ha}
    <section class="wide"><h4>${L("Registered devices")}</h4><div class="optcard">
      ${block ? "" : `<div class="optrow"><span>${L("On this device")}</span><label class="tgl"><input type="checkbox" role="switch" id="pushhere" aria-label="${esc(L("On this device"))}" ${pushMine ? "checked" : ""}><span class="tglui" aria-hidden="true"></span></label></div>`}
      ${devs || (block ? `<p class="sub crnote">${L("No device registered yet.")}${haWay ? " " + block : ""}</p>` : "")}</div></section></div>`;
  const what = $("#pushkindbox");
  what.innerHTML = `<div class="optgroups">${PUSH_GROUPS.map(([g, ks]) => `<section><h4>${esc(L(g))}</h4><div class="optcard">${kinds.filter(([k]) => ks.includes(k)).map(([k, t]) =>
      `<div class="optrow"><span>${esc(L(t))}</span><label class="tgl"><input type="checkbox" role="switch" data-pkind="${k}" aria-label="${esc(L(t))}" ${st.kinds.includes(k) ? "checked" : ""}><span class="tglui" aria-hidden="true"></span></label></div>`).join("")}</div></section>`).join("")}</div>`;
  const here = $("#pushhere"); if (here) here.onchange = () => here.checked ? pushEnable() : pushDisable();
  box.querySelectorAll("[data-ptest]").forEach((b) => (b.onclick = async () => {
    try { pushSt = await api("api/push/test", { method: "POST", body: { id: b.dataset.ptest } }); toast(L("Test message sent")); }
    catch (e) { toast(tr(e.message)); await loadPush(); return; }
    drawPush();
  }));
  box.querySelectorAll("[data-pdel]").forEach((b) => (b.onclick = async () => {
    pushSt = await api("api/push/unsubscribe", { method: "POST", body: { id: b.dataset.pdel } }); loadPush();
  }));
  box.querySelectorAll("[data-haphone]").forEach((c) => (c.onchange = async () => {
    const id = c.dataset.haphone, on = c.checked; c.disabled = true;
    try {
      pushHa = await api("api/push/ha", { method: "PUT", body: { id, on, origin: location.origin } });
      if (on) { pushHa = await api("api/push/ha/test", { method: "POST", body: { id } }); toast(L("Push turned on. A test message is on its way.")); }
      else toast(L("Saved"));
    } catch (e) { toast(tr(e.message)); }
    loadPush();
  }));
  box.querySelectorAll("[data-hatest]").forEach((b) => (b.onclick = async () => {
    b.disabled = true;
    try { pushHa = await api("api/push/ha/test", { method: "POST", body: { id: b.dataset.hatest } }); toast(L("Test message sent")); drawPush(); }
    catch (e) { toast(tr(e.message)); loadPush(); }
  }));
  what.querySelectorAll("[data-pkind]").forEach((c) => (c.onchange = async () => {
    const kinds = [...what.querySelectorAll("[data-pkind]")].filter((x) => x.checked).map((x) => x.dataset.pkind);
    try { pushSt = await api("api/push/kinds", { method: "PUT", body: { kinds } }); toast(L("Saved")); drawOptSums(); } catch (e) { toast(tr(e.message)); }
  }));
}
function deviceName() {
  const ua = navigator.userAgent;
  const dev = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) || isIOS() ? "iPad" : /Android/.test(ua) ? "Android" : /Mac/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows" : "Browser";
  const br = /Edg\//.test(ua) ? "Edge" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) && !/Edg/.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "";
  return dev + (br && !(isIOS() && isStandalone()) ? " · " + br : "");
}
async function pushEnable() {
  try {
    if ((await Notification.requestPermission()) !== "granted") { toast(L("Notifications were not allowed")); return drawPush(); }
    const reg = await navigator.serviceWorker.register("sw.js", { scope: "./" });
    await navigator.serviceWorker.ready;
    const key = Uint8Array.from(atob(pushSt.key.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - pushSt.key.length % 4) % 4)), (c) => c.charCodeAt(0));
    let sub = await reg.pushManager.getSubscription();
    if (sub && sub.options?.applicationServerKey && new Uint8Array(sub.options.applicationServerKey).toString() !== key.toString()) { await sub.unsubscribe(); sub = null; }
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
    const res = await api("api/push/subscribe", { method: "POST", body: { subscription: sub.toJSON(), name: deviceName() } });
    pushSt = await api("api/push/test", { method: "POST", body: { id: res.id } }).catch(() => res);
    toast(L("Push turned on. A test message is on its way."));
  } catch (e) { toast(L("Could not turn on push: {0}", e.message || String(e))); }
  loadPush();
}
async function pushDisable() {
  try {
    const reg = await navigator.serviceWorker.getRegistration("./");
    const sub = reg && await reg.pushManager.getSubscription();
    if (sub) { await api("api/push/unsubscribe", { method: "POST", body: { endpoint: sub.endpoint } }); await sub.unsubscribe(); }
  } catch (e) { toast(e.message); }
  loadPush();
}

// ------------------------------------------------------------ network backup
let offData = null, offEdit = false;      // offEdit: the fields are open (first setup or "Change")
async function loadOffsite() { try { offData = await api("api/offsite"); } catch (e) { return; } drawOffsite(); drawOptSums(); }
function drawOffsite() {
  const box = $("#offsitebox"), o = offData; if (!box || !o) return;
  const typ = o.type || "smb", last = o.last || {}, set = !!o.host;
  let on = set ? !!o.on : offEdit;
  const open = on && (offEdit || !set), opt = (v, t) => `<option value="${v}" ${typ === v ? "selected" : ""}>${t}</option>`;
  const row = (label, field, cls = "") => `<label class="offrow ${cls}"><span>${label}</span>${field}</label>`;
  const place = [o.host, o.type === "smb" || !o.type ? o.share : "", o.path].filter(Boolean).join(" / ");
  box.innerHTML = `<div class="optrow"><span>${L("Also on the network")}<small class="ohint">${on && set ? esc(place) : L("Every night on a share as well, e.g. a NAS or a router with a USB drive")}</small></span><label class="tgl"><input type="checkbox" role="switch" data-ofon ${on ? "checked" : ""} aria-label="${esc(L("Also on the network"))}"><span class="tglui" aria-hidden="true"></span></label></div>
    ${on && set && !open ? `<div class="optrow"><span class="${last.ts && !last.ok ? "uperr" : ""}">${!last.ts ? L("No backup there yet") : last.ok ? L("Last backup: {0}", esc(dateShort(last.ts)) + " " + esc(String(last.ts).slice(11, 16))) : L("Last attempt failed: {0}", esc(tr(last.error || "")))}</span>
      <span class="inline"><button class="small" id="ofRun">${L("Back up now")}</button><button class="small" id="ofEdit">${L("Change")}</button></span></div>` : ""}
    <div id="ofFields" ${open ? "" : "hidden"}>
      ${row(L("Type"), `<select id="ofType">${opt("smb", L("Network share (SMB)"))}${opt("ftp", "FTP")}${opt("ftps", "FTPS")}</select>`)}
      ${row(L("Server"), `<input id="ofHost" value="${esc(o.host)}" placeholder="${esc(L("e.g. fritz.box or 192.168.1.10"))}">`)}
      ${row(L("Share"), `<input id="ofShare" value="${esc(o.share)}" placeholder="${esc(L("e.g. FRITZ.NAS or backup"))}">`, "smbonly")}
      ${row(L("Folder (optional)"), `<input id="ofPath" value="${esc(o.path)}" placeholder="pixxelspool">`)}
      ${row(L("User"), `<input id="ofUser" value="${esc(o.user)}" autocomplete="off">`)}
      ${row(L("Password"), `<input id="ofPass" type="password" autocomplete="new-password" placeholder="${esc(o.has_password ? L("unchanged") : "")}">`)}
      <p class="uperr" id="ofFtpWarn" hidden>${L("FTP sends the password and the backup unencrypted through the network. Better use FTPS or a network share (SMB).")}</p>
      <div class="optrow"><span>${L("Keep")}</span><span><input id="ofKeep" type="number" inputmode="numeric" min="1" max="365" value="${o.keep || 14}"> ${L("backups")}</span></div>
      <div class="optrow"><span>${L("Protect the backups with a password")}<small class="ohint">${L("Without this password the backups can't be restored.")}</small></span><label class="tgl"><input type="checkbox" role="switch" id="ofLock" ${o.encrypt ? "checked" : ""} aria-label="${esc(L("Protect the backups with a password"))}"><span class="tglui" aria-hidden="true"></span></label></div>
      <div class="authform" id="ofLockRow" ${o.encrypt ? "" : "hidden"}><input id="ofLockPw" type="password" autocomplete="new-password" placeholder="${esc(o.has_enc_password ? L("unchanged") : L("Password for the backups (at least 6 characters)"))}"></div>
      <div class="optfoot">${set ? `<button class="danger" id="ofDel">${L("Remove")}</button><span class="grow"></span><button id="ofCancel">${L("Cancel")}</button>` : ""}<button class="primary" id="ofSave">${L("Save")}</button></div></div>`;
  const smb = () => { box.querySelectorAll(".smbonly").forEach((e) => (e.hidden = $("#ofType").value !== "smb")); $("#ofFtpWarn").hidden = $("#ofType").value !== "ftp"; };
  smb(); $("#ofType").onchange = smb;
  $("#ofLock").onchange = () => { $("#ofLockRow").hidden = !$("#ofLock").checked; if ($("#ofLock").checked && !o.has_enc_password) $("#ofLockPw").focus(); };
  const body = () => ({ type: $("#ofType").value, host: $("#ofHost").value, share: $("#ofShare").value, path: $("#ofPath").value,
    user: $("#ofUser").value, password: $("#ofPass").value, keep: $("#ofKeep").value, on,
    encrypt: $("#ofLock").checked, enc_password: $("#ofLockPw").value });
  const store = async (msg = L("Saved")) => { try { offData = await api("api/offsite", { method: "PUT", body: body() }); offEdit = false; drawOffsite(); drawOptSums(); toast(msg); } catch (e) { toast(tr(e.message)); on = !!o.on; ofSw.checked = on; } };
  const ofSw = box.querySelector("[data-ofon]");
  ofSw.onchange = async () => {
    const want = ofSw.checked; if (want === on) return;
    if (!o.host) { offEdit = want; return drawOffsite(); }
    if (want) { on = true; return store(); }     // a saved setup goes back on right away
    const r = await askKeepData(L("Network backup"), L("Server, user and password of the network backup are still saved."));
    if (r === "keep") { on = false; return store(); }
    if (r === "delete") {
      try { offData = await api("api/offsite", { method: "DELETE" }); toast(L("Data deleted")); } catch (e) { toast(tr(e.message)); }
      offEdit = false; drawOffsite(); drawOptSums();
    } else ofSw.checked = true;   // cancelled
  };
  $("#ofSave").onclick = () => store();
  if ($("#ofEdit")) $("#ofEdit").onclick = () => { offEdit = true; drawOffsite(); };
  if ($("#ofCancel")) $("#ofCancel").onclick = () => { offEdit = false; drawOffsite(); };
  const run = $("#ofRun");
  if (run) run.onclick = async () => {
    run.disabled = true; run.textContent = L("One moment …");
    try { const r = await api("api/offsite/run", { method: "POST" }); offData = r; drawOffsite(); toast(r.result.ok ? L("Backup uploaded") : tr(r.result.error)); }
    catch (e) { toast(tr(e.message)); run.disabled = false; }
  };
  const del = $("#ofDel");
  if (del) del.onclick = async () => { if (!await askConfirm(L("Remove the network backup? The files on the server stay."), { ok: L("Remove"), danger: true })) return; offData = await api("api/offsite", { method: "DELETE" }); offEdit = false; drawOffsite(); drawOptSums(); };
}

