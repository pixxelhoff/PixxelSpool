// Views, tab bar, menu, gliding selection
// ------------------------------------------------------------ language
function applyLang() {
  document.querySelectorAll("[data-t]").forEach((e) => (e.textContent = T(e.dataset.t)));
  document.querySelectorAll("[data-lang]").forEach((b) => b.classList.toggle("on", b.dataset.lang === LANG));
  if ($("#langsel")) $("#langsel").value = LANG;     // five languages no longer fit side by side on a phone: a list
  requestAnimationFrame(() => moveTabKnob(false));
  $("#q").placeholder = T(document.activeElement === $("#q") ? "searchLong" : "search");
  document.title = T("title");
}
// the language applies to all devices (settings.json); reload the page afterwards
async function setLang(l) {
  if (l === LANG) return;
  try {
    await api("api/settings", { method: "PUT", body: { lang: l } });
    if (wiz.open) try { sessionStorage.setItem("wizStep", String(wiz.i)); } catch (e) {}   // reopen it after the reload
    location.reload();
  } catch (e) { toast(e.message); }
}
document.querySelectorAll("[data-lang]").forEach((b) => (b.onclick = () => setLang(b.dataset.lang)));
if ($("#langsel")) $("#langsel").onchange = (e) => setLang(e.target.value);
// the language the browser brought along is already selected, so nobody taps it: store it, or the server would go on
// in English (notifications, labels, release notes)
async function keepLang() {
  if (!overview?.settings || SET().lang) return;
  try { overview.settings = await api("api/settings", { method: "PUT", body: { lang: LANG } }); } catch (e) { /* asked again next time */ }
}

