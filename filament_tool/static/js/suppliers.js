// Other shops, suppliers, spare parts, complaints
// which color an item on a receipt is: match(title, spools) gives the product id, null when not sure. Same material and
// color, the brand named in the title (or the shop's own, when it names none), clearly better than any other color
const FIL_BRANDS = ["bambu", "sunlu", "esun", "geeetech", "polymaker", "3djake", "prusament", "overture", "eryone", "elegoo", "creality", "anycubic", "jayo", "kingroon",
  "tinmorry", "amolen", "amazon", "extrudr", "fiberlogy", "fillamentum", "colorfabb", "formfutura", "ziro", "iemai", "hatchbox", "inland", "spectrum", "rosa3d", "azurefilm", "recreus", "duramic", "tecbears", "isanmate", "arianeplast", "das", "redline"];
const FINISH = [["silk", "seide", "seidenglanz"], ["matte", "matt", "mate", "mat"], ["wood", "holz"], ["marble", "marmor"], ["glow", "leuchtend", "nachleuchtend"], ["galaxy"], ["metal", "metallic", "metall"],
  ["sparkle", "glitter", "glitzer"], ["translucent", "transparent", "transluzent", "clear"], ["rainbow", "regenbogen"], ["velvet"]];
const SHADE = /^(dark|light|dunkel|hell|deep|tief|sky|himmel|navy|marine|mint|neon|fluo|pastel|pastell)/;
function receiptMatcher(all, shop) {
  const words = (t) => [...new Set(String(t || "").toLowerCase().replace(/\bgrey\b/g, "gray").split(/[^\p{L}\p{N}]+/u).filter((x) => x.length >= 2))];
  // one spelling per material: PA6-CF and "PA 6 Carbon Fiber" are pa + cf, ecoPLA is pla; "2 PC" is a number of pieces
  const tidy = (t) => String(t || "").toLowerCase().replace(/\b\d+\s*(pcs?|stk|stück|rollen?|spulen?)\b/g, " ").replace(/\b(carbon|kohle)[\s-]?(fib(er|re)|faser)\w*/g, " cf ").replace(/\b(glass?|glas)[\s-]?(fib(er|re)|faser)\w*/g, " gf ")
    .replace(/\b(paht|pa)[\s-]?(6|12|66|612)?\b/g, " pa ").replace(/\b(eco|e)pla\b/g, "$& pla").replace(/\b(pla|petg)(\+|plus|pro)/g, "$1 ");
  const BASE = ["pla", "petg", "pctg", "pet", "abs", "asa", "tpu", "pa", "pc", "pva", "hips", "pps", "ppa"], PLAIN = new Set([...BASE, "cf", "gf", "basic", "matte", "matt", "silk", "filament", "plus", "pro", "high", "speed"]);
  const near = (a, b) => {        // a brand in two spellings (GEETEC, GEEETECH)
    if (a === b) return true;
    if (Math.min(a.length, b.length) < 6 || Math.abs(a.length - b.length) > 2) return false;
    let row = [...Array(b.length + 1).keys()];
    for (let i = 1; i <= a.length; i++) { const r = [i]; for (let j = 1; j <= b.length; j++) r[j] = Math.min(r[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); row = r; }
    return row[b.length] <= 2;
  };
  const brandOf = (s) => words(s.brand || "bambu")[0] || "";
  const known = [...new Set([...FIL_BRANDS, ...all.map(brandOf)])].filter(Boolean);
  return (name, spools) => {
    if (!/filament|\b(pla|petg|abs|asa|tpu|pa6?|pc|pva|hips)\b|pla\b/i.test(name)) return null;
    // "compatible with Bambu Lab", "for Bambu Lab": not its brand
    const own = tidy(name).replace(/\b(kompatibel|compatible|geeignet|passend|suitable|fits|für|fuer|for|pour|para|voor)\b.*$/, (x, w, at) => (at > 12 ? " " : x));
    const title = words(tidy(name)), tset = new Set(title), ownW = words(own), named = ownW.filter((x) => known.some((k) => near(x, k)));
    if (/trockner|dryer|trockenbox|dry ?box|connector|reinigungs|cleaning|\bdüse|nozzle|halter|holder/i.test(own.split(/, | [-–|] /)[0])) return null;      // a device or accessory for filament (further on it is only a detail: "Nozzle 210 °C")
    const finish = (ws) => FINISH.filter((f) => ws.some((x) => f.includes(x))).length && FINISH.flatMap((f, n) => ws.some((x) => f.includes(x)) ? [n] : []).join() || "";
    const shade = (ws) => ws.filter((x) => SHADE.test(x)).map((x) => x.match(SHADE)[0]).join();
    const base = words(own).find((x) => BASE.includes(x)), fib = (ws) => ["cf", "gf"].filter((x) => ws.includes(x)).join();
    const score = (s) => {
      const brand = brandOf(s), l = words(tidy(s.line)).filter((x) => !near(x, brand) && x !== "lab");
      const special = l.some((x) => x.length >= 5 && !PLAIN.has(x) && tset.has(x));          // "PolyTerra": says it without the brand
      if (named.length ? !named.some((x) => near(x, brand)) && !special : !special && !words(shop).some((x) => near(x, brand))) return 0;
      const lb = l.find((x) => BASE.includes(x));
      if (lb && (lb !== base || fib(l) !== fib(ownW))) return 0;
      const cw = [s.name_de, s.name_en, s.color_name].flatMap(words);
      if (finish(ownW) !== finish(l) && finish(ownW) !== finish([...l, ...cw]) && !(finish(ownW) === "1" && l.includes("polyterra") && tset.has("polyterra"))) return 0;       // PolyTerra is matte anyway; silk, matte, marble …: another filament
      if (shade(ownW) && !cw.some((x) => SHADE.test(x))) return 0;                              // "Dark Blue" is not "Blue"
      const c = [s.name_de, s.name_en, s.color_name].map(words).find((c) => c.length && c.every((x) => tset.has(x)));
      return c ? [...l, ...c].filter((x) => tset.has(x)).length / (l.length + c.length) : 0;
    };
    const hits = (s) => [...new Set([s.line, s.name_de, s.name_en, s.color_name].flatMap((t) => words(tidy(t))))].filter((x) => tset.has(x)).length;
    const ranked = spools.map((s) => [score(s), hits(s), s]).filter(([v]) => v >= 0.6).sort((a, b) => b[0] - a[0] || b[1] - a[1]);
    const best = ranked[0], second = ranked.find(([, , s]) => s.product_id !== best?.[2].product_id);
    return best && !(second && second[0] >= best[0] && second[1] >= best[1]) ? best[2].product_id : null;
  };
}
// "+ Other shop": spools that are here already (also empty ones) and belong to no order, their price per color,
// what else was bought, shipping, a receipt
// ed: a purchase recorded before, to change (its spools, prices, lines, shipping, shop and day)
async function shopDialog(ed = null) {
  let spools; try { spools = (await api(`api/orders/shop/spools${ed ? "?order=" + encodeURIComponent(ed.id) : ""}`)).spools; SUPS = (await api("api/suppliers")).suppliers; } catch (e) { toast(tr(e.message)); return; }
  if (ed) spools.sort((a, b) => b.mine - a.mine);
  const sups = SUPS.filter((s) => !s.fixed && (!s.hidden || s.id === ed?.supplier)).sort((a, b) => (b.last || "").localeCompare(a.last || "") || a.name.localeCompare(b.name));
  const supSel = `<label class="kpi shsup"><span class="sub">${esc(L("Shop"))}</span><span class="kin"><select id="shSup">${sups.map((s) => `<option value="${esc(s.id)}">${esc(s.name)}</option>`).join("")}<option value="">+ ${esc(L("New supplier"))}</option></select></span></label>`;
  if (!products) await loadProducts().catch(() => {});
  const prodOf = (pid) => (products || []).find((p) => String(p.id) === String(pid));
  spools.forEach((s) => { s.name = `${s.line} ${(LANG === "de" ? s.name_de : s.name_en) || s.color_name || ""}`.trim(); s.place = s.empty ? L("Empty") : s.slot; });
  const num = plainNum;
  const field = (id, label, attrs = "", cls = "") => `<label class="kpi ${cls}"><span class="sub">${esc(label)}</span><span class="kin"><input id="${id}" ${attrs}></span></label>`;
  const sh = ordSheet(ed ? L("Edit purchase") : L("Purchase from another shop"), ed ? "" : esc(L("For spools from another shop and for things without filament. No credits, no invoice needed.")),
    `<div class="kpis ordkpis oa-kpis shhead">${sups.length ? supSel : field("shName", L("Shop"), `placeholder="${esc(L("Name of the shop"))}" autocomplete="off"`)}${field("shDay", L("Bought on"), `type="date" max="${todayIso()}" value="${esc(ed?.date || todayIso())}"`)}
      ${sups.length ? field("shName", L("Name of the new supplier"), `placeholder="${esc(L("Name of the shop"))}" autocomplete="off"`, "shnew") : ""}</div>
    <div class="ordcols"><div class="oa-list">
      <div class="seg-chips shseg" role="tablist"><button type="button" role="tab" data-shtab="fil">${esc(L("Filament"))}<span class="shcnt" data-shcnt="fil"></span></button><button type="button" role="tab" data-shtab="oth">${esc(L("Other things"))}<span class="shcnt" data-shcnt="oth"></span></button></div>
      <div class="shpane" data-shpane="oth" hidden><p class="sub osec">${esc(L("Printers, accessories, spare parts … one line each"))}</p>
        <ul class="shop orditems glines">${(ed ? (ed.goods_lines?.length ? ed.goods_lines : ed.name && +ed.goods ? [{ name: ed.name, qty: 1, total: +ed.goods }] : [{}]) : [{}]).map(gRow).join("")}</ul><button type="button" class="small" data-gadd>+ ${L("Add item")}</button></div>
      <div class="shpane" data-shpane="fil">
      <p class="sub osec">${esc(L("Spools from this purchase"))}</p>
      ${spools.length ? `<label class="arcsearch">${icon("search")}<input type="search" data-shq placeholder="${esc(L("Search"))}" aria-label="${esc(L("Search"))}" autocomplete="off"></label>
      <ul class="shop orditems ordro shsp">${spools.map((s) => `<li data-shs="${s.id}" data-q="${esc([s.name, "#" + s.id, s.bambu_no, s.place].join(" ").toLowerCase())}"><label class="ordchk"><input type="checkbox" data-shsp="${s.id}"${s.mine ? " checked" : ""}>${sw(prodOf(s.product_id))}<span class="grow"><span class="oname">${esc(s.name)}</span>
        <span class="ometa"><span class="sub">#${s.id}${s.place ? " · " + esc(s.place) : ""}${s.got ? " · " + esc(dateShort(s.got)) : ""}</span></span></span></label></li>`).join("")}</ul>`
      : `<p class="sub crnote">${esc(L("All your spools belong to an order already."))}</p>`}
    </div></div><div class="oa-side">
      <div class="shlines"></div>
      <div class="kpis ordkpis oa-kpis">${field("shShip", L("Shipping"), `inputmode="decimal" data-money placeholder="${priceStr(0)}"`, "odate")}</div>
      <div class="ordsum oa-sum"><div class="ordtot"><span class="sub">${L("Total")}</span><b id="shTot">${money(0)}</b><span class="sub" id="shRc"></span></div></div>
      <div class="advcard ordinv shrcpt"${ed ? " hidden" : ""}><span class="advico" aria-hidden="true">${icon("file")}</span><div class="grow"><b>${L("Receipt (optional)")}</b><p class="sub" id="shFile">${esc(L("An invoice or a receipt as a PDF"))}</p><button type="button" class="small" data-shpdf>${L("Choose PDF")}</button>
        <div class="shrcnote" id="shRcNote" hidden></div></div></div>
    </div></div>`,
    `<span class="grow"></span><button data-ox>${L("Cancel")}</button><button class="primary" data-shsave>${L("Save")}</button>`, "ordshopdlg");
  const w = sh.wrap, $w = (q) => w.querySelector(q);
  let pdf = null, rc = null, shipAuto = !ed;
  const pre = Object.fromEntries((ed?.items || []).map((i) => [String(i.id), priceStr(i.total)]));
  // Filament: the spools of this purchase; Other things: what else it brought, line by line
  const tab = (t) => {
    w.querySelectorAll("[data-shtab]").forEach((b) => { b.classList.toggle("on", b.dataset.shtab === t); b.setAttribute("aria-selected", b.dataset.shtab === t); });
    w.querySelectorAll("[data-shpane]").forEach((p) => (p.hidden = p.dataset.shpane !== t));
  };
  const gl = () => [...w.querySelectorAll(".glines .gline")].map((li) => ({ name: li.querySelector(".gname").value.trim(), qty: +li.querySelector(".gqty").value || 1, total: num(li.querySelector(".gp").value) }));
  // the supplier chosen: a new one needs its name; its usual shipping is suggested while nobody typed one
  const supNow = () => sups.find((s) => s.id === ($w("#shSup")?.value || ""));
  const supPick = () => {
    $w("#shSup")?.sync?.();
    const s = supNow(), nb = $w(".shnew"); if (nb) nb.hidden = !!s;
    if (shipAuto) { $w("#shShip").value = s?.shipping != null ? priceStr(s.shipping) : ""; total(); }
  };
  const picked = () => spools.filter((s) => $w(`[data-shsp="${s.id}"]`)?.checked);
  // spools of the purchase that are not in PixxelSpool any more: paid for all the same, so they stay part of their line
  const goneOf = Object.fromEntries((ed?.items || []).map((i) => [String(i.id), Math.max(0, i.qty - spools.filter((s) => s.mine && String(s.product_id) === String(i.id)).length)]));
  const groups = () => {
    const g = new Map();
    for (const i of ed?.items || []) if (goneOf[String(i.id)]) g.set(+i.id, { id: +i.id, name: i.name, spools: [], gone: goneOf[String(i.id)] });
    // a spool ticked now takes the place of a deleted one
    picked().forEach((s) => { const x = g.get(s.product_id) || { id: s.product_id, name: s.name, spools: [], gone: 0 }; x.spools.push(s.id); if (!s.mine && x.gone) x.gone--; g.set(s.product_id, x); });
    return [...g.values()];
  };
  const total = () => {
    const lines = [...w.querySelectorAll("[data-shl]")].reduce((a, i) => a + (+num(i.value) || 0), 0);
    const goods = gl().reduce((a, g) => a + (g.name ? +g.total || 0 : 0), 0), nf = picked().length, ng = gl().filter((g) => g.name).length;
    $w('[data-shcnt="fil"]').textContent = nf ? ` · ${nf}` : ""; $w('[data-shcnt="oth"]').textContent = ng ? ` · ${ng}` : "";
    $w("#shTot").textContent = money(lines + goods + (+num($w("#shShip").value) || 0));
  };
  const drawLines = () => {
    const keep = Object.fromEntries([...w.querySelectorAll("[data-shl]")].map((i) => [i.dataset.shl, i.value]));
    const gs = groups();
    $w(".shlines").innerHTML = gs.length ? `<p class="sub osec">${esc(L("What you paid per color"))}</p><ul class="shop orditems ordro">${gs.map((g) => `<li><span class="ordchk">${sw(prodOf(g.id))}<span class="grow"><span class="oname">${esc(g.name)}</span>${g.gone ? `<span class="ometa"><span class="sub">${esc(Lp(g.gone, "{0} spool deleted", "{0} spools deleted"))}</span><button type="button" class="small" data-shgone="${g.id}">${esc(L("Leave out"))}</button></span>` : ""}</span></span>
      <span class="ordf"><span class="oqv">${g.spools.length + g.gone}×</span><input class="op" inputmode="decimal" data-money data-shl="${g.id}" value="${esc(keep[g.id] ?? pre[g.id] ?? "")}" placeholder="–" aria-label="${esc(L("Price for this line"))}"><span class="sub">${esc(CUR())}</span></span></li>`).join("")}</ul>` : "";
    total();
  };
  w.addEventListener("input", (e) => {
    if (e.target.matches("[data-shq]")) { const q = e.target.value.trim().toLowerCase(); w.querySelectorAll("[data-shs]").forEach((li) => (li.hidden = !!q && !li.dataset.q.includes(q))); return; }
    if (e.target.matches("[data-shsp]")) return drawLines();
    if (e.target.id === "shShip") shipAuto = false;
    total();
  });
  w.addEventListener("change", (e) => { if (e.target.matches("[data-shsp]")) drawLines(); if (e.target.id === "shSup") { supPick(); if (!supNow()) setTimeout(() => $w("#shName").focus(), 0); } });
  // a receipt PixxelSpool cannot read (yet): it is kept with the purchase anyway; whoever wants can send it in
  // (name and address blacked out) so that receipts of that shop are read later on
  const unknown = (read, shop = "") => {
    const n = $w("#shRcNote"); n.hidden = false;
    const subj = L("PixxelSpool: receipt of {0}", shop || L("another shop")), body = L("Hello,\n\nPixxelSpool cannot read receipts of this shop yet. The receipt is attached, with name and address blacked out.\n\n");
    n.innerHTML = `<p class="sub">${esc(read ? L("PixxelSpool does not know receipts of this shop yet. Shop, day and sum are guesses: enter the spools and items yourself. The receipt is kept with the purchase anyway.")
      : L("PixxelSpool cannot read this PDF (a scan or a photo?). Enter the purchase yourself: the receipt is kept with it anyway."))}</p>
      <p class="sub">${esc(L("Help us read it: send the receipt with name and address blacked out."))} <a href="mailto:contact@pixxelhoff.com?subject=${encodeURIComponent(subj)}&body=${encodeURIComponent(body)}">${esc(L("Send in the receipt"))}</a></p>`;
  };
  // a receipt fills in what it likely says: shop, day, what else was bought, shipping, the rest of the sum
  const fill = async (buf) => {
    $w("#shRcNote").hidden = true;
    try {
      const res = await fetch("api/orders/shop/read", { method: "POST", headers: { "Content-Type": "application/pdf" }, body: buf });
      rc = await res.json(); if (!res.ok) throw Object.assign(new Error(rc.detail || rc.error || ""), { status: res.status });
    } catch (e) {
      rc = null;
      if (e.status !== 413) return unknown(false);
      pdf = null; $w("#shFile").textContent = L("An invoice or a receipt as a PDF"); toast(tr(e.message)); return;      // too large to keep as well
    }
    if (rc.known && rc.known.id !== ed?.id) {
      const k = rc.known, v = await invKnown(k, L("Use it anyway"));
      if (v !== "go") { rc = null; pdf = null; $w("#shFile").textContent = L("An invoice or a receipt as a PDF"); if (v === "view") { sh.close(null); orderView(k.id); } return; }
    }
    if (rc.bambu) { rc = null; pdf = null; $w("#shFile").textContent = L("An invoice or a receipt as a PDF"); toast(L("This is a Bambu Lab invoice. Use “Import invoices” for it.")); return; }
    if (!(rc.items || []).some((i) => i.name)) unknown(!!(rc.shop || rc.date || rc.total != null), rc.shop);   // nothing at all: no text in it
    const put = (sel, v) => { if (v != null && v !== "" && !$w(sel).value.trim()) $w(sel).value = v; };
    const known = rc.shop && sups.find((s) => s.name.toLowerCase() === String(rc.shop).trim().toLowerCase());
    if (known && $w("#shSup")) { $w("#shSup").value = known.id; supPick(); }
    else if (rc.shop && $w("#shSup") && supNow() && !$w("#shName").value.trim()) { $w("#shSup").value = ""; supPick(); put("#shName", rc.shop); }
    else put("#shName", rc.shop);
    if (rc.date) $w("#shDay").value = rc.date;
    if (rc.shipping != null && (shipAuto || !$w("#shShip").value.trim())) { $w("#shShip").value = priceStr(rc.shipping); shipAuto = false; }     // what was paid, not the usual
    // filament on the receipt: the spool here it most likely is (its color and most words of its line in the title,
    // clearly better than any other) is ticked under Filament with the price; the rest become lines under Other things
    const match = receiptMatcher(spools, rc.shop), rest = [], mineNow = new Set();
    for (const it of (rc.items || []).filter((i) => i.name)) {
      const on = (s) => !!$w(`[data-shsp="${s.id}"]`)?.checked, free = spools.filter((s) => !on(s));
      const pid = it.total != null ? match(it.name, spools.filter((s) => !on(s) || !mineNow.has(s.product_id))) : null;
      const inp0 = pid != null && $w(`[data-shl="${pid}"]`), has = inp0 && inp0.value.trim();
      if (pid == null || (has && !mineNow.has(pid))) { rest.push(it); continue; }
      // spools ticked by hand and still without a price are part of it
      const n = it.qty || 1, ticked = mineNow.has(pid) ? 0 : spools.filter((s) => s.product_id === pid && on(s)).length;
      const same = free.filter((s) => s.product_id === pid).slice(0, Math.max(0, n - ticked)), here = Math.min(n, ticked + same.length);
      if (!here) { rest.push(it); continue; }
      same.forEach((s) => ($w(`[data-shsp="${s.id}"]`).checked = true));
      // fewer spools here than on the receipt: their share of the price, the others stay a line of their own
      const part = Math.round(it.total * here / n * 100) / 100;
      if (here < n) rest.push({ ...it, qty: n - here, total: Math.round((it.total - part) * 100) / 100 });
      drawLines(); const inp = $w(`[data-shl="${pid}"]`);
      if (inp) inp.value = priceStr((mineNow.has(pid) ? +num(inp.value) || 0 : 0) + part);
      mineNow.add(pid);
    }
    // the things on the receipt as lines, when none were typed in yet; a single one without a price gets the rest of the sum
    const items = rest;
    if (items.length && !gl().some((g) => g.name)) {
      $w(".glines").innerHTML = items.map((i) => gRow({ name: i.name, qty: i.qty || 1, total: i.total })).join("");
      if (items.length === 1 && items[0].total == null && rc.total != null) {
        const colors = [...w.querySelectorAll("[data-shl]")].reduce((a, i) => a + (+num(i.value) || 0), 0);
        $w(".glines .gp").value = priceStr(Math.max(0, rc.total - (+num($w("#shShip").value) || 0) - colors));
      }
      if (!picked().length) tab("oth");
    }
    if (picked().length) tab("fil");
    if (rc.total != null) $w("#shRc").textContent = L("Receipt: {0}", money(rc.total));
    total();
  };
  let savedId = ed?.id || "";
  w.addEventListener("click", async (e) => {
    if (e.target === w || e.target.closest("[data-ox]")) return sh.close(null);
    const tb = e.target.closest("[data-shtab]"); if (tb) return tab(tb.dataset.shtab);
    const sg = e.target.closest("[data-shgone]"); if (sg) { goneOf[sg.dataset.shgone] = 0; return drawLines(); }
    if (e.target.closest("[data-gadd]")) { $w(".glines").insertAdjacentHTML("beforeend", gRow()); $w(".glines li:last-child .gname").focus(); return; }
    if (e.target.closest("[data-gdel]")) { e.target.closest("li").remove(); if (!$w(".glines .gline")) $w(".glines").innerHTML = gRow(); return total(); }
    if (e.target.closest("[data-shpdf]")) { const f = await invoicePick(false); if (f.length) { pdf = f[0]; $w("#shFile").textContent = f[0].name; await fill(await f[0].arrayBuffer()); } return; }
    const ok = e.target.closest("[data-shsave]"); if (!ok || ok.disabled) return;
    if (gl().some((g) => !g.name && +g.total)) { tab("oth"); toast(L("Give every item a name")); return; }
    ok.disabled = true;
    const body = { edit: savedId, supplier: supNow()?.id || "", shop: supNow() ? "" : $w("#shName").value, date: $w("#shDay").value, shipping: num($w("#shShip").value) || 0, goods_lines: gl().filter((g) => g.name),
      lines: groups().map((g) => ({ id: g.id, spools: g.spools, missing: g.gone, total: num($w(`[data-shl="${g.id}"]`)?.value) })) };
    try {
      const o = await api("api/orders/shop", { method: "POST", body });
      savedId = o.id;                       // saving again after an error changes this one, no second purchase
      const kept = !pdf || await invoiceAttachUnread(o.id, await pdf.arrayBuffer()).catch(() => false);
      sh.close(null); toast(kept ? L(ed ? "Saved" : "Purchase saved") : L("Saved, but the PDF could not be attached. Add it in the purchase.")); await refresh(); await loadOrders();
      if (ed) orderView(o.id);
    } catch (err) { ok.disabled = false; toast(tr(err.message)); }
  });
  tab(ed ? (spools.some((s) => s.mine) || !(ed.goods_lines?.length || ed.name) ? "fil" : "oth") : spools.length ? "fil" : "oth");
  if (ed && $w("#shSup")) { $w("#shSup").value = ed.supplier || ""; if (!supNow()) { $w("#shSup").value = ""; $w("#shName").value = ed.shop || ""; } }
  if (ed) $w("#shShip").value = priceStr(+ed.shipping || 0);
  if (sups.length) { pickList($w("#shSup")); supPick(); }
  if (ed) drawLines();
  if (matchMedia("(pointer: fine)").matches) requestAnimationFrame(() => (sups.length ? $w(".kpick") : $w("#shName"))?.focus());
}
// a choice in a value tile (shop, carrier): the app's own list instead of the system menu, which takes the tile's big
// font; the select stays underneath and keeps the value (sel.sync() after setting it from code)
function pickList(sel) {
  if (!sel || sel.dataset.pick) return;
  sel.dataset.pick = "1"; sel.hidden = true; sel.tabIndex = -1;
  const kpi = sel.closest(".kpi") || sel.parentElement;
  const btn = document.createElement("button"); btn.type = "button"; btn.className = "kpick"; btn.setAttribute("aria-haspopup", "listbox");
  const label = kpi.querySelector(".sub")?.textContent || ""; if (label) btn.setAttribute("aria-label", label);
  const menu = document.createElement("div"); menu.className = "pickmenu"; menu.setAttribute("role", "listbox"); menu.hidden = true;
  sel.after(btn); kpi.classList.add("haspick");     // the list lives on the page, over the window: a window never cuts it off
  sel.sync = () => { btn.textContent = sel.selectedOptions[0]?.textContent || "–"; };
  const close = (back) => {
    menu.hidden = true; menu.remove(); btn.setAttribute("aria-expanded", "false");
    document.removeEventListener("pointerdown", away, true); removeEventListener("resize", gone); document.removeEventListener("scroll", gone, true);
    if (back) btn.focus();
  };
  const away = (e) => { if (!kpi.contains(e.target) && !(e.target instanceof Node && menu.contains(e.target))) close(); };
  const gone = (e) => { if (!(e.target instanceof Node && menu.contains(e.target))) close(); };
  const open = () => {
    menu.innerHTML = [...sel.options].map((o, i) => `<button type="button" role="option" data-pi="${i}" aria-selected="${o.selected}"${o.selected ? ' class="on"' : ""}>${esc(o.textContent)}</button>`).join("");
    document.body.append(menu); menu.hidden = false; btn.setAttribute("aria-expanded", "true");
    const r = kpi.getBoundingClientRect(), h = Math.min(menu.scrollHeight, 280), below = innerHeight - r.bottom - 12;
    Object.assign(menu.style, { left: r.left + 8 + "px", width: Math.max(180, r.width - 16) + "px",
      top: (below >= h || below >= r.top ? r.bottom - 6 : Math.max(8, r.top - h + 6)) + "px", maxHeight: Math.max(120, Math.min(280, below >= h || below >= r.top ? below : r.top - 14)) + "px" });
    document.addEventListener("pointerdown", away, true); addEventListener("resize", gone); document.addEventListener("scroll", gone, true);
    (menu.querySelector(".on") || menu.firstElementChild)?.focus();
  };
  btn.onclick = () => (menu.hidden ? open() : close());
  menu.onclick = (e) => {
    const b = e.target.closest("[data-pi]"); if (!b) return;
    sel.selectedIndex = +b.dataset.pi; sel.sync(); close(true);
    sel.dispatchEvent(new Event("change", { bubbles: true }));
  };
  menu.onkeydown = (e) => {
    const items = [...menu.children], i = items.indexOf(document.activeElement);
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); items[(i + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length]?.focus(); }
    else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(true); }
    else if (e.key === "Tab") close();
  };
  btn.onkeydown = (e) => { if (e.key === "ArrowDown" && menu.hidden) { e.preventDefault(); open(); } };
  sel.sync();
}
// the project of a print: typing finds every project, the list below shows those printed lately (stats.project_names).
// The app's own list: the browser's one for <datalist> looks different everywhere and Safari hardly shows it
function projPick(inp) {
  if (!inp || inp.dataset.pick) return;
  inp.dataset.pick = "1"; inp.autocomplete = "off"; inp.setAttribute("role", "combobox"); inp.setAttribute("aria-autocomplete", "list");
  const wrap = document.createElement("span"); wrap.className = "projin"; inp.before(wrap);
  const btn = document.createElement("button"); btn.type = "button"; btn.className = "projdrop"; btn.tabIndex = -1; btn.hidden = true;
  btn.setAttribute("aria-label", L("Choose a project")); btn.title = L("Choose a project");
  btn.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>`;
  wrap.append(inp, btn);
  const menu = document.createElement("div"); menu.className = "pickmenu"; menu.setAttribute("role", "listbox");
  let names = { recent: [], older: [] }, at = -1;
  api("api/projects").then((d) => { names = d; btn.hidden = !d.recent.length; if (document.activeElement === inp) open(); }).catch(() => {});
  const gone = new MutationObserver(() => { if (!inp.isConnected) close(); });      // the window closed under the list
  const close = () => { at = -1; gone.disconnect(); menu.remove(); inp.setAttribute("aria-expanded", "false"); document.removeEventListener("pointerdown", away, true); removeEventListener("resize", place); document.removeEventListener("scroll", place, true); };
  const away = (e) => { if (!wrap.contains(e.target) && !(e.target instanceof Node && menu.contains(e.target))) close(); };
  const place = () => {
    if (!inp.isConnected) return close();
    const r = wrap.getBoundingClientRect(), vh = window.visualViewport?.height || innerHeight, h = Math.min(menu.scrollHeight, 240), below = vh - r.bottom - 12, dn = below >= h || below >= r.top;
    Object.assign(menu.style, { left: r.left + "px", width: r.width + "px", maxHeight: Math.max(90, Math.min(240, dn ? below : r.top - 14)) + "px", top: (dn ? r.bottom + 4 : Math.max(8, r.top - h - 4)) + "px" });
  };
  const open = (all) => {
    const q = all ? "" : inp.value.trim().toLowerCase(), hit = (x) => x.toLowerCase().includes(q) && x.toLowerCase() !== q;
    const list = q ? [...names.recent, ...names.older].filter(hit) : names.recent;
    if (!list.length) return close();
    at = -1; menu.innerHTML = list.slice(0, 12).map((x) => `<button type="button" role="option" tabindex="-1"${x === inp.value ? ' class="on"' : ""}>${esc(x)}</button>`).join("");
    if (!menu.isConnected) { document.body.append(menu); gone.observe(document.body, { childList: true, subtree: true }); document.addEventListener("pointerdown", away, true); addEventListener("resize", place); document.addEventListener("scroll", place, true); }
    inp.setAttribute("aria-expanded", "true"); place();
  };
  const take = (b) => { inp.value = b.textContent; inp.dispatchEvent(new Event("input", { bubbles: true })); close(); };
  inp.addEventListener("input", () => { if (document.activeElement === inp) open(); });
  inp.addEventListener("focus", () => open(true)); inp.addEventListener("click", () => { if (!menu.isConnected) open(true); });
  inp.addEventListener("blur", () => setTimeout(() => { if (document.activeElement !== inp) close(); }, 150));
  inp.addEventListener("keydown", (e) => {
    const its = [...menu.children]; if (!menu.isConnected) { if (e.key === "ArrowDown") { e.preventDefault(); open(true); } return; }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); at = e.key === "ArrowDown" ? (at + 1) % its.length : (at <= 0 ? its.length : at) - 1; its.forEach((b, i) => b.classList.toggle("at", i === at)); its[at]?.scrollIntoView({ block: "nearest" }); }
    else if (e.key === "Enter" && at >= 0) { e.preventDefault(); e.stopPropagation(); take(its[at]); }
    else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); }
  });
  btn.onmousedown = (e) => e.preventDefault();      // the field keeps the focus (and the phone its keyboard as it is)
  btn.onclick = (e) => { e.preventDefault(); if (menu.isConnected) close(); else open(true); };
  menu.onmousedown = (e) => e.preventDefault();
  menu.onclick = (e) => { const b = e.target.closest("button"); if (b) take(b); };
}
// suppliers (page Shopping): Bambu Lab and the shops bought from, with website, usual carrier and shipping
let SUPS = [];
const supHost = (u) => { try { return new URL(u).host.replace(/^www\./, ""); } catch (e) { return ""; } };
async function loadSups() {
  const box = $("#supbox"); if (!box) return;
  try { SUPS = (await api("api/suppliers")).suppliers; } catch (e) { return; }
  const shown = SUPS.filter((s) => !s.hidden), hid = SUPS.length - shown.length;
  const row = (s) => `<button type="button" class="ordrow${s.hidden ? " suphid" : ""}" data-sup="${esc(s.id)}"><span class="ohead"><b>${esc(s.name)}</b>${s.hidden ? `<span class="oinvtag">${esc(L("Hidden"))}</span>` : ""}${s.claims ? `<span class="oinvtag oclaim open">${esc(Lp(s.claims, "{0} complaint", "{0} complaints"))}</span>` : ""}
      <small class="ohint oxline"><span class="oitems">${esc([s.count ? Lp(s.count, "{0} purchase", "{0} purchases") : L("No purchases yet"), s.last ? L("last {0}", dateShort(s.last)) : "", supHost(s.url)].filter(Boolean).join(" · "))}</span></small></span>
      ${s.year ? `<b class="otot" title="${esc(L("This year"))}">${money(s.year)}</b>` : ""}${CHEV}</button>`;
  box.innerHTML = `<p class="sub">${esc(L("Where you buy. A purchase from another shop chooses its shop from this list and suggests its carrier and shipping."))}</p>
    <div class="optcard ordlist">${shown.map(row).join("")}${hid ? `<details class="suphidden"><summary class="sub">${esc(Lp(hid, "{0} hidden supplier", "{0} hidden suppliers"))}</summary>${SUPS.filter((s) => s.hidden).map(row).join("")}</details>` : ""}
    <div class="optfoot"><button class="small" id="supAdd">+ ${L("Add supplier")}</button></div></div>`;
  box.querySelectorAll("[data-sup]").forEach((b) => (b.onclick = () => supDialog(SUPS.find((s) => s.id === b.dataset.sup))));
  $("#supAdd").onclick = () => supDialog(null);
}
// one supplier: its details and its purchases; resolves the saved supplier (or null)
function supDialog(s, name = "") {
  return new Promise((done) => {
    const field = (id, label, attrs, cls = "") => `<label class="kpi ${cls}"><span class="sub">${esc(label)}</span><span class="kin"><input id="${id}" ${attrs}></span></label>`;
    const fixed = s?.fixed, used = (s?.count || 0) > 0;
    const os = s?.orders || [];
    const stats = s && s.count ? `<div class="kpis ordkpis supstats">${kTile(L("Purchases"), esc(String(s.count)))}${kTile(L("This year"), money(s.year))}${kTile(L("Last purchase"), esc(dateShort(s.last)))}${s.claims ? kTile(L("Open complaints"), esc(String(s.claims)), "warn") : ""}</div>` : "";
    const list = os.length ? `<p class="sub osec">${esc(L("Purchases"))}</p><div class="optcard ordlist suporders">${os.map((o) => `<button type="button" class="ordrow" data-soopen="${esc(o.id)}"><span class="ohead"><b>${esc(dateShort(o.date))}</b>
        <small class="ohint oxline"><span class="oitems">${esc(o.what || (o.kind === "other" ? L("Order without filament") : ""))}</span></small></span>${o.total != null ? `<b class="otot">${money(o.total)}</b>` : ""}${CHEV}</button>`).join("")}</div>` : "";
    const sh = ordSheet(s ? s.name : L("Add supplier"), esc(fixed ? L("Bambu Lab is always here. Orders from it are recorded with “Record an order”.") : L("Carrier and shipping are suggested when you record a purchase from this shop.")),
      `<div class="kpis ordkpis oa-kpis">
        ${fixed ? "" : field("suName", L("Name"), `value="${esc(s?.name || name)}" autocomplete="off" placeholder="${esc(L("Name of the shop"))}"`, "odate")}
        ${field("suUrl", L("Website"), `type="url" value="${esc(s?.url || "")}" autocomplete="off" placeholder="https://" spellcheck="false"`, "odate")}
        ${fixed ? "" : `<label class="kpi"><span class="sub">${esc(L("Usual carrier"))}</span><span class="kin"><select id="suCar"><option value="">–</option>${Object.entries(CARRIER_NAMES).map(([k, v]) => `<option value="${k}" ${s?.carrier === k ? "selected" : ""}>${esc(v)}</option>`).join("")}<option value="other" ${s?.carrier === "other" ? "selected" : ""}>${L("Other")}</option></select></span></label>
        ${field("suShip", L("Usual shipping"), `inputmode="decimal" data-money value="${s?.shipping != null ? esc(priceStr(s.shipping)) : ""}" placeholder="–"`)}`}
        ${field("suNote", L("Note"), `value="${esc(s?.note || "")}" autocomplete="off" placeholder="${esc(L("e.g. customer number, discount code"))}"`, "odate")}
      </div>${stats}${list}`,
      `${s && !fixed ? (used ? `<button data-suhide>${L(s.hidden ? "Show again" : "Hide")}</button>` : `<button class="danger" data-sudel>${L("Delete")}</button>`) : ""}${/^https?:\/\//i.test(s?.url || "") ? `<a class="btn" href="${esc(s.url)}" target="_blank" rel="noopener">${L("Open website")}</a>` : ""}<span class="grow"></span><button data-ox>${L("Cancel")}</button><button class="primary" data-susave>${L("Save")}</button>`, "ordsmall supdlg");
    sh.then(done);
    const w = sh.wrap, $w = (q) => w.querySelector(q);
    pickList($w("#suCar"));
    const num = plainNum;
    const body = (extra = {}) => ({ id: s?.id, name: $w("#suName")?.value ?? s?.name, url: $w("#suUrl").value, carrier: $w("#suCar")?.value || "", shipping: num($w("#suShip")?.value), note: $w("#suNote").value, hidden: !!s?.hidden, ...extra });
    w.addEventListener("click", async (e) => {
      if (e.target === w || e.target.closest("[data-ox]")) return sh.close(null);
      const oo = e.target.closest("[data-soopen]");
      if (oo) return orderView(oo.dataset.soopen);
      try {
        if (e.target.closest("[data-sudel]")) {
          if (!await ask(L("Delete “{0}”?", s.name), { title: L("Suppliers"), danger: true, ok: L("Delete") })) return;
          await api(`api/suppliers/${encodeURIComponent(s.id)}`, { method: "DELETE" }); sh.close(null); return loadSups();
        }
        if (e.target.closest("[data-suhide]")) {
          await api("api/suppliers", { method: "POST", body: body({ hidden: !s.hidden }) });
          toast(L(s.hidden ? "The supplier shows again." : "Hidden. It shows again when you buy there.")); sh.close(null); return loadSups();
        }
        const ok = e.target.closest("[data-susave]"); if (!ok || ok.disabled) return;
        ok.disabled = true;
        const r = await api("api/suppliers", { method: "POST", body: body() });
        toast(L("Saved")); sh.close(r); loadSups();
      } catch (err) { $w("[data-susave]").disabled = false; toast(tr(err.message)); }
    });
    if (!s && matchMedia("(pointer: fine)").matches) requestAnimationFrame(() => $w("#suName")?.focus());
  });
}
// spare parts and accessories (page Shopping): stock, minimum, mounted on a printer with its print hours
var PARTS = [], PART_KINDS = {};
// the kinds of part (insights.PART_KINDS: print hours a nozzle of it usually lasts) and the one a name most likely is
const PART_KIND_NAMES = [["nozzle_hardened", "Nozzle, hardened steel"], ["nozzle_steel", "Nozzle, stainless steel"], ["nozzle_carbide", "Nozzle, tungsten carbide"],
  ["hotend", "Hotend"], ["plate", "Build plate"], ["fan", "Fan"], ["other", "Other"]];
