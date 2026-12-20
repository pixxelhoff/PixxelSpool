// Planning a project
// ------------------------------------------------------------ project planner
let project = []; try { project = JSON.parse(pref("project", "[]")); } catch (e) {}
function spoolsOf(pid) { return allSpools().filter((s) => s.product_id === pid); }
// #167: Bambu lines that do not suit the printer (3MF: the printer and nozzles of the file; project: the connected printers)
const fitCache = new Map();
function fitFor(key, body, redraw) {
  if (fitCache.has(key)) return fitCache.get(key) || {};
  fitCache.set(key, null);
  api("api/fit", { method: "POST", body }).then((r) => { fitCache.set(key, r || {}); redraw(); }).catch(() => fitCache.set(key, {}));
  return {};
}
const fitHint = (issues) => issues?.length ? `<div class="fithint">⚠︎ ${issues.map((i) => `<span class="${i.level === "no" ? "fitno" : "fitrec"}">${esc(L(FIT_TEXT[i.code]?.[i.level] || i.code))}</span>`).join(" · ")}</div>` : "";
// 1.1: the print page shows "Plan a project", "Check 3MF" and "Color from picture" as buttons; each card opens in a window
function drawPrintBtns() {
  const box = $("#printbtns"); if (!box) return;
  const n = project.length, pts = imgPts.length, f = $("#tmfname")?.textContent.trim();
  // on a wide screen the buttons are tall tiles; below the text what is inside (colors, pictures), or while empty a
  // field to drop the file on (shown there only)
  const pbtn = (k, ico, t, sub, peek = "") => `<button type="button" class="catbtn" data-listdlg="${k}">${icon(ico)}<span class="grow"><b>${esc(t)}</b><span class="sub">${esc(sub)}</span></span>${CHEV}${peek ? `<span class="peek pk-${k}" aria-hidden="true">${peek}</span>` : ""}</button>`;
  const dot = (c) => `<i style="background:${c}"></i>`;
  const field = (ico, desk, touch) => `<span class="pdrop">${icon(ico)}<span class="t-desk">${esc(desk)}</span><span class="t-touch">${esc(touch)}</span></span>`;
  const projDots = project.map((id) => products?.find((p) => p.id === id)).filter((p) => p?.hex).slice(0, 12).map((p) => dot(esc(p.hex))).join("");
  const tmfDots = (tmf?.filaments || []).filter((x) => x.used && /^#?[0-9a-f]{6}/i.test(x.hex || "")).slice(0, 12).map((x) => dot(esc("#" + x.hex.replace("#", "").slice(0, 6)))).join("");
  const imgDots = imgPts.slice(0, 12).map((p) => dot(`rgb(${p.rgb.map((v) => +v || 0).join(",")})`)).join("");
  if (!arcData && !drawPrintBtns.arc) { drawPrintBtns.arc = true; loadArchive(); }      // for the count and the pictures on the tile
  // the last ones printed: a file only uploaded is no print yet
  const arcThumbs = (arcData?.files || []).filter((x) => x.prints || x.failed || x.printing?.length).slice(0, 4).map((x) => `<img${recolAttr(x.plates?.[0]?.recolor)} src="api/archive/${esc(x.sha)}/thumb" loading="lazy" alt="">`).join("");
  setHtml(box, pbtn("project", "layers", L("Plan a project"), n && $("#projsum").textContent || L("Put together the colors for a print"),
      projDots || field("plus", L("Pick colors"), L("Pick colors")))
    + pbtn("tmf", "file", L("Check 3MF"), tmf && f ? f : L("File from Bambu Studio"), tmf ? tmfDots : field("download", L("Drop a 3MF file here"), L("Choose 3MF file")))
    + pbtn("imgpick", "drop", L("Color from picture"), pts ? Lp(pts, "{0} point", "{0} points") : L("Find a color in a photo"),
      imgEl ? `<img class="pkpic" src="${esc(imgEl.src)}" alt=""><span class="pkdots">${imgDots}</span>` : field("download", L("Drop a photo here"), L("Choose picture")))
    + pbtn("arctool", "list", L("Prints"), L("History, print files, timelapses"), arcThumbs));
  box.querySelectorAll("[data-listdlg]").forEach((b) => (b.onclick = () => openListDlg(b.dataset.listdlg)));
  box.querySelectorAll(".peek img").forEach((i) => (i.onerror = () => i.remove()));
  // drop a file on "Check 3MF" or "Color from picture": the window opens and loads it right away
  const take = { tmf: (file) => tmfOpen(file), imgpick: (file) => imgLoad(file) };
  box.querySelectorAll('[data-listdlg="tmf"], [data-listdlg="imgpick"]').forEach((b) => {
    const files = (e) => [...(e.dataTransfer?.types || [])].includes("Files");
    b.ondragover = (e) => { if (!files(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = "copy"; b.classList.add("dropping"); };
    b.ondragleave = (e) => { if (!b.contains(e.relatedTarget)) b.classList.remove("dropping"); };
    b.ondrop = (e) => {
      b.classList.remove("dropping"); const file = e.dataTransfer?.files?.[0]; if (!file) return;
      e.preventDefault(); openListDlg(b.dataset.listdlg); take[b.dataset.listdlg](file);
    };
  });
}
function drawProject() {
  $("#projclear").closest(".actions").hidden = !project.length;   // nothing to clear
  if (!products) return;
  const items = project.map((id) => products.find((p) => p.id === id)).filter(Boolean);
  const pLines = [...new Set(items.filter((p) => !p.brand).map((p) => p.line))];
  const pFit = pLines.length ? fitFor(`proj|${(printerData?.printers || []).map((p) => p.id).join()}|${pLines.join("|")}`, { lines: pLines }, drawProject) : {};
  const have = items.filter((p) => spoolsOf(p.id).length).length;
  $("#projsum").textContent = items.length ? L("{0}/{1} available", have, items.length) : "";
  drawPrintBtns();
  // as Jobs › Prints: the figures on top, below a card per color, first what is in storage
  const card = (p) => {
    const sps = spoolsOf(p.id), main = sps.find((s) => s.ams_slot) || sps.find((s) => s.in_cabinet) || sps[0];
    const where = !main ? esc(p.bambu_no || L("missing")) :
      main.ams_slot ? `<b>${esc(amsWhere(main))}</b>` : `<b>${esc(main.slot_id ?? "–")}</b>${main.in_cabinet ? "" : " (" + L("reserve") + ")"}`;
    const more = sps.length > 1 ? " · " + T("spools", sps.length) : "";
    const known = sps.map(gramsLeft).filter((g) => g != null);
    const left = known.length ? `<span class="prnsums"><b>${esc(gText(known.reduce((a, g) => a + g, 0)))}</b></span>` : "";   // of all its spools, in grams, not percent
    return `<li class="prncard projcard"${main ? ` data-spool="${main.id}" tabindex="0" role="button"` : ""}><span class="projcol">${sw(p)}</span><span class="prnbox">
      <b class="prnname">${esc(p.line)} ${esc(cname(p))}</b><span class="sub">${where}${more}</span>${p.brand ? "" : fitHint(pFit[p.line])}
      <span class="prnfoot">${main ? `<span class="sub">${esc(p.bambu_no ?? "")}</span>${left}` : (openOf(p.id)
        ? `<button type="button" class="small" data-projnote="${p.id}" data-on="0" title="${esc(L("Remove from shopping list"))}">✓ ${L("On the list")}</button>`
        : `<button type="button" class="small" data-projnote="${p.id}" data-on="1" title="${esc(L("Add to shopping list"))}">${L("To shopping list")}</button>`)
        + `<a class="btn small" href="${shopUrl(p)}" target="_blank" rel="noopener">${L("Shop")}</a>`}</span></span>
      <button type="button" class="projdel" data-projdel="${p.id}" aria-label="${esc(L("Remove"))}">×</button></li>`;
  };
  const miss = items.filter((p) => !spoolsOf(p.id).length), there = items.filter((p) => spoolsOf(p.id).length), all = there.flatMap((p) => spoolsOf(p.id));
  const group = (t, ps) => ps.length ? `<h4 class="prnday"><span>${esc(t)}</span><span class="sub">${esc(Lp(ps.length, "{0} color", "{0} colors"))}</span></h4><ul class="prncards">${ps.map(card).join("")}</ul>` : "";
  setHtml($("#projlist"), !items.length ? `<div class="jobempty">${icon("layers")}<b>${esc(L("No colors chosen yet."))}</b><span class="sub">${esc(L("Search above for a color by its name or number."))}</span></div>`
    : `<span class="projpal" aria-hidden="true">${[...there, ...miss].map((p) => sw(p)).join("")}</span>${detTiles(
      detTile(L("In storage"), `<span class="${miss.length ? "warnc" : "okc"}">${miss.length ? "" : "✓ "}${have} / ${items.length}</span>`, { foot: esc(miss.length ? Lp(miss.length, "{0} color missing", "{0} colors missing") : L("every color is there")) }),
      detTile(L("Remaining"), all.length ? esc(gText(all.reduce((a, s) => a + (gramsLeft(s) ?? 0), 0))) : "–", { foot: all.length ? esc(T("spools", all.length)) : "" }))}${group(L("In storage"), there)}${group(L("Missing"), miss)}`);
}
$("#projlist").addEventListener("click", async (e) => {
  const del = e.target.closest("[data-projdel]"), note = e.target.closest("[data-projnote]"), li = e.target.closest("[data-spool]");
  if (del) { project = project.filter((x) => x !== +del.dataset.projdel); setPref("project", JSON.stringify(project)); return drawProject(); }
  if (note) { await setNoted(+note.dataset.projnote, note.dataset.on === "1"); return drawProject(); }
  if (li && !e.target.closest("a")) spoolFromDlg(li.dataset.spool);
});
$("#projlist").addEventListener("keydown", (e) => { if ((e.key === "Enter" || e.key === " ") && e.target.matches("[data-spool]")) { e.preventDefault(); e.target.click(); } });
$("#projclear").onclick = () => { project = []; setPref("project", "[]"); drawProject(); };
$("#projq").oninput = () => {
  const q = $("#projq").value.trim().toLowerCase(), r = $("#projres");
  if (!q || !products) { r.hidden = true; return; }
  const hits = products.filter((p) => `${p.line} ${p.name_de} ${p.name_en} ${p.bambu_no}`.toLowerCase().includes(q))
    .sort((a, b) => !spoolsOf(a.id).length - !spoolsOf(b.id).length).slice(0, 12);      // what is in storage comes first
  r.hidden = !hits.length;
  r.innerHTML = hits.map((p) => `<li data-addp="${p.id}">${sw(p)}<span>${esc(p.line)} ${esc(cname(p))}</span><span class="loc">${spoolsOf(p.id).length ? "✓" : L("missing")}</span></li>`).join("");
  r.querySelectorAll("[data-addp]").forEach((li) => (li.onclick = () => {
    const id = +li.dataset.addp; if (!project.includes(id)) project.push(id);
    setPref("project", JSON.stringify(project)); $("#projq").value = ""; r.hidden = true; drawProject(); }));
};
$("#projq").onkeydown = (e) => { if (e.key === "Enter") $("#projres:not([hidden]) [data-addp]")?.click(); };      // the first hit

