// Live updates from the server, scan sounds
// nothing can be scanned right now: what is missing, and the button to it (Options › NFC reader). null when a reader is ready
function readerGap() {
  const r = overview?.reader, w = overview?.wreaders;
  if (!r || r.status === "ready" || w?.online) return null;
  return w?.paired ? { text: L(w.asleep ? "The wireless reader is asleep. Press its button to wake it." : "The wireless reader is offline."), go: L("Show") }
    : { text: L("No NFC reader is connected."), go: L("Set up") };
}
let gapWas = null;
function setReader(r) {
  const el = $("#reader"), cls = hostKind() === "haapp" && ["missing", "starting"].includes(r.status) ? "" : { ready: "ok", disconnected: "bad", missing: "bad" }[r.status] || "";
  el.textContent = L(I18N.en.reader[r.status] || r.status); el.className = `pill ${cls}`; el.title = tr(r.detail || "");
  const wr = overview?.wreaders;
  const bat = wr?.battery != null ? L("Battery {0} %", wr.battery) + (wr.charging ? " · " + L("charging") : "") + (wr.battery_old ? " · " + L("last known value") : "") : "";
  if (wr?.online) {        // a wireless reader is awake: say so, also when a reader on a cable is ready
    if (r.status === "ready") { el.textContent = L("Readers ready"); el.title = [tr(r.detail || ""), L("Wireless reader ready"), bat].filter(Boolean).join(" · "); }
    else { el.textContent = L("Wireless reader ready"); el.title = bat; }
    el.className = "pill ok";
    const miss = wr.nfc_missing || [];   // firmware 0.5.2: awake, but its NFC module does not answer
    if (miss.length) {
      const hint = [miss.join(", ") + ": " + L("NFC module not found"), L("Check the wires to the NFC module (PN532). The reader keeps looking for it.")].join(" · ");
      if (r.status !== "ready" && miss.length >= wr.online) { el.textContent = L("Wireless reader: NFC module not found"); el.className = "pill bad"; el.title = [hint, bat].filter(Boolean).join(" · "); }
      else el.title = [el.title, hint].filter(Boolean).join(" · ");
    } else if (wr.nfc_shaky?.length) {     // firmware 0.5.4: it answers, but with dropouts
      const hint = wr.nfc_shaky.join(", ") + ": " + L("The wires to the NFC module (PN532) have a loose contact.");
      if (r.status !== "ready" && wr.nfc_shaky.length >= wr.online) { el.textContent = L("Wireless reader: loose contact"); el.className = "pill warn"; el.title = [hint, bat].filter(Boolean).join(" · "); }
      else el.title = [el.title, hint].filter(Boolean).join(" · ");
    }
  } else if (wr?.paired && r.status !== "ready") {   // #126: only wireless readers and they sleep: not an error
    el.textContent = L(wr.asleep ? "Wireless reader asleep" : "Wireless reader offline"); el.title = bat;
    el.className = `pill ${wr.asleep ? "warn" : "bad"}`;
  } else if (bat) el.title = [el.title, bat].filter(Boolean).join(" · ");
  // #104: the battery of the wireless reader right in the status (greyed out: last known value while it sleeps)
  if (wr?.battery != null) el.insertAdjacentHTML("beforeend", ` <span class="pbat ${wr.battery_old ? "old" : ""} ${wr.battery <= 20 && !wr.charging ? "low" : ""}">· ${wr.charging ? "⚡" : ""}${wr.battery} %</span>`);
  if (overview) { overview.reader = { ...overview.reader, ...r }; drawReaderTool(); drawStats(); wizSync(); }
  const gap = readerGap()?.text || "";
  if (gap !== gapWas) { gapWas = gap; if (batch.active) drawBatch(); }
  if (deliv) drawDelivery();
}

