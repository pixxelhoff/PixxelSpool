// Short tour, start of the app
// ------------------------------------------------------------ short tour after the wizard
// A few spotlights on the main parts of the screen. Each step names candidate elements; the first visible one is
// highlighted, so the tour fits every navigation layout (hamburger, top bar, tab row).
const TOUR = [
  { sel: ["#panel"], title: "Place a spool", text: "It all starts here: place a spool on the reader. PixxelSpool recognizes it and shows you where it belongs." },
  { sel: ["header .search"], title: "Search", text: "Type a color, number, line or place, and you instantly see where the matching spool is." },
  { sel: ["#cabs .slot", "#cabs"], row: true, title: "Your storage", text: "Every field is a place in your storage. Tap a spool to look at it. Without a reader, add spools under Options › Add spool manually." },
  { sel: ["#burger", "#nav", "#tabbar"], title: "Menu", text: "Switch here between Storage, Jobs, Shopping, Colors, Statistics and Options." },
  { sel: ["#stats", "#bell"], multi: true, title: "Status and notices", text: "The status shows reader, printer and Home Assistant. The bell collects notices, for example when a spool is almost empty." },
];
let tour = null;
function tourTarget(step) {
  // the first match that is visible: the first storage may be folded or hidden
  for (const sel of step.sel) for (const el of document.querySelectorAll(sel)) {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden") return el;
  }
  return null;
}
// the area a step highlights: its first visible element, or all of its visible elements together (union)
function tourRect(step) {
  const first = tourTarget(step); if (!first) return null;
  const at = first.getBoundingClientRect(), row = step.row && first.matches(".slot");
  if (!step.union && !row) return at;
  // row: the slot together with its neighbours on the same level
  const rs = (row ? [...first.parentElement.querySelectorAll(":scope > .slot")] : step.sel.map((sel) => $(sel))).filter(Boolean).map((el) => el.getBoundingClientRect())
    .filter((r) => r.width > 0 && (!row || Math.abs(r.top - at.top) < 4));
  const top = Math.min(...rs.map((r) => r.top)), left = Math.min(...rs.map((r) => r.left));
  const bottom = Math.max(...rs.map((r) => r.bottom)), right = Math.max(...rs.map((r) => r.right));
  return { top, left, bottom, right, width: right - left, height: bottom - top };
}
function startTour(afterWizard = false) {
  document.body.classList.remove("hintdue");   // from here on the tour itself holds the questions back
  if (tour) return;
  closeNav();
  if (view !== "storage") showView("storage");
  const box = document.createElement("div");
  box.id = "tour";
  box.innerHTML = `<svg class="tourmask" hidden><path fill-rule="evenodd"/></svg><div class="tourspot"></div><div class="tourspot extra nomask" hidden></div><div class="tourtip" role="dialog" aria-live="polite"><b></b><p></p>
    <div class="tourfoot"><span class="tourdots"></span><button class="small tourskip"></button><button class="small primary tournext"></button></div></div>`;
  document.body.appendChild(box);
  tour = { i: 0, box, afterWizard };
  box.querySelector(".tourskip").onclick = () => endTour();
  box.querySelector(".tournext").onclick = () => tourGo(1);
  box.onclick = (e) => { if (e.target === box) tourGo(1); };
  addEventListener("resize", placeTour); addEventListener("scroll", placeTour, true);
  addEventListener("keydown", tourKey);
  tourGo(0);
}
function tourKey(e) {
  if (e.key === "Escape") endTour();
  else if (e.key === "ArrowRight" || e.key === "Enter") { e.preventDefault(); tourGo(1); }
  else if (e.key === "ArrowLeft") tourGo(-1);
}
function tourGo(d) {
  let i = tour.i + d;
  while (i >= 0 && i < TOUR.length && !tourTarget(TOUR[i])) i += d || 1;   // skip parts this layout does not show
  if (i < 0) i = tour.i;
  if (i >= TOUR.length) return endTour();
  tour.i = i;
  const st = TOUR[i], b = tour.box;
  b.querySelector(".tourtip b").textContent = L(st.title);
  b.querySelector(".tourtip p").textContent = L(st.text);
  const shown = TOUR.map((s, k) => k).filter((k) => tourTarget(TOUR[k])), last = i === shown[shown.length - 1];   // dots only for parts this layout shows
  b.querySelector(".tourdots").innerHTML = shown.map((k) => `<i class="${k === i ? "on" : ""}"></i>`).join("");
  b.querySelector(".tourskip").textContent = L("Skip");
  b.querySelector(".tourskip").hidden = last;
  b.querySelector(".tournext").textContent = last ? L("Finished") : L("Next");
  const el = tourTarget(st), r = el.getBoundingClientRect(), head = tourHead(el);
  if (r.height > innerHeight - head - 24) scrollBy({ top: r.top - head - 16, behavior: "smooth" });      // taller than the page: from its top
  else if (r.top < head || r.bottom > innerHeight) el.scrollIntoView({ block: "center", behavior: "smooth" });
  placeTour(); setTimeout(placeTour, 400);
}
// the storage scrolls under the header: its frame ends there
const tourHead = (el) => el.closest("#cabs") ? Math.max(0, $("header")?.getBoundingClientRect().bottom || 0) : 0;
function placeTour() {
  if (!tour) return;
  const step = TOUR[tour.i], r = tourRect(step); if (!r) return;
  const pad = 6, b = tour.box, head = tourHead(tourTarget(step));
  const box = (q) => { const t = Math.max(head + 4, q.top - pad), l = Math.max(4, q.left - pad);
    return { top: t, left: l, h: Math.min(q.bottom + pad, innerHeight - 4) - t, w: Math.min(q.right + pad, innerWidth - 4) - l }; };
  const px = (q) => ({ top: q.top + "px", left: q.left + "px", width: q.w + "px", height: q.h + "px" });
  // multi: each element gets its own spot (e.g. status and bell, without the menu between them)
  const parts = step.multi ? step.sel.map((sel) => $(sel)).filter((el) => el && el.getBoundingClientRect().width > 0).map((el) => box(el.getBoundingClientRect())) : [];
  const multi = parts.length > 1, spot = b.querySelector(".tourspot"), extra = b.querySelector(".tourspot.extra"), mask = b.querySelector(".tourmask");
  spot.classList.toggle("nomask", multi); extra.hidden = !multi; mask.toggleAttribute("hidden", !multi);
  const { top, left, h, w } = box(r);
  Object.assign(spot.style, px(multi ? parts[0] : { top, left, h, w }));
  if (multi) {
    Object.assign(extra.style, px(parts[1]));
    const rr = (q, k = 18) => `M${q.left + k},${q.top}h${q.w - 2 * k}a${k},${k} 0 0 1 ${k},${k}v${q.h - 2 * k}a${k},${k} 0 0 1 -${k},${k}h-${q.w - 2 * k}a${k},${k} 0 0 1 -${k},-${k}v-${q.h - 2 * k}a${k},${k} 0 0 1 ${k},-${k}z`;
    mask.setAttribute("viewBox", `0 0 ${innerWidth} ${innerHeight}`);
    mask.querySelector("path").setAttribute("d", `M0,0H${innerWidth}V${innerHeight}H0z` + parts.map((q) => rr(q, Math.min(18, q.h / 2, q.w / 2))).join(""));
  }
  const tip = b.querySelector(".tourtip"), tw = tip.offsetWidth, th = tip.offsetHeight, gap = 12;
  let y = top + h + gap;
  if (y + th > innerHeight - 8) y = top - th - gap;                   // not enough room below: above
  if (y < 8) y = Math.min(innerHeight - th - 8, Math.max(8, top + 16)); // large targets: over the target
  const x = Math.min(innerWidth - tw - 8, Math.max(8, left + w / 2 - tw / 2));
  Object.assign(tip.style, { top: y + "px", left: x + "px" });
}
function endTour() {
  if (!tour) return;
  setPref("tourdone", "1");
  removeEventListener("resize", placeTour); removeEventListener("scroll", placeTour, true); removeEventListener("keydown", tourKey);
  const b = tour.box, after = tour.afterWizard; tour = null;
  b.classList.add("closing"); setTimeout(() => b.remove(), 300);
  if (after) { document.body.classList.add("hintdue"); setTimeout(batchHint, 500); }
}
// QR code of the address and the three steps to the home screen (on the phone itself: a link instead of the code)
function phoneGuide(r, lead = "") {
  const share = `<svg class="iphshare" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5v11M8.2 7.2 12 3.5l3.8 3.7"/><path d="M8.5 10.5H6.8a1.3 1.3 0 0 0-1.3 1.3v7.4a1.3 1.3 0 0 0 1.3 1.3h10.4a1.3 1.3 0 0 0 1.3-1.3v-7.4a1.3 1.3 0 0 0-1.3-1.3h-1.7"/></svg>`;
  const step = (n, t) => `<li><span class="bhn">${n}</span><span>${t}</span></li>`;
  return `<div class="iphwrap">
      ${PHONE ? "" : `<div class="iphqr">${r.qr || ""}<code>${esc(r.url)}</code></div>`}
      <div class="iphtext">${lead}
        <ol class="bhsteps">${step(1, PHONE ? L("Open {0} in Safari.", extLink(r.url, r.url)) : esc(L("Scan the code with the camera and open the link in Safari.")))}${step(2, L("Tap Share {0} at the bottom.", share))}${step(3, esc(L("Choose “Add to Home Screen”, then “Add”.")))}</ol>
        <p class="sub iphand">${esc(L("Android: in Chrome open the menu ⋮ and choose “Add to Home screen”."))}</p></div></div>`;
}
// Options › About: open PixxelSpool on the phone and put it on the home screen. Without remote access the address only works at home, the window says so.
async function phoneTip() {
  if (overview?.host?.direct === false) {     // Home Assistant app with direct access off: no address for the phone
    await ask(L("Direct access in the home network is switched off. On your phone, open PixxelSpool in the Home Assistant app, in the sidebar."),
      { title: L("PixxelSpool on your iPhone"), ok: L("Got it"), noCancel: true });
    return;
  }
  let r; try { r = await api("api/phone"); } catch (e) { toast(tr(e.message)); return; }
  const go = await ask(`${phoneGuide(r, `<p class="sub">${esc(L("Put PixxelSpool on your home screen: it then opens like an app."))}</p>`)}
    <p class="iphnote${r.local ? " local" : ""}">${esc(!r.local ? L("This is your remote access address: it works at home and on the go.")
      : overview?.host?.remote === false ? L("This address only works in your home network (same Wi-Fi). On the go, open PixxelSpool in the Home Assistant app, in the sidebar.")
      : L("This address only works in your home network (same Wi-Fi). To use PixxelSpool on the go, set up remote access under Options › Remote access."))}</p>`,
    { block: true, cls: "phonedlg", title: L("PixxelSpool on your iPhone"), ok: L("Got it"), noCancel: true,
      extra: r.local && overview?.host?.remote !== false ? [{ label: L("Set up remote access"), value: "remote" }] : [] });
  if (go === "remote") openOpt("remotetool");
}
// after the first tour: a hint on the bulk inventory for everyone with many spools to put away
async function batchHint() {
  document.body.classList.remove("hintdue");   // its window is open from here on, which holds the questions back by itself
  const step = (n, t) => `<li><span class="bhn">${n}</span>${t}</li>`;
  const r = await ask(`<div class="bhint"><span class="bhico" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="m12 3 9 5-9 5-9-5z"/><path d="m3 13 9 5 9-5"/></svg></span>
    <h3>${L("Many spools to put away?")}</h3>
    <p class="sub">${L("The bulk inventory saves you the work: scan all spools one after the other, PixxelSpool then suggests a slot for each.")}</p>
    <ol class="bhsteps">${step(1, L("Scan all spools"))}${step(2, L("Check the suggested slots"))}${step(3, L("Put them away"))}</ol>
    <div class="bhtips"><p>${T("batchLogo")}</p><p>${T("batchTip")}</p></div>
    <p class="sub bhlater">${L("You find it later under Options › Bulk inventory.")}</p>
    ${allSpools().length ? "" : `<p class="sub bhimp">${L("Already listed in another program?")} <button type="button" class="linkbtn" data-dx="0">${L("Import data")}</button></p>`}</div>`,
    { block: true, ok: T("batchStart"), cancel: L("Later"), extra: [{ label: L("Import data"), value: "import", hidden: true }] });
  if (r === true) manyStart();
  if (r === "import") openOpt("spoolmantool");
}
$("#touropen").onclick = () => startTour();


