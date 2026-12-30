// Prints: list, card, removing
// the title of a print file card: a tap renames the file (in the archive, the queue and on the printer)
function renameHead(dlg, sha, get, set) {
  const head = dlg?.querySelector("h3");
  if (!head || !sha) return;
  Object.assign(head, { tabIndex: 0, title: L("Tap to rename") }); head.setAttribute("role", "button"); head.classList.add("rpname");
  const rename = async () => {
    const nv = await ask(L("New name for this print file:"), { title: L("Rename"), ok: L("Save"), input: { value: fileStem(get()) } });
    if (nv == null || !nv.trim() || nv.trim() === fileStem(get())) return;
    try { set((await api(`api/archive/${sha}`, { method: "PATCH", body: { name: nv } })).name); } catch (e) { toast(tr(e.message)); return; }
    head.textContent = fileStem(get()); toast(L("Saved")); loadArchive(); loadQueue();
  };
  head.onclick = rename; head.onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); rename(); } };
}
// the picture of a plate of a print file. plateImg.own: the examples in the news bring theirs along (demostage.js), the server has none of them
const plateImg = (sha, plate, big = false) => plateImg.own?.[sha]?.[plate] || `api/archive/${esc(sha)}/thumb?plate=${plate}${big ? "&big=1" : ""}`;
// the plates of a file as tiles with their picture: one tap takes one in or out, "All" takes them all or only the first
const platePick = (sha, plates, on) => `<div class="plhead"><b>${esc(L("{0} of {1} plates", on.size, plates.length))}</b><button type="button" class="linklike" data-plall>${esc(on.size === plates.length ? L("Only the first") : L("All plates"))}</button></div>
  <div class="plpick" role="group" aria-label="${esc(L("Plates"))}">${plates.map((x) => `<button type="button" data-pl="${x.plate}" aria-pressed="${on.has(x.plate)}"><span class="plpic"><img src="${plateImg(sha, x.plate)}" alt="" loading="lazy" onerror="this.hidden=true"><i aria-hidden="true"></i></span>
    <b>${esc(L("Plate {0}", x.plate))}</b><small>${[x.grams ? gkg(x.grams) : "", x.minutes ? fmtMin(x.minutes) : ""].filter(Boolean).map((t) => `<span>${esc(t)}</span>`).join("")}</small></button>`).join("")}</div>`;