function connectLive() {
  const es = new EventSource("api/events");
  es.onmessage = async (m) => {
    const msg = JSON.parse(m.data);
    if (msg.type === "reader") setReader(msg);
    if (msg.type === "halinks") drawHaLinks(true);
    if (msg.type === "wreaders") {
      const had = new Set(scales().map((c) => c.id)), clocks = () => overview?.wreaders?.clocks || [], hadClock = new Set(clocks().map((c) => c.id));
      if (overview) overview.wreaders = msg;
      setReader(overview?.reader || {}); drawWreaders(); drawToday();
      if (had.size || scales().length) { if (scaleSig() !== scaleWas) { scaleWas = scaleSig(); drawAms(); drawPrinter(); } else scaleNums(); }
      const fresh = scales().find((c) => !had.has(c.id));      // just paired: set it up right away
      if (fresh && view === "tools" && !document.querySelector(".dlgwrap > .dlg:not(.listdlg)")) setupScale(fresh.id);
      const clock = clocks().find((c) => !hadClock.has(c.id));
      if (clock && view === "tools") drawWreaders().then(() => { if (!document.querySelector(".dlgwrap > .dlg:not(.listdlg)")) setupClock(clock.id); });
    }
    if (msg.type === "scan") { beep(true); await refresh(); handleScan(msg.result); }
    if (msg.type === "readerror") { beep(false); if (readerTest.on) showTestScan(null, msg.detail); }
    if (msg.type === "testscan") { beep(true); showTestScan(msg.tag); }
    if (msg.type === "toast") { beep(false); toast(tr(msg.text)); }
    // PixxelScale: a known spool was weighed on a scale with a reader
    if (msg.type === "weighed") scaleWeighed(msg);
    // a spool scanned just before went into an AMS slot without a Bambu tag: assigned there by itself
    if (msg.type === "autoassign") {
      toast(L("{0} assigned to {1}.", `${msg.spool.line} ${cname(msg.spool)}`, (msg.printer_name ? `${msg.printer_name} · ` : "") + traySlot(msg.slot, msg.printer)),   // DRU-5
        { label: L("Undo"), run: async () => {
          try { await api(`api/spools/${msg.spool.id}/unassign`, { method: "POST" }); } catch (e) { toast(tr(e.message)); }   // DRU-3: say why
          await refresh(); } }, 30000);
    }
    if (msg.type === "changed") { await liveRefresh(); if (prnLogOpen()) loadPrnLog(); }      // also a print that ended
    if (msg.type === "notices") { setBell(msg); if (view === "tools") loadMsgs(); }
    if (msg.type === "queue" && (view === "print" || queueData)) loadQueue();
    if (msg.type === "timelapse" && lapData) loadLapse(0);      // a picture or a video came from a printer
    if (msg.type === "archive" && arcData) loadArchive();      // a file came in, or a print of one started or ended
    if (msg.type === "audit") {
      if (msg.last && JSON.stringify(msg.last) !== JSON.stringify(audit.last)) beep(msg.last.kind === "ok");
      // a new scan: a "next slot" still waiting is dropped (the scan decides, the server goes on by itself if it belongs there)
      if (msg.last && JSON.stringify(msg.last) !== JSON.stringify(audit.last)) { auditAuto = true; clearTimeout(auditNext); }
      audit = msg; drawAudit();
    }
    if (msg.type === "batch") {
      const before = batch?.items?.length ?? 0, after = msg.items?.length ?? 0;
      if (msg.active && msg.dup) beep(false); else if (msg.active && after > before) beep(true);
      const fresh = msg.active && !batch?.active;
      batch = msg;
      // started on another device: a preview open here ends (the storage shows the real slots again, the new spools
      // of a bulk inventory wait in the reserve)
      if (fresh && SORT.on && (SORT.target || !sortMoved().length)) await sortEnd(false);
      drawBatch(); if (msg.dup) toast(T("batchDup"));
    }
  };
  es.onerror = () => {
    setReader({ status: "disconnected", detail: T("offline") });
    // a proxy answered instead of the server (502 while it restarts): the browser gives up, so try again here
    if (es.readyState === 2 && !es.gone) { es.gone = true; setTimeout(() => document.body.classList.contains("locked") || connectLive(), 5000); }     // not at the sign-in
  };
  // connected again (server restart, update): the stock check may have changed while this page heard nothing
  es.onopen = async () => {
    if (connectLive.was) refresh().catch(() => {});      // what happened meanwhile did not arrive here
    connectLive.was = true;
    const was = audit.active;
    try { audit = await api("api/audit"); } catch (e) { return; }
    if (was && !audit.active && auditReport) auditReport = false;
    if (was && !audit.active) toast(L("The stock check was ended."));
    drawAudit();
  };
}

$("#logfold").onclick = () => { logOpen = !logOpen; setPref("logOpen", logOpen ? "1" : "0"); foldTo($("#logwrap"), logOpen); };
$("#logwrap").classList.toggle("open", logOpen);
document.addEventListener("click", (e) => { const b = e.target.closest(".cabmode [data-mode]"); if (b) {
  // "Grid" next to a small cabinet keeps the compact/detail choice of the wide cabinets
  cabMode = b.dataset.mode === "compact" && b.closest(".nodetail") ? (cabMode === "list" ? pref("cabGrid", "compact") : cabMode) : b.dataset.mode; setPref("cabMode", cabMode); if (cabMode !== "list") setPref("cabGrid", cabMode); drawStorage();
  if (panel?.kind === "spool") highlight(panel.spool.slot_id, true, panel.spool.id); } });   // the chosen spool stays chosen, scrolled into view