// ------------------------------------------------------------ views
let view = "storage", catalogData = null;
const pref = (k, d) => { try { return localStorage.getItem(k) ?? d; } catch (e) { return d; } };
try { ordOpenIds = JSON.parse(pref("ordOpenIds", "[]")) || []; } catch { ordOpenIds = []; }
const setPref = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
let amsOpen = pref("amsOpen", "0") === "1", amsPageShut = pref("amsPageShut", "0") === "1", logOpen = pref("logOpen", "0") === "1", cabMode = pref("cabMode", "compact");
// phones: an iOS-style tab bar with the main views at the bottom; the others are under "More" (the menu).
// Liquid Glass as in iOS 26: a floating glass capsule with a sliding lens behind the active tab and "More" as
// its own round glass button; scrolling down shrinks the capsule to the active tab, scrolling up brings it back
const TABBAR = ["storage", "printerview", "print", "shop"];
(() => {
  const bar = document.createElement("nav"); bar.id = "tabbar"; bar.className = "tabbar";
  const cap = document.createElement("div"); cap.className = "tabcap";
  cap.innerHTML = '<span class="tabknob2" aria-hidden="true"></span>';
  for (const v of TABBAR) {
    const src = document.querySelector(`#nav [data-view="${v}"]`); if (!src) continue;
    const b = src.cloneNode(true); b.classList.remove("phoneonly"); b.querySelectorAll("[id]").forEach((x) => x.removeAttribute("id")); cap.append(b);
  }
  bar.append(cap);
  bar.insertAdjacentHTML("beforeend", `<button id="tabmore" type="button" aria-expanded="false"><svg class="ico dots" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.9"/><circle cx="12" cy="12" r="1.9"/><circle cx="19" cy="12" r="1.9"/></svg><svg class="ico xmark" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/></svg><span>More</span></button>`);
  // the shrunk capsule: a tap only brings it back (no view change)
  cap.addEventListener("click", (e) => { if (document.body.classList.contains("tabmin")) { e.stopPropagation(); e.preventDefault(); tabMin(false); } }, true);
  document.body.append(bar);
})();
const tabbarOn = () => matchMedia("(max-width: 700px)").matches;
function syncTabbar() {
  for (const b of document.querySelectorAll("#tabbar [data-view]")) {
    const s = document.querySelector(`#nav [data-view="${b.dataset.view}"]`);
    if (s) { b.hidden = s.hidden; b.querySelector("span").textContent = s.querySelector("span").textContent; }
  }
  $("#tabbar .tabcap")?.style.setProperty("--tabn", document.querySelectorAll("#tabbar .tabcap:not(.lenscopy) > button:not([hidden])").length || 1);
  const m = $("#tabmore"); if (m) { m.querySelector("span").textContent = L("More"); m.setAttribute("aria-label", L("More")); m.classList.toggle("on", !TABBAR.includes(view)); }
  if (!TABBAR.includes(view)) tabMin(false);
  requestAnimationFrame(() => moveBarKnob(true));
}
// Liquid Glass lens (as the iOS 26 tab bar): while the selection moves it lifts into a clear glass lens above the
// tabs. The lens holds a copy of the row that its own scale magnifies, a blur hides the real tabs behind it, a
// coloured fringe and a bright rim stand in for the refraction (SVG refraction in backdrop-filter is Chrome only,
// Safari ignores it). On the way the drop stretches like gel, at the target it sinks back into the plain highlight.
const LENS_UP = 1.28;
const lensMotion = () => !calmOn();
// the copy of the row, three times: one per colour channel (red, green, blue), added back together. Each channel is
// magnified a little more than the one before (as glass bends blue more than red): in the middle of the lens they
// meet, towards its rim they drift apart into colour fringes
const LENS_CH = ["r", "g", "b"];
document.body.insertAdjacentHTML("beforeend", `<svg class="lensdefs" width="0" height="0" aria-hidden="true" focusable="false"><defs>${LENS_CH.map((ch, i) => {
  const keep = (j) => (j === i ? 1 : 0), m = (light) => [0, 1, 2].map((j) => `${[0, 1, 2].map((x) => (x === j ? keep(j) : 0)).join(" ")} 0 ${light && j !== i ? 1 : 0}`).join("  ") + "  0 0 0 1 0";
  // dark: only this channel (added with "screen"); light: the others full (multiplied together)
  return `<filter id="lch-${ch}" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values="${m(false)}"/></filter>`
    + `<filter id="lcm-${ch}" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values="${m(true)}"/></filter>`;
}).join("")}</defs></svg>`);
// Two zones, as in a real convex lens: the middle magnifies (the lens' own scale), towards the rim the content is
// squeezed and bent and the colours split strongly (the rim ring holds a smaller copy, its channels spread wide)
function lensCopy(knob, host) {
  let c = knob.querySelector(":scope > .lensbox");
  if (!c) { c = document.createElement("div"); c.className = "lensbox"; c.setAttribute("aria-hidden", "true"); c.inert = true; knob.append(c); }
  const cls = [...host.classList].filter((x) => x !== "slide").join(" ") + " lenscopy";   // the host's layout (tabs / tabcap)
  const btns = [...host.children].filter((n) => n.tagName === "BUTTON");
  const zone = (name) => {
    const z = document.createElement("div"); z.className = name;
    const mv = document.createElement("div"); mv.className = "lensmove";
    mv.append(...LENS_CH.map((ch) => {
      const l = document.createElement("div"); l.className = `${cls} ch-${ch}`;
      l.append(...btns.map((n) => { const b = n.cloneNode(true); b.removeAttribute("id"); Object.keys(b.dataset).forEach((x) => delete b.dataset[x]); b.querySelectorAll("[id]").forEach((x) => x.removeAttribute("id")); b.tabIndex = -1; return b; }));
      Object.assign(l.style, { width: host.clientWidth + "px", height: host.clientHeight + "px" });
      return l;
    }));
    z.append(mv); return z;
  };
  c.replaceChildren(zone("lensin"), zone("lensring"));
  return c;
}
// keep the copies under the lens where the real tabs are (the lens moves, the copies move the other way) and spread
// the colour channels around the lens' middle: a little in the middle, a lot in the rim; more the higher it is lifted
function lensFollow(knob, c) {
  const cs = getComputedStyle(knob), x = parseFloat(cs.left) || 0, y = parseFloat(cs.top) || 0;
  let k = 1; try { k = new DOMMatrix(cs.transform).a || 1; } catch (e) {}
  const lift = Math.max(0, k - 1), o = `${x + parseFloat(cs.width) / 2}px ${y + parseFloat(cs.height) / 2}px`;
  c.querySelectorAll(":scope > div").forEach((z) => {
    const ring = z.classList.contains("lensring"), mv = z.firstElementChild;
    mv.style.transform = `translate(${-x}px, ${-y}px)`;
    // rim: squeezed to about 0.8 of the real size (whatever the lens' scale), channels 7 % apart at full lift.
    // A flat lens (the wide rows of the options list) shows the labels exactly where they are, only the colours drift
    // apart a few pixels towards the rim (magnified or squeezed, the wide rows looked doubled and bold)
    const flat = knob._flat, w = parseFloat(cs.width) || 100;
    const base = flat ? 1 / k : ring ? 1 - lift * 0.9 / k : 1;
    const d = flat ? (ring ? 7 : 2) / w * Math.min(1, lift / 0.04) : lift * (ring ? 0.26 : 0.05);
    mv.querySelectorAll(":scope > .lenscopy").forEach((l, i) => { l.style.transformOrigin = o; l.style.setProperty("transform", `scale(${base * (1 + d * (i - 1))})`, "important"); });
  });
}
// the real labels are left out where the lens covers them: their blur behind the glass is not strong enough in the small
// switches, they showed as a second, pale text beside the magnified one
function lensHide(knob, host, on = true) {
  if (!knob.classList.contains("segknob") || knob._flat) return;
  const cs = on && getComputedStyle(knob), w = parseFloat(cs.width) || 0, y = parseFloat(cs.top) || 0, h = parseFloat(cs.height) || 0;
  let k = 1; if (on) try { k = new DOMMatrix(cs.transform).a || 1; } catch (e) {}
  const mid = (parseFloat(cs.left) || 0) + w / 2, x0 = mid - w * k / 2 + 3, x1 = mid + w * k / 2 - 3;
  for (const b of host.children) {
    if (b.tagName !== "BUTTON") continue;
    const l = x0 - b.offsetLeft, r = x1 - b.offsetLeft, hit = on && r > 0 && l < b.offsetWidth && b.offsetTop < y + h && b.offsetTop + b.offsetHeight > y;
    const m = hit ? `linear-gradient(90deg, #000 ${l}px, transparent ${l + 3}px, transparent ${r - 3}px, #000 ${r}px)` : "";
    b.style.webkitMaskImage = m; b.style.maskImage = m;
  }
}
function lensRide(knob, host, anim) {
  const c = lensCopy(knob, host), id = (knob._ride = (knob._ride || 0) + 1);
  knob.classList.add("lift");
  const tick = () => { if (knob._ride !== id) return; lensFollow(knob, c); lensHide(knob, host); requestAnimationFrame(tick); };
  tick();
  anim.finished.catch(() => {}).then(() => { if (knob._ride === id) { knob._ride++; lensHide(knob, host, false); knob.classList.remove("lift"); setTimeout(() => { if (!knob.classList.contains("lift")) c.remove(); }, 320); } });
}
// keyframes: lift in place, glide over with a stretch along the way, overshoot a little, sink back.
// rects with left/width (and top/height for the top bar); the stretch goes along the longer move
function lensFrames(from, to, lifted = false, up = LENS_UP) {   // up: how high the lens lifts (its scale)
  const keys = Object.keys(to), vert = "top" in to && Math.abs(to.top - from.top) > Math.abs(to.left - from.left);
  const at = (t, grow) => {
    const f = {};
    for (const [pos, size] of [["left", "width"], ["top", "height"]]) {
      if (!(pos in to)) continue;
      const g = (pos === "top") === vert ? grow : 1, c0 = from[pos] + from[size] / 2, c1 = to[pos] + to[size] / 2;
      const w = (from[size] + (to[size] - from[size]) * Math.min(t, 1)) * g, c = c0 + (c1 - c0) * t;
      f[pos] = c - w / 2 + "px"; f[size] = w + "px";
    }
    return f;
  };
  const sc = (x, y = x) => `scale(${vert ? y : x}, ${vert ? x : y})`;
  return [
    { ...at(0, 1), transform: lifted ? sc(up) : "scale(1)" },
    { ...at(0.05, 1), transform: sc(up), offset: 0.12, easing: "cubic-bezier(.4,0,.6,1)" },
    { ...at(0.72, 1.26), transform: sc(1 + (up - 1) * 0.89, 1 + (up - 1) * 0.57), offset: 0.46, easing: "cubic-bezier(.25,0,.35,1)" },
    { ...at(1.02, 1.03), transform: sc(1 + (up - 1) * 0.64), offset: 0.68, easing: "cubic-bezier(.25,.1,.25,1)" },
    // landing: the lens sinks back in one soft curve (it snapped back in the last few frames before)
    { ...at(1, 1), transform: "scale(1)" },
  ].map((f) => Object.fromEntries(Object.entries(f).filter(([k]) => keys.includes(k) || k === "transform" || k === "offset" || k === "easing")));
}
// the highlight goes from one place to the next: as a drop of glass, or, with "Glass effect in switches" off, it only
// glides over. ago: continue a move that began so many ms before
const lensOn = () => !document.documentElement.classList.contains("noglass");
function knobGo(k, host, from, to, { lifted = false, up = LENS_UP, ago = 0 } = {}) {
  k.getAnimations().forEach((a) => a.cancel());
  const glass = lensOn(), ms = glass ? 440 : 300, px = (r) => Object.fromEntries(Object.keys(to).map((x) => [x, r[x] + "px"]));
  const a = glass ? k.animate(lensFrames(from, to, lifted, up), { duration: ms })
    : k.animate([px(from), px(to)], { duration: ms, easing: "cubic-bezier(.3,.8,.3,1)" });
  if (ago) a.currentTime = Math.min(ago, ms - 1);
  if (glass) lensRide(k, host, a);
}
// the lens behind the active tab of the capsule: slides over like a drop of water
let barKnobAt = null;
function moveBarKnob(animate = false) {
  const cap = $("#tabbar .tabcap"), k = cap?.querySelector(".tabknob2"), b = cap?.querySelector(":scope > button.on:not([hidden])");
  if (!k) return;
  k.classList.toggle("none", !b);
  if (!b) { barKnobAt = null; return; }
  if (!b.offsetWidth) return;   // the bar is not shown (wide screen)
  const to = { left: b.offsetLeft, width: b.offsetWidth };
  const lifted = k.classList.contains("drag");
  // letting go after a drag: the lift of the drag (a CSS transition) must not fight the landing below, it made
  // the lens jump in size for a moment
  if (lifted) { k.style.transition = "none"; k.classList.remove("drag"); void k.offsetWidth; k.style.transition = ""; }
  if (animate && barKnobAt && (lifted || barKnobAt.left !== to.left || barKnobAt.width !== to.width) && lensMotion()) {
    knobGo(k, cap, barKnobAt, to, { lifted });
  }
  Object.assign(k.style, { left: to.left + "px", width: to.width + "px" });
  barKnobAt = to;
}
// scrolling down shrinks the bar, scrolling up (or reaching the top) brings it back
function tabMin(on) {
  const b = document.body.classList;
  if (on && (!TABBAR.includes(view) || b.contains("navopen"))) on = false;
  if (b.contains("tabmin") === on) return;
  const cap = $("#tabbar .tabcap"), t = cap?.querySelector(":scope > button.on:not([hidden])");
  // how far the active tab glides to sit in the middle of the small capsule (62px, 1px border)
  if (on && t) cap.style.setProperty("--tabminx", -(t.offsetLeft + t.offsetWidth / 2 + 1 - 31) + "px");
  b.toggle("tabmin", on);
  setTimeout(() => moveBarKnob(false), 380);
}
{ let lastY = scrollY, acc = 0, fingerY = null, fingerDir = 0;
  // on a phone the page only moves up "by itself" when it springs back at its end or Safari's toolbar comes and goes;
  // the bar comes back only when the finger itself pulled the page down (the momentum after it counts too)
  addEventListener("touchstart", (e) => { fingerY = e.touches[0]?.clientY ?? null; fingerDir = 0; }, { passive: true });
  addEventListener("touchmove", (e) => {
    const y = e.touches[0]?.clientY; if (y == null || fingerY == null) return;
    if (Math.abs(y - fingerY) > 6) { fingerDir = y < fingerY ? 1 : -1; fingerY = y; }   // 1: finger pushes up = scrolling down
  }, { passive: true });
  addEventListener("scroll", () => {
    // iPhone: at the end of the page it overshoots and springs back (and the toolbar changes the height); that
    // spring is no scrolling up, so only the clamped position counts and the last bit at the bottom is ignored
    const max = Math.max(0, document.documentElement.scrollHeight - innerHeight);
    const y = Math.min(Math.max(scrollY, 0), max), d = y - lastY; lastY = y;
    if (!tabbarOn()) { acc = 0; return tabMin(false); }   // wide (turned, unfolded): never left small for later
    if (y > 60 && y >= max - 80 && d < 0) return;
    if (y < 60) { acc = 0; return tabMin(false); }   // at the top (also after a tap on the status bar) it is always back
    if (d < 0 && fingerDir > 0) return;   // moving up although the finger pushed down: a spring back, not a scroll
    acc = Math.sign(d) === Math.sign(acc) ? acc + d : d;   // a little way in one direction, not every twitch
    if (acc > 24) tabMin(true); else if (acc < -24) tabMin(false);
  }, { passive: true });
  // turned or folded: at the top or without the bar it is whole again (no scroll may come to bring it back)
  addEventListener("resize", () => { if (!tabbarOn() || scrollY < 60) { acc = 0; tabMin(false); } moveBarKnob(false); });
  if (window.ResizeObserver) new ResizeObserver(() => moveBarKnob(false)).observe($("#tabbar .tabcap"));
}
// also planned moves in the sort mode of the storage.
// leaving "Set up storage" with changes that are not applied yet: ask. Caught before the click does anything, then repeated
const cabOpenEdits = () => !wiz.open && view === "tools" && !!(cabDraft || resDraft);
const sortOpenEdits = () => view === "storage" && SORT.on && !SORT.target && sortMoved().length > 0;
let leaveOk = false;
document.addEventListener("click", async (e) => {
  if (leaveOk || !(sortOpenEdits() || cabOpenEdits()) || e.target.closest(".dlgwrap")) return;
  const t = e.target.closest(`button[data-view]:not([data-view="${view}"]), #optnav button:not(.on), a[href]:not([target="_blank"]):not([href^="#"])`); if (!t) return;
  e.preventDefault(); e.stopImmediatePropagation();
  leaveAsk(() => t.click());
}, true);
// also every other way to another view (dragging along the tab bar, a jump from a note, a scan): showView asks the same
async function leaveAsk(go) {
  if (leaveAsk.busy) return;
  const sorting = sortOpenEdits();
  leaveAsk.busy = true;
  let v;
  try { v = await ask(sorting ? L("You have moved spools in the storage, but not applied it yet.") : L("Your changes to the storage are not applied yet."), { title: L("Apply changes?"), ok: L("Apply"), cancel: L("Keep editing"), cls: "stack", extra: [{ label: L("Discard changes"), value: "drop", danger: true }] }); } finally { leaveAsk.busy = false; }
  if (!v) return;
  if (sorting) await sortEnd(v === true);
  else if (v === "drop") $("#cabreset").click();
  else if (!await applyCabs()) return;           // e.g. slots that still hold spools: the message says what to do
  leaveOk = true; try { go(); } finally { leaveOk = false; }
}
addEventListener("beforeunload", (e) => { if (!leaveOk && (cabOpenEdits() || sortOpenEdits())) { e.preventDefault(); e.returnValue = ""; } });
document.querySelectorAll("button[data-view]").forEach((b) => (b.onclick = () => showView(b.dataset.view)));
// press and drag along the capsule: the lens lifts under the finger and follows it, letting go picks the tab below
{ const cap = $("#tabbar .tabcap"), k = cap.querySelector(".tabknob2");
  let d = null, eat = false;
  const end = (e, pick) => {
    if (!d) return; const was = d; d = null;
    if (!was.live) return;
    eat = true; setTimeout(() => (eat = false), 400);   // the click that follows the drag selects nothing
    const tab = pick && [...cap.querySelectorAll(":scope > button:not([hidden])")].find((b) => { const r = b.getBoundingClientRect(); return e.clientX >= r.left && e.clientX < r.right; });
    if (tab && tab.dataset.view !== view) showView(tab.dataset.view); else moveBarKnob(true);
  };
  cap.addEventListener("pointerdown", (e) => {
    if (e.button || document.body.classList.contains("tabmin") || !lensMotion() || !cap.querySelector(":scope > button.on:not([hidden])")) return;
    d = { x0: e.clientX, id: e.pointerId, live: false };
  });
  cap.addEventListener("pointermove", (e) => {
    if (!d || e.pointerId !== d.id) return;
    if (!d.live) {
      if (e.pointerType === "mouse" && !e.buttons) { d = null; return; }   // released outside the bar: no drag on a later hover
      if (Math.abs(e.clientX - d.x0) < 8) return;
      d.live = true; try { cap.setPointerCapture(e.pointerId); } catch (err) {}
      k.getAnimations().forEach((a) => a.cancel()); k._ride = (k._ride || 0) + 1;
      k.classList.add("drag");
      if (lensOn()) { d.copy = lensCopy(k, cap); k.classList.add("lift"); }
      const dd = d, tick = () => { if (d !== dd) return; lensFollow(k, dd.copy); requestAnimationFrame(tick); }; if (d.copy) tick();
    }
    const r = cap.getBoundingClientRect(), w = k.offsetWidth;
    const left = Math.max(4, Math.min(cap.clientWidth - 4 - w, e.clientX - r.left - cap.clientLeft - w / 2));
    k.style.left = left + "px"; barKnobAt = { left, width: w }; if (d.copy) lensFollow(k, d.copy);
  });
  cap.addEventListener("pointerup", (e) => end(e, true));
  cap.addEventListener("pointercancel", (e) => end(e, false));
  cap.addEventListener("click", (e) => { if (eat) { e.stopPropagation(); e.preventDefault(); } }, true);
}
function openNav() { tabMin(false); document.body.classList.add("navopen"); $("#navdim").hidden = false; $("#tabmore")?.setAttribute("aria-expanded", "true"); }
function closeNav() { document.body.classList.remove("navopen"); $("#navdim").hidden = true; $("#tabmore")?.setAttribute("aria-expanded", "false"); }
$("#burger").onclick = () => (document.body.classList.contains("navopen") ? closeNav() : openNav());
$("#navdim").onclick = closeNav;
$("#tabmore").onclick = () => (document.body.classList.contains("navopen") ? closeNav() : openNav());
// sliding glass knob behind the active tab (top bar and tab row; the drawer menu keeps its plain highlight)
const tabKnob = Object.assign(document.createElement("span"), { className: "tabknob", ariaHidden: "true" });
$("#nav").prepend(tabKnob);
let knobAt = null;
function moveTabKnob(animate = false) {
  const nav = $("#nav"), b = nav.querySelector(":scope > button.on");
  const drawer = tabbarOn();
  if (!b || drawer || !b.offsetWidth) { nav.classList.remove("slide"); knobAt = null; return; }
  nav.classList.add("slide");   // positioned first, so the offsets are measured inside the nav
  const to = { left: b.offsetLeft, top: b.offsetTop, width: b.offsetWidth, height: b.offsetHeight };
  const still = !animate || !knobAt || calmOn();
  if (!still) {
    // liquid glass: the highlight lifts into a lens, glides over (stretching like gel) and sinks back
    knobGo(tabKnob, nav, knobAt, to);
  }
  Object.assign(tabKnob.style, { left: to.left + "px", top: to.top + "px", width: to.width + "px", height: to.height + "px" });
  knobAt = to;
}
// header height as a CSS variable (the selection bar sticks right under it; the header wraps on narrow screens)
const headRO = window.ResizeObserver && new ResizeObserver(() => document.documentElement.style.setProperty("--headh", $("header").offsetHeight + "px"));
headRO?.observe($("header"));
// touch screens with two columns (Duo unfolded, iPad): the left column scrolls with the page instead of on its own;
// once its end is in view it stays there (sticky with a negative top), a short column stays right under the header
{ const touchCols = matchMedia("(pointer: coarse) and (min-width: 761px)");
  const sideTop = () => {
    const side = $(".side"); if (!side || !touchCols.matches) return;
    const head = $("header").offsetHeight + 12;
    document.documentElement.style.setProperty("--sidetop", Math.min(head, innerHeight - side.offsetHeight - 6) + "px");
  };
  const sideRO = window.ResizeObserver && new ResizeObserver(sideTop);
  sideRO?.observe($(".side")); sideRO?.observe($("header"));
  addEventListener("resize", sideTop); touchCols.addEventListener?.("change", sideTop); }
