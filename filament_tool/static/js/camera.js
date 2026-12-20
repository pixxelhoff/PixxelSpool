// Printer data and camera
// ------------------------------------------------------------ printer card (direct connection)
const PRINTER_SVG = `<svg class="printerpic" viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  <rect x="8" y="6" width="48" height="52" rx="4"/><path d="M8 14h48"/><rect x="13" y="18" width="38" height="30" rx="2"/>
  <path d="M16 24h32"/><rect x="27" y="22" width="10" height="7" rx="1.2"/><path d="M32 29v3"/>
  <path d="M18 43h28"/><path d="M26 43v-4h12v4"/><circle cx="14" cy="53" r="1.4"/><path d="M20 53h12"/></svg>`;
let printerData = null, rackOpen = pref("rackOpen", "0") === "1", extOpen = pref("extOpen", "");
const PLUG_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 3v5M15 3v5"/><path d="M6 8h12v3a6 6 0 0 1-12 0z"/><path d="M12 17v4"/></svg>`;
const LIGHT_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18h6"/><path d="M10 21h4"/><path d="M12 3a6 6 0 0 0-3.6 10.8c.6.5 1 1.2 1.1 2V16h5v-.2c.1-.8.5-1.5 1.1-2A6 6 0 0 0 12 3z"/></svg>`;
async function loadPrinter() {
  try { printerData = await api("api/printer"); } catch (e) { printerData = null; }
  drawPrinter(); wizSync(); drawLanPrinters();
  if (overview) { drawAms(); drawJob(); }   // external spools move between AMS card and printer card; the job card needs the print state
  newsForModels(); restartTip();
}
// Messages of the printer that go away with a restart, although its text asks for more: 0500_0300_0001_000A wants a factory
// reset. A window says so once per message and device; gone and back again, it is shown again
const RESTART_HELPS = ["050003000001000A"];
const restartHelps = (m) => RESTART_HELPS.includes(m.ecode);
let restartBusy = false;
async function restartTip() {
  if (!printerData || !refresh.done) return;
  const now = (printerData.printers || []).flatMap((p) => p.connected ? (p.messages || []).filter(restartHelps).map((m) => ({ p, m, k: `${p.id}:${m.ecode}` })) : []);
  // a printer that is off says nothing: what was told about it stays told
  const on = new Set((printerData.printers || []).filter((p) => p.connected).map((p) => p.id));
  const told = pref("restartTold", "").split(" ").filter(Boolean), keep = told.filter((k) => !on.has(k.split(":")[0]) || now.some((x) => x.k === k));
  if (keep.length !== told.length) setPref("restartTold", keep.join(" "));
  const x = now.find((y) => !keep.includes(y.k));
  if (!x || restartBusy || wiz.open || document.hidden || document.body.classList.contains("locked") || document.querySelector(".dlgwrap")) return;
  restartBusy = true;
  try {
    const busy = PACTIVE.includes(x.p.state);
    await ask(`<p>${esc(L("{0} reports:", x.p.printer_name || x.p.model))} ${esc(x.m.text || x.m.code)}</p>
      <p><b>${esc(busy ? L("Let the print finish first. Then switch the printer off and on again after a minute.") : L("Switch the printer off and on again after a minute."))}</b></p>
      <p class="sub">${esc(L("Reset it to factory settings only if the message comes back after that."))}</p>`,
      { block: true, warn: true, title: L("A restart often helps"), ok: L("Got it"), noCancel: true });
    setPref("restartTold", [...new Set([...pref("restartTold", "").split(" ").filter(Boolean), x.k])].join(" "));
  } finally { restartBusy = false; }
}
// AMS slots with the same filament that take over when this one runs out (filament backup)
const backupNames = (r, short) => (r.backup || []).map((x) => esc(short ? x.replace(/^AMS 1 · /, "") : x)).join(", ");
function pcheck(pid) {
  const j = (overview?.jobs || []).find((x) => x.printer === pid);
  if (!j || !j.rows?.length || !j.active) return "";
  const ST = enoughMarks();
  return `<ul class="pcheck">${j.rows.map((r) => {
    const sp = r.spool, bad = r.state === "tight" || r.state === "short";
    const spare = bad ? (r.spare ? `<span class="nb">${L("Spare:")} <b>${esc(r.spare.slot_id ?? "–")}</b></span>` : sp ? `<span class="nb">${L("no spare spool")}</span>` : "") : "";
    const backup = r.backup?.length ? " · " + L("then {0}", backupNames(r, true)) : "";
    return `<li class="job-${r.state}" ${r.spare ? `data-spool="${r.spare.id}"` : ""}>${sp ? sw(sp) : ""}<span class="grow">${esc(traySlot(r.slot, pid).replace("AMS 1 · ", ""))}<span class="sub">${fmtW(r.need_g)}${r.low ? " · " + L("spool almost empty") : r.have_g != null ? " " + L(r.weighed ? "of {0} g (weighed)" : "of approx. {0} g", r.have_g) : ""}${backup}${spare ? `<br>${spare}` : ""}</span></span>
      <span class="jobst"><i aria-hidden="true">${ST[r.state][0]}</i> ${ST[r.state][1]}</span></li>`;
  }).join("")}</ul>`;
}
function fmtMin(m) { return m == null ? "" : m >= 60 ? `${Math.floor(m / 60)} h ${Math.round(m % 60)} min` : `${Math.round(m)} min`; }
// camera image: its own element so the 10-second redraw does not interrupt the stream
// shown whenever the printer card is unfolded, unless closed with its × (remembered on this device until opened again)
const camOff = () => pref("camOff", "") === "1";
// two pictures at most: the one in the open card (cam.box, #pcam) and the small window's own (cam.pipBox). Each node keeps
// its stream in box._s, so both can run at the same time, for two printers
const cam = { open: !camOff(), big: false, box: null, hold: null, dlg: false, pip: "", pipEl: null, pipBox: null, bigBox: null };
function syncCam() {
  const on = (SET().camera || "off") !== "off", card = shownPrinter(), box = $("#pcam");
  const inCard = on && !!card?.connected && !$("#printer").hidden && $("#printer").getClientRects().length > 0;   // not in a hidden view
  if (cam.pip && printerData && !(on && pipPrinter())) camPip("");      // camera switched off or printer deleted
  const away = !!cam.pip && card?.id === cam.pip, here = cam.open && !away, tg = $("#pcamtoggle");
  if (tg) {
    tg.hidden = !inCard; tg.classList.toggle("open", here); tg.title = L(away ? "Show here again" : here ? "Hide camera" : "Show camera"); tg.setAttribute("aria-expanded", here);
    tg.querySelector(".camaway").textContent = away ? L("Picture-in-picture") : "";
  }
  if (box) {
    // the control window shows its own picture meanwhile; behind a large window every picture would blur the page anew
    const want = inCard && here && !document.hidden && !cam.dlg && !listDlg && !printSheet && !lapSheet && !(cam.big && cam.bigBox !== box);
    box.hidden = !(inCard && here);   // it keeps its place while it pauses (behind a window, in another tab), with the last picture: nothing jumps
    camStream(box, want, card?.id);
    if (!want && cam.bigBox === box) camBig(false);
  }
  if (cam.pipBox) {
    const want = !!pipPrinter()?.connected && !document.hidden && cam.dlg !== cam.pip;
    camStream(cam.pipBox, want, cam.pip); pipSync();
    if (!want && cam.bigBox === cam.pipBox) camBig(false);
  }
}
function camStream(box, want, pid) {
  const s = box._s, img = box.querySelector("img");
  if (!want && s.want && pid === s.pid) camStill(box);
  if (s.pid && pid && pid !== s.pid) camStill(box, false);
  if (want && (!s.want || s.pid !== pid || Date.now() - s.since > 540000)) {   // reconnect after 9 minutes (the server ends the stream after 10)
    if (s.want && s.pid === pid) camStill(box);
    box.classList.remove("live"); s.since = Date.now(); s.pid = pid;
    camPlay(img, camSrc(box));
    // DRU-4: a stream that ends without any picture gives no error event in every browser: check after 25 s
    clearTimeout(s.wd); s.wd = setTimeout(() => { if (s.want && !box.classList.contains("live")) img.onerror(); }, 25000);
  } else if (!want && s.want) {
    camPlay(img, "data:,"); box.classList.remove("live");
  }
  s.want = want;
}
// Home Assistant's sidebar (ingress) cuts "; boundary=frame" off the stream's content type, and no browser shows such a
// stream in an <img>. There the page reads the stream itself (raw: Safari doesn't give scripts a multipart answer);
// each part says how long its picture is.
const INGRESS = location.pathname.startsWith("/api/hassio_ingress/");
// Safari (and every browser on iPhone and iPad) never closes such a stream of an <img>, neither by another picture nor by
// removing it: after a few visits all connections were taken and the page stood still. Read by the page it does close.
const CAMREAD = INGRESS || "GestureEvent" in window;
function camPlay(img, src) {
  img._ac?.abort(); img._ac = null;
  if (!CAMREAD || src.startsWith("data:")) { img.src = src; return; }
  const ac = img._ac = new AbortController();
  camRead(img, src, ac.signal).catch(() => {}).then(() => { if (img._ac === ac) { img._ac = null; img.onerror(); } });   // ended or failed: reconnects like a broken <img>
}
async function camRead(img, src, signal) {
  const res = await fetch(src + "&raw=1", { signal }); if (!res.ok || !res.body) return;
  const rd = res.body.getReader(), dec = new TextDecoder("latin1");
  let buf = new Uint8Array(0), next = null, busy = false;
  const show = () => {   // one picture at a time; what arrives meanwhile is skipped except for the newest
    if (busy || !next || signal.aborted) return;
    const url = URL.createObjectURL(next), done = () => { URL.revokeObjectURL(url); busy = false; show(); };
    busy = true; next = null;
    img.addEventListener("load", done, { once: true }); img.src = url;
  };
  for (;;) {
    const { done, value } = await rd.read(); if (done) return;
    const all = new Uint8Array(buf.length + value.length); all.set(buf); all.set(value, buf.length); buf = all;
    for (;;) {
      const head = dec.decode(buf.subarray(0, 300)), end = head.indexOf("\r\n\r\n"), n = +(head.match(/Content-Length: (\d+)/i)?.[1] || 0);
      if (end < 0 && buf.length > 300 || end >= 0 && !n) return;   // not our stream
      if (end < 0 || buf.length < end + 4 + n) break;
      next = new Blob([buf.slice(end + 4, end + 4 + n)], { type: "image/jpeg" });
      buf = buf.slice(end + 4 + n + 2); show();
    }
  }
}
// the large window asks for the printer's full resolution, the preview gets a smaller picture (camera.py)
const camSharp = (box) => cam.bigBox === box || (cam.pipBox === box && pipAt.w > 640);      // the small window, too, once it is made large
const camSrc = (box) => `api/camera/stream?printer=${encodeURIComponent(box._s.pid)}${camSharp(box) ? "&hd=1" : ""}&t=${Date.now()}`;
function camHd(box) {
  if (box._s.want) { camStill(box); box.classList.remove("live"); box._s.since = Date.now(); camPlay(box.querySelector("img"), camSrc(box)); }
}
// the last picture stays as a still under the live one while the stream changes or pauses, the next one fades in over it
function camStill(box, keep = true) {
  const old = box.querySelector(".camstill"), img = box.querySelector("img");
  if (!keep) { old?.remove(); return; }
  if (!box.classList.contains("live") || !img?.naturalWidth) return;      // no new picture: the one before stays
  const c = old || document.createElement("canvas"); c.className = "camstill";
  try { c.width = img.naturalWidth; c.height = img.naturalHeight; c.getContext("2d").drawImage(img, 0, 0); } catch (e) { c.remove(); return; }
  if (!old) box.prepend(c);
}
function camToggle() {
  const b = document.createElement("button"); b.id = "pcamtoggle"; b.className = "pcamtoggle fold"; b.hidden = true;
  b.innerHTML = `<span class="camlab"><svg class="camico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="6" width="13" height="12" rx="2.5"/><path d="m15.5 10.5 5-3.2v9.4l-5-3.2"/><circle cx="6.5" cy="10" r="1.1" fill="currentColor" stroke="none"/></svg>${L("Camera")}</span> <span class="camaway"></span><span class="chev">›</span><span class="camx" aria-hidden="true">×</span>`;
  b.onclick = () => {
    if (cam.pip && shownPrinter()?.id === cam.pip) { cam.open = true; setPref("camOff", ""); camPip(""); return fadeInParts([$("#pcam")]); }      // back from the small window
    const slot = b.closest(".pcamslot"), box = $("#pcam");
    slot?._foldEnd?.();   // a glide still running ends first (a tap while it shrinks opens it again)
    setPref("camOff", cam.open ? "1" : "");   // × closes it for good, › brings it back
    if (!slot || !box || box.parentElement !== slot) { cam.open = !cam.open; return syncCam(); }
    const h0 = slot.getBoundingClientRect().height;
    if (cam.open && !box.hidden) {   // shrinks with the picture still in it, then the stream stops
      box.hidden = true; const h1 = slot.getBoundingClientRect().height; box.hidden = false;
      b.classList.remove("open");
      return slideHeight(slot, h0, h1, () => { cam.open = false; syncCam(); }, [box]);
    }
    cam.open = true; syncCam();
    slideHeight(slot, h0, slot.getBoundingClientRect().height); fadeInParts([box]);
  };
  return b;
}
function camBox() {
  const box = document.createElement("div"), s = box._s = { want: false, since: 0, pid: "" }; box.className = "pcam"; box.hidden = true;
  box.innerHTML = `<img alt=""><span class="sub">${L("Camera connecting …")}</span>`;
  const img = box.querySelector("img");
  img.onload = () => { box.classList.add("live"); if (cam.pipBox === box) pipShape(); const lab = box.querySelector("span.sub"); if (lab) lab.textContent = L("Camera connecting …"); };
  img.onerror = () => { if (!s.want) return; box.classList.remove("live"); camStill(box, false); clearTimeout(s.t);
    // DRU-4: the stream ended without a picture: say why (the server knows), then try again
    const lab = box.querySelector("span.sub");
    api(`api/camera?printer=${encodeURIComponent(s.pid)}`).then((c) => {
      const why = c.status === "error" ? c.detail : c.status !== "on" && c.last_error;
      if (lab && s.want && why) lab.textContent = L("Camera not reachable: {0}", tr(why));
    }).catch(() => {});
    s.t = setTimeout(() => { s.want = false; syncCam(); }, 5000); };
  const pb = document.createElement("button"); pb.type = "button"; pb.className = "campipbtn"; pb.innerHTML = PIP_SVG;
  pb.title = L("Picture-in-picture"); pb.setAttribute("aria-label", pb.title);
  pb.onclick = (e) => { e.stopPropagation(); camPip(s.pid); };
  box.append(pb);
  box.onclick = () => { if (cam.pipBox !== box) camBig(true); };
  return box;
}
// the card's own node: found again after the large window (which held it) is removed
function camCard() {
  const box = $("#pcam") || cam.box || camBox(); box.id = "pcam"; return (cam.box = box);
}
// the large camera picture: the mouse wheel (or two fingers) zooms where the pointer is, dragging moves it, a double
// click zooms in and back; the node goes back to the card, so everything is undone when the window closes
// (also for the timelapse player, there img is the video)
function camZoom(box, img = box.querySelector("img")) {
  const off = new AbortController(), on = (t, f) => box.addEventListener(t, f, { signal: off.signal, passive: false });
  const tag = document.createElement("button"); tag.type = "button"; tag.className = "camzoom"; tag.hidden = true; tag.title = L("Whole picture"); box.append(tag);
  const at = new Map(); let z = 1, x = 0, y = 0, gap = 0;
  const show = () => {
    const w = box.clientWidth, h = box.clientHeight;
    x = Math.min(0, Math.max(w - w * z, x)); y = Math.min(0, Math.max(h - h * z, y));
    img.style.transform = z > 1 ? `translate(${x}px, ${y}px) scale(${z})` : ""; box.classList.toggle("zoomed", z > 1);
    tag.hidden = z <= 1; tag.textContent = `${z.toLocaleString(NUMLOC(), { maximumFractionDigits: 1 })}×`;
  };
  const to = (nz, cx, cy) => {      // the spot under cx, cy stays where it is
    const r = box.getBoundingClientRect(), px = cx - r.left, py = cy - r.top; nz = Math.min(8, Math.max(1, nz)); if (nz < 1.03) nz = 1;
    x = px - (px - x) * nz / z; y = py - (py - y) * nz / z; z = nz; show();
  };
  on("wheel", (e) => { e.preventDefault(); to(z * Math.exp(-Math.max(-120, Math.min(120, e.deltaY * (e.deltaMode ? 30 : 1))) * 0.0022), e.clientX, e.clientY); });
  on("dblclick", (e) => { if (!e.target.closest(".camzoom")) to(z > 1 ? 1 : 2.5, e.clientX, e.clientY); });
  on("dragstart", (e) => e.preventDefault());
  on("pointerdown", (e) => { if (e.target.closest(".camzoom") || e.button) return; at.set(e.pointerId, [e.clientX, e.clientY]); gap = 0; if (z > 1 || at.size > 1) box.setPointerCapture(e.pointerId); });
  on("pointermove", (e) => {
    const p = at.get(e.pointerId); if (!p) return;
    if (at.size === 1) { if (z > 1) { x += e.clientX - p[0]; y += e.clientY - p[1]; box.classList.add("moving"); show(); } at.set(e.pointerId, [e.clientX, e.clientY]); return; }
    at.set(e.pointerId, [e.clientX, e.clientY]);
    const [a, b] = [...at.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
    if (gap) to(z * d / gap, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
    gap = d;
  });
  for (const t of ["pointerup", "pointercancel"]) on(t, (e) => { at.delete(e.pointerId); gap = 0; box.classList.remove("moving"); });
  tag.onclick = (e) => { e.stopPropagation(); z = 1; show(); };
  addEventListener("resize", show, { signal: off.signal });
  return () => { off.abort(); tag.remove(); img.style.transform = ""; box.classList.remove("zoomed", "moving"); };
}
// tap on the camera: the same picture in a large dialog with an X (the stream keeps running, the node just moves)
function camBig(on, small = false) {      // small: from the small window
  const cur = $("#camdlg");
  if (!on) {
    if (!cur || !cam.big) return;
    const was = cam.bigBox; cam.big = false; cam.bigBox = null; cur.classList.remove("in"); cam.unzoom?.(); cam.unzoom = null; camHd(was);
    setTimeout(() => { if (was === cam.pipBox) pipTake(); cam.hold = null; cur.remove(); if (printerData) drawPrinter(); }, 180);
    return;
  }
  const box = small ? cam.pipBox : $("#pcam");
  if (cur || !box || !box.classList.contains("live")) return;
  // a still picture keeps the place in the card while the node is in the window
  camStill(box); if (!small) box.before(cam.hold = camHold(box));
  cam.big = true; cam.bigBox = box; camHd(box);
  const p = small ? pipPrinter() : shownPrinter();
  const wrap = document.createElement("div"); wrap.className = "dlgwrap camwrap"; wrap.id = "camdlg"; if (small) wrap.dataset.small = 1;
  wrap.innerHTML = `<div class="dlg camdlg" role="dialog" aria-modal="true"><div class="camhead"><h3>${esc(L("Camera"))}${p ? ` <span class="sub">${esc(p.printer_name || ("Bambu Lab " + (p.model || "")))}</span>` : ""}</h3>
    <button class="camx camsmall" aria-label="${esc(L("Picture-in-picture"))}" title="${esc(L("Picture-in-picture"))}">${PIP_SVG}</button>
    <button class="camx" aria-label="${esc(L("Close"))}" title="${esc(L("Close"))}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div><div class="camhold"></div></div>`;
  wrap.querySelector(".camhold").append(box); cam.unzoom = camZoom(box);
  wrap.onclick = (e) => {
    if (e.target.closest(".camsmall") && !small) return camPip(box._s.pid);
    if (e.target === wrap || e.target.closest(".camx")) camBig(false);
  };
  document.body.append(wrap);
  requestAnimationFrame(() => wrap.classList.add("in"));
  wrap.querySelector(".camx:not(.camsmall)").focus();
  syncCam();
}
function camHold(box) {
  const hold = document.createElement("div"), last = box.querySelector(".camstill"); hold.className = "pcam hold";
  if (last) { const c = last.cloneNode(); c.getContext("2d").drawImage(last, 0, 0); hold.append(c); }
  return hold;
}
// The small window: the same camera picture in a box of its own that stays in front on every page. It can be moved and
// made larger; this device remembers both (as a share of the free space, so it also fits after turning the phone).
const PIP_SVG = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 10V7a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h4"/><rect x="12.5" y="13" width="8.5" height="6.5" rx="1.6" fill="currentColor"/></svg>`;
// only on screens with room for it (a phone in either direction is too small: the window would cover what you came for)
const PIP_ROOM = matchMedia("(min-width: 701px) and (min-height: 501px)");
const pipPrinter = () => (printerData?.printers || []).find((p) => p.id === cam.pip);
const pipAt = (() => { try { const a = JSON.parse(pref("camPipAt", "")); if ([a.w, a.x, a.y].every(Number.isFinite)) return a; } catch (e) {} return { w: 0, x: 1, y: 1 }; })();
const pipKeep = (id) => { try { id ? sessionStorage.setItem("camPip", id) : sessionStorage.removeItem("camPip"); } catch (e) {} };
const pipKept = () => { try { return sessionStorage.getItem("camPip") || ""; } catch (e) { return ""; } };
function camPip(pid) {
  if (!pid) {
    const el = cam.pipEl; if (!el) return;
    const box = cam.pipBox, back = box && shownPrinter()?.id === cam.pip && cam.bigBox !== box;
    if (box && cam.bigBox === box) camBig(false);
    cam.pip = ""; cam.pipEl = null; cam.pipBox = null; pipKeep("");
    if (box) {      // the picture goes back to its card (or ends, when another printer's card is open), a still one fades out
      camStill(box); if (el.contains(box)) { box.before(camHold(box)); box.remove(); }
      if (back) { $("#pcam")?.remove(); box.id = "pcam"; cam.box = box; } else camStream(box, false, "");
    }
    el.classList.remove("in"); setTimeout(() => el.parentElement?.remove(), 180);
    if (printerData) drawPrinter();
    return;
  }
  if (!pid || cam.pip === pid || !PIP_ROOM.matches) return;
  if (cam.pip) camPip("");      // it changes to this printer
  const card = $("#pcam");
  if (card?._s.pid === pid) { cam.pipBox = card; card.id = ""; cam.box = null; } else cam.pipBox = camBox();
  cam.pip = pid; pipKeep(pid);
  const field = document.createElement("div"); field.className = "pipfield";
  field.innerHTML = `<div class="campip" role="region" tabindex="0" aria-label="${esc(L("Camera"))}"><div class="pipbar"><span class="pipname"></span>
      <button type="button" data-pip="big" title="${esc(L("Large view"))}" aria-label="${esc(L("Large view"))}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7"/></svg></button>
      <button type="button" data-pip="close" title="${esc(L("Close"))}" aria-label="${esc(L("Close"))}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>
    ${["tl", "tr", "bl", "br"].map((c) => `<i class="pipgrip ${c}" data-grip="${c}"></i>`).join("")}</div>`;
  document.body.append(field);
  const el = cam.pipEl = field.firstElementChild;
  pipMoves(el);
  el.addEventListener("click", (e) => { const b = e.target.closest("[data-pip]"); if (b) b.dataset.pip === "big" ? camBig(true, true) : camPip(""); });
  el.addEventListener("dblclick", (e) => { if (!e.target.closest("[data-pip]")) camBig(true, true); });
  if (cam.bigBox === cam.pipBox) camBig(false);      // the large window hands the picture over when it has faded
  else { pipTake(); if (printerData) drawPrinter(); }      // the card makes itself a new node
}
function pipTake() {      // the camera node moves into the small window; in the card only its line with "Camera" stays
  const el = cam.pipEl, box = cam.pipBox; if (!el) return;
  let from = null;
  if (!el.contains(box)) {
    if (!box.hidden && box.isConnected) from = box.getBoundingClientRect();
    camStill(box); box.hidden = false; el.prepend(box);
  }
  pipShape(); syncCam();
  if (from?.width && !calmOn()) {      // it flies from where the picture was to its place
    const k = from.width / el.offsetWidth, f = el.parentElement.getBoundingClientRect();
    el.style.transition = "none"; el.classList.add("in");
    el.animate([{ transformOrigin: "0 0", transform: `translate(${from.left - f.left - el.offsetLeft}px, ${from.top - f.top - el.offsetTop}px) scale(${k})` }, { transformOrigin: "0 0", transform: "none" }],
      { duration: 340, easing: "cubic-bezier(.3,.9,.3,1)" });
    requestAnimationFrame(() => (el.style.transition = ""));
  } else requestAnimationFrame(() => el.classList.add("in"));
}
function pipSync() {
  const el = cam.pipEl, p = pipPrinter(); if (!el) return;
  el.parentElement.classList.toggle("off", cam.bigBox === cam.pipBox || cam.dlg === cam.pip);      // the large picture and this printer's control window show it themselves
  const act = p && PACTIVE.includes(p.state) && p.progress != null;
  el.querySelector(".pipname").textContent = p ? `${p.printer_name || "Bambu Lab " + (p.model || "")}${act ? ` · ${Math.round(p.progress)} %` : p.connected ? "" : " · " + L("not connected")}` : "";
}
function pipShape() {      // size and place from what this device remembers, always inside the window
  const el = cam.pipEl, f = el?.parentElement; if (!f) return;
  const img = el.querySelector("img"), ar = img?.naturalWidth > 40 ? img.naturalWidth / img.naturalHeight : cam.ar || 1680 / 1080; cam.ar = ar;
  const W = f.clientWidth, H = f.clientHeight, key = [W, H, ar, pipAt.w, pipAt.x, pipAt.y].join(); if (el._at === key) return; el._at = key;
  const max = Math.max(120, Math.min(W, H * ar)), w = Math.min(max, Math.max(Math.min(170, max), pipAt.w || Math.min(360, W * .55))), h = w / ar;
  Object.assign(el.style, { width: w + "px", height: h + "px", left: pipAt.x * Math.max(0, W - w) + "px", top: pipAt.y * Math.max(0, H - h) + "px" });
}
function pipMoves(el) {
  const f = el.parentElement, share = (v, free) => (free > 0 ? Math.min(1, Math.max(0, v / free)) : 0);
  const put = (x, y, w) => {
    const ar = cam.ar || 1680 / 1080; w = Math.max(Math.min(170, f.clientWidth), Math.min(w, f.clientWidth, f.clientHeight * ar));
    pipAt.w = w; pipAt.x = share(x, f.clientWidth - w); pipAt.y = share(y, f.clientHeight - w / ar); pipShape();
  };
  const now = () => ({ x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight }), save = () => setPref("camPipAt", JSON.stringify(pipAt));
  let d = null;
  el.addEventListener("pointerdown", (e) => {
    if (e.button || d || e.target.closest("[data-pip]")) return;
    d = { sharp: camSharp(cam.pipBox), id: e.pointerId, px: e.clientX, py: e.clientY, grip: e.target.dataset.grip || "", ...now() }; el.setPointerCapture(e.pointerId);
  });
  el.addEventListener("pointermove", (e) => {
    if (d?.id !== e.pointerId) return;
    const dx = e.clientX - d.px, dy = e.clientY - d.py;
    if (!d.on && Math.hypot(dx, dy) < 4) return;
    d.on = true; el.classList.add("moving");
    if (!d.grip) return put(d.x + dx, d.y + dy, d.w);
    const left = d.grip[1] === "l", top = d.grip[0] === "t", ar = d.w / d.h, gx = left ? -dx : dx, gy = (top ? -dy : dy) * ar;
    const free = Math.min(f.clientWidth, f.clientHeight * ar), w = Math.max(Math.min(170, free), Math.min(free, d.w + (Math.abs(gx) > Math.abs(gy) ? gx : gy)));
    put(left ? d.x + d.w - w : d.x, top ? d.y + d.h - w / ar : d.y, w);      // the corner across stays where it is
  });
  for (const t of ["pointerup", "pointercancel"]) el.addEventListener(t, (e) => { if (d?.id !== e.pointerId) return; if (d.on) save(); if (d.sharp !== camSharp(cam.pipBox)) camHd(cam.pipBox); d = null; el.classList.remove("moving"); });
  el.addEventListener("dragstart", (e) => e.preventDefault());
  el.addEventListener("keydown", (e) => {
    if (e.target !== el) return;
    const a = now(), s = { ArrowLeft: [-20, 0], ArrowRight: [20, 0], ArrowUp: [0, -20], ArrowDown: [0, 20] }[e.key];
    if (s) put(a.x + s[0], a.y + s[1], a.w); else if (e.key === "+") put(a.x, a.y, a.w + 30); else if (e.key === "-") put(a.x, a.y, a.w - 30); else if (e.key === "Enter") camBig(true, true); else return;
    e.preventDefault(); save();
  });
}
addEventListener("resize", () => pipShape());
PIP_ROOM.addEventListener?.("change", (e) => { if (!e.matches) camPip(""); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && cam.big) camBig(false); });
document.addEventListener("visibilitychange", () => syncCam());
setInterval(syncCam, 30000);
