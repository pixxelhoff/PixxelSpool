// Password, passkeys, log, remote access
// ------------------------------------------------------------ app password (Options › System)
var authSt = null;   // var: drawOptSums() may run before this line
async function loadAuth() {
  try { authSt = await api("api/auth"); } catch (e) { return; }
  drawAuth(); drawOptSums(); drawRemote();
  try { drawQueue(); drawHab(); } catch (e) { /* not set up yet */ }      // their note "needs an app password"
  try { if (wiz.open) wizSync(); } catch (e) { /* wizard not set up yet */ }    // the password step: "Later" becomes "Next"
}
function drawAuth() {
  const box = $("#authbox"); if (!box || !authSt) return;
  const pw = (id, ph, ac = "new-password") => `<input id="${id}" type="password" autocomplete="${ac}" placeholder="${esc(ph)}">`;
  const sb = !!authSt.sidebar;     // opened in Home Assistant's sidebar: signed in by HA, no cookie (no sign-out, no passkeys)
  box.innerHTML = authSt.enabled
    ? `<div class="optrow"><span>${L("Password")}</span><b>${L("On")}</b></div>
       ${sb ? `<p class="sub">${L("Opened in Home Assistant: each Home Assistant user signs in here once, then PixxelSpool remembers them. Changing or turning off the password asks for the current one; if you forgot it, switch on “Reset password” in the app's configuration in Home Assistant.")}</p>` : ""}
       <div class="actions"><button id="auCode">${L("New recovery code")}</button>
         ${sb ? "" : `<button id="auOut">${L("Sign out")}</button>`}<button class="danger" id="auOff">${L("Turn off")}</button></div>
       <details class="auchange"><summary>${L("Change password")}</summary>
         <div class="authform">${pw("auCur", L("Current password"), "current-password")}${pw("auNew", L("New password"))}</div>
         <div class="actions"><button class="primary" id="auChange">${L("Change password")}</button></div></details>
       <div id="pkbox" class="pkbox"></div>`
    : `<div class="authform">${pw("auNew", L("New password (at least 6 characters)"))}${pw("auNew2", L("Repeat password"))}</div>
       <div class="actions"><button class="primary" id="auOn">${L("Turn on password")}</button></div>
       ${authSt.host === "haapp" ? "" : `<p class="sub">${L("Once the password is on, you can also sign in with a passkey (fingerprint, face or device PIN). Only works with Tailscale switched on and PixxelSpool opened over https.")}</p>`}`;
  if (authSt.enabled && !sb) loadPasskeys();
  const post = (url, body) => api(url, { method: "POST", body });
  const cur = () => $("#auCur")?.value || "";
  if ($("#auOn")) $("#auOn").onclick = async () => {
    if ($("#auNew").value !== $("#auNew2").value) return toast(L("The two passwords are not the same"));
    try { const r = await post("api/auth/password", { password: $("#auNew").value }); await showRecoveryCode(r.code); loadAuth(); toast(L("Password is on")); }
    catch (e) { toast(e.message); }
  };
  if ($("#auChange")) $("#auChange").onclick = async () => {
    try { const r = await post("api/auth/password", { current: cur(), password: $("#auNew").value }); await showRecoveryCode(r.code); loadAuth(); toast(L("Password changed")); }
    catch (e) { toast(e.message); }
  };
  if ($("#auCode")) $("#auCode").onclick = async () => {
    const current = await askCurrentPw(L("New recovery code"), L("The old code stops working. Please enter your current password."));
    if (current == null) return;
    try { const r = await post("api/auth/recovery-code", { current }); await showRecoveryCode(r.code); } catch (e) { toast(e.message); }
  };
  if ($("#auOut")) $("#auOut").onclick = async () => { await post("api/auth/logout", {}).catch(() => {}); location.reload(); };
  if ($("#auOff")) $("#auOff").onclick = async () => {
    const current = await askCurrentPw(L("Turn off password"), L("Turn off the password? Then anyone in your network can open PixxelSpool again.") + " " + L("Passkeys are removed too."), { ok: L("Turn off"), danger: true });
    if (current == null) return;
    try { await post("api/auth/off", { current }); loadAuth(); toast(L("Password is off")); } catch (e) { toast(e.message); }
  };
}
// asks for the current password right where it is needed (null = cancelled)
async function askCurrentPw(title, text, o = {}) {
  const v = await ask(text, { title, input: { type: "password", placeholder: L("Current password") }, ok: o.ok || L("OK"), danger: o.danger });
  if (v == null) return null;
  if (!v) { toast(L("Please enter your current password.")); return null; }
  return v;
}
loadAuth();

