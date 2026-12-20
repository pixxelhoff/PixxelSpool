// Catalog of the colors
async function loadCatalog() { catalogData = await api("api/catalog"); drawCatalog(); }
const CAT_HUES = ["white", "grey", "black", "red", "orange", "yellow", "green", "blue", "purple", "pink", "brown", "metal", "multi", "other"];
function drawCatalog() {
  if (!catalogData) return;
  // #81: one status filter (all / in stock / missing / on the list / on the way / below minimum), material, search
  const onlyOwned = $("#onlyowned").checked && catalogData.some((l) => l.owned), cst = catFilter.state, mat = catFilter.mat, q = catFilter.q.trim().toLowerCase(), hue = catFilter.view === "hue";
  const showDisc = !!SET().show_discontinued; $("#showdisc").checked = showDisc;
  const mats = [...new Set(catalogData.map(catMat))].sort();
  const ms = $("#catmat"), mh = `<option value="">${esc(L("All materials"))}</option>` + mats.map((m) => `<option value="${esc(m)}"${m === mat ? " selected" : ""}>${esc(m)}</option>`).join("");
  if (ms._html !== mh) { ms._html = mh; ms.innerHTML = mh; }
  const st = new Map((insights?.shopping?.noted || []).map((x) => [x.id, catState(x.id)])), stOf = (p) => st.get(p.id) || "";
  const isWay = (p) => ["ordered", "shipped"].includes(stOf(p)), isList = (p) => ["list", "cart"].includes(stOf(p));
  // "missing" is what the bar calls missing: not in stock, not on the way and not on the list
  const TEST = { "": () => true, stock: (p) => p.owned, missing: (p) => !p.owned && !p.discontinued && !isWay(p) && !isList(p), list: isList, way: isWay, below: isBelow };
  // discontinued colors: hidden unless switched on (or you still have a spool of them)
  const cand = (l) => l.products.filter((p) => (!p.discontinued || showDisc || p.owned)
    && (!q || `${l.line} ${cname(p)} ${p.name_en || ""} ${p.bambu_no || ""}`.toLowerCase().includes(q)));
  const linesFor = (c) => catalogData.filter((l) => (!onlyOwned || l.owned || q || ["list", "way", "below"].includes(c)) && (!mat || catMat(l) === mat));
  document.querySelectorAll("#catstate [data-cst]").forEach((b) => {
    const c = b.dataset.cst, n = linesFor(c).reduce((a, l) => a + cand(l).filter(TEST[c]).length, 0);
    let s = b.querySelector(".ccnt"); if (!s) b.append(s = Object.assign(document.createElement("span"), { className: "ccnt" }));
    if (s.textContent !== String(n)) s.textContent = n;
    b.classList.toggle("on", c === cst); b.setAttribute("aria-checked", c === cst);
  });
  document.querySelectorAll("#catview [data-cv]").forEach((b) => { const on = (b.dataset.cv === "hue") === hue; b.classList.toggle("on", on); b.setAttribute("aria-pressed", on); });
  chipInView($("#catstate"));
  $("#catmorebtn").classList.toggle("set", !!mat || !onlyOwned || showDisc);
  // what is left of each color: all its spools together
  const left = new Map();
  for (const sp of allSpools()) { const pc = spoolPct(sp); if (pc == null) continue; const x = left.get(sp.product_id) || [0, 0, 0], full = sp.weight_g || sp.net_g || FULL_G; left.set(sp.product_id, [x[0] + pc * full, x[1] + full, x[2] + (gramsLeft(sp) || 0)]); }
  const rest = (p) => { const x = left.get(p.id); if (!p.owned || !x) return ""; const pc = Math.round(x[0] / x[1]);
    return `<span class="crest ${remainCls(pc)}" role="img" title="${esc(L("{0} left", gkg(x[2])))}" aria-label="${esc(L("{0} left", gkg(x[2])))}"><i style="width:${Math.max(3, Math.min(100, pc))}%"></i></span>`; };
  const tile = (p) => `<div class="color ${p.owned ? "" : "missing"}${p.discontinued ? " disc" : ""}${isBelow(p) ? " below" : ""}${stOf(p) ? " s-" + stOf(p) : ""}" data-cat="${p.id}" data-slot-ref="${esc(p.cabinet_slot ?? "")}">
    ${sw(p)}<span class="cbody"><span class="crow"><span class="cname">${esc(cname(p))}</span>${p.owned && p.cabinet_slot ? `<b class="cslot">${esc(p.cabinet_slot)}</b>` : ""}</span>
    <span class="crow"><span class="cno">${hue ? `<span class="cline">${esc(p.line)}</span>` : esc(p.bambu_no ?? "")}${soldIcon(p)}</span><span class="meta">${wantOf(p) ? minCount(p) : p.owned > 1 ? `<span>${T("spools", p.owned)}</span>` : ""}${stOf(p) ? `<span class="notedmark">${notedLabel(p.id)}</span>` : ""}${rest(p)}</span></span>
    ${p.discontinued ? `<span class="discmark" title="${esc(L("Bambu Lab no longer sells this color"))}">${L("no longer available")}</span>` : ""}</span>${
    !stOf(p) && !p.discontinued && (!p.owned || isBelow(p)) ? `<button type="button" class="small catadd" data-catadd="${p.id}" title="${esc(L("Put on the shopping list"))}" aria-label="${esc(L("Put on the shopping list"))}"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 6v12M6 12h12"/></svg></button>` : ""}</div>`;
  let groups;
  if (hue) {
    const by = {};
    for (const l of linesFor(cst)) for (const p of cand(l)) { const k = colsOf(p).length ? [8, 0, 0] : tidyHue(p.hex, p.name_en || ""), f = k[0] === 8 ? "multi" : tidyFam(k); (by[f] = by[f] || []).push([k, p]); }
    groups = CAT_HUES.filter((f) => by[f]).map((f) => { const ps = by[f].sort((a, b) => a[0][0] - b[0][0] || a[0][1] - b[0][1] || a[0][2] - b[0][2]).map((x) => x[1]), act = ps.filter((p) => !p.discontinued);
      return { id: "hue:" + f, title: famName(f), prods: ps, act, total: act.length, owned: act.filter((p) => p.owned).length }; });
  } else groups = linesFor(cst).map((l) => ({ id: l.line, title: l.line, info: l.info, prods: cand(l), act: l.products.filter((p) => !p.discontinued), total: l.total, owned: l.owned, complete: l.complete && !l.brand }));
  groups = groups.map((g) => ({ ...g, show: g.prods.filter(TEST[cst]) })).filter((g) => g.show.length);
  const canFold = !cst && !q, shut = (g) => canFold && catShut.has(g.id);       // a search or filter shows its hits, folded or not
  patchHtml($("#catlines"), groups.map((g) => {
    // #70: the bar shows the colors in stock, on the way (ordered, shipped) and on the shopping list
    const no = g.act.filter((p) => !p.owned), way = no.filter(isWay).length, lst = no.filter(isList).length;
    const pc = (n) => (100 * n / Math.max(1, g.total)).toFixed(2) + "%", open = !shut(g);
    const leg = [[g.owned, "b-stock", L("in stock")], [way, "b-way", L("on the way")], [lst, "b-list", L("on the list")],
      [g.total - g.owned - way - lst, "b-rest", L("missing")]].filter((x) => x[0] > 0);
    return `<div class="catline${open ? "" : " shut"}"><h3${canFold ? ` data-catfold="${esc(g.id)}"` : ""}><span>${esc(g.title)}</span>${g.info ? `<button class="small linfo" data-linfo="${esc(g.title)}" title="${esc(L("About {0}", g.title))}" aria-label="${esc(L("About {0}", g.title))}">i</button>` : ""}<span class="sub"${g.complete ? ` title="${esc(T("complete"))}"` : ""}>${g.complete ? "✓\u00a0" : ""}${T("colorsOf", g.owned, g.total)}</span>${
      canFold ? `<button type="button" class="catchev" aria-expanded="${open}" aria-label="${esc(g.title)}">${CHEV}</button>` : ""}</h3>
      <div class="bar segbar" title="${esc(leg.map((x) => x[0] + " " + x[2]).join(" · "))}"><i class="b-stock" style="width:${pc(g.owned)}"></i><i class="b-way" style="width:${pc(way)}"></i><i class="b-list" style="width:${pc(lst)}"></i></div>${
      !open ? "" : `${way || lst ? `<div class="barleg">${leg.map((x) => `<span class="${x[1]}"><i></i>${x[0]} ${esc(x[2])}</span>`).join("")}</div>` : ""}<div class="colors">${g.show.map(tile).join("")}</div>`}</div>`;
  }).join("") || `<p class="sub catempty">${L("No colors match this filter.")}</p>`);
  const fa = $("#catfoldall"), allShut = groups.every(shut); fa.hidden = !canFold || groups.length < 2;
  fa.title = L(allShut ? "Expand all" : "Collapse all"); fa.setAttribute("aria-label", fa.title); fa.classList.toggle("shut", allShut); fa._ids = groups.map((g) => g.id); fa._open = allShut;
}
// folded lines and color tones, remembered on this device
let catShut = new Set(); try { catShut = new Set(JSON.parse(pref("catShut", "[]"))); } catch (e) {}
function foldCat(ids, shut) {
  ids.forEach((x) => (shut ? catShut.add(x) : catShut.delete(x))); setPref("catShut", JSON.stringify([...catShut])); drawCatalog();
  if (!shut && !CALM.matches) ids.forEach((x) => { const g = document.querySelector(`[data-catfold="${CSS.escape(x)}"]`)?.closest(".catline")?.querySelector(".colors"); if (g && g.getBoundingClientRect().top < innerHeight) g.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: "ease-out" }); });
}
// #81: catalog filters, remembered on this device
const catMat = (l) => (l.brand ? spoolMat(l) : /^Support/i.test(l.line) ? "Support" : String(l.line).split(/[\s-]/)[0]);
let catFilter = { state: "", mat: "", view: "lines", own: true, q: "" };
try { catFilter = { ...catFilter, ...JSON.parse(pref("catFilter", "{}")), q: "" }; } catch (e) {}
const saveCatFilter = () => setPref("catFilter", JSON.stringify({ ...catFilter, q: undefined }));
$("#onlyowned").checked = catFilter.own !== false;
document.querySelectorAll("#catstate [data-cst]").forEach((b) => (b.onclick = () => { catFilter.state = b.dataset.cst; saveCatFilter(); drawCatalog(); }));
$("#catmat").onchange = () => { catFilter.mat = $("#catmat").value; saveCatFilter(); drawCatalog(); };
$("#catq").oninput = () => { catFilter.q = $("#catq").value; drawCatalog(); };
$("#onlyowned").onchange = () => { catFilter.own = $("#onlyowned").checked; saveCatFilter(); drawCatalog(); };
document.querySelectorAll("#catview [data-cv]").forEach((b) => (b.onclick = () => { if (catFilter.view === b.dataset.cv) return; catFilter.view = b.dataset.cv; saveCatFilter(); drawCatalog(); fadeView($("#catlines")); }));
$("#catmorebtn").onclick = () => { const on = $(".cathead").classList.toggle("more"); $("#catmorebtn").setAttribute("aria-expanded", on); };      // phones: material and switches behind a button
$("#catfoldall").onclick = () => foldCat($("#catfoldall")._ids || [], !$("#catfoldall")._open);
$("#hmsquiet").onchange = async () => { await saveSettings({ hms_quiet: $("#hmsquiet").checked }); };