// ------------------------------------------------------------ scan sound
// played as an <audio> WAV so iOS plays it even with the mute switch on and after locking.
// Small synth: each note is a soft sine with a few partials, a 3 ms attack, an exponential decay and a light echo.
function toneWav(notes, { len, gain = 0.9, echo = 0.12, echoGain = 0.22 }) {
  const rate = 44100, n = Math.ceil(rate * len), buf = new Float32Array(n);
  for (const { f, t, d, decay = 9, parts = [[1, 1]], glide = 0, drive = 0, amp = 1 } of notes) {
    const s0 = Math.floor(t * rate), m = Math.floor(d * rate);
    let ph = 0;
    for (let i = 0; i < m && s0 + i < n; i++) {
      const x = i / rate, env = Math.min(1, x / 0.003) * Math.exp(-x * decay) * Math.min(1, (m - i) / (rate * 0.02));
      ph += 2 * Math.PI * f * (1 + glide * Math.exp(-x * 60)) / rate;     // a tiny pitch drop at the start: a soft "tap"
      let v = 0; for (const [k, a] of parts) v += a * Math.sin(ph * k);
      if (drive) v = Math.tanh(v * (1 + drive)) / Math.tanh(1 + drive);    // a little warmth, so small speakers carry low notes
      buf[s0 + i] += amp * env * v;
    }
  }
  const e = Math.floor(echo * rate);
  if (echoGain) for (let i = n - 1; i >= e; i--) buf[i] += buf[i - e] * echoGain;
  const peak = Math.max(...buf.map(Math.abs)) || 1, data = new DataView(new ArrayBuffer(44 + n * 2));
  const str = (o, t) => [...t].forEach((c, i) => data.setUint8(o + i, c.charCodeAt(0)));
  str(0, "RIFF"); data.setUint32(4, 36 + n * 2, true); str(8, "WAVEfmt "); data.setUint32(16, 16, true);
  data.setUint16(20, 1, true); data.setUint16(22, 1, true); data.setUint32(24, rate, true); data.setUint32(28, rate * 2, true);
  data.setUint16(32, 2, true); data.setUint16(34, 16, true); str(36, "data"); data.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) data.setInt16(44 + i * 2, Math.max(-1, Math.min(1, buf[i] / peak * gain)) * 32767, true);
  return URL.createObjectURL(new Blob([data], { type: "audio/wav" }));
}
const BELL = [[1, 1], [2, 0.18], [3.01, 0.06]];   // bright, glassy
const MARIMBA = [[1, 1], [3.93, 0.22], [9.9, 0.04]];   // warm, wooden
const SOUND = {
  // read ok: two quick rising notes, D6 – A6, like a modern "done"
  ok: () => toneWav([{ f: 1175, t: 0, d: 0.22, decay: 16, parts: BELL, glide: 0.02 }, { f: 1760, t: 0.07, d: 0.45, decay: 9, parts: BELL, glide: 0.02 }], { len: 0.62 }),
  // error: two short, round falling notes, no buzz
  err: () => toneWav([{ f: 466, t: 0, d: 0.16, decay: 14, parts: [[1, 1], [2, 0.35], [3, 0.12]], drive: 0.8 },
    { f: 349, t: 0.13, d: 0.32, decay: 10, parts: [[1, 1], [2, 0.35], [3, 0.12]], drive: 0.8 }], { len: 0.55, gain: 0.85, echoGain: 0 }),
  // notification: a warm wooden double knock on one note (A5), lower and rounder than "ok", neither rising nor falling
  note: () => toneWav([{ f: 880, t: 0, d: 0.4, decay: 11, parts: MARIMBA }, { f: 880, t: 0.17, d: 0.5, decay: 9, amp: 0.8, parts: MARIMBA }],
    { len: 0.85, gain: 0.8, echo: 0.21, echoGain: 0.18 }),
};
const sounds = { ok: new Audio(SOUND.ok()), err: new Audio(SOUND.err()), note: new Audio(SOUND.note()) };
Object.values(sounds).forEach((a) => { a.preload = "auto"; a.setAttribute("playsinline", ""); });
try { if (navigator.audioSession) navigator.audioSession.type = "playback"; } catch (e) {}
let audioUnlocked = false;
function unlockAudio() {   // iOS only allows sound after a touch – play it muted once
  if (audioUnlocked) return;
  audioUnlocked = true;
  for (const a of Object.values(sounds)) {
    a.muted = true;
    a.play().then(() => { a.pause(); a.currentTime = 0; a.muted = false; }).catch(() => { a.muted = false; audioUnlocked = false; });
  }
}
["pointerdown", "touchend", "click", "keydown"].forEach((ev) => document.addEventListener(ev, unlockAudio, { passive: true }));
function beep(ok, force = false) {
  if (!force && pref("sound", "on") !== "on") return Promise.resolve();
  const a = sounds[ok === "note" ? "note" : ok ? "ok" : "err"];   // true, false or "note"
  try { a.pause(); a.currentTime = 0; a.volume = 1; a.muted = false; return a.play(); } catch (e) { return Promise.reject(e); }
}
$("#soundtest").onclick = () => {
  beep(true, true).then(() => { $("#soundinfo").textContent = L("Sound played. Heard nothing? Check your device's volume and whether it is muted."); })
    .catch((e) => { $("#soundinfo").textContent = L("The browser blocks the sound:") + " " + (e && (e.name + " " + e.message)); });
};
document.querySelectorAll("[data-sound]").forEach((b) => (b.onclick = () => {
  setPref("sound", b.dataset.sound); unlockAudio(); markSound(); if (b.dataset.sound === "on") setTimeout(() => beep(true), 50);
}));
function markSound() { document.querySelectorAll("[data-sound]").forEach((b) => b.classList.toggle("on", b.dataset.sound === pref("sound", "on"))); }
markSound();

