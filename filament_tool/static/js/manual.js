// Adding a spool by hand
let products = null, manLines = [];
const BAMBU_BRAND = "Bambu Lab";
async function loadProducts() {
  products = await api("api/products");
  try { manLines = (await api("api/brands")).lines; } catch (e) { manLines = []; }
  const brands = [...new Set(manLines.map((l) => l.brand))].sort();
  const cur = $("#manBrand").value;
  $("#manBrand").innerHTML = [BAMBU_BRAND, ...brands].map((b) => `<option>${esc(b)}</option>`).join("");
  if ([BAMBU_BRAND, ...brands].includes(cur)) $("#manBrand").value = cur;
  $("#manBrandRow").hidden = $("#manBrand").hidden = !brands.length;     // only needed once other brands exist
  fillManLines(); drawProject(); drawImgPick();
}
function fillManLines() {
  const b = $("#manBrand").value, cur = $("#manLine").value;
  const lines = b === BAMBU_BRAND ? [...new Set(products.filter((p) => !p.brand).map((p) => p.line))].sort()
    : manLines.filter((l) => l.brand === b).map((l) => l.name).sort();
  $("#manLine").innerHTML = lines.map((l) => `<option>${esc(l)}</option>`).join("");
  if (lines.includes(cur)) $("#manLine").value = cur;
  fillManColors();
}
function fillManColors() {
  const l = $("#manLine").value, list = products.filter((p) => p.line === l);
  $("#manColor").innerHTML = list.length
    ? list.map((p) => `<option value="${p.id}">${esc(cname(p))}${p.bambu_no ? " · " + esc(p.bambu_no) : ""}</option>`).join("")
    : `<option value="">${esc(L("No colors yet – add them under Other brands"))}</option>`;
  drawMan(); manPrefill();
}
// the window "Add spool manually": the chosen spool on top, every color of the line as a dot
function drawMan() {
  const id = Number($("#manColor").value), l = $("#manLine").value, list = (products || []).filter((p) => p.line === l), p = list.find((x) => x.id === id), dots = $("#mandots");
  $("#manroll").style.cssText = p ? swBg(p) : "";
  $("#manname").innerHTML = p ? title(p) : esc(l);
  const n = p ? allSpools().filter((s) => s.product_id === p.id).length : 0;
  $("#mansub").textContent = !p ? L("No colors yet – add them under Other brands") : [p.bambu_no, n ? L("you have {0}", n) : L("you have none yet")].filter(Boolean).join(" · ");
  setHtml(dots, list.map((x) => `<button type="button" data-mc="${x.id}" style="${swBg(x)}" title="${esc(cname(x))}" aria-label="${esc(cname(x))}"></button>`).join(""));
  dots.querySelectorAll("button").forEach((b) => { const on = Number(b.dataset.mc) === id; b.classList.toggle("on", on); b.setAttribute("aria-pressed", on); });
  $("#manAdd").disabled = !p;
}
$("#manBrand").onchange = fillManLines;
$("#manLine").onchange = fillManColors;
$("#mandots").onclick = (e) => { const b = e.target.closest("[data-mc]"); if (b) { $("#manColor").value = b.dataset.mc; drawMan(); manPrefill(); } };
$("#manWhere").onclick = (e) => { const b = e.target.closest("[data-mw]"); if (b) document.querySelectorAll("#manWhere button").forEach((x) => x.classList.toggle("on", x === b)); };
async function manPrefill() {
  // the line's standard price (Statistics) as suggestion; a price the user typed is kept
  const inp = $("#manPrice"), pid = $("#manColor").value;
  if (!pid || (inp.value.trim() && inp.dataset.auto !== inp.value)) return;
  try { const r = await api(`api/prices/last/${pid}?standard=1`); inp.value = r.price != null ? priceStr(r.price) : ""; inp.dataset.auto = inp.value; }
  catch (e) { /* no suggestion */ }
}
$("#manAdd").onclick = async (ev) => {
  if (!$("#manColor").value) return toast(L("Please choose a color"));
  const btn = ev.currentTarget; btn.disabled = true;      // a double tap adds one spool
  try { await manAdd(); } finally { btn.disabled = false; }
};
async function manAdd() {
  const pid = Number($("#manColor").value), inp = $("#manPrice");
  let from, price = inp.value.trim();
  if (await openOrder(pid)) {
    from = await askWhichOrder(pid); if (from === null) return;
    if (from && from.price != null && price === inp.dataset.auto) price = "";      // the standard price was only a suggestion
  }
  try {
    const sp = await api("api/spools/manual", { method: "POST", body: { product_id: $("#manColor").value, reserve: $("#manWhere .on").dataset.mw === "reserve", price,
      from_order: from === undefined ? undefined : !!from, order: from ? from.order || "" : undefined } });
    await refresh(); showView("storage");
    showSpool(sp, null, L("Added manually. Slot: <b>{0}</b>. Just scan it later and the tag will be linked.", esc(sp.slot_id)));
  } catch (e) { ask(e.message, { title: L("Spool not added"), noCancel: true, warn: true }); }
}