// the left column scrolls on its own (computer, no bar): its edges fade where more follows, so it does not look cut off
{ const side = $(".side");
  const edges = () => {
    const rest = side.scrollHeight - side.clientHeight - side.scrollTop;
    side.classList.toggle("fadeb", rest > 2); side.classList.toggle("fadet", side.scrollTop > 2); };
  side.addEventListener("scroll", edges, { passive: true }); addEventListener("resize", edges);
  new MutationObserver(edges).observe(side, { childList: true, subtree: true });
  if (window.ResizeObserver) new ResizeObserver(edges).observe(side); }
// top bar: how narrow it has to be so that everything stays in one row (the steps are in style.css, data-fit)
function fitHeader() {
  const h = $("header"), bell = $("#bell"), was = h.dataset.fit || "0";
  if (innerWidth <= 700) { delete h.dataset.fit; return; }
  const end = h.getBoundingClientRect().right - parseFloat(getComputedStyle(h).paddingRight) + 1;
  let n = 0;
  for (; n < 5; n++) { h.dataset.fit = n; if (bell.getBoundingClientRect().right <= end) break; }
  if (n > 4) h.dataset.fit = n = 4;
  $("#nav").querySelectorAll("button[data-view]").forEach((x) => { if (n === 4) x.title = x.textContent.trim(); else x.removeAttribute("title"); });   // icons only: the name as a tooltip
  if (String(n) === was) return;
  moveTabKnob(false); sizeSearch();
}
addEventListener("resize", fitHeader);
if (window.ResizeObserver) { const r = new ResizeObserver(fitHeader); r.observe($("#nav")); r.observe($("#stats")); r.observe($("header")); }
document.fonts?.ready.then(fitHeader);
let knobT; addEventListener("resize", () => { clearTimeout(knobT); knobT = setTimeout(() => moveTabKnob(false), 160); });
// the tabs can change size without a window resize (labels shown or hidden, Safari toolbars): the
// highlight then stayed at the old size and position
if (window.ResizeObserver) new ResizeObserver(() => { clearTimeout(knobT); knobT = setTimeout(() => moveTabKnob(false), 60); }).observe($("#nav"));
document.fonts?.ready.then(() => moveTabKnob(false));
addEventListener("load", () => setTimeout(() => moveTabKnob(false), 300));
// the same sliding knob for every segmented switch (24 h / 7 Tage, theme, language, ...) and the options list
// a chip row that scrolls sideways (phone): the chosen chip is pulled into view, without moving the page
function chipInView(g) {
  const on = g?.querySelector(":scope > button.on"); if (!on || g.scrollWidth <= g.clientWidth) return;
  const l = on.offsetLeft - 24, r = on.offsetLeft + on.offsetWidth + 24 - g.clientWidth;
  if (l < g.scrollLeft) g.scrollTo({ left: Math.max(0, l), behavior: lensMotion() ? "smooth" : "auto" });
  else if (r > g.scrollLeft) g.scrollTo({ left: r, behavior: lensMotion() ? "smooth" : "auto" });
}
// a row of chips wider than its place (catalog filter on a phone): the side where more chips wait fades out, so the
// row reads as one to swipe (the last chips lay unseen to the right, the visible one was cut off hard)
function chipFade(g) {
  const max = g.scrollWidth - g.clientWidth;
  g.classList.toggle("fade-l", max > 1 && g.scrollLeft > 1);
  g.classList.toggle("fade-r", max > 1 && g.scrollLeft < max - 1);
}
document.addEventListener("scroll", (e) => { if (e.target.classList?.contains("seg-chips")) chipFade(e.target); }, { capture: true, passive: true });
if (window.ResizeObserver) { const ro = new ResizeObserver((es) => es.forEach((x) => chipFade(x.target))); document.querySelectorAll(".seg-chips").forEach((g) => ro.observe(g)); }
// not the copy of a row inside the lens itself: it got a second knob of its own, a pale pill under the glass
const KNOB_GROUPS = [".seg", "#optnav", ".seg-chips", ".rangeseg"].map((x) => x + ":not(.lenscopy)").join(", "), knobMem = new Map();
function knobRect(b) { return { left: b.offsetLeft, top: b.offsetTop, width: b.offsetWidth, height: b.offsetHeight }; }
function slideKnob(k, from, to) {   // liquid move: stretch over both positions, then settle
  if (!from || calmOn()) return;
  if (from.left === to.left && from.top === to.top && from.width === to.width) return;
  const mid = { left: Math.min(from.left, to.left), top: Math.min(from.top, to.top),
    width: Math.max(from.left + from.width, to.left + to.width) - Math.min(from.left, to.left),
    height: Math.max(from.top + from.height, to.top + to.height) - Math.min(from.top, to.top) };
  const px = (r, sq) => ({ left: r.left + "px", top: r.top + "px", width: r.width + "px", height: r.height + "px", transform: `scale(${sq})` });
  return k.animate([px(from, 1), { ...px(mid, 0.94), offset: 0.45 }, px(to, 1)], { duration: 460, easing: "cubic-bezier(.3,1.25,.5,1)" });
}
// only touch the class when it really changes: even a class that is already there counts as a change for the
// MutationObserver below, which then measured every switch again in every frame (an endless loop that cost smooth scrolling)
const slideCls = (g, on) => { if (g.classList.contains("slide") !== on) g.classList.toggle("slide", on); };
// a switch that its page builds again while the knob glides (saved, then drawn anew) has no name of its own: it is found
// again by its labels and its place among the switches with the same labels
function segSig(g) {
  const t = (x) => [...x.querySelectorAll(":scope > button")].map((b) => b.textContent).join("|"), me = t(g);
  return "~" + me + "#" + [...document.querySelectorAll(KNOB_GROUPS)].filter((x) => t(x) === me).indexOf(g);
}
function placeSegKnob(g, b, animate) {
  // tapped, but not yet saved: the knob stays at the tapped button and is not pulled back to the old one meanwhile
  const want = g._want?.isConnected && performance.now() < g._wantT ? g._want : null;
  b = b || want || g.querySelector(":scope > button.on");
  let k = g.querySelector(":scope > .segknob");
  if (!b || !b.offsetWidth) { slideCls(g, false); if (k) k._at = null; return; }
  const key = g.id || (g.classList.contains("climrange") ? "climrange" : "");   // switches that get redrawn
  if (!k) {   // a redrawn switch (e.g. the climate range) continues the slide from where the old one was
    k = Object.assign(document.createElement("span"), { className: "segknob", ariaHidden: "true" }); g.prepend(k);
    const m = knobMem.get(key || segSig(g)), ago = m ? performance.now() - m.t : 1e9;
    k._at = m?.at || null;
    if (m?.from && ago < 460) {    // the old switch was mid-slide: finish that slide here
      slideCls(g, true); const to = knobRect(b);
      Object.assign(k.style, { left: to.left + "px", top: to.top + "px", width: to.width + "px", height: to.height + "px" });
      if (lensMotion()) knobGo(k, g, m.from, to, { ago });
      k._at = to; if (key) knobMem.set(key, { ...m, at: to }); return;
    }
  }
  slideCls(g, true);   // positioned first: the offsets below must be measured inside the switch itself
  const to = knobRect(b);
  const moved = animate && k._at && (k._at.left !== to.left || k._at.top !== to.top);
  // the glass switches and the options list: the knob lifts into a drop of glass and glides over (as in the tab bar)
  if (moved && lensMotion()) {
    // the options list on the computer stands upright in a narrow panel: there the lens lifts only a few pixels (at the
    // full lift it stuck out of the panel at both sides) and stays flat (see lensFollow)
    k._flat = g.id === "optnav" && getComputedStyle(g).flexDirection === "column";
    const up = k._flat ? 1 + Math.min(LENS_UP - 1, 12 / to.width) : LENS_UP;
    knobGo(k, g, k._at, to, { up });
  }
  else if (animate) slideKnob(k, k._at, to);
  Object.assign(k.style, { left: to.left + "px", top: to.top + "px", width: to.width + "px", height: to.height + "px" });
  if (!key && moved) knobMem.set(segSig(g), { at: to, from: k._at, t: performance.now() });
  if (key) knobMem.set(key, moved ? { at: to, from: k._at, t: performance.now() } : { ...(knobMem.get(key) || {}), at: to });
  k._at = to;
}
document.addEventListener("click", (e) => {   // start the slide right away, before the view redraws
  const b = e.target.closest("button"), g = b?.parentElement;
  if (!g || !g.matches(KNOB_GROUPS)) return;
  g._want = b; g._wantT = performance.now() + 900; setTimeout(syncSegKnobs, 950);      // not chosen after all: back to the old one
  placeSegKnob(g, b, true);
}, true);
let segRaf = 0;
function syncSegKnobs() { segRaf = 0; document.querySelectorAll(KNOB_GROUPS).forEach((g) => placeSegKnob(g, null, false)); }
new MutationObserver(() => { if (!segRaf) segRaf = requestAnimationFrame(syncSegKnobs); })
  .observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["class", "hidden"] });
