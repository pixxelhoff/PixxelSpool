// Start, texts in five languages, look, currency
// PixxelSpool web UI – a single page without a build step or framework.
//
// Data comes from the REST API (filament_tool/api); /api/events (server-sent events) triggers a refresh when something
// changes. Every view is plain HTML rendered from template strings (always escape user data with esc()).
// User-facing texts are written in English and translated via L()/T()/tr() with the dictionaries in
// filament_tool/locales/*.json; run tools/i18n.py after adding or changing texts.
"use strict";
// iOS zooms in when a field with small text is tapped, and keeps an old zoom when the screen changes size
// (folding, rotating). Fixed bars (tab bar, sheets, header) then drift while scrolling. maximum-scale=1 stops that
// zoom (in the home-screen app also two-finger zoom, which suits an app). Only on iOS.
if (/iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)) {
  const vp = document.querySelector('meta[name="viewport"]');
  if (vp && !/maximum-scale/.test(vp.content)) vp.content += ", maximum-scale=1";
  // after every change of size hand WebKit the viewport again: it measures anew and drops a zoom left over
  // (the stuck viewport after folding an iPhone Duo is not cured by this, see pinFixed below)
  if (vp) {
    const base = vp.content;
    let t, seen = "";
    const anew = () => {
      clearTimeout(t);
      t = setTimeout(() => {
        const v = window.visualViewport, now = `${innerWidth}x${innerHeight}:${screen.width}x${screen.height}`;
        const off = v && Math.abs(v.scale - 1) > 0.01;      // an old zoom left over
        // not while typing: the keyboard changes the visible height, a new layout would close it
        if ((now === seen && !off) || document.activeElement?.matches?.("input, textarea, select, [contenteditable]")) return;
        seen = now;
        vp.content = base + ", initial-scale=1.0";       // a different text: WebKit lays the page out again
        requestAnimationFrame(() => { vp.content = base; window.scrollTo(window.scrollX, window.scrollY); });
      }, 250);
    };
    addEventListener("resize", anew);
    window.visualViewport?.addEventListener("resize", anew);
    screen.orientation?.addEventListener?.("change", anew);
    addEventListener("pageshow", anew);
  }
}
const $ = (s) => document.querySelector(s);
// iPhone Duo opened on the outer display, unfolded and folded again (home-screen app): WebKit comes out of the second
// change of size with a visible area of height 0 (visualViewport.height 0) and keeps it until the app is resized
// again. The layout viewport then no longer follows the scroll position: everything fixed (tab bar, sheets, dialogs,
// menus, toasts) and the sticky header scroll away with the page. WebKit ignores a new viewport meta in that state.
// A fixed probe at the top shows how far the layout viewport lags behind the scroll position; while it lags, every
// fixed element is moved down by that much (--pinlag) and so is the header's sticky top. Healthy: the probe stays at 0.
(function pinFixed() {
  const probe = document.createElement("i"), root = document.documentElement;
  probe.setAttribute("aria-hidden", "true");
  probe.style.cssText = "position:fixed;top:0;left:0;width:0;height:0;visibility:hidden;pointer-events:none";
  document.body.append(probe);
  let lag = 0, pinned = [], found = 0, stale = true, raf = 0;
  const fixedOnes = () => {                // the outermost fixed elements (one inside them moves along anyway)
    const out = [];
    for (const el of document.body.getElementsByTagName("*")) {
      if (el === probe || out.some((o) => o.contains(el))) continue;
      if (getComputedStyle(el).position === "fixed") out.push(el);
    }
    return out;
  };
  const update = () => {
    raf = 0;
    const v = window.visualViewport;
    // the keyboard is open: Safari moves the page so that the field shows above it, that must stay
    const keys = v && v.offsetTop > 0 && innerHeight - v.height > 120 && document.activeElement?.matches("input, textarea, select, [contenteditable]");
    const now = keys || v && Math.abs(v.scale - 1) > 0.01 ? 0 : Math.round(-probe.getBoundingClientRect().top);   // not while zoomed in
    if (!now && !lag) return;
    if (now && (stale || performance.now() - found > 1000)) {   // dialogs, sheets and menus come and go
      const next = fixedOnes();
      for (const el of pinned) if (!next.includes(el)) el.style.translate = "";
      for (const el of next) el.style.translate = "0 var(--pinlag, 0px)";
      pinned = next; found = performance.now(); stale = false;
    }
    lag = now;
    root.style.setProperty("--pinlag", `${lag}px`);
    if (!lag) { for (const el of pinned) el.style.translate = ""; pinned = []; stale = true; root.style.removeProperty("--pinlag"); }
  };
  const soon = () => { if (!raf) raf = requestAnimationFrame(update); };
  addEventListener("scroll", update, { passive: true });      // at once, not a frame later: the bar should not wobble
  addEventListener("resize", soon);
  window.visualViewport?.addEventListener("resize", soon);
  window.visualViewport?.addEventListener("scroll", soon);
  new MutationObserver(() => { stale = true; soon(); }).observe(document.body, { childList: true, attributes: true, attributeFilter: ["class"] });
})();
// phones: the keyboard for a field in a window moves the page behind it along and leaves it there: back to where it was.
// A number field is marked as a whole, so typing replaces the old number instead of landing in the middle of it.
(function phoneFields() {
  if (!matchMedia("(pointer: coarse)").matches) return;
  let was = null;
  addEventListener("focusin", (e) => {
    const i = e.target; if (!i.matches?.("input, textarea")) return;
    if (i.closest(".dlgwrap")) was ??= { y: scrollY, view: document.body.dataset.view };
    if (i.value && i.matches("input[data-money], input[inputmode=numeric], input[inputmode=decimal]"))
      setTimeout(() => { if (document.activeElement === i) try { i.setSelectionRange(0, i.value.length); } catch (_) { /* a field type without a selection */ } });
  });
  const back = () => {
    if (!was || document.activeElement?.matches("input, textarea")) return;
    const { y, view } = was; was = null;
    if (document.body.dataset.view === view && Math.abs(scrollY - y) > 2) scrollTo(0, y);
  };
  addEventListener("focusout", () => setTimeout(back, 350));
  visualViewport?.addEventListener("resize", () => setTimeout(back, 350));     // the window closed with the field in it
})();
// escape text for use inside HTML
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
// ------------------------------------------------------------ i18n (English is the source text, de/es come from filament_tool/locales/*.json)
const LANG = window.PS_LANG || "en", DICT = window.PS_DICT || {};
// the languages to choose from (welcome and Options), each in its own language
const LANG_NAMES = [["de", "Deutsch"], ["en", "English"], ["es", "Español"], ["fr", "Français"], ["nl", "Nederlands"]];
document.documentElement.lang = LANG;
const LOCALE = { de: "de-DE", en: "en-GB", es: "es-ES", fr: "fr-FR", nl: "nl-NL" }[LANG] || "en-GB";
const fmt = (s, a) => String(s).replace(/\{(\d)\}/g, (m, i) => (a[i] ?? m));
// L(englishText, …values): translated text with {0} {1} … replaced
const L = (s, ...a) => unitText(fmt(DICT[s] || s, a));
// Lp(n, singular, plural): singular/plural, e.g. "{0} spool" / "{0} spools"
const Lp = (n, one, many, ...a) => L(n === 1 ? one : many, n, ...a);
// tr(text): translate text from the server (errors, status, history) – exact match or via a {0} pattern
let PATS = null;
function tr(s, depth = 0) { return depth ? tr0(s, depth) : unitText(tr0(s, depth)); }
function tr0(s, depth = 0) {
  if (s == null || LANG === "en" || s === "") return s;
  s = String(s);
  if (DICT[s]) return DICT[s];
  if (depth > 2) return s;
  if (!PATS) PATS = Object.keys(DICT).filter((k) => DICT[k] && /\{\d\}/.test(k) && k.replace(/\{\d\}/g, "").trim().length > 2).map((k) => {
    const idx = [], re = k.split(/(\{\d\})/).map((part) => {
      const m = part.match(/^\{(\d)\}$/);
      if (m) { idx.push(+m[1]); return "(.+?)"; }
      return part.replace(/[.*+?^$()|[\]\\{}]/g, "\\$&");
    }).join("");
    return [new RegExp("^" + re + "$", "s"), k, idx];
  }).sort((a, b) => b[1].replace(/\{\d\}/g, "").length - a[1].replace(/\{\d\}/g, "").length);   // the most specific first: "Slot {0} is occupied" before "Slot {0}"
  for (const [re, k, idx] of PATS) {
    const m = s.match(re);
    if (m) { const a = []; idx.forEach((n, j) => (a[n] = tr(m[j + 1], depth + 1))); return fmt(DICT[k], a); }
  }
  // several messages joined with " · ": translate each one
  return s.includes(" · ") ? s.split(" · ").map((x) => tr(x, depth + 1)).join(" · ") : s;
}
// translate the static texts of index.html (text nodes and placeholder/title/aria-label)
function translateStatic(root) {
  if (LANG === "en") return;
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: (n) => n.parentNode.closest("script,style,code") ? 2 : 1 });
  for (let n; (n = w.nextNode());) {
    const t = n.nodeValue.trim();
    if (t && DICT[t]) n.nodeValue = n.nodeValue.replace(t, DICT[t]);
  }
  root.querySelectorAll("[placeholder],[title],[aria-label]").forEach((e) => {
    for (const a of ["placeholder", "title", "aria-label"]) { const v = e.getAttribute(a); if (v && DICT[v]) e.setAttribute(a, DICT[v]); }
  });
}
translateStatic(document.body);

