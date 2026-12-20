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
// "Add to queue": plate, printer (or the next free fitting one) and how many copies
// o.entry: an entry of the queue to change (copies, printer) or take out, in the same card
async function queueAdd(meta, o = {}) {
  if (!queueData) await loadQueue();
  const en = o.entry, done = en?.done || 0;     // an entry: the copies still to print are shown and changed
  const same = (queueData?.printers || []).filter((p) => qFits(meta.model, p.model)), prs = same.filter((p) => qNoz(meta.nozzles, p.nozzles));
  const plates = meta.plates || [], nozTxt = [...new Set((meta.nozzles || []).filter(Boolean).map((n) => String(n).replace(".", DEC())))].join(" / ");
  const st = { plate: plates.some((x) => x.plate === o.plate) ? o.plate : plates[0]?.plate };
  const name = fileStem(meta.name), arc = (arcData?.files || []).find((x) => x.sha === meta.sha);
  let vals = null;
  // as the print file card of the history: the picture (or 3D) big on the left, the info and the copies on the right
  const pr = ask(`<div class="reprint">${shot3d(name, "")}<div class="rpinfo"><div data-qabody></div>${qtyStep(Math.max(1, Math.min(99 - done, (o.copies || 1) - done)), Math.max(1, 99 - done))}
      <p class="sub dnote qanote">${L("When a printer is free, PixxelSpool lets you know and you confirm the start.")}</p></div></div>`,
    { block: true, title: name, ok: en ? L("Save") : L("Add to queue"), cls: "reprintdlg qadddlg",
      extra: en ? [{ label: L("Remove from the queue"), value: "rm", danger: true }, ...(en.gone ? [] : [{ label: L("Download"), value: "dl" }])] : [],
      before: () => { const d = [...document.querySelectorAll(".qadddlg")].pop();
        const ps = d.querySelector('[data-qn="printer"]');      // no choice shown: the printer stays as it is
        vals = { plate: st.plate, ...(ps ? { printer: ps.value || null } : {}), copies: qtyOf(d) }; return true; } });
  const dlg = [...document.querySelectorAll(".qadddlg")].pop(), body = dlg.querySelector("[data-qabody]"), shot = dlg.querySelector(".pshot");
  if (!en?.gone) renameHead(dlg, meta.sha, () => meta.name, (v) => { meta.name = v; });
  shot.insertAdjacentHTML("afterbegin", `<img data-shotimg alt="${esc(name)}">`);
  { const im = shot.querySelector("[data-shotimg]"); im.onerror = () => { im.hidden = true; }; im.onload = () => { im.hidden = false; }; }
  const sel = (label, html) => `<div class="drow rpsel"><dt>${label}</dt><dd>${html}</dd></div>`;
  const draw = () => {
    const plate = plates.find((x) => x.plate === st.plate), printer = body.querySelector('[data-qn="printer"]')?.value ?? (o.printer || "");
    shot.querySelector("[data-shotimg]").src = `api/archive/${meta.sha}/thumb?plate=${st.plate}&big=1`;
    bind3d(shot, st, `api/archive/${meta.sha}/toolpath?plate=${st.plate}`);
    body.innerHTML = `<p class="sub rpline">${esc([String(meta.model || "").replace(/^Bambu Lab /, ""), nozLabel(meta.nozzles), arc?.prints ? Lp(arc.prints, "printed once", "printed {0} times") : "", arc?.last ? dateShort(arc.last) : ""].filter(Boolean).join(" · "))}</p>
      ${detTiles(detTile(L("Usage"), plate ? gkg(plate.grams) : "–", { foot: plate?.minutes ? esc(fmtMin(plate.minutes)) : "" }),
        costTile(arc, plate))}
      ${detList([
        prs.length > 1 ? sel(L("Printer"), `<select data-qn="printer" aria-label="${esc(L("Printer"))}"><option value="">${esc(L("Next free printer"))}</option>${prs.map((p) => `<option value="${esc(p.id)}"${p.id === printer ? " selected" : ""}>${esc(p.name)}</option>`).join("")}</select>`)
          : prs.length ? detRow(L("Printer"), esc(prs[0].name)) : "",
        en && plates.length > 1 ? detRow(L("Plate"), esc(L("Plate {0}", st.plate))) : plates.length > 1 ? sel(L("Plate"), `<select data-qn="plate" aria-label="${esc(L("Plate"))}">${plates.map((x) => `<option value="${x.plate}"${x.plate === st.plate ? " selected" : ""}>${esc(L("Plate {0}", x.plate))} · ${esc(gkg(x.grams))}</option>`).join("")}</select>`) : "",
      ])}
      ${!prs.length && same.length ? `<p class="sub dnote warnc">${esc(L("Sliced for a {0} mm nozzle", nozTxt))}: ${esc(L("none of your printers has this nozzle, neither on it nor in its hotend rack."))}</p>`
        : !prs.length && (queueData?.printers || []).length ? `<p class="sub dnote warnc">${esc(L("None of your printers is the model this file was sliced for ({0}).", String(meta.model || "").replace(/^Bambu Lab /, "")))}</p>` : ""}`;
  };
  body.onchange = (e) => { if (e.target.dataset.qn === "plate") { st.plate = +e.target.value; draw(); } };
  draw();
  const ok = await pr;
  st.v3d?.dispose();
  if (en && ok === "rm") return qSave(api(`api/queue/${en.id}`, { method: "DELETE" }), L("Removed from the queue"));
  if (en && ok === "dl") return downloadArchived(meta.sha);
  if (ok !== true || !vals) return;
  // the server counts all copies of the entry, the printed ones included
  if (en) return qSave(api(`api/queue/${en.id}`, { method: "PATCH", body: { ...("printer" in vals ? { printer: vals.printer } : {}), copies: done + vals.copies } }), L("Saved"));
  await qSave(api("api/queue", { method: "POST", body: { sha: meta.sha, printer: null, ...vals, prefer: o.prefer || {} } }), L("Added to the queue"));
  return true;
}
// one recorded print; a click opens the filaments it used with grams and cost (detail rows from stats.py)
// the plate picture from the print file (stats.save_thumb); without one an empty frame keeps the rows aligned
const printThumb = (p) => p.thumb ? `<img class="pthumb"${recolAttr(p.recolor)} src="api/prints/${p.id}/thumb?plate=${p.plate || 1}" loading="lazy" alt="">` : `<span class="pthumb none" aria-hidden="true"></span>`;
const skipTxt = (p) => Lp(p.skipped, "{0} object skipped", "{0} objects skipped");
const printLi = (p, withPrinter) => `<li data-print="${p.id}" class="prow" tabindex="0" aria-expanded="false">${printThumb(p)}<span class="grow">${esc(p.name || L("Print job"))}<span class="sub">${esc(dateShort(p.ts))}${withPrinter && p.printer ? " · " + esc(p.printer) : ""}${p.state === "failed" ? ` · <span class="badc">${esc(L("not successful"))}</span>` : p.skipped ? ` · <span class="warnc">${esc(skipTxt(p))}</span>` : ""}${p.project ? ` · <span class="pprojtag">${esc(p.project)}</span>` : ""}</span></span>`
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
const PRINTER_ICO = `<span class="dicon"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="3.5" width="17" height="17" rx="2.5"/><path d="M7 8h10M9 8v4h6V8M7 17h10"/></svg></span>`;
let printSheet = null;
// the picture of the printer that printed it (as in the printer card); prints without a name belong to the first printer
function printIcon(p) {
  const ps = printerData?.printers || [], pr = ps.find((x) => x.printer_name === p.printer) || (!p.printer || ps.length === 1 ? ps[0] : null);
  return pr ? `<span class="dicon dpic">${printerPic(pr)}</span>` : PRINTER_ICO;
}
// same: the other prints of its file (stats.history), when already loaded
function openPrintSheet(p, list, li, same = null) {
  closePrintSheet();
  const wrap = document.createElement("div"); wrap.className = "dlgwrap";
  wrap.innerHTML = `<div class="dlg detsheet printsheet" role="dialog" aria-modal="true"></div>`;
  document.body.append(wrap);
  const ps = printSheet = { p, list, li, same, el: wrap, prev: document.activeElement };
  wrap.onclick = (e) => { if (e.target === wrap) return closePrintSheet(); const b = e.target.closest("[data-ps]"); if (b && !b.disabled) printSheetAct(b); };
  wrap.onkeydown = (e) => { if (e.key === "Enter" && e.target.matches("[data-pproj]") || (e.key === "Enter" || e.key === " ") && e.target.matches('[data-ps="same"]')) { e.preventDefault(); printSheetAct(e.target); } };
  if (p.archive && !same) api(`api/prints/list?sha=${p.archive}&limit=500`).then((d) => { if (printSheet === ps) { ps.same = d; drawSamePrints(); } }).catch(() => {});
  // Escape on the document: redrawing the sheet (rename, save) takes the focus out of it
  printSheet.key = (e) => { if (e.key === "Escape" && !e.target.closest?.(".ueditor") && [...document.querySelectorAll(".dlgwrap")].pop() === wrap) { e.preventDefault(); e.stopPropagation(); closePrintSheet(); } };
  document.addEventListener("keydown", printSheet.key, true);
  drawPrintSheet(); syncCam();
  requestAnimationFrame(() => wrap.classList.add("in"));
  wrap.querySelector(".sheetx")?.focus();
}
function closePrintSheet() {
  const ps = printSheet; if (!ps) return; printSheet = null; setTimeout(syncCam, 0);
  document.removeEventListener("keydown", ps.key, true);
  ps.v3d?.dispose();
  ps.el.classList.remove("in"); setTimeout(() => ps.el.remove(), 180);
  if (ps.prev?.isConnected) ps.prev.focus?.();
}
function drawPrintSheet() {
  const ps = printSheet; if (!ps) return;
  const p = ps.p, rows = (p.detail || []).filter((x) => x.grams > 0);
  const more = [`<button data-ps="rename">${L("Rename")}</button>`, p.archive ? `<button data-ps="download">${L("Download print file")}</button><button class="danger" data-ps="rmfile">${L("Remove print file")}</button>` : "",
    `<button class="danger" data-ps="delete">${L("Remove print")}</button>`].filter(Boolean);
  const main = [`<button class="${rows.length || p.archive ? "" : "primary"}" data-ps="usage">${rows.length ? L("Change amounts") : L("Add amounts")}</button>`,
    p.archive ? `<button data-ps="queue">${L("Add to queue")}</button>` : "", p.archive ? `<button class="primary" data-ps="again">${L("Print again")}</button>` : ""];
  const fil = rows.map((x) => detRow(`${x.line ? sw(x) : sw("transparent", "none")}<span>${x.line ? `${esc(x.line)} ${esc(cname(x))}` : esc(L("Unknown spool"))}${x.slot ? `<span class="sub">${esc(tr(x.slot))}</span>` : ""}</span>`,
    `${gkg(x.grams)}<span class="sub">${x.cost != null ? money(x.cost) : esc(L("no price"))}</span>`, x.spool_id && x.line ? { mark: "chev", attr: `data-ps="spool" data-id="${x.spool_id}" title="${esc(L("Show in storage"))}"` } : {}));
  ps.el.querySelector(".dlg").innerHTML = `<button class="sheetx" data-ps="close" aria-label="${esc(L("Close"))}">×</button>
    ${detHead(printIcon(p), esc(p.name || L("Print job")), [p.printer, dateTimeShort(p.ts)].filter(Boolean).map(esc).join(" · ") + (p.state === "failed" ? ` · <span class="badc">${esc(L("not successful"))}</span>` : p.skipped ? ` · <span class="warnc">${esc(skipTxt(p))}</span>` : ""))}
    ${detMain(main, more)}
    <div class="psbody">${p.archive ? shot3d(p.name || L("Print job"), p.thumb ? `api/prints/${p.id}/thumb?big=1&plate=${p.plate || 1}` : `api/archive/${p.archive}/thumb?plate=${p.plate || 0}&big=1`, p.recolor)
      : p.thumb ? `<div class="pshot"><img${recolAttr(p.recolor)} src="api/prints/${p.id}/thumb?big=1&plate=${p.plate || 1}" alt="${esc(p.name || L("Print job"))}"></div>` : ""}
    <div class="psinfo"><div class="psedit"></div>
    ${detTiles(detTile(L("Usage"), p.grams ? gkg(p.grams) : "–"),
      detTile(L("Costs"), p.cost != null && p.grams ? money(p.cost) : "–", { foot: p.cost == null && p.grams ? esc(L("no price")) : "" }), p.kwh != null ? detTile(L("Electricity"), p.power_cost != null ? money(p.power_cost) : fmtKwh(p.kwh), { foot: p.power_cost != null ? esc(fmtKwh(p.kwh)) : "" }) : "")}
    ${detList([
      detRow(L("Status"), p.state === "failed" ? `<span class="badge bad">${L("Not successful · cancelled")}</span>`
        : p.skipped ? `<span class="badge warn">${esc(L("Finished") + " · " + skipTxt(p))}</span>` : `<span class="badge ok">${L("Finished")}</span>`),
      `<div class="drow pprojrow"><dt>${L("Project")}</dt><dd><input data-pproj value="${esc(p.project || "")}" placeholder="${esc(L("e.g. Gift for Sam"))}" maxlength="80" autocomplete="off" aria-label="${esc(L("Project"))}"><button class="small" data-ps="project">${L("Save")}</button></dd></div>`,
    ])}
    ${rows.length ? `${p.skipped && p.note !== "hand" ? `<p class="sub dnote">${L("Objects were skipped: the amounts of the print file are too high. Weigh the print or correct the amounts.")}</p>` : ""}${p.note === "hand" ? `<p class="sub dnote">${p.state === "failed" ? L("The print was not successful: the amounts were entered by hand, e.g. the weighed leftovers.") : L("Amounts entered by hand.")}</p>` : p.note === "copy" ? `<p class="sub dnote">${L("The print file could not be read: amounts taken from an earlier print of the same file.")}</p>` : ""}${detList(fil)}`
      : `<p class="sub dnote">${esc(p.grams ? L("The amount is not split among the spools.") : L("No amounts were read from the print file, so usage and cost are unknown."))}</p>`}</div><div class="pssame"></div></div>`;
  drawSamePrints(); projPick(ps.el.querySelector("[data-pproj]"));
  if (p.archive) bind3d(ps.el.querySelector(".pshot"), ps, `api/archive/${p.archive}/toolpath?plate=${p.plate || 0}`, p.recolor);
  printLapse(ps);
}
// below: every print of the same file, when there is more than this one; a tap shows that one here
function drawSamePrints() {
  const ps = printSheet, box = ps?.el.querySelector(".pssame"); if (!box) return;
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
  try {
    const fresh = (await api(`api/prints/list?id=${ps.p.id}`)).prints[0];
    if (fresh) Object.assign(ps.p, fresh);
  } catch (e) {}
  const b = ps.li?.querySelector(":scope > b"), c = ps.li?.querySelector(":scope > .pcost");
  if (b) b.textContent = ps.p.grams ? gkg(ps.p.grams) : "–";
  if (c) c.textContent = ps.p.cost != null ? money(ps.p.cost) : "–";
  drawPrintSheet();
}
async function printSheetAct(b) {
  const ps = printSheet; if (!ps) return;
  const p = ps.p, a = b.dataset.ps || (b.matches("[data-pproj]") ? "project" : "");
  if (a === "close") return closePrintSheet();
  if (a === "again") return printAgain(p.archive, { printer: p.printer, plate: p.plate });
  if (a === "download") return downloadArchived(p.archive);
  if (a === "rmfile") return removeArchived(p.archive, p.name || L("Print job"));
  if (a === "sameall") { ps.sameAll = true; return drawSamePrints(); }
  if (a === "same") {
    const x = ps.same?.prints.find((y) => y.id === +b.dataset.id); if (!x || x.id === p.id) return;
    ps.p = x; ps.list = null; ps.li = null; drawPrintSheet();
    ps.el.querySelector(".dlg").scrollTo({ top: 0, behavior: "smooth" }); ps.el.querySelector(".sheetx")?.focus({ preventScroll: true }); return;
  }
  if (a === "queue") { let m; try { m = await api(`api/archive/${p.archive}/plan`); } catch (e) { return toast(tr(e.message)); } return queueAdd({ ...m, sha: p.archive }, { plate: p.plate }); }
  if (a === "usage") {
    // while the editor is open its own Save is the only one: the big button and "…" would hide it
    const top = ps.el.querySelector(".dmain"); top.hidden = true;
    return usageEditor(ps.el.querySelector(".psedit"), p, ps.list, async () => { await reloadPrint(); printsChanged(); }, () => { top.hidden = false; });
  }
  if (a === "rename") {
    if (!await savePrintName(p)) return;
    const t = ps.li?.querySelector(".grow"); if (t?.firstChild) t.firstChild.textContent = p.name || L("Print job");
    const typed = ps.el.querySelector("[data-pproj]")?.value;
    printsChanged(); drawPrintSheet();
    const inp = ps.el.querySelector("[data-pproj]"); if (inp && typed != null) inp.value = typed;      // a project name not saved yet stays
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
    closePrintSheet(); document.querySelectorAll(".dlgwrap").forEach((w) => w.remove());
    showView("storage"); showSpool(sp);
  }
}
// F12: a print whose file could not be read gets its amounts by hand, or from the exported .gcode.3mf
function usageEditor(det, p, list, done, cancelled) {
  // a spool of this print that is used up by now is not in the overview any more: it stays in the choice
  const have = allSpools(), gone = new Map((p.detail || []).filter((d) => d.spool_id && d.line && !have.some((s) => s.id === d.spool_id)).map((d) => [d.spool_id, { ...d, id: d.spool_id }]));
  const spools = [...have.filter((s) => s.status !== "empty" || (p.detail || []).some((d) => d.spool_id === s.id)), ...gone.values()]
    .sort((a, b) => (b.ams_slot ? 1 : 0) - (a.ams_slot ? 1 : 0) || title(a).localeCompare(title(b)));
  const opt = (sel) => `<option value="">${esc(L("Choose spool …"))}</option>` + spools.map((s) => `<option value="${s.id}"${s.id === sel ? " selected" : ""}>${esc(title(s))}${s.ams_slot ? " · " + esc(amsWhere(s)) : s.slot_id ? " · " + esc(s.slot_id) : ""}</option>`).join("");
  const row = (sid, g) => `<div class="urow"><select>${opt(sid)}</select><input type="number" min="0" step="0.1" inputmode="decimal" value="${g == null ? "" : inW(Math.round(g * 10) / 10)}"${g == null ? "" : ` data-g="${g}"`} placeholder="${WSYM()}" aria-label="${esc(L("Grams"))}"><span>${WSYM()}</span><button class="small" data-urm aria-label="${esc(L("Remove"))}">×</button></div>`;
  const gramsOf = (i) => i.dataset.g && i.value === i.defaultValue ? +i.dataset.g : outW(i.value) || 0;     // not touched: not rounded (ounces)
  const start = (p.detail || []).filter((d) => d.grams > 0);
  const box = document.createElement("div"); box.className = "ueditor";
  box.innerHTML = `<p class="sub">${p.skipped && p.state !== "failed" ? L("Objects were skipped, so the amounts of the print file are too high. Weigh the print including the purge waste and enter the grams per spool so the usage is correct.")
    : p.state === "failed" ? L("The print was not finished. Weigh what was printed including the purge waste and enter the grams per spool so the usage is correct. The estimate comes from the progress.")
    : L("Which spools did this print use, and how many grams? Bambu Studio shows the grams after slicing; or load the exported .gcode.3mf.")}</p>
    <div class="urows">${(start.length ? start : [{}]).map((d) => row(d.spool_id, d.grams)).join("")}</div>
    <div class="row"><button class="small" data-uadd>+ ${L("Filament")}</button><label class="btn small">${L("From .gcode.3mf")}<input type="file" accept=".3mf" hidden data-ufile></label></div>
    <div class="row uend"><button data-ucancel>${L("Cancel")}</button><button class="primary" data-usave>${L("Save")}</button></div>`;
  det.querySelector(".ueditor")?.remove(); det.appendChild(box);
  const rowsEl = box.querySelector(".urows");
  box.onclick = async (e) => {
    if (e.target.closest("[data-urm]")) { e.target.closest(".urow").remove(); if (!rowsEl.children.length) rowsEl.insertAdjacentHTML("beforeend", row()); }
    if (e.target.closest("[data-uadd]")) rowsEl.insertAdjacentHTML("beforeend", row());
    if (e.target.closest("[data-ucancel]")) { box.remove(); cancelled?.(); }
    if (e.target.closest("[data-usave]")) {
      const rows = [...rowsEl.querySelectorAll(".urow")].map((r) => ({ spool_id: r.querySelector("select").value || null, grams: gramsOf(r.querySelector("input")) })).filter((r) => r.grams > 0);
      if (rows.some((r) => !r.spool_id) && !await askConfirm(L("Some amounts have no spool: they count for the grams, but without a price."))) return;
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
    rowsEl.innerHTML = used.map((x) => {
      const m = tmfMatch(x), sp = m.own.find((s) => s.ams_slot) || m.own[0];
      return row(sp?.id, Math.round((x.exact_g || x.est_g) * 10) / 10);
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
    document.querySelector(".monthdlg")?.parentElement.redraw?.(); printsChanged();
  } });
  return true;
}
// prints removed in the last 30 days, each with "Restore" (for when the "Undo" note was missed)
async function printTrash() {
  let list; try { list = await api("api/prints/trash"); } catch (e) { toast(tr(e.message)); return; }
  const wrap = document.createElement("div"); wrap.className = "dlgwrap";
  const rows = () => list.map((p) => `<li><span class="grow">${esc(p.name || L("Print job"))}<span class="sub">${esc(dateShort(p.ts))}${p.printer ? " · " + esc(p.printer) : ""} · ${esc(L("deleted {0}", dateShort(p.deleted)))}</span></span>`
    + `<b>${p.grams ? gkg(p.grams) : "–"}</b><button type="button" data-prestore="${p.id}">${esc(L("Restore"))}</button></li>`).join("");
  wrap.innerHTML = `<div class="dlg monthdlg ptrashdlg" role="dialog" aria-modal="true"><h3>${esc(L("Deleted prints"))}</h3><p class="sub">${esc(L("Deleted prints stay here for 30 days."))}</p>
    <ul class="shop prints">${rows()}</ul><div class="actions"><span class="grow"></span><button class="primary" data-dok>${esc(L("Close"))}</button></div></div>`;
  const close = () => { wrap.classList.remove("in"); setTimeout(() => wrap.remove(), 180); };
  wrap.onclick = async (e) => {
    const b = e.target.closest("[data-prestore]");
    if (b) {
      b.disabled = true;
      try { await api(`api/prints/${b.dataset.prestore}/restore`, { method: "POST" }); } catch (err) { b.disabled = false; toast(tr(err.message)); return; }
      list = list.filter((p) => p.id !== +b.dataset.prestore); toast(L("Print restored")); printsChanged();
      if (!list.length) return close();
      wrap.querySelector("ul.prints").innerHTML = rows(); return;
    }
    if (e.target === wrap || e.target.closest("[data-dok]")) close();
  };
  wrap.onkeydown = (e) => { if (e.key === "Escape") close(); };
  document.body.append(wrap);
  requestAnimationFrame(() => wrap.classList.add("in"));
  wrap.querySelector("[data-dok]").focus();
}
// all prints of one month (tap on a bar); a tap on one opens its card (rename, remove)
async function monthPrints(month) {
  let list; try { list = await api(`api/prints?month=${month}${rangeQuery().replace("?", "&")}${printerQ()}`); } catch (e) { toast(e.message); return; }
  const d = new Date(+month.slice(0, 4), +month.slice(5) - 1, 1);
  const wrap = document.createElement("div"); wrap.className = "dlgwrap";
  const rows = () => list.map((p) => printLi(p)).join("")
    || `<li class="sub">${esc(L("No prints recorded"))}</li>`;
  wrap.innerHTML = `<div class="dlg monthdlg" role="dialog" aria-modal="true"><h3>${esc(d.toLocaleDateString(LOCALE, { month: "long", year: "numeric" }))}</h3>
    <ul class="shop prints">${rows()}</ul><div class="actions"><span class="grow"></span><button class="primary" data-dok>${esc(L("Close"))}</button></div></div>`;
  const close = () => { wrap.classList.remove("in"); setTimeout(() => wrap.remove(), 180); };
  const bind = () => bindPrintRows(wrap, list);
  wrap.redraw = () => { wrap.querySelector("ul.prints").innerHTML = rows(); bind(); };   // a removed print came back (Undo)
  wrap.onclick = (e) => { if (e.target === wrap || e.target.closest("[data-dok]")) close(); };
  wrap.onkeydown = (e) => { if (e.key === "Escape") close(); };
  document.body.append(wrap); bind();
  requestAnimationFrame(() => wrap.classList.add("in"));
  wrap.querySelector("[data-dok]").focus();
}
