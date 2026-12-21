// A pixel clock with AWTRIX NG (TC001, TC002) as the display of PixxelSpool
// ------------------------------------------------------------ its line among the readers, the window with its settings
// the pictures: tools/dev/clock_sprite.py (a view per row, 32 x 8 pixels, 100 ms each); a wide clock (TC002, 52 x 16)
// gets them as clock_wide.py draws them for it: tools/dev/clock_wide_sprite.py, the same rows
const CLOCK_ROWS = ["scan", "back", "weight", "clock", "line", "print", "climate", "air", "stock", "empty-de", "done-de", "attention-de", "empty-en", "done-en", "attention-en", "empty-es", "done-es", "attention-es", "empty-fr", "done-fr", "attention-fr", "empty-nl", "done-nl", "attention-nl"];
const CLOCK_FRAMES = 80;
const clockPic = {};
const clockOf = (id) => (wrData?.readers || []).find((r) => r.id === id && r.kind === "clock");
const clockPixels = (wide = false) => clockPic[wide] ||= new Promise((ok) => {
  const img = new Image(); img.onload = () => { const c = document.createElement("canvas"); c.width = img.width; c.height = img.height; const x = c.getContext("2d"); x.drawImage(img, 0, 0); ok(x.getImageData(0, 0, c.width, c.height)); };
  img.onerror = () => { delete clockPic[wide]; ok(null); }; img.src = wide ? "static/clock_wide.png" : "static/clock.png";
});
// one picture of a view as round lights on the dark front of the clock (TC001); the TC002 has square pixels without gaps
function clockDraw(canvas, px, view, frame) {
  const row = Math.max(CLOCK_ROWS.indexOf(view), CLOCK_ROWS.indexOf(`${view}-${LANG}`)), c = canvas.getContext("2d");
  const W = px ? px.width / CLOCK_FRAMES : 32, H = px ? px.height / CLOCK_ROWS.length : 8, n = canvas.width / W;     // 32 x 8 or 52 x 16
  if (canvas.height !== Math.round(H * n)) canvas.height = Math.round(H * n);
  const wide = W > 32; canvas.classList.toggle("wide", wide); canvas.closest(".clockface")?.classList.toggle("wide", wide);
  c.clearRect(0, 0, canvas.width, canvas.height); if (!px || row < 0) return;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = ((row * H + y) * px.width + (frame % CLOCK_FRAMES) * W + x) * 4, on = px.data[i] + px.data[i + 1] + px.data[i + 2] > 24;
    if (wide) { if (on) { c.fillStyle = `rgb(${px.data[i]},${px.data[i + 1]},${px.data[i + 2]})`; c.fillRect(Math.floor(x * n), Math.floor(y * n), Math.ceil(n), Math.ceil(n)); } continue; }
    c.fillStyle = on ? `rgb(${px.data[i]},${px.data[i + 1]},${px.data[i + 2]})` : "rgba(255,255,255,.07)";
    c.beginPath(); c.arc((x + .5) * n, (y + .5) * n, n * (on ? .44 : .3), 0, 7); c.fill();
  }
}
const clockState = (r) => r.online ? { className: "ok", textContent: L("online") } : { className: "bad", textContent: L("disconnected") };
// whose scans it shows: the names, or all
const clockSources = (r) => (wrData?.readers || []).filter((x) => x.kind !== "clock").map((x) => [x.id, x.name]).concat(
  overview?.reader?.status === "ready" || r.clock.of?.includes("usb") ? [["usb", hostKind() === "haapp" ? L("USB reader on the server") : L("Reader on a cable")]] : []);
