// Own brands
// ------------------------------------------------------------ custom brands
let brandData = null, brandEdit = null, colorEdit = null;   // colorEdit: color being changed { id, line_id, ... }
const hexOk = (v) => /^#?[0-9a-fA-F]{6}$/.test(String(v).trim());
const hexNorm = (v) => "#" + String(v).trim().replace(/^#/, "").toUpperCase();
// the look of an other-brand line or color: automatic, plain, or one of the tidy-up looks
const lookOpts = (cur, auto, pre = "") => [["", auto], ["plain", L("Plain / matte")], ...tidyLooks()].map(([k, t]) => `<option value="${k}"${(cur || "") === k ? " selected" : ""}>${esc(pre + t)}</option>`).join("");
const lookName = (k) => k === "plain" ? L("Plain / matte") : (tidyLooks().find((x) => x[0] === k) || [])[1] || "";
const countSub = (on) => on ? L("Empty spools of this line count for “Empty spools for refills”.") : L("Cardboard spools and spools no refill fits on don't count.");
// a color of one's own: one color, several (up to 8, shown as a gradient) or the ready rainbow. cols[line id] is what
// the row shows now, at = the color the HEX field belongs to
const RAINBOW = ["#E53935", "#FB8C00", "#FDD835", "#43A047", "#1E88E5", "#3949AB", "#8E24AA"], MAX_COLS = 8;
let colDraft = {};
const colKind = (cs) => cs.length < 2 ? "one" : cs.join() === RAINBOW.join() ? "rainbow" : "several";
function colPick(id) {
  const d = colDraft[id], k = colKind(d.cols), n = d.cols.length;
  return `<span class="seg on-always colkind" role="group" aria-label="${esc(L("Color"))}">${[["one", L("One color")], ["several", L("Several")], ["rainbow", L("Rainbow")]].map(([v, x]) => `<button type="button" data-ckind="${v}" class="${k === v ? "on" : ""}" aria-pressed="${k === v}">${esc(x)}</button>`).join("")}</span>
    <span class="colstrip">${n > 1 ? `<span class="swatch colprev" style="${swBg({ colors: JSON.stringify(d.cols) })}" aria-hidden="true"></span>` : ""}${d.cols.map((h, i) => `<input type="color" data-chex="${i}" class="${n > 1 && i === d.at ? "on" : ""}" value="${esc(h.toLowerCase())}" aria-label="${esc(n > 1 ? L("Color {0}", i + 1) : L("Color"))}">`).join("")}${n > 1 && n < MAX_COLS ? `<button type="button" class="small colmore" data-cmore aria-label="${esc(L("Add another color"))}" title="${esc(L("Add another color"))}">+</button>` : ""}</span>
    <span class="colhex"><input class="hexin" data-chext value="${esc(d.cols[d.at].toUpperCase())}" maxlength="7" autocapitalize="characters" spellcheck="false" aria-label="HEX">${n > 1 ? `<button type="button" class="small" data-cless>${L("Remove")}</button>` : ""}</span>`;
}
function bindColPick(box, id) {
  // several colors are a block of their own when tidying up, whatever the line is ("Multi-color")
  const auto = box.closest(".addcolor")?.querySelector("[data-clook] option"); if (auto) auto.textContent = `${L("Finish")}: ${colDraft[id].cols.length > 1 ? L("Automatic") : L("Like the line")}`;
  const d = colDraft[id], txt = box.querySelector("[data-chext]"), prev = box.querySelector(".colprev");
  const draw = () => { box.innerHTML = colPick(id); bindColPick(box, id); };
  const set = (i, v) => { d.cols[i] = v; if (prev) prev.style.background = swBg({ colors: JSON.stringify(d.cols) }).replace("background:", "");
    const k = colKind(d.cols); box.querySelectorAll("[data-ckind]").forEach((b) => { b.classList.toggle("on", b.dataset.ckind === k); b.setAttribute("aria-pressed", b.dataset.ckind === k); }); };
  const act = (i) => { d.at = i; txt.value = d.cols[i]; txt.classList.remove("bad"); if (d.cols.length > 1) box.querySelectorAll("[data-chex]").forEach((x) => x.classList.toggle("on", +x.dataset.chex === i)); };
  box.querySelectorAll("[data-chex]").forEach((pk) => {
    const i = +pk.dataset.chex;
    pk.onclick = pk.onfocus = () => act(i);
    pk.oninput = () => { set(i, pk.value.toUpperCase()); act(i); };
  });
  txt.oninput = () => { const ok = hexOk(txt.value); txt.classList.toggle("bad", !!txt.value.trim() && !ok); if (ok) { set(d.at, hexNorm(txt.value)); box.querySelector(`[data-chex="${d.at}"]`).value = d.cols[d.at].toLowerCase(); } };
  const more = box.querySelector("[data-cmore]"); if (more) more.onclick = () => { d.cols.push(d.cols[d.cols.length - 1]); d.at = d.cols.length - 1; draw(); box.querySelector(`[data-chex="${d.at}"]`)?.focus(); };
  const less = box.querySelector("[data-cless]"); if (less) less.onclick = () => { d.cols.splice(d.at, 1); d.at = Math.min(d.at, d.cols.length - 1); draw(); };
  box.querySelectorAll("[data-ckind]").forEach((b) => (b.onclick = () => {
    const k = b.dataset.ckind, name = box.closest(".addcolor").querySelector("[data-cname]"); if (k === colKind(d.cols)) return;
    if (k === "rainbow") { if (d.cols.length === 1) d.one = d.cols[0]; d.cols = [...RAINBOW]; if (!name.value.trim()) name.value = L("Rainbow"); }
    else if (k === "one") { d.cols = [d.one || d.cols[0]]; if (name.value === L("Rainbow")) name.value = ""; }
    else { if (d.cols.length === 1) d.one = d.cols[0]; d.cols = d.cols.length > 1 ? d.cols.slice(0, 2) : [d.cols[0], "#FFFFFF"]; if (name.value === L("Rainbow")) name.value = ""; }
    d.at = 0; draw();
  }));
}
function colorRow(ln) {
  // one row per line to add a color, or to change the color picked above (color picker and HEX field stay in sync)
  const c = colorEdit?.line_id === ln.id ? colorEdit : null, many = c ? colsOf(c).map((x) => x.slice(0, 7)).filter(hexOk).slice(0, MAX_COLS).map(hexNorm) : [];
  colDraft[ln.id] = { cols: many.length > 1 ? many : [c?.hex ? hexNorm(c.hex.slice(0, 7)) : "#888888"], at: 0 };
  return `<div class="inline addcolor${c ? " editing" : ""}"><input data-cname="${ln.id}" placeholder="${esc(L("Color name"))}" value="${esc(c?.color_name || "")}">
    <span class="colpick" data-cpick="${ln.id}">${colPick(ln.id)}</span>
    <input data-csku="${ln.id}" placeholder="${esc(L("Item no. (optional)"))}" value="${esc(c?.sku || "")}">
    <select data-clook="${ln.id}" aria-label="${esc(L("Finish"))}" title="${esc(L("Finish"))}">${lookOpts(c?.look, L("Like the line"), L("Finish") + ": ")}</select>
    ${c ? `<button class="small primary" data-cadd="${ln.id}">${L("Save color")}</button><button class="small" data-ccancel>${L("Cancel")}</button>` : `<button class="small" data-cadd="${ln.id}">+ ${L("Color")}</button>`}</div>`;
}
async function loadBrands() { try { brandData = await api("api/brands"); } catch (e) { return; } drawBrands(); }
async function editBrandLine(lineId) {
  // jump to Options › Other brands with the line's form open (e.g. to enter the empty spool weight)
  panel = null; render(); highlight(null);
  openOpt("brandtool");
  if (!brandData) await loadBrands();
  const ln = brandData?.lines.find((x) => x.id == lineId);
  if (ln) { $(`[data-bedit="${ln.id}"]`)?.click(); }
  setTimeout(() => { const f = $("#bfSpool") || $("#brandtool"); f?.scrollIntoView({ block: "center", behavior: "smooth" }); f?.focus?.({ preventScroll: true }); }, 120);
}
// How own spools get an NFC sticker, in the order that works (shown after the first own line and via the help link)
function brandTagHelp() {
  ask(`<div class="cabhelp brandhelp">
    <p>${L("Spools from other brands usually have no tag PixxelSpool can read. With a cheap NFC sticker (NTAG213/215) they work just like Bambu spools: place them on the reader and PixxelSpool knows which spool it is.")}</p>
    <ol class="steps">
      <li>${L("<b>Add colors:</b> add the colors you have to the line you just created.")}</li>
      <li>${L("<b>Add the spool:</b> under “Add spool manually” choose brand, line and color. The spool gets its slot.")}</li>
      <li>${L("<b>Stick on a sticker:</b> put an NFC sticker on the spool, e.g. on the side.")}</li>
      <li>${L("<b>Link it:</b> place the sticker on the reader and pick the spool from the list. Or open the spool and tap “Add tag”.")}</li>
    </ol>
    <p class="sub">${L("From then on it's like a Bambu spool: place it on the reader to store it, take it out or see its details. Without a sticker, spools are simply managed by hand.")}</p>
  </div>`, { title: L("Own spools with NFC stickers"), block: true, noCancel: true, ok: L("Got it") });
}
function drawBrands() {
  const box = $("#brandbox"), d = brandData; if (!box || !d) return;
  const f = brandEdit;
  // saving or deleting a color redraws this list: what has been typed into the line's form stays
  if (f && drawBrands.form === f && $("#bfBrand")) Object.assign(f, { brand: $("#bfBrand").value, material: $("#bfMat").value, extra: $("#bfExtra").value, look: $("#bfLook").value,
    net_g: outW($("#bfNet").value) ?? "", spool_g: outW($("#bfSpool").value) ?? null, price: plainNum($("#bfPrice").value), dry_temp: outT($("#bfDryT").value) ?? null, dry_hours: $("#bfDryH").value,
    shop_url: $("#bfShop").value, count_empty: $("#bfCount").checked });
  drawBrands.form = f;
  const form = f ? `<div class="brandform">
      <div class="optgrid">
        <span class="sub">${L("Brand")}</span><input id="bfBrand" value="${esc(f.brand || "")}" placeholder="${esc(L("e.g. Sunlu, eSun, Polymaker …"))}">
        <span class="sub">${L("Material")}</span><select id="bfMat">${d.materials.map((m) => `<option ${m === f.material ? "selected" : ""}>${esc(m)}</option>`).join("")}</select>
        <span class="sub">${L("Suffix (optional)")}</span><input id="bfExtra" value="${esc(f.extra || "")}" placeholder="${esc(L("e.g. Silk, Matte, HS"))}">
        <span class="sub" title="${esc(L("For tidying up by color: which colors stand together as a block"))}">${L("Finish")}</span><select id="bfLook">${lookOpts(f.look, L("From the name"))}</select>
        <span class="sub">${L("Filament per spool")}</span><span class="inline"><input id="bfNet" type="number" inputmode="decimal" step="any" value="${inW(f.net_g ?? 1000)}"> ${WSYM()}</span>
        <span class="sub">${L("Empty spool weight")}</span><span class="inline"><input id="bfSpool" type="number" inputmode="decimal" step="any" value="${inW(f.spool_g)}" placeholder="${esc(WUNIT() === "oz" ? "6.3" : L("e.g. 180"))}"> ${WSYM()}</span>
        <span class="sub" title="${esc(L("Recommended retail price per spool"))}">${L("MSRP")}</span><span class="inline"><input id="bfPrice" inputmode="decimal" data-money value="${esc(priceStr(f.price))}" placeholder="19,99"> ${esc(CUR())}</span>
        <span class="sub">${L("Drying")}</span><span class="inline"><input id="bfDryT" type="number" inputmode="numeric" value="${inT(f.dry_temp)}" placeholder="${TUNIT() === "f" ? 131 : 55}"> ${TSYM()} <input id="bfDryH" type="number" inputmode="numeric" value="${f.dry_hours ?? ""}" placeholder="8"> h</span>
        <span class="sub">${L("Shop link (optional)")}</span><input id="bfShop" value="${esc(f.shop_url || "")}" placeholder="https://…">
      </div>
      <div class="optrow"><span>${L("Count empty spools")}<small class="ohint" id="bfCountSub">${esc(countSub(!!f.count_empty))}</small></span><label class="tgl"><input type="checkbox" role="switch" id="bfCount"${f.count_empty ? " checked" : ""} aria-label="${esc(L("Count empty spools"))}"><span class="tglui" aria-hidden="true"></span></label></div>
      <div class="actions"><button class="primary" id="bfSave">${L("Save")}</button><button id="bfCancel">${L("Cancel")}</button></div></div>` : "";
  const lines = d.lines.map((ln) => `<div class="brandline" data-line="${ln.id}">
      <div class="optrow"><b class="grow">${esc(ln.name)}</b><span class="inline"><button class="small" data-bedit="${ln.id}">${L("Edit")}</button><button class="small danger" data-bdel="${ln.id}">×</button></span></div>
      <p class="sub">${[ln.net_g ? `${fmtW(ln.net_g)}` : "", ln.look ? lookName(ln.look) : "", ln.spool_g != null ? L("spool {0} g", ln.spool_g) : "", ln.price != null ? L("MSRP {0}", money(ln.price)) : "", ln.dry_temp ? `${L("Drying")} ${fmtT(ln.dry_temp)}${ln.dry_hours ? "\u00a0/\u00a0" + ln.dry_hours + "\u00a0h" : ""}` : ""].filter(Boolean).join(" · ")}</p>
      <div class="bcolors">${ln.colors.map((c) => `<span class="chip${colorEdit?.id === c.id ? " editing" : ""}"><button class="chipedit" data-cedit="${c.id}" data-cline="${ln.id}" title="${esc(L("Edit color"))}">${sw(c)}${esc(c.color_name)}${c.sku ? ` <span class="sub">${esc(c.sku)}</span>` : ""}${c.look ? ` <span class="sub">${esc(lookName(c.look))}</span>` : ""}</button>${c.spools ? ` <span class="sub">· ${c.spools}</span>` : ` <button class="xbtn" data-cdel="${c.id}" title="${esc(L("Delete color"))}">×</button>`}</span>`).join("")}</div>
      ${colorRow(ln)}
    </div>`).join("");
  box.innerHTML = (d.lines.length ? lines : `<p class="sub">${L("No other brands yet.")}</p>`) + form +
    (f ? "" : `<div class="actions"><button id="bfNew">+ ${L("Add line")}</button><button class="small" id="bfHelp">${L("How do NFC stickers work?")}</button></div>`);
  const bh = $("#bfHelp"); if (bh) bh.onclick = brandTagHelp;
  const nb = $("#bfNew"); if (nb) nb.onclick = () => { brandEdit = { net_g: 1000, material: "PLA" }; drawBrands(); $("#bfBrand").focus(); };
  if (f) {
    $("#bfCount").onchange = (e) => { $("#bfCountSub").textContent = countSub(e.target.checked); };
    $("#bfCancel").onclick = () => { brandEdit = null; drawBrands(); };
    $("#bfSave").onclick = async () => {
      const body = { id: f.id, brand: $("#bfBrand").value, material: $("#bfMat").value, extra: $("#bfExtra").value, net_g: outW($("#bfNet").value) ?? "",
        spool_g: outW($("#bfSpool").value) ?? "", price: $("#bfPrice").value, dry_temp: outT($("#bfDryT").value) ?? "", dry_hours: $("#bfDryH").value, shop_url: $("#bfShop").value,
        look: $("#bfLook").value, count_empty: $("#bfCount").checked };
      const first = !f.id && !d.lines.length;   // the very first own line: explain stickers once
      try { await api("api/brands/line", { method: "POST", body }); brandEdit = null; await loadBrands(); loadProducts(); toast(L("Saved")); if (first) brandTagHelp(); }
      catch (e) { toast(tr(e.message)); }
    };
  }
  box.querySelectorAll("[data-bedit]").forEach((b) => (b.onclick = () => {
    const ln = d.lines.find((x) => x.id == b.dataset.bedit);
    const rest = ln.name.slice(ln.brand.length).trim(), mat = d.materials.filter((m) => rest === m || rest.startsWith(m + " ")).sort((a, z) => z.length - a.length)[0] || "Other";
    brandEdit = { ...ln, material: mat, extra: rest.slice(mat.length).trim() }; drawBrands();
  }));
  box.querySelectorAll("[data-bdel]").forEach((b) => (b.onclick = async () => {
    if (!await askConfirm(L("Delete the line with all its colors?"), { ok: L("Delete"), danger: true })) return;
    try { await api(`api/brands/line/${b.dataset.bdel}`, { method: "DELETE" }); await loadBrands(); loadProducts(); } catch (e) { toast(tr(e.message)); }
  }));
  box.querySelectorAll("[data-cpick]").forEach((x) => bindColPick(x, x.dataset.cpick));
  box.querySelectorAll("[data-cedit]").forEach((b) => (b.onclick = () => {
    const ln = d.lines.find((x) => x.id == b.dataset.cline), c = ln?.colors.find((x) => x.id == b.dataset.cedit); if (!c) return;
    colorEdit = colorEdit?.id === c.id ? null : { ...c, line_id: ln.id }; drawBrands();
    box.querySelector(`[data-cname="${ln.id}"]`)?.focus();
  }));
  box.querySelectorAll("[data-ccancel]").forEach((b) => (b.onclick = () => { colorEdit = null; drawBrands(); }));
  box.querySelectorAll("[data-cadd]").forEach((b) => (b.onclick = async () => {
    const id = b.dataset.cadd, name = box.querySelector(`[data-cname="${id}"]`).value, hx = box.querySelector(`[data-cpick="${id}"] [data-chext]`).value, cs = colDraft[id].cols;
    if (!hexOk(hx)) return toast(L("Please enter the color as HEX, e.g. #1A2B3C"));
    const body = { name, hex: cs[0], colors: cs.length > 1 ? cs : [], sku: box.querySelector(`[data-csku="${id}"]`).value, look: box.querySelector(`[data-clook="${id}"]`).value };
    if (colorEdit?.line_id == id) body.id = colorEdit.id; else body.line_id = Number(id);
    try { await api("api/brands/color", { method: "POST", body }); colorEdit = null; await loadBrands(); loadProducts(); toast(L("Saved")); }
    catch (e) { toast(tr(e.message)); }
  }));
  box.querySelectorAll("[data-cdel]").forEach((b) => (b.onclick = async () => {
    const id = +b.dataset.cdel, on = openOf(id) || orderedOf(id);
    if (!(await askConfirm(L("Delete this color?") + (on ? " " + L("It is on your shopping list or ordered and disappears there, too.") : ""), { ok: L("Delete") }))) return;
    try { await api(`api/brands/color/${b.dataset.cdel}`, { method: "DELETE" }); await loadBrands(); loadProducts(); } catch (e) { toast(tr(e.message)); }
  }));
}

