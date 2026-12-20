// The small "i" explanations and their drawings
// ⓘ: a short explanation on tap (#182, options). text is already translated; sketch = key in SKETCHES (a small picture)
// a label with its ⓘ: the last word and the ⓘ stay on one line, it never wraps alone
const withI = (label, btn) => { const i = label.lastIndexOf(" "); return `${label.slice(0, i + 1)}<span class="ihn">${label.slice(i + 1)}${btn}</span>`; };
// not a real button: it also stands inside buttons (e.g. a segment) and inside labels. There a click on the row goes to the
// first button or field in it, so with a button here the switch in that row could not be turned on
const ihelp = (text, sketch = "") => `<span role="button" tabindex="0" class="ihelp" aria-label="${esc(L("Explanation"))}" data-ihelp="${esc(text)}"${sketch ? ` data-sketch="${esc(sketch)}"` : ""}>ⓘ</span>`;
document.addEventListener("keydown", (e) => {
  if ((e.key === "Enter" || e.key === " ") && e.target.matches?.("span.ihelp")) { e.preventDefault(); e.stopPropagation(); e.target.click(); }
}, true);
// labels around a stepper, a segment or a small button: a click on the words must not press the first button in there
// (minus, the first choice); it goes to the field if there is one
document.addEventListener("click", (e) => {
  const l = e.target.closest?.("label"); if (!l || l.control?.tagName !== "BUTTON" || e.target.closest("button, a, input, select, textarea")) return;
  e.preventDefault(); l.querySelector("input:not([type=checkbox]), select, textarea")?.focus();
});
// small sketches in the style of the tour: a spool is a coloured circle with a hub, storages are rounded boxes
const skSp = (x, y, c, r = 9) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/><circle cx="${x}" cy="${y}" r="${r * .65}" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="1"/><circle cx="${x}" cy="${y}" r="${r * .34}" fill="var(--card)"/>`;
const skBox = (x, y, w, h, t = "", dash = false) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="8" fill="currentColor" fill-opacity="${dash ? 0 : .05}" stroke="currentColor" stroke-opacity=".35" stroke-width="1.4"${dash ? ' stroke-dasharray="4 3"' : ""}/>` +
  (t ? `<text x="${x + w / 2}" y="${y - 4}" font-size="8.5" font-weight="700" text-anchor="middle" fill="currentColor">${esc(t)}</text>` : "");