const clockShows = (r) => { const all = clockSources(r), on = all.filter(([id]) => !r.clock.of || r.clock.of.includes(id)), names = on.map((x) => x[1]).join(", "); return !r.clock.of || all.length && on.length === all.length ? L("Shows every reader and scale") : on.length ? L("Shows {0}", names) : L("Shows no reader"); };
function clockRow(r, when, fw) {
  const st = clockState(r), page = r.via ? r.host : r.ip, room = r.online && (r.room.temp != null || r.room.hum != null) ? [r.room.temp != null ? fmtT1(r.room.temp) : "", r.room.hum != null ? fmt1(r.room.hum) + " %" : ""].filter(Boolean).join(" · ") : "";
  return `<li class="scalerow clockrow" data-wr="${esc(r.id)}"><span class="scaleico ${st.className}">${icon("pixelclock")}</span><canvas class="scaleimg clockimg" width="256" height="64" aria-hidden="true"></canvas><div class="grow"><b>${esc(r.name)}</b>
      <span class="sub"><span class="rtag ${st.className}">${esc(st.textContent)}</span>${room ? ` · ${esc(room)}` : ""}${!r.online && r.last_seen ? " · " + esc(L("last seen {0}", when(r.last_seen))) : ""}${r.fw ? ` · <span translate="no">${r.via ? "AWTRIX NG " : ""}v${esc(r.fw)}</span>` : ""}</span>
      <span class="sub">${esc(clockShows(r))}</span>${fw}<button type="button" class="primary small scalego" data-clockset>${L("Choose what it shows")}</button></div>
      <span class="moremenu"><button type="button" class="morebtn small" aria-haspopup="menu" aria-label="${esc(L("More"))}" title="${esc(L("More"))}">•••</button><div class="menu" role="menu" hidden>
        <button type="button" role="menuitem" data-clocktest ${r.online ? "" : "disabled"}>${icon("eye")}<span>${L("Test the display")}</span></button>
        ${page ? `<a class="btn" role="menuitem" href="http://${esc(page)}/" target="_blank" rel="noopener">${icon("globe")}<span>${L("Open the clock’s page")}</span></a>` : ""}
        ${r.via ? `<button type="button" role="menuitem" data-ngedit>${icon("wrench")}<span>${L("Address and sign-in")}</span></button>` : ""}
        <button type="button" role="menuitem" data-wrren>${icon("tag")}<span>${L("Rename")}</span></button><button type="button" role="menuitem" class="danger" data-wrdel>${icon("trash")}<span>${L("Remove")}</span></button></div></span></li>`;
}
async function testClock(id, view = "") {
  try { const r = await api(`api/wreader/${id}/test`, { method: "POST", body: view ? { view } : {} }); if (!view) toast(L("The clock now shows every view once, that takes {0} s.", r.seconds)); }
  catch (e) { toast(tr(e.message)); }
}
// a pixel clock that keeps AWTRIX NG: PixxelSpool sends it its messages over the API of the clock (clock_ng.py)
function addNgClock(id = "", addr = "") {
  const r0 = id ? clockOf(id) : null;
  const field = (fid, label, attrs, cls = "") => `<label class="kpi ${cls}"><span class="sub">${esc(label)}</span><span class="kin"><input id="${fid}" ${attrs}></span></label>`;
  const sh = ordSheet(r0 ? r0.name : L("Pixel clock with AWTRIX NG"), esc(L("The clock keeps AWTRIX NG and all its apps. PixxelSpool shows short messages in between, such as a scanned spool, and adds two apps: print progress and the climate of the room.")),
    `${id || addr ? "" : `<div class="optcard wrcard ngfind"><div class="wrfind" role="status"></div></div>`}<div class="kpis ordkpis oa-kpis">${field("ngHost", L("Address of the clock"), `value="${esc(addr || r0?.host || "")}" autocomplete="off" spellcheck="false" autocapitalize="off" placeholder="192.168.1.20"`, "odate")}
      ${field("ngUser", L("User name"), `value="${esc(r0?.user || "")}" autocomplete="off" spellcheck="false" autocapitalize="off" placeholder="${esc(L("optional"))}"`)}
      ${field("ngPass", L("Password"), `type="password" autocomplete="new-password" placeholder="${esc(r0?.auth ? L("unchanged if empty") : "")}"`)}</div>
    <p class="sub">${esc(L("The clock shows its address when it starts. Its name in the network works too, such as awtrixng-a1b2c3.local."))} ${esc(L("User name and password only if the clock asks for them."))}</p>
    <p class="sub">${esc(L("AWTRIX NG is free for private use; its license does not allow commercial use."))}</p>`,
    `<span class="grow"></span><button data-ox>${L("Cancel")}</button><button class="primary" data-ngok>${r0 ? L("Save") : L("Add")}</button>`, "ordsmall");
  const w = sh.wrap, $w = (q) => w.querySelector(q);
  if (id || addr) setTimeout(() => $w(addr ? "#ngUser" : "#ngHost").focus(), 60);
  else findWreaders($w(".wrfind"), { only: "clock", done: () => sh.close(null) });
  const go = async () => {
    const b = $w("[data-ngok]"), host = $w("#ngHost").value.trim(); if (!host) return $w("#ngHost").focus();
    b.disabled = true;
    try {
      const d = await api("api/wreader/ng", { method: "POST", body: { host, user: $w("#ngUser").value.trim(), password: $w("#ngPass").value, id } });
      wrData = d; drawWreaders(); sh.close(null);
      if (!r0) { toast(L("{0} is added. “Test the display” shows how it looks.", clockOf(d.added)?.name || "AWTRIX NG")); setupClock(d.added); }
    } catch (e) { toast(tr(e.message)); b.disabled = false; }
  };
  w.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.matches("input")) { e.preventDefault(); go(); } });
  w.onclick = (e) => { if (e.target === w || e.target.closest("[data-ox]")) return sh.close(null); if (e.target.closest("[data-ngok]")) go(); };
}
// what it shows and for how long; every change is saved at once and shows up on the clock
function setupClock(id) {
  const r0 = clockOf(id); if (!r0) return;
  let cfg = { ...r0.clock }, view = "scan", frame = 0, timer = 0;
  const HOLDS = [[0, L("off")], ...[5, 10, 20, 30].map((s) => [s, L("{0} s", s)]), [60, L("{0} min", 1)], [300, L("{0} min", 5)], [-1, L("until you press a button")]];
  const PAGES = [[0, L("off")], ...[3, 5, 8, 10, 15, 20, 30].map((s) => [s, L("{0} s", s)]), [60, L("{0} min", 1)]];
  const opts = (list, cur) => list.map(([v, t]) => `<option value="${v}"${v === cur ? " selected" : ""}>${esc(t)}</option>`).join("");
  // notices of PixxelSpool: once when they come, or in turn while unread; dragged (or with the arrow) from one side to the other
  const still1 = (k) => k === "attention" ? 6 : k === "done" ? 12 : 30;        // the picture in the list: the tick, running text from its start
  const DONE = [["name", L("Name")], ["project", L("Project")], ["time", L("Duration")], ["grams", L("Used in {0}", WUNIT())], ["cost", L("Cost")], ["printer", L("Printer")]];
  // notices of PixxelSpool: once when they come, or in turn while unread; dragged (or with the arrow) from one side to the other
  const MOV = [["attention", L("Printer needs you"), L("Error, filament short, clear the plate")], ["air", L("Moisture"), L("Too humid, dried, open a window")],
    ["stock", L("Spool running out"), L("Almost empty, minimum stock")]];
  const grip = `<span class="qgrip" aria-hidden="true"><svg viewBox="0 0 10 16"><circle cx="3" cy="3" r="1.4"/><circle cx="7" cy="3" r="1.4"/><circle cx="3" cy="8" r="1.4"/><circle cx="7" cy="8" r="1.4"/><circle cx="3" cy="13" r="1.4"/><circle cx="7" cy="13" r="1.4"/></svg></span>`;
  const mline = ([k, t, sub], at) => line(k, t, sub, at === "msg" ? HOLDS : PAGES).replace('<div class="clockline"', `<div class="clockline clockmov" draggable="true" title="${esc(L("Drag it to the other side"))}"`)
    .replace("</select>", `</select><button type="button" class="small icon clockmv" data-mv="${k}" aria-label="${esc(at === "msg" ? L("Move to in between") : L("Move to when something happens"))}">${at === "msg" ? "→" : "←"}</button>${grip}`);
  const movs = (at) => MOV.filter(([k]) => (cfg.where?.[k] || "msg") === at).map((m) => mline(m, at)).join("");
  // a message with a sound: switched on and off by itself (cfg.mute), all of them under "Sounds"
  const SPK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z"/><path class="w" d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/><path class="x" d="M16 9l6 6M22 9l-6 6"/></svg>';
  const snd = (k) => { const on = !cfg.mute?.includes(k); return `<button type="button" class="small icon clocksnd${on ? "" : " muted"}" data-snd="${k}" aria-pressed="${on}" title="${esc(on ? L("Sound on, click to turn it off") : L("Sound off, click to turn it on"))}" aria-label="${esc(L("Sound"))}">${SPK}</button>`; };
  const SOUNDED = ["scan", "weight", "back", "empty", "done", "attention", "air", "stock"];
  // moisture: from which places, and with their name or the value alone
  const airSrc = r0.air_sources || [], airAll = !cfg.air_from;
  const airName = ([k, n, g]) => g === "cab" ? L("Cabinet {0}", n) : g === "ams" ? (airSrc.filter((x) => x[2] === "ams").length > 1 ? `AMS ${n}` : "AMS") : L({ dryer: "Dryer", desiccant: "Desiccant", room: "Airing" }[g]);
  // places without a sensor (no cabinet with one, no printer) are named below, so nobody looks for them in vain
  const airMiss = [airSrc.some((x) => x[2] === "cab") ? "" : L("cabinets once they have a humidity sensor (Options › Home Assistant)"),
    airSrc.some((x) => x[2] === "ams") ? "" : L("the AMS once a printer is set up")].filter(Boolean), airMissTxt = airMiss.join("; ");
  const airChips = () => chips(L("From"), airSrc.map((x) => chip(`data-ca="${esc(x[0])}"`, airAll || cfg.air_from.includes(x[0]), airName(x))).join(""))
    + (airMiss.length ? `<small class="ohint clockmiss">${esc(L("Also: {0}", airMissTxt))}</small>` : "")
    + chips(L("Shows"), chip('name="clockairn" data-can="1"', cfg.air_name !== false, L("place and value"), "radio") + chip('name="clockairn" data-can="0"', cfg.air_name === false, L("value only"), "radio"));
  const line = (k, t, sub, list, extra = "") => `<div class="clockline" data-cv="${k}"><button type="button" class="clockpick" title="${esc(L("Show it on the clock"))}"><canvas width="192" height="48" aria-hidden="true"></canvas><span><b>${esc(t)}</b><small>${esc(sub)}</small></span></button>${extra}${list === HOLDS && SOUNDED.includes(k) ? snd(k) : ""}<select data-ck="${k}" aria-label="${esc(t)}">${opts(list, cfg[k])}</select>${k === "air" ? airChips() : ""}</div>`;
  const tgl = (k, t, sub) => `<label class="ordline tgl"><span>${esc(t)}<small class="ohint">${esc(sub)}</small></span><input type="checkbox" role="switch" data-ct="${k}" ${cfg[k] ? "checked" : ""}><span class="tglui" aria-hidden="true"></span></label>`;
  // small choices under a line: chips (checkbox) or one of two (radio)
  const chip = (attrs, on, t, type = "checkbox") => `<label class="clockchip"><input type="${type}" ${attrs} ${on ? "checked" : ""}><span>${esc(t)}</span></label>`;
  const chips = (label, inner) => `<div class="clockchips" role="group" aria-label="${esc(label)}"><span class="sub">${esc(label)}</span>${inner}</div>`;
  const info = `<button type="button" class="small linfo" data-cinfo aria-expanded="false" title="${esc(L("Where the values come from"))}" aria-label="${esc(L("Where the values come from"))}">i</button>`;
  const prs = overview?.printers || [], src = clockSources(r0);
  const body = `<div class="clockface"><canvas width="640" height="160" role="img" aria-label="${esc(L("Preview"))}"></canvas></div>
    <div class="clockcols"><section><h4>${L("When something happens")}</h4><p class="sub">${esc(L("How long it stays on the display."))}</p>
      ${line("scan", L("Spool scanned"), L("Color and slot, or new, unknown"), HOLDS)}${line("weight", L("Spool on the scale"), L("What is left, live"), HOLDS)}
      ${line("back", L("Put back"), L("It came out of the AMS"), HOLDS)}${line("empty", L("Spool empty"), L("Marked as empty"), HOLDS)}
      ${line("done", L("Print finished"), L("Also a pause or stop"), HOLDS)}
      ${chips(L("Then"), DONE.map(([k, t]) => chip(`data-cd="${k}"`, cfg.done_show?.includes(k), t)).join(""))}
      <div class="clockdrop" data-at="msg">${movs("msg")}</div></section>
    <section><h4>${L("In between")}</h4><p class="sub">${esc(L("In turn with the apps of AWTRIX NG, which keeps the time and brightness."))}</p>
      ${line("print", L("Print progress"), L("Percent and time"), PAGES)}
      ${chips(L("Shows"), chip('name="clocketa" data-ce="0"', !cfg.eta, L("time left"), "radio") + chip('name="clocketa" data-ce="1"', cfg.eta, L("when done"), "radio"))}
      ${line("climate", L("Climate of the room"), L("Temperature, humidity"), PAGES, info)}
      <p class="sub clockexplain" hidden>${esc(L("If Home Assistant has room sensors (Options › Home Assistant), the values come from there and the clock balances its own heat by itself. Without one it measures too warm: balance that further down with a thermometer."))}</p>
      <div class="clockdrop" data-at="idle">${movs("idle")}</div></section></div>
    <div class="clockcols clockset"><section><h4>${L("Whose spools it shows")}</h4>${src.length ? src.map(([k, n]) => `<label class="ordline tgl"><span>${esc(n)}</span><input type="checkbox" role="switch" data-cs="${esc(k)}" ${!cfg.of || cfg.of.includes(k) ? "checked" : ""}><span class="tglui" aria-hidden="true"></span></label>`).join("") : `<p class="sub">${esc(L("No reader is set up yet. As soon as there is one, the clock shows what it reads."))}</p>`}
      ${prs.length > 1 ? `<label class="ordline"><span>${L("Print progress of")}</span><select data-ck="printer">${opts([["", L("the one that is done next")], ...prs.map((p) => [p.id, p.name])], cfg.printer)}</select></label>` : ""}
      <h4>${L("Climate of the room")}</h4>
      <div class="ordline clocksrcrow"><span>${L("Comes from")}<small class="ohint clocksrc"></small></span><span class="clockfrom"></span></div>
      <div class="clockownrow"><p class="sub clocktemp"></p><span class="inline clockadj"><input inputmode="decimal" size="5" aria-label="${esc(L("What your thermometer shows"))}"> <span>${TSYM()}</span> <button type="button" class="small">${L("Match")}</button></span></div></section>
    <section><h4>${L("Display")}</h4>
      ${tgl("sound", L("Sounds"), L("A short tone of its own for each message"))}${tgl("lights", L("Status lights"), L("Three dots on the right edge, as long as it applies"))}
      <div class="clocklights"><ul class="clocklegend" aria-label="${esc(L("Status lights"))}"><li><i style="--c:#1ed246"></i>${L("Top: a print is running")}</li><li><i class="blink" style="--c:#ff190f"></i>${L("Middle, blinking: the printer needs you")}</li><li><i style="--c:#2882ff"></i>${L("Bottom: too humid in the cabinet or AMS")}</li></ul>
        <button type="button" class="small" data-ltest>${L("Test")}</button></div></section></div>
    <p class="sub clocknote">${esc(L("AWTRIX NG is a project of its own by Blueforcer, not part of PixxelSpool. PixxelSpool only uses its open interface and no code of it."))} ${esc(L("AWTRIX NG is free for private use; its license does not allow commercial use."))}
      <a href="https://github.com/Blueforcer/awtrix-ng" target="_blank" rel="noopener">GitHub</a> · <a href="https://blueforcer.github.io/awtrix-ng/" target="_blank" rel="noopener">${L("Guide")}</a><br>${esc(L("TC001 and TC002 are trademarks of their owner. PixxelSpool is not connected to the maker of the clock."))}</p>`;
  const sh = ordSheet(r0.name, "", body, `<button data-cdemo>${L("Test the display")}</button><span class="grow"></span><button class="primary" data-ox>${L("Done")}</button>`, "scaledlg clockdlg");
  const w = sh.wrap, big = w.querySelector(".clockface canvas"), still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  w.classList.toggle("nosound", !cfg.sound);
  const name = () => view;
  clockPixels(r0.wide).then((px) => {
    w.querySelectorAll(".clockline").forEach((l) => clockDraw(l.querySelector("canvas"), px, l.dataset.cv, still1(l.dataset.cv)));
    const step = () => { clockDraw(big, px, name(), still ? 30 : frame++); if (!still && big.isConnected) timer = setTimeout(step, 100); }; step();
  });
  const mark = () => {
    w.querySelectorAll(".clockline").forEach((l) => { l.classList.toggle("on", l.dataset.cv === view); l.classList.toggle("off", !cfg[l.dataset.cv]); });
    const rn = clockOf(id), t = rn?.own?.temp, from = rn?.room?.from || {};
    w.querySelector(".clocktemp").textContent = t == null ? L("Wrong? Enter what a thermometer next to the clock shows:") : L("The clock shows {0}. Wrong? Enter what a thermometer next to it shows:", fmtT1(t));
    // #clock: the clock warms its own sensor; the room sensors of Home Assistant come first, value by value
    const both = from.temp === "ha" && from.hum === "ha", some = from.temp === "ha" || from.hum === "ha";
    // with a room sensor in Home Assistant nothing to correct: the clock learns its own heat from it by itself
    w.querySelector(".clocksrc").textContent = from.temp === "ha" ? L("Exact, nothing to match") : L("The display warms it. More exact: a room sensor from Home Assistant");
    w.querySelector(".clockfrom").innerHTML = `<b>${esc(both ? "Home Assistant" : some ? (from.temp === "ha" ? L("Temperature from Home Assistant") : L("Humidity from Home Assistant")) : L("the sensor in the clock"))}</b> `
      + `<button type="button" class="small" data-hapick>${esc(both ? L("Change") : L("Pick a room sensor"))}</button>`;
    w.querySelector(".clockownrow").hidden = from.temp === "ha";
    w.querySelector("[data-cdemo]").disabled = !clockOf(id)?.online;
    w.querySelector("[data-ltest]").disabled ||= !clockOf(id)?.online;
  };
  const look = (v) => { view = v; frame = 0; if (still) clockPixels(r0.wide).then((px) => clockDraw(big, px, name(), 30)); mark(); };
  const save = async (patch) => {
    try { const d = await api(`api/wreader/${id}`, { method: "PATCH", body: { clock: patch } }); wrData = d; cfg = { ...d.readers.find((x) => x.id === id).clock }; mark(); return true; }
    catch (e) { toast(tr(e.message)); return false; }
  };
  // moved: saved at once, then the line goes over with the times that fit there
  const move = async (k, at) => {
    if ((cfg.where?.[k] || "msg") === at || !(await save({ where: { [k]: at } }))) return;
    const m = MOV.find((x) => x[0] === k), old = w.querySelector(`.clockline[data-cv="${k}"]`), box = w.querySelector(`.clockdrop[data-at="${at}"]`);
    old.remove(); box.insertAdjacentHTML("beforeend", mline(m, at));
    MOV.forEach(([x]) => { const l = w.querySelector(`.clockline[data-cv="${x}"]`); if (l?.parentNode === box) box.appendChild(l); });
    clockPixels(r0.wide).then((px) => clockDraw(w.querySelector(`.clockline[data-cv="${k}"] canvas`), px, k, still1(k))); look(k);
  };
  let dragged = "";
  w.addEventListener("dragstart", (e) => { const l = e.target.closest?.(".clockmov"); if (!l) return; dragged = l.dataset.cv; e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", dragged); l.classList.add("dragging"); });
  w.addEventListener("dragend", () => { dragged = ""; w.querySelectorAll(".dragging, .clockover").forEach((x) => x.classList.remove("dragging", "clockover")); });
  w.addEventListener("dragover", (e) => { const sec = dragged && e.target.closest(".clockcols:not(.clockset) > section"); if (!sec) return; e.preventDefault(); w.querySelectorAll(".clockover").forEach((x) => x !== sec && x.classList.remove("clockover")); sec.classList.add("clockover"); });
  w.addEventListener("drop", (e) => { const sec = dragged && e.target.closest(".clockcols:not(.clockset) > section"); if (!sec) return; e.preventDefault(); move(dragged, sec.querySelector(".clockdrop").dataset.at); });
  mark(); sh.then(() => { clearTimeout(timer); drawWreaders(); loadClimate(); });
  w.addEventListener("change", (e) => {
    const s = e.target, k = s.dataset.ck;
    if (k) { if (w.querySelector(`.clockline[data-cv="${k}"]`)) look(k); return save({ [k]: k === "printer" ? s.value : +s.value }); }
    if (s.dataset.ct) { if (s.dataset.ct === "sound") w.classList.toggle("nosound", !s.checked); return save({ [s.dataset.ct]: s.checked }); }
    if (s.dataset.can) { look("air"); return save({ air_name: s.dataset.can === "1" }); }
    if (s.dataset.ca) { const all = [...w.querySelectorAll("[data-ca]")], on = all.filter((x) => x.checked); return save({ air_from: on.length === all.length ? null : on.map((x) => x.dataset.ca) }); }
    if (s.dataset.ce) { look("print"); return save({ eta: s.dataset.ce === "1" }); }
    if (s.dataset.cd) { look("done"); return save({ done_show: [...w.querySelectorAll("[data-cd]")].filter((x) => x.checked).map((x) => x.dataset.cd) }); }
    if (s.dataset.cs) { const all = [...w.querySelectorAll("[data-cs]")], on = all.filter((x) => x.checked); save({ of: on.length === all.length ? null : on.map((x) => x.dataset.cs) }); }
  });
  w.onclick = async (e) => {
    if (e.target === w || e.target.closest("[data-ox]")) return sh.close(null);
    if (e.target.closest("[data-cdemo]")) return testClock(id);
    if (e.target.closest("[data-hapick]")) { sh.close(null); return openOpt("hatool"); }
    const lt = e.target.closest("[data-ltest]");
    if (lt) { lt.disabled = true; try { await api(`api/wreader/${id}/test`, { method: "POST", body: { view: "lights" } }); toast(L("The status lights are on for 10 s.")); } catch (err) { toast(tr(err.message)); } setTimeout(() => { lt.disabled = !clockOf(id)?.online; }, 10000); return; }
    const ci = e.target.closest("[data-cinfo]"); if (ci) { const p = w.querySelector(".clockexplain"); p.hidden = !p.hidden; ci.setAttribute("aria-expanded", String(!p.hidden)); return; }
    const sn = e.target.closest("[data-snd]");
    if (sn) {
      const k = sn.dataset.snd, mute = cfg.mute?.includes(k) ? cfg.mute.filter((x) => x !== k) : [...(cfg.mute || []), k];
      if (await save({ mute })) { const on = !mute.includes(k); sn.classList.toggle("muted", !on); sn.setAttribute("aria-pressed", String(on)); sn.title = on ? L("Sound on, click to turn it off") : L("Sound off, click to turn it on"); }
      return;
    }
    const mv = e.target.closest("[data-mv]"); if (mv) return move(mv.dataset.mv, (cfg.where?.[mv.dataset.mv] || "msg") === "msg" ? "idle" : "msg");
    const l = e.target.closest(".clockpick")?.parentNode; if (l) { look(l.dataset.cv); if (clockOf(id)?.online) testClock(id, view); return; }
    if (e.target.closest(".clockadj button")) {
      const i = w.querySelector(".clockadj input"), v = parseFloat(plainNum(i.value)); if (!isFinite(v)) return i.focus();
      if (await save({ thermometer: TUNIT() === "f" ? (v - 32) * 5 / 9 : v })) { i.value = ""; toast(L("Saved")); }
    }
  };
}
