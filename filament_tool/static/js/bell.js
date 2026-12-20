// Notifications
// ------------------------------------------------------------ notifications (bell)
const bell = { unread: 0, last: null, items: [], gone: new Set() };      // gone: deleted here, the server may still list them
const NICON = { ok: "✓", bad: "!", warn: "!", info: "i" };
function setBell(n) {
  if (!n) return;
  const first = bell.last === null;
  if (!first && n.last > bell.last && n.unread > bell.unread) { beep("note"); loadBell(true); }
  bell.unread = n.unread; bell.last = n.last;
  const b = $("#bell .badge");
  b.hidden = !n.unread; b.textContent = n.unread > 9 ? "9+" : n.unread;
  $("#bell").classList.toggle("has", !!n.unread);
  if ($("#bell").classList.contains("open")) loadBell();
}
function ago(ts) {
  const d = new Date(ts.replace(" ", "T")), m = Math.round((Date.now() - d) / 60000);
  if (m < 1) return L("just now");
  if (m < 60) return L("{0} min ago", m);
  if (m < 60 * 24) return L("{0} h ago", Math.round(m / 60));
  return fmtDayShort(d) + " " + fmtTime(d);
}
const ntext = (n) => ["print", "printer"].includes(n.kind) && !n.title.startsWith("Button at") ? L(n.title, ...(n.args || [])) : L(n.title, ...(n.args || []).map((a) => (typeof a === "string" ? (/^\d{4}-\d{2}-\d{2}$/.test(a) ? dateShort(a) : tr(a)) : a)));
async function loadBell(toastNew = false) {
  try { const r = await api("api/notices"); bell.items = r.items.filter((n) => !bell.gone.has(n.id)); } catch (e) { return; }
  // not when the same text shows already (with its own button, e.g. "Undo" after an automatic assignment)
  const n = bell.items[0], shown = $("#toast");
  if (toastNew && n && !n.read && (shown.hidden || !shown.textContent.startsWith(ntext(n)))) toast(ntext(n));
  drawBell();
}
const CALM = { get matches() { return calmOn(); } };
// Many switches sit in parts that are drawn anew right after a tap (delivery bar, storage editor, lists): the new
// switch would stand at its end at once. It starts where the old one was and slides over.
let tglLast = null;
const tglKey = (i) => i.id || [...i.attributes].filter((a) => a.name.startsWith("data-")).map((a) => a.name + "=" + a.value).join(" ");
document.addEventListener("change", (e) => {
  const i = e.target;
  if (i.matches?.(".tgl input")) tglLast = { k: tglKey(i), on: i.checked, el: i, t: performance.now() };
}, true);
new MutationObserver((muts) => {
  if (!tglLast || performance.now() - tglLast.t > 800) return;
  for (const m of muts) for (const n of m.addedNodes) {
    if (n.nodeType !== 1) continue;
    for (const i of n.matches(".tgl input") ? [n] : n.querySelectorAll(".tgl input")) {
      if (i === tglLast.el || i.checked !== tglLast.on || tglKey(i) !== tglLast.k) continue;
      const ui = i.nextElementSibling; if (!ui?.classList.contains("tglui")) continue;
      ui.classList.add(i.checked ? "was-off" : "was-on"); void ui.offsetWidth;
      requestAnimationFrame(() => requestAnimationFrame(() => ui.classList.remove("was-off", "was-on")));
      tglLast = null; return;
    }
  }
}).observe(document.body, { childList: true, subtree: true });
// slide a notification out to the side and close the gap it leaves (keep: the gap stays, the whole list goes)
function noteOut(li, { delay = 0, dir = 1, keep = false } = {}) {
  li.classList.add("going");
  if (CALM.matches || !li.animate) { if (!keep) li.remove(); return Promise.resolve(); }
  const h = li.offsetHeight, opt = { easing: "cubic-bezier(.32,.72,0,1)", fill: "forwards" };
  const out = li.animate([{ transform: li.style.transform || "translateX(0)", opacity: li.style.opacity || 1 }, { transform: `translateX(${dir * 105}%)`, opacity: 0 }], { ...opt, duration: 300, delay }).finished;
  if (keep) return out;
  return li.animate([{ height: `${h}px`, paddingTop: "10px", paddingBottom: "10px", marginBottom: "6px" }, { height: "0px", paddingTop: "0px", paddingBottom: "0px", marginBottom: "0px" }],
    { ...opt, duration: 320, delay: delay + 110 }).finished.then(() => li.remove());
}
async function delNote(li, dir = 1) {
  if (li.classList.contains("going")) return;
  const id = +li.dataset.nid;
  bell.gone.add(id); bell.items = bell.items.filter((n) => n.id !== id);
  const gone = noteOut(li, { dir, keep: !bell.items.length });
  bellHead();
  try { setBell(await api(`api/notices/${id}`, { method: "DELETE" })); } catch (err) { toast(tr(err.message)); bell.gone.delete(id); await gone; li.remove(); loadBell(); return; }
  await gone;
  if (!bell.items.length) bellEmpty();
}
async function clearBell() {
  const body = $("#bell .bellbody"), ids = bell.items.map((n) => n.id), box = body.getBoundingClientRect();
  ids.forEach((id) => bell.gone.add(id)); bell.items = [];
  // only those in sight go one after the other
  const lis = [...body.querySelectorAll("li[data-nid]:not(.going)")], seen = lis.filter((li) => { const r = li.getBoundingClientRect(); return r.bottom > box.top && r.top < box.bottom; });
  const gone = Promise.all(lis.map((li) => noteOut(li, { delay: Math.max(0, seen.indexOf(li)) * 35, keep: true })));
  try { setBell(await api("api/notices", { method: "DELETE" })); } catch (err) { toast(tr(err.message)); ids.forEach((id) => bell.gone.delete(id)); await gone; lis.forEach((li) => li.remove()); loadBell(); return; }
  await gone; bellEmpty();
}
// the last one is gone: the list gives way to "All caught up", the window shrinks with it
function bellEmpty() {
  if (bell.items.length) return drawBell();       // a new one came in meanwhile
  const body = $("#bell .bellbody"), h = body.offsetHeight;
  body.querySelectorAll("li.going").forEach((li) => li.remove()); drawBell();
  if ($("#bell").classList.contains("open") && !CALM.matches && body.animate && h !== body.offsetHeight) body.animate([{ height: `${h}px` }, { height: `${body.offsetHeight}px` }], { duration: 300, easing: "cubic-bezier(.32,.72,0,1)" });
}
const bellHead = () => setHtml($("#bell .bellbody > .bellhead"), `<b>${L("Notifications")}</b>${bell.items.length ? `<span class="sub bellcount">${bell.items.length}</span><button class="small" id="bellclear">${L("Clear all")}</button>` : ""}`);
// every notification keeps its place and its element: a new one slides in, a deleted one out, the others do not move or flash
function drawBell() {
  const body = $("#bell .bellbody"), open = $("#bell").classList.contains("open");
  if (!body.querySelector(".bellhead")) { body.innerHTML = `<div class="bellhead"></div><ul></ul>`; bindBell(body); }
  const ul = body.querySelector("ul"), going = !!ul.querySelector(".going");
  bellHead();
  const none = body.querySelector(".bellempty");
  if (!bell.items.length && !going) {
    const html = `<span class="bellok" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></span><b>${L("All caught up")}</b>
         <p class="sub">${L("No notifications. Finished prints, printer errors, low filament, humid storage and spools running low show up here.")}</p>`;
    if (none) patchHtml(none, html); else { const d = document.createElement("div"); d.className = "bellempty"; d.innerHTML = html; body.append(d); }
  } else none?.remove();
  const have = new Map([...ul.children].map((li) => [+li.dataset.nid, li])), first = !have.size, ids = new Set(bell.items.map((n) => n.id));
  for (const [id, li] of have) if (!ids.has(id) && !li.classList.contains("going")) { if (open) noteOut(li); else li.remove(); }
  let at = ul.firstElementChild;
  bell.items.forEach((n, i) => {
    const old = have.get(n.id), li = old || document.createElement("li");
    li.className = `${n.read ? "" : "new"} ${n.link ? "go" : ""} lvl-${n.level}`; li.dataset.link = n.link || ""; li.dataset.nid = n.id;
    const html = `<i class="nico ${esc(n.level)}">${NICON[n.level] || "i"}</i><span class="grow">${esc(ntext(n))}<span class="sub">${ago(n.ts)}</span></span>
      <button class="ndel" data-ndel="${n.id}" title="${esc(L("Delete"))}" aria-label="${esc(L("Delete"))}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button>`;
    if (li._html !== html) { li._html = html; patchHtml(li, html); }
    if (!old || !body.classList.contains("fresh")) li.style.setProperty("--i", Math.min(i, 8));
    while (at?.classList.contains("going")) at = at.nextElementSibling;
    if (li === at) at = at.nextElementSibling; else ul.insertBefore(li, at);
    if (!old && !first && open && !CALM.matches && li.animate) {
      li.animate([{ height: "0px", paddingTop: "0px", paddingBottom: "0px", marginBottom: "0px", opacity: 0 }, { height: `${li.offsetHeight}px`, opacity: 1 }], { duration: 320, easing: "cubic-bezier(.32,.72,0,1)" });
    }
  });
}
function bindBell(body) {
  const of = (e) => { const li = e.target.closest?.("li[data-nid]"); return li && !li.classList.contains("going") ? li : null; };
  // phones: swipe a notification sideways to delete it
  let sw = null, x0 = 0, y0 = 0, dx = 0;
  body.addEventListener("touchstart", (e) => { sw = of(e); if (!sw) return; x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; dx = 0; sw.style.transition = "none"; }, { passive: true });
  body.addEventListener("touchmove", (e) => {
    if (!sw) return;
    dx = e.touches[0].clientX - x0;
    if (Math.abs(e.touches[0].clientY - y0) > Math.abs(dx)) { sw.style.transition = sw.style.transform = sw.style.opacity = ""; sw = null; return; }   // scrolling
    sw.style.transform = `translateX(${dx}px)`; sw.style.opacity = String(Math.max(0.3, 1 - Math.abs(dx) / 260));
  }, { passive: true });
  const end = () => { const li = sw; sw = null; if (!li) return; li.style.transition = "";
    if (Math.abs(dx) > 90) { li.dataset.swiped = "1"; delNote(li, dx > 0 ? 1 : -1); } else li.style.transform = li.style.opacity = ""; };
  body.addEventListener("touchend", end); body.addEventListener("touchcancel", () => { dx = 0; end(); });
  body.addEventListener("click", async (e) => {
    if (e.target.closest("#bellclear")) { e.stopPropagation(); return clearBell(); }
    const li = of(e); if (!li) return;
    if (e.target.closest("[data-ndel]")) { e.stopPropagation(); return delNote(li); }
    if (li.dataset.swiped) return;
    const link = li.dataset.link || "", i = link.indexOf(":"), k = link.slice(0, i), v = link.slice(i + 1);
    if (!k) return;
    if (k === "url") { window.open(v, "_blank", "noopener"); return; }
    $("#bell").classList.remove("open");
    if (k === "spool") { showView("storage"); try { showSpool(await api(`api/spools/${v}`)); } catch (e) { toast(e.message); } }
    openLink(k, v);
  });
}
// what a notification is about: from the bell, and from a push (#go=…)
async function openLink(k, v) {
  if (k === "view") showView(v);
  if (k === "opt") openOpt(v);
  if (k === "dry") showDryList();
  if (k === "queue") showQueue();
  if (k === "shop") shopGo("list");
  // the order that waits for its invoice: open, with its "Add invoice"
  if (k === "order") { shopGo("orders"); await loadOrders(); orderView(v); }
  // a cancelled print: its card, with the amounts open to enter the weighed leftovers
  if (k === "print") {
    const [id, month] = v.split(":"); let list;
    try { list = await api(`api/prints?month=${month}`); } catch (e) { toast(tr(e.message)); return; }
    const p = list.find((x) => String(x.id) === id); if (!p) { toast(L("Print not found")); return; }
    openPrintSheet(p, list); printSheet?.el.querySelector('[data-ps="usage"]')?.click();
  }
}
// "Report a bug": the GitHub form with version, platform, browser and printer models filled in (no names or addresses)
async function bugInfo() {
  let d = {}; try { d = await api("api/diag"); } catch (err) {}
  const plat = { haapp: "Home Assistant app / Home-Assistant-App", docker: "Docker", pi: "Raspberry Pi", windows: "Windows app / Windows-App", mac: "Mac app / Mac-App" }[d.platform] || "Other / Andere";
  const ua = navigator.userAgent, br = /Edg\//.test(ua) ? "Edge" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Browser";
  const os = /iPhone|iPad/.test(ua) ? "iOS" : /Android/.test(ua) ? "Android" : /Mac OS X/.test(ua) ? "macOS" : /Windows/.test(ua) ? "Windows" : /Linux/.test(ua) ? "Linux" : "";
  const dev = [`${br}${os ? " (" + os + ")" : ""}`, ...(d.printers || []).map((m) => "Bambu Lab " + m), d.reader ? "Reader: " + d.reader : ""].filter(Boolean).join(", ");
  return { d, plat, dev };
}
// #75: catalog errors by e-mail (a color is missing, no longer sold, wrong name or color), with the color filled in
document.addEventListener("click", async (e) => {
  const a = e.target.closest("a.catmail"); if (!a) return;
  e.preventDefault();
  const p = a.dataset.pid ? catalogData?.flatMap((l) => l.products).find((x) => x.id === +a.dataset.pid) : null;
  let d = {}; try { d = await api("api/diag"); } catch (err) {}
  const what = p ? [`${L("Line")}: ${p.line}`, `${L("Color")}: ${cname(p)}${p.name_en && p.name_en !== cname(p) ? " / " + p.name_en : ""}`, `${L("Bambu Lab number")}: ${p.bambu_no ?? "–"}`,
    `${L("Color code")}: ${(() => { let c = []; try { c = JSON.parse(p.colors || "[]"); } catch (err) {} return (c.length ? c : [p.hex]).filter(Boolean).join(", ") || "–"; })()}`, `${L("Shown as")}: ${p.discontinued ? L("no longer available") : L("available")}`]
    : [`${L("Line")}: `, `${L("Color")}: `, `${L("Bambu Lab number")}: `];
  const body = [L("What is wrong? (please tick)"), `[ ] ${L("The color is missing in the catalog")}`, `[ ] ${L("Bambu Lab no longer sells it / it is not in the shop")}`,
    `[ ] ${L("It is back in the shop")}`, `[ ] ${L("Wrong name or translation")}`, `[ ] ${L("Wrong color shown")}`, `[ ] ${L("Something else")}`, "",
    ...what, "", L("Details (a link to the shop page helps):"), "", "", "———", `${L("Version")}: ${d.version || "?"}`, `${L("Language")}: ${LOCALE}`].join("\n");
  const subj = p ? L("PixxelSpool catalog: {0}", `${p.line} ${cname(p)} ${p.bambu_no ?? ""}`.trim()) : L("PixxelSpool catalog: correction");
  location.href = `mailto:contact@pixxelhoff.com?subject=${encodeURIComponent(subj)}&body=${encodeURIComponent(body)}`;
});
document.addEventListener("click", async (e) => {
  const a = e.target.closest("a.bugbtn"); if (!a) return;
  e.preventDefault();
  const w = window.open("about:blank", "_blank");     // opened right away: Safari blocks windows opened after an await
  const { d, plat, dev } = await bugInfo();
  const u = new URL(a.href);
  u.searchParams.set("version", d.version || "");
  u.searchParams.set("platform", plat);
  u.searchParams.set("device", dev);
  if (w) w.location = u.toString(); else location.href = u.toString();
});
// keep a dropdown inside the screen: it hangs from the right edge of its button, which is not always at the screen edge
function fitPop(el) {
  if (!el) return;
  el.style.right = "";
  // measured without the opening animation's scale (the menus spring out of their button)
  el.style.transform = "none"; const r = el.getBoundingClientRect(), pad = 12; el.style.transform = "";
  if (!r.width) return;
  const vw = document.documentElement.clientWidth;
  let shift = 0;
  if (r.left < pad) shift = r.left - pad;                       // too far left: move right
  else if (r.right > vw - pad) shift = r.right - (vw - pad);    // too far right: move left
  if (shift) el.style.right = `${parseFloat(getComputedStyle(el).right) + shift}px`;
}
window.addEventListener("resize", () => { if ($("#bell").classList.contains("open")) fitPop($("#bell .bellbody")); });
$("#bell .bellbtn").onclick = async (e) => {
  e.stopPropagation();
  const el = $("#bell"), open = !el.classList.contains("open");
  el.classList.toggle("open", open);
  if (open) $("#stats").classList.remove("open");      // one menu at a time
  if (!open) return;
  const bb = el.querySelector(".bellbody");
  fitPop(bb); bb.classList.add("fresh"); clearTimeout(bb.freshT); bb.freshT = setTimeout(() => bb.classList.remove("fresh"), 700);
  await loadBell();
  fitPop(el.querySelector(".bellbody"));
  if (bell.unread) setTimeout(async () => { setBell(await api("api/notices/read", { method: "POST", body: {} })); }, 1500);
};