const I18N = {
  en: { title: "PixxelSpool", tabStorage: "Storage", tabCatalog: "Colors", viewCompact: "Compact", viewDetail: "Detail", viewList: "List", amsSummary: (n) => L("{0} used", n), extTitle: (n) => L("External spools ({0})", n),
    overflowTitle: "Reserve", history: "History", search: "Search", searchLong: "Color, number, line, slot …",
    onlyOwnedLines: "Only lines I own",
    stats: (s) => L("Slots {0}/{1} used · {2} in reserve · {3} in use · {4} not scanned yet", s.cabinet_used, s.cabinet_slots, s.overflow, s.in_use, s.unscanned),
    stored: "in storage", in_use: "in use", empty: "empty", cabinet: "Fixed slot", overflow: "Reserve", refill: "Refill",
    unscanned: "not scanned yet", known: "known spool", linkedNote: "newly linked", slot: "Storage slot",
    take: "Take out", ret: "Put back", restore: "Store again", move: "Move", markEmpty: "Empty", cancel: "Cancel",
    idleTitle: "Place a spool on the reader", tagUnderLogo: "On Bambu Lab spools the NFC tag usually sits under the logo, hold that spot against the reader.",
    serial: "Serial no.", variant: "Variant", weight: "Weight", produced: "Produced", nozzle: "Nozzle", bed: "Bed", drying: "Drying",
    newSpool: "New spool", proposeCab: "Suggested slot", proposeOverflow: "Color already in storage → reserve",
    storeHere: "Store here", otherSlot: "Other slot", pickNew: "Tap a slot for the new spool",
    pickMove: (n) => L("Tap a new place for {0} (occupied place: swap)", n), movedTo: (x) => L("Moved to {0}", x), storedIn: (x) => L("Stored in {0}", x),
    taken: "Taken out", putBack: "Stored", emptied: "Spool marked as empty.",
    successor: (x) => L("There is another spool of this in the reserve ({0}).", x), promote: (x) => L("Move it up to {0}", x), promoted: "Moved up.",
    freed: (x) => L("Slot {0} is free now.", x), linked: "Linked to your stock. Is it somewhere else? Then use “Move”.",
    unknownColor: "I don't know this color yet. Which filament is it? I'll remember it for all future spools.",
    allOthers: "All others", alreadyMapped: "already assigned", assign: "Assign",
    orNew: "… or create a new filament", colorName: "Color name", bambuNo: "Bambu number", create: "Create",
    needName: "Please enter a color name", nothing: "Nothing found", notOwned: "not in stock",
    colorsOf: (o, t) => L("{0} of {1} colors", o, t), complete: "complete", missing: "missing", spools: (n) => Lp(n, "{0} spool", "{0} spools"),
    ha: { off: "HA off", connected: "HA connected", error: "HA error" },
    inAms: (x) => L("in AMS: {0}", x), toReturn: "to put back", remain: (n) => L("{0} % left", n),
    amsTitle: "AMS", amsEmpty: "empty", amsHome: "Storage slot", amsUnknown: "not in storage – scan it once", amsNoTag: "without Bambu tag",
    returnsTitle: (n) => Lp(n, "{0} spool taken out of the AMS, please put it back:", "{0} spools taken out of the AMS, please put them back:"),
    lowRemain: "According to the AMS the spool is almost empty. When it's empty, tap “Empty”.",
    reader: { ready: "Reader ready", simulated: "Simulation", disconnected: "Reader disconnected", missing: "No reader", starting: "Reader starting …" },
    tabTools: "Options", sysTitle: "Raspberry Pi", sysIntro: "Always shut down here before unplugging and wait until the green LED on the Pi is off. A backup is made first.", sysReboot: "Restart", sysPoweroff: "Shut down", sysConfirmPoweroff: "Shut down the Pi now? PixxelSpool will only be reachable again after replugging it.", sysConfirmReboot: "Restart the Pi now? This takes about a minute.", sysDone: "Working …", close: "Close",
    batchTitle: "Bulk inventory", batchStart: "Start bulk inventory", batchFinish: "Done – show slots", batchCancel: "Cancel",
    batchRunning: (n) => Lp(n, "Bulk inventory running · {0} spool scanned · place the next spool", "Bulk inventory running · {0} spools scanned · place the next spool"),
    batchTip: "Bambu Lab spools can also be scanned in their box.", batchLogo: "On Bambu Lab spools the NFC tag usually sits under the logo.",
    batchDup: "This spool is already on the list.", batchDone: (n) => L("{0} spools processed. Here's where they go:", n),
    bNew: "new", bSpare: "spare spool → reserve", bLinked: "from stock", bKnown: "already registered", bUnknown: "unknown color – scan individually", bDuplicate: "already in storage – no reserve", bPrint: "Print",
    resetTitle: "Reset storage", resetBtn: "Remove all spools",
    resetIntro: "Removes all spools from storage. Color catalog, assignments and slots are kept. A database backup is made first.",
    resetType: "Type RESET to confirm", resetDone: (n, f) => L("{0} spools removed. Backup: {1}", n, f),
    shelf: (c, n) => { const r = resOf(c), mine = r?.cab && cabOf(r.cab) ? (SET().reserves || []).filter((x) => x.cab === r.cab) : [];
      return mine.length > 1 ? `${esc(cabName(r.cab))} · ${esc(r.name)}${r.areas > 1 ? " " + n : ""}` : L("{0} · reserve {1}", esc(cabName(mine.length ? r.cab : c)), n); }, tabReorg: "Reorganize", reorgIntro: "These spools are not where they belong: outside the block of their line, or in a storage that does not suit the material (e.g. PETG in a storage meant for PLA). Spools you put on a slot yourself are not listed. Work through the list from the top and tap “Done” after each move. Greyed-out steps become possible once an earlier step has freed the slot.",
    done: "Done", noRoom: "no free slot", reorgEmpty: "Everything is in the right place.",
    offline: "Lost connection to the server", received: "Received", opened: "Opened", notOpened: "unopened",
    ago: (n) => n <= 0 ? L("today") : n < 60 ? Lp(n, "{0} day ago", "{0} days ago") : n < 730 ? L("{0} months ago", Math.round(n / 30.4)) : L("{0} years ago", (n / 365).toLocaleString(NUMLOC(), { maximumFractionDigits: 1 })),
    change: "change" },
};
// T(key): text from the table above, translated
const T = (k, ...a) => { const v = I18N.en[k] ?? k; return typeof v === "function" ? v(...a) : L(v); };
const cname = (o) => (LANG === "de" ? o.name_de : o.name_en) || o.color_name || "";
const STATUS = new Proxy({}, { get: (_, k) => T(k) });

