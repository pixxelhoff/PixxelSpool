// Color card, what Bambu Lab sells, reordering the storage
// minimum stock in the catalog: own minimum of the color, else the default for every color you have (or had)
const wantOf = (p) => String(p.id) in (SET().min_stock || {}) ? minStock(p.id) : (p.ever ? +(SET().min_stock_all || 0) : 0);
const isBelow = (p) => wantOf(p) > 0 && p.owned < wantOf(p);
const minCount = (p) => `<span class="minc${isBelow(p) ? " low" : ""}" title="${esc(L("{0} of {1} in stock", p.owned, wantOf(p)))}">${p.owned} / ${wantOf(p)}</span>`;
// tapping a color: a card with stock and minimum (changed right there), your spools (tap = show in storage), shop and list
let catSheet = null;
function drawCatSheet() {
  catSheet?.el.querySelector(".dlg")?.classList.add("detsheet");
  return drawCatSheetNew();
}
// the color card: head, "+N to the shopping list" (or the list entry), stock and minimum as tiles, your spools as a list
function drawCatSheetNew() {
  const c = catSheet; if (!c || c.info) return;
  const p = catalogData?.flatMap((l) => l.products).find((x) => x.id === c.pid) || c.p; c.p = p;
  const sps = spoolsOf(p.id), want = wantOf(p), own = minStock(p.id), below = isBelow(p);
  const nt = openOf(p.id), need = needOf(p), ordN = orderedOf(p.id), li = lineOf(p)?.info;
  const where = (s) => s.ams_slot ? amsWhere(s) : s.slot_id ?? "–";
  const more = [li ? `<button data-cs="lineinfo">${esc(L("About {0}", p.line))}</button>` : ""];
  const main = nt || p.discontinued ? [] : [`<button class="primary" data-cs="add">${esc(L("+{0} to the shopping list", need))}</button>`];
  const shopRow = p.discontinued ? "" : `<a class="drow tap" href="${shopUrl(p)}" target="_blank" rel="noopener"><dt>${L("Shop")}</dt><dd>${esc(p.brand || "Bambu Lab")}${CHEV}</dd></a>`;
  c.el.querySelector(".dlg").innerHTML = `<button class="sheetx" data-cs="close" aria-label="${esc(L("Close"))}">×</button>
    ${detHead(sw(p, "lg"), esc(cname(p)), `${esc(p.line)}${p.bambu_no ? " · " + esc(p.bambu_no) : ""}`, main.length ? [] : more)}
    ${p.discontinued ? `<p class="sub discmark">${L("Bambu Lab no longer sells this color.")}</p>` : p.sold_as ? `<p class="sub soldnote">${soldIcon(p)} ${esc(soldText(p))}</p>` : ""}
    ${main.length ? detMain(main, more) : ""}
    ${nt ? `<div class="csnoted"><span class="grow">${L("On your shopping list")}</span>
      ${refillBtn(nt, 'data-cs="refill"')}${stateSel(nt, "data-csstate")}
      <span class="qty"><button class="small" data-cs="q-" aria-label="${esc(nt.qty > 1 ? L("One less") : L("Remove from shopping list"))}">${nt.qty > 1 ? "−" : "×"}</button><b>${nt.qty}</b><button class="small" data-cs="q+" aria-label="${esc(L("One more"))}">+</button></span></div>` : ""}
    ${detTiles(detTile(L("In stock"), `${p.owned}${want ? ` <small>/ ${want}</small>` : ""}`, { cls: below ? "low" : "", foot: ordN ? esc(Lp(ordN, "{0} spool ordered", "{0} spools ordered")) : "" }),
      `<div class="dtile"><span class="dlab">${L("Minimum stock")}</span><span class="qty"><button class="small" data-cs="min-" ${want ? "" : "disabled"} aria-label="${esc(L("One less"))}">−</button><b>${want || "–"}</b><button class="small" data-cs="min+" aria-label="${esc(L("One more"))}">+</button></span>${want && !own ? `<span class="dfoot">${L("default for all colors")}</span>` : ""}</div>`)}
    ${sps.length ? detList(sps.map((s) => detRow(`${sw(s)}<span>${esc(where(s))}${s.in_cabinet || s.ams_slot ? "" : ` <span class="sub nobr">· ${L("reserve")}</span>`}</span>`,
        `${spoolPct(s) != null ? `${spoolPct(s)} %` : ""}${s.is_refill ? `<span class="sub">${T("refill")}</span>` : ""}`, { mark: "chev", attr: `data-cs="show" data-id="${s.id}" title="${esc(L("Show in storage"))}"` })))
      : `<p class="sub">${L(p.owned ? "In use or in the AMS." : "Not in your storage.")}</p>`}
    ${detList([li?.uvp != null && !euroOnly() ? detRow(L("Price"), esc(li.uvp_refill != null ? L("RRP {0}, refill {1}", eur(li.uvp), eur(li.uvp_refill)) : L("RRP {0}", eur(li.uvp)))) : "", shopRow])}
    <p class="sub csmail"><a class="catmail" href="mailto:contact@pixxelhoff.com" data-pid="${p.id}">${L("Something wrong with this color? Let us know")}</a></p>`;
}
async function catSheetAct(b) {
  const c = catSheet, p = c.p, a = b.dataset.cs, nt = openOf(p.id);
  const shop = async (body) => { insights = await api("api/shoplist", { method: "POST", body: { product_id: p.id, ...body } }); drawInsights(); drawCatalog(); };
  try {
    if (a === "close") return closeCatSheet();
    if (a === "lineinfo") return openLineInfo(p.line);
    if (a === "show") { const id = +b.dataset.id; closeCatSheet(); showView("storage"); return showSpool(await api(`api/spools/${id}`)); }
    if (a === "min+" || a === "min-") {
      const n = Math.max(0, Math.min(99, wantOf(p) + (a === "min+" ? 1 : -1)));
      insights = await api("api/minstock", { method: "POST", body: { product_id: p.id, n } }); await refresh();
    }
    if (a === "add") await shop({ on: true, qty: needOf(p) });
    if (a === "refill") await shop({ refill: !nt?.refill });
    if (a === "state") { await shop({ state: b.value }); if (b.value === "ordered") spaceInfo(); }
    if (a === "q+" || a === "q-") { const q = (nt?.qty || 1) + (a === "q+" ? 1 : -1); await shop(q < 1 ? { on: false } : { on: true, qty: Math.min(99, q) }); }
  } catch (e) { toast(tr(e.message)); }
  drawCatSheet();
}
function closeCatSheet() {
  const c = catSheet; if (!c) return; catSheet = null;
  document.removeEventListener("keydown", c.key, true);
  c.el.classList.remove("in"); setTimeout(() => c.el.remove(), 180); c.prev?.focus?.();
}
// beta.15: what Bambu Lab sells (as of the store check in bambu_katalog.json): only as refill / only with a spool
const asOfText = (ym) => { const [y, m] = String(ym || "").split("-").map(Number); return y && m ? String(m).padStart(2, "0") + (LANG === "de" ? "." : "/") + y : ""; };
const lineOf = (p) => catalogData?.find((l) => l.line === p.line);
const soldText = (p) => {
  const d = asOfText(lineOf(p)?.info?.as_of);
  if (p.sold_as === "refill") return d ? L("Bambu Lab sells this color only as a refill (as of {0}).", d) : L("Bambu Lab sells this color only as a refill.");
  if (p.sold_as === "spool") return d ? L("Bambu Lab sells this color only with a spool (as of {0}).", d) : L("Bambu Lab sells this color only with a spool.");
  return "";
};
const SPOOL_SVG = `<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" stroke-width="1.5"/><circle cx="8" cy="8" r="2" fill="currentColor"/></svg>`;
const NOSPOOL_SVG = `<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" stroke-width="1.5"/><circle cx="8" cy="8" r="2" fill="currentColor"/><path d="M2.5 13.5 13.5 2.5" stroke="currentColor" stroke-width="1.8"/></svg>`;
const soldIcon = (p) => p.discontinued || !p.sold_as ? "" : `<span class="soldicon ${esc(p.sold_as)}" title="${esc(soldText(p))}" aria-label="${esc(soldText(p))}" role="img">${p.sold_as === "refill" ? NOSPOOL_SVG : SPOOL_SVG}</span>`;
// beta.15: line info (i): RRP, features and notes in the same order and wording for every line; warnings in red
function lineNotes(i) {
  const n = [], ok = (t) => n.push([t, false]), warn = (t) => n.push([t, true]);
  const tol = (x) => (+x).toLocaleString(NUMLOC(), { minimumFractionDigits: 2 });
  if (i.dia === "285") ok(L("Diameter: 2.85 mm ± {0} mm", tol(0.05)));
  else ok(i.dia ? L("Diameter: 1.75 mm ± {0} mm", tol(i.dia)) : L("Diameter: 1.75 mm"));
  if (i.weight === "05") ok(L("Only as a 0.5 kg spool"));
  if (i.weight === "05_1") ok(L("As a 0.5 kg and a 1 kg spool"));
  if (i.weight === "075") ok(L("Only as a 0.75 kg spool"));
  if (i.only === "h3c") warn(L("Only for the Bambu Lab H3C and P3C"));
  if (i.only === "x1e") warn(L("Only for the X1E and H2 series"));
  if (i.ams === "all") ok(L("Works with all AMS units"));
  if (i.ams === "nolite" || i.ams === "glow") ok(i.ams === "glow" ? L("Works with AMS 2 Pro, AMS HT and AMS, but wears them faster") : L("Works with AMS 2 Pro, AMS HT and AMS"));
  if (i.ams === "limited") warn(L("External spool recommended, works only to a limited extent in AMS, AMS 2 Pro and AMS HT"));
  if (i.ams === "nolite" || i.ams === "glow" || i.ams === "limited") warn(L("Not for the AMS lite"));
  if (i.ams === "ht") warn(L("Only for the AMS HT, not for AMS 2 Pro, AMS or AMS lite"));
  if (i.ams === "external" || i.ams === "external_all") warn(L("External spool only, not for any AMS"));
  if (i.n02 === "no") warn(L("Not for the 0.2 mm nozzle"));
  if (i.n02 === "norec") warn(L("0.2 mm nozzle not recommended"));
  if ((i.extra || []).includes("n06")) ok(L("0.6 mm nozzle recommended"));
  if (i.steel === "hard") warn(L("Needs a hardened steel nozzle, not for stainless steel"));
  if (i.steel === "norec") warn(L("Stainless steel nozzle not recommended, use a hardened one"));
  if (i.encl) warn(L("Needs an enclosed printer"));
  if (i.only === "support") warn(L("Only for supports, not for whole models"));
  if (i.only === "support_if") warn(L("Only for support interfaces, not for whole models"));
  if (i.dry === "must") warn(L("Dry before use"));
  if (i.dry === "rec") ok(L("Drying before use recommended"));
  const ex = i.extra || [];
  if (ex.includes("clean")) warn(L("Clean the build plate before printing"));
  if (ex.includes("wall40")) warn(L("Slow the outer wall down to 40 mm/s"));
  if (ex.includes("wall50")) ok(L("Outer wall at 50 mm/s for the best shine"));
  if (ex.includes("tips")) ok(L("Read Bambu Lab's printing tips before printing"));
  if (ex.includes("cardboard")) ok(L("Comes on a cardboard spool"));
  if (ex.includes("pacf")) ok(L("Improved version of PA-CF (PA-CF is discontinued)"));
  if (ex.includes("asacf")) warn(L("Currently not available: the 1 kg spool is being discontinued, a new size will follow"));
  return n;
}
const eur = (v) => v.toLocaleString(LOCALE, { style: "currency", currency: "EUR" });   // store prices are in euro
function openLineInfo(name) {
  const l = catalogData?.find((x) => x.line === name), i = l?.info; if (!i) return;
  closeCatSheet();
  const feat = (i.feat || []).map((f) => f[LANG] || f.en), notes = lineNotes(i), d = asOfText(i.as_of);
  const nRef = l.products.filter((p) => !p.discontinued && p.sold_as === "refill").length, nSp = l.products.filter((p) => !p.discontinued && p.sold_as === "spool").length;
  const cols = l.products.filter((p) => !p.discontinued && (p.hex || p.colors));
  const only = (n, k, svg, t) => n ? `${svg.replace("<svg", `<svg class="soldicon ${k}"`)}${esc(t)}` : "";
  const onlySp = only(nSp, "spool", SPOOL_SVG, Lp(nSp, "{0} color only with a spool", "{0} colors only with a spool")), onlyRef = only(nRef, "refill", NOSPOOL_SVG, Lp(nRef, "{0} color only as a refill", "{0} colors only as a refill"));
  const box = (cls, t, rows) => rows.length ? `<section class="tmfkind ${cls}"><h4>${esc(t)}</h4><ul>${rows.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></section>` : "";
  const wrap = document.createElement("div"); wrap.className = "dlgwrap";
  wrap.innerHTML = `<div class="dlg catsheet lineinfo" role="dialog" aria-modal="true" aria-label="${esc(name)}">
    <button class="sheetx" data-cs="close" aria-label="${esc(L("Close"))}">×</button>
    <div class="cshead"><div><b>${esc(name)}</b><span class="sub">${esc(`${L("{0} of {1} colors", l.owned, l.total)} ${L("in stock")}`)}</span></div></div>
    ${cols.length > 1 ? `<span class="projpal" aria-hidden="true">${cols.map((p) => sw(p)).join("")}</span>` : ""}
    ${euroOnly() ? "" : i.uvp == null ? `<p class="sub">${esc(L("No RRP listed"))}</p>` : detTiles(detTile(esc(L("RRP with spool")), esc(eur(i.uvp)), { foot: onlySp }),
      i.uvp_refill != null ? detTile(esc(L("RRP as a refill")), esc(eur(i.uvp_refill)), { foot: onlyRef }) : "")}
    <div class="licards">${box("", L("Features"), feat)}${box("liwarn", L("Please note"), notes.filter((x) => x[1]).map((x) => x[0]))}${box("litech", L("Technical data"), notes.filter((x) => !x[1]).map((x) => x[0]))}</div>
    ${(euroOnly() || i.uvp == null) && (nRef || nSp) ? `<p class="sub">${[onlySp, onlyRef].filter(Boolean).join("<br>")}</p>` : ""}
    <p class="sub lisrc">${esc(d ? L("As listed in the Bambu Lab store, {0}.", d) : L("As listed in the Bambu Lab store."))}</p></div>`;
  document.body.append(wrap);
  const key = (e) => { if ([...document.querySelectorAll(".dlgwrap")].pop() !== wrap) return;   // a question on top of it gets the keys
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closeCatSheet(); } };
  catSheet = { el: wrap, key, prev: document.activeElement, info: true };
  document.addEventListener("keydown", key, true);
  wrap.onclick = (e) => { if (e.target === wrap || e.target.closest("[data-cs=close]")) closeCatSheet(); };
  requestAnimationFrame(() => wrap.classList.add("in"));
  wrap.querySelector(".sheetx")?.focus();
}
$("#catlines").addEventListener("click", (e) => {
  const ib = e.target.closest("[data-linfo]");
  if (ib) return openLineInfo(ib.dataset.linfo);
  const fb = e.target.closest("[data-catfold]");
  if (fb) return foldCat([fb.dataset.catfold], !catShut.has(fb.dataset.catfold));
  const ab = e.target.closest("[data-catadd]");
  if (ab) return addFromCat(ab);
  const el = e.target.closest("[data-cat]");
  if (!el) return;
  const pid = +el.dataset.cat, p = catalogData.flatMap((l) => l.products).find((x) => x.id === pid);
  if (p) openCatSheet(pid, p);
});
// "+" on a color: on the shopping list right away, as many as the minimum stock still needs
async function addFromCat(b) {
  const p = catalogData.flatMap((l) => l.products).find((x) => x.id === +b.dataset.catadd); if (!p || b.disabled) return;
  b.disabled = true;
  try { insights = await api("api/shoplist", { method: "POST", body: { product_id: p.id, on: true, qty: needOf(p) } }); drawInsights(); drawCatalog(); toast(L("Added to the shopping list")); }
  catch (e) { toast(tr(e.message)); }
  if (b.isConnected) b.disabled = false;
}
function openCatSheet(pid, p) {
  closeCatSheet();
  const wrap = document.createElement("div"); wrap.className = "dlgwrap";
  wrap.innerHTML = `<div class="dlg catsheet" role="dialog" aria-modal="true"></div>`;
  document.body.append(wrap);
  const key = (e) => { if ([...document.querySelectorAll(".dlgwrap")].pop() !== wrap) return;   // a question on top of it gets the keys
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closeCatSheet(); }
    else if (e.key === "Enter" && e.target.closest?.("li[data-cs=show]")) catSheetAct(e.target.closest("[data-cs]")); };
  catSheet = { pid, p, el: wrap, key, prev: document.activeElement };
  document.addEventListener("keydown", key, true);
  wrap.onclick = (e) => { if (e.target === wrap) return closeCatSheet(); const b = e.target.closest("[data-cs]"); if (b && !b.disabled) catSheetAct(b); };
  wrap.onchange = (e) => { const sel = e.target.closest("[data-csstate]"); if (sel) { sel.dataset.cs = "state"; catSheetAct(sel); } };
  drawCatSheet();
  requestAnimationFrame(() => wrap.classList.add("in"));
  wrap.querySelector(".sheetx")?.focus();
}

