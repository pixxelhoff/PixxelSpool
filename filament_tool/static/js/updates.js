// Updates, system, software used
// ------------------------------------------------------------ Updates (GitHub)
let updSt = null;
$("#upcheck").onchange = () => saveSettings({ update_check: $("#upcheck").checked });
$("#upauto").onchange = () => saveSettings({ auto_security: $("#upauto").checked });
document.querySelectorAll("[data-upch]").forEach((b) => (b.onclick = async () => { await saveSettings({ update_channel: b.dataset.upch }); try { updSt = await api("api/update", { method: "POST", body: { action: "check" } }); } catch (err) { /* shown by the next check */ } drawUpdate(); drawStats(); }));
async function loadUpdate() { try { updSt = await api("api/update"); } catch (e) { updSt = null; } drawUpdate(); drawOptSums(); if (overview) drawStats(); }
async function updateAct(body, btn) {
  if (btn) { btn.disabled = true; btn.textContent = L("One moment …"); }
  try { updSt = await api("api/update", { method: "POST", body }); } catch (e) { toast(tr(e.message)); }
  drawUpdate(); drawOptSums();
}
async function waitForRestart(version) {
  const t0 = Date.now();
  await new Promise((r) => setTimeout(r, 4000));
  while (Date.now() - t0 < 180000) {
    try {
      const r = await fetch("api/update", { cache: "no-store" });
      if (r.ok) { const d = await r.json(); if (!version || d.current === version) { location.reload(); return; } }
    } catch (e) {}
    await new Promise((r) => setTimeout(r, 2000));
  }
  toast(L("PixxelSpool is not responding. Please reload the page."));
}
// Options › Raspberry Pi: live values, system version, automatic security updates, advice for a new major version
let sysSt = null;
async function loadSystem() {
  const box = $("#sysinfo"); if (!box || overview?.host?.kind !== "pi") return;
  try { sysSt = await api("api/system"); } catch (e) { return; }
  drawSystem();
  clearTimeout(loadSystem.t);
  if (view === "tools" && $("#systool")?.classList.contains("open") && !document.hidden) loadSystem.t = setTimeout(loadSystem, 5000);
}
function drawSystem() {
  const box = $("#sysinfo"), s = sysSt; if (!box || !s || !s.pi) return;
  const st = s.stats || {}, gb = (b) => (b / 1073741824).toLocaleString(NUMLOC(), { maximumFractionDigits: 1 }) + " GB";
  const mb = (b) => Math.round(b / 1048576).toLocaleString(NUMLOC()) + " MB";
  const when = (ts) => { const d = new Date(ts * 1000); return fmtDay(d) + " " + fmtTime(d); };
  const row = (k, v, cls = "") => `<div class="optrow"><span>${L(k)}</span><span class="sysval ${cls}">${v}</span></div>`;
  const bar = (pct) => `<span class="sysbar"><i style="width:${Math.max(0, Math.min(100, pct))}%"></i></span>`;
  let h = "";
  if (st.cpu != null) h += row("CPU", `${bar(st.cpu)} ${Math.round(st.cpu)} %`, st.cpu > 85 ? "warnv" : "");
  if (st.mem_total) { const p = 100 * st.mem_used / st.mem_total; h += row("Memory", `${bar(p)} ${mb(st.mem_used)} / ${mb(st.mem_total)}`, p > 90 ? "warnv" : ""); }
  if (st.temp != null) h += row("Temperature", fmtT1(st.temp), st.temp >= 80 ? "badv" : st.temp >= 70 ? "warnv" : "");
  if (st.disk_total) { const p = 100 * st.disk_used / st.disk_total; h += row("Storage space", `${bar(p)} ${gb(st.disk_used)} / ${gb(st.disk_total)}`, p > 90 ? "warnv" : ""); }
  if (st.power) h += row("Power supply", L(st.power === "ok" ? "OK" : st.power === "now" ? "Too little voltage right now" : "Too little voltage since the last start"), st.power === "ok" ? "" : "badv");
  if (st.boot) h += row({ pi: "Last restart of the Pi", haapp: "Last restart of the Home Assistant server", mac: "Last restart of the Mac", windows: "Last restart of the PC" }[hostKind()] || "Last restart of the server", when(st.boot));
  if (s.started) h += row("PixxelSpool running since", when(s.started));
  h += row("System", `${esc(s.name || "?")} · Python ${esc(s.python || "?")}`);
  if (s.auto_updates !== null && s.auto_updates !== undefined)
    h += row("Automatic system security updates", L(s.auto_updates ? "On" : "Off"), s.auto_updates ? "goodv" : "");
  if (s.auto_updates === false)
    h += `<div class="oscmd"><p class="sub">${L("To turn them on, run this command in a terminal on the Pi. Only security patches are installed, the Pi never restarts by itself:")}</p>` +
      `<pre class="cmd">${esc(s.command)}</pre><div class="actions"><button class="small" data-copy>${L("Copy")}</button></div></div>`;
  if (s.setup_done < s.setup_level)
    h += `<p class="uperr">${L("Please refresh the setup once: run ./install.sh again in the PixxelSpool folder on the Pi.")}</p>`;
  h += `<p class="sub">${L("A new major version of Raspberry Pi OS? It is best to set the Pi up fresh and restore your backup; upgrading the running system is more likely to cause trouble. If you upgrade anyway, run ./install.sh again in the PixxelSpool folder afterwards.")}</p>`;
  box.innerHTML = h;
  box.querySelector("[data-copy]")?.addEventListener("click", () => copyText(box.querySelector(".oscmd pre").textContent));
}
function copyText(text) {
  const done = () => toast(L("Copied"));
  // the clipboard API needs https (and in Home Assistant's frame it may be refused): plain http in the home network
  // still copies the old way, through a hidden field
  const old = () => {
    const ta = document.createElement("textarea");
    ta.value = text; ta.readOnly = true; ta.style.cssText = "position:fixed;top:0;left:0;opacity:0";
    document.body.appendChild(ta); ta.select(); ta.setSelectionRange(0, text.length);
    let ok = false; try { ok = document.execCommand("copy"); } catch (e) { /* the text stays selectable */ }
    ta.remove(); if (ok) done();
  };
  if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text).then(done, old);
  old();
}
function drawUpdate() {
  const box = $("#updatebox"), u = updSt; if (!box) return;
  if (!u) { box.innerHTML = `<p class="sub">${L("Status: {0}", L("Error"))}</p>`; return; }
  if (overview?.host?.kind === "haapp") { box.innerHTML = `<p class="sub upstate">${L("New versions come through Home Assistant: Settings › Apps › PixxelSpool. Your data stays unchanged.")}</p>`; return; }
  const c = u.check, j = u.job || {};
  const idle = !j.running && !j.done;
  // how it stands, with the check button on the same row
  const latest = idle && !j.error && c && !c.error && !c.available, rb = idle && u.self_update !== false && u.rollback?.length;
  let h = `<div class="optrow uprow"><span>${latest ? `<b class="upok">${icon("okay")}${L("You have the latest version.")}</b><small class="ohint">${L("checked {0}", dateTimeShort(new Date(c.ts * 1000).toISOString()))}</small>` : `${L("Installed")} <b>${esc(u.current)}</b>`}</span>${idle ? `<button class="small" data-ua="check">${L("Check for updates")}</button>` : ""}</div>`;
  if (j.running) {
    h += `<p class="upbusy"><span class="spin"></span> ${L("Updating to {0}: {1}", esc(j.target || ""), L(j.phase || ""))}</p><p class="sub">${L("Please keep this page open. PixxelSpool restarts afterwards.")}</p>`;
  } else if (j.done) {
    h += u.service ? `<p class="upbusy"><span class="spin"></span> ${L("Update to {0} done. PixxelSpool is restarting, back in a moment …", esc(j.version || ""))}</p>`
      : `<p>${L("Update to {0} done. Please restart PixxelSpool.", esc(j.version || ""))}</p>`;
  } else {
    if (j.error) h += `<p class="uperr">${L("Update failed: {0}", esc(tr(j.error)))}</p><p class="sub">${L("Nothing was changed.")}</p>`;
    if (c && c.error) h += `<p class="sub">${esc(tr(c.error))}</p>`;
    else if (c && c.available) {
      h += `<div class="optrow"><span>${L("New on GitHub")}</span><span>${c.security ? `<span class="upsec">${L("Security update")}</span> ` : ""}<b class="upnew">${esc(c.latest)}</b></span></div>` +
        (c.notes ? `<details class="upnotes" open><summary>${L("What's new?")}</summary><div class="upnotesbody">${mdNotes(c.notes)}</div></details>` : "");
    }
    if (c && c.available && (u.self_update !== false || c.download))
      h += `<div class="actions">` + (u.self_update !== false ? `<button class="primary" data-ua="install">${L("Install update to {0}", esc(c.latest))}</button>` : "") +
        // Windows / Mac app: download the new installer or disk image instead
        (c.download ? `<a class="btn primary" href="${esc(c.download)}" target="_blank" rel="noopener">${overview?.host?.kind === "mac" ? L("Download version {0}", esc(c.latest)) : L("Download installer for {0}", esc(c.latest))}</a>` : "") + `</div>`;
    // Docker: the image is replaced from outside
    if (c && c.available && overview?.host?.kind === "docker")
      h += `<p class="sub">${L("Update in the folder with your docker-compose.yml:")}</p><code class="cmd">docker compose pull && docker compose up -d</code>`;
  }
  box.innerHTML = h;
  $("#uprbbox").innerHTML = rb ? `<div class="optrow"><span>${L("Go back to an earlier version")}</span><span class="inline"><select id="uprb">${u.rollback.map((v) => `<option>${esc(v)}</option>`).join("")}</select><button class="small" data-ua="rollback">${L("Back")}</button></span></div>` : "";
  [...box.querySelectorAll("[data-ua]"), ...$("#uprbbox").querySelectorAll("[data-ua]")].forEach((b) => (b.onclick = async () => {
    const a = b.dataset.ua;
    if (a === "install" && !await askConfirm(L("Install the update to {0} now? PixxelSpool will be unavailable for about half a minute.", c.latest), { ok: L("Install") })) return;
    if (a === "rollback") {
      const v = $("#uprb").value;
      const old = /^v?(0|1\.[01])\./.test(v) ? " " + L("Older than 1.2: further spools of a color that have a slot go to the reserve, and boxes become levels.") : "";
      if (!await askConfirm(L("Go back to {0}? The database stays as it is and is backed up first. What that version does not have yet, e.g. spare parts or the budget, is back after the next update.", v) + old, { ok: L("Back") })) return;
      return updateAct({ action: "rollback", version: v }, b);
    }
    updateAct({ action: a }, b);
  }));
  clearTimeout(drawUpdate.t);
  if (j.running && view === "tools") drawUpdate.t = setTimeout(loadUpdate, 1500);
  if (j.done && u.service && !drawUpdate.waiting) { drawUpdate.waiting = true; waitForRestart(j.version); }
}
// Options › Used-up spools: spools marked as empty, newest first; tapping one opens it (with "Put back")
// used-up spools by month (earlier years: by year), newest open; a search field once there are many
const usedOpen = new Map();
let usedQ = "";
// Options › About: the software, data and findings PixxelSpool uses (static/thirdparty.json, checked by tools/thirdparty.py)
async function loadSoft() {
  const box = $("#softbox"); if (box.querySelector("details")) return;
  const text = (t) => Array.isArray(t) ? L(...t) : L(t);      // ["Needed by {0}", "Starlette"]
  try {
    const r = await fetch("static/thirdparty.json"); if (!r.ok) throw new Error();
    box.innerHTML = `<div class="optcard">${(await r.json()).groups.map((g, i) => `<details class="ordrow"${i ? "" : " open"}><summary><span><b>${esc(L(g.title))}</b></span><span class="sub">${g.items.length}</span>${CHEV}</summary>
      <div>${g.items.map((x) => `<a class="softrow" href="${esc(x.url)}" target="_blank" rel="noopener"><span><b translate="no">${esc(x.name)}</b><small class="ohint">${esc(text(x.for))}</small></span><small>${esc(Array.isArray(x.license) ? text(x.license) : x.license)}</small></a>`).join("")}</div></details>`).join("")}</div><div class="actions"><button type="button" id="softlic">${L("License texts")}</button></div>`;
    $("#softlic").onclick = openLicenses;
  } catch { box.innerHTML = `<p class="sub">${L("The list could not be loaded.")}</p>`; }
}
// the license texts of everything shipped (static/licenses.txt, made by tools/licenses.py): one row per text
async function openLicenses() {
  let parts;
  try { const r = await fetch("static/licenses.txt"); if (!r.ok) throw new Error(); parts = (await r.text()).split(/\n={100}\n(?=\[\d+\])/); }
  catch { return toast(L("The license texts could not be loaded.")); }
  const body = (p, i) => i ? p.slice(p.indexOf("\n\n") + 2) : p;
  const row = (t, i, first = "") => `<details class="ordrow" data-lic="${i}"><summary><span translate="no"><b>${esc(t)}</b>${first ? `<small class="ohint">${esc(first)}</small>` : ""}</span>${CHEV}</summary><pre class="lictext" translate="no"></pre></details>`;
  const wrap = document.createElement("div"); wrap.className = "dlgwrap";
  wrap.innerHTML = `<div class="dlg monthdlg licdlg" role="dialog" aria-modal="true" aria-label="${esc(L("License texts"))}"><h3>${esc(L("License texts"))}</h3>
    <div class="optcard">${parts.map((p, i) => row(i ? p.slice(0, p.indexOf("\n")).replace(/^\[(\d+)\] +/, "$1 · ") : L("Overview and source code"), i, i ? (body(p, i).match(/[^\n]*[a-z]{3}[^\n]*/i) || [""])[0].trim() : "")).join("")}</div>
    <div class="actions"><a class="btn" href="static/licenses.txt" target="_blank" rel="noopener">${esc(L("Open as a text file"))}</a><span class="grow"></span><button class="primary" data-dok>${esc(L("Close"))}</button></div></div>`;
  wrap.querySelectorAll("[data-lic]").forEach((d) => d.addEventListener("toggle", () => {      // the text itself only when its row opens
    const pre = d.querySelector("pre"), i = +d.dataset.lic; if (d.open && !pre.textContent) pre.textContent = body(parts[i], i);
  }));
  const prev = document.activeElement, close = () => { wrap.classList.remove("in"); setTimeout(() => wrap.remove(), 180); prev?.focus?.({ preventScroll: true }); };
  wrap.onclick = (e) => { if (e.target === wrap || e.target.closest("[data-dok]")) close(); };
  wrap.onkeydown = (e) => { if (e.key === "Escape") close(); };
  document.body.append(wrap);
  requestAnimationFrame(() => wrap.classList.add("in"));
  wrap.querySelector("[data-dok]").focus();
}
async function loadUsedUp() {
  const box = $("#usedbox"); if (!box) return;
  let list; try { list = await api("api/usedup"); } catch (e) { box.innerHTML = `<p class="sub">${esc(e.message)}</p>`; return; }
  if (!list.length) { box.innerHTML = `<p class="sub">${L("No used-up spools yet.")}</p>`; return; }
  const year = new Date().getFullYear();
  const when = (s) => parseDay(s.emptied_at || s.updated_at), name = (s) => `${s.line} ${cname(s)} ${s.bambu_no ?? s.brand ?? ""}`;
  box.innerHTML = `${list.length > 10 ? `<input type="search" id="usedq" placeholder="${esc(L("Search color or number"))}" value="${esc(usedQ)}" autocomplete="off">` : ""}<div class="optcard" id="usedcard"></div>`;
  const draw = () => {
    const q = usedQ.trim().toLowerCase(), hits = q ? list.filter((s) => name(s).toLowerCase().includes(q)) : list, groups = new Map();
    hits.forEach((s) => { const d = when(s), ok = d && !isNaN(d), k = !ok ? L("Unknown") : d.getFullYear() < year ? String(d.getFullYear()) : d.toLocaleDateString(NUMLOC(), { month: "long", year: "numeric" });
      groups.set(k, [...(groups.get(k) || []), s]); });
    $("#usedcard").innerHTML = [...groups].map(([k, g], i) => `<details class="ordrow" data-ug="${esc(k)}"${q || (usedOpen.get(k) ?? i === 0) ? " open" : ""}><summary><span><b>${esc(k)}</b></span><span class="sub">${esc(Lp(g.length, "{0} spool", "{0} spools"))}</span>${CHEV}</summary>
      <div>${g.map((s) => `<button type="button" class="usedrow" data-used="${s.id}">${sw(s)}<span>${title(s)}<small class="ohint">${esc(s.bambu_no ?? s.brand ?? "")}${when(s) ? " · " + L("empty since {0}", esc(fmtDay(when(s)))) : ""}</small></span>${CHEV}</button>`).join("")}</div></details>`).join("")
      || `<p class="sub crnote">${L("No matches")}</p>`;
    if (!q) $("#usedcard").querySelectorAll("[data-ug]").forEach((d) => d.addEventListener("toggle", () => usedOpen.set(d.dataset.ug, d.open)));
    $("#usedcard").querySelectorAll("[data-used]").forEach((b) => (b.onclick = async () => {
      try { showSpool(await api(`api/spools/${b.dataset.used}`)); } catch (e) { toast(e.message); }
    }));
  };
  draw();
  if ($("#usedq")) $("#usedq").oninput = (e) => { usedQ = e.target.value; draw(); }; else usedQ = "";
}
function optSum(sel, text) { const el = document.querySelector(`${sel} .foldsum`); if (el) el.textContent = text || ""; }
// Options › System: how backup, password, remote access and disk space stand; a tap opens the window
var cacheSt = null, bkLast = null;
async function loadSysCards() {
  if (loadSysCards.at > Date.now() - 15000) return; loadSysCards.at = Date.now();
  loadCache(); try { bkLast = (await api("api/backups"))[0] || null; } catch (e) { return; }
  drawSysCards();
}
function drawSysCards() {
  const g = $("#sysgrid"); if (!g || !overview) return;
  const card = (id, ico, sub, st = "", cls = "") => `<button type="button" class="devcard" data-optgo="${id}"><span class="devpic">${icon(ico)}</span><span class="devtx"><b>${esc($(`#${id} > h3`)?.textContent || "")}</b><small>${esc(sub)}</small></span>${st ? `<span class="rtag ${cls}">${esc(st)}</span>` : ""}</button>`;
  const r = remoteSt, off = offData?.host && offData.on, bad = off && offData.last?.ok === false, sum = (d) => ["previews", "archive", "timelapse"].reduce((n, k) => n + (d[k].file_bytes ?? d[k].bytes ?? 0), 0);
  const run = r?.installed && r.state === "Running";
  setHtml(g, card("backuptool", "save", bkLast ? L("Last one: {0}", bkWhen(bkLast.time)) : L("Every night at 3:30"), bad ? L("Network backup: {0}", L("Error")) : off ? L("Also on the network") : L("automatic"), bad ? "bad" : "ok")
    + card("authtool", "lock", L("Who can open PixxelSpool"), !authSt ? "" : L(authSt.enabled ? "on" : "off"), authSt?.enabled ? "ok" : "")
    + ($("#remotetool").classList.contains("hostoff") ? "" : card("remotetool", "globe", L("On the go via Tailscale"), !r ? "" : !r.installed ? L("not installed") : run ? L("on") + (r.https ? " · HTTPS" : "") : r.state === "Stopped" ? L("off") : L("not set up"), run ? "ok" : ""))
    + card("spacetool", "box", L("Print files, previews, timelapses"), cacheSt ? (sum(cacheSt) ? fmtSize(sum(cacheSt)).replace(" ", "\u00a0") : L("Empty")) : ""));
}
function drawOptSums() {
  const st = SET();
  drawDevs(); drawAccPick();
  optSum("#lanopts", L(st.lan_control === true ? "on" : "off")); optSum("#arcopts", L(st.archive !== false ? "on" : "off")); optSum("#vpopts", L(vpData?.on ? "on" : "off"));
  drawSysCards();
  const onOff = (v) => L(v ? "on" : "off"), all = TODAY_HINTS.map((h) => h[0]);
  optSum("#ordertidy", L(st.color_order === "number" ? "By Bambu number" : "By color"));
  optSum("#contstool", CONTS().length ? `${CONTS().reduce((n, c) => n + (c.count || 1), 0)}` : L("none yet"));
  optSum("#airtool", onOff(st.ams_hum_on !== false || st.room_notice !== false)); optSum("#drytool", onOff(st.dry_on !== false));
  optSum("#msgsec", msgItems?.some((m) => m.off) ? L("{0} switched off", msgItems.filter((m) => m.off).length) : "");
  if (pushSt) { const k = PUSH_KINDS.filter(([x]) => x !== "dry" || st.dry_on !== false); optSum("#pushkinds", L("{0} of {1} on", k.filter(([x]) => pushSt.kinds.includes(x)).length, k.length)); }
  optSum("#todaytool", L("{0} of {1} on", all.filter(todayOn).length, all.length));
  optSum("#unittool", [WUNIT() === "oz" ? "oz" : "g", TUNIT() === "f" ? "°F" : "°C", HOUR12() ? "12 h" : "24 h"].join(" · "));
  optSum("#logtool", st.log_detail ? L("Detailed log") : "");
  optSum("#updopts", st.update_channel && st.update_channel !== "off" ? L(st.update_channel === "alpha" ? "Alpha" : "Beta") : "");
  optSum("#brandtool", brandData ? Lp(brandData.lines.length, "{0} line", "{0} lines") : "");
  optSum("#spoolstool", `${st.empty_spools ?? 0}`);
}