let overview = null;   // data from /api/overview
let insights = null, dryOpen = false, ordOpenIds = [], ordEdit = new Set();
const SET = () => overview?.settings || { cabinets: [], low_remain_pct: 5 };
// "Reduce motion" (Options › Appearance, per device) or the system's setting: the class "calm" on <html> stops
// animations, transitions and the moving glass (style.css at the end; set before the first paint in index.html)
const SYS_CALM = matchMedia("(prefers-reduced-motion: reduce)");
const calmOn = () => document.documentElement.classList.contains("calm");
function applyCalm() {
  let on = SYS_CALM.matches;
  try { on = on || localStorage.getItem("calm") === "1"; } catch (e) {}
  document.documentElement.classList.toggle("calm", on);
  // the chosen spool (only for this device): its tile pulses (on unless switched off), the others are dimmed (off unless
  // switched on)
  let pulse = true, dim = false;
  try { pulse = localStorage.getItem("hlPulse") !== "0"; dim = localStorage.getItem("hlDim") === "1"; } catch (e) {}
  document.documentElement.classList.toggle("nopulse", !pulse);
  document.documentElement.classList.toggle("nodim", !dim);
  // with "Reduce motion" nothing pulses: that switch is greyed out and cannot be switched
  const p = document.getElementById("hlpulse");
  // the drop of glass in the switches (on unless switched off, per device): it does not move either then
  let glass = true;
  try { glass = localStorage.getItem("knobGlass") !== "0"; } catch (e) {}
  document.documentElement.classList.toggle("noglass", !glass);
  for (const [el, val] of [[p, pulse], [document.getElementById("knobglass"), glass]]) {
    if (!el) continue;
    el.disabled = on; el.checked = !on && val; el.closest(".optrow")?.classList.toggle("off", on); el.closest(".tgl")?.classList.toggle("off", on);
  }
}
SYS_CALM.addEventListener?.("change", applyCalm);
applyCalm();   // also right at the start: without it the choices of this device only counted after the next change
// element.animate() (sheets, lens, notes, intro …) ends at once while calm; whoever waits for .finished goes on
{
  const anim = Element.prototype.animate;
  Element.prototype.animate = function (k, o) {
    if (calmOn()) o = typeof o === "number" || o == null ? 1 : { ...o, duration: 1, delay: 0, endDelay: 0, iterations: 1 };
    return anim.call(this, k, o);
  };
}
// letters in slot codes: reserve prefix, back row, front row (German Ü/H/V, English RE/B/F, Spanish RE/T/D, French RE/A/D,
// Dutch RE/A/V)
const LET = () => SET().slot_letters || { res: "Ü", back: "H", front: "V" };
const LET_SETS = { de: { res: "Ü", back: "H", front: "V" }, en: { res: "RE", back: "B", front: "F" }, es: { res: "RE", back: "T", front: "D" },
  fr: { res: "RE", back: "A", front: "D" }, nl: { res: "RE", back: "A", front: "V" } };
