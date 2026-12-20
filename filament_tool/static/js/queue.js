// Print queue
// ------------------------------------------------------------ print queue (1.4)
// Sliced print files waiting for a printer, worked through from the top: each goes to the next free printer of the
// model it was sliced for (or to the one chosen). Nothing starts by itself – something may still be on the build
// plate: a free printer shows "Start", which opens the usual "Print again" dialog with "The build plate is empty".
let queueData = null, queueDrag = null, queueLead = null;      // queueDrag: the entry being dragged; queueLead: the one just moved
// Model sites only as bookmarks: no connection to them (MakerWorld's terms forbid automated access, Printables has no
// API for others). The first time a window explains how a model from there gets to PixxelSpool; after that an entry
// opens its site at once.
const MODEL_SITES = [{ id: "makerworld", name: "MakerWorld", by: "Bambu Lab", url: "https://makerworld.com/" },
  { id: "printables", name: "Printables", by: "Prusa", url: "https://www.printables.com/" }];
const modelSites = () => `<span class="moremenu qfind"><button type="button" class="small morebtn findbtn" aria-haspopup="menu">${esc(L("Find models"))}</button><div class="menu" role="menu" hidden>${MODEL_SITES.map((m) =>
  `<a class="btn" role="menuitem" href="${m.url}" target="_blank" rel="noopener" data-site="${m.id}">${esc(m.name)}<small>${esc(m.by)}</small></a>`).join("")}</div></span>`;
