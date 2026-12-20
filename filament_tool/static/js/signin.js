// Password screen and passkeys
// ------------------------------------------------------------ app password: sign-in screen
const PI_RESET = "cd ~/pixxelspool && .venv/bin/python -m filament_tool.auth reset";
// where PixxelSpool runs ("pi", "windows", "mac", "desktop"): from the overview, or from /api/auth before signing in
let authHost = "";
const hostKind = () => overview?.host?.kind || authHost;
// how to remove a forgotten password without the recovery code: only the way that fits this platform
function resetHelp() {
  const k = hostKind();
  const pi = `<p class="sub">${L("On the Raspberry Pi, enter this in the terminal. It removes the password, your data stays as it is:")}</p><code>${esc(PI_RESET)}</code>`;
  const win = `<p class="sub">${L("Windows app: right-click the PixxelSpool icon next to the clock › “Reset password”.")}</p>`;
  const mac = `<p class="sub">${L("Mac app: click the PixxelSpool icon in the menu bar › “Reset password”.")}</p>`;
  const ha = `<p class="sub">${L("Home Assistant app: in Home Assistant open Settings › Apps › PixxelSpool › Configuration, switch on “Reset password” and restart the app. The password is removed, your data stays as it is.")}</p>`;
  return k === "pi" ? pi : k === "windows" ? win : k === "mac" ? mac : k === "haapp" ? ha : pi + win + mac;
}
// ------------------------------------------------------------ passkeys (WebAuthn): browsers allow them only on HTTPS or localhost
const passkeyOK = () => window.isSecureContext && !!window.PublicKeyCredential && !!navigator.credentials;
const b64u = {
  dec: (s) => { s = String(s).replace(/-/g, "+").replace(/_/g, "/"); return Uint8Array.from(atob(s + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0)).buffer; },
  enc: (buf) => { let t = ""; new Uint8Array(buf).forEach((b) => { t += String.fromCharCode(b); }); return btoa(t).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); },
};
function pkError(e) {   // the browser's own errors are technical: say it in plain words
  if (e?.name === "NotAllowedError" || e?.name === "AbortError") return new Error(L("Passkey cancelled or not allowed."));
  if (e?.name === "InvalidStateError") return new Error(L("This device already has a passkey for PixxelSpool."));
  if (e?.name === "SecurityError") return new Error(L("Passkeys only work on the secure HTTPS address."));
  return e instanceof Error ? e : new Error(String(e));
}
async function pkCreate(o) {   // options from the server (JSON) -> new passkey -> JSON for the server
  const pk = { ...o, challenge: b64u.dec(o.challenge), user: { ...o.user, id: b64u.dec(o.user.id) },
    excludeCredentials: (o.excludeCredentials || []).map((c) => ({ ...c, id: b64u.dec(c.id) })) };
  let c; try { c = await navigator.credentials.create({ publicKey: pk }); } catch (e) { throw pkError(e); }
  return { id: c.id, rawId: b64u.enc(c.rawId), type: c.type, authenticatorAttachment: c.authenticatorAttachment || undefined,
    clientExtensionResults: c.getClientExtensionResults?.() || {},
    response: { clientDataJSON: b64u.enc(c.response.clientDataJSON), attestationObject: b64u.enc(c.response.attestationObject),
      transports: c.response.getTransports?.() || [] } };
}
async function pkGet(o) {
  const pk = { ...o, challenge: b64u.dec(o.challenge), allowCredentials: (o.allowCredentials || []).map((c) => ({ ...c, id: b64u.dec(c.id) })) };
  let c; try { c = await navigator.credentials.get({ publicKey: pk }); } catch (e) { throw pkError(e); }
  return { id: c.id, rawId: b64u.enc(c.rawId), type: c.type, authenticatorAttachment: c.authenticatorAttachment || undefined,
    clientExtensionResults: c.getClientExtensionResults?.() || {},
    response: { clientDataJSON: b64u.enc(c.response.clientDataJSON), authenticatorData: b64u.enc(c.response.authenticatorData),
      signature: b64u.enc(c.response.signature), userHandle: c.response.userHandle ? b64u.enc(c.response.userHandle) : undefined } };
}
async function jpost(url, body) {   // fetch without the sign-in handling of api() (used on the sign-in screen)
  const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body || {}) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(tr(d.error || r.statusText));
  return d;
}
function pkDeviceName() {   // a first guess for the passkey's name, the user can change it
  const ua = navigator.userAgent;
  return /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) ? "iPad"
    : /Android/.test(ua) ? "Android" : /Macintosh/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows" : /Linux/.test(ua) ? "Linux" : "Passkey";
}
function showLogin(recover = false) {
  let el = $("#login");
  if (el && !recover && el.dataset.mode) return;   // already shown: a background request must not throw the user out of "Forgot password?"
  if (!el) { el = document.createElement("div"); el.id = "login"; el.className = "login"; document.body.append(el); }
  document.body.classList.add("locked"); bootDone();
  el.dataset.mode = recover ? "recover" : "login";
  el.innerHTML = `<form class="logincard" autocomplete="on">
      <div class="lgbrand"><img class="logo" src="static/logo.svg?v=5" alt="">
        <h1><span class="wordmark" translate="no">Pi<span class="xx"><span>x</span><span>x</span></span>elSpool</span></h1></div>
      ${recover ? `<p class="sub">${L("Enter the recovery code you wrote down when you set the password, and choose a new password.")}</p>
        <label class="lgfield"><span>${L("Recovery code")}</span><input id="lgcode" autocomplete="off" autocapitalize="characters" spellcheck="false"></label>
        <label class="lgfield"><span>${L("New password")}</span><input id="lgpw" type="password" autocomplete="new-password"></label>
        <button class="primary" type="submit">${L("Set new password")}</button>
        <details class="lgpi"><summary>${L("No code at hand?")}</summary>
          <div id="lgreset">${resetHelp()}</div></details>
        <button type="button" class="linkbtn" id="lgback">${L("Back to sign-in")}</button>`
      : `<p class="sub">${L("Please enter the password.")}</p>
        <input id="lgpw" type="password" autocomplete="current-password" aria-label="${esc(L("Password"))}">
        <label class="check"><input type="checkbox" id="lgkeep" checked> ${L("Stay signed in on this device")}</label>
        <button class="primary" type="submit">${L("Sign in")}</button>
        <div id="lgpk" hidden></div>
        <button type="button" class="linkbtn" id="lgforgot">${L("Forgot password?")}</button>`}
      <p class="msg err" id="lgmsg" hidden></p>
    </form>`;
  const f = el.querySelector("form"), msg = $("#lgmsg");
  setTimeout(() => (recover ? $("#lgcode") : $("#lgpw")).focus(), 50);
  if (recover && !hostKind()) fetch("api/auth").then((r) => r.json()).then((d) => {   // signed out: no overview yet
    authHost = d.host || ""; const box = $("#lgreset"); if (box && authHost) box.innerHTML = resetHelp();
  }).catch(() => {});
  if (!recover) fetch("api/auth").then((r) => r.json()).then((d) => {   // passkey button only when some are saved
    authHost = d.host || authHost;
    if (d.sidebar) {    // #194: no cookie in Home Assistant's sidebar, PixxelSpool remembers the HA user instead
      const keep = $("#lgkeep")?.closest("label");
      if (keep) keep.outerHTML = `<p class="sub">${L("In Home Assistant you sign in here only once: PixxelSpool then remembers your Home Assistant user.")}</p>`;
    }
    const box = $("#lgpk"); if (!box || !d.passkeys || !d.passkey_lib) return;
    box.hidden = false;
    if (!passkeyOK()) { box.innerHTML = `<p class="sub">${authHost === "haapp" ? L("Passkeys only work on a secure HTTPS address. Here, please use the password.") : L("Passkeys only work on the secure HTTPS address (e.g. via Tailscale). Here, please use the password.")}</p>`; return; }
    box.innerHTML = `<button type="button" class="lgpkbtn" id="lgpkbtn">${L("Sign in with passkey")}</button>`;
    $("#lgpkbtn").onclick = async () => {
      msg.hidden = true; const b = $("#lgpkbtn"); b.disabled = true;
      try {
        const o = await jpost("api/auth/passkey/options");
        const credential = await pkGet(o.options);
        await jpost("api/auth/passkey/login", { ticket: o.ticket, credential, remember: $("#lgkeep")?.checked !== false });
        location.reload();
      } catch (err) { msg.textContent = err.message; msg.hidden = false; b.disabled = false; }
    };
  }).catch(() => {});
  const brand = el.querySelector(".lgbrand"), hop = () => { brand.classList.remove("hop"); void brand.offsetWidth; brand.classList.add("hop"); };
  if (!recover) setTimeout(hop, 350);                 // the two x greet once, and again on every tap or click on the logo
  brand.addEventListener("click", hop);
  $("#lgforgot")?.addEventListener("click", () => showLogin(true));
  $("#lgback")?.addEventListener("click", () => { el.dataset.mode = ""; showLogin(false); });
  f.onsubmit = async (e) => {
    e.preventDefault(); msg.hidden = true;
    const btn = f.querySelector("button[type=submit]"); btn.disabled = true;
    try {
      const url = recover ? "api/auth/recover" : "api/auth/login";
      const body = recover ? { code: $("#lgcode").value, password: $("#lgpw").value } : { password: $("#lgpw").value, remember: $("#lgkeep")?.checked !== false };
      const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(tr(d.error || r.statusText));
      if (recover && d.code) await showRecoveryCode(d.code);
      location.reload();
    } catch (err) { msg.textContent = err.message; msg.hidden = false; btn.disabled = false; $("#lgpw").select(); }
  };
}
// the recovery code is shown exactly once: copy it, write it down, print it
function showRecoveryCode(code) {
  return ask(`<div class="cabhelp"><p>${L("If you ever forget the password, this code lets you set a new one. It is shown only now – write it down or print it and keep it somewhere safe.")}</p>
      <div class="rcode" translate="no">${esc(code)}</div>
      <p class="sub">${L(hostKind() === "pi" ? "Without the code, the password can only be removed on the Raspberry Pi itself (terminal)."
        : hostKind() === "windows" ? "Without the code, the password can only be removed in the Windows app (PixxelSpool icon next to the clock)."
        : hostKind() === "mac" ? "Without the code, the password can only be removed in the Mac app (PixxelSpool icon in the menu bar)."
        : hostKind() === "haapp" ? "Without the code, the password can only be removed in Home Assistant (Settings › Apps › PixxelSpool › Configuration › “Reset password”)."
        : "Without the code, the password can only be removed on the Pi itself (terminal) or in the Windows or Mac app.")}</p></div>`,
    { title: L("Your recovery code"), block: true, noCancel: true, ok: L("I've written it down"),
      extra: [{ label: L("Copy"), value: "copy" }, { label: L("Print"), value: "print" }] }).then((v) => {
    if (v === "copy") { copyText(code); return showRecoveryCode(code); }
    if (v === "print") {
      const w = window.open("", "_blank");
      if (w) { w.document.write(`<title>PixxelSpool</title><body style="font-family:system-ui;padding:40px"><h2>PixxelSpool – ${esc(L("Your recovery code"))}</h2><p style="font:700 28px ui-monospace,monospace;letter-spacing:.08em">${esc(code)}</p><p>${esc(new Date().toLocaleDateString(LOCALE))}</p></body>`); w.document.close(); w.print(); }
      return showRecoveryCode(code);
    }
  });
}