// each letter can be picked on its own under Options › Set up storage (same list as settings.SLOT_CHOICES)
const LET_CHOICES = { res: ["Ü", "R", "RE", "RS"], back: ["H", "B", "T", "R", "A"], front: ["V", "F", "D"] };
const letSample = (l) => `${l.res}-S1 · S-1-3${l.back}`;
// currency: € $ £ CHF as buttons, any other symbol in a field. Catalog prices (Bambu Lab shop) are euros: with
// another currency they are not shown and not used, only the user's own prices count
const CURS = ["€", "$", "£", "CHF"];
// the currency symbol is free text: never let it carry markup into the many places that show prices
const CUR = () => String(SET().currency || "€").replace(/[<>&"'`\\]/g, "") || "€";
const euroOnly = () => !["€", "EUR"].includes(CUR().toUpperCase()) || STORE() !== "eu";   // the server counts "EUR" as euro too; catalog prices are the EU store's
const STORES = ["us", "ca", "eu", "uk", "au", "jp", "kr", "asia", "mx"];
const STORE = () => STORES.includes(SET().store) ? SET().store : "eu";
function curPick(cur) {
  const other = !CURS.includes(cur);
  return `<div class="curpick"><div class="seg on-always">${CURS.map((c) => `<button type="button" data-cur="${esc(c)}" class="${c === cur ? "on" : ""}">${esc(c)}</button>`).join("")}<button type="button" data-cur="" class="${other ? "on" : ""}">${L("Other")}</button></div>` +
    `<input class="curother${other ? "" : " off"}" maxlength="4" value="${other ? esc(cur) : ""}" placeholder="${esc(L("e.g. kr"))}" aria-label="${esc(L("Currency symbol"))}"></div>`;
}
const curVal = (box) => box.querySelector("[data-cur].on")?.dataset.cur || box.querySelector(".curother").value.trim() || "";
function curBind(box, onChange) {
  const inp = box.querySelector(".curother");
  box.querySelectorAll("[data-cur]").forEach((b) => (b.onclick = () => {
    box.querySelectorAll("[data-cur]").forEach((x) => x.classList.toggle("on", x === b));
    inp.classList.toggle("off", !!b.dataset.cur);
    if (!b.dataset.cur) { inp.focus(); if (!inp.value.trim()) return; }
    onChange?.(curVal(box));
  }));
  inp.onchange = () => { if (curVal(box)) onChange?.(curVal(box)); };
}
