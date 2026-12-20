// Checking a 3MF file
// ------------------------------------------------------------ 3MF check
let tmf = null;
const FULL_G = 1000;
function gramsLeft(sp) { const full = sp.weight_g || sp.net_g || FULL_G; return sp.remain_pct != null ? Math.round(full * shownPct(sp) / 100) : sp.opened_at || sp.ams_slot ? null : full; }
// A refill comes without a spool of its own. If every stock spool of a colour is such a loose refill (not in the AMS),
// say so, and warn when no empty spool is left to put it on. Returns {text, blocked}.
function refillInfo(sps) {
  if (!sps.length || !sps.every((s) => s.is_refill && !s.ams_slot)) return { text: "", blocked: false };
  const free = SET().empty_spools ?? 0;
  return free ? { text: L("refill only, no spool"), blocked: false } : { text: L("refill only, no empty spool left"), blocked: true };
}
const refillHtml = (ri) => (ri.text ? ` · <span class="${ri.blocked ? "warnc" : ""}">${ri.blocked ? "⚠︎ " : ""}${ri.text}</span>` : "");
function tmfMatch(f) {
  const lab = rgb2lab(hex2rgb(f.hex)), mat = matOf(f.profile.replace(/^Bambu\s+/i, "") || f.type) ;
  const cands = (products || []).filter((p) => p.hex && /^#?[0-9a-f]{6}/i.test(p.hex))
    .map((p) => ({ p, d: dE00(lab, rgb2lab(hex2rgb(p.hex))) }));
  const same = cands.filter((c) => f.filament_id && c.p.material_id === f.filament_id).sort((a, b) => a.d - b.d);
  const exact = same.length && same[0].d < 3 ? same[0].p : null;
  // the file only has a colour code (the designer picked an own colour): name the closest colour of that line
  const near = !exact && same.length ? same[0] : null;
  const own = exact ? spoolsOf(exact.id) : [];
  // only real look-alikes: beyond ΔE 20 (e.g. black for white) it is a different color, not an alternative
  const alts = cands.filter((c) => c.p !== exact && c.d < 20 && !colsOf(c.p).length && matOf(c.p.line) === (mat === "OTHER" ? matOf(f.type) : mat) && spoolsOf(c.p.id).length)
    .sort((a, b) => a.d - b.d).slice(0, 3);
  return { exact, near, own, alts };
}
// price per gram for a 3MF filament: own spools first, then the line price, then the price set in the slicer
function tmfPrice(f, m) {
  const sp = m.own.find((x) => spoolPrice(x) != null);
  if (sp) return { pg: spoolPrice(sp) / (sp.weight_g || sp.net_g || FULL_G), src: "stock" };
  const p = m.exact || m.near?.p;
  if (p?.line_price != null) return { pg: p.line_price / (p.net_g || FULL_G), src: "line" };
  if (f.cost_kg) return { pg: f.cost_kg / 1000, src: "file" };
  return null;
}
const gText = (g) => (g > 0 && g < 1 ? L("under 1 g") : fmtW(g));   // tiny parts (a logo inlay) must not read "0 g"
// 1.4: the overview shows the share of each color in a ring, lets you pick a replacement color of the same material
// family that is in the storage (the printer simply takes that slot: no need to change the file), works out the
// material cost for several copies, and prints a sliced file (.gcode.3mf) right away or puts it into the print queue.
// Another material would need other temperatures and speeds: that only works by slicing again in Bambu Studio.
let tmfPick = {}, tmfCopies = 1, tmfFile = null, tmfArc = null, tmfShot = {};    // tmfShot: the 3D switch and viewer of the picture
let tmfPlate = null;      // a sliced file with several plates: the one shown, printed or queued (null: the first)
const tmfFam = (f) => { const m = matOf(f.profile.replace(/^Bambu\s+/i, "") || f.type); return m === "OTHER" ? matOf(f.type) : m; };
function tmfOptions(f, m) {
  const lab = rgb2lab(hex2rgb(f.hex)), fam = tmfFam(f);
  if (fam === "OTHER") return [];
  return (products || []).filter((p) => p !== m.exact && p.hex && /^#?[0-9a-f]{6}/i.test(p.hex) && matOf(p.line) === fam && spoolsOf(p.id).some((s) => s.status !== "empty"))
    .map((p) => ({ p, d: dE00(lab, rgb2lab(hex2rgb(p.hex))) })).sort((a, b) => a.d - b.d).slice(0, 8);
}
// the ring: one arc per filament in its color (the chosen replacement's), a thin gap between them
function tmfRing(segs, total, cost) {
  const S = 132, W = 16, r = (S - W) / 2 - 1, C = 2 * Math.PI * r, sum = segs.reduce((s, x) => s + x.g, 0) || 1, gap = segs.length > 1 ? 2.5 : 0;
  let off = 0;
  const arcs = segs.map((x) => {
    const len = x.g / sum * C, vis = Math.max(1.2, len - gap);
    const a = `<circle data-seg="${x.idx}" r="${r}" cx="${S / 2}" cy="${S / 2}" fill="none" stroke="${esc(cssCol(x.hex))}" stroke-width="${W}" stroke-dasharray="${vis.toFixed(2)} ${(C - vis).toFixed(2)}" stroke-dashoffset="${(-off).toFixed(2)}"><title>${esc(x.title)}</title></circle>`;
    off += len; return a;
  }).join("");
  return `<div class="tmfring"><svg viewBox="0 0 ${S} ${S}" role="img" aria-label="${esc(L("Share of each color"))}"><g transform="rotate(-90 ${S / 2} ${S / 2})">
    <circle r="${r}" cx="${S / 2}" cy="${S / 2}" fill="none" stroke="var(--line)" stroke-width="${W + 2}"/>${arcs}</g></svg>
    <span class="tmfringc"><b>${total}</b>${cost ? `<span>${cost}</span>` : ""}</span></div>`;
}
function drawTmf() {
  const out = $("#tmfout");
  $("#tmfremove").hidden = !tmf; drawPrintBtns();
  $("#tmf .imgctl").hidden = !tmf && !tmfCtl;
  setHtml($("#tmf .tmfico"), icon("file")); if (!tmf) $("#tmfsub").textContent = "";
  if (!tmf) { if (out._tmfHtml !== "empty") { out.innerHTML = tmfEmpty(); out._tmfHtml = "empty"; bindTmfDrop(out.querySelector(".tmfdrop")); } return; }
  const used = tmf.filaments.filter((f) => f.used), n = tmfCopies;
  let total = 0, totalG = 0, costKnown = true, inStock = 0;
  const tLines = [...new Set(used.map((f) => { const m = tmfMatch(f); return (m.exact || m.near?.p)?.line; }).filter(Boolean))];
  const tFit = tLines.length ? fitFor(`tmf|${tmf.printer}|${JSON.stringify(tmf.nozzles || [])}|${tLines.join("|")}`, { lines: tLines, printer: tmf.printer, nozzles: tmf.nozzles || [] }, drawTmf) : {};
  const srcs = new Set(), segs = [];
  const rows = used.map((f) => {
    const one = f.exact_g ?? f.est_g, need = one * n, m = tmfMatch(f);
    const pick = tmfPick[f.idx] ? (products || []).find((p) => p.id === tmfPick[f.idx]) : null;
    const own = pick ? spoolsOf(pick.id).filter((s) => s.status !== "empty") : m.own;
    const have = own.reduce((s, sp) => s + (gramsLeft(sp) ?? 0), 0), unknown = own.some((sp) => gramsLeft(sp) == null);
    const ri = refillInfo(own), ok = own.length && (have >= need * 1.1 || unknown) && !ri.blocked;
    if (ok) inStock++;
    const status = !own.length ? `<span class="bad">${L("not in storage")}</span>` : ri.blocked ? `<span class="warnc">⚠︎ ${ri.text}</span>` : ok ? `<span class="okc">✓ ${L("in storage")}</span>` : `<span class="warnc">⚠︎ ${L("may not be enough")}</span>`;
    const sp0 = own.find((sp) => sp.ams_slot) || own[0];
    const where = sp0 ? ` · <span class="tmfwhere" data-spool="${sp0.id}">${esc(amsWhere(sp0) || sp0.slot_id || "–")}${gramsLeft(sp0) != null ? ` (~${fmtW(gramsLeft(sp0))})` : ""}</span>${own.length > 1 ? ` <span class="sub">+${own.length - 1}</span>` : ""}` : "";
    const orig = m.exact || m.near?.p;
    const opts = tmfOptions(f, m).filter((o) => o.p !== pick);
    const chip = ({ p, d }) => { const sp = spoolsOf(p.id).find((s) => s.ams_slot) || spoolsOf(p.id)[0];
      return `<button type="button" class="altchip" data-tpick="${f.idx}" data-pid="${p.id}" title="${esc(dEText(d))}">${sw(p)} ${orig && p.line !== orig.line ? esc(p.line) + " " : ""}${esc(cname(p))} · ${esc(amsWhere(sp) || sp.slot_id || "–")}</button>`; };
    let alt = "";
    if (pick) alt = `<div class="tmfalt"><span class="sub">${L("Prints with:")}</span> <span class="altchip on">${sw(pick)} ${esc(pick.line)} ${esc(cname(pick))}</span>
      <button type="button" class="linkbtn" data-tpick="${f.idx}" data-pid="">${L("Back to the file's color")}</button></div>`;
    else if (!ok && opts.length) alt = `<div class="tmfalt"><span class="sub">${L("Replacement:")}</span> ${chip(opts[0])}${opts.length > 1
      ? `<details class="tmfmore"><summary>${L("{0} more", opts.length - 1)}</summary>${opts.slice(1).map(chip).join(" ")}</details>` : ""}</div>`;
    else if (!ok) alt = `<div class="tmfalt sub">${tmfFam(f) === "OTHER" ? "" : L("No other {0} in storage. Another material needs slicing again in Bambu Studio.", tmfFam(f))}</div>`;
    else if (opts.length) alt = `<details class="tmfmore tmfother"><summary>${L("Other color")}</summary>${opts.map(chip).join(" ")}</details>`;
    const pr = need > 0 ? tmfPrice(f, pick ? { own, exact: pick } : m) : null, cost = pr ? need * pr.pg : null;
    if (need > 0) { totalG += need; if (cost != null) { total += cost; srcs.add(pr.src); } else costKnown = false; }
    const hex = pick?.hex || f.hex;
    const name = pick ? `${esc(pick.line)} <span class="tmfcol">${esc(cname(pick))}</span> <span class="sub">${esc(L("instead of {0}", orig ? `${orig.line} ${cname(orig)}` : f.profile || f.type))}</span>`
      : m.exact ? `${esc(m.exact.line)} <span class="tmfcol">${esc(cname(m.exact))}</span>`
      : m.near ? `${esc(m.near.p.line)} <span class="tmfcol">${L("own colour")}</span> <span class="sub">≈ ${esc(cname(m.near.p))}</span>`
      : `${esc(f.profile || f.type)} <span class="tmfcol">${L("own colour")}</span>`;
    if (one > 0) segs.push({ idx: f.idx, g: one, hex, title: `${f.idx} · ${(pick || orig) ? `${(pick || orig).line} ${cname(pick || orig)}` : f.profile || f.type} · ${gText(one)}` });
    const amount = f.support && !(need > 0) ? L("supports only") : `${tmf.sliced || need < 1 ? "" : "~"}${gText(need)}${f.support ? " " + L("+ supports") : ""}`;
    const shopP = pick || orig;
    const shop = !own.length && shopP && !shopP.discontinued ? ` <a class="btn small tmfshop" href="${shopUrl(shopP)}" target="_blank" rel="noopener">${L("Shop")}</a>` : "";
    return `<li data-tidx="${f.idx}"><span class="tmfidx">${f.idx}</span><span class="tmfsw" title="${esc(f.hex)}">${pick ? `${sw(f.hex, "tmfold")}<span class="tmfarrow" aria-hidden="true">→</span>` : ""}${sw(hex)}</span><span class="grow"><span class="tmfname">${name}</span>
      <span class="sub tmfline">${status}${where}${ri.blocked ? "" : refillHtml(ri)}${shop}</span>${fitHint(tFit[(pick || orig)?.line])}${alt}</span>
      <span class="tmfamt">${amount}</span>
      <span class="tmfcost">${cost != null ? `${need < 1 || !tmf.sliced ? "~" : ""}${esc(money(cost))}` : need > 0 ? `<span class="sub">–</span>` : ""}</span></li>`;
  });
  const srcTxt = [...srcs].map((x) => L({ stock: "spool prices", line: "line prices", file: "prices from the file" }[x])).join(", ");
  const est = tmf.sliced ? "" : "~";
  const info = tmf.sliced ? `<span class="sub">${L("exact amounts from the sliced file")}</span>`
    : `<details class="tmfinfo"><summary>${L("Amounts estimated")} ⓘ</summary><p>${L("from {0} cm³ model volume, {1} walls, {2} % infill and {3} mm layer height. It is usually within a few percent of the “Model” value in Bambu Studio.", tmf.total_volume_cm3, tmf.settings.walls, tmf.settings.infill_pct, tmf.settings.layer_height)}
      ${L("Not included: supports, brim and purge.")}${tmf.multicolor ? " " + L("Multi-colour prints often add 20–40 % for the prime tower and purging.") : ""}${tmf.painted ? " " + L("The file contains painted areas: their colours are listed, the amounts are a rough estimate from the painted surface.") : ""}</p>
      <p><b>${L("Exact values: slice in Bambu Studio, then File › Export › Export plate sliced file, and load the .gcode.3mf here.")}</b></p></details>`;
  const allIn = used.length && inStock === used.length;
  const costTxt = srcs.size ? `${tmf.sliced && costKnown ? "" : "~"}${money(total)}` : "";
  const each = `${tmf.sliced && costKnown ? "" : "~"}${money(total / n)}`;
  // the picture on the left (a sliced file as in the print archive, with 3D; a project its slicer picture; else the
  // ring of the colors), the figures on the right, the filaments below
  // several plates: time, picture and the plate to print follow the choice. The amounts per filament are only known
  // for the whole file, so usage and costs of a plate come from its share of the grams (costs: estimated)
  const plates = tmf.plates || [], many = !!tmf.sliced && plates.length > 1;
  const plate = plates.find((x) => x.plate === tmfPlate) || plates[0], mins = plate?.minutes || 0, bad = used.length - inStock;
  const allPlG = plates.reduce((s, x) => s + (x.grams || 0), 0), share = many && plate?.grams > 0 && allPlG > 0 ? plate.grams / allPlG : null;
  const plateSeg = many ? `<div class="seg on-always tmfplates" role="group" aria-label="${esc(L("Plate"))}">${plates.map((x) => `<button type="button" data-tplate="${x.plate}"${x === plate ? ' class="on" aria-pressed="true"' : ' aria-pressed="false"'}>${esc(L("Plate {0}", x.plate))}</button>`).join("")}</div>` : "";
  const pic = tmf.keep ? shot3d(tmfFile?.name || "", `api/3mf/kept/${tmf.keep}/thumb?plate=${plate?.plate || 1}&big=1`)
    : tmf.thumb ? `<div class="pshot"><img src="${tmf.thumb}" alt=""></div>` : "";
  const bar = pic && segs.length > 1 ? `<span class="tmfbar" role="img" aria-label="${esc(L("Share of each color"))}">${segs.map((x) => `<i data-seg="${x.idx}" style="flex:${x.g} 1 0;background:${esc(cssCol(x.hex))}" title="${esc(x.title)}"></i>`).join("")}</span>` : "";
  const prName = String(tmf.printer || "").replace(/^Bambu Lab /, "");
  $("#tmfsub").textContent = [prName, nozLabel((tmf.nozzles || []).map((x) => x?.diameter ?? x))].filter(Boolean).join(" · ");
  const tiles = share != null ? detTiles(
    detTile(L("Usage"), esc(gText(plate.grams * n)), { foot: `${bar}<span>${esc(L("{0} on all plates", gText(allPlG * n)))}</span>`, cls: "tmfuse" }),
    detTile(L("Costs"), srcs.size ? esc(`~${money(total * share)}`) : "–", { foot: esc(!srcs.size ? L("No prices known yet") : n > 1 ? L("{0} per print", `~${money(total * share / n)}`) : L("Share of this plate")), tip: srcTxt }),
    mins ? detTile(L("Print time"), esc(fmtMin(mins * n)), { foot: n > 1 ? esc(L("{0} per print", fmtMin(mins))) : "" }) : "",
    detTile(L("In storage"), `<span class="${allIn ? "okc" : "warnc"}">${allIn ? "✓ " : ""}${inStock} / ${used.length}</span>`, { foot: esc(allIn ? L("every color is there") : Lp(bad, "{0} color missing", "{0} colors missing")) }))
  : detTiles(
    detTile(L("Usage"), `${est}${esc(gText(totalG))}`, { foot: `${bar}<span>${esc(tmf.sliced ? L("exact, from the sliced file") : L("estimated"))}</span>`, cls: "tmfuse" }),
    detTile(L("Costs"), srcs.size ? esc(costTxt) : "–", { foot: esc(!srcs.size ? L("No prices known yet") : n > 1 ? L("{0} per print", each) : !costKnown ? L("not every filament has a price") : L("Material only")), tip: srcTxt }),
    mins ? detTile(L("Print time"), esc(fmtMin(mins * n)), { foot: n > 1 ? esc(L("{0} per print", fmtMin(mins))) : "" }) : "",
    detTile(L("In storage"), `<span class="${allIn ? "okc" : "warnc"}">${allIn ? "✓ " : ""}${inStock} / ${used.length}</span>`, { foot: esc(allIn ? L("every color is there") : Lp(bad, "{0} color missing", "{0} colors missing")) }));
  let html = used.length ? `<div class="tmfhero${pic ? "" : " noshot"}">
      ${pic || tmfRing(segs, String(used.length), esc(used.length === 1 ? L("Color") : L("Colors")))}
      <div class="tmfright">
        ${plateSeg}
        ${tiles}
        ${qtyStep(n)}
        ${tmf.sliced ? "" : info}
      </div>
    </div>
    <h4 class="rsec">${L("Filaments")}${many ? ` <span class="sub">${esc(L("all plates"))}</span>` : ""}</h4>
    <ul class="shop tmflist">${rows.join("")}</ul>
    ${tmf.sliced && SET().archive === false ? `<p class="tmfslice"><span aria-hidden="true">ⓘ</span><span>${esc(L("Printing and the queue need the print archive, which is off."))} <a href="#" data-arcopt>${esc(L("Turn it on"))}</a></span></p>` : ""}
    ${tmf.sliced ? `<div class="actions tmfact"><button type="button" data-tact="queue">${L("Add to queue")}</button><button type="button" class="primary" data-tact="print">${L("Print now")}</button></div>`
      : `<p class="tmfslice"><span aria-hidden="true">ⓘ</span><span>${L("To print it or put it into the queue: slice it in Bambu Studio, then File › Export › Export plate sliced file, and load the .gcode.3mf here.")}</span></p>`}` : `<p class="sub">${L("No printable objects found.")}</p>`;
  html += `<details class="tmfobj"><summary>${Lp(tmf.objects.length, "{0} object", "{0} objects")}</summary><ul>${tmf.objects.map((o, i) => `<li>${esc(o.name || L("Object {0}", i + 1))}${o.filament ? ` · Filament ${(o.paint_filaments?.length > 1 ? o.paint_filaments : [o.filament]).join(", ")}` : ""}${o.volume_cm3 != null ? ` · ${o.volume_cm3 > 0 && o.volume_cm3 < 0.1 ? "< 0.1" : o.volume_cm3} cm³` : ""}${o.est_g != null ? ` · ${o.est_g < 1 ? "" : "~"}${gText(o.est_g)}` : ""}</li>`).join("")}</ul></details>`;
  // live updates (printer, scale) call this often: redrawing unchanged content would swallow clicks (Shop link) and close open details
  if (html === out._tmfHtml) return;
  out.innerHTML = out._tmfHtml = html;
  const shot = out.querySelector(".pshot");
  shot?.querySelector("img")?.addEventListener("error", (e) => { e.target.hidden = true; });
  if (shot && tmf.keep) bind3d(shot, tmfShot, `api/3mf/kept/${tmf.keep}/toolpath?plate=${plate?.plate || 1}`);
  const copies = (v) => { v = Math.max(1, Math.min(99, Math.round(+v || 1))); if (v !== tmfCopies) { tmfCopies = v; drawTmf(); } };
  const qi = out.querySelector('.qstep [data-qn="copies"]');
  if (qi) { qi.onchange = () => copies(qi.value); qi.onkeydown = (e) => { if (e.key === "Enter") qi.blur(); }; }
  out.onclick = async (e) => {
    const qs = e.target.closest("[data-qstep]"); if (qs) { e.stopPropagation(); return copies(tmfCopies + +qs.dataset.qstep); }
    const sp = e.target.closest("[data-spool]"); if (sp) return spoolFromDlg(sp.dataset.spool);
    const tp = e.target.closest("[data-tplate]"); if (tp) { tmfPlate = +tp.dataset.tplate; return drawTmf(); }
    const pk = e.target.closest("[data-tpick]");
    if (pk) { if (pk.dataset.pid) tmfPick[pk.dataset.tpick] = +pk.dataset.pid; else delete tmfPick[pk.dataset.tpick]; return drawTmf(); }
    const a = e.target.closest("[data-tact]"); if (a && !a.disabled) return tmfAct(a);
  };
  // pointing at a color in the list (or the ring) brings out its arc
  const segs2 = out.querySelector(".tmfring svg, .tmfbar");
  const hl = (idx) => { if (!segs2) return; segs2.classList.toggle("hl", idx != null); segs2.querySelectorAll("[data-seg]").forEach((c) => c.classList.toggle("on", c.dataset.seg === String(idx))); };
  out.querySelectorAll("li[data-tidx]").forEach((li) => { li.onmouseenter = () => hl(li.dataset.tidx); li.onmouseleave = () => hl(null); });
}
// the sliced file into the print archive (once per file), then print it or queue it with the chosen replacements
async function tmfAct(b) {
  // what is shown now is what goes out: another file loaded (or a click) while the upload runs changes nothing here
  const file = tmfFile, keep = tmf?.keep, prefer = { ...tmfPick }, copies = tmfCopies, want = tmfPlate;
  if (!file) return;
  b.disabled = true; b.classList.add("busy");
  let arc = tmfArc;
  try {
    if (arc?.file !== file) {
      const q = `?name=${encodeURIComponent(file.name)}`;
      let meta = null;      // the server still has the file from the check: no second upload (that one can break off behind Home Assistant)
      if (keep) meta = await api(`api/archive/checked/${keep}${q}`, { method: "POST" }).catch((e) => { if (e.message !== tr("Load the file again")) throw e; return null; });
      arc = { file, meta: meta || await postFile(`api/archive/upload${q}`, file) };
      if (tmfFile === file) tmfArc = arc;
    }
  } catch (e) { toast(e.message, null, 8000); return; } finally { b.disabled = false; b.classList.remove("busy"); }
  loadArchive();
  const pls = arc.meta.plates || [], plate = (pls.find((x) => x.plate === want) || pls[0])?.plate || 1;
  if (b.dataset.tact === "print") {
    if (!await printAgain(arc.meta.sha, { prefer, plate })) { if (tmfArc === arc) tmfArc = null; dropUpload(arc.meta); }
    return;
  }
  // the copies are chosen here already: straight into the queue (the next free fitting printer; the queue row can
  // change it), no second window asking the same
  await qSave(api("api/queue", { method: "POST", body: { sha: arc.meta.sha, plate, printer: "", copies, prefer } }),
    copies > 1 ? L("{0} copies added to the queue", copies) : L("Added to the queue"));
}
// uploaded, then cancelled before it was printed or queued: the file does not stay in the archive (one that was there
// before does)
async function dropUpload(meta) {
  if (!meta?.new) return;
  await api(`api/archive/${meta.sha}?unused=1`, { method: "DELETE" }).catch(() => {});
  loadArchive();
}
// a file as the request body (no JSON): print files, invoices
async function postFile(url, file) {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/octet-stream" }, body: file });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && data.login) { showLogin(); return new Promise(() => {}); }
  // without an answer of PixxelSpool's (e.g. the upload broke off on the way): never an empty message
  if (!res.ok) throw new Error(tr(data.error || data.detail || (res.status === 413 ? "File too large" : "") || res.statusText || L("Upload failed")));
  return data;
}
// Analyse a 3MF on the server: upload with progress, then the analysis runs as a job with progress.
// onProg(phase, fraction) with phase "upload" or "analyze"; ctl.cancel() stops it (the promise then rejects with ctl.cancelled set).
function analyze3mf(file, onProg = () => {}, ctl = {}) {
  return new Promise((resolve, reject) => {
    let jid = null, timer = null;
    const xhr = new XMLHttpRequest();
    const fail = (msg) => { clearTimeout(timer); reject(new Error(tr(msg))); };
    ctl.cancel = () => {
      ctl.cancelled = true; xhr.abort(); clearTimeout(timer);
      if (jid) fetch(`api/3mf/jobs/${jid}`, { method: "DELETE" }).catch(() => {});
      reject(new Error(L("Cancelled")));
    };
    const poll = async () => {
      if (ctl.cancelled) return;
      try {
        const j = await api(`api/3mf/jobs/${jid}`);
        if (ctl.cancelled) return;
        if (j.done) return j.error ? fail(j.error) : resolve(j.result);
        onProg("analyze", j.progress);
      } catch (e) { return fail(e.message); }
      timer = setTimeout(poll, 400);
    };
    xhr.open("POST", "api/3mf/jobs");
    xhr.setRequestHeader("Content-Type", "application/octet-stream");
    xhr.upload.onprogress = (e) => e.lengthComputable && onProg("upload", e.loaded / e.total);
    xhr.onerror = () => !ctl.cancelled && fail(L("Upload failed"));
    xhr.onload = () => {
      let d = {}; try { d = JSON.parse(xhr.responseText); } catch (e) { /* not JSON */ }
      if (xhr.status === 401 && d.login) { showLogin(); return; }
      if (xhr.status >= 300) return fail(d.error || d.detail || xhr.statusText);
      jid = d.id; onProg("analyze", 0); poll();
    };
    onProg("upload", 0);
    xhr.send(file);
  });
}
// only .3mf files; iOS greys out unknown types, so it keeps the broad list and the name is checked instead
if (!(/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1))) $("#tmffile").accept = ".3mf,model/3mf";
$("#tmfremove").onclick = () => { tmfShot.v3d?.dispose(); tmfShot = {}; tmf = null; tmfFile = null; tmfPick = {}; tmfCopies = 1; tmfPlate = null; $("#tmfname").textContent = ""; drawTmf(); };
let tmfCtl = null;
$("#tmffile").onchange = () => { const f = $("#tmffile").files[0]; $("#tmffile").value = ""; if (f) tmfOpen(f); };
// nothing loaded yet: a place to drop the file, and what PixxelSpool does with each kind of file
function tmfEmpty() {
  const li = (t) => `<li>${esc(t)}</li>`;
  return `<label class="tmfdrop">${icon("download")}<b>${esc(L("Drop a 3MF file here"))}</b><span class="sub">${esc(L("or"))}</span>
      <button type="button" class="primary small" data-tmfpick>${esc(L("Choose 3MF file"))}</button><input type="file" accept=".3mf" hidden></label>
    <div class="tmfkinds">
      <div class="tmfkind"><h4>${esc(L("Project file"))} <code>.3mf</code></h4><p class="sub">${esc(L("Saved in Bambu Studio, not sliced yet."))}</p>
        <ul>${li(L("Filaments and colors of the file"))}${li(L("Amounts estimated from the model"))}${li(L("Compared with your storage, with replacement colors"))}${li(L("Material costs for any number of copies"))}</ul></div>
      <div class="tmfkind best"><h4>${esc(L("Sliced file"))} <code>.gcode.3mf</code></h4><p class="sub">${esc(L("In Bambu Studio: File › Export › Export plate sliced file."))}</p>
        <ul>${li(L("Exact amounts and print time"))}${li(L("Picture and 3D view of the plate"))}${li(L("Compared with your storage, with replacement colors"))}${li(L("Print right away or add it to the queue"))}</ul></div>
    </div>`;
}
function bindTmfDrop(z) {
  if (!z) return;
  const inp = z.querySelector("input");
  if (!(/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1))) inp.accept = ".3mf,model/3mf"; else inp.removeAttribute("accept");
  inp.onchange = () => { const f = inp.files[0]; inp.value = ""; if (f) tmfOpen(f); };
  z.querySelector("[data-tmfpick]").onclick = (e) => { e.preventDefault(); inp.click(); };
  const files = (e) => [...(e.dataTransfer?.types || [])].includes("Files");
  z.ondragover = (e) => { if (!files(e)) return; e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = "copy"; z.classList.add("dropping"); };
  z.ondragleave = (e) => { if (!z.contains(e.relatedTarget)) z.classList.remove("dropping"); };
  // stopPropagation: the drop handler of the whole window would open the same file a second time
  z.ondrop = (e) => { z.classList.remove("dropping"); const f = e.dataTransfer?.files?.[0]; if (!f) return; e.preventDefault(); e.stopPropagation(); tmfOpen(f); };
}
async function tmfOpen(f) {
  if (!/\.3mf$/i.test(f.name)) return toast(L("Please choose a .3mf file (from Bambu Studio or Orca Slicer)."));
  const old = tmfCtl; old?.cancel?.();
  const ctl = tmfCtl = {}, nameEl = $("#tmfname");
  $("#tmf .imgctl").hidden = false; $("#tmfout .tmfdrop")?.classList.add("busy");
  // the previous result stays until the new one is there, and comes back after Cancel or an error
  ctl.prev = old ? old.prev : { tmf, name: nameEl.textContent };
  nameEl.innerHTML = `<span class="tmfprog"><span class="tmfptxt"></span><progress max="1" value="0"></progress><button class="small" type="button">${L("Cancel")}</button></span>`;
  const txt = nameEl.querySelector(".tmfptxt"), bar = nameEl.querySelector("progress");
  nameEl.querySelector("button").onclick = () => ctl.cancel?.();
  try {
    const data = await analyze3mf(f, (ph, x) => {
      bar.value = x;
      txt.textContent = ph === "upload" ? L("Uploading {0} … {1} %", f.name, Math.round(x * 100)) : L("Analyzing {0} … {1} %", f.name, Math.round(x * 100));
    }, ctl);
    if (tmfCtl !== ctl) return;
    tmfShot.v3d?.dispose(); tmfShot = {};
    tmf = data; tmfFile = f; tmfPick = {}; tmfCopies = 1; tmfPlate = null; nameEl.textContent = f.name; drawTmf();
  } catch (e) {
    if (tmfCtl !== ctl) return;
    tmfCtl = null; $("#tmfout .tmfdrop")?.classList.remove("busy");      // the drop zone (unchanged, so not drawn again) is free again
    tmf = ctl.prev?.tmf || null; nameEl.textContent = tmf ? ctl.prev.name : ""; drawTmf();
    if (!ctl.cancelled) toast(e.message);
  }
  tmfCtl = null;
}