// passkeys in Options › System › Password (only while the password is on)
async function loadPasskeys() {
  const box = $("#pkbox"); if (!box) return;
  let d; try { d = await api("api/auth/passkeys"); } catch (e) { d = null; }
  const list = d?.passkeys || [], here = d?.rp_id || location.hostname;
  const https = remoteSt?.https && remoteSt.url;
  const why = !authSt.passkey_lib ? L("Passkeys are not available: a package is missing. Please run the update again.")
    : !passkeyOK() ? (authSt.host === "haapp" ? L("Passkeys need a secure address (HTTPS); the browser does not allow them on this address.")
      : L("Passkeys need a secure address (HTTPS). Open PixxelSpool via the Tailscale HTTPS address to add or use one – on this address the browser does not allow them.")) : "";
  box.innerHTML = `<h4>${L("Passkeys")}</h4>
    <p class="sub">${L("Sign in with fingerprint, face or the device PIN instead of the password. The password and the recovery code keep working. A passkey only works on the address it was added on.")}</p>
    ${list.length ? `<ul class="pklist">${list.map((p) => `<li data-pk="${p.id}"><div><b>${esc(p.name || "Passkey")}</b>
        <span class="sub">${esc(L("added {0}", ago(p.created)))}${p.last_used ? " · " + esc(L("last used {0}", ago(p.last_used))) : ""}${p.rp_id !== here ? ` · <span translate="no">${esc(p.rp_id)}</span>` : ""}</span></div>
        <span class="grow"></span><button class="linkbtn" data-pkren>${L("Rename")}</button><button class="linkbtn" data-pkdel>${L("Remove")}</button></li>`).join("")}</ul>` : ""}
    ${why ? `<p class="sub pkwhy">${esc(why)}${!passkeyOK() && https ? ` <a href="${esc(https)}" translate="no">${esc(https.replace(/^https:\/\//, ""))}</a>` : ""}</p>`
      : `<div class="actions"><button id="pkAdd">${L("Add passkey")}</button></div>`}`;
  $("#pkAdd")?.addEventListener("click", async () => {
    const current = await askCurrentPw(L("Add passkey"), L("Please enter your current password. After that your device asks for fingerprint, face or PIN."));
    if (current == null) return;
    const b = $("#pkAdd"); b.disabled = true;
    try {
      const o = await api("api/auth/passkeys/options", { method: "POST", body: { current } });
      const credential = await pkCreate(o.options);
      const name = await ask(L("Name for this passkey, e.g. the device it is on:"), { title: L("Passkey added"), input: { value: pkDeviceName() }, noCancel: true });
      await api("api/auth/passkeys", { method: "POST", body: { ticket: o.ticket, credential, name: name || pkDeviceName() } });
      toast(L("Passkey added")); loadAuth();
    } catch (e) { toast(e.message); b.disabled = false; }
  });
  box.querySelectorAll("[data-pkdel]").forEach((btn) => btn.onclick = async () => {
    const li = btn.closest("li"), name = li.querySelector("b").textContent;
    if (!await askConfirm(L("Remove the passkey “{0}”? You can then no longer sign in with it; the password keeps working.", name), { ok: L("Remove"), danger: true })) return;
    try { await api(`api/auth/passkeys/${li.dataset.pk}`, { method: "DELETE" }); toast(L("Passkey removed")); loadAuth(); } catch (e) { toast(e.message); }
  });
  box.querySelectorAll("[data-pkren]").forEach((btn) => btn.onclick = async () => {
    const li = btn.closest("li"), name = await ask(L("New name for the passkey:"), { input: { value: li.querySelector("b").textContent } });
    if (name == null || !name.trim()) return;
    try { await api(`api/auth/passkeys/${li.dataset.pk}`, { method: "PATCH", body: { name } }); loadPasskeys(); } catch (e) { toast(e.message); }
  });
}