function partKind(n) {
  n = String(n || "");
  if (/fan|l[üu]fter|ventil/i.test(n)) return "fan";
  if (/plate|platte|plaque|placa|\bPEI\b/i.test(n)) return "plate";
  if (/d[üu]se|nozzle|boquilla|buse|mondstuk|hotend/i.test(n)) {
    if (/wolfram|tungsten|carbide|karbid|carbure/i.test(n)) return "nozzle_carbide";
    if (/geh[äa]rt|hardened|endurecid|tremp|gehard/i.test(n)) return "nozzle_hardened";
    if (/edelstahl|stainless|inoxidable|inox|roestvrij/i.test(n)) return "nozzle_steel";
    return /hotend/i.test(n) ? "hotend" : "nozzle_steel";
  }
  return "other";
}
const partHrs = (h) => String(h).replace(/\./, DEC());
const partPrinters = () => [...new Set((overview?.printers || []).map((p) => p.name).filter(Boolean))];
async function loadParts() {
  const box = $("#partbox"); if (!box) return;
  let r; try { r = await api("api/parts"); PARTS = r.parts; PART_KINDS = r.kinds || {}; } catch (e) { return; }
  drawShopTabs();
  box.innerHTML = `<div class="optcard ordlist">${PARTS.map((p) => {
    const tags = [p.low ? `<span class="oinvtag oclaim open">${esc(L("Low"))}</span>` : "", p.worn ? `<span class="oinvtag oclaim open">${esc(L("Replace"))}</span>` : ""].join("");
    const where = (p.mounted || []).map((m) => L("{0}: {1} h", m.printer, partHrs(m.hours))).join(" · ");
    return `<button type="button" class="ordrow" data-part="${esc(p.id)}"><span class="ohead"><b>${esc(p.name)}</b>${tags}
      <small class="ohint oxline"><span class="oitems">${esc([L("{0} in stock", p.qty), +p.min ? L("minimum {0}", p.min) : "", where].filter(Boolean).join(" · "))}</span></small></span>
      ${p.price != null ? `<b class="otot">${money(p.price)}</b>` : ""}${CHEV}</button>`; }).join("") || `<p class="sub crnote">${esc(L("No spare parts yet. Add nozzles, build plates or other parts, or take them over from an order without filament."))}</p>`}
    <div class="optfoot"><button class="small" id="partAdd">+ ${L("Add part")}</button>${(r.orders || []).length ? `<button class="small" id="partFrom">${L("From orders")}</button>` : ""}</div></div>`;
  box.querySelectorAll("[data-part]").forEach((b) => (b.onclick = () => partDialog(PARTS.find((p) => p.id === b.dataset.part))));
  $("#partAdd").onclick = () => partDialog(null);
  if ($("#partFrom")) $("#partFrom").onclick = () => partsPick();
}
// "From orders": choose which items of orders without filament go to the spare parts, and how many
async function partsPick(only = "") {
  let r; try { r = await api("api/parts"); } catch (e) { toast(tr(e.message)); return; }
  PARTS = r.parts;
  const os = (r.orders || []).filter((o) => !only || o.id === only);
  if (!os.length) { toast(L("No order without filament with items")); return; }
  const inStock = (name) => PARTS.find((p) => String(p.name).toLowerCase() === name.toLowerCase());
  const sh = ordSheet(L("Take over spare parts"), esc(L("Choose what you want to keep in the spare parts. Items in stock already count up.")),
    `<div class="ppick">${os.map((o) => `<p class="sub osec">${esc([dateShort(o.date), o.shop].filter(Boolean).join(" · "))}</p>
      <ul class="shop orditems ordro">${o.goods.map((g, k) => { const have = inStock(g.name);
        return `<li><label class="ordchk"><input type="checkbox" data-pp="${esc(o.id)}" data-pk="${k}"><span class="grow"><span class="oname">${esc(g.name)}</span>${have ? `<span class="ometa"><span class="sub">${esc(L("{0} in stock", have.qty))}</span></span>` : ""}</span></label>
          <span class="ordf"><input class="op" type="number" min="1" max="999" value="${g.qty}" data-ppq="${esc(o.id)}:${k}" aria-label="${esc(L("Quantity"))}"></span></li>`; }).join("")}</ul>`).join("")}</div>`,
    `<span class="grow"></span><button data-ox>${L("Cancel")}</button><button class="primary" data-ppsave>${L("Take over")}</button>`, "ordsmall partdlg");
  const w = sh.wrap;
  w.addEventListener("click", async (e) => {
    if (e.target === w || e.target.closest("[data-ox]")) return sh.close(null);
    const okp = e.target.closest("[data-ppsave]"); if (!okp || okp.disabled) return;
    const by = new Map();
    w.querySelectorAll("[data-pp]:checked").forEach((x) => {
      const o = os.find((y) => y.id === x.dataset.pp), g = o.goods[+x.dataset.pk];
      (by.get(o.id) || by.set(o.id, []).get(o.id)).push({ name: g.name, qty: +(w.querySelector(`[data-ppq="${o.id}:${x.dataset.pk}"]`)?.value || 1) });
    });
    if (!by.size) { toast(L("Nothing selected")); return; }
    okp.disabled = true;
    try {
      let n = 0;
      for (const [oid, pick] of by) {
        n += (await api("api/parts", { method: "POST", body: { from_order: oid, pick } })).added;
        w.querySelectorAll(`[data-pp="${CSS.escape(oid)}"]:checked`).forEach((x) => { x.checked = false; });      // a second try does not add them twice
      }
      toast(Lp(n, "{0} part added to the spare parts", "{0} parts added to the spare parts")); sh.close(null); loadParts();
    } catch (err) { okp.disabled = false; toast(tr(err.message)); }
  });
}
// which printer gets the part, and since when: {printer, day}, or null
function mountDialog(p) {
  const names = partPrinters(), has = (n) => (p.mounted || []).filter((m) => m.printer === n).length;
  return new Promise((done) => {
    let pick = names.length === 1 ? names[0] : "";
    const sh = ordSheet(L("Mount on a printer"), esc(p.name), `<div class="scaleat devadd" role="radiogroup" aria-label="${esc(L("Printer"))}">${names.map((n) => `<button type="button" role="radio" data-mp="${esc(n)}" aria-checked="${n === pick}"><span class="sapic">${printerPic((printerData?.printers || []).find((x) => x.printer_name === n))}</span><span><b>${esc(n)}</b>${has(n) ? `<small>${esc(L("{0} mounted already", has(n)))}</small>` : ""}</span></button>`).join("")}</div>
      <div class="kpis ordkpis oa-kpis"><label class="kpi odate"><span class="sub">${esc(L("Mounted since"))}</span><span class="kin"><input type="date" max="${todayIso()}" value="${todayIso()}"></span></label></div>`,
      `<span class="grow"></span><button data-ox>${L("Cancel")}</button><button class="primary" data-mok${pick ? "" : " disabled"}>${L("Mount")}</button>`, "devadddlg mountdlg");
    const end = (v) => { sh.close(null); done(v); };
    sh.wrap.addEventListener("click", (e) => {
      if (e.target === sh.wrap || e.target.closest("[data-ox]")) return end(null);
      const b = e.target.closest("[data-mp]");
      if (b) { pick = b.dataset.mp; sh.wrap.querySelectorAll("[data-mp]").forEach((x) => x.setAttribute("aria-checked", x === b)); sh.wrap.querySelector("[data-mok]").disabled = false; }
      else if (e.target.closest("[data-mok]") && pick) end({ printer: pick, day: sh.wrap.querySelector("input[type=date]").value });
    });
  });
}
async function partDialog(p) {
  const field = (id, label, attrs, cls = "") => `<label class="kpi ${cls}"><span class="sub">${esc(label)}</span><span class="kin"><input id="${id}" ${attrs}></span></label>`;
  const prs = partPrinters();
  const mounts = (p?.mounted || []).map((m) => `<li><span class="grow"><span class="oname">${esc(m.printer)}</span><span class="ometa"><span class="sub">${esc(L("since {0}", dateShort(m.since)))} · ${esc(L("{0} print hours", partHrs(m.hours)))}${+p.life && m.hours >= +p.life ? ` · <b class="warntxt">${esc(L("Replace"))}</b>` : ""}</span></span></span>
    <button type="button" class="small" data-pun="${esc(m.id)}">${L("Unmount")}</button></li>`).join("");
  const sh = ordSheet(p ? p.name : L("Add part"), esc(L("Nozzles, build plates, fans, blades … with how many you have and when to reorder. For parts mounted on a printer, PixxelSpool counts the print hours.")),
    `<div class="kpis ordkpis oa-kpis">
      ${field("ptName", L("Name"), `value="${esc(p?.name || "")}" autocomplete="off" placeholder="${esc(L("e.g. Hardened steel nozzle 0.4 mm"))}"`, "odate")}
      <label class="kpi odate"><span class="sub">${esc(L("Kind"))}</span><span class="kin"><select id="ptKind">${PART_KIND_NAMES.map(([k, t]) => `<option value="${k}"${k === (p?.kind || partKind(p?.name)) ? " selected" : ""}>${esc(L(t))}</option>`).join("")}</select></span></label>${field("ptPrice", L("Price each") + " (" + CUR() + ")", `inputmode="decimal" data-money value="${p?.price != null ? esc(priceStr(p.price)) : ""}" placeholder="–"`)}${field("ptLife", L("Lasts (print hours)"), `type="number" min="0" max="100000" value="${p?.life || ""}" placeholder="–" title="${esc(L("For nozzles a common value is filled in. Abrasive filament (CF, GF) wears a nozzle much faster."))}"`)}
      ${field("ptQty", L("In stock"), `type="number" min="0" max="9999" value="${p ? p.qty : 1}"`)}${field("ptMin", L("Minimum"), `type="number" min="0" max="999" value="${p ? p.min || "" : ""}" placeholder="–"`)}
      ${field("ptNote", L("Note"), `value="${esc(p?.note || "")}" autocomplete="off"`, "odate")}
    </div>
    ${p ? `<p class="sub osec">${esc(L("Mounted"))}</p>${mounts ? `<ul class="shop orditems ordro">${mounts}</ul>` : `<p class="sub">${esc(L("Not mounted on a printer."))}</p>`}
      ${prs.length ? `<div class="ptmount"><button type="button" class="small" data-pmount>${icon("plus")} ${L("Mount on a printer")}</button><p class="sub" data-pnone>${esc(L("None in stock. Raise the stock first, then you can mount one."))}</p></div>` : ""}` : ""}`,
    `${p ? `<button class="danger" data-pdel>${L("Delete")}</button>` : ""}<span class="grow"></span><button data-ox>${L("Cancel")}</button><button class="primary" data-psave>${L("Save")}</button>`, "ordsmall partdlg");
  const w = sh.wrap, $w = (q) => w.querySelector(q);
  const num = plainNum;
  const after = () => { loadParts(); };
  // a nozzle: what it usually lasts, as long as nobody typed a value
  let lifeAuto = !p?.life || (!!p.kind && +p.life === PART_KINDS[p.kind]);     // also the usual value of the kind it has
  $w("#ptLife").addEventListener("input", () => { lifeAuto = false; });
  // the kind: chosen in advance from the name (while not picked by hand); it sets the print hours while none were typed
  let kindAuto = !p?.kind;
  const kindLife = () => { if (lifeAuto) $w("#ptLife").value = PART_KINDS[$w("#ptKind").value] || ""; };
  $w("#ptName").addEventListener("input", () => { if (kindAuto) { $w("#ptKind").value = partKind($w("#ptName").value); $w("#ptKind").sync?.(); kindLife(); } });
  $w("#ptKind").addEventListener("change", () => { kindAuto = false; kindLife(); });
  pickList($w("#ptKind"));
  // only what is in stock can be mounted; follows the number while typing
  const stockUi = () => { const b = $w("[data-pmount]"); if (!b) return; b.hidden = !(+$w("#ptQty").value > 0); $w("[data-pnone]").hidden = !b.hidden; };
  $w("#ptQty").addEventListener("input", stockUi); $w("#ptQty").addEventListener("change", stockUi); stockUi();
  const save = () => api("api/parts", { method: "POST", body: { id: p?.id, name: $w("#ptName").value, qty: $w("#ptQty").value, min: $w("#ptMin").value,
    price: num($w("#ptPrice").value), life: $w("#ptLife").value, kind: $w("#ptKind").value, note: $w("#ptNote").value } });
  w.addEventListener("click", async (e) => {
    if (e.target === w || e.target.closest("[data-ox]")) return sh.close(null);
    try {
      if (e.target.closest("[data-pdel]")) {
        if (!await ask(L("Delete “{0}”?", p.name), { title: L("Spare parts"), danger: true, ok: L("Delete") })) return;
        await api(`api/parts/${encodeURIComponent(p.id)}`, { method: "DELETE" }); sh.close(null); return after();
      }
      const mb = e.target.closest("[data-pmount]");
      if (mb) {
        if (mb.disabled) return;
        const to = await mountDialog(p); if (!to) return;
        mb.disabled = true;
        await save();                       // what was typed stays
        await api("api/parts", { method: "POST", body: { id: p.id, mount: true, ...to } });
        toast(L("Mounted on {0}", to.printer));
        sh.close(null); await loadParts(); return partDialog(PARTS.find((x) => x.id === p.id));
      }
      const un = e.target.closest("[data-pun]");
      if (un) {
        const v = await ask(L("Does the part go back into stock?"), { title: L("Unmount"), cls: "stack", choices: [
          { label: L("Back into stock"), value: "back" }, { label: L("Worn out or thrown away"), value: "gone" }] });
        if (!v) return;
        await save();
        await api("api/parts", { method: "POST", body: { id: p.id, unmount: un.dataset.pun, back: v === "back" } });
        sh.close(null); await loadParts(); return partDialog(PARTS.find((x) => x.id === p.id));
      }
      const ok = e.target.closest("[data-psave]"); if (!ok || ok.disabled) return;
      ok.disabled = true;
      await save();
      toast(L("Saved")); sh.close(null); after();
    } catch (err) { w.querySelectorAll("[data-psave], [data-pmount]").forEach((b) => (b.disabled = false)); toast(tr(err.message)); }
  });
  if (!p && matchMedia("(pointer: fine)").matches) requestAnimationFrame(() => $w("#ptName")?.focus());
}
// complaints about an order: a defective spool, a wrong or missing item, a damaged parcel
let CLAIMS = [];
const CLAIM_REASONS = [["defect", "Defective"], ["wrong", "Wrong item"], ["missing", "Missing"], ["damaged", "Damaged in transit"], ["other", "Other"]];
const CLAIM_STATES = [["open", "Open"], ["replacement", "Replacement on the way"], ["refund", "Refunded"], ["done", "Settled"], ["rejected", "Rejected"]];
const claimOpen = (c) => c.status === "open" || c.status === "replacement";
const claimState = (c) => L((CLAIM_STATES.find((x) => x[0] === c.status) || CLAIM_STATES[0])[1]);
const claimWhat = (c) => [...(c.items || []).map((i) => (i.qty > 1 ? i.qty + "× " : "") + i.name), c.what || ""].filter(Boolean).join(", ");
function claimTag(oid) {
  const cs = CLAIMS.filter((c) => c.order === oid); if (!cs.length) return "";
  const open = cs.some(claimOpen);
  return `<span class="oinvtag oclaim${open ? " open" : ""}" title="${esc(cs.map((c) => claimWhat(c) + ": " + claimState(c)).join("\n"))}">${L("Complaint")}</span>`;
}
function claimCards(oid) {
  return CLAIMS.filter((c) => c.order === oid).map((c) => `<div class="advcard ordinv oclaimcard"><span class="advico" aria-hidden="true">${icon("alert")}</span><div class="grow">
    <b>${L("Complaint")} <span class="oinvtag oclaim${claimOpen(c) ? " open" : ""}">${esc(claimState(c))}</span></b>
    <p class="sub">${esc([claimWhat(c), L((CLAIM_REASONS.find((x) => x[0] === c.reason) || CLAIM_REASONS[4])[1]), c.ticket ? L("Ticket {0}", c.ticket) : "", c.refund ? L("{0} refunded", money(c.refund)) : ""].filter(Boolean).join(" · "))}</p>
    <button type="button" class="small" data-vclaimed="${esc(c.id)}">${L("Edit")}</button></div></div>`).join("");
}
function openClaims(orders) {
  const cs = CLAIMS.filter(claimOpen); if (!cs.length) return "";
  return `<div class="optcard ordlist claimlist"><p class="sub osec">${esc(Lp(cs.length, "{0} open complaint", "{0} open complaints"))}</p>${cs.map((c) => {
    const o = orders.find((x) => x.id === c.order);
    return `<button type="button" class="ordrow" data-claimopen="${esc(c.id)}"><span class="ohead"><b>${esc(o ? dateShort(o.date) : "")}</b><span class="oinvtag oclaim open">${esc(claimState(c))}</span>
      <small class="ohint oxline"><span class="oitems">${esc([claimWhat(c), c.ticket ? L("Ticket {0}", c.ticket) : ""].filter(Boolean).join(" · "))}</span></small></span>${CHEV}</button>`;
  }).join("")}</div>`;
}
// "Complain": what (items of the order and how many, or free text), why, the shop's ticket number, how it ended
async function claimDialog(o, c = null) {
  let items = o.items || [];
  if (!items.length && (o.kind === "other" || o.kind === "shop") && (o.name || +o.subtotal)) {   // without filament: its lines
    try { items = (await api(`api/orders/${encodeURIComponent(o.id)}/goods`)).lines.map((g, n) => ({ id: "g" + n, name: g.name, qty: g.qty || 1, total: g.total, goods: true })); } catch (e) { items = []; }
  } else if (o.kind === "shop" && o.goods_lines?.length) {        // a purchase with filament and other things: both
    items = [...items, ...o.goods_lines.map((g, n) => ({ id: "g" + n, name: g.name, qty: g.qty || 1, total: g.total, goods: true }))];
  }
  const here = new Set(items.map((i) => String(i.id)));
  items = [...items, ...(c?.items || []).filter((i) => !here.has(String(i.id))).map((i) => ({ ...i, goods: true }))];      // not on the order any more
  const picked = (i, n) => (c?.items || []).find((x) => String(x.id) === String(i.id) && (x.n == null || x.n === n || String(items[x.n]?.id) !== String(x.id)));       // n: which line, a color can be there twice (the order may have changed since)
  const opt = (list, cur) => list.map(([k, t]) => `<option value="${k}"${k === cur ? " selected" : ""}>${esc(L(t))}</option>`).join("");
  const field = (id, label, inner, cls = "") => `<label class="kpi ${cls}"><span class="sub">${esc(label)}</span><span class="kin">${inner}</span></label>`;
  const sh = ordSheet(c ? L("Complaint") : L("Complain about this order"), esc(L("For a defective spool, a wrong or missing item or a damaged parcel. Note the ticket number of the shop to keep track.")),
    `${items.length ? `<p class="sub osec">${esc(L("What is it about?"))}</p><ul class="shop orditems ordro clitems">${items.map((i, n) => { const p = (products || []).find((x) => String(x.id) === String(i.id)); const sel = picked(i, n);
      return `<li><label class="ordchk"><input type="checkbox" data-cli="${n}"${sel ? " checked" : ""}>${i.goods ? `<span class="gico" aria-hidden="true">${icon("box")}</span>` : p ? sw(p) : ""}<span class="grow"><span class="oname">${esc(i.name)}</span>${i.refill ? `<span class="ometa"><span class="rfl on">${L("Refill")}</span></span>` : ""}</span></label>
        ${i.qty > 1 ? `<span class="ordf"><input class="op" type="number" min="1" max="${i.qty}" value="${sel?.qty || 1}" data-cliq="${n}" aria-label="${esc(L("Quantity"))}"><span class="sub">/ ${i.qty}</span></span>` : ""}</li>`; }).join("")}</ul>` : ""}
    <div class="kpis ordkpis oa-kpis">
      ${field("clWhat", items.length ? L("Something else?") : L("What is it about?"), `<input id="clWhat" value="${esc(c?.what || "")}" autocomplete="off" placeholder="${esc(L("e.g. the box was crushed"))}">`, "odate")}
      ${field("clReason", L("Reason"), `<select id="clReason">${opt(CLAIM_REASONS, c?.reason || "defect")}</select>`)}
      ${field("clStatus", L("Status"), `<select id="clStatus">${opt(CLAIM_STATES, c?.status || "open")}</select>`)}
      ${field("clRefund", L("Refunded"), `<input id="clRefund" inputmode="decimal" data-money value="${c?.refund ? esc(priceStr(c.refund)) : ""}" placeholder="${priceStr(0)}">`, "clrefund")}
      ${field("clTicket", L("Ticket number"), `<input id="clTicket" value="${esc(c?.ticket || "")}" autocomplete="off" placeholder="–">`, "clticket")}
      ${field("clNote", L("Note"), `<textarea id="clNote" rows="2">${esc(c?.note || "")}</textarea>`, "odate")}
    </div>`,
    `${c ? `<button class="danger" data-cldel>${L("Delete")}</button>` : ""}<span class="grow"></span><button data-ox>${L("Cancel")}</button><button class="primary" data-clsave>${L("Save")}</button>`, "ordsmall claimdlg");
  const w = sh.wrap, $w = (q) => w.querySelector(q);
  // refunded: what the chosen spools cost (the price paid per spool, shipping and credits shared out), until typed over
  let refundAuto = !c?.refund;
  const refundSum = () => [...w.querySelectorAll("[data-cli]:checked")].reduce((a, x) => {
    const i = items[+x.dataset.cli]; if (!i) return a;
    const each = i.paid != null ? +i.paid : (+i.total || 0) / Math.max(1, +i.qty || 1);
    return a + each * +(w.querySelector(`[data-cliq="${x.dataset.cli}"]`)?.value || 1);
  }, 0);
  const fillRefund = () => { if (refundAuto && $w("#clStatus").value === "refund") { const v = refundSum(); $w("#clRefund").value = v ? priceStr(Math.round(v * 100) / 100) : ""; } };
  const showRefund = () => { $w(".clrefund").hidden = $w("#clStatus").value !== "refund"; fillRefund(); };
  showRefund(); $w("#clStatus").onchange = showRefund;
  pickList($w("#clReason")); pickList($w("#clStatus"));
  $w("#clRefund").addEventListener("input", () => { refundAuto = false; });
  w.addEventListener("change", (e) => { if (e.target.matches("[data-cli], [data-cliq]")) fillRefund(); });
  w.addEventListener("input", (e) => { if (e.target.matches("[data-cliq]")) fillRefund(); });
  return new Promise((done) => {
    sh.then(() => done(false));
    w.addEventListener("click", async (e) => {
      if (e.target === w || e.target.closest("[data-ox]")) return sh.close(null);
      if (e.target.closest("[data-cldel]")) {
        if (!await ask(L("Delete this complaint?"), { title: L("Complaint"), danger: true, ok: L("Delete") })) return;
        try { await api(`api/claims/${encodeURIComponent(c.id)}`, { method: "DELETE" }); done(true); sh.close(null); } catch (err) { toast(tr(err.message)); }
        return;
      }
      const ok = e.target.closest("[data-clsave]"); if (!ok || ok.disabled) return;
      ok.disabled = true;
      const body = { id: c?.id, order: o.id, what: $w("#clWhat").value, reason: $w("#clReason").value, ticket: $w("#clTicket").value, status: $w("#clStatus").value,
        refund: plainNum($w("#clRefund").value), note: $w("#clNote").value,
        items: [...w.querySelectorAll("[data-cli]:checked")].map((x) => ({ id: items[+x.dataset.cli].id, n: +x.dataset.cli, qty: +(w.querySelector(`[data-cliq="${x.dataset.cli}"]`)?.value || 1) })) };
      try { await api("api/claims", { method: "POST", body }); toast(L("Saved")); done(true); sh.close(null); } catch (err) { ok.disabled = false; toast(tr(err.message)); }
    });
  });
}
// its shop invoice is still missing: the same rule as the reminder in the bell (notices.py _invoice)
function noInvoice(o) {
  if (SET().invoice_remind === false || o.kind === "other" || o.kind === "shop" || o.imported || o.invoice) return false;
  const days = Math.floor((Date.now() - new Date(String(o.date).slice(0, 10) + "T00:00:00")) / 864e5);
  return days >= 7 && days <= 45;
}
const noInvTag = (o) => noInvoice(o) ? `<span class="oinvtag unread">${L("Invoice missing")}</span>` : "";
// one order in a list (page Shopping and the orders window)
function ordRow(o) {
  if (o.kind === "shop") return ordShopRow(o);
  const other = o.kind === "other", n = (o.items || []).reduce((a, i) => a + i.qty, 0), earned = +o.credits_earned || 0, used = +o.credits_used || 0;
  const cr = [used ? "−" + credNum(used) : "", earned ? "+" + credNum(earned) : ""].filter(Boolean).join(" / ");
  const ps = (o.items || []).map((i) => (products || []).find((p) => String(p.id) === String(i.id))).filter(Boolean);
  const bare = other && !(+o.subtotal);   // a credits entry: its credits stand where the sum stands in the other rows
  return `<button type="button" class="ordrow" data-oopen="${esc(o.id)}"><span class="ohead"><b>${esc(dateShort(o.date))}</b>${o.invoice ? `<span class="oinvtag${o.invoice.unread ? " unread" : ""}"${o.invoice.unread ? ` title="${esc(L("Attached, not read"))}"` : ""}>${L("Invoice")}</span>` : noInvTag(o)}${claimTag(o.id)}
    ${other && o.name
      ? `<small class="ohint oxline"><span class="oitems" data-oitems="${esc(o.name)}">${esc(L("Other: {0}", o.name))}</span>${cr && !bare ? `<span class="ocr">&nbsp;· ${esc(L("{0} credits", cr))}</span>` : ""}</small>`
      : `<small class="ohint">${esc(other ? L("Without filament") : Lp(n, "{0} spool", "{0} spools"))}${cr && !bare ? " · " + esc(L("{0} credits", cr)) : ""}</small>`}</span>
    ${ps.length ? `<span class="osw" aria-hidden="true">${ps.slice(0, 8).map((p) => sw(p)).join("")}${ps.length > 8 ? `<span class="omore">+${ps.length - 8}</span>` : ""}</span>` : ""}
    ${bare ? `<b class="otot ocred">${cr ? esc(L("{0} credits", cr)) : ""}</b>` : `<b class="otot">${money(o.total)}</b>`}${CHEV}</button>`;
}
const ordCredState = (o) => o.credits_booked === false ? (o.credits_due ? L("expected on {0}", dateShort(o.credits_due)) : L("14 days after delivery")) : L("credited");
const ordArrivedDay = (o) => { if (o.arrived) return String(o.arrived).slice(0, 10); if (!o.credits_due) return ""; const t = new Date(o.credits_due + "T12:00:00"); t.setDate(t.getDate() - 14); return t.toISOString().slice(0, 10); };
// one recorded order, in the style of "Record an order": its colors with what has arrived, its invoice, the numbers as
// tiles, the total; from here it is edited, ordered again or deleted
async function orderView(oid) {
  let d; try { d = await api("api/orders"); } catch (e) { toast(tr(e.message)); return; }
  const o = d.orders.find((x) => x.id === oid); if (!o) return;
  if (!products) await loadProducts().catch(() => {});
  const other = o.kind === "other", shop = o.kind === "shop", cat = !other && (o.items || []).some((i) => /^\d+$/.test(String(i.id)));
  let lines = [];
  if (cat) { try { lines = (await api(`api/orders/${encodeURIComponent(oid)}/lines`)).lines; } catch (e) { lines = []; } }
  // what an order without filament brought, line by line (with count and price when its invoice says it)
  let goods = [];
  if ((other && (o.name || +o.subtotal)) || (shop && o.name)) { try { goods = (await api(`api/orders/${encodeURIComponent(oid)}/goods`)).lines; } catch (e) { goods = []; } }
  const grows = goods.map((g) => `<li><span class="ordchk"><span class="gico" aria-hidden="true">${icon("box")}</span><span class="grow"><span class="oname">${esc(g.name)}</span></span></span>
      <span class="ordf"><span class="oqv">${g.qty || 1}×</span>${goods.some((x) => x.total != null) ? `<b>${g.total != null ? money(g.total) : "–"}</b>` : ""}</span></li>`).join("");
  const lineOf = (it) => lines.find((l) => String(l.id) === String(it.id) && !!l.refill === !!it.refill) || lines.find((l) => String(l.id) === String(it.id));
  const n = (o.items || []).reduce((a, i) => a + i.qty, 0), used = +o.credits_used || 0, earned = +o.credits_earned || 0;
  const rows = (o.items || []).map((it) => {
    const l = lineOf(it), p = l || (products || []).find((x) => String(x.id) === String(it.id));
    const got = l ? Math.min(+l.arrived || 0, it.qty) : null, left = got == null ? 0 : it.qty - got;
    const way = Math.min(left, (insights?.shopping?.noted || []).filter((x) => x.state === "ordered" && x.order === oid && x.parcel && String(x.id) === String(it.id) && !!x.refill === !!it.refill).reduce((a, x) => a + (x.qty || 1), 0));
    return `<li><span class="ordchk">${p ? sw(p) : `<span class="swatch none"></span>`}<span class="grow"><span class="oname">${esc(it.name)}</span>
      <span class="ometa">${p?.bambu_no ? `<span class="sub">${esc(p.bambu_no)}</span>` : ""}${got ? `<span class="oarr">${esc(L("{0} arrived", got))}</span>` : ""}${way ? `<span class="oway">${esc(L("{0} on the way", way))}</span>` : ""}${left > way ? `<span class="sub">${esc(L("{0} not shipped yet", left - way))}</span>` : ""}${it.refill ? `<span class="rfl on">${L("Refill")}</span>` : ""}${it.free ? `<span class="ogift">${L("Gift")}</span>` : ""}</span></span></span>
      <span class="ordf"><span class="oqv">${it.qty}×</span><b>${it.total != null ? money(it.total) : "–"}</b></span></li>`;
  }).join("");
  const inv = `<div class="advcard ordinv oa-inv"><span class="advico" aria-hidden="true"><svg viewBox="0 0 24 24">${ICONS.file}</svg></span><div class="grow">
    ${o.invoice ? `<b>${esc(shop ? L("Receipt") : o.invoice.unread ? L("Invoice") : L("Invoice {0}", o.invoice.no || ""))}${o.invoice.unread && !shop ? ` <span class="oinvtag unread">${esc(L("not read"))}</span>` : ""}</b><p class="sub">${esc([o.invoice.unread && !shop ? L("PixxelSpool could not read this PDF. The order stays as it is.") : "", o.shop_no ? L("Shop order") + " " + o.shop_no : "", o.invoice.added ? L("added on {0}", dateShort(o.invoice.added)) : ""].filter(Boolean).join(" · "))}</p>
      <div class="oinvbtns"><a class="btn small" href="api/orders/${encodeURIComponent(o.id)}/invoice" target="_blank" rel="noopener">${L("Open PDF")}</a><button type="button" class="small" data-vinvdel>${L(shop ? "Remove receipt" : "Remove invoice")}</button></div>`
    : shop ? `<b>${L("No receipt yet")}</b><p class="sub">${L("Got an invoice or a receipt as a PDF? Attach it to the purchase.")}</p><button type="button" class="small" data-vrcpt>${L("Attach a receipt (PDF)")}</button>`
    : `<b>${L("No invoice yet")}</b><p class="sub">${other ? L("With the invoice PixxelSpool knows what you bought and paid.") : L("With the invoice PixxelSpool checks prices, shipping and credits of this order.")}</p><button type="button" class="small" data-vinv>${L("Add the invoice (PDF)")}</button>`}</div></div>`;
  const tiles = `<div class="kpis ordkpis oa-kpis">
    ${kTile(shop ? L("Bought on") : L("Ordered on"), esc(dateShort(o.date)), "odate", o.shop_no && !o.invoice ? L("Shop order") + " " + o.shop_no : "")}
    ${other ? "" : kTile(L("Shipping"), money(o.shipping || 0))}
    ${other || shop ? "" : kTile(L("Store credit used"), money(+o.gift || 0))}
    ${shop ? (+o.goods ? kTile(L("Without filament"), money(+o.goods)) : "") : kTile(L("Credits used"), credNum(used))}
    ${shop ? "" : kTile(L("Credits earned"), (earned ? "+" : "") + credNum(earned), "", earned ? (o.credits_estimated ? L("estimated from the invoice") : ordCredState(o)) : "")}
    ${earned || o.arrived || (!(o.items || []).length && +o.total) ? `<label class="kpi odate"><span class="sub">${L("Arrived on")}</span><span class="kin"><input type="date" data-vday class="${ordArrivedDay(o) ? "" : "noday"}" min="${esc(o.date || "")}" max="${todayIso()}" value="${ordArrivedDay(o)}"></span></label>` : ""}
  </div>`;
  const sum = other && !(+o.subtotal) ? "" : `<div class="ordsum oa-sum"><div class="ordtot"><span class="sub">${L("Total")}</span><b>${money(o.total)}</b><span class="sub">${esc(other || (shop && !n) ? (goods.length > 1 ? Lp(goods.reduce((a, g) => a + (g.qty || 1), 0), "{0} item", "{0} items") : o.name || L("Without filament")) : shop && o.name ? Lp(n, "{0} spool", "{0} spools") + " · " + o.name : Lp(n, "{0} spool", "{0} spools"))}</span></div>
    <dl class="ordbrk"><dt>${L("Subtotal")}</dt><dd>${money(o.subtotal)}</dd><dt>${L("Shipping")}</dt><dd>${money(o.shipping || 0)}</dd>
    ${shop ? "" : `<dt>${L("Credits")}</dt><dd>${used ? "−" : ""}${money(used / 100)}</dd>`}${+o.gift ? `<dt>${L("Store credit")}</dt><dd>−${money(+o.gift)}</dd>` : ""}</dl></div>`;
  CLAIMS = d.claims || CLAIMS;
  const clm = claimCards(oid), canClaim = (o.items || []).length || +o.subtotal;
  const glist = grows ? `${rows ? `<p class="sub osec">${esc(L("Without filament"))}</p>` : ""}<ul class="shop orditems ordro">${grows}</ul>` : "";
  const body = (other || (shop && !cat)) && !grows ? `${inv}${clm}${tiles}${sum}`
    : `<div class="ordcols"><div class="oa-list">${rows ? `<ul class="shop orditems ordro">${rows}</ul>` : ""}${glist}</div><div class="oa-side">${inv}${clm}${tiles}${sum}</div></div>`;
  const sh = ordSheet(shop ? L("Purchase of {0}", dateShort(o.date)) : other && !(+o.subtotal) ? L("Credits of {0}", dateShort(o.date)) : L("Order of {0}", dateShort(o.date)),
    shop ? esc(L("Other shop: {0}", o.shop || "")) : "", body,
    shop ? `<button class="danger" data-vdel>${L("Delete")}</button><span class="grow"></span>${canClaim ? `<button data-vclaim>${L("Complain")}</button>` : ""}${o.name ? `<button data-vparts>${L("To spare parts")}</button>` : ""}<button class="primary" data-vshedit>${L("Edit")}</button>`
      : `<button class="danger" data-vdel>${L("Delete")}</button><span class="grow"></span>${canClaim ? `<button data-vclaim>${L("Complain")}</button>` : ""}${other && o.name && +o.subtotal ? `<button data-vparts>${L("To spare parts")}</button>` : ""}${other ? "" : `<button data-vagain>${L("Order again")}</button>`}<button class="primary" data-vedit>${L("Edit")}</button>`,
    (other || (shop && !cat)) && !grows ? "ordsmall ordview" : "ordview");
  const again = () => { sh.close(null); orderView(oid); };
  const after = async () => { await refresh(); insights = await api("api/insights").catch(() => insights); drawInsights(); loadOrders(); };
  sh.wrap.querySelector("[data-vday]")?.addEventListener("change", async (e) => {
    e.target.classList.toggle("noday", !e.target.value);
    if (!e.target.value) return;
    try { await api(`api/orders/${encodeURIComponent(oid)}/arrived`, { method: "POST", body: { day: e.target.value } }); await refresh(); loadOrders(); toast(L("Saved")); } catch (err) { toast(tr(err.message)); }
  });
  sh.wrap.onclick = async (e) => {
    if (e.target === sh.wrap || e.target.closest("[data-ox]")) return sh.close(null);
    if (e.target.closest("[data-vparts]")) { sh.close(null); return partsPick(oid); }
    if (e.target.closest("[data-vclaim]") || e.target.closest("[data-vclaimed]")) {
      const cid = e.target.closest("[data-vclaimed]")?.dataset.vclaimed;
      sh.close(null); await claimDialog(o, cid ? CLAIMS.find((c) => c.id === cid) : null); loadOrders(); orderView(oid); return;
    }
    if (e.target.closest("[data-vrcpt]")) { const f = await invoicePick(false); if (f.length && await invoiceAttachUnread(oid, await f[0].arrayBuffer())) { await refresh(); loadOrders(); again(); } return; }
    if (e.target.closest("[data-vinv]")) { const f = await invoicePick(false); if (f.length) { sh.close(null); await invoiceRun(f, oid, d.orders); orderView(oid); } return; }
    if (e.target.closest("[data-vinvdel]")) {
      if (!await ask(L(shop ? "Remove the receipt from this purchase? Everything else stays as it is." : "Remove the invoice from this order? Prices, shipping and credits stay as they are."), { title: L(shop ? "Remove receipt" : "Remove invoice"), danger: true, ok: L("Remove") })) return;
      try { await api(`api/orders/${encodeURIComponent(oid)}/invoice`, { method: "DELETE" }); toast(L(shop ? "Receipt removed" : "Invoice removed")); loadOrders(); again(); } catch (err) { toast(tr(err.message)); }
      return;
    }
    const ag = e.target.closest("[data-vagain]");
    if (ag) {                               // once: tapped twice, every color would be on the list twice as often
      if (ag.disabled) return;
      ag.disabled = true;
      try { const r = await api(`api/orders/${encodeURIComponent(oid)}/again`, { method: "POST", body: {} }); insights = r; drawInsights(); drawCatalog();
        toast(Lp(r.added, "{0} spool put on the shopping list", "{0} spools put on the shopping list")); } catch (err) { ag.disabled = false; toast(tr(err.message)); }
      return;
    }
    if (e.target.closest("[data-vshedit]")) { sh.close(null); return shopDialog(o); }
    if (e.target.closest("[data-vedit]")) {
      sh.close(null);
      // an order with filament: the same window as recording it (colors, numbers, refill); without: the short form
      if (!cat) return editOrderDialog(o, d.credits);
      try { const r = await api(`api/orders/${encodeURIComponent(oid)}/lines`); orderDialog({ order: r.order, lines: r.lines, extra: r.extra, balance: d.credits }); } catch (err) { toast(tr(err.message)); }
      return;
    }
    if (e.target.closest("[data-vdel]")) {
      const k = (insights?.shopping?.noted || []).filter((p) => p.state === "ordered" && p.order === oid).reduce((a, p) => a + p.qty, 0);
      const parts = [shop ? L("Delete this purchase?") : L("Delete this order? The credits balance goes back as before."), other ? "" : L("Spools that have arrived stay in the stock with their price."),
        o.invoice ? L("The attached PDF is deleted too.") : "", CLAIMS.some((c) => c.order === oid) ? L("Its complaints are deleted too.") : "",
        k ? Lp(k, "{0} spool is still on the way. Should it go back on the shopping list?", "{0} spools are still on the way. Should they go back on the shopping list?") : ""].filter(Boolean);
      const v = await ask(parts.map((x) => `<p>${esc(x)}</p>`).join(""), { block: true, title: L("Delete order"), danger: true,
        ...(k ? { ok: L("Delete, back on the list"), extra: [{ label: L("Delete everything"), value: "all", danger: true }], cls: "ordel" } : { ok: L("Delete") }) });
      if (!v) return;
      try { await api(`api/orders/${encodeURIComponent(oid)}${k && v !== "all" ? "?keep=true" : ""}`, { method: "DELETE" }); sh.close(null); await after(); toast(L("Order deleted")); } catch (err) { toast(tr(err.message)); }
    }
  };
}
async function loadPrices() {
  try { [priceRows, delivRows] = await Promise.all([api("api/prices"), api("api/deliveries")]); } catch (e) { return; }
  drawPrices(); drawOptSums();
}
function drawPrices() {
  const pb = $("#pricebox"), db = $("#delivbox"); if (!pb || !db || !priceRows) return;
  const cur = esc(CUR());
  pb.innerHTML = priceRows.length ? `<div class="optgrid prices">${priceRows.map((r) => `<span>${esc(r.name)} <span class="sub">${Lp(r.spools, "{0} spool", "{0} spools")}${r.paid ? " · " + L("paid avg. {0}", money(r.avg_paid)) : ""}</span></span><span class="inline"><input data-price="${r.id}" inputmode="decimal" data-money value="${esc(priceEdit[r.id] ?? priceStr(r.price))}" placeholder="–"> ${cur}</span>`).join("")}</div>
      <div class="actions"><button class="primary" id="pricesave">${L("Save prices")}</button></div>` : `<p class="sub">${L("Lines appear here as soon as you have spools of them.")}</p>`;
  db.innerHTML = (delivRows || []).length ? `<div class="optgrid prices">${delivRows.slice(0, delivAll ? 999 : 8).map((r, i) => `<span>${esc(dateShort(r.day))} · ${esc(r.line)} <span class="sub"><span class="nobr">${Lp(r.spools, "{0} spool", "{0} spools")}</span>${r.mixed ? " · " + L("different prices") : ""}</span> <button class="small rfbtn${r.refill ? " on" : ""}" data-delrf="${i}" aria-pressed="${r.refill}" title="${esc(L("Bought as refills (without spool)? Refills are compared separately in the price history."))}">${L("Refill")}</button></span><span class="inline"><input data-deliv="${i}" inputmode="decimal" data-money value="${esc(delivEdit[dkey(r)] ?? priceStr(r.price))}" placeholder="${r.mixed ? "…" : r.line_price != null ? esc(priceStr(r.line_price)) : "–"}"> ${cur}</span>`).join("")}</div>
      <div class="actions"><button class="primary" id="delivsave" ${Object.keys(delivEdit).length ? "" : "disabled"}>${L("Save prices")}</button>${delivRows.length > 8 ? `<button class="small" id="delivall">${delivAll ? L("Show less") : L("Show all {0}", delivRows.length)}</button>` : ""}</div>`
    : `<p class="sub">${L("No spools with a received date yet.")}</p>`;
  pb.querySelectorAll("[data-price]").forEach((inp) => (inp.oninput = () => { priceEdit[inp.dataset.price] = inp.value; }));
  const da = $("#delivall"); if (da) da.onclick = () => { delivAll = !delivAll; drawPrices(); };
  db.querySelectorAll("[data-delrf]").forEach((b) => (b.onclick = async () => {
    const r = delivRows[Number(b.dataset.delrf)];
    try { await api("api/deliveries", { method: "PUT", body: { day: r.day, line_id: r.line_id, refill: r.refill, set_refill: !r.refill } }); }
    catch (e) { toast(tr(e.message)); return; }
    const k = dkey(r); if (k in delivEdit) { delivEdit[dkey({ ...r, refill: !r.refill })] = delivEdit[k]; delete delivEdit[k]; }      // a typed price goes along
    toast(r.refill ? L("Marked as spools") : L("Marked as refills"));
    [delivRows, priceRows] = await Promise.all([api("api/deliveries"), api("api/prices")]); drawPrices();
  }));
  // edits are kept until "Save prices" (also across "Show all"), nothing is saved on leaving the field
  db.querySelectorAll("[data-deliv]").forEach((inp) => (inp.oninput = () => {
    const r = delivRows[Number(inp.dataset.deliv)], k = dkey(r);
    if (inp.value.trim() === priceStr(r.price)) delete delivEdit[k]; else delivEdit[k] = inp.value;
    $("#delivsave").disabled = !Object.keys(delivEdit).length;
  }));
  const dsv = $("#delivsave");
  if (dsv) dsv.onclick = async () => {
    dsv.disabled = true;
    let n = 0;
    try {
      for (const [k, price] of Object.entries(delivEdit)) {
        const r = delivRows.find((x) => dkey(x) === k);
        if (!r) { delete delivEdit[k]; continue; }
        const res = await api("api/deliveries", { method: "PUT", body: { day: r.day, line_id: r.line_id, refill: r.refill, price: price.trim() } });
        n += res.updated; delete delivEdit[k];
      }
      toast(L("Price saved for {0}", Lp(n, "{0} spool", "{0} spools")));
    } catch (e) { toast(tr(e.message)); }
    [delivRows, priceRows] = await Promise.all([api("api/deliveries"), api("api/prices")]); drawPrices(); drawOptSums();
  };
  const ps = $("#pricesave");
  if (ps) ps.onclick = async () => {
    const items = [...pb.querySelectorAll("[data-price]")].map((i) => ({ id: Number(i.dataset.price), price: i.value.trim() }));
    try { priceRows = await api("api/prices", { method: "PUT", body: { items } }); Object.keys(priceEdit).forEach((k) => delete priceEdit[k]); drawPrices(); drawOptSums(); toast(L("Saved")); }
    catch (e) { toast(tr(e.message)); }
  };
}

