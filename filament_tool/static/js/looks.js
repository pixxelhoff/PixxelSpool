// Options: appearance, Home Assistant, saving
// ------------------------------------------------------------ options
function applyTheme() {
  const t = pref("theme", "system");
  if (t === "system") delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = t;
  document.querySelectorAll("[data-theme-opt]").forEach((b) => b.classList.toggle("on", b.dataset.themeOpt === t));
}
// crossfade between light and dark instead of a hard switch (browsers without view transitions just switch)
function switchTheme(fn) {
  if (!document.startViewTransition || document.hidden || calmOn()) return fn();
  document.startViewTransition(fn);
}
document.querySelectorAll("[data-theme-opt]").forEach((b) => (b.onclick = () => switchTheme(() => setTheme(b.dataset.themeOpt))));
applyTheme();
// Color scheme and accent color are settings of PixxelSpool and the same on every device. The browser keeps a copy, so
// the page has them before anything is loaded. saveLook: what was chosen goes to the server once it stays still (the
// wheel gives many colors a second); until it is there, an older answer must not turn it back
let lookNew = {}, lookT = 0, lookUntil = 0;
function saveLook(patch) {
  Object.assign(lookNew, patch); lookUntil = Infinity; clearTimeout(lookT);
  lookT = setTimeout(async () => {
    const p = lookNew; lookNew = {};
    try { const st = await api("api/settings", { method: "PUT", body: p }); if (overview) overview.settings = st; } catch (e) { toast(e.message); }
    if (Object.keys(lookNew).length) return;      // chosen again meanwhile: that one follows
    lookUntil = Date.now() + 1200; setTimeout(syncLook, 1300);
  }, 350);
}
// with every answer of the server: what another device has chosen
function syncLook() {
  if (Date.now() < lookUntil) return;
  const { theme, accent: acc } = SET();
  if (theme && theme !== pref("theme", "system")) { setPref("theme", theme); switchTheme(() => { applyTheme(); drawWizTheme(); }); }
  if (acc && acc !== accent()) { setPref("accent", acc); applyAccent(); if (listDlg?.which === "accwin") { accHsv = hex2hsv(acc); drawAccWheel(); } }
}
function setTheme(t) { setPref("theme", t); applyTheme(); saveLook({ theme: t }); }
// ---- accent color. One chosen color gives three for light and three for
// dark: the color itself (areas, bars), the same as text (always readable on the card) and the writing on it
const ACC_STD = "#1f6feb", ACC_PICK = [[ACC_STD, "Blue"], ["#e72d72", "Pink"], ["#7c4dff", "Purple"], ["#0e9aa7", "Cyan"], ["#2e9e4f", "Green"], ["#f5b301", "Yellow"], ["#f07316", "Orange"]];
const rgb2hex = (c) => "#" + c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("");
const lumOf = (h) => hex2rgb(h).reduce((s, v, i) => { v /= 255; return s + [0.2126, 0.7152, 0.0722][i] * (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); }, 0);
const contrastOf = (a, b) => { const x = lumOf(a) + 0.05, y = lumOf(b) + 0.05; return x > y ? x / y : y / x; };
const hsv2hex = (h, s, v) => rgb2hex([5, 3, 1].map((n) => { const k = (n + h / 60) % 6; return 255 * v * (1 - s * Math.max(0, Math.min(k, 4 - k, 1))); }));
function hex2hsv(hex) {
  const [r, g, b] = hex2rgb(hex).map((v) => v / 255), m = Math.max(r, g, b), d = m - Math.min(r, g, b);
  const h = !d ? 0 : m === r ? ((g - b) / d + 6) % 6 : m === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: h * 60, s: m ? d / m : 0, v: m };
}
// the materials in the statistics: PLA takes the accent color, and what looked too much like it takes the blue instead
const ACC_MAT = [["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2"], ["#338ced", "#e76624", "#00a888", "#d28e05", "#e24d8b", "#0aac23", "#9887ef"]];   // --s1 to --s7 in style.css, light and dark
function accentMats(fill, cols) {
  const a = hex2hsv(fill); if (a.s < 0.25) return "";      // grey would look like "other materials"
  const far = cols.slice(1).map((c, i) => { const d = Math.abs(hex2hsv(c).h - a.h); return [Math.min(d, 360 - d), i + 2]; }).sort((x, y) => x[0] - y[0])[0];
  return `;--s1:${fill}` + (far[0] < 28 ? `;--s${far[1]}:${cols[0]}` : "");
}
function accentCss(hex) {
  const until = (to, card, min) => { const a = hex2rgb(hex), b = hex2rgb(to); let c = hex;
    for (let t = 0; t <= 1 && contrastOf(c, card) < min; t += 0.02) c = rgb2hex(a.map((v, i) => v + (b[i] - v) * t)); return c; };
  const vars = (to, card, min, mats) => { const fill = until(to, card, min); return `--accent:${fill};--accent-ink:${until(to, card, 4.5)};--on-accent:${contrastOf(fill, "#ffffff") >= 3 ? "#fff" : "#1d1d1b"}` + accentMats(fill, mats); };
  const light = vars("#000000", "#ffffff", 1.8, ACC_MAT[0]), dark = vars("#ffffff", "#22221f", 3, ACC_MAT[1]);
  return `html:root{${light}}@media (prefers-color-scheme:dark){html:root:not([data-theme="light"]){${dark}}}html:root[data-theme="dark"]{${dark}}`;
}
const accent = () => { const h = pref("accent", ""); return /^#[0-9a-f]{6}$/.test(h) ? h : ACC_STD; };
function applyAccent() {
  const h = accent(), css = h === ACC_STD ? "" : accentCss(h);
  let s = $("#accentcss"); if (!s) document.head.append(s = Object.assign(document.createElement("style"), { id: "accentcss" }));
  if (s.textContent !== css) s.textContent = css;
  setPref("accentCss", css);      // the page head sets it before anything is drawn
  drawAccPick();
}
function drawAccPick() {
  const h = accent(), own = !ACC_PICK.some(([c]) => c === h);
  setHtml($("#accpick"), ACC_PICK.map(([c, n]) => `<button type="button" data-acc="${c}" style="--c:${c}" class="${c === h ? "on" : ""}" aria-pressed="${c === h}" title="${esc(L(n))}" aria-label="${esc(L(n))}"></button>`).join("") +
    `<button type="button" data-acc="own" class="own${own ? " on" : ""}" aria-pressed="${own}" title="${esc(L("Color wheel"))}" aria-label="${esc(L("Color wheel"))}"></button>`);
}
function setAccent(h) { setPref("accent", h); applyAccent(); saveLook({ accent: h }); }
// the window with the wheel: the angle is the hue, the way from the middle the saturation; everything follows at once
let accHsv = hex2hsv(ACC_STD);
function drawAccWheel(from = "") {
  const { h, s, v } = accHsv, w = $("#accwheel"), a = h * Math.PI / 180, hex = hsv2hex(h, s, v);
  w.style.cssText = `--x:${50 + Math.sin(a) * s * 50}%;--y:${50 - Math.cos(a) * s * 50}%;--v:${v};--c:${hex}`;
  w.setAttribute("aria-valuenow", Math.round(h) % 360); w.setAttribute("aria-valuetext", hex);
  const r = $("#accval"); r.style.setProperty("--c", hsv2hex(h, s, 1)); if (from !== "val") r.value = Math.round(v * 100);
  if (from !== "hex") $("#acchex").value = hex;
}
let accT = 0;
function accFromWheel(from) { drawAccWheel(from); if (!accT) accT = requestAnimationFrame(() => { accT = 0; setAccent(hsv2hex(accHsv.h, accHsv.s, accHsv.v)); }); }
{ const w = $("#accwheel"), at = (e) => { const r = w.getBoundingClientRect(), x = e.clientX - r.left - r.width / 2, y = e.clientY - r.top - r.height / 2;
    accHsv.h = (Math.atan2(x, -y) * 180 / Math.PI + 360) % 360; accHsv.s = Math.min(1, Math.hypot(x, y) / (r.width / 2)); accFromWheel(); };
  w.onpointerdown = (e) => { if (e.button) return; e.preventDefault(); w.focus({ preventScroll: true }); try { w.setPointerCapture(e.pointerId); } catch {} at(e); w.onpointermove = at; };
  w.onpointerup = w.onpointercancel = () => { w.onpointermove = null; };
  w.onkeydown = (e) => { const d = { ArrowRight: [3, 0], ArrowLeft: [-3, 0], ArrowUp: [0, 0.04], ArrowDown: [0, -0.04] }[e.key]; if (!d) return; e.preventDefault();
    accHsv.h = (accHsv.h + d[0] + 360) % 360; accHsv.s = Math.max(0, Math.min(1, accHsv.s + d[1])); accFromWheel(); };
  $("#accval").oninput = (e) => { accHsv.v = e.target.value / 100; accFromWheel("val"); };
  $("#acchex").oninput = (e) => { const m = /^#?([0-9a-f]{6})$/i.exec(e.target.value.trim()); if (m) { accHsv = hex2hsv(m[1]); accFromWheel("hex"); } };
  $("#acchex").onchange = () => drawAccWheel();
  $("#accstd").onclick = () => { accHsv = hex2hsv(ACC_STD); drawAccWheel(); setAccent(ACC_STD); };
  $("#accdone").onclick = () => closeListDlg(); }
$("#accpick").onclick = (e) => { const b = e.target.closest("[data-acc]"); if (!b) return;
  if (b.dataset.acc === "own") { accHsv = hex2hsv(accent()); drawAccWheel(); openOpt("accwin"); } else switchTheme(() => setAccent(b.dataset.acc)); };
applyAccent();
const PHONE = /iPhone|iPod/.test(navigator.userAgent) || /Android.*Mobile/.test(navigator.userAgent);
$("#phoneopen") && ($("#phoneopen").onclick = phoneTip);
$("#hamovebtn").onclick = haMove;
$("#newsopen") && ($("#newsopen").onclick = () => showNews("latest"));
// Options › Entities in Home Assistant: what the integration creates; settings.HA_ENTITIES and HA_EXTRA have the keys
const HA_EXTRA = ["each_spool"];      // off until switched on
const haEntOff = () => new Set([...(SET().ha_off || []), ...HA_EXTRA.filter((k) => !(SET().ha_extra || []).includes(k))]);
const HA_ENT = [
  ["PixxelSpool", "", [["spools", "Spools"], ["storage", "Spools in storage (list)"], ["each_spool", "One sensor for each spool"], ["free_slots", "Free storage slots"], ["shopping", "To buy"],
    ["used_today", "Filament today"], ["cost_today", "Filament cost today"]]],
  ["Each printer", "", [["status", "Status"], ["progress", "Progress"], ["time_left", "Time left"],
    ["current_spool", "Current spool"], ["ams_slots", "AMS slots"], ["external_spools", "External spool holders"],
    ["not_enough_filament", "Not enough filament"], ["light", "Lamp"]]],
  // the queue starts prints only with advanced control: without it the integration leaves these out
  ["Print queue", "Only with advanced control on (Options › Advanced control).", [["queue", "Print queue"], ["next_print", "Next print"],
    ["ready", "Ready for the next print"], ["start_next", "Start next print"], ["event_queue_ready", "Event “Next print waits”"]]],
  ["Control", "Only with advanced control on (Options › Advanced control).", [["pause_resume", "Pause and resume"], ["stop", "Stop"], ["home", "Home axes"],
    ["bed", "Move the bed or print head"], ["speed", "Print speed"]]],
  ["Events", "For automations: one event entity, with these events.", [["event_print_finished", "Print finished"], ["event_print_failed", "Print failed"],
    ["event_not_enough_filament", "Not enough filament"], ["event_spool_low", "Spool almost empty"],
    ["event_spool_empty", "Spool empty"], ["event_below_min", "Below the minimum stock"]]],
];
function drawHaEnt() {
  const sum = $("#haentsum"); if (!sum) return;
  const off = haEntOff(), all = HA_ENT.flatMap(([, , items]) => items);
  sum.textContent = L("{0} of {1} on", all.filter(([k]) => !off.has(k)).length, all.length);
}
// the choice opens in a dialog: one compact list per group, saved with OK
$("#haentbtn").onclick = () => {
  const off = haEntOff();
  const body = `<div class="haentdlg">` + HA_ENT.map(([title, note, items]) => `<section><h4>${esc(L(title))}</h4>${note ? `<p class="sub">${esc(L(note))}</p>` : ""}<div class="haentgrid">`
    + items.map(([k, label]) => `<label><input type="checkbox" data-haent="${k}"${off.has(k) ? "" : " checked"}> ${esc(L(label))}</label>`).join("") + `</div></section>`).join("")
    + `<p class="sub haentmail">${esc(L("Missing an entity? Write us an email:"))} <a href="mailto:contact@pixxelhoff.com?subject=PixxelSpool%20%E2%80%93%20Home%20Assistant" translate="no">contact@pixxelhoff.com</a></p></div>`;
  ask(body, { block: true, cls: "haentwide", title: L("Entities in Home Assistant"), ok: L("Save"),
    before: async () => {
      const boxes = [...document.querySelectorAll(".haentdlg [data-haent]")], pick = (on, extra) => boxes.filter((x) => x.checked === on && HA_EXTRA.includes(x.dataset.haent) === extra).map((x) => x.dataset.haent);
      await saveSettings({ ha_off: pick(false, false), ha_extra: pick(true, true) }); drawHaEnt(); return true;
    } });
};
// the cards the integration brings: how to put them on a dashboard
$("#hacardbtn").onclick = () => {
  const step = (n, t, x) => `<li><span class="bhn">${n}</span><div><b>${esc(t)}</b><p class="sub">${esc(x)}</p></div></li>`;
  const card = (ico, t, x) => `<li><span class="advico" aria-hidden="true">${icon(ico)}</span><div><b>${esc(t)}</b><span class="sub">${esc(x)}</span></div></li>`;
  ask(`<ol class="phsteps">${step(1, L("Open a dashboard"), L("In Home Assistant, tap the pencil at the top right, then “Add card”."))}
      ${step(2, L("Search for “PixxelSpool”"), L("The cards come with the integration. Each one shows a preview with your own spools."))}
      ${step(3, L("Tap a card and save"), L("It finds your printers and your storage by itself. The pencil on a card changes its look, also to the Bubble style."))}</ol>
    <ul class="hacards">${card("grid", "PixxelSpool", L("Everything on one card"))}${card("printer", "PixxelSpool: " + L("Printers & AMS"), L("What is printing, when it is ready, and the colors in the AMS"))}
      ${card("box", "PixxelSpool: " + L("Storage"), L("Your shelf as colors: tap one to see what is left"))}${card("list", "PixxelSpool: " + L("Shopping"), L("Colors to buy and colors on the way"))}
      ${card("phone", "PixxelSpool: Mini", L("One line per printer"))}${card("layers", "PixxelSpool: " + L("Next print"), L("What comes next, with a button to start it"))}
      ${card("search", "PixxelSpool: " + L("Find a spool"), L("Type a color and its slot lights up"))}${card("drop", "PixxelSpool: " + L("Nearly empty"), L("The spools that run out soon"))}
      ${card("cash", "PixxelSpool: " + L("Usage"), L("Filament, cost and electricity of the last 7 days"))}</ul>
    <p class="sub">${esc(L("No cards there? Update the PixxelSpool integration and restart Home Assistant, then reload the page."))}</p>`,
    { block: true, cls: "hadlg", title: L("Cards for your dashboard"), noCancel: true, ok: L("Got it") });
  document.querySelector(".hadlg").scrollTop = 0;
};
// Options › Home Assistant: the address to enter in the integration (this PixxelSpool, as seen in the home network)
async function loadHaInt() {
  const li = $("#haintaddr"); if (!li) return;
  $("#haintyaml").textContent = "triggers:\n  - trigger: state\n    entity_id: event.my_button\nactions:\n  - action: button.press\n    target:\n      entity_id: button.pixxelspool_a1_start_next";
  const d = vpData;     // loaded by loadVp right before (null: an older server)
  const addr = d?.ip ? `http://${d.ip}:${d.port || 8000}` : (INGRESS ? "" : location.origin);
  li.innerHTML = esc(L("Enter the address of this PixxelSpool and the pairing code from below.")) + (addr ? ` <code translate="no">${esc(addr)}</code>` : "");
  drawHaLinks();
}
// Options › PixxelSpool → Home Assistant: the paired Home Assistant installations and the pairing code (halink.py)
let haCodeShown = "", haCodeT = null, haLinksReq = 0;
async function drawHaLinks(live = false) {
  const box = $("#halinks"); if (!box) return;
  // an older answer that arrives late must not undo a newer one (e.g. take away a pairing code just shown)
  const req = ++haLinksReq;
  let d; try { d = await api("api/ha/links"); } catch (e) { return; }
  if (req !== haLinksReq) return;
  const wasCode = haCodeShown;
  if (haCodeShown && !d.code_active) {
    if (live && d.code_burned) toast(L("The pairing code was entered wrong too often and no longer works. Make a new one."));
    else if (live && d.links.some((x) => x.last_seen && Date.now() / 1000 - x.last_seen < 30)) toast(L("Home Assistant paired"));
    haCodeShown = "";
  }
  const when = (ts) => ago(new Date(ts * 1000).toISOString());
  const html = d.links.map((x) => `<div class="optrow" data-hl="${esc(x.id)}"><span>${esc(x.name)}<small class="ohint">${esc(L("paired {0}", when(x.paired)))}${x.last_seen ? " · " + esc(L("last seen {0}", when(x.last_seen))) : ""}</small></span><button class="small danger" data-hlrm>${L("Unpair")}</button></div>`).join("")
    + (haCodeShown ? `<div class="optrow"><div class="wrcodebox halcode"><span class="sub">${L("Pairing code:")}</span> <b class="wrcode" translate="no">${esc(haCodeShown)}</b> <button type="button" class="small" data-hlcopy>${L("Copy")}</button>
        <p class="sub">${esc(L("Enter it in Home Assistant while you set up the integration. The code is valid for 10 minutes."))}</p>${d.code_locked ? `<p class="warnc">${esc(L("Entered wrong too often from Home Assistant: make a new code"))}</p>` : ""}<div class="actions">${d.code_locked ? `<button class="small primary" data-hlpair>${L("New code")}</button>` : ""}<button class="small" data-hlcancel>${L("Cancel")}</button></div></div></div>`
      : `<div class="optrow"><span>${L(d.links.length ? "Pair another Home Assistant" : "Pair Home Assistant")}<small class="ohint">${esc(L("Shows a code for the integration. Your app password never has to go into Home Assistant."))}</small></span><button class="small" data-hlpair>${L("Pair")}</button></div>`);
  haPaired = d.links.length; drawDevs();
  if (box._h === html) return wasCode;      // unchanged: no redraw (it would swallow a click on its buttons)
  box._h = box.innerHTML = html;
  box.querySelector("[data-hlpair]")?.addEventListener("click", async () => {
    try { haCodeShown = (await api("api/ha/links/code", { method: "POST", body: {} })).code; } catch (e) { toast(e.message); return; }
    clearTimeout(haCodeT); haCodeT = setTimeout(() => drawHaLinks(), 601000);
    drawHaLinks();
  });
  box.querySelector("[data-hlcopy]")?.addEventListener("click", () => copyText(haCodeShown));
  box.querySelector("[data-hlcancel]")?.addEventListener("click", async () => {
    haCodeShown = ""; await api("api/ha/links/code", { method: "POST", body: { cancel: true } }).catch(() => {}); drawHaLinks();
  });
  box.querySelectorAll("[data-hlrm]").forEach((b) => b.onclick = async () => {
    const row = b.closest("[data-hl]"), name = row.querySelector("span").firstChild.textContent;
    if (!await askConfirm(L("Unpair “{0}”? Its PixxelSpool entities stop working until you pair it again.", name), { ok: L("Unpair"), danger: true })) return;
    try { await api(`api/ha/links/${encodeURIComponent(row.dataset.hl)}`, { method: "DELETE" }); drawHaLinks(); } catch (e) { toast(e.message); }
  });
  return wasCode;
}
// the virtual printer, the next-print buttons and the pairing with Home Assistant: each a request, so only while the
// options (or the window of the virtual printer) are shown; showView("tools") loads them on opening
const optsLive = () => view === "tools" || listDlg?.which === "vptool";
async function loadOptsLive() {
  loadHab();
  await loadVp();
  loadHaInt();      // takes the address from the virtual printer's answer: api/vprinter only once
}
function fillSettings() {
  if (optsLive()) loadOptsLive();
  drawHaEnt();
  const st = SET(), set = (id, v) => { const e = $(id); if (e && document.activeElement !== e) e.value = v; };
  if (!cabDraft && !$("#cabeditor").contains(document.activeElement)) drawCabEditor();
  document.querySelectorAll("[data-cam]").forEach((b) => b.classList.toggle("on", b.dataset.cam === (st.camera || "off")));
  drawTodayOpts();
  $("#hmsquiet").checked = !!st.hms_quiet; $("#exthide").checked = st.show_ext === false; $("#lanctl").checked = st.lan_control === true; set("#jobdoneh", String(st.job_done_h ?? 12));
  $("#arcon").checked = st.archive !== false; set("#arcgb", String(st.archive_gb ?? 5)); $("#arcbak").checked = !!st.archive_backup; $("#arcbakrow").hidden = hostKind() !== "haapp"; document.querySelectorAll("[data-amsview]").forEach((b) => b.classList.toggle("on", b.dataset.amsview === (st.ams_view === "card" ? "card" : "printer"))); $("#fitwarn").checked = st.fit_warn !== false; $("#askempty").checked = st.ask_empty !== false; $("#showreach").checked = st.show_reach !== false;
  $("#calmset").checked = pref("calm", "0") === "1";
  $("#knobglass").checked = pref("knobGlass", "1") !== "0" && !$("#knobglass").disabled;
  $("#hlpulse").checked = pref("hlPulse", "1") !== "0" && !$("#hlpulse").disabled; $("#hldim").checked = pref("hlDim", "0") === "1";
  $("#v3ddetail").value = pref("v3dDetail", "auto");
  drawStoreOpts();
  const regAfter = () => { ["#regionbox", "#unitbox"].forEach((x) => syncRegion($(x))); drawOptSums(); render(); drawPrinter?.(); toast(L("Saved")); };
  drawRegion($("#regionbox"), regAfter, "top"); drawRegion($("#unitbox"), regAfter, "units");
  document.querySelectorAll(".cursym").forEach((e) => (e.textContent = CUR()));
  drawLetEdit();
  if (pushHa && pushHa.on !== (st.ha_on !== false) && pushHa.why !== "not set up") loadPushHa();
  $("#haon").checked = st.ha_on !== false;
  let wizOpen = false; try { wizOpen = wiz.open; } catch (e) { /* wizard not set up yet */ }
  $("#haFields").hidden = $("#haclim").hidden = st.ha_on === false && !wizOpen;   // switched off: no input fields (the wizard has no switch)
  $("#upcheck").checked = st.update_check !== false;
  document.querySelectorAll("[data-upch]").forEach((b) => b.classList.toggle("on", b.dataset.upch === (st.update_channel || "off")));
  $("#logdet").checked = !!st.log_detail;
  $("#upauto").checked = st.auto_security !== false;
  if (!$("#haclim").contains(document.activeElement)) drawClimateCfg();
  $("#spoolcount").textContent = st.empty_spools ?? 0; drawReaderTool(); drawBambuInfo(); drawOptSums(); drawHost();
  set("#setTight", st.tight_pct ?? 15); set("#setMinAll", st.min_stock_all ?? 0); set("#setAmsHum", st.ams_hum_max ?? 0); set("#setReturn", st.return_min ?? 0);
  set("#setDryDry", st.dry_weeks_dry); set("#setDryOther", st.dry_weeks_other);
  $("#dryon").checked = st.dry_on !== false;
  $("#minnotice").checked = st.min_notice !== false; $("#roomnotice").checked = st.room_notice !== false; $("#amshumon").checked = st.ams_hum_on !== false;
  $("#amshumrow").hidden = st.ams_hum_on === false; set("#setReaderLow", st.reader_low_pct ?? 20);
  $("#dryfields").hidden = st.dry_on === false;
  set("#setScanPause", (st.scan_pause_ms ?? 500) / 1000);
  set("#setLogRows", st.log_rows ?? 5);
  set("#setLow", st.low_remain_pct); set("#setKeep", st.backup_keep_days); set("#setPoll", st.ha_poll_seconds);
  const ha = overview?.ha || {};
  // nothing to report as long as Home Assistant is not set up
  // Home Assistant app: connected through the Supervisor, a status line only when something is wrong
  $("#haInfo").textContent = ha.detail === "not set up (optional)" || (haCfg?.managed && ha.status === "connected") ? "" : L("Status: {0}", L(ha.status ?? "–")) + (ha.detail ? " · " + tr(ha.detail) : "");
}
async function saveSettingsQuiet(patch) {      // without the toast "Saved" and without redrawing everything
  try { overview.settings = await api("api/settings", { method: "PUT", body: patch }); } catch (e) { /* asked again next time */ }
}
async function saveSettings(patch) {
  try { overview.settings = await api("api/settings", { method: "PUT", body: patch }); applyLang(); drawStorage(); fillSettings(); toast(L("Saved")); }
  catch (e) { toast(e.message); fillSettings(); }   // switches that flipped before the save show the stored value again
}