async function modelSiteFirst(m) {
  const html = `<p>${esc(L("{0} opens in a window of its own. This is how a model gets to PixxelSpool:", m.name))}</p><ol class="mwsteps">
    <li>${esc(L("Open the model in Bambu Studio: on MakerWorld with “Open in Bambu Studio”, on Printables download it first and open the file."))}</li>
    <li>${esc(L("Slice it in Bambu Studio and send it to your printer: PixxelSpool takes the print into the print archive, with filament and costs. Or send it to the virtual printer: then it goes into the print queue."))}</li>
    <li>${esc(L("Without Bambu Studio: download the sliced file and add it here with “Add print file”."))}</li></ol>`;
  if (!await ask(html, { block: true, html: true, title: L("Models from the internet"), ok: L("To {0}", m.name) })) return;
  setPref("modelSitesSeen", "1");
  window.open(m.url, "_blank", "noopener");
}
async function loadQueue() {
  try { queueData = await api("api/queue"); } catch (e) { return; }
  if (!vpData) vpData = await api("api/vprinter").catch(() => null);     // the refresh button is for files the virtual printer received
  queueData.at = Date.now(); drawQueue();
}
setInterval(() => { if (view === "print" && !document.hidden) loadQueue(); }, 60000);     // the times move on
const qClock = (min) => {
  const d = new Date((queueData?.at || Date.now()) + (min || 0) * 60000);
  return (d.toDateString() === new Date().toDateString() ? "" : d.toLocaleDateString(LOCALE, { weekday: "short" }) + "\u00a0") + fmtTime(d);
};
// the nozzles the file was sliced for are on the printer (unknown on either side: allowed), as printqueue._noz_fits
const qNoz = (fn, pn) => { const a = (fn || []).filter(Boolean), b = (pn || []).filter(Boolean); return !a.length || !b.length || a.every((x) => b.some((y) => Math.abs(x - y) < 0.01)); };
// the nozzle(s) a file was sliced for, as "0.2 mm nozzle" (H2 files name both nozzles: each size once)
const nozLabel = (ns) => {
  const d = [...new Set((ns || []).filter(Boolean))].sort((a, b) => a - b), sizes = d.map((x) => String(x).replace(".", DEC())).join(" / ");
  return d.length ? L("{0} mm nozzle", sizes) : "";
};
const qFits = (fm, pm) => { const n = (s) => String(s || "").toLowerCase().replace("bambu lab", "").trim(); return !n(fm) || !n(pm) || n(fm) === n(pm); };
// the product a filament of a print file names (Bambu filament id and color), as "Print again" finds it
function qFileProduct(fe) {
  if (!fe.fid || !/^#?[0-9a-f]{6}/i.test(fe.color || "")) return null;
  const lab = rgb2lab(hex2rgb(fe.color));
  const best = (products || []).filter((p) => p.material_id === fe.fid && p.hex).map((p) => ({ p, d: dE00(lab, rgb2lab(hex2rgb(p.hex))) })).sort((a, b) => a.d - b.d)[0];
  return best && best.d <= 12 ? best.p : null;
}
// enough filament for the queue? Every entry draws on the spools of its colors (the chosen replacement, the product of
// the file, else a spool of the same material with a close color), entry after entry: a later one may find them used up
function queueFilament(entries) {
  const taken = new Map(), out = {};
  for (const e of entries) {
    if (e.gone) continue;
    const copies = Math.max(1, e.copies - e.done);
    out[e.id] = (e.filaments || []).map((fe) => {
      const pid = e.prefer?.[fe.id], prod = pid ? (products || []).find((p) => p.id === +pid) : qFileProduct(fe);
      let sps = (prod ? spoolsOf(prod.id) : []).filter((s) => s.status !== "empty");
      if (!sps.length && !pid && /^#?[0-9a-f]{6}/i.test(fe.color || "")) {
        const lab = rgb2lab(hex2rgb(fe.color));
        sps = allSpools().filter((s) => s.status !== "empty" && s.hex && matOf(s.line) === matOf(fe.type) && dE00(lab, rgb2lab(hex2rgb(s.hex))) <= 12);
      }
      const need = (fe.grams || 0) * copies;
      let left = 0, unknown = false;
      for (const s of sps) { const g = gramsLeft(s); if (g == null) unknown = true; else left += g; }
      const key = sps.map((s) => s.id).sort().join(","), before = taken.get(key) || 0;
      if (key) taken.set(key, before + need);
      const state = !sps.length ? "none" : unknown || left >= before + need ? "ok" : "low";
      return { fe, prod, state, need, name: prod ? `${prod.line} ${cname(prod)}` : fe.type };
    });
  }
  return out;
}
function drawQueue() {
  const box = $("#pqueue"); if (!box || queueDrag != null) return;      // while dragging the list stays as it is, it is drawn at the end
  // starting needs the advanced control: without it a quiet note, and the queue can be hidden (it comes back with it)
  const adv = SET().lan_control === true;
  box.hidden = !adv && SET().queue_hide === true;
  if (box.hidden) return;
  const q = queueData || { entries: [], printers: [] }, es = q.entries, fil = queueFilament(es);
  const pname = (id) => q.printers.find((p) => p.id === id)?.name || "";
  const left = (e) => Math.max(0, e.copies - e.done);
  const mins = es.reduce((s, e) => s + (e.gone ? 0 : (e.minutes || 0) * left(e)), 0);
  const prs = es.length && q.printers.length ? `<div class="qprinters">${q.printers.map((p) => {
    const st = !p.online ? L("not connected") : p.sending != null ? L("sending the print file") : p.starting ? L("starting the print")
      : p.busy ? L("printing · free at {0}", qClock(p.idle_in)) : L("free");
    return `<span class="qpr ${!p.online ? "off" : p.busy || p.sending != null || p.starting ? "busy" : "free"}"><i aria-hidden="true"></i><b>${esc(p.name)}</b> <span class="sub">${esc(st)}</span></span>`;
  }).join("")}</div>` : "";
  const row = (e, i) => {
    const fs = fil[e.id] || [], miss = fs.filter((x) => x.state === "none"), low = fs.filter((x) => x.state === "low");
    const sending = q.printers.find((p) => p.sending != null && String(p.sending) === String(e.id));
    const when = sending ? `<span class="okc">${esc(L("Sending the print file to {0} …", sending.name))}</span>`
      : e.gone ? `<span class="warnc">${esc(L("The print file is no longer in the archive"))}</span>`
      : e.why ? `<span class="warnc">${esc(e.why_args?.length ? L(e.why, ...e.why_args.map((x) => /^[\d. /]+$/.test(x) ? x.replace(/\./g, DEC()) : x)) : tr(e.why))}</span>`
      : e.ready ? `<span class="okc">${esc(pname(e.ready))} · ${esc(L("free – clear the build plate, then start"))}</span>`
      : `${esc(pname(e.printer_now))} · ${esc(L("starts about {0}", qClock(e.start_in)))}${e.end_in > e.start_in ? ` · ${esc(L("done about {0}", qClock(e.end_in)))}` : ""}`;
    const dots = fs.map((x) => `<span class="qdot ${x.state}" title="${esc(`${x.name} · ${gkg(x.need)}${x.state === "none" ? " · " + L("not in storage") : x.state === "low" ? " · " + L("may not be enough") : ""}`)}">${sw(x.prod?.hex || x.fe.color)}</span>`).join("");
    const names = (xs) => xs.map((x) => x.name).join(", ");
    const warn = [miss.length ? L("Not in storage: {0}", names(miss)) : "", low.length ? L("May not be enough: {0}", names(low)) : ""].filter(Boolean);
    const shop = miss.filter((x) => x.prod && !(insights?.shopping?.noted || []).some((y) => y.id === x.prod.id));
    const opts = q.printers.filter((p) => qFits(e.model, p.model) || p.id === e.printer);
    return `<li class="qrow${e.ready ? " ready" : ""}${e.gone || e.why ? " qwait" : ""}" data-q="${e.id}" data-k="${e.id}" draggable="true">
      <span class="qgrip" aria-hidden="true"><svg viewBox="0 0 10 16"><circle cx="3" cy="3" r="1.4"/><circle cx="7" cy="3" r="1.4"/><circle cx="3" cy="8" r="1.4"/><circle cx="7" cy="8" r="1.4"/><circle cx="3" cy="13" r="1.4"/><circle cx="7" cy="13" r="1.4"/></svg></span>
      <span class="qthumb">${e.gone ? "" : `<img src="api/archive/${esc(e.sha)}/thumb?plate=${e.plate}" alt="" loading="lazy">`}</span>
      <span class="grow qmain"><span class="qname"><b>${esc(fileStem(e.name) || L("Print job"))}</b>${left(e) > 1 ? ` <span class="qcount">${left(e)}×</span>` : ""}</span>
        <span class="sub qmeta">${[e.plates > 1 ? L("Plate {0}", e.plate) : "", nozLabel(e.nozzles), e.grams ? gkg(e.grams) : "", e.minutes ? fmtMin(e.minutes) : "", e.done ? L("{0} printed", e.done) : ""].filter(Boolean).map(esc).join(" · ")}</span>
        <span class="qwhen">${when}</span>
        ${dots ? `<span class="qdots">${dots}</span>` : ""}
        ${warn.length ? `<span class="qwarn warnc">⚠︎ ${esc(warn.join(" · "))}${shop.length ? ` <button type="button" class="small" data-qa="shop">${L("Put on the shopping list")}</button>` : ""}</span>` : ""}
      </span>
      <span class="qside">
        ${(e.ready || e.held) && !sending ? `<button type="button" class="${e.ready ? "primary " : ""}small" data-qa="start">${L("Start")}</button>` : ""}
        ${q.printers.length > 1 && !e.gone ? `<select data-qa="printer" aria-label="${esc(L("Printer"))}"><option value="">${esc(L("Next free printer"))}</option>${opts.map((p) => `<option value="${esc(p.id)}"${p.id === e.printer ? " selected" : ""}>${esc(p.name)}</option>`).join("")}</select>` : ""}
        <span class="qbtns"><button type="button" class="small icon" data-qa="up" aria-label="${esc(L("Move up"))}"${i ? "" : " disabled"}>↑</button><button type="button" class="small icon" data-qa="down" aria-label="${esc(L("Move down"))}"${i < es.length - 1 ? "" : " disabled"}>↓</button><button type="button" class="small icon" data-qa="more" aria-label="${esc(L("More"))}">…</button></span>
      </span></li>`;
  };
  // the rows glide to their new places; their pictures are kept (loading them again flickered), and so is the focus of an arrow
  const was = box.offsetHeight ? flipKeep(box, ".qrow") : new Map(), pics = new Map([...box.querySelectorAll(".qthumb img")].filter((i) => i.complete && i.naturalWidth).map((i) => [i.closest("[data-q]").dataset.q + i.getAttribute("src"), i]));
  const foc = document.activeElement?.closest?.('#pqueue [data-qa="up"], #pqueue [data-qa="down"]'), at = foc && [foc.closest("[data-q]").dataset.q, foc.dataset.qa];
  setHtml(box, `<div class="qhead"><h3>${L("Print queue")}</h3>${es.length ? `<span class="sub">${esc([Lp(es.reduce((s, e) => s + left(e), 0), "{0} print", "{0} prints"), mins ? fmtMin(mins) : ""].filter(Boolean).join(" · "))}</span>` : ""}
      ${vpData?.on ? `<button type="button" class="small icon qrefresh" data-qrefresh title="${esc(L("Refresh"))}" aria-label="${esc(L("Refresh"))}">${RELOAD_SVG}</button>` : ""}
      <span class="qacts">${modelSites()}
      <label class="btn small filebtn">${L("Add print file")}<input type="file" id="qfile" accept=".3mf" multiple hidden></label></span></div>
    ${adv ? advPwMissing() ? `<p class="sub qadv">${esc(L("Prints start from the queue only with an app password."))} <a href="#" data-pwset>${esc(L("Set password"))}</a></p>` : ""
      : `<p class="sub qadv">${esc(L("Prints start from the queue only with the advanced control."))} <a href="#" data-advguide>${esc(L("How to turn it on"))}</a> · <a href="#" data-qhide>${esc(L("Hide"))}</a></p>`}
    ${SET().archive === false ? `<p class="sub qadv">${esc(L("The queue keeps its print files in the print archive, which is off."))} <a href="#" data-arcopt>${esc(L("Turn it on"))}</a></p>` : ""}
    ${es.length ? `${prs}<ol class="qlist">${es.map(row).join("")}</ol>` : `<p class="sub qempty">${L("Drag sliced print files (.gcode.3mf) here, or add them from Prints.")}<br>${L("They are printed from the top. When a printer is free, PixxelSpool lets you know and you confirm the start.")}</p>`}`);
  box.querySelectorAll(".qthumb img").forEach((i) => { const p = pics.get(i.closest("[data-q]").dataset.q + i.getAttribute("src")); if (p && p !== i) i.replaceWith(p); else i.onerror = () => i.remove(); });
  if (at && !foc.isConnected) { const b = ["up", "down"].map((x) => box.querySelector(`[data-q="${at[0]}"] [data-qa="${x}"]:enabled`)); (at[1] === "up" ? b[0] || b[1] : b[1] || b[0])?.focus({ preventScroll: true }); }
  flipPlay(box, ".qrow", was, queueLead);
}
let queueLeadT = 0;
function queueMoved(id) { queueLead = id; clearTimeout(queueLeadT); queueLeadT = setTimeout(() => (queueLead = null), 700); }      // the list is drawn twice: with the answer and with the news to all devices
// one handler for the whole card (it is drawn anew often)
{
  const box = $("#pqueue");
  box.onchange = async (e) => {
    if (e.target.id === "qfile") {
      const fs = [...e.target.files]; e.target.value = "";
      return qUpload(fs);
    }
    const li = e.target.closest("[data-q]");
    if (li && e.target.dataset.qa === "printer") qSave(api(`api/queue/${li.dataset.q}`, { method: "PATCH", body: { printer: e.target.value || null } }));
  };
  box.onclick = async (e) => {
    const site = e.target.closest("[data-site]");
    if (site && !pref("modelSitesSeen")) { e.preventDefault(); return modelSiteFirst(MODEL_SITES.find((m) => m.id === site.dataset.site)); }
    if (e.target.closest("[data-qhide]")) {
      e.preventDefault();
      if (!await ask(L("The print queue shows up again by itself when you turn on the advanced control."), { title: L("Hide the print queue?"), ok: L("Hide") })) return;
      await saveSettings({ queue_hide: true }); return drawQueue();
    }
    const rb = e.target.closest("[data-qrefresh]");
    if (rb) {      // the queue may keep this button when it draws anew: take the spinning off it (and off a new one)
      if (rb.classList.contains("spin")) return;
      rb.classList.add("spin"); await Promise.all([loadQueue(), new Promise((r) => setTimeout(r, 500))]);
      rb.classList.remove("spin"); $("#pqueue [data-qrefresh]")?.classList.remove("spin"); return;
    }
    const b = e.target.closest("[data-qa]"), li = e.target.closest("[data-q]");
    if (!b || !li || b.tagName === "SELECT") return;
    const id = +li.dataset.q, en = queueData.entries.find((x) => x.id === id); if (!en) return;
    const ids = queueData.entries.map((x) => x.id), i = ids.indexOf(id);
    if (b.dataset.qa === "start") return printAgain(en.sha, { printerId: en.ready || en.held, plate: en.plate, prefer: en.prefer, queue: id });
    if (b.dataset.qa === "up" || b.dataset.qa === "down") {
      const j = i + (b.dataset.qa === "up" ? -1 : 1); if (j < 0 || j >= ids.length) return;
      [ids[i], ids[j]] = [ids[j], ids[i]]; queueMoved(id);
      return qSave(api("api/queue/order", { method: "PUT", body: { ids } }));
    }
    if (b.dataset.qa === "shop") {
      b.disabled = true;
      const miss = (queueFilament(queueData.entries)[id] || []).filter((x) => x.state === "none" && x.prod);
      try { for (const x of miss) insights = await api("api/shoplist", { method: "POST", body: { product_id: x.prod.id, on: true } }); drawInsights(); toast(L("On the shopping list")); drawQueue(); }
      catch (err) { b.disabled = false; toast(tr(err.message)); }
      return;
    }
    if (b.dataset.qa === "more") {     // the print file card: picture, cost, printer and copies right there
      if (en.gone) {
        if (await askConfirm(L("The print file is no longer in the archive"), { ok: L("Remove from the queue"), danger: true })) qSave(api(`api/queue/${id}`, { method: "DELETE" }), L("Removed from the queue"));
        return;
      }
      let m; try { m = await api(`api/archive/${en.sha}/plan`); } catch (err) { return toast(tr(err.message)); }
      return queueAdd({ ...m, sha: en.sha }, { entry: en, plate: en.plate, printer: en.printer || "", copies: en.copies, prefer: en.prefer });
    }
  };
  // move by dragging (computer); on a phone with the arrows. The others make room while it is dragged
  const qIds = () => [...box.querySelectorAll(".qrow")].map((x) => +x.dataset.q);
  box.addEventListener("dragstart", (e) => {
    const li = e.target.closest?.("[data-q]"); if (!li) return;
    queueDrag = +li.dataset.q; e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", li.dataset.q);
    setTimeout(() => { if (queueDrag != null) li.classList.add("qdragging"); });      // after the picture at the pointer was taken
  });
  box.addEventListener("dragend", () => {      // after a drop it is over already; let go elsewhere or Escape: back to where it was
    if (queueDrag == null) return;
    queueDrag = null; box.querySelector(".qdragging")?.classList.remove("qdragging"); box._html = null; drawQueue();
  });
  // print files dragged onto the card (e.g. from the slicer's export)
  const files = (e) => queueDrag == null && [...(e.dataTransfer?.types || [])].includes("Files");
  box.addEventListener("dragenter", (e) => { if (files(e)) { e.preventDefault(); box.classList.add("qdropfile"); } });
  box.addEventListener("dragleave", (e) => { if (files(e) && !box.contains(e.relatedTarget)) box.classList.remove("qdropfile"); });
  box.addEventListener("dragover", (e) => { if (files(e)) { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; } });
  box.addEventListener("drop", (e) => {
    if (!files(e)) return;
    e.preventDefault(); box.classList.remove("qdropfile");
    qUpload([...e.dataTransfer.files]);
  });
  box.addEventListener("dragover", (e) => {
    const li = queueDrag != null && box.querySelector(`.qrow[data-q="${queueDrag}"]`); if (!li) return;
    e.preventDefault(); e.dataTransfer.dropEffect = "move";
    // by the places in the layout: a row that still glides does not count where it is seen
    const ul = li.parentElement, y = e.clientY - ul.getBoundingClientRect().top + ul.offsetTop, rest = [...ul.children].filter((x) => x !== li);
    const to = rest.filter((x) => y > x.offsetTop + x.offsetHeight / 2).length;
    if ([...ul.children].indexOf(li) === to) return;
    const was = flipKeep(ul, ".qrow"); ul.insertBefore(li, rest[to] || null); flipPlay(ul, ".qrow", was, "");
  });
  box.addEventListener("drop", (e) => {
    if (queueDrag == null) return;
    e.preventDefault();
    const ids = qIds(), old = queueData.entries; queueDrag = null; box.querySelector(".qdragging")?.classList.remove("qdragging");
    if (ids.length !== old.length || ids.every((x, i) => x === old[i].id)) { box._html = null; return drawQueue(); }
    queueData.entries = ids.map((x) => old.find((y) => y.id === x)).filter(Boolean);
    qSave(api("api/queue/order", { method: "PUT", body: { ids } }));
  });
}
// upload print files one after the other, each with its "Add to queue" dialog
async function qUpload(fs) {
  for (const f of fs) {
    if (!/\.3mf$/i.test(f.name)) { toast(L("Please choose a sliced print file (.gcode.3mf).")); continue; }
    try { toast(L("Uploading {0} …", f.name)); const m = await postFile(`api/archive/upload?name=${encodeURIComponent(f.name)}`, f); if (!await queueAdd(m)) await dropUpload(m); }
    catch (err) { toast(err.message, null, 8000); }
  }
  loadArchive();
}
async function qSave(req, ok = "") {
  try { queueData = await req; queueData.at = Date.now(); drawQueue(); if (ok) toast(ok); } catch (e) { toast(tr(e.message)); loadQueue(); }
}
// how many copies: the number big in the middle (tap it to type), "+" on the right, "−" on the left from 2 on;
// max: at most this many (an entry of the queue: 99 in all, the printed ones included)
const qtyStep = (n, max = 99) => `<div class="qstep"><span class="qslabel">${esc(L("Copies"))}</span><span class="qsctl"><button type="button" class="qsbtn" data-qstep="-1" aria-label="${esc(L("One less"))}"${n > 1 ? "" : " hidden"}>−</button>
  <input type="text" data-qn="copies" data-max="${max}" inputmode="numeric" pattern="[0-9]*" maxlength="2" value="${n}" aria-label="${esc(L("Copies"))}">
  <button type="button" class="qsbtn" data-qstep="1" aria-label="${esc(L("One more"))}"${n < max ? "" : " disabled"}>+</button></span></div>`;
const qtyMax = (box) => +box.querySelector('[data-qn="copies"]')?.dataset.max || 99;
const qtyOf = (box) => Math.max(1, Math.min(qtyMax(box), Math.round(+box.querySelector('[data-qn="copies"]')?.value || 1)));
function qtySync(box) {
  const i = box.querySelector('[data-qn="copies"]'), n = qtyOf(box);
  box.querySelector('[data-qstep="-1"]').hidden = n < 2;
  box.querySelector('[data-qstep="1"]').disabled = n >= qtyMax(box);
  return i;
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-qstep]"); if (!b) return;
  const box = b.closest(".qstep"), i = box.querySelector("input");
  i.value = String(Math.max(1, Math.min(qtyMax(box), qtyOf(box) + +b.dataset.qstep))); qtySync(box);
});
document.addEventListener("input", (e) => {
  const i = e.target.closest?.('.qstep [data-qn="copies"]'); if (!i) return;
  i.value = i.value.replace(/\D/g, "").slice(0, 2); if (i.value) qtySync(i.closest(".qstep"));
});
document.addEventListener("focusin", (e) => { if (e.target.closest?.('.qstep [data-qn="copies"]')) e.target.select(); });
document.addEventListener("focusout", (e) => {
  const i = e.target.closest?.('.qstep [data-qn="copies"]'); if (!i) return;
  const box = i.closest(".qstep"); i.value = String(qtyOf(box)); qtySync(box);
});
