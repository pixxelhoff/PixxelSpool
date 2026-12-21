// NFC readers, PixxelScale
// ------------------------------------------------------------ NFC reader
const RMODE = new Proxy({ auto: "Automatic", usb: "USB reader", pn532: "PN532 via I2C" }, { get: (o, k) => L(o[k] ?? k) });
const readerTest = { on: false, t: null };
const TESTED_READERS = /ACR122|ACR1252|PN532/i;   // readers confirmed to work (PN532 via USB and I2C); add more after real tests
function drawReaderTool() {
  const mode = SET().reader || "auto", r = overview?.reader || {};
  document.querySelectorAll("[data-rmode]").forEach((b) => b.classList.toggle("on", b.dataset.rmode === mode));
  const st = L({ ready: "✓ ready", disconnected: "not found", missing: "not available", starting: "starting …", simulated: "Simulation" }[r.status] || r.status || "–");
  const kind = r.kind === "usb" ? L("USB reader") : r.kind === "pn532" ? "PN532" : "";
  // the detail usually names the reader already ("PN532 v1.6 (I2C)"): then the kind is not repeated
  // the port ("(USB, /dev/cu.usbserial-110)") means nothing to the user: only the reader and its firmware
  // the I2C hint ("/dev/i2c-1 missing") is about the Raspberry Pi only: elsewhere it would confuse
  const det = r.detail && !(/i2c/i.test(r.detail) && hostKind() !== "pi") ? tr(r.detail).replace(/\s*\((?:USB|UART)\b[^)]*\)/g, "") : "", what = det && kind && det.toLowerCase().includes(kind.toLowerCase()) ? det : [kind, det].filter(Boolean).join(" · ");
  $("#readerinfo").textContent = L("Selected: {0}. Status: {1}", RMODE[mode], st) + (what ? " · " + what : "");
  if (r.status === "ready" && r.detail) {          // found reader: green if tested with PixxelSpool, yellow if not yet
    const ok = TESTED_READERS.test(r.detail);
    $("#readerinfo").insertAdjacentHTML("beforeend", ` <span class="rtag ${ok ? "ok" : "warn"}">${L(ok ? "tested" : "untested")}</span>`);
  }
  if (hostKind() === "haapp") {      // USB reader on the Home Assistant server: no reader types there, nothing plugged in is no error
    $("#srvinfo").innerHTML = esc((r.status === "missing" ? L("not found") : st) + (what ? " · " + what : ""))
      + (r.status === "ready" && r.detail ? ` <span class="rtag ${TESTED_READERS.test(r.detail) ? "ok" : "warn"}">${L(TESTED_READERS.test(r.detail) ? "tested" : "untested")}</span>` : "");
    drawSrvPorts();
  }
}
// PN532 boards on the Home Assistant server: only the port chosen here is opened (radio sticks are left out by the server)
let srvPortsAt = 0;
async function drawSrvPorts(force) {
  if (!force && Date.now() - srvPortsAt < 5000) return;
  srvPortsAt = Date.now();
  let d; try { d = await api("api/reader/ports"); } catch (e) { return; }
  const sel = $("#srvport"), cur = d.current || "", curName = cur.split("/").pop();
  const opts = [`<option value="">${esc(L("not used"))}</option>`, ...d.ports.map((p) => `<option value="${esc(p.path)}">${esc(p.name)}</option>`)];
  if (cur && !d.ports.some((p) => p.path === cur)) opts.push(`<option value="${esc(cur)}">${esc(L("{0} (not found)", curName))}</option>`);
  const html = opts.join("");
  if (sel.dataset.h !== html) { sel.innerHTML = html; sel.dataset.h = html; }
  sel.value = cur;
  $("#srvhint").textContent = d.radio_sticks ? Lp(d.radio_sticks, "{0} Zigbee or Thread stick is not listed.", "{0} Zigbee or Thread sticks are not listed.") : "";
}
$("#srvport").onchange = async () => { await saveSettings({ pn532_port: $("#srvport").value }); drawSrvPorts(true); };
// ------------------------------------------------------------ PixxelScale: a spool holder that weighs the spool and reads its tag
const scales = () => overview?.wreaders?.scales || [];
const scaleOf = (id) => scales().find((c) => c.id === id);
const scaleReady = (c) => c.online && c.calibrated && c.cell === "ok";
// shown in the steps chosen for this scale (scales.py: STEPS); a step only changes when the weight has clearly left it
const scaleSteps = {};
const scaleStep = (c, kind, g) => { const n = c.step || 5, key = `${c.id}/${kind}/${n}`, was = scaleSteps[key]; return was != null && Math.abs(g - was) < n * .8 ? was : (scaleSteps[key] = Math.round(g / n) * n); };
const scaleRest = (c) => c.grams == null || c.tare_g == null ? null : scaleStep(c, "rest", Math.max(0, c.grams - c.tare_g));
const scaleAll = (c) => scaleStep(c, "all", c.grams);      // with the spool
// finer than elsewhere: 1.015 kg, and under a pound tenths of an ounce
const scaleKg = (c, g) => WUNIT() === "oz" && g > 0 && g / OZ >= 1 && g / OZ < 15.95 ? nfix(g / OZ, 1) + " oz" : WUNIT() === "oz" || Math.round(g) < 1000 || c.step === 10 ? gkg(g) : nfix(g / 1000, 3) + " kg";
const scaleState = (c) => !c.online ? { className: "bad", textContent: L("disconnected") }
  : c.cell === "none" ? { className: "bad", textContent: L("Weighing board not found"), title: L("Check the wires to the weighing board (HX711): VCC to 3V3, DT to 16, SCK to 17.") }
  : c.cell === "range" ? { className: "bad", textContent: L("Load cell not connected"), title: L("Check the four thin wires from the load cell to the weighing board (HX711).") }
  : c.calibrated === false ? { className: "warn", textContent: L("not set up yet") }
  : { className: "ok", textContent: L("ready") };