let reorgData = [];
async function loadReorg() {
  reorgData = await api("api/reorg");
  $("#reorgcount").textContent = reorgData.length || "";
  document.querySelectorAll('button[data-view="reorg"]').forEach((b) => (b.hidden = !reorgData.length));   // only the button: <body> has data-view too
  if (view === "reorg") { if (reorgData.length) drawReorg(); else { showView("storage"); toast(T("reorgEmpty")); } }
  drawSortBar();
}
function drawReorg() {
  $("#reorglist").innerHTML = reorgData.length ? reorgData.map((st, i) => `<li class="${st.ready ? "" : "wait"}">
    ${sw(st.spool)}<span>${title(st.spool)}<br><span class="sub">${esc(st.spool.bambu_no ?? "")}</span></span>
    <span class="path">${esc(st.from)} → ${esc(st.to ?? T("noRoom"))}</span>
    ${st.ready ? `<button class="primary" data-step="${i}">${T("done")}</button>` : ""}</li>`).join("")
    : `<li>${T("reorgEmpty")}</li>`;
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-tidystep]"); if (b) { b.disabled = true; tidyDo(+b.dataset.tidystep); return; }
  if (e.target.closest("[data-tidyend]")) tidyEnd();
  if (e.target.closest("[data-tidyredo]")) { TIDY = null; TIDY_OPEN = false; TIDY_LIST = false; tidySave(); SORT.on = false; tidyStart(SORT.cab || ""); }
  if (e.target.closest("[data-tidyopen]")) tidyOpen();
  if (e.target.closest("[data-tidyclose]")) { TIDY_OPEN = false; TIDY_LIST = false; drawStorage(); drawSortBar(); }
  if (e.target.closest("[data-tlist]")) { TIDY_LIST = !TIDY_LIST; drawSortBar(); }
  const nv = e.target.closest("[data-tnav]"); if (nv) tidyNav(+nv.dataset.tnav);
  const li = e.target.closest("[data-tpick]"); if (li && !e.target.closest("button")) { TIDY.cur = +li.dataset.tpick; TIDY.focus = null; TIDY_LIST = false; tidySave(); drawStorage(); drawSortBar(); tidyShow(); }
});
$("#reorglist").addEventListener("click", async (e) => {
  const b = e.target.closest("[data-step]");
  if (!b) return;
  const st = reorgData[Number(b.dataset.step)];
  try { await api(`api/spools/${st.spool.id}/move`, { method: "POST", body: { slot_id: st.to } }); toast(T("movedTo", st.to)); }
  catch (err) { toast(err.message); }
});