addEventListener("resize", () => { if (!segRaf) segRaf = requestAnimationFrame(syncSegKnobs); });
function showView(v) {
  if (v === "prints") return openPrints();      // the window "Prints" on the page Jobs (also as a link: "view:prints")
  if (v === "timelapses" || v === "recordings") { lapKind = v === "recordings" ? "rec" : "lapse"; return openPrints("lapse"); }
  if (v === "control" || (v === "printerview" && !NARROW_STORAGE.matches)) return showPrinter(v === "control");
  if (v !== view && !leaveOk && (cabOpenEdits() || sortOpenEdits())) { moveTabKnob(true); leaveAsk(() => showView(v)); return; }
  const other = view !== v; view = v;
  closeListDlg(true);
  document.body.dataset.view = v;
  document.querySelectorAll("button[data-view]").forEach((b) => b.classList.toggle("on", b.dataset.view === v));
  moveTabKnob(true); syncTabbar();
  for (const id of ["storage", "printerview", "print", "shop", "catalog", "statsview", "reorg", "tools"]) $("#" + id).hidden = v !== id;
  placePrinter();
  closeNav(); window.scrollTo(0, 0);
  if (v === "catalog") loadCatalog();
  if (v === "shop") { drawShopTabs(); loadOrders(); loadPrices(); drawBulk(); }
  if (v === "reorg") drawReorg();
  if (v === "tools") { resetOpts(); loadOptsLive(); loadRemote(); loadUpdate(); loadBrands(); loadOffsite(); loadPush(); loadMsgs(); loadBambuCfg(); loadArchive(); }
  if (v === "statsview") loadStatsView();
  if (v === "print") { loadQueue(); drawModelSites(); }
  drawBatch();
  if (other) fadeView($("#" + v));
}
// changing the page: the new one comes up very softly, its parts and not the page itself (a faded parent switches the
// blur of the glass off and it would pop in at the end); only the ones in sight, nothing moves
function fadeView(el) {
  if (CALM.matches || !el?.animate) return;
  const soft = (x) => x.animate([{ opacity: 0.35 }, { opacity: 1 }], { duration: 240, easing: "ease-out" });
  const h = innerHeight;
  [...el.children].filter((x) => { const r = x.getBoundingClientRect(); return r.height && r.top < h; }).forEach(soft);
}