// "Add to queue": plates (all of them, each becomes an entry), printer (or the next free fitting one) and how many copies
// o.entry: an entry of the queue to change (copies, printer) or take out, in the same card
async function queueAdd(meta, o = {}) {
  if (!queueData) await loadQueue();
  const en = o.entry, done = en?.done || 0;     // an entry: the copies still to print are shown and changed
  const same = (queueData?.printers || []).filter((p) => qFits(meta.model, p.model)), prs = same.filter((p) => qNoz(meta.nozzles, p.nozzles));
  // the printer of an entry can be chosen even when it does not fit right now: else saving would take it (and the time) away
  const own = en && !prs.some((p) => p.id === en.printer) && (queueData?.printers || []).find((p) => p.id === en.printer), pick = own ? [own, ...prs] : prs;
  const plates = meta.plates || [], nozTxt = [...new Set((meta.nozzles || []).filter(Boolean).map((n) => String(n).replace(".", DEC())))].join(" / ");
  const st = { plate: plates.some((x) => x.plate === o.plate) ? o.plate : plates[0]?.plate, prefer: { ...o.prefer }, opts: { ...(en || o).opts } }, many = !en && plates.length > 1;
  const on = new Set(many && !plates.some((x) => x.plate === o.plate) ? plates.map((x) => x.plate) : [st.plate]);
  const name = fileStem(meta.name), arc = (arcData?.files || []).find((x) => x.sha === meta.sha);
  let vals = null;
  // an entry: the window stays open with what was chosen when it could not be saved. The server counts all copies, the printed ones included
  const keep = () => qSave(api(`api/queue/${en.id}`, { method: "PATCH", body: { ...("printer" in vals && vals.printer !== (en.printer || null) ? { printer: vals.printer } : {}), copies: done + vals.copies,
    ...(JSON.stringify(st.prefer) !== JSON.stringify(o.prefer || {}) ? { prefer: st.prefer } : {}), ...(JSON.stringify(st.opts) !== JSON.stringify(en.opts || {}) ? { opts: st.opts } : {}) } }), L("Saved"));
  // as the print file card of the history: the picture (or 3D) big on the left, the info and the copies on the right
  const pr = ask(`<div class="reprint">${shot3d(name, "")}<div class="rpinfo"><div data-qabody></div>${qtyStep(Math.max(1, Math.min(99 - done, (o.copies || 1) - done)), Math.max(1, 99 - done))}
      ${en ? "" : `<p class="sub dnote qanote">${many ? L("Each plate becomes its own entry in the queue.") + " " : ""}${L("When a printer is free, PixxelSpool lets you know and you confirm the start.")}</p>`}</div></div>`,
    { block: true, title: name, ok: en ? L("Save") : L("Add to queue"), cls: `reprintdlg qadddlg${en ? " qedlg" : ""}`,
      extra: en ? [{ label: L("Remove from the queue"), value: "rm", danger: true }, ...(en.gone ? [] : [{ label: L("Download"), value: "dl" }])] : [],
      before: () => { const d = [...document.querySelectorAll(".qadddlg")].pop();
        const ps = d.querySelector('[data-qn="printer"]');      // no choice shown: the printer stays as it is
        vals = { ...(many ? { plates: [...on] } : { plate: st.plate }), ...(ps ? { printer: ps.value || null } : {}), copies: qtyOf(d) }; return !en || keep(); } });
  const dlg = [...document.querySelectorAll(".qadddlg")].pop(), body = dlg.querySelector("[data-qabody]"), shot = dlg.querySelector(".pshot");
  if (!en?.gone) renameHead(dlg, meta.sha, () => meta.name, (v) => { meta.name = v; });
  shot.insertAdjacentHTML("afterbegin", `<img data-shotimg alt="${esc(name)}">`);
  { const im = shot.querySelector("[data-shotimg]"); im.onerror = () => { im.hidden = true; }; im.onload = () => { im.hidden = false; }; }
  const sel = (label, html) => `<div class="drow rpsel"><dt>${label}</dt><dd>${html}</dd></div>`;
  let shown = "";
  const draw = () => {
    const sum = (k) => plates.reduce((a, x) => a + (on.has(x.plate) && x[k] || 0), 0);
    const plate = on.size > 1 ? { grams: Math.round(sum("grams") * 10) / 10, minutes: sum("minutes"), filaments: plates.filter((x) => on.has(x.plate)).flatMap((x) => x.filaments || []) } : plates.find((x) => x.plate === st.plate), printer = body.querySelector('[data-qn="printer"]')?.value ?? (o.printer || "");
    const cur = en && qAs(en, printer), xs = en && !en.gone ? qEditFils(cur, st, qtyOf(dlg)) : [];
    const other = queueDye(xs, st.prefer), im = shot.querySelector("[data-shotimg]"), key = JSON.stringify([st.plate, other]);
    if (key !== shown) {      // in the colors it prints with
      shown = key; if (other && recolClear(other)) im.dataset.recol = JSON.stringify(other); else im.removeAttribute("data-recol");
      im.src = plateImg(meta.sha, st.plate, true); bind3d(shot, st, `api/archive/${meta.sha}/toolpath?plate=${st.plate}`, other);
    }
    body.innerHTML = `<p class="sub rpline">${esc([String(meta.model || "").replace(/^Bambu Lab /, ""), nozLabel(meta.nozzles), arc?.prints ? Lp(arc.prints, "printed once", "printed {0} times") : "", arc?.last ? dateShort(arc.last) : ""].filter(Boolean).join(" · "))}</p>
      ${detTiles(detTile(L("Usage"), plate ? gkg(plate.grams) : "–", { foot: plate?.minutes ? esc(fmtMin(plate.minutes)) : "" }),
        costTile(arc, plate, (fe) => { const x = xs.find((y) => y.fe.id === fe.id); return x && qSpool(cur, x); }))}
      ${detList([
        pick.length > 1 ? sel(L("Printer"), `<select data-qn="printer" aria-label="${esc(L("Printer"))}"><option value="">${esc(L("Next free printer"))}</option>${pick.map((p) => `<option value="${esc(p.id)}"${p.id === printer ? " selected" : ""}>${esc(p.name)}</option>`).join("")}</select>`)
          : pick.length ? detRow(L("Printer"), esc(pick[0].name)) : "",
        en && plates.length > 1 ? detRow(L("Plate"), esc(L("Plate {0}", st.plate))) : "",
        en && canPlan(en) ? detRow(L("Start time"), esc(cur.start_at ? planWhen(cur.start_at) : L("When the printer is free")), { attr: "data-qtime", mark: "chev" }) : "",
      ])}
      ${en && !en.gone ? qEditRows(cur, st, xs) + qEditOpts(st, (meta.printers || []).find((p) => p.id === (cur.printer || cur.printer_now || pick[0]?.id))?.auto) : ""}
      ${many ? platePick(meta.sha, plates, on) : ""}
      ${!prs.length && same.length ? `<p class="sub dnote warnc">${esc(L("Sliced for a {0} mm nozzle", nozTxt))}. ${esc(L("None of your printers has this nozzle, neither on it nor in its hotend rack."))}</p>`
        : !prs.length && (queueData?.printers || []).length ? `<p class="sub dnote warnc">${esc(L("None of your printers is the model this file was sliced for ({0}).", String(meta.model || "").replace(/^Bambu Lab /, "")))}</p>` : ""}`;
  };
  const okBtn = dlg.querySelector("[data-dok]"), say = () => { if (many) okBtn.textContent = on.size > 1 ? L("Add {0} plates", on.size) : L("Add to queue"); };
  // redrawn: the button keeps the focus, the window its place
  const again = (sel) => { const box = dlg.querySelector(".reprint"), y = [dlg.scrollTop, box.scrollTop]; draw(); [dlg.scrollTop, box.scrollTop] = y; body.querySelector(sel)?.focus({ preventScroll: true }); };
  if (en) {
    body.onchange = (e) => { if (e.target.dataset.qopt) qOptSet(st, e.target); else if (e.target.dataset.qn === "printer") again('[data-qn="printer"]'); };
    dlg.addEventListener("click", (e) => { if (e.target.closest("[data-qstep]")) setTimeout(() => again("none")); });
    dlg.addEventListener("change", (e) => { if (e.target.dataset.qn === "copies") again("none"); });
  }
  body.onclick = async (e) => {
    const cur = en && qAs(en, body.querySelector('[data-qn="printer"]')?.value ?? (en.printer || "")), sb = en && e.target.closest("[data-qswap]"), id = sb?.dataset.qswap;
    if (sb) { const x = qEditFils(cur, st, qtyOf(dlg)).find((y) => String(y.fe.id) === id), v = x && await qPickFil(cur, x, st.prefer[id]); if (v == null || !dlg.isConnected) return; if (v) st.prefer[id] = v; else delete st.prefer[id]; return again(`[data-qswap="${id}"]`); }
    if (en && e.target.closest("[data-qtime]")) {      // saved by its own window; the printer goes with the time
      await planAsk(cur); const now = queueData?.entries.find((x) => x.id === en.id); if (!now || !dlg.isConnected) return;
      if (now.printer !== en.printer) { o.printer = now.printer || ""; body.innerHTML = ""; } Object.assign(en, { start_at: null }, now); return again("[data-qtime]");
    }
    const b = e.target.closest("[data-pl], [data-plall]"); if (!b) return;
    if (b.dataset.pl) { const n = +b.dataset.pl; if (!on.has(n)) { on.add(n); st.plate = n; } else if (on.size > 1) { on.delete(n); if (st.plate === n) st.plate = plates.find((x) => on.has(x.plate)).plate; } else return toast(L("At least one plate")); }
    else if (on.size === plates.length) { on.clear(); on.add(st.plate = plates[0].plate); } else plates.forEach((x) => on.add(x.plate));
    const at = b.dataset.pl ? `[data-pl="${b.dataset.pl}"]` : "[data-plall]", y = body.querySelector(".plpick").scrollTop;
    draw(); say(); body.querySelector(".plpick").scrollTop = y; body.querySelector(at).focus({ preventScroll: true });
  };
  draw(); say();
  const ok = await pr;
  st.v3d?.dispose();
  if (en && ok === "rm") return qSave(api(`api/queue/${en.id}`, { method: "DELETE" }), L("Removed from the queue"));
  if (en && ok === "dl") return downloadArchived(meta.sha);
  if (ok !== true || !vals) return;
  if (en) return true;
  await qSave(api("api/queue", { method: "POST", body: { sha: meta.sha, printer: null, ...vals, prefer: o.prefer || {}, opts: st.opts } }), on.size > 1 ? L("{0} plates added to the queue", on.size) : L("Added to the queue"));
  return true;
}
// one recorded print; a click opens the filaments it used with grams and cost (detail rows from stats.py)
// the plate picture from the print file (stats.save_thumb); without one an empty frame keeps the rows aligned
const printThumb = (p) => p.thumb ? `<img class="pthumb"${recolAttr(p.recolor)} src="api/prints/${p.id}/thumb?plate=${p.plate || 1}" loading="lazy" alt="">` : `<span class="pthumb none" aria-hidden="true"></span>`;
const skipTxt = (p) => Lp(p.skipped, "{0} object skipped", "{0} objects skipped");
const printLi = (p, withPrinter) => `<li data-print="${p.id}" class="prow" tabindex="0" aria-expanded="false">${printThumb(p)}<span class="grow">${esc(p.name || L("Print job"))}<span class="sub">${esc(dateShort(p.ts))}${withPrinter && p.printer ? " · " + esc(p.printer) : ""}${whyState(p) ? ` · ${whyState(p)}` : ""}${p.project ? ` · <span class="pprojtag">${esc(p.project)}</span>` : ""}</span></span>`
  + `<b${!p.grams ? ` title="${esc(L("No amounts were read from the print file"))}"` : ""}>${p.grams ? gkg(p.grams) : "–"}</b><span class="pcost">${p.cost != null ? money(p.cost) : "–"}</span>${CHEV}</li>`;   // the card has rename and remove