// ------------------------------------------------------------ log viewer
let logLvl = "";
async function loadLogs() {
  const box = $("#logbox");
  let j;
  try { j = await api(`api/logs?level=${logLvl}&q=${encodeURIComponent($("#logq").value.trim())}&limit=400`); }
  catch (e) { box.innerHTML = `<p class="sub">${esc(e.message)}</p>`; return; }
  const t = (ts) => new Date(ts * 1000).toLocaleString(LANG, { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: HOUR12() });
  box.innerHTML = j.lines.length ? j.lines.map((l) => `<div class="logline ${l.level.toLowerCase()}"><span class="lts">${t(l.ts)}</span><span class="llv">${esc(l.level)}</span><span class="lnm">${esc(l.name)}</span><span class="lmsg">${esc(l.msg)}</span></div>`).join("")
    : `<p class="sub">${L("No entries.")}</p>`;
  document.querySelectorAll("#loglvl button").forEach((b) => b.classList.toggle("on", b.dataset.lvl === logLvl));
}
document.querySelectorAll("#loglvl button").forEach((b) => (b.onclick = () => { logLvl = b.dataset.lvl; loadLogs(); }));
$("#logreload").onclick = loadLogs;
$("#logdet").onchange = () => saveSettings({ log_detail: $("#logdet").checked }).then(loadLogs);
$("#logq").oninput = () => { clearTimeout(loadLogs.t); loadLogs.t = setTimeout(loadLogs, 250); };

