// Timelapse videos, cache
// the timelapse videos on the printers (timelapse.py): pictures by month; a tap fetches the video and plays it here
let lapData = null, lapAsk = 0, lapSheet = null, lapKind = "lapse";      // lapKind: timelapses or the (much larger) print recordings
const LAP_BIG = 80 * 1024 ** 2;      // from this size on a video is only fetched when its button is pressed
async function loadLapse(fresh = 1) {
  const n = ++lapAsk;
  if (fresh && !lapData) api("api/timelapse?fresh=0").then((d) => { if (n === lapAsk && !lapData && d.videos.length) { lapData = { ...d, asking: true }; drawArchive(); } }).catch(() => {});      // what was there last time, until the printers answer
  let d; try { d = await api(`api/timelapse?fresh=${fresh}`); } catch (e) { if (fresh) toast(tr(e.message)); return; }
  if (n !== lapAsk) return;
  lapData = d; drawArchive();
}
const lapRec = (v) => v.kind === "recording";
const lapAsks = (v) => !v.here && (lapRec(v) || v.size > LAP_BIG);
const lapName = (v) => v.print?.name || (lapRec(v) ? L("Print recording") : L("Timelapse"));
// the cards: a timelapse each; a print recording comes in parts of ten minutes, the parts of one print are one card
// (newest part first, as the list). Its player starts with the first part.
function lapGroups(vs) {
  const out = [], of = new Map();
  for (const v of vs) {
    if (!lapRec(v) || !v.print) { out.push([v]); continue; }
    const k = `${v.printer}|${v.print.id}`;
    if (!of.has(k)) { of.set(k, []); out.push(of.get(k)); }
    of.get(k).push(v);
  }
  return out;
}
const lapPic = (v) => v.pic ? `api/timelapse/${v.id}/picture` : v.print ? `api/prints/${v.print.id}/thumb?big=1` : "";
const lapTime = (v) => v.ts ? dateTimeShort(v.ts) : v.name;
// Safari (and every browser on the iPhone) shows only the key frames above 2×: there 4× is a copy whose clock runs
// twice as fast, played at 2×. st.k: how much faster the clock of the video shown runs
const LAP_KEYS = typeof HTMLVideoElement.prototype.webkitSupportsPresentationMode === "function";
const lapK = (st) => LAP_KEYS && st.speed > 2 && !st.noFast ? 2 : 1;
const lapSrc = (st, k) => `api/timelapse/${st.v.id}/video${k > 1 ? "?fast=1" : ""}`;
const PLAY_SVG = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.2v13.6a.8.8 0 0 0 1.2.7l11-6.8a.8.8 0 0 0 0-1.4l-11-6.8A.8.8 0 0 0 8 5.2z"/></svg>`;
// timelapses and recordings apart; a printer with only one of them shows that one
function lapOne() { const vs = lapData?.videos || [], rec = vs.some(lapRec); return !rec ? "lapse" : vs.every(lapRec) ? "rec" : lapKind; }
function lapShown() {
  const q = arcQ.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return (lapData?.videos || []).filter((v) => lapRec(v) === (lapOne() === "rec") && (!arcPrn || v.printer === arcPrn) && q.every((w) => [lapName(v), v.printer, v.name, lapTime(v)].join(" ").toLowerCase().includes(w)));
}
function drawLapse() {
  const box = $("#arclist")?.querySelector(".prnbody"); if (!box || prnMode !== "lapse") return;
  const d = lapData, vs = lapShown();
  if (!d) return setHtml(box, `<p class="sub lapnote">${esc(L("Asking the printers for their videos …"))}</p><div class="lapgrid" aria-hidden="true">${`<span class="lapcard ghost"><span class="lappic"></span><span class="lapbody"><i></i><i></i></span></span>`.repeat(8)}</div>`);
  const notes = d.printers.filter((p) => p.error && (!arcPrn || p.name === arcPrn)).map((p) => `<p class="sub lapnote">${esc(p.error !== "off" ? `${p.name}: ${tr(p.error)}` : p.count ? L("{0} is not connected: you see the videos known so far.", p.name) : L("{0} is not connected.", p.name))}</p>`).join("");
  const all = d.videos, both = all.some(lapRec) && !all.every(lapRec), kind = lapOne();
  const top = both ? `<div class="lapkinds"><span class="seg on-always" role="radiogroup" aria-label="${esc(L("Videos"))}">${[["lapse", L("Timelapses")], ["rec", L("Recordings")]].map(([k, t]) => `<button type="button" class="${k === kind ? "on" : ""}" role="radio" aria-checked="${k === kind}" data-lapkind="${k}">${esc(t)}</button>`).join("")}</span>${kind === "rec" ? `<span class="sub">${esc(L("The whole print, filmed by the printer. These files are large."))}</span>` : ""}</div>` : "";
  const kinds = () => box.querySelectorAll("[data-lapkind]").forEach((b) => (b.onclick = () => { lapKind = b.dataset.lapkind; drawLapse(); }));
  if (!vs.length) return setHtml(box, top + notes + `<p class="sub">${esc(d.videos.length ? L("Nothing found.") : d.printers.length ? L("No timelapses on your printers yet. Switch on “Timelapse” when you start a print.") : L("Timelapses need the direct printer connection (Options › Devices and connections)."))}</p>`), kinds();
  const many = d.printers.length > 1, months = new Map(), gs = lapGroups(vs);
  for (const g of gs) { const v = g.at(-1), k = v.ts ? toDate(v.ts).toLocaleDateString(LOCALE, { month: "long", year: "numeric" }) : L("Without a date"); months.set(k, [...(months.get(k) || []), g]); }
  const card = (g) => { const v = g.at(-1), rec = lapRec(v), size = g.reduce((a, x) => a + x.size, 0);
    return `<button type="button" class="lapcard" data-lap="${v.id}" aria-label="${esc(`${lapName(v)}, ${lapTime(v)}`)}">
    <span class="lappic${lapPic(v) ? "" : " none"}${v.pic ? "" : " plate"}">${lapPic(v) ? `<img src="${lapPic(v)}" loading="lazy" alt="">` : ""}<span class="lapplay">${PLAY_SVG}</span></span>
    <span class="lapbody"><b class="prnname">${esc(lapName(v))}</b><span class="sub">${[v.ts ? `<span>${esc(dateTimeShort(v.ts))}</span>` : "", many ? esc(v.printer) : "", v.print?.state === "failed" ? `<span class="badc">${esc(L("not successful"))}</span>` : "", rec && g.length > 1 ? `<span class="lapsize">${esc(Lp(g.length, "{0} part", "{0} parts"))} · ${esc(fmtSize(size))}</span>` : v.print?.state === "failed" ? "" : `<span class="lapsize">${esc(fmtSize(size))}</span>`].filter(Boolean).join(" · ")}</span></span></button>`; };
  setHtml(box, top + notes + [...months].map(([k, x]) => `<h4 class="prnday"><span>${esc(k)}</span><span class="sub">${esc(Lp(x.length, "{0} video", "{0} videos"))}</span></h4><div class="lapgrid">${x.map(card).join("")}</div>`).join(""));
  kinds(); box.querySelectorAll(".lappic img").forEach((i) => (i.onerror = () => { i.closest(".lappic").classList.add("none"); i.remove(); }));
  // a timelapse: the arrows go through the timelapses shown; a print recording: through its parts
  box.querySelectorAll("[data-lap]").forEach((b) => (b.onclick = () => {
    const g = gs.find((x) => x.some((v) => v.id === b.dataset.lap)), v = g.find((v) => v.id === b.dataset.lap);
    openLapse(v, lapRec(v) ? g : gs.filter((x) => !lapRec(x[0])).map((x) => x[0]));
  }));
}
// the player: the video is fetched from the printer first (with how far it is), then it starts by itself.
// list: the videos to go through with the arrows
function openLapse(v, list = [v]) {
  if (!v) return; closeLapse();
  const wrap = document.createElement("div"); wrap.className = "dlgwrap camwrap lapwrap";
  const x = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>`, ar = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
  wrap.innerHTML = `<div class="dlg camdlg lapdlg" role="dialog" aria-modal="true"><div class="camhead"><h3></h3>
      <button class="camx" data-lp="delete" aria-label="${esc(L("Delete video"))}" title="${esc(L("Delete video"))}">${icon("trash")}</button>
      <a class="camx" data-lp="save" hidden aria-label="${esc(L("Download video"))}" title="${esc(L("Download video"))}">${icon("download")}</a>
      <button class="camx" data-lp="close" aria-label="${esc(L("Close"))}" title="${esc(L("Close"))}">${x}</button></div>
    <div class="lapstage"><img class="lapposter" alt=""><div class="lapview"><video playsinline muted loop preload="auto"></video></div>
      <button class="lapbig" data-lp="play" hidden aria-label="${esc(L("Play"))}">${PLAY_SVG}</button>
      <div class="lapload" role="status"><span class="lapmsg"></span><span class="lapbar"><i></i></span><button class="small" data-lp="retry" hidden>${esc(L("Try again"))}</button><button class="small primary" data-lp="fetch" hidden></button></div></div>
    <div class="lapctl"><button class="camx" data-lp="play" disabled></button>
      <input type="range" min="0" max="1000" value="0" step="1" disabled aria-label="${esc(L("Position"))}"><span class="laptime">0:00</span>
      <button class="lapspeed" data-lp="speed" aria-label="${esc(L("Speed"))}" title="${esc(L("Speed"))}"></button>
      <button class="camx" data-lp="full" disabled aria-label="${esc(L("Full screen"))}" title="${esc(L("Full screen"))}">${ar("M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5")}</button></div>
    <div class="lapfoot"><button class="small" data-lp="older" aria-label="${esc(L("Older"))}">${ar("m14 6-6 6 6 6")}<span>${esc(L("Older"))}</span></button><button class="small" data-lp="print" hidden>${esc(L("Show print"))}</button><button class="small" data-lp="newer" aria-label="${esc(L("Newer"))}"><span>${esc(L("Newer"))}</span>${ar("m10 6 6 6-6 6")}</button></div></div>`;
  document.body.append(wrap);
  const st = lapSheet = { wrap, list, v: null, n: 0, k: 1, swap: null, prev: document.activeElement, vid: wrap.querySelector("video"), speed: [0.5, 1, 2, 4].includes(+pref("lapSpeed", "1")) ? +pref("lapSpeed", "1") : 1 };
  let vid;
  const bar = wrap.querySelector("input"), q = (k) => wrap.querySelector(`.lapctl [data-lp="${k}"]`);
  const mmss = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
  const state = () => {
    const p = st.swap ? st.swap.play : !vid.paused; q("play").innerHTML = p ? `<svg class="fill" viewBox="0 0 24 24" aria-hidden="true"><rect x="6.5" y="5" width="4" height="14" rx="1.2"/><rect x="13.5" y="5" width="4" height="14" rx="1.2"/></svg>` : PLAY_SVG;
    q("play").setAttribute("aria-label", p ? L("Pause") : L("Play")); q("play").title = p ? L("Pause") : L("Play");
    wrap.querySelector(".lapbig").hidden = p || !vid.src || !st.ready;
  };
  const tick = () => {
    const d = vid.duration || 0; if (!st.drag) bar.value = d ? 1000 * vid.currentTime / d : 0;
    bar.style.setProperty("--at", `${bar.value / 10}%`); wrap.querySelector(".laptime").textContent = d ? `${mmss(vid.currentTime * st.k)} / ${mmss(d * st.k)}` : "0:00";
    if (lapSheet === st && !vid.paused) requestAnimationFrame(tick);
  };
  st.state = state; st.tick = tick;
  st.use = (x) => {      // the video shown (4× in Safari is another one, see lapSwap)
    vid = st.vid = x;
    x.onplay = x.onpause = x.onseeked = () => { state(); tick(); };
    // (the iPhone loads no pictures before playing starts, so the length has to be enough)
    x.onloadedmetadata = () => { if (st.v && !st.ready) { lapShape(st, x.videoWidth / x.videoHeight); st.unzoom = camZoom(wrap.querySelector(".lapstage"), wrap.querySelector(".lapview")); st.ready = true; wrap.querySelector(".lapstage").classList.add("ready"); x.playbackRate = st.speed / st.k; for (const b of [q("play"), q("full"), bar]) b.disabled = false; x.play().catch(state); state(); tick(); lapSwap(st); } };
    x.onerror = () => {
      if (!x.getAttribute("src")) return;
      if (st.k === 1) return lapFail(st, L("The video cannot be played."));
      st.noFast = true; if (st.ready) lapSwap(st); else { st.k = 1; x.src = lapSrc(st, 1); x.load(); }
    };
  };
  st.use(st.vid);
  const seek = (t) => { vid.currentTime = t / st.k; if (st.swap?.vid.readyState) st.swap.vid.currentTime = t / st.swap.k; };      // t: in the clock of the original
  bar.oninput = () => { st.drag = true; if (vid.duration) seek(bar.value / 1000 * vid.duration * st.k); bar.style.setProperty("--at", `${bar.value / 10}%`); };
  bar.onchange = () => { st.drag = false; };
  const speed = () => { q("speed").textContent = `${st.speed.toLocaleString(LOCALE)}×`; if (st.ready) lapSwap(st); };
  const toggle = () => { if (st.ready && st.swap) { if (st.swap.play = !st.swap.play) st.swap.vid.play().catch(() => {}); else st.swap.vid.pause(); state(); } else if (st.ready) vid.paused ? vid.play().catch(() => {}) : vid.pause(); };
  const act = (k) => {
    if (k === "close") closeLapse();
    else if (k === "play") toggle();
    else if (k === "speed") { st.speed = { 0.5: 1, 1: 2, 2: 4, 4: 0.5 }[st.speed]; setPref("lapSpeed", String(st.speed)); speed(); }
    else if (k === "full") {      // on a phone its own full screen (with controls to swipe it away), else the picture alone
      const sg = wrap.querySelector(".lapstage"), own = () => { try { vid.webkitEnterFullscreen?.(); } catch (e) {} };
      if (document.fullscreenElement) document.exitFullscreen();
      else if (vid.webkitEnterFullscreen && matchMedia("(pointer: coarse)").matches || !sg.requestFullscreen) own();
      else sg.requestFullscreen().catch(own);
    }
    else if (k === "older" || k === "newer") { const i = st.list.indexOf(st.v) + (k === "older" ? 1 : -1); if (st.list[i]) showLapse(st, st.list[i]); }
    else if (k === "retry" || k === "fetch") showLapse(st, st.v, true);
    else if (k === "delete") lapDelete(st);
    else if (k === "print") { const id = st.v.print?.id; closeLapse(); if (printSheet?.p.id !== id) api(`api/prints/list?id=${id}`).then((d) => d.prints[0] && openPrintSheet(d.prints[0])).catch((e) => toast(tr(e.message))); }
  };
  wrap.onclick = (e) => { if (e.target === wrap) return closeLapse(); const b = e.target.closest("[data-lp]"); if (b && b.dataset.lp !== "save") act(b.dataset.lp); else if (e.target.closest(".lapstage") && !e.target.closest("button") && !st.moved) toggle(); };
  const stage = wrap.querySelector(".lapstage"); let from = null;      // a drag in the zoomed picture is no click
  stage.addEventListener("pointerdown", (e) => { from = [e.clientX, e.clientY]; st.moved = false; });
  stage.addEventListener("pointermove", (e) => { if (from && Math.hypot(e.clientX - from[0], e.clientY - from[1]) > 6) st.moved = true; });
  for (const t of ["pointerup", "pointercancel"]) stage.addEventListener(t, () => { from = null; });
  st.key = (e) => {
    if ([...document.querySelectorAll(".dlgwrap")].pop() !== wrap || e.altKey || e.ctrlKey || e.metaKey) return;
    const k = e.key, own = e.target.closest?.("button, a, input");
    if (k === "Escape") { if (!document.fullscreenElement) { e.preventDefault(); e.stopPropagation(); closeLapse(); } }
    else if (k === " " && (!own || own === bar)) { e.preventDefault(); toggle(); }
    else if ((k === "ArrowLeft" || k === "ArrowRight") && own !== bar && st.ready) { e.preventDefault(); seek(Math.max(0, Math.min(vid.duration * st.k || 0, vid.currentTime * st.k + (k === "ArrowLeft" ? -1 : 1)))); }
  };
  document.addEventListener("keydown", st.key, true);
  speed(); showLapse(st, v); syncCam();
  requestAnimationFrame(() => wrap.classList.add("in"));
  wrap.querySelector('.camhead [data-lp="close"]').focus();
}
// the window has the shape of the printer's videos (16:9, 14:9 …), remembered so it does not jump the next time
function lapShape(st, now = 0) {
  const k = `lapAr.${st.v.printer}`; if (now > .4 && now < 4) setPref(k, now.toFixed(4));
  st.wrap.querySelector(".lapdlg").style.setProperty("--ar", +pref(k, "") || 16 / 9);
}
// sets the speed. Where that needs the faster copy (or the original again), it loads in a second video under the one
// shown, which stands still meanwhile and goes when the new one is at the same spot. play() has to be in the click itself:
// an iPhone in low power mode allows it only there
function lapSwap(st) {
  const old = st.vid, k = lapK(st), play = st.swap ? st.swap.play : !old.paused;
  if (st.swap?.k === k) return;
  lapDrop(st);
  const stay = (on) => { old.playbackRate = st.speed / st.k; if (on && old.paused) old.play().catch(st.state); st.state(); };
  if (k === st.k) return stay(play);
  const x = Object.assign(document.createElement("video"), { playsInline: true, muted: true, loop: true, preload: "auto" }), sw = st.swap = { vid: x, k, play };
  const take = () => {
    if (st.swap !== sw) return;
    st.swap = null; st.k = k; old.onplay = old.onpause = old.onseeked = old.onerror = null; st.use(x); x.playbackRate = st.speed / k;
    if (!sw.play) x.pause(); else if (x.paused) x.play().catch(st.state);
    st.state(); st.tick();
    setTimeout(() => lapGone(old), 80);      // its first picture is there by then
  };
  x.onloadedmetadata = () => { x.currentTime = Math.min(old.currentTime * st.k / k, x.duration || 0); setTimeout(take, 1500); };
  x.onseeked = () => { if (!x.seeking) take(); };
  x.onerror = () => { if (st.swap !== sw) return; st.noFast = true; lapDrop(st); if (old.error) lapFail(st, L("The video cannot be played.")); else stay(sw.play); };
  old.before(x); x.src = lapSrc(st, k); if (play) x.play().catch(() => {}); else x.load();
  old.pause(); st.state();
}
function lapGone(x) { x.onplay = x.onpause = x.onseeked = x.onerror = x.onloadedmetadata = null; x.pause(); x.removeAttribute("src"); x.load(); x.remove(); }
function lapDrop(st) { const x = st.swap?.vid; st.swap = null; if (x) lapGone(x); }
// a large video that is still on its way when its window is closed (or another one is shown) is not wanted any more
function lapStop(st) { const v = st.loading; st.loading = null; if (v) api(`api/timelapse/${v.id}/stop`, { method: "POST" }).catch(() => {}); }
function closeLapse() {
  const st = lapSheet; if (!st) return; lapSheet = null; st.n++; lapStop(st);
  document.removeEventListener("keydown", st.key, true);
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  lapDrop(st); st.vid.pause(); st.wrap.classList.remove("in"); setTimeout(() => { st.unzoom?.(); st.vid.removeAttribute("src"); st.vid.load(); st.wrap.remove(); }, 180);
  setTimeout(syncCam, 0); if (st.prev?.isConnected) st.prev.focus?.({ preventScroll: true });
}
function lapFail(st, text) {
  const w = st.wrap; w.querySelector(".lapstage").classList.remove("ready"); st.ready = false; lapDrop(st); st.state();
  w.querySelector(".lapload").classList.add("bad"); w.querySelector(".lapmsg").textContent = text; w.querySelector('[data-lp="retry"]').hidden = false;
}
// for good, on the printer too; then the next older one is shown (or the newer one, or the window closes)
async function lapDelete(st) {
  const v = st.v, i = st.list.indexOf(v), btn = st.wrap.querySelector('[data-lp="delete"]');
  const text = v.gone ? L("It is no longer on {0}, so this is the last copy.", v.printer) : L("It is also deleted on the SD card or USB stick of {0}. This cannot be undone.", v.printer);
  if (st.swap?.play) { st.swap.play = false; st.swap.vid.pause(); } st.vid.pause();
  if (!await askConfirm(text, { title: L("Delete this video?"), ok: L("Delete"), danger: true })) { if (lapSheet === st && st.v === v && st.ready) st.vid.play().catch(() => {}); return; }
  btn.disabled = true;
  try { await api(`api/timelapse/${v.id}`, { method: "DELETE" }); } catch (e) { toast(tr(e.message)); return; } finally { btn.disabled = false; }
  toast(L("Video deleted"));
  if (lapData) lapData.videos = lapData.videos.filter((x) => x.id !== v.id);
  if (prnLogOpen() || listDlg?.which === "arctool") drawLapse();
  if (printSheet?.lap?.id === v.id) { printSheet.lap = null; printSheet.el.querySelectorAll(".lapgo, [data-lapgo]").forEach((x) => x.remove()); }
  if (lapSheet !== st) return;
  st.list = st.list.filter((x) => x !== v);
  if (st.v !== v) return showLapse(st, st.v);      // went on meanwhile: only the arrows are new
  const next = st.list[i] || st.list[i - 1]; if (next) showLapse(st, next); else closeLapse();
}
async function showLapse(st, v, go = false) {
  lapStop(st);
  const n = ++st.n, w = st.wrap, i = st.list.indexOf(v), alive = () => lapSheet === st && st.n === n;
  st.v = v; st.ready = false; st.drag = false; lapShape(st); st.unzoom?.(); st.unzoom = null;
  lapDrop(st); st.noFast = false; st.k = 1;
  st.vid.pause(); st.vid.removeAttribute("src"); st.vid.load();
  w.querySelector(".lapstage").classList.remove("ready"); w.querySelector(".lapload").classList.remove("bad"); w.querySelector('[data-lp="retry"]').hidden = true;
  for (const b of w.querySelectorAll('.lapctl [data-lp="play"], .lapctl [data-lp="full"], .lapctl input')) b.disabled = true;
  w.querySelector(".lapctl input").value = 0; w.querySelector(".lapctl input").style.setProperty("--at", "0%"); w.querySelector(".laptime").textContent = "0:00";
  const part = lapRec(v) && st.list.length > 1 ? L("Part {0} of {1}", st.list.length - i, st.list.length) : "";
  w.querySelector("h3").innerHTML = `<span class="lapttl">${esc(lapName(v))}</span><span class="sub">${esc([part, lapTime(v), v.printer].filter(Boolean).join(" · "))}</span>`;
  w.querySelector(".lapdlg").setAttribute("aria-label", lapName(v));
  const im = w.querySelector(".lapposter"); im.onerror = () => { im.hidden = true; }; im.hidden = !v.pic; if (v.pic) im.src = lapPic(v);
  const ft = w.querySelector(".lapfoot"), pr = w.querySelector('[data-lp="print"]');
  ft.classList.toggle("one", st.list.length < 2); ft.hidden = st.list.length < 2 && !v.print;
  w.querySelector('[data-lp="older"]').disabled = !st.list[i + 1]; w.querySelector('[data-lp="newer"]').disabled = !st.list[i - 1]; pr.hidden = !v.print || printSheet?.p.id === v.print.id;
  if (st.list.length < 2 && pr.hidden) ft.hidden = true;
  const sv = w.querySelector('[data-lp="save"]'); sv.hidden = true; st.state();
  const msg = w.querySelector(".lapmsg"), bar = w.querySelector(".lapbar i");
  msg.textContent = v.here ? "" : L("Fetching the video from the printer …"); bar.style.width = "0%"; w.querySelector(".lapbar").hidden = !!v.here;
  const fb = w.querySelector('[data-lp="fetch"]'); fb.hidden = true;
  if (!go && lapAsks(v)) {      // large: only when asked for (it may be here by now, or on its way)
    let is = "none"; try { is = (await api(`api/timelapse/${v.id}`)).state; } catch (e) { /* asked below */ }
    if (!alive()) return;
    if (is === "none" || is === "error") {
      msg.textContent = lapRec(v) ? L("The recording is still on the printer.") : L("The video is still on the printer.");
      w.querySelector(".lapbar").hidden = true; fb.hidden = false; fb.textContent = L("Load ({0})", fmtSize(v.size)); return;
    }
  }
  if (lapAsks(v)) st.loading = v;
  let s; try { s = await api(`api/timelapse/${v.id}`, { method: "POST" }); } catch (e) { if (alive()) lapFail(st, tr(e.message)); return; }
  while (alive() && (s.state === "load" || s.state === "convert")) {
    const pc = s.size ? Math.min(100, Math.floor(100 * s.done / s.size)) : 0;
    msg.textContent = s.state === "convert" ? L("Preparing the video for the browser …") : s.done ? L("Fetching the video from the printer · {0} of {1}", fmtSize(s.done), fmtSize(s.size)) : L("Fetching the video from the printer …");
    bar.style.width = `${pc}%`;
    await new Promise((r) => setTimeout(r, 600));
    if (!alive()) return;
    try { s = await api(`api/timelapse/${v.id}`); } catch (e) { if (alive()) lapFail(st, tr(e.message)); return; }
  }
  if (!alive()) return;
  st.loading = null;
  if (s.state !== "ready") return lapFail(st, s.error ? tr(s.error) : L("The video could not be fetched from the printer."));
  v.here = true; msg.textContent = ""; w.querySelector(".lapbar").hidden = true;
  sv.href = `api/timelapse/${v.id}/video?download=1`; sv.setAttribute("download", ""); sv.hidden = false;
  st.k = lapK(st); st.vid.src = lapSrc(st, st.k); st.vid.load();
}
// the card of a print: its timelapse, when a printer has one (a new print asks the printer, older ones are known)
async function printLapse(ps) {
  // its timelapse; the print recording (large, in parts, it shows what went wrong) has a row of its own
  const id = ps.p.id, has = (d) => { const all = d.videos.filter((v) => v.print?.id === id), rec = all.filter(lapRec), lap = all.find((v) => !lapRec(v));
    const v = lap || rec.at(-1); ps.recs = lap ? rec : []; if (v) ps.lapList = lapRec(v) ? rec : [v]; return v; };
  if (ps.lapFor !== id) { ps.lapFor = id; ps.lap = null;
    try {
      let d = await api("api/timelapse?fresh=0"), v = has(d);
      const at = d.printers.find((p) => p.name === ps.p.printer)?.at || 0;
      if (!v && toDate(ps.p.ts).getTime() / 1000 > at) { d = await api("api/timelapse?fresh=1"); v = has(d); }
      if (ps.lapFor === id) ps.lap = v || null;
    } catch (e) {}
  }
  if (printSheet !== ps || ps.p.id !== id || !ps.lap || ps.el.querySelector(".lapgo, [data-lapgo]")) return;
  const shot = ps.el.querySelector(".pshot"), dl = ps.el.querySelector(".psinfo .dlist");
  if (ps.recs?.length) {
    const n = fmtSize(ps.recs.reduce((a, x) => a + x.size, 0));
    dl?.insertAdjacentHTML("beforeend", detRow(L("Print recording"), esc(n), { mark: "chev", attr: "data-lapgo=\"rec\"" }));
    const r = dl?.querySelector('[data-lapgo="rec"]'); if (r) r.onclick = (e) => { e.stopPropagation(); openLapse(ps.recs.at(-1), ps.recs); };
  }
  if (!shot) {      // a print without a picture: a row in the list
    dl?.insertAdjacentHTML("beforeend", detRow(lapRec(ps.lap) ? L("Print recording") : L("Timelapse"), esc(L("Play")), { mark: "chev", attr: "data-lapgo=\"lapse\"" }));
    const r = dl?.querySelector('[data-lapgo="lapse"]'); if (r) { r.onclick = (e) => { e.stopPropagation(); openLapse(ps.lap, ps.lapList); }; const rec = dl.querySelector('[data-lapgo="rec"]'); if (rec) r.after(rec); }
    return;
  }
  const b = document.createElement("button"); b.className = "lapgo"; b.innerHTML = `${PLAY_SVG}<span>${esc(lapRec(ps.lap) ? L("Print recording") : L("Timelapse"))}</span>`;
  b.onclick = (e) => { e.stopPropagation(); openLapse(ps.lap, ps.lapList); };
  shot.append(b); requestAnimationFrame(() => b.classList.add("in"));
}
async function emptyArchive() {
  if (!await askConfirm(L("Remove all print files from the archive? Your prints and their pictures stay."), { ok: L("Empty archive"), danger: true })) return;
  try { await api("api/archive", { method: "DELETE" }); } catch (e) { toast(tr(e.message)); return; }
  toast(L("Archive emptied")); loadArchive(); loadCache();
}
$("#arcclear").onclick = emptyArchive;
// Options › System › Disk space: the 3D previews and the print files, how many and how big, each to delete
async function loadCache() {
  let d; try { d = await api("api/cache"); } catch (e) { return; }
  cacheSt = d; drawSysCards();
  const use = (x) => x.count ? `${Lp(x.count, "{0} file", "{0} files")} · ${fmtSize(x.bytes).replace(" ", "\u00a0")}` : L("Empty");
  $("#cache3d").textContent = use(d.previews); $("#cache3dclear").disabled = !d.previews.count;
  $("#cachearc").textContent = use({ ...d.archive, bytes: d.archive.file_bytes ?? d.archive.bytes }); $("#cachearcclear").disabled = !d.archive.count;
  $("#cachelap").textContent = use(d.timelapse); $("#cachelapclear").disabled = !d.timelapse.count;     // the previews have their own line
}
$("#cache3dclear").onclick = async () => {
  if (!await askConfirm(L("Delete the 3D previews? They are made again when you open a print in 3D."), { ok: L("Delete") })) return;
  try { await api("api/cache/previews", { method: "DELETE" }); } catch (e) { toast(tr(e.message)); return; }
  toast(L("3D previews deleted")); loadCache();
};
$("#cachearcclear").onclick = emptyArchive;
$("#cachelapclear").onclick = async () => {
  if (!await askConfirm(L("Delete the fetched timelapses here? They stay on your printers and are fetched again when you watch them."), { ok: L("Delete") })) return;
  try { await api("api/cache/timelapse", { method: "DELETE" }); } catch (e) { toast(tr(e.message)); return; }
  toast(L("Fetched timelapses deleted")); loadCache(); if (lapData) loadLapse(0);
};
async function removeArchived(sha, name) {
  if (!await askConfirm(L("Remove the print file of “{0}”? The print and its picture stay in the history.", name), { ok: L("Remove"), danger: true })) return;
  try { await api(`api/archive/${sha}`, { method: "DELETE" }); } catch (e) { toast(tr(e.message)); return; }
  toast(L("Removed")); loadArchive(); if (prnLogOpen()) loadPrnLog();
  const ps = printSheet; if (ps?.p.archive === sha) { ps.p.archive = null; ps.same = null; ps.v3d?.dispose(); ps.v3d = ps.v3dEl = ps.v3dUrl = null; ps.d3 = false; drawPrintSheet(); }
}
function downloadArchived(sha) {
  const a = document.createElement("a"); a.href = `api/archive/${sha}/file`; a.download = ""; document.body.appendChild(a); a.click(); a.remove();
}