function bindPrintRows(box, list) {
  box.querySelectorAll("ul.prints li.prow").forEach((li) => (li.onclick = li.onkeydown = (e) => {
    if (e.target.closest("button")) return;
    if (e.type === "keydown" && e.key !== "Enter" && e.key !== " ") return;
    e.preventDefault();
    const p = (list || []).find((x) => x.id === +li.dataset.print); if (!p) return;
    openPrintSheet(p, list, li);
  }));
}
// the new print card: head with the printer, "Add amounts" / "Change amounts", usage and cost as tiles,
// project and the filaments as a list (tap = that spool); rename and remove in the "…" menu
const PRINTER_ICO = `<span class="dicon">${icoSvg("printer")}</span>`;
let printSheet = null;
// the picture of the printer that printed it (as in the printer card); prints without a name belong to the first printer
function printIcon(p) {
  const ps = printerData?.printers || [], pr = ps.find((x) => x.printer_name === p.printer) || (!p.printer || ps.length === 1 ? ps[0] : null);
  return pr ? `<span class="dicon dpic">${printerPic(pr)}</span>` : PRINTER_ICO;
}
// same: the other prints of its file (stats.history), when already loaded
function openPrintSheet(p, list, li, same = null) {
  closePrintSheet();
  // Escape in the amounts being entered does not lose them
  const win = winFrame("detsheet printsheet", "", { esc: () => { if (!document.activeElement?.closest(".ueditor")) win.close(); } }), { wrap } = win;
  const ps = printSheet = { p, list, li, same, el: wrap, win };
  win.then(() => { printSheet = null; setTimeout(syncCam, 0); ps.v3d?.dispose(); });
  wrap.onclick = (e) => { const b = e.target.closest("[data-ps]"); if (b && !b.disabled) printSheetAct(b); };
  wrap.onkeydown = (e) => { if (e.key === "Enter" && e.target.matches("[data-pproj]") || (e.key === "Enter" || e.key === " ") && e.target.matches('[data-ps="same"]')) { e.preventDefault(); printSheetAct(e.target); } };
  if (p.archive && !same) api(`api/prints/list?sha=${p.archive}&limit=500`).then((d) => { if (printSheet === ps) { ps.same = d; drawSamePrints(); } }).catch(() => {});
  drawPrintSheet(); syncCam();
}
function closePrintSheet() { printSheet?.win.close(); }
function drawPrintSheet() {
  const ps = printSheet; if (!ps) return;
  const p = ps.p, rows = (p.detail || []).filter((x) => x.grams > 0);
  const more = [`<button data-ps="rename">${L("Rename")}</button>`, p.archive ? `<button data-ps="download">${L("Download print file")}</button><button class="danger" data-ps="rmfile">${L("Remove print file")}</button>` : "",
    `<button class="danger" data-ps="delete">${L("Remove print")}</button>`].filter(Boolean);
  const main = [`<button class="${rows.length || p.archive ? "" : "primary"}" data-ps="usage">${rows.length ? L("Change amounts") : L("Add amounts")}</button>`,
    p.archive ? `<button data-ps="queue">${L("Add to queue")}</button>` : "", p.archive ? `<button class="primary" data-ps="again">${L("Print again")}</button>` : ""];
  const fil = rows.map((x) => detRow(`${x.line ? sw(x) : sw("transparent", "none")}<span>${x.line ? `${esc(x.line)} ${esc(cname(x))}` : esc(L("Unknown spool"))}${x.slot ? `<span class="sub">${esc(tr(x.slot))}</span>` : ""}</span>`,
    `${gkg(x.grams)}<span class="sub">${x.cost != null ? money(x.cost) : esc(L("no price"))}</span>`, x.spool_id && x.line ? { mark: "chev", attr: `data-ps="spool" data-id="${x.spool_id}" title="${esc(L("Show in storage"))}"` } : {}));
  ps.win.box.setAttribute("aria-label", p.name || L("Print job"));
  ps.win.box.innerHTML = `${WINX()}
    ${detHead(printIcon(p), esc(p.name || L("Print job")), [p.printer, dateTimeShort(p.ts)].filter(Boolean).map(esc).join(" · ") + (whyBad(p) ? ` · <span class="badc">${esc(L("not successful"))}</span>` : !p.reason && p.skipped ? ` · <span class="warnc">${esc(skipTxt(p))}</span>` : ""))}
    ${detMain(main, more)}
    <div class="psbody">${p.archive ? shot3d(p.name || L("Print job"), p.thumb ? `api/prints/${p.id}/thumb?big=1&plate=${p.plate || 1}` : `api/archive/${p.archive}/thumb?plate=${p.plate || 0}&big=1`, p.recolor)
      : p.thumb ? `<div class="pshot"><img${recolAttr(p.recolor)} src="api/prints/${p.id}/thumb?big=1&plate=${p.plate || 1}" alt="${esc(p.name || L("Print job"))}"></div>` : ""}
    <div class="psinfo"><div class="psedit"></div>
    ${detTiles(detTile(L("Usage"), p.grams ? gkg(p.grams) : "–"),
      detTile(L("Costs"), p.cost != null && p.grams ? money(p.cost) : "–", priceable(p) ? { foot: priceFoot(p), mark: "chev", attr: 'data-ps="price"', cls: "costtile" } : p.cost == null && p.grams ? rows.some((x) => x.cost == null && x.spool_id && x.line) ? { foot: esc(L("Enter price")), mark: "chev", attr: 'data-ps="noprice"' } : { foot: esc(L("no price")) } : {}), p.kwh != null ? detTile(L("Electricity"), p.power_cost != null ? money(p.power_cost) : fmtKwh(p.kwh), { foot: p.power_cost != null ? esc(fmtKwh(p.kwh)) + (SET().kwh_entity && p.kwh > 0 ? ` · <span class="nobr">Ø ${esc(fmtKwhPrice(+(p.power_cost / p.kwh).toFixed(3)))}</span>` : "") : "" }) : "")}
    ${detList([
      p.cost != null && p.grams && p.power_cost != null ? detRow(L("Filament and electricity"), `<b>${esc(money(p.cost + p.power_cost))}</b>`) : "",
      detRow(L("Status"), (p.state === "failed" && p.reached ? `<span class="sub whyat">${esc(L("at {0} %", Math.round(p.reached)))}</span>` : "") + (whyBad(p) ? `<span class="badge bad">${esc(p.reason ? whyName(p.reason) : L("Cancelled · add a reason"))}</span>`
        : p.reason ? `<span class="badge">${esc(whyName(p.reason))}</span>` : whyNil(p) ? `<span class="badge">${esc(L("Cancelled"))}</span>` : p.skipped ? `<span class="badge warn">${esc(L("Finished") + " · " + skipTxt(p))}</span>` : `<span class="badge ok">${L("Finished")}</span>`), { mark: "chev", attr: `data-ps="why" title="${esc(L("Choose the reason"))}"` }),
      p.reason && whyTip(p) ? `<div class="drow tiprow"><dd>${esc([whyNote(p), whyTip(p)].filter(Boolean).join(". "))}</dd></div>` : "",
      p.archive && p.cut?.length ? detRow(L("Skipped"), "&nbsp;", { cls: "pskip" }) : "",
      `<div class="drow pprojrow"><dt>${L("Project")}</dt><dd><input data-pproj value="${esc(p.project || "")}" placeholder="${esc(L("e.g. Gift for Sam"))}" maxlength="80" autocomplete="off" aria-label="${esc(L("Project"))}"><button class="small" data-ps="project">${L("Save")}</button></dd></div>`,
      p.mark ? markRow(p.mark, p) : "",
    ])}
    ${rows.length ? `${p.skipped && p.note !== "hand" ? `<p class="sub dnote">${L("Objects were skipped: the amounts of the print file are too high. Weigh the print or correct the amounts.")}</p>` : ""}${p.note === "hand" ? `<p class="sub dnote">${p.state === "failed" ? L("The print was not successful: the amounts were entered by hand, e.g. the weighed leftovers.") : L("Amounts entered by hand.")}</p>` : p.note === "copy" ? `<p class="sub dnote">${L("The print file could not be read: amounts taken from an earlier print of the same file.")}</p>` : ""}${detList(fil)}`
      : `<p class="sub dnote">${esc(p.grams ? L("The amount is not split among the spools.") : L("No amounts were read from the print file, so usage and cost are unknown."))}</p>`}</div><div class="pssame"></div></div>`;
  drawSamePrints(); projPick(ps.el.querySelector("[data-pproj]"));
  skippedParts(ps);
  if (p.archive) bind3d(ps.el.querySelector(".pshot"), ps, `api/archive/${p.archive}/toolpath?plate=${p.plate || 0}`, p.recolor);
  printLapse(ps);
}
// which objects were skipped: their names, and where they were on the plate
async function skippedParts(ps) {
  const p = ps.p, row = ps.el.querySelector(".pskip"); if (!row) return;
  const d = p.parts ||= await api(`api/prints/${p.id}/skipped`).catch(() => null);
  if (!row.isConnected) return;      // drawn again or closed meanwhile
  if (!d?.names.length) return row.remove();
  row.querySelector("dd").innerHTML = `<span>${esc(d.names.map((n, i) => n || L("Object {0}", d.cut[i])).join(", "))}</span>${d.pick ? `<span class="skipmap"><canvas role="img" aria-label="${esc(L("Build plate from above"))}"></canvas></span>` : ""}`;
  const cv = row.querySelector("canvas"); if (cv) platePic(cv, `api/prints/${p.id}/skipped/pick`, (id) => d.cut.includes(id) ? ["warn", 255] : ["ink", 70], true);
}
// below: every print of the same file, when there is more than this one; a tap shows that one here
function drawSamePrints() {
  const ps = printSheet, box = ps?.el.querySelector(".pssame"); if (!box) return;
  if (ps.p.archive && ps.same?.design && !ps.el.querySelector("[data-design]")) ps.el.querySelector(".markrow")?.insertAdjacentHTML("afterend", designRows(ps.same.design));
  const all = ps.p.archive ? (ps.same?.prints || []).map((x) => x.id === ps.p.id ? ps.p : x) : [];
  if (all.length < 2) { box.innerHTML = ""; return; }
  const some = ps.sameAll ? all : all.slice(0, 6), plates = new Set(all.map((x) => x.plate || 0)).size > 1;
  box.innerHTML = `<h4>${esc(L("All prints of this file ({0})", all.length))}</h4><ul class="shop prints">${some.map((x) => `<li class="prow${x === ps.p ? " cur" : ""}" data-ps="same" data-id="${x.id}" tabindex="0" role="button"${x === ps.p ? ` aria-current="true"` : ""}>${printThumb(x)}<span class="grow"><span class="prnname">${esc(dateTimeShort(x.ts))}</span><span class="sub">${[
    esc(x.printer || ""), plates && x.plate ? esc(L("Plate {0}", x.plate)) : "", prnState(x), x.project ? `<span class="pprojtag">${esc(x.project)}</span>` : ""].filter(Boolean).join(" · ")}</span>${prnDots(x)}</span>${prnSums(x)}</li>`).join("")}</ul>
    ${some.length < all.length ? `<div class="actions"><button class="small" data-ps="sameall">${esc(L("Show all ({0})", all.length))}</button></div>` : ""}`;
}
// after a change: the print as stored now (amounts, cost), and the row in the list behind the card
async function reloadPrint() {
  const ps = printSheet; if (!ps) return;
  const p = ps.p; let fresh; try { fresh = (await api(`api/prints/list?id=${p.id}`)).prints[0]; } catch (e) {}
  if (fresh) Object.assign(p, fresh);
  if (printSheet !== ps || ps.p !== p) return;      // another print was opened meanwhile
  const b = ps.li?.querySelector(":scope > b"), c = ps.li?.querySelector(":scope > .pcost");
  if (b) b.textContent = ps.p.grams ? gkg(ps.p.grams) : "–";
  if (c) c.textContent = ps.p.cost != null ? money(ps.p.cost) : "–";
  redrawPrintSheet();
}
function redrawPrintSheet() {      // a project name typed and not saved yet stays
  const q = () => printSheet?.el.querySelector("[data-pproj]"), typed = q()?.value; drawPrintSheet();
  if (q() && typed != null) q().value = typed;
}
async function printSheetAct(b) {
  const ps = printSheet; if (!ps) return;
  const p = ps.p, a = b.dataset.ps || (b.matches("[data-pproj]") ? "project" : "");
  if (a === "again") return printAgain(p.archive, { printer: p.printer, plate: p.plate });
  if (a === "download") return downloadArchived(p.archive);
  if (a === "rmfile") return removeArchived(p.archive, p.name || L("Print job"));
  if (a === "sameall") { ps.sameAll = true; return drawSamePrints(); }
  if (a === "same") {
    const x = ps.same?.prints.find((y) => y.id === +b.dataset.id); if (!x || x.id === p.id) return;
    ps.p = x; ps.list = null; ps.li = null; drawPrintSheet();
    ps.win.box.scrollTo({ top: 0, behavior: "smooth" }); ps.win.box.focus({ preventScroll: true }); return;
  }
  if (a === "queue") { let m; try { m = await api(`api/archive/${p.archive}/plan`); } catch (e) { return toast(tr(e.message)); } return queueAdd({ ...m, sha: p.archive }, { plate: p.plate }); }
  if (a === "why") return whyPick(p);
  if (a === "price") return void openPrice({ ...p, pic: p.archive ? plateImg(p.archive, p.plate || 1) : p.thumb ? `api/prints/${p.id}/thumb?plate=${p.plate || 1}` : "", license: printSheet?.same?.design?.license,
    done: (v) => { p.price = v; const f = printSheet?.p.id === p.id && printSheet.el.querySelector('[data-ps="price"] .dfoot'); if (f) f.innerHTML = priceFoot(p); } });
  if (a === "noprice") { if (await askPrice(p)) { await reloadPrint(); printsChanged(); } return; }
  if (a === "usage") {
    // while the editor is open its own Save is the only one: the big button and "…" would hide it
    const top = ps.el.querySelector(".dmain"); top.hidden = true; ps.win.box.focus({ preventScroll: true });      // not on a hidden button
    return usageEditor(ps.el.querySelector(".psedit"), p, ps.list, async () => { await reloadPrint(); printsChanged(); }, () => { top.hidden = false; top.querySelector("[data-ps=usage]")?.focus({ preventScroll: true }); });
  }
  if (a === "rename") {
    if (!await savePrintName(p)) return;
    const t = ps.li?.querySelector(".grow"); if (t?.firstChild) t.firstChild.textContent = p.name || L("Print job");
    printsChanged(); redrawPrintSheet();
    return;
  }
  if (a === "delete") {
    if (!await removePrint(p)) return;
    ps.li?.remove(); const i = ps.list?.indexOf(p); if (i >= 0) ps.list.splice(i, 1);
    closePrintSheet(); printsChanged();
    return;
  }
  if (a === "project") {
    const inp = ps.el.querySelector("[data-pproj]"), v = inp.value.trim();
    try { await api(`api/prints/${p.id}`, { method: "PATCH", body: { project: v } }); } catch (err) { toast(tr(err.message)); return; }
    p.project = v || null; toast(L("Saved")); printsChanged(); drawSamePrints();
    return;
  }
  if (a === "spool") {
    let sp; try { sp = await api(`api/spools/${+b.dataset.id}`); } catch (err) { toast(tr(err.message)); return; }
    closeWins(); showView("storage"); showSpool(sp);
  }
}
// F12: a print whose file could not be read gets its amounts by hand, or from the exported .gcode.3mf
function usageEditor(det, p, list, done, cancelled) {
  // a spool of this print that is used up by now is not in the overview any more: it stays in the choice
  const have = allSpools(), gone = new Map((p.detail || []).filter((d) => d.spool_id && d.line && !have.some((s) => s.id === d.spool_id)).map((d) => [d.spool_id, { ...d, id: d.spool_id }]));
  const spools = [...have.filter((s) => s.status !== "empty" || (p.detail || []).some((d) => d.spool_id === s.id)), ...gone.values()]
    .sort((a, b) => (b.ams_slot ? 1 : 0) - (a.ams_slot ? 1 : 0) || title(a).localeCompare(title(b)));
  let empty = [];      // used up by now, but it may have printed this
  const optOf = (s, sel) => `<option value="${s.id}"${s.id === sel ? " selected" : ""}>${esc(title(s))}${s.ams_slot ? " · " + esc(amsWhere(s)) : s.slot_id && s.status !== "empty" ? " · " + esc(s.slot_id) : ""}</option>`;
  const emptyOpts = (sel) => (empty.length ? `<optgroup label="${esc(L("Used up"))}">${empty.map((s) => optOf(s, sel)).join("")}</optgroup>` : "");
  const opt = (sel, was) => `<option value="">${esc(was || L("Choose spool …"))}</option>` + spools.map((s) => optOf(s, sel)).join("") + emptyOpts(sel);
  const dot = (sid, was) => sw(spools.find((s) => s.id === +sid) || empty.find((s) => s.id === +sid) || was || null);
  // was: the filament of a spool deleted since, its color and price stay with the print
  const row = (sid, g, was) => `<div class="urow"${was ? " data-was" : ""}>${dot(sid, was)}<select aria-label="${esc(L("Spool"))}">${opt(sid, was && title(was))}</select><input type="text" inputmode="decimal" autocomplete="off" value="${g == null ? "" : String(inW(Math.round(g * 10) / 10)).replace(".", DEC())}"${g == null ? "" : ` data-g="${g}"`} placeholder="0" aria-label="${esc(L("Weight"))}"><span>${WSYM()}</span><button class="small" data-urm aria-label="${esc(L("Remove"))}">×</button></div>`;
  // no number field: a browser that is not in the language of the app drops the comma of "12,5" there, and 125 g were saved
  const gramsOf = (i) => i.dataset.g && i.value === i.defaultValue ? +i.dataset.g : outW(plainNum(i.value)) || 0;
  const start = (p.detail || []).filter((d) => d.grams > 0);
  const box = document.createElement("div"); box.className = "ueditor";
  box.innerHTML = `<p class="sub">${p.skipped && p.state !== "failed" ? L("Objects were skipped, so the amounts of the print file are too high. Weigh the print including the purge waste and enter the weight per spool so the usage is correct.")
    : p.state === "failed" ? L("The print was not finished. Weigh what was printed including the purge waste and enter the weight per spool so the usage is correct. The estimate comes from the progress.")
    : L("Enter the weight Bambu Studio shows after slicing, or load the .gcode.3mf.")}</p>
    <div class="ucard"><div class="urows">${(start.length ? start : [{}]).map((d) => row(d.spool_id, d.grams, !d.spool_id && d.line ? d : null)).join("")}</div>
    <button type="button" class="uline" data-uadd>${L("Add filament")}</button><label class="uline">${L("From .gcode.3mf")}<input type="file" accept=".3mf" hidden data-ufile></label></div>
    <div class="row uend"><button data-ucancel>${L("Cancel")}</button><button class="primary" data-usave>${L("Save")}</button></div>`;
  det.querySelector(".ueditor")?.remove(); det.appendChild(box);
  const rowsEl = box.querySelector(".urows");
  api("api/usedup").then((l) => { empty = l.filter((s) => !spools.some((x) => x.id === s.id)).slice(0, 200); rowsEl.querySelectorAll("select").forEach((s) => s.insertAdjacentHTML("beforeend", emptyOpts())); }).catch(() => {});
  rowsEl.onchange = (e) => { if (e.target.matches("select")) e.target.previousElementSibling.outerHTML = dot(e.target.value); };
  box.onclick = async (e) => {
    if (e.target.closest("[data-urm]")) { e.target.closest(".urow").remove(); if (!rowsEl.children.length) rowsEl.insertAdjacentHTML("beforeend", row()); }
    if (e.target.closest("[data-uadd]")) rowsEl.insertAdjacentHTML("beforeend", row());
    if (e.target.closest("[data-ucancel]")) { box.remove(); cancelled?.(); }
    if (e.target.closest("[data-usave]")) {
      // "-5" or "1e" is a slip of the finger, not "no filament": saved, it would take the amounts of the print away without a word
      const bad = [...rowsEl.querySelectorAll("input")].find((i) => i.value.trim() && !(+plainNum(i.value) >= 0));
      if (bad) { toast(L("Please enter a number")); return bad.focus(); }
      const rows = [...rowsEl.querySelectorAll(".urow")].map((r) => ({ spool_id: r.querySelector("select").value || null, grams: gramsOf(r.querySelector("input")), was: "was" in r.dataset })).filter((r) => r.grams > 0);
      if (rows.some((r) => !r.spool_id && !r.was) && !await askConfirm(L("Some amounts have no spool: they count for the grams, but without a price."))) return;
      try { await api(`api/prints/${p.id}/usage`, { method: "PUT", body: { rows } }); } catch (err) { toast(tr(err.message)); return; }
      toast(L("Saved")); if (done) { box.remove(); return done(); }
      if (list) box.remove(); loadStatsView();
    }
  };
  box.querySelector("[data-ufile]").onchange = async (e) => {
    const f = e.target.files[0]; e.target.value = ""; if (!f) return;
    let data;
    toast(L("Analyzing {0} …", f.name));
    try { data = await analyze3mf(f); } catch (err) { toast(err.message); return; }
    if (!products) await loadProducts().catch(() => {});
    const used = (data.filaments || []).filter((x) => x.used && (x.exact_g || x.est_g) > 0);
    if (!used.length) { toast(L("No filament amounts in this file.")); return; }
    if (!data.sliced) toast(L("This file is not sliced: the amounts are an estimate."));
    const part = p.state === "failed" && p.reached != null ? Math.max(0, Math.min(100, p.reached)) / 100 : 1;       // only so far did it get
    rowsEl.innerHTML = used.map((x) => {
      const m = tmfMatch(x), sp = m.own.find((s) => s.ams_slot) || m.own[0];
      return row(sp?.id, Math.round((x.exact_g || x.est_g) * part * 10) / 10);
    }).join("");
  };
}
// rename a recorded print: the job name from the printer does not always fit
// asks for the new name and stores it; true if it changed
async function savePrintName(p) {
  const name = await ask(L("New name for this print:"), { title: L("Rename print"), ok: L("Save"), input: { value: p.name || "", placeholder: L("Print job") } });
  if (name == null || name.trim() === (p.name || "")) return false;
  try { await api(`api/prints/${p.id}`, { method: "PATCH", body: { name: name.trim() } }); } catch (e) { toast(tr(e.message)); return false; }
  p.name = name.trim(); return true;
}
// remove a single recorded print from the statistics (a wrong value, a test print ...)
// asks first, then removes the print from the statistics; true if it is gone
async function removePrint(p) {
  if (!await askConfirm(L("Remove “{0}” ({1}, {2}) from the statistics? Usage and cost of this print no longer count. Your spools stay as they are.",
    p.name || L("Print job"), dateShort(p.ts), gkg(p.grams)), { ok: L("Delete"), danger: true, title: L("Remove print") })) return false;
  try { await api(`api/prints/${p.id}`, { method: "DELETE" }); } catch (e) { toast(e.message); return false; }
  const list = printSheet?.list, at = list ? list.indexOf(p) : -1;
  toast(L("Print removed from the statistics"), { label: L("Undo"), run: async () => {
    try { await api(`api/prints/${p.id}/restore`, { method: "POST" }); } catch (e) { toast(tr(e.message)); return; }
    if (at >= 0) list.splice(at, 0, p);
    printsChanged();
  } });
  return true;
}
// prints removed in the last 30 days, each with "Restore" (for when the "Undo" note was missed)
async function printTrash() {
  let list; try { list = await api("api/prints/trash"); } catch (e) { toast(tr(e.message)); return; }
  const rows = () => list.map((p) => `<li><span class="grow">${esc(p.name || L("Print job"))}<span class="sub">${esc(dateShort(p.ts))}${p.printer ? " · " + esc(p.printer) : ""} · ${esc(L("deleted {0}", dateShort(p.deleted)))}</span></span>`
    + `<b>${p.grams ? gkg(p.grams) : "–"}</b><button type="button" data-prestore="${p.id}">${esc(L("Restore"))}</button></li>`).join("");
  const { wrap, close } = winFrame("monthdlg ptrashdlg", `<h3>${esc(L("Deleted prints"))}</h3><p class="sub">${esc(L("Deleted prints stay here for 30 days."))}</p>
    <ul class="shop prints">${rows()}</ul><div class="actions"><span class="grow"></span><button class="primary" data-ox>${esc(L("Close"))}</button></div>`);
  wrap.onclick = async (e) => {
    const b = e.target.closest("[data-prestore]"); if (!b) return;
    b.disabled = true;
    try { await api(`api/prints/${b.dataset.prestore}/restore`, { method: "POST" }); } catch (err) { b.disabled = false; toast(tr(err.message)); return; }
    list = list.filter((p) => p.id !== +b.dataset.prestore); toast(L("Print restored")); printsChanged();
    if (!list.length) return close();
    wrap.querySelector("ul.prints").innerHTML = rows();
  };
}
// all prints of one month (tap on a bar); a tap on one opens its card (rename, remove)
async function monthPrints(month) {
  let list; try { list = await api(`api/prints?month=${month}${rangeQuery().replace("?", "&")}${printerQ()}`); } catch (e) { toast(e.message); return; }
  const d = new Date(+month.slice(0, 4), +month.slice(5) - 1, 1);
  const rows = () => list.map((p) => printLi(p)).join("")
    || `<li class="sub">${esc(L("No prints recorded"))}</li>`;
  const { wrap } = winFrame("monthdlg", `<h3>${esc(d.toLocaleDateString(LOCALE, { month: "long", year: "numeric" }))}</h3>
    <ul class="shop prints">${rows()}</ul><div class="actions"><span class="grow"></span><button class="primary" data-ox>${esc(L("Close"))}</button></div>`);
  const bind = () => bindPrintRows(wrap, list);
  wrap.redraw = () => { wrap.querySelector("ul.prints").innerHTML = rows(); bind(); };   // a removed print came back (Undo)
  bind();
}