// ------------------------------------------------------------ remote access (Tailscale)
let remoteSt = null;
let remoteBusy = false;
async function loadRemote() { if (remoteBusy) return; try { remoteSt = await api("api/remote"); } catch (e) { remoteSt = { installed: true, state: "error", detail: e.message }; } drawRemote(); drawOptSums(); if (overview) drawStats();  if (authSt?.enabled && !passkeyOK()) loadPasskeys(); }
// for the status menu: on start and then every 2 minutes
async function pollRemote() { try { remoteSt = await api("api/remote"); } catch (e) { return; } if (overview) drawStats(); }
pollRemote(); setInterval(pollRemote, 120000);
async function remoteAct(action, btn) {
  if (["login", "on", "https_on"].includes(action) && authSt && !authSt.enabled && !$("#wizphone")) {
    drawRemote();
    return needPassword(L("With remote access PixxelSpool can be reached from outside your home. So it is only available with an app password."));
  }
  if (action === "logout" && !await askConfirm(L("Sign out of remote access? You will have to sign in again afterwards."), { ok: L("Sign out"), danger: true })) return;
  if (btn) { btn.disabled = true; btn.textContent = L("One moment …"); }
  remoteBusy = true; wiz.phoneErr = "";
  try { remoteSt = await api("api/remote", { method: "POST", body: { action } }); } catch (e) { wiz.phoneErr = tr(e.message); if (!$("#wizphone")) toast(tr(e.message)); } finally { remoteBusy = false; }
  if ($("#wizphone")) $("#wizphone").dataset.sig = "";
  drawRemote(); drawOptSums();
}
// Docker: Tailscale runs on the server itself, PixxelSpool in its container can neither install nor ask it
const extLink = (u, t) => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(t)}</a>`;
const TS_DL = extLink("https://tailscale.com/download", "tailscale.com/download"), TS_STORES = extLink("https://apps.apple.com/app/tailscale/id1470499037", "App Store") + " · " + extLink("https://play.google.com/store/apps/details?id=com.tailscale.ipn", "Google Play");
const dockerTs = () => `<p class="sub">${L("With Docker, Tailscale runs on the server itself, not in the container. Run this once on the server:")}</p>
  <pre class="cmd">curl -fsSL https://tailscale.com/install.sh | sh\nsudo tailscale up\nsudo tailscale serve --bg ${+location.port || 8000}</pre>
  <p class="sub">${L("The last command shows the address for your phone. It ends in .ts.net.")} ${L("On a NAS, Mac or Windows: {0}", TS_DL)}</p>`;
const waitLine = (t) => `<p class="sub waitline"><span class="waitdot" aria-hidden="true"></span>${t}</p>`;
const allowHttps = (r) => `<p class="sub">${L("Tailscale asks once whether your account may use HTTPS. Open the page, confirm there and come back:")}</p>
  <div class="actions"><a class="btn primary" href="${esc(r.https_auth)}" target="_blank" rel="noopener">${L("Allow HTTPS")}</a></div>${waitLine(L("This page updates by itself."))}`;
function drawRemote() {
  drawWizPhone();
  const box = $("#remotebox"), r = remoteSt; if (!box || !r) return;
  const btn = (a, t, cls = "") => `<button class="${cls}" data-ra="${a}">${L(t)}</button>`;
  const sw = (on) => `<div class="optrow"><span>${L("Remote access")}</span><label class="tgl"><input type="checkbox" role="switch" data-rasw ${on ? "checked" : ""} aria-label="${esc(L("Remote access"))}"><span class="tglui" aria-hidden="true"></span></label></div>`;
  let h = "";
  if (!r.installed) {
    h = overview?.host?.kind === "docker" ? dockerTs() : overview?.host?.kind === "windows"
      ? `<p class="sub">${L("For access on the go, install Tailscale for Windows and sign in, then reload this page.")}</p><div class="actions"><a class="btn" href="https://tailscale.com/download/windows" target="_blank" rel="noopener">${L("Download Tailscale")}</a></div>`
      : overview?.host?.kind === "mac"
      ? `<p class="sub">${L("For access on the go, install Tailscale for Mac and sign in, then reload this page.")}</p><div class="actions"><a class="btn" href="https://tailscale.com/download/mac" target="_blank" rel="noopener">${L("Download Tailscale")}</a></div>`
      : `<p class="sub">${L("Tailscale is not installed on this Pi yet. Run this once on the Pi in the PixxelSpool folder:")}</p><pre class="cmd">./install.sh --remote</pre>`;
  } else if (r.state === "Running") {
    // reachable from every device in the tailnet: a password is strongly recommended
    const nopw = authSt && !authSt.enabled ? `<div class="pwhint"><p class="uperr">${L("Recommended: set a password. Every device in your Tailscale network (and everyone you share it with) can open PixxelSpool.")}</p><div class="actions"><button class="small" data-pwgo>${L("Set password")}</button></div></div>` : "";
    h = sw(true) + `<p class="sub">${L("Connected as {0}", esc(r.host || r.ip))}</p>` + nopw +
      (r.https ? `<p>${L("Address for on the go:")}<br><a href="${esc(r.url)}" target="_blank" rel="noopener"><b>${esc(r.url)}</b></a></p>
        <div class="rqr">${r.qr || ""}</div><p class="sub">${L("Scan it with the iPhone camera, open it and save it as an app via “Share → Add to Home Screen”.")}</p>
        <div class="actions">${btn("https_off", "Turn off HTTPS address")}${btn("logout", "Sign out", "danger")}</div>`
      : r.https_auth ? allowHttps(r) : `<p class="sub">${L("No HTTPS address yet. You need it for the home screen app and for push notifications.")}</p>
        <p class="sub">${L("Allow it once in your Tailscale account first: under DNS, turn on “MagicDNS” and “HTTPS Certificates”.")} <a href="https://login.tailscale.com/admin/dns" target="_blank" rel="noopener">login.tailscale.com/admin/dns</a></p>
        <div class="actions">${btn("https_on", "Turn on HTTPS address", "primary")}${btn("logout", "Sign out", "danger")}</div>`);
  } else if (r.state === "Stopped") {
    h = sw(false) + `<p class="sub">${L("Switched off. The sign-in is kept.")}</p>`;
  } else if (r.state === "error") {
    h = `<p class="sub">${L("Status: {0}", L("Error"))} · ${esc(tr(r.detail || ""))}</p><div class="actions">${btn("reload", "Check again")}</div>`;
  } else if (r.auth_url) {
    h = `<p>${L("Now sign in to Tailscale, on this device or via QR code on your phone:")}<br><a href="${esc(r.auth_url)}" target="_blank" rel="noopener"><b>${L("Open sign-in link")}</b></a></p>
      <div class="rqr">${r.qr || ""}</div><p class="sub">${L("This page updates by itself after you sign in.")}</p>`;
  } else {
    h = `<p class="sub">${L("Not set up yet. You need a free Tailscale account; you can sign in with Google, Apple, GitHub or Microsoft.")}</p>
      <div class="actions">${btn("login", "Set up", "primary")}</div>`;
  }
  box.innerHTML = h;
  box.querySelector("[data-pwgo]")?.addEventListener("click", () => openOpt("authtool"));
  box.querySelector("[data-rasw]")?.addEventListener("change", (e) => { e.target.disabled = true; remoteAct(e.target.checked ? "on" : "off"); });
  box.querySelectorAll("[data-ra]").forEach((b) => (b.onclick = () => {
    const a = b.dataset.ra;
    if (a === "reload") return loadRemote();
    if ((a === "on" && r.state === "Running") || (a === "off" && r.state === "Stopped")) return;
    remoteAct(a, b);
  }));
  clearTimeout(drawRemote.t);
  if (r.installed && (r.state !== "Running" && r.auth_url || r.https_auth) && view === "tools" && !wiz.open) drawRemote.t = setTimeout(loadRemote, 4000);   // wait for the sign-in
}