// what the rows at the external holder are made of; only the weight itself is written into them in place
let scaleWas = "";
const scaleSig = () => JSON.stringify(scales().map((c) => [c.id, c.name, c.on, c.spool, c.spool_new, c.online, c.cell, c.calibrated, c.at, c.why, c.step, c.pending, c.auto]));
const scaleNums = () => document.querySelectorAll("[data-scalerest]").forEach((el) => { const c = scaleOf(el.dataset.scalerest), g = c && scaleRest(c); if (g != null) el.textContent = scaleKg(c, g); });
// where it stands: "External spool holder · H2C" or on its own
const scalePlace = (c) => !c.at ? L("Stands on its own") : [overview?.printers?.length > 1 ? overview.printers.find((p) => p.id === c.at.printer)?.name : "", traySlot(c.at.slot, c.at.printer)].filter(Boolean).join(" · ");
function scaleRow(r, when, fw) {
  const st = scaleState(r), ok = st.className === "ok", g = scaleRest(r);
  const sp = r.spool ? { line: r.spool_name, hex: r.hex, ...(r.color || {}) } : null;
  const hangs = !ok ? "" : !r.on ? `<span class="sub">${esc(L("Nothing on it"))}</span>`
    : sp ? `<button type="button" class="scalesp" data-scalespool="${r.spool}">${sw(sp)}<span>${title(sp)}</span></button>`
    : `<span class="sub">${esc(L(r.spool_new ? "New spool: add it to storage, then it gets its weight." : r.at ? "Spool without a read tag: turn it until it beeps, or assign it at the external holder." : "Spool without a read tag: turn it until it beeps."))}</span>`;
  const big = ok && r.on ? (sp && g != null && r.why !== "empty" && r.why !== "too heavy" ? `<b>${scaleKg(r, g)}</b><small>${esc(L("Remaining"))}</small>` : r.grams != null ? `<b>${scaleKg(r, scaleAll(r))}</b><small>${esc(L("with spool"))}</small>` : "") : "";
  return `<li class="scalerow" data-wr="${esc(r.id)}"><span class="scaleico ${st.className}">${icon("pixxelscale")}</span><img class="scaleimg" src="static/neo${ok && r.on ? "" : "-empty"}.webp" width="499" height="640" alt=""><div class="grow"><b>${esc(r.name)}</b>
      <span class="sub"><span class="rtag ${st.className}">${esc(st.textContent)}</span><span class="scpl"> · ${esc(scalePlace(r))}</span>${!r.online && r.last_seen ? " · " + esc(L("last seen {0}", when(r.last_seen))) : ""}${r.fw ? ` · <span translate="no">v${esc(r.fw)}</span>` : ""}</span>
      ${hangs}${st.title ? `<span class="sub wrfw bad">${esc(st.title)}</span>` : ""}
      ${r.why === "too light" ? `<span class="sub wrfw bad">${esc(L("Lighter than its empty spool: check the empty spool weight of this filament, or zero the scale again."))}</span>` : ""}
      ${r.why === "too heavy" ? `<span class="sub wrfw bad">${esc(L("Heavier than a full spool: zero the scale again, or check the weights of this filament."))}</span>` : ""}
      ${r.why === "empty" ? `<span class="sub wrfw">${esc(L("This spool is marked as empty, its weight was not taken."))}</span>` : ""}
      ${r.pending ? `<span class="sub wrfw${r.pending.why === "heavier" ? " bad" : ""}">${esc(r.pending.why === "heavier" ? L("Heavier than in your stock: {0} instead of {1}. A spool only gets lighter.", gkg(r.pending.rest_g), gkg(r.pending.before_g)) : L("Not in your stock yet: {0} left on the scale.", gkg(r.pending.rest_g)))}</span>
        <span class="scalepend"><button type="button" class="small" data-scalewt="keep">${L(r.pending.why === "heavier" ? "Keep the stock" : "Don't take it")}</button><button type="button" class="small primary" data-scalewt="take">${L(r.pending.why === "heavier" ? "Take the weight" : "Take it")}</button></span>` : ""}
      ${r.why === "loaded" ? `<span class="sub wrfw">${esc(L("Filament loaded: the printer pulls on the spool, so the scale shows a little less. Your stock counts the prints off and takes the weight again a minute after unloading."))}</span>` : ""}
      ${r.nfc_missing || r.nfc_shaky ? `<span class="sub wrfw bad">${esc(r.nfc_missing ? L("Check the wires to the NFC module (PN532). The reader keeps looking for it.") : L("The wires to the NFC module (PN532) have a loose contact."))}</span>` : ""}
      ${fw}${r.online && r.calibrated === false && r.cell === "ok" ? `<button type="button" class="primary small scalego" data-scaleset="">${L("Set up the scale")}</button>` : ""}</div>
      ${big ? `<span class="scalebig${r.steady ? "" : " moving"}">${big}</span>` : ""}
      <span class="moremenu"><button type="button" class="morebtn small" aria-haspopup="menu" aria-label="${esc(L("More"))}" title="${esc(L("More"))}">•••</button><div class="menu" role="menu" hidden>
        <button type="button" role="menuitem" data-scaleset="place">${icon("home")}<span>${L("Where it stands")}</span><small>${esc(scalePlace(r))}</small></button>
        <button type="button" role="menuitem" data-scaleset="zero">${icon("sliders")}<span>${L("Zero and calibrate")}</span></button>
        <button type="button" role="menuitem" data-scalewg>${icon("pixxelscale")}<span>${L("Weighing")}</span><small>${esc(L(r.auto === false ? "Take the weight yourself" : "Takes the weight automatically"))}</small></button>
        <button type="button" role="menuitem" data-scaleprec>${icon("scale")}<span>${L("Accuracy")}</span><small>${esc(L("in steps of {0}", fmtW(r.step || 5)))}</small></button>
        ${r.ip ? `<a class="btn" role="menuitem" href="http://${esc(r.ip)}/" target="_blank" rel="noopener">${icon("globe")}<span>${L("Open the scale’s page")}</span></a>` : ""}
        <button type="button" role="menuitem" data-wrren>${icon("tag")}<span>${L("Rename")}</span></button><button type="button" role="menuitem" class="danger" data-wrdel>${icon("trash")}<span>${L("Remove")}</span></button></div></span></li>`;
}
// its weight every second while a window shows it: fn(state or null); returns what ends it
function scaleWatch(id, fn) {
  let on = true;
  (async () => { while (on) { let d = null; try { d = await api(`api/wreader/${id}/live`); } catch (e) {} if (on) fn(d); await new Promise((r) => setTimeout(r, 1000)); } })();
  return () => { on = false; };
}
// how finely it shows and enters the weight, and why not always to the gram; saved at once
function scalePrecision(id) {
  const c = scaleOf(id); if (!c) return;
  const opts = [[1, L("To the gram"), L("The number changes often.")], [5, L("Recommended"), L("Calm and fine enough.")], [10, L("Very calm"), L("Only shows larger changes.")]];
  const sh = ordSheet(L("Accuracy"), esc(L("In which steps should {0} show and enter the weight?", c.name)), `<div class="scaleat scaleprec" role="radiogroup" aria-label="${esc(L("Accuracy"))}">${opts.map(([n, t, s]) => `<button type="button" role="radio" data-step="${n}" aria-checked="${n === (c.step || 5)}"><b>${fmtW(n)}</b><span>${esc(t)}<small>${esc(s)}</small></span></button>`).join("")}</div>
      <div class="scalenowline" hidden><span class="sub">${L("On the scale now")}</span><b></b></div>
      <details class="scalewhy" open><summary>${L("Why not always to the gram?")}</summary><p>${esc(L("The load cell can measure to the gram. But each time you hang up a spool, it and the printed parts settle a little differently, and warmth and vibrations add to that. The same spool can therefore show several grams more or less."))}</p>
      <p>${esc(L("Steps of 5 g keep the number calm, and you lose nothing: 5 g of PLA are only about 1.7 m of filament."))}</p>
      <p>${esc(L("This changes only what is shown and entered, not how the scale measures. If the values are further apart, check that the load cell is firmly in place and that the spool hangs freely."))}</p></details>`,
    `<span class="grow"></span><button class="primary" data-ox>${L("Done")}</button>`, "scaledlg");
  const w = sh.wrap, line = w.querySelector(".scalenowline");
  let d = null;
  const draw = () => { const on = d?.online && d.on && d.calibrated && d.grams != null; line.hidden = !on; if (on) line.querySelector("b").textContent = scaleKg(d, scaleAll(d)); };
  const stop = scaleWatch(id, (x) => { d = x; draw(); });
  sh.then(() => { stop(); drawWreaders(); });
  w.onclick = async (e) => {
    if (e.target === w || e.target.closest("[data-ox]")) return sh.close(null);
    const b = e.target.closest("[data-step]"); if (!b) return;
    try { await api(`api/wreader/${id}`, { method: "PATCH", body: { step: +b.dataset.step } }); } catch (x) { return toast(tr(x.message)); }
    w.querySelectorAll("[data-step]").forEach((x) => x.setAttribute("aria-checked", x === b));
    if (d) { d.step = +b.dataset.step; draw(); }
  };
}
// the weight that waits is taken or not, or the one just taken is undone (scales.take, keep_books, undo)
async function scaleWeight(id, what, spool = 0) {
  try { await api(`api/wreader/${id}/weight/${what}?spool=${spool}`, { method: "POST" }); } catch (e) { toast(tr(e.message)); return false; }
  if (what === "undo") toast(L("Weight undone."));
  await refresh();
  return true;
}
// a spool was weighed (live.js, "weighed"): taken, waiting (auto off) or heavier than in the books
const wgSigned = (g) => `${g > 0 ? "+" : g < 0 ? "−" : "±"}${gkg(Math.abs(g))}`;
function scaleWeighed(msg) {
  const sp = msg.spool, c = scaleOf(msg.scale) || { name: msg.by, at: msg.at }, heavy = msg.state === "heavier", taken = msg.state === "taken";
  if (msg.popup === false) {
    const name = `${sp.line} ${cname(sp)}`;
    if (taken) return toast(msg.at ? L("{0} now hangs on {1}: {2} left ({3} %)", name, scalePlace(msg), gkg(msg.rest_g), msg.pct) : L("{0}: {1} left ({2} %)", name, gkg(msg.rest_g), msg.pct),
      msg.undo ? { label: L("Undo"), run: () => scaleWeight(msg.scale, "undo", sp.id) } : undefined);
    return toast(L(heavy ? "{0}: {1} on the scale, heavier than in your stock." : "{0}: {1} on the scale, not in your stock yet.", name, gkg(msg.rest_g)), { label: L("Take it"), run: () => scaleWeight(msg.scale, "take", sp.id) }, 30000);
  }
  document.querySelectorAll(".scalewg").forEach((x) => x.closest(".dlgwrap")?.remove());
  const diff = msg.before_g == null ? null : msg.rest_g - msg.before_g, slot = sp.slot_id || "";
  const tiles = (heavy ? kTile(L("Scale"), gkg(msg.rest_g), "wgbig wgup", L("Remaining")) : kTile(L("Remaining"), gkg(msg.rest_g), "wgbig", `${msg.pct} %`))
    + (msg.before_g == null ? "" : kTile(L(taken ? "Before" : "In your stock"), gkg(msg.before_g), "", taken ? L("in your stock") : L("Remaining")))
    + (diff == null ? "" : kTile(L("Difference"), wgSigned(diff), diff > 0 ? "wgup" : diff < 0 ? "wgdown" : "", diff < 0 ? L("used") : diff > 0 ? L("more") : ""));
  const note = taken ? `<div class="wgst ok"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m8 12.5 2.8 2.8L16.5 9"/></svg><div><b>${esc(L("Taken into your stock"))}</b></div></div>${msg.undo ? `<div class="wgbar"><i></i></div>` : ""}`
    : heavy ? `<div class="wgst warn">${icon("alert")}<div><b>${esc(L("A spool only gets lighter"))}</b><p class="sub">${esc(L("Does the spool rub, is an end cap missing or does something hang on it? If all is fine, take the weight."))}</p></div></div>`
    : `<div class="wgst">${icon("info")}<div><b>${esc(L("Not in your stock yet"))}</b><p class="sub">${esc(L("With this scale you take the weight yourself."))}</p></div></div>`;
  const acts = taken ? `${msg.undo ? `<button data-wg="undo">${L("Undo")}</button>` : ""}<span class="grow"></span><button class="primary" data-ox>${L("Done")}</button>`
    : heavy ? `<button data-wg="take">${L("Take the weight")}</button><span class="grow"></span><button class="primary" data-wg="keep">${L("Keep the stock")}</button>`
    : `<button data-wg="keep">${L("Don't take it")}</button><span class="grow"></span><button class="primary" data-wg="take">${L("Take it")}</button>`;
  const sh = ordSheet(L(heavy ? "Heavier than expected" : "Spool weighed"), "", `<div class="wgtop"><img src="static/neo.webp" width="499" height="640" alt=""><div><b>${esc(c.name || "PixxelScale")}</b><span class="sub">${esc(scalePlace(c))}</span></div></div>
      <div class="wgsp">${sw(sp)}<div><b>${esc(sp.line)}</b><span class="sub">${esc([cname(sp), slot ? `${T("amsHome")} ${slot}` : ""].filter(Boolean).join(" · "))}</span></div></div>
      <div class="kpis ordkpis wgk">${tiles}</div>${note}`, acts, "scaledlg scalewg");
  const w = sh.wrap;
  w.querySelector(".wgbar i")?.addEventListener("animationend", () => sh.close(null));      // taken: it closes by itself (paused while pointed at)
  w.onclick = async (e) => {
    if (e.target === w || e.target.closest("[data-ox]")) return sh.close(null);
    const b = e.target.closest("[data-wg]"); if (!b) return;
    b.disabled = true;
    if (await scaleWeight(msg.scale, b.dataset.wg, sp.id)) sh.close(null); else b.disabled = false;
  };
}
// per scale: take the weight by itself, the window when weighed, from how much heavier it asks; saved at once
function scaleWeighing(id) {
  const c = scaleOf(id); if (!c) return;
  const row = (k, t, s, on) => `<label class="optrow"><span>${esc(t)}<small>${esc(s)}</small></span><span class="tgl"><input type="checkbox" role="switch" data-wgset="${k}"${on ? " checked" : ""}><span class="tglui" aria-hidden="true"></span></span></label>`;
  const sh = ordSheet(L("Weighing"), "", `<div class="wgtop"><img src="static/neo.webp" width="499" height="640" alt=""><div><b>${esc(c.name)}</b><span class="sub">${esc(scalePlace(c))}</span></div></div>
      <div class="optcard wgopt">${row("auto", L("Take the weight automatically"), L("Off: the scale only shows the weight. It goes into your stock with “Take it”."), c.auto !== false)}
      ${row("popup", L("Show a window when weighed"), L("Off: only a short note at the bottom."), c.popup !== false)}
      <label class="optrow"><span>${esc(L("Ask from"))}<small>${esc(L("This much heavier than in your stock before PixxelSpool asks."))}</small></span><select data-wgset="ask_g" aria-label="${esc(L("Ask from"))}">${(c.asks || [10, 15, 25, 50]).map((n) => `<option value="${n}"${n === (c.ask_g || 15) ? " selected" : ""}>+${esc(gkg(n))}</option>`).join("")}</select></label></div>`,
    `<span class="grow"></span><button class="primary" data-ox>${L("Done")}</button>`, "scaledlg scalewgset");
  const w = sh.wrap;
  sh.then(() => drawWreaders());
  w.onclick = (e) => { if (e.target === w || e.target.closest("[data-ox]")) sh.close(null); };
  w.onchange = async (e) => {
    const x = e.target.closest("[data-wgset]"); if (!x) return;
    const k = x.dataset.wgset, v = k === "ask_g" ? +x.value : x.checked;
    try { await api(`api/wreader/${id}`, { method: "PATCH", body: { [k]: v } }); } catch (err) { toast(tr(err.message)); if (k !== "ask_g") x.checked = !v; return; }
    await refresh();
  };
}
// the window to set it up: where it stands, zero, calibrate. at: open at this step ("place", "zero"), empty = from the start
function setupScale(id, at = "") {
  const holders = (overview?.ams || []).filter(isExt), steps = ["place", "zero", "cal", "done"], cur = scaleOf(id)?.at;
  if (cur && !holders.some((h) => h.printer === cur.printer && h.name === cur.slot)) holders.push({ printer: cur.printer, name: cur.slot, printer_name: overview?.printers?.find((p) => p.id === cur.printer)?.name || "" });     // its printer is off
  let step = at === "zero" || !at && !holders.length ? 1 : 0, d = null, busy = "", err = "", grams = pref("scaleCal", "1000"), sent = 0;
  const sh = ordSheet(scaleOf(id)?.name || "PixxelScale", "", `<ol class="scalesteps" aria-hidden="true">${[L("Place"), L("Zero"), L("Calibrate"), L("Done")].map((t) => `<li><i></i><span>${esc(t)}</span></li>`).join("")}</ol>
      <div class="scalelive"><div class="scalepic">${SCALE_PIC}</div><div class="scalenow"><b>–</b><span class="sub"></span></div></div><div class="scalebody"></div>`,
    `<button data-sback>${L("Back")}</button><span class="grow"></span><button class="primary" data-snext></button>`, "scaledlg");
  const w = sh.wrap, q = (x) => w.querySelector(x);
  const stop = scaleWatch(id, (x) => { d = x; tick(); });
  sh.then(() => { stop(); drawWreaders(); });
  const where = (h) => h ? { printer: h.printer, slot: h.name } : null, same = (a, b) => (a?.printer || "") === (b?.printer || "") && (a?.slot || "") === (b?.slot || "");
  const body = (s) => {
    const now = (d || scaleOf(id))?.at || null;
    if (s === "place") return `<h4>${L("Where does it stand?")}</h4><div class="scaleat" role="radiogroup">
      ${holders.map((h, i) => `<button type="button" role="radio" data-sat="${i}" aria-checked="${same(now, where(h))}"><span class="sapic">${printerPic((printerData?.printers || []).find((p) => p.id === h.printer))}</span><span><b>${esc(h.printer_name || overview?.printers?.find((p) => p.id === h.printer)?.name || L("Printer"))}</b><small>${esc(traySlot(h.name, h.printer))}</small></span></button>`).join("")}
      <button type="button" role="radio" data-sat="-1" aria-checked="${!now}"><span class="sapic">${icon("pixxelscale")}</span><span><b>${L("On its own")}</b><small>${L("Table or wall")}</small></span></button></div>
      <p class="sub">${esc(now ? L("PixxelSpool then knows which spool hangs there and what is left.") : L("Hang a spool on it, it is weighed, then put it away again."))}</p>`;
    // the pictures: table stand, pink cover and the axle in one piece (from the CAD files)
    const pics = (...c) => `<div class="scalepics">${c.map(([f, t, n], i) => `<figure><img src="static/scale-${f}.webp" width="520" height="390" alt=""><figcaption><b><i>${i + 1}</i>${esc(t)}</b><small>${esc(n)}</small></figcaption></figure>`).join("")}</div>`;
    if (s === "zero") return `<h4>${L("Empty the scale")}</h4>${pics(["off", L("Take the spool off"), L("Lift it over the lip at the front.")], ["zero", L("Leave the axle empty"), L("Nothing hangs on it, nothing touches it.")])}
      <p class="sub">${esc(L("Do this again whenever you move the scale to another place."))}</p>`;
    if (s === "cal") return `<h4>${L("Hang up a weighed spool")}</h4>${pics(["weigh", L("Weigh only the spool"), L("On a kitchen scale.")], ["hang", L("Hang it on the scale"), L("It hangs freely and touches only the axle.")])}
      <p class="sub">${esc(L("The fuller the spool, the better. No kitchen scale? Hang an unopened 1 kg pack of sugar or flour on it in a bag. With its packaging that is about 1010 g."))}</p>
      <label class="kpi scalecal"><span class="sub">${L("Reference weight")}</span><span class="kin"><input id="scaleg" inputmode="decimal" value="${esc(inW(+grams))}"><span class="sub">${WSYM()}</span></span></label>`;
    return `<h4>${L("The scale is ready")}</h4><p>${esc((d || scaleOf(id))?.at ? L("Hang a spool on it and turn it slowly until it beeps. PixxelSpool then assigns it to the holder, enters what is left and reminds you to put it back once you take it off.") : L("Hang a spool on it and turn it slowly until it beeps. PixxelSpool then enters what is left."))}</p>`;
  };
  let shown = -1, moved = 0;
  const draw = () => {
    w.querySelectorAll(".scalesteps li").forEach((li, i) => { li.className = i < step ? "ok" : i === step ? "on" : ""; });
    // every step lies in the same place, the others unseen: the window keeps its size, the steps fade into each other
    const box = q(".scalebody"), was = shown >= 0 && shown !== step ? box.querySelector(".sbnow") : null, dir = step > shown ? 1 : -1;
    box.innerHTML = steps.filter((s) => s !== steps[step]).map((s) => `<div class="sbsize" aria-hidden="true" inert>${body(s).replace(/ (id|role|data-sat)="[^"]*"/g, "")}</div>`).join("") + `<div class="sbnow">${body(steps[step])}</div>`;
    if (was && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      was.className = "sbold"; was.inert = true; was.querySelectorAll("[id]").forEach((x) => x.removeAttribute("id")); box.append(was);
      was.animate([{ opacity: 1 }, { opacity: 0, transform: `translateX(${-14 * dir}px)` }], { duration: 160, easing: "ease-in", fill: "forwards" }).onfinish = () => was.remove();
      box.querySelector(".sbnow").animate([{ opacity: 0, transform: `translateX(${18 * dir}px)` }, { opacity: 1, transform: "none" }], { duration: 280, delay: 110, easing: "cubic-bezier(.2,.8,.2,1)", fill: "backwards" });
      q(".scalenow").animate([{ opacity: 0 }, { opacity: 1 }], { duration: 320 });
    }
    if (shown !== step) moved = Date.now();
    shown = step; q(".scalelive").dataset.step = steps[step]; q("[data-sback]").classList.toggle("gone", !step || step === 3); tick();
    q("#scaleg")?.addEventListener("input", (e) => { const v = outW(plainNum(e.target.value)); if (v) { grams = String(v); setPref("scaleCal", grams); } tick(); });
  };
  const tick = () => {
    const c = d || scaleOf(id) || {}, st = scaleState(c), bad = st.className === "bad", o = d?.order, num = q(".scalenow b"), note = q(".scalenow .sub"), next = q("[data-snext]");
    if (busy && o && o.do === busy && o.state !== "waiting" && Date.now() - sent > 1200) {
      const ok = o.state === "ok"; err = ok ? "" : busy === "zero" ? L("That did not work: the weight was not steady. Leave the scale alone for a moment and try again.") : L("That did not work. Is something hanging on it, and was it empty when you set it to zero?");
      busy = ""; if (ok) { step++; return draw(); }
    }
    // PixxelSpool was restarted meanwhile: the order is gone
    if (busy && d && !o && Date.now() - sent > 4000) { busy = ""; err = L("That did not work. Please try again."); }
    // lighter than at zero: something hung on it or touched it while it was zeroed
    const lacks = c.online && !bad && c.steady && c.grams < -15 && step === 2;
    // before it is calibrated its grams mean nothing yet
    const real = c.calibrated && step !== 2;
    const txt = !c.online || bad ? "–" : lacks && !busy ? "!" : !step ? "✓" : real && c.grams != null ? fmtW(c.grams) : c.steady && !busy ? "✓" : "";
    num.classList.toggle("moving", !!txt && !c.steady && step > 0);
    if (txt) num.textContent = txt; else if (!num.querySelector(".settle")) num.innerHTML = '<span class="settle" aria-hidden="true"><i></i><i></i><i></i></span>';      // drawn once: the wave does not start over with every value
    note.textContent = !c.online ? L("The scale is not reachable right now") : bad ? `${st.textContent}. ${st.title}` : busy ? L("Waiting until the weight is steady …") : err || lacks && L("Lighter than at zero: go back and zero it again") || L(!step ? "connected" : c.steady ? "steady" : "settling down");
    note.classList.toggle("bad", bad || (!!err || lacks) && !busy || !c.online);
    const g = outW(plainNum(q("#scaleg")?.value ?? ""));
    next.textContent = [L("Next"), L("Set to zero"), L("Calibrate"), L("Done")][step]; next.classList.toggle("busy", !!busy);
    next.disabled = !!busy || (step === 1 || step === 2) && (!c.online || bad) || step === 2 && !(g >= 100 && g <= 5000);
  };
  w.onclick = async (e) => {
    if (e.target === w && !busy || e.target.closest("[data-ox]")) return sh.close(null);
    const p = e.target.closest("[data-sat]");
    if (p) {
      try { await api(`api/wreader/${id}`, { method: "PATCH", body: { at: where(holders[+p.dataset.sat]) } }); if (d) d.at = where(holders[+p.dataset.sat]); await refresh(); } catch (x) { toast(tr(x.message)); }
      return draw();
    }
    if (shown >= 0 && Date.now() - moved < 450) return;      // the second click of a double click meant the step before
    if (e.target.closest("[data-sback]")) { if (step) step--; err = busy = ""; return draw(); }
    if (!e.target.closest("[data-snext]")) return;
    if (step === 3) return sh.close(true);
    if (!step) { if (at === "place") return sh.close(true); step = 1; return draw(); }
    // it was set up before and still shows a weight (with a wrong zero point: not clearly less than nothing)
    const c = d || scaleOf(id) || {};
    const asks = step === 1 && (c.calibrated || c.zero_off) && c.grams > (c.zero_off ? -50 : 50);
    if (asks && !await askConfirm(L("It still shows a weight. If something hangs on it while it is set to zero, every weight is wrong afterwards."), { title: L("Is the scale empty?"), ok: L("Yes, it is empty") })) return;
    // far from the last calibration: mostly a wrong number, or the spool rubs somewhere
    const g = Math.round(outW(plainNum(q("#scaleg")?.value ?? ""))), off = step === 2 && c.calibrated && !c.zero_off && c.steady && c.grams != null ? Math.round(Math.abs(c.grams - g) * 100 / g) : 0;
    if (off >= 4 && !await askConfirm(L("This weight is {0} % away from the last calibration. Check the number, and that the spool hangs freely.", off), { title: L("Is the weight right?"), ok: L("Yes, calibrate") })) return;
    busy = step === 1 ? "zero" : "calibrate"; err = ""; sent = Date.now(); tick();
    try { await api(`api/wreader/${id}/scale`, { method: "POST", body: { do: busy, ...(asks ? { empty: true } : {}), ...(busy === "calibrate" ? { g } : {}) } }); }
    catch (x) { busy = ""; err = tr(x.message); tick(); }
  };
  draw();
}
// the neo from the front, drawn: housing, hub and the spool on it (the spool is hidden while it is zeroed)
const SCALE_PIC = `<img src="static/neo-empty.webp" width="499" height="640" alt=""><img class="scsp" src="static/neo.webp" width="499" height="640" alt="">`;
// wireless readers (ESP32 + PN532 over Wi-Fi): list, pairing code, rename, remove
let wrCodeT = null;
// the wiring test came with firmware 0.5.4
const wrTest = (fw) => { const v = (String(fw).match(/\d+/g) || []).slice(0, 3).map(Number); return (v[0] || 0) * 1e6 + (v[1] || 0) * 1e3 + (v[2] || 0) >= 5004; };
async function drawWreaders() {
  let d; try { d = await api("api/wreader"); } catch (e) { return; }
  const when = (ts) => ago(new Date(ts * 1000).toISOString());
  $("#wrScale").href = `${d.installer}#device=scale&lang=${LANG}`;
  $("#wrWiring").href = `${d.installer}#device=reader&lang=${LANG}`;      // the page starts with the configurator (parts), wiring below
  const sleepOpt = (r) => d.sleep_choices.map((m) => `<option value="${m}" ${r.sleep_min === m ? "selected" : ""}>${m ? esc(L("after {0} min", m)) : esc(L("never"))}</option>`).join("");
  const fwLine = (r) => r.update_phase === "waiting" ? `<span class="sub wrfw">${esc(r.kind === "scale" ? L(r.online ? "Update ordered: the scale picks it up within a few seconds." : "Update ordered, but the scale is disconnected. Check its power supply.") : L("Update ordered: the reader picks it up at its next check-in (within 30 s, or press its button)."))}</span>`
    : r.update_phase ? `<span class="sub wrfw">${esc(L(r.kind === "scale" ? "The scale is installing the new firmware (started {0}). It restarts by itself, this takes about a minute." : "The reader is installing the new firmware (started {0}). It restarts by itself, this takes about a minute.", when(r.update_since)))}</span>`
    : r.update_result === "ok" && !r.fw_update ? `<span class="sub wrfw ok">✓ ${esc(L("Firmware updated to v{0}.", r.fw))}</span>`
    : r.update_result === "failed" && r.fw_update && r.fw_ota ? `<span class="sub wrfw bad">${esc(L(r.kind === "scale" ? "The update did not arrive: the scale still runs v{0}." : "The update did not arrive: the reader still runs v{0}.", r.fw))} <button class="small" data-wrota>${L("Try again")}</button></span>`
    : r.fw_update && r.fw_ota ? `<span class="sub wrfw">${esc(L("New firmware {0} available.", r.fw_latest))} <button class="small" data-wrota>${L("Update over Wi-Fi")}</button>${r.online || !r.asleep ? "" : ` ${esc(L("(press its button first)"))}`}</span>`
    : r.fw_update ? `<span class="sub wrfw">${esc(L("New firmware {0} available: install it again with “Install firmware”.", r.fw_latest))}</span>` : "";
  const listHtml = d.readers.length ? `<ul class="pklist wrlist">${d.readers.map((r) => r.kind === "clock" ? clockRow(r, when, fwLine(r)) : r.kind === "scale" ? scaleRow(r, when, fwLine(r)) : `<li data-wr="${esc(r.id)}"><span class="scaleico">${icon("nfc")}</span><div class="grow"><b>${esc(r.name)}</b>
      <span class="sub">${r.online ? `<span class="rtag ok">${L("online")}</span>${r.nfc_missing ? ` <span class="rtag bad" title="${esc(L("Check the wires to the NFC module (PN532). The reader keeps looking for it."))}">${L("NFC module not found")}</span>` : r.nfc_shaky ? ` <span class="rtag warn">${L("Loose contact")}</span>` : ""}` : r.asleep ? L("asleep") : L("disconnected")}${r.battery != null ? ` · <span class="pbat ${r.battery_old ? "old" : ""} ${r.battery <= 20 && !r.charging ? "low" : ""}" ${r.battery_old ? `title="${esc(L("last known value"))}"` : ""}>${esc(L("Battery {0} %", r.battery))}</span>` : ""}${r.charging ? " · " + L("charging") : ""}${r.no_battery ? " · " + L("on a power supply") : ""}${!r.online && r.last_seen ? " · " + esc(L("last seen {0}", when(r.last_seen))) : ""}${r.fw ? ` · <span translate="no">v${esc(r.fw)}</span>` : ""}</span>
      ${(r.nfc_missing || r.nfc_shaky) ? `<span class="sub wrfw bad">${esc(r.nfc_missing ? L("Check the wires to the NFC module (PN532). The reader keeps looking for it.") : L("The wires to the NFC module (PN532) have a loose contact."))}${r.ip && wrTest(r.fw) ? ` ${esc(L("To find the wire, press “Wiring test” on the reader’s page and move one wire after the other: it beeps at every dropout."))} <a href="http://${esc(r.ip)}/" target="_blank" rel="noopener">${L("Open reader page")}</a>` : ""}</span>` : ""}
      ${fwLine(r)}
      <label class="wrsleep sub">${L("Sleep")} <select data-wrsleep>${sleepOpt(r)}</select></label></div>
      <span class="moremenu"><button type="button" class="morebtn small" aria-haspopup="menu" aria-label="${esc(L("More"))}" title="${esc(L("More"))}">•••</button><div class="menu" role="menu" hidden>
        ${r.ip ? `<a class="btn" role="menuitem" href="http://${esc(r.ip)}/" target="_blank" rel="noopener">${icon("globe")}<span>${L("Open reader page")}</span>${r.online || !r.asleep ? "" : `<small>${esc(L("The reader is asleep: press its button first, then its page opens."))}</small>`}</a>` : ""}
        <button type="button" role="menuitem" data-wrren>${icon("tag")}<span>${L("Rename")}</span></button><button type="button" role="menuitem" class="danger" data-wrdel>${icon("trash")}<span>${L("Remove")}</span></button></div></span></li>`).join("")}</ul>` : "";
  // only redraw what changed: live messages call this often, a redraw would close an open menu (see #50/#59)
  const listChanged = $("#wrList").dataset.h !== listHtml;
  if (listChanged) { $("#wrList").innerHTML = listHtml; $("#wrList").dataset.h = listHtml; }
  const box = $("#wrCode"), on = d.code_active && wrCodeShown;
  box.hidden = !on; $("#wrAuto").hidden = $("#wrActions").hidden = $("#wrClock").hidden = on;
  $("#wrNew").textContent = d.readers.length ? L("Another device") : L("No device paired yet"); $("#wrPair").classList.toggle("primary", !d.readers.length);
  if (on && !box.querySelector(`[data-code="${wrCodeShown}"]`)) {
    box.innerHTML = `<div class="wrcodebox" data-code="${esc(wrCodeShown)}"><div class="wrfind" role="status"></div><div class="wrfoot"><details class="wrhand"><summary>${L("Enter it by hand")}</summary><span class="sub">${L("Pairing code:")}</span> <b class="wrcode" translate="no">${esc(wrCodeShown)}</b> <button type="button" class="small" data-wrcopy>${L("Copy")}</button>
      <ol class="sub wrsteps"><li>${L("Open the reader's own page in the browser (the installer and your router show its address).")}</li>
        <li>${L("Enter the PixxelSpool address:")} ${d.addresses.map((a) => `<code translate="no">${esc(a)}</code>`).join(` <span class="sub">${L("or")}</span> `)}</li>
        <li>${L("Then enter this code. A rising melody means paired.")}</li></ol>
      <p class="sub">${L("The code is valid for 10 minutes.")}</p></details><button type="button" class="small" id="wrCancel">${L("Cancel")}</button></div></div>`;
    box.querySelector("[data-wrcopy]").onclick = () => copyText(wrCodeShown);
    $("#wrAuto").innerHTML = ""; findWreaders();
    $("#wrCancel").onclick = async () => { wrCodeShown = ""; await api("api/wreader/code", { method: "POST", body: { cancel: true } }).catch(() => {}); drawWreaders(); };
  } else if (!on) {
    if (wrCodeShown && d.code_burned) toast(L("The pairing code was entered wrong too often and no longer works. Make a new one."));   // SIC-5
    wrCodeShown = ""; box.innerHTML = "";
  }
  wrData = d; drawDevs(); wrOnly();
  if (!listChanged) return;
  $("#wrList").querySelectorAll("[data-scaleset]").forEach((btn) => btn.onclick = () => setupScale(btn.closest("li").dataset.wr, btn.dataset.scaleset));
  $("#wrList").querySelectorAll(".clockimg").forEach((c) => clockPixels(!!clockOf(c.closest("[data-wr]")?.dataset.wr)?.wide).then((px) => clockDraw(c, px, "clock", 30)));
  $("#wrList").querySelectorAll("[data-clockset]").forEach((btn) => btn.onclick = () => setupClock(btn.closest("li").dataset.wr));
  $("#wrList").querySelectorAll("[data-clocktest]").forEach((btn) => btn.onclick = () => testClock(btn.closest("li").dataset.wr));
  $("#wrList").querySelectorAll("[data-ngedit]").forEach((btn) => btn.onclick = () => addNgClock(btn.closest("li").dataset.wr));
  $("#wrList").querySelectorAll("[data-scaleprec]").forEach((btn) => btn.onclick = () => scalePrecision(btn.closest("li").dataset.wr));
  $("#wrList").querySelectorAll("[data-scalewg]").forEach((btn) => btn.onclick = () => scaleWeighing(btn.closest("li").dataset.wr));
  $("#wrList").querySelectorAll("[data-scalewt]").forEach((btn) => btn.onclick = () => scaleWeight(btn.closest("li").dataset.wr, btn.dataset.scalewt));
  $("#wrList").querySelectorAll("[data-scalespool]").forEach((btn) => btn.onclick = async () => showSpool(await api(`api/spools/${btn.dataset.scalespool}`)));
  $("#wrList").querySelectorAll("[data-wrsleep]").forEach((sel) => sel.onchange = async () => {
    try { await api(`api/wreader/${sel.closest("li").dataset.wr}`, { method: "PATCH", body: { sleep_min: +sel.value } }); } catch (e) { toast(e.message); }
    drawWreaders();
  });
  $("#wrList").querySelectorAll("[data-wrdel]").forEach((btn) => btn.onclick = async () => {
    const li = btn.closest("li"), name = li.querySelector("b").textContent;
    if (!await askConfirm(L(clockOf(li.dataset.wr) ? "Remove “{0}”? The clock then shows only its own apps again." : scaleOf(li.dataset.wr) ? "Remove “{0}”? To use the scale again, pair it again." : "Remove the wireless reader “{0}”? To use it again, pair it again.", name), { ok: L("Remove"), danger: true })) return;
    try { await api(`api/wreader/${li.dataset.wr}`, { method: "DELETE" }); drawWreaders(); } catch (e) { toast(e.message); }
  });
  // #129: the reader fetches the new firmware itself with its next hello
  $("#wrList").querySelectorAll("[data-wrota]").forEach((btn) => btn.onclick = async () => {
    btn.disabled = true;
    try { await api(`api/wreader/${btn.closest("li").dataset.wr}/update`, { method: "POST" }); drawWreaders(); }
    catch (e) { btn.disabled = false; toast(tr(e.message)); }
  });
  $("#wrList").querySelectorAll("[data-wrren]").forEach((btn) => btn.onclick = async () => {
    const li = btn.closest("li"), name = await ask(L(clockOf(li.dataset.wr) ? "New name for the clock:" : scaleOf(li.dataset.wr) ? "New name for the scale:" : "New name for the reader:"), { input: { value: li.querySelector("b").textContent } });
    if (name == null || !name.trim()) return;
    try { await api(`api/wreader/${li.dataset.wr}`, { method: "PATCH", body: { name } }); drawWreaders(); } catch (e) { toast(e.message); }
  });
}
// readers, scales and clocks in the home network: found by themselves, paired with one click. In the box of "Pair a
// device" with everything around it; quiet: under the list as soon as the window opens, only when there is something new
async function findWreaders(box = $("#wrCode .wrfind"), { quiet = false, only = "", done = null } = {}) {
  if (!box) return;
  const run = box._run = {};
  box.innerHTML = quiet ? "" : `<p class="wrseek"><span class="spin" aria-hidden="true"></span>${L("Looking for devices in your network …")}</p>`;
  let list = []; try { list = (await api("api/wreader/find", { method: "POST", body: {} })).devices; } catch (e) { /* by hand, below */ }
  if (!box.isConnected || box._run !== run) return;
  if (only) list = list.filter((d) => d.kind === only);
  if (quiet) list = list.filter((d) => !d.paired);
  if (quiet && !list.length) return;
  const ico = { scale: "pixxelscale", clock: "pixelclock" }, what = (d) => d.kind === "scale" ? "PixxelScale neo" : d.kind === "clock" ? "AWTRIX NG" : L("NFC reader");
  box.innerHTML = `<div class="wrfhead"><b>${list.length ? L("Found in your network") : L("No new device found")}</b>${quiet ? "" : `<button type="button" class="small wragain">${L("Search again")}</button>`}</div>` + (list.length ? `<ul class="pklist wrfound">${list.map((d) => `<li data-found="${esc(d.name)}"><span class="scaleico">${icon(ico[d.kind] || "nfc")}</span><div class="grow"><b translate="no">${esc(what(d))}</b>
      <span class="sub" translate="no">${esc(d.kind === "clock" ? d.title : d.title.split(" ").pop())} · <span class="nb">${esc(d.ip)}</span></span>${d.paired ? `<span class="sub">${esc(L("paired with another PixxelSpool"))}</span>` : d.known ? `<span class="sub">${esc(L("has a new address"))}</span>` : ""}</div><button type="button" class="small ${d.paired ? "" : "primary"}">${L(d.kind === "clock" && !d.known ? "Add" : "Pair")}</button></li>`).join("")}</ul>`
    : only === "clock" ? "" : `<p class="sub">${L("Is it switched on and in the same Wi-Fi? A reader on a battery sleeps: press its button first.")}</p>`);
  if (!quiet) box.querySelector(".wragain").onclick = () => findWreaders(box, { quiet, only, done });
  const hand = box.parentNode.querySelector(".wrhand"); if (!list.length && hand) hand.open = true;
  box.querySelectorAll("[data-found] button").forEach((btn) => btn.onclick = async () => {
    const d = list.find((x) => x.name === btn.closest("li").dataset.found), was = btn.textContent;
    if (d.paired && !await askConfirm(L("This device is paired with another PixxelSpool. Pair it here instead?"), { ok: L("Pair") })) return;
    box.querySelectorAll("button").forEach((b) => (b.disabled = true)); btn.textContent = L("Pairing …");
    try {
      const r = await api("api/wreader/find/pair", { method: "POST", body: { name: d.name } });
      if (d.kind === "clock") toast(L("{0} is added. “Test the display” shows how it looks.", r.name)); else toast(L("{0} is paired.", r.name));
      btn.closest("li").remove(); if (!box.querySelector("li")) box.innerHTML = ""; box.querySelectorAll("button").forEach((b) => (b.disabled = false));
      if (d.kind === "clock" && wrCodeShown) { wrCodeShown = ""; await api("api/wreader/code", { method: "POST", body: { cancel: true } }).catch(() => {}); }
      done?.(); await drawWreaders(); if (d.kind === "clock" && !d.known && !wiz.open) setupClock(r.id);
    } catch (e) {
      toast(tr(e.message));
      if (d.kind === "clock") { done?.(); addNgClock(d.known || "", d.ip); }        // it asks for a user name and password
      if (box.isConnected) { box.querySelectorAll("button").forEach((b) => (b.disabled = false)); btn.textContent = was; }
    }
  });
}
let wrCodeShown = "";
$("#wrNg").onclick = () => addNgClock();
$("#wrPair").onclick = async () => {
  try { const r = await api("api/wreader/code", { method: "POST", body: {} }); wrCodeShown = r.code; } catch (e) { toast(e.message); return; }
  clearTimeout(wrCodeT); wrCodeT = setTimeout(drawWreaders, 601000);    // hide the code once it has run out
  drawWreaders();
};
// web installer (GitHub Pages, needs https for USB): flashes the reader and sets it up over the cable.
// Address and a fresh pairing code go in the #fragment, which the browser does not send to GitHub.
$("#wrInstall").onclick = async () => {
  const device = await ask(L("What do you want to install it on?"), { title: L("Install firmware"), choices: [{ label: L("NFC reader"), value: "reader" }, { label: "PixxelScale neo", value: "scale" }] });
  if (!device) return;
  const win = window.open("about:blank", "_blank");   // open now: a window opened after an await gets blocked
  try {
    if (!wrCodeShown) {
      const r = await api("api/wreader/code", { method: "POST", body: {} }); wrCodeShown = r.code;
      clearTimeout(wrCodeT); wrCodeT = setTimeout(drawWreaders, 601000);
    }
    const d = await api("api/wreader");
    const frag = new URLSearchParams({ server: d.addresses[0] || location.origin, code: wrCodeShown, lang: LANG, device });
    if (win) { win.opener = null; win.location = d.installer + "#" + frag; }
  } catch (e) { win?.close(); toast(e.message); }
  drawWreaders();
};
drawWreaders();
document.querySelectorAll("[data-rmode]").forEach((b) => (b.onclick = () => saveSettings({ reader: b.dataset.rmode })));
$("#setScanPause").onchange = () => { const v = parseFloat(String($("#setScanPause").value).replace(",", ".")); if (!isNaN(v)) saveSettings({ scan_pause_ms: Math.round(v * 1000) }); };
$("#setLogRows").onchange = async () => { await saveSettings({ log_rows: $("#setLogRows").value }); drawLog(); };
document.querySelectorAll("[data-cam]").forEach((b) => (b.onclick = async () => {
  const m = b.dataset.cam;
  if (m === "max" && (SET().camera || "off") !== "max" && !await askConfirm(esc(L("Max shows every camera frame, up to 30 per second. This needs much more computing power, so PixxelSpool may become slower. Turn it on anyway?")) + (overview?.host?.kind === "pi" ? `<span class="dlgnote">${esc(L("The Pi gets noticeably warmer. A heatsink with a fan (e.g. the official Active Cooler) is recommended, otherwise it throttles itself when hot."))}</span>` : ""), { ok: L("Turn on anyway"), warn: true, html: true, title: L("Needs more computing power") })) return;
  for (const b of [cam.box, cam.pipBox]) if (b) b._s.want = false;
  await saveSettings({ camera: m }); syncCam();
}));
// While the setup assistant shows the reader step, scans are only shown there (nothing is booked into storage).
// There is no button for it: the reader is always active, the test mode is renewed until the step is left.
async function setReaderTest(on) {
  readerTest.on = on; clearTimeout(readerTest.t);
  try { await api("api/reader/test", { method: "POST", body: { on } }); } catch (e) { toast(e.message); }
  const box = $("#readertest"); box.hidden = !on; box.classList.remove("hit");
  box.innerHTML = `<b>${L("Put a spool on the reader.")}</b> <span class="sub">${L("Nothing is booked into storage.")} ${T("tagUnderLogo")}</span>`;
  const renew = () => { readerTest.t = setTimeout(() => { if (readerTest.on) { api("api/reader/test", { method: "POST", body: { on: true } }).catch(() => {}); renew(); } }, 100000); };
  if (on) { renew(); findWreaders($("#wrAuto"), { quiet: true }); }
}
function showTestScan(tag, err) {
  const box = $("#readertest"); box.hidden = false;
  if (!tag) { box.classList.remove("hit"); box.innerHTML = `<b>${L("Tag detected but not readable.")}</b> <span class="sub">${esc(tr(err || ""))} ${L("Place the spool steadily and centered.")} ${T("tagUnderLogo")}</span>`; return; }
  box.classList.add("hit");
  if (tag.plain) { box.innerHTML = `<p>✓ <b>${L("NFC sticker detected")}</b> <span class="sub">${L("ID {0}", esc(tag.uid))}</span></p><p class="sub">${L("The reader works.")}${wiz.open ? "" : " " + L("Link stickers in a spool's view with “Add tag”.")}</p>`; return; }
  const hex = "#" + String(tag.color_rgba || "888888").slice(0, 6);
  box.innerHTML = `<div class="optrow"><span><span class="swatch" style="background:${esc(hex)};display:inline-block;vertical-align:middle"></span>
    <b>${esc(tag.detailed_type || tag.filament_type || L("Spool"))}</b> ${esc(hex.toUpperCase())}</span><span class="sub">${fmtW(tag.weight_g)} · ${esc(tag.variant_id || "")}</span></div>
    <p class="sub">✓ ${L("Reader works. Serial number {0}…", esc(String(tag.tray_uid || "").slice(0, 12)))}</p>`;
}