const skHole = (x, y) => `<circle cx="${x}" cy="${y}" r="9" fill="none" stroke="currentColor" stroke-opacity=".4" stroke-dasharray="3 2"/>`;      // a free slot
const skArrow = (x1, y1, x2, y2) => `<path d="M${x1} ${y1} Q ${(x1 + x2) / 2} ${Math.min(y1, y2) - 16} ${x2} ${y2}" fill="none" stroke="var(--accent)" stroke-width="1.6" stroke-linecap="round" marker-end="url(#skA)"/>`;
const SK_DEFS = `<defs><marker id="skA" viewBox="0 0 8 8" refX="6" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0L8 4L0 8z" fill="var(--accent)"/></marker></defs>`;
const sk = (body, h = 86) => `<svg viewBox="0 0 300 ${h}" aria-hidden="true">${SK_DEFS}${body}</svg>`;
const SKD = {       // a spool lying open under drops, or in a closed can (with a bag of desiccant)
  sp: (x, y, c) => `<circle cx="${x}" cy="${y}" r="10.5" fill="${c}"/><circle cx="${x}" cy="${y}" r="6.6" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="1.2"/><circle cx="${x}" cy="${y}" r="3.6" fill="var(--card)"/>`,
  drop: (x, y) => `<path d="M${x} ${y}c1.9 2.5 3 4 3 5.5a3 3 0 0 1-6 0c0-1.5 1.1-3 3-5.5z" fill="var(--accent)"/>`,
  open: (c) => `<path d="M7 38.5h30" stroke="currentColor" stroke-opacity=".4" stroke-width="2" stroke-linecap="round"/>${SKD.sp(22, 27, c)}${SKD.drop(7, 11)}${SKD.drop(20, 3)}${SKD.drop(36, 9)}`,
  can: (c, bag) => `<rect x="6" y="12" width="32" height="28" rx="6" fill="currentColor" fill-opacity=".07" stroke="currentColor" stroke-opacity=".45" stroke-width="1.6"/><rect x="3.5" y="6.5" width="37" height="6.5" rx="3.2" fill="currentColor" fill-opacity=".45"/>${SKD.sp(22, 27, c)}${
    bag ? `<rect x="25" y="28" width="11.5" height="10.5" rx="2.2" fill="#fff" stroke="var(--card)" stroke-width="1.4"/>${[[28.4, 31.6], [33, 31.6], [30.7, 34.9]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.2" fill="#2f6fdb"/>`).join("")}` : ""}`,
};
const skDry = (rows) => { const w = +SET().dry_weeks_dry || 4;
  return `<div class="skdry"><div class="skdh">${esc(L("Example PETG: drying is due after"))}</div>${rows.map(([cls, pic, name, x, pct]) => `<div class="skdr ${cls}"><svg viewBox="0 0 44 44" aria-hidden="true">${pic}</svg>
      <div><span class="skdn"><b>${esc(name)}</b><span>${esc(x ? L("{0} weeks", w * x) : L("never due"))}</span></span><i class="skdb"><i style="width:${pct}%"></i></i></div></div>`).join("")}</div>`; };
const SKETCHES = {
  get mats() { return sk(skBox(8, 16, 112, 62, L("Everything")) + skSp(36, 48, "#e5483e") + skSp(64, 48, "#f4c430") + skSp(92, 48, "#3fae5a") +
    skBox(180, 16, 112, 62, "PETG · TPU") + skHole(208, 48) + skSp(236, 48, "#18a7b5") + skSp(264, 48, "#8b4fd8") + skSp(150, 48, "#18a7b5") + `<path d="M163 48h29" fill="none" stroke="var(--accent)" stroke-width="1.6" stroke-linecap="round" marker-end="url(#skA)"/>`); },
  get reserve() { return sk(skBox(8, 16, 150, 62, L("Storage")) + skSp(38, 48, "#2f6fdb") + skSp(68, 48, "#e5483e") + skSp(98, 48, "#f4c430") +
    skBox(186, 16, 106, 62, L("Reserve"), true) + `<rect x="206" y="52" width="40" height="9" rx="3" fill="#2f6fdb"/><rect x="206" y="40" width="40" height="9" rx="3" fill="#2f6fdb" opacity=".7"/>` + skArrow(42, 35, 226, 36)); },
  get amsfree() { return sk(skBox(8, 34, 160, 46) + `<text x="12" y="29" font-size="8.5" font-weight="700" fill="currentColor">${esc(L("Storage"))}</text>` + `<rect x="200" y="6" width="92" height="30" rx="7" fill="currentColor" fill-opacity=".08" stroke="currentColor" stroke-opacity=".45"/><text x="268" y="25" font-size="9" font-weight="700" text-anchor="middle" fill="currentColor">AMS</text>` +
    skHole(40, 58) + skArrow(50, 48, 208, 22) + skSp(222, 21, "#e5483e", 8) + skSp(132, 58, "#8b4fd8") + `<path d="M120 66 Q 86 80 52 66" fill="none" stroke="var(--accent)" stroke-width="1.6" marker-end="url(#skA)"/>`); },
  // the same storage twice: with the line across it, and its two parts next to each other
  get line() {
    const row = (x, y, d, r, cs) => cs.map((c, k) => skSp(x + k * d, y, c, r)).join(""), A = ["#e5483e", "#f4c430", "#3fae5a"], B = ["#2f6fdb", "#f06292", "#e5483e"], P = ["#18a7b5", "#8b4fd8"];
    const t = (x, y, v, mid = false) => `<text x="${x}" y="${y}" font-size="9" font-weight="700" fill="currentColor"${mid ? ' text-anchor="middle"' : ""}>${v}</text>`;
    const shelf = (x, y, w) => `<path d="M${x} ${y}h${w}" stroke="currentColor" stroke-opacity=".25" stroke-width="1.2"/>`;
    const cap = (x, v) => `<text x="${x}" y="100" font-size="9" text-anchor="middle" fill="currentColor" fill-opacity=".7">${esc(v)}</text>`;
    return sk(skBox(6, 14, 92, 70) + row(26, 26, 26, 7.5, A) + shelf(6, 37.5, 92) + row(26, 48.5, 26, 7.5, B) + row(26, 73, 26, 7.5, P) +
      `<path d="M2 61h100" stroke="var(--accent)" stroke-width="2.4" stroke-linecap="round"/>` + t(106, 41, "PLA") + t(106, 76, "PETG") + cap(52, L("One storage")) +
      skBox(156, 14, 64, 47) + row(170, 26, 18, 6.5, A) + shelf(156, 37.5, 64) + row(170, 48.5, 18, 6.5, B) + skBox(232, 14, 64, 23.5) + row(246, 26, 18, 6.5, P) +
      `<path d="M226 10v55" stroke="var(--accent)" stroke-width="2.4" stroke-linecap="round"/>` + t(188, 76, "PLA", true) + t(264, 76, "PETG", true) + cap(226, L("On a wide screen")), 106);
  },
  // bars on one scale: how long an opened spool lasts until it should be dried (the weeks are the user's own setting)
  get dry() { return skDry([["open", SKD.open("#e5483e"), L("Open"), 1, 50], ["dry", SKD.can("#18a7b5"), L("Dry place"), 2, 100]]); },
  get cans() { return skDry([["open", SKD.open("#e5483e"), L("Lies open"), 1, 25], ["dry", SKD.can("#f4a020"), L("In a can or box"), 2, 50], ["never", SKD.can("#18a7b5", true), L("With desiccant inside"), 0, 100]]); },
};
const IHELP_FILL = {};                          // explanations with something to choose in them: name -> HTML (data-fill at the ⓘ)
let ihelpAt = null;                              // the ⓘ the open explanation belongs to
function ihelpClose() { $("#ihelpPop")?.remove(); ihelpAt = null; }
// the name of what is explained: the text the ⓘ stands behind
function ihelpTitle(b) {
  const c = (b.closest(".ihn") || b).parentElement?.cloneNode(true); if (!c) return "";
  c.querySelectorAll("button, .ihelp, .sub, small, svg, input, select").forEach((x) => x.remove());
  const t = c.textContent.replace(/\s+/g, " ").trim(); return t.length > 1 && t.length < 60 ? t : "";
}
// a touch or click anywhere else closes what is open. On pointerdown: Safari on the iPhone sends no click for a tap on an empty area
// the spool card closes with a click where nothing is (beside the storages, between the tiles, on a plain empty slot).
// What counts is where the click began: with an open menu or note it only closes that one, and a text marked in the
// card with the mouse let go outside does not close the card. A card that asks something (new spool, sticker) stays
let voidDown = null;
const isVoid = (t) => {
  if (!t?.closest || !t.closest("main") && t !== document.body && t !== document.documentElement) return false;
  if (t.closest("#panel, #printer, #ams, #climate, a, button, input, select, textarea, label, summary, [role=button], [data-spool], [data-locked], [data-kept], .fold, .cabfold, .pickhint, .selbar, .sortbar, .returns, #log li")) return false;
  return !!t.closest(".slot.free") || getComputedStyle(t).cursor !== "pointer";
};
addEventListener("pointerdown", (e) => {
  voidDown = e.button === 0 && view === "storage" && panel?.kind === "spool" && !panel.after && !pick && !selMode && !SORT.on
    && !document.querySelector(".dlgwrap, .moremenu > .menu[data-on], #ihelpPop, #stats.open, #bell.open, .pickmenu, .swzoom, body.navopen") && isVoid(e.target) ? panel : null;
}, { capture: true, passive: true });
addEventListener("click", (e) => {
  const p = voidDown; voidDown = null;
  if (!p || p !== panel || e.defaultPrevented || !isVoid(e.target) || String(getSelection() || "")) return;
  panel = null; render(); highlight(null);
});
addEventListener("pointerdown", (e) => {
  const t = e.target.closest ? e.target : document.body;
  if (!t.closest("#ihelpPop, .ihelp")) ihelpClose();
  if (!t.closest("#stats")) $("#stats")?.classList.remove("open");
  if (!t.closest("#bell")) $("#bell")?.classList.remove("open");
  document.querySelectorAll(".moremenu > .menu[data-on]").forEach((m) => { if (!m.parentElement.contains(t)) menuShow(m, false); });
}, { capture: true, passive: true });
document.addEventListener("click", (e) => {
  const b = e.target.closest?.(".ihelp"), open = $("#ihelpPop");
  if (open && (!e.target.closest?.("#ihelpPop") || e.target.closest("[data-ihx]"))) { ihelpClose(); if (e.target.closest("[data-ihx]")) { e.preventDefault(); e.stopPropagation(); return; } }
  if (!b) return;
  e.preventDefault(); e.stopPropagation();      // inside a label or a tappable row: only the explanation opens
  if (open && open.dataset.for === b.dataset.ihelp) return;   // second tap closes it
  const p = document.createElement("div"); p.id = "ihelpPop"; p.className = "ihelppop"; p.dataset.for = b.dataset.ihelp; p.setAttribute("role", "note"); ihelpAt = b;
  p.innerHTML = `<div class="ihhead"><b>${esc(ihelpTitle(b) || L("Explanation"))}</b><button type="button" class="sheetx" data-ihx aria-label="${esc(L("Close"))}">×</button></div>${b.dataset.sketch && SKETCHES[b.dataset.sketch] ? `<div class="ihsk">${SKETCHES[b.dataset.sketch]}</div>` : ""}${b.dataset.fill ? `<div class="ihfill">${IHELP_FILL[b.dataset.fill](b)}</div>` : `<p>${esc(b.dataset.ihelp)}</p>`}`;
  document.body.append(p); ihelpPlace();
}, true);
function ihelpPlace() {
  const p = $("#ihelpPop"), b = ihelpAt; if (!p || !b) return;
  const r = b.getBoundingClientRect(), w = Math.min(340, innerWidth - 16);
  p.style.width = w + "px"; p.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + "px";
  const below = r.bottom + 6, h = p.offsetHeight;
  p.style.top = (below + h > innerHeight - 8 && r.top - h - 6 > 8 ? r.top - h - 6 : below) + scrollY + "px";
}
document.addEventListener("keydown", (e) => { if (e.key === "Escape") ihelpClose(); });
// Esc ends the sort mode (like "Cancel") and selecting spools, not while a dialog or an explanation is open, nor while tidying up
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape" || e.target.closest?.("input, textarea, select")) return;
  if (document.querySelector(".dlgwrap, #ihelpPop, #stats.open, #bell.open")) return;
  if (selMode) { e.preventDefault(); selMode = false; sel.clear(); pick = null; markPick(); markSel(); return; }
  if (!SORT.on || tidyMode() === 3) return;
  e.preventDefault(); sortEnd(false);
}, true);