document.body.dataset.view = view;
applyLang();
// the arranging card's height, so the storage can scroll its last rows above it
if (window.ResizeObserver) new ResizeObserver(() => document.documentElement.style.setProperty("--sbh", ($("#sortbar").offsetHeight || 0) + "px")).observe($("#sortbar"));
const booted = refresh().then(render);
api("api/batch").then(async (b) => { batch = b; drawBatch(); await booted; manyResume(); });
connectLive();
// logo and name in the header lead back to the storage
document.querySelectorAll("header img.logo, header h1").forEach((el) => (el.onclick = () => {
  if (view !== "storage") showView("storage");
  window.scrollTo({ top: 0, behavior: "smooth" });
}));
// large colour preview from the swatch in the spool panel; closes with ×, Esc or a tap beside it
document.addEventListener("click", (e) => {
  if (!e.target.closest("[data-swzoom]") || panel?.kind !== "spool") return;
  const s = panel.spool, prev = document.activeElement;
  const box = document.createElement("div"); box.className = "swzoom"; box.setAttribute("role", "dialog"); box.setAttribute("aria-modal", "true");
  // the profile card: colour without the refill hatching, name, number, temperatures, what is left
  box.innerHTML = `<button class="swx" aria-label="${esc(T("close"))}">×</button>
    <img class="swcard" src="${cardCanvas(s).toDataURL("image/png")}" alt="${esc(`${s.line} ${cname(s)}`)}">
    <button type="button" class="swshare">${esc(L("Share profile card"))}</button>`;
  box.querySelector(".swshare").onclick = (ev) => { ev.stopPropagation(); shareCard(s); };
  document.body.append(box); requestAnimationFrame(() => box.classList.add("in"));
  const close = () => { document.removeEventListener("keydown", key, true); box.classList.remove("in"); setTimeout(() => box.remove(), 200); prev?.focus?.(); };
  const key = (ev) => { if (ev.key === "Escape") { ev.preventDefault(); ev.stopPropagation(); close(); } };
  document.addEventListener("keydown", key, true);
  box.onclick = (ev) => { if (!ev.target.closest(".swcard, .swshare")) close(); };
  box.querySelector(".swx").focus();
});
