// The page "Shopping"
// ------------------------------------------------------------ page "Shopping": on top the numbers (on the way, budget,
// credits) and what to do, below the orders, the shopping list, the suppliers and the spare parts. Its settings (minimum
// stock, prices, volume discount, budget) are in a window behind the button on the right
var ordData = null, shopCount = 0, shopTab = "";
const shopWarn = () => (PARTS || []).filter((p) => p.low || p.worn).length;
function drawShopTabs() {
  if (!shopTab) shopTab = pref("shopTab", "orders");
  if (!document.querySelector(`#shoptabs [data-shp="${CSS.escape(shopTab)}"]`)) shopTab = "orders";
  const cnt = { list: shopCount, parts: shopWarn() };
  document.querySelectorAll("#shoptabs [data-shp]").forEach((b) => {
    const on = b.dataset.shp === shopTab, n = cnt[b.dataset.shp] || 0; b.classList.toggle("on", on); b.setAttribute("role", "radio"); b.setAttribute("aria-checked", on);
    let c = b.querySelector(".ccnt"); if (!n) c?.remove(); else { if (!c) b.append(c = Object.assign(document.createElement("span"), { className: "ccnt" })); if (c.textContent !== String(n)) c.textContent = n; }
  });
  document.querySelectorAll("#shop [data-shpage]").forEach((p) => (p.hidden = p.dataset.shpage !== shopTab));
  chipInView($("#shoptabs"));
}
function shopGo(tab) {
  shopTab = tab; setPref("shopTab", tab);
  if (view !== "shop") showView("shop"); else { closeListDlg(true); drawShopTabs(); }
  window.scrollTo(0, 0);
}
document.querySelectorAll("#shoptabs [data-shp]").forEach((b) => (b.onclick = () => {
  if (shopTab === b.dataset.shp) return;
  shopTab = b.dataset.shp; setPref("shopTab", shopTab); drawShopTabs();
  const p = document.querySelector(`#shop [data-shpage="${shopTab}"]`); ordFitItems(p); fadeView(p);
}));
function drawShopKpis() {
  const box = $("#shopkpis"); if (!box) return;
  const sh = insights?.shopping || {}, ord = (sh.noted || []).filter((x) => x.state === "ordered"), goods = sh.goods_orders || [];
  const n = ord.reduce((a, p) => a + (p.qty || 1), 0), parcels = new Set(ord.filter((x) => x.parcel).map((x) => x.parcel.id)).size + goods.reduce((a, o) => a + o.parcels.length, 0);
  const orders = new Set(ord.map((x) => x.order || "")).size + goods.length;
  const tile = (go, ico, label, val, note, cls = "", more = "") => `<button type="button" class="shopkpi ${cls}" data-kgo="${go}"><span class="sub">${icon(ico)}<span>${esc(label)}</span></span><b>${val}</b>${more}<small class="sub">${esc(note)}</small></button>`;
  const way = tile("orders", "truck", L("Underway"), n ? esc(Lp(n, "{0} spool", "{0} spools")) : goods.length ? esc(Lp(goods.length, "{0} order", "{0} orders")) : "0",
    n || goods.length ? [n ? Lp(orders, "{0} order", "{0} orders") : "", parcels ? Lp(parcels, "{0} parcel", "{0} parcels") : L("Not shipped yet")].filter(Boolean).join(" · ") : L("Nothing ordered"));
  const b = ordData?.budget; let bud = "";
  if (b) {
    const lim = +b.budget > 0, pct = lim ? b.spent / b.budget * 100 : 0, left = b.budget - b.spent, month = new Date(b.month + "-01T12:00").toLocaleDateString(LANG, { month: "long" });
    bud = tile("budget", "cash", lim ? L("Budget for {0}", month) : L("Spent in {0}", month), esc(money(b.spent)),
      !lim ? L("Set a monthly budget") : (left >= 0 ? L("{0} left", money(left)) : L("{0} over budget", money(-left))), pct >= 100 ? "over" : pct >= 90 ? "near" : "",
      lim ? `<span class="budgetbar" role="progressbar" aria-label="${esc(L("{0} of {1}", money(b.spent), money(b.budget)))}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.min(100, Math.round(pct))}"><i style="width:${Math.min(100, pct).toFixed(1)}%"></i></span>` : "");
  }
  const cr = ordData ? ordData.credits : +SET().credits || 0, pend = ordData ? ordData.pending_sum : credPending();
  setHtml(box, way + bud + tile("credits", "tag", L("Bambu Lab credits"), credNum(cr), pend ? L("+{0} pending", credNum(pend)) : money(cr / 100)));
  // "Scan delivery": one order on its way starts right away, of several a menu lets you choose
  const gs = ordGroups(), sc = $("#shopScan"), name = (g) => { const p = g.items[0]; return p.order_date ? L("Order of {0}", dateShort(p.order_date)) : L("Marked as ordered"); };
  sc.hidden = !gs.length;
  setHtml(sc, !gs.length ? "" : gs.length === 1 ? `<button type="button" data-scan="0">${icon("scan")}<span>${L("Scan delivery")}</span></button>`
    : `<button type="button" class="morebtn" aria-haspopup="menu">${icon("scan")}<span>${L("Scan delivery")}</span></button><div class="menu" role="menu" hidden>${gs.map((g, i) => `<button type="button" role="menuitem" data-scan="${i}">${esc(name(g))}</button>`).join("")}</div>`);
  sc.querySelectorAll("[data-scan]").forEach((x) => (x.onclick = () => { const g = ordGroups()[+x.dataset.scan]; if (g) startDelivery(g.id, "", name(g)); }));
}
// "Underway": a single order opens, of several the running orders come into view and light up
function shopWay() {
  const ids = [...ordGroups(), ...(insights?.shopping?.goods_orders || [])].map((x) => x.id);
  if (ids.length === 1 && ids[0]) return orderView(ids[0]);
  shopGo("orders");
  const box = $(ids.length ? "#orders" : "#orderbox"); if (!box || box.hidden) return;
  const top = box.getBoundingClientRect().top - 84;
  if (top > innerHeight * 0.35) window.scrollTo({ top: scrollY + top, behavior: CALM.matches ? "auto" : "smooth" });
  box.animate([{ boxShadow: "0 0 0 0 transparent" }, { boxShadow: "0 0 0 3px var(--accent)", offset: 0.25 }, { boxShadow: "0 0 0 3px var(--accent)", offset: 0.6 }, { boxShadow: "0 0 0 0 transparent" }], { duration: 1500, easing: "ease-out" });
}
$("#shopkpis").addEventListener("click", (e) => {
  const go = e.target.closest("[data-kgo]")?.dataset.kgo;
  if (go === "orders") shopWay(); else if (go === "budget") openOpt("ordset"); else if (go === "credits") openOpt("credwin");
});
$("#shopNew").onclick = async () => {
  if ((insights?.shopping?.noted || []).some((p) => p.state !== "ordered" && p.state !== "soldout")) return orderDialog();
  if (await ask(L("An order is recorded from the shopping list, and it is empty. Put the colors on it first: tap + at a color."), { title: L("Record an order"), ok: L("To the colors") })) showView("catalog");
};
$("#shopAdd").onclick = () => shopDialog();
$("#invImport").onclick = async () => { const f = await invoicePick(true); if (f.length) invoiceRun(f, "", ordData?.orders || []); };
$("#ordHelp").onclick = () => ordHelp();
$("#shopGear").onclick = () => openWin($("#shopset"));
async function loadOrders() {
  const box = $("#orderbox"), cb = $("#creditbox"); if (!box) return;
  $("#spacewarn").checked = SET().space_warn !== false;
  $("#invauto").checked = !!SET().invoice_auto;
  $("#invremind").checked = SET().invoice_remind !== false;
  if (document.activeElement !== $("#budgetIn")) $("#budgetIn").value = +SET().budget ? priceStr(+SET().budget) : "";
  loadSups(); loadParts();                    // suppliers count purchases and complaints, spare parts come from orders
  let d; try { d = await api("api/orders"); } catch (e) { return; }
  if (!products) await loadProducts().catch(() => {});
  // pending credits, those of one day together
  const due = new Map();
  (d.pending || []).forEach((x) => { const g = due.get(x.due || "") || { n: 0, sum: 0 }; g.n++; g.sum += x.credits; due.set(x.due || "", g); });
  const rows = [...due].sort((a, b) => (a[0] || "9999").localeCompare(b[0] || "9999"));
  const stat = (v, label, sub) => `<div><b>${credNum(v)}</b><span>${esc(label)}</span><small>${esc(sub)}</small></div>`;
  cb.innerHTML = `<div class="optcard">
      <div class="crstats">${stat(d.credits, L("Available"), money(d.credits / 100))}${stat(d.pending_sum, L("Pending"), money(d.pending_sum / 100))}${stat(d.redeemed, L("Redeemed"), money(d.redeemed / 100))}</div>
      ${rows.map(([day, g]) => `<div class="optrow"><span>+${credNum(g.sum)}<small class="ohint">${esc(Lp(g.n, "{0} order", "{0} orders"))}</small></span><span class="sub">${esc(day ? L("expected on {0}", dateShort(day)) : L("14 days after delivery"))}</span></div>`).join("")}
      ${d.early ? `<div class="crnote">${esc(L("{0} of the available credits come from recent orders. Bambu Lab probably still lists them as pending: compare the numbers once.", credNum(d.early)))}</div>` : ""}
      <div class="optfoot"><button class="small${d.early ? " primary" : ""}" id="credCmp">${L("Compare with Bambu Lab")}</button><button class="small" id="credHist">${L("Paste history")}</button></div>
    </div><p class="sub credfoot">${L("100 credits = 1 {0}. What you earn with an order is added 14 days after delivery.", CUR())}</p>`;
  const row = ordRow;
  // what is still on its way stands above with its parcels, here the rest
  const way = new Set([...(insights?.shopping?.noted || []).filter((x) => x.state === "ordered").map((x) => x.order || ""), ...(insights?.shopping?.goods_orders || []).map((x) => x.id)]);
  const list = d.orders.filter((o) => !way.has(o.id)).slice(0, 8);
  ordData = d; drawShopKpis();
  CLAIMS = d.claims || [];
  box.innerHTML = `${openClaims(d.orders)}<div class="ordhead"><h3>${L(way.size ? "Earlier orders" : "Orders")}</h3>${d.orders.length > list.length ? `<button class="small" id="ordMore">${L("Show all ({0})", d.orders.length)}</button>` : ""}</div>
    <div class="optcard ordlist">${list.map(row).join("") || `<p class="sub crnote">${L(d.orders.length ? "All your orders are still on their way." : "No orders yet. Put colors on the shopping list and record the order, or import an invoice.")}</p>`}</div>`;
  if ($("#ordMore")) $("#ordMore").onclick = () => ordArchive(d);
  $("#credCmp").onclick = () => credReconcile(d);
  $("#credHist").onclick = () => credHistory();
  box.querySelectorAll("[data-oopen]").forEach((b) => (b.onclick = () => orderView(b.dataset.oopen)));
  box.querySelectorAll("[data-claimopen]").forEach((b) => (b.onclick = async () => {
    const c = CLAIMS.find((x) => x.id === b.dataset.claimopen), o = c && d.orders.find((x) => x.id === c.order);
    if (o && await claimDialog(o, c)) loadOrders();
  }));
  ordFitItems(box);
  if (ordArc) ordArcDraw(d);                  // the orders window, when open, shows the change too
}
// the "i" at Orders: the whole system in five cards (recording, arrival, credits, invoices, search)
function ordHelp() {
  const card = (ico, t, txt) => `<div class="advcard ordhelpc"><span class="advico" aria-hidden="true">${icon(ico)}</span><div class="grow"><b>${esc(t)}</b><p class="sub">${esc(txt)}</p></div></div>`;
  const sh = ordSheet(L("How orders, credits and invoices work"), esc(L("PixxelSpool keeps track of what your filament really cost: from the order to the spool in the AMS.")),
    `<div class="ordhelp">
      ${card("list", L("1. Record the order"), L("Tick the colors on the shopping list and choose “Record an order”. Enter the prices per line as in the cart, shipping, redeemed credits and store credit. PixxelSpool works out the price of every spool."))}
      ${card("truck", L("2. Spools arrive"), L("When you scan a new spool, PixxelSpool sees that it comes from the order and gives it its price. Once everything has arrived, the delivery day is set."))}
      ${card("cash", L("3. Credits"), L("100 credits = 1 {0}. What you earn with an order is pending first and becomes available 14 days after delivery. Credits you redeem are taken off when you record the order. “Compare with Bambu Lab” takes the numbers of the credits page, “Paste history” the credits of every order, rewards and vouchers.", CUR()))}
      ${card("file", L("4. Invoices"), L("The PDF invoice of the Bambu Lab store checks prices, shipping and credits and takes over what you paid. “Import invoices” also adds past orders; a printer or accessories on the same invoice become an order without filament. Green: invoice read. Orange: PDF attached but not read."))}
      ${card("box", L("5. Printers, accessories, spare parts"), L("Orders without filament count too: a printer, nozzles, build plates or spare parts. Import the invoice: every item is listed with its count and price and can be changed under “Edit”. Until it has arrived, the order waits under “Running orders” with its parcel; “To spare parts” takes its items into your spare parts stock."))}
      ${card("store", L("Bought elsewhere?"), L("“Other shop” records a purchase from another shop: choose the spools that are here already, enter what you paid, attach a receipt if you like. Things without filament fit in too."))}
      ${card("search", L("6. Find orders"), L("“Show all” opens every order with a search: order or invoice number, date or month, color, item or amount."))}
    </div>`, `<span class="grow"></span><button class="primary" data-ox>${esc(L("Got it"))}</button>`, "ordhelpdlg");
  sh.wrap.addEventListener("click", (e) => { if (e.target === sh.wrap || e.target.closest("[data-ox]")) sh.close(null); });
}
// what an order without filament holds, in one row: as many whole things as fit, then "…"
function ordFitItems(root) {
  root.querySelectorAll("[data-oitems]").forEach((el) => {
    const sep = ", ", all = el.dataset.oitems.split(sep).filter(Boolean);
    const show = (k) => { const txt = all.slice(0, k).join(sep) + (k < all.length ? sep + "…" : ""); el.textContent = L("Other: {0}", txt); };
    let k = all.length;
    show(k);
    while (k > 1 && el.scrollWidth > el.clientWidth + 1) show(--k);
  });
}
addEventListener("resize", () => document.querySelectorAll(".ordlist").forEach(ordFitItems));
// "Show all": every order in a window like the print archive, numbers on top, a filter and a search below
// (order or invoice number, date or month, color, item, amount)
let ordArc = null;
function ordArchive(d) {
  if (ordArc) return ordArcDraw(d);
  const sh = ordSheet(L("Orders"), esc(L("All your orders and purchases. Search by order or invoice number, shop, date, color or item.")), `<div class="ordarc"></div>`,
    (() => { const ys = [...new Set((d.orders || []).map((o) => String(o.date || "").slice(0, 4)).filter((y) => /^\d{4}$/.test(y)))].sort().reverse();
      return ys.length ? `<span class="sub oexplbl">${esc(L("Receipts and list of a year"))}</span><select data-oyear aria-label="${esc(L("Year"))}">${ys.map((y) => `<option>${y}</option>`).join("")}</select><button data-oexp>${icon("download")} ${L("Export")}</button><span class="grow"></span><button class="primary" data-ox>${L("Close")}</button>` : ""; })(),
    "ordarcdlg");
  ordArc = { sh, q: "", kind: "", d };
  sh.wrap.addEventListener("click", (e) => {
    if (e.target.closest("[data-oexp]")) {
      const y = sh.wrap.querySelector("[data-oyear]").value, a = document.createElement("a");
      a.href = `api/orders/export/${y}.zip`; a.download = `pixxelspool-receipts-${y}.zip`; document.body.append(a); a.click(); a.remove();
      toast(L("Export of {0} is downloading", y)); return;
    }
    if (e.target === sh.wrap || e.target.closest("[data-ox]")) sh.close(null);
  });
  sh.then(() => { ordArc = null; });
  ordArcDraw(d);
  if (matchMedia("(pointer: fine)").matches) requestAnimationFrame(() => sh.wrap.querySelector("[data-ordq]")?.focus());
}
function ordHay(o) {
  const day = String(o.date || "").slice(0, 10), t = new Date(day + "T12:00:00");
  const month = isNaN(t) ? "" : t.toLocaleDateString(LOCALE, { month: "long", year: "numeric" });
  const items = (o.items || []).flatMap((i) => { const p = (products || []).find((x) => String(x.id) === String(i.id)); return [i.name, p?.bambu_no, p?.code]; });
  return [o.id, o.shop_no, o.invoice?.no, o.name, o.shop, ...CLAIMS.filter((c) => c.order === o.id).flatMap((c) => [c.ticket, L("Complaint")]), o.kind === "shop" ? L("Other shop") : "", dateShort(day), day, month, o.total != null ? money(o.total) : "", ...items]
    .filter((x) => x != null && x !== "").join(" ").replace(/\s+/g, " ").toLowerCase();
}
function ordArcDraw(d) {
  if (!ordArc) return;
  ordArc.d = d;
  const box = ordArc.sh.wrap.querySelector(".ordarc"), os = d.orders || [];
  const n = (o) => (o.items || []).reduce((a, i) => a + i.qty, 0), fil = os.filter((o) => o.kind !== "other" && n(o));
  const spent = os.reduce((a, o) => a + (+o.total || 0), 0), spools = fil.reduce((a, o) => a + n(o), 0);
  const filSpent = fil.reduce((a, o) => a + (+o.total || 0) - (+o.goods || 0), 0), first = os.map((o) => String(o.date).slice(0, 10)).sort()[0];
  const earned = os.reduce((a, o) => a + (+o.credits_earned || 0), 0), used = os.reduce((a, o) => a + (+o.credits_used || 0), 0);
  const kinds = [["", L("All")], ["filament", L("Filament")], ["other", L("Other")], ["noinv", L("Without invoice")]];
  box.innerHTML = `<div class="kpis arckpis">
      ${kTile(L("Orders"), os.length, "", L("{0} with an invoice", os.filter((o) => o.invoice).length))}
      ${kTile(L("Spent"), money(spent), "", first ? L("since {0}", dateShort(first)) : "")}
      ${kTile(L("Spools"), spools, "", spools ? L("{0} per spool on average", money(filSpent / spools)) : "")}
      ${kTile(L("Credits earned"), "+" + credNum(earned), "", L("{0} redeemed", credNum(used)))}
    </div>
    <div class="arcbar"><span class="seg on-always" role="radiogroup" aria-label="${esc(L("Show"))}">${kinds.map(([k, t]) => `<button type="button" class="${ordArc.kind === k ? "on" : ""}" role="radio" aria-checked="${ordArc.kind === k}" data-ordk="${k}">${esc(t)}</button>`).join("")}</span>
      <label class="arcsearch">${icon("search")}<input type="search" data-ordq value="${esc(ordArc.q)}" placeholder="${esc(L("Search"))}" aria-label="${esc(L("Search"))}" autocomplete="off"></label></div>
    <div class="optcard ordlist"></div>`;
  box.querySelectorAll("[data-ordk]").forEach((b) => (b.onclick = () => {
    ordArc.kind = b.dataset.ordk;
    box.querySelectorAll("[data-ordk]").forEach((x) => { x.classList.toggle("on", x === b); x.setAttribute("aria-checked", String(x === b)); });
    ordArcList();
  }));
  box.querySelector("[data-ordq]").oninput = (e) => { ordArc.q = e.target.value; ordArcList(); };
  ordArcList();
}
function ordArcList() {
  const list = ordArc?.sh.wrap.querySelector(".ordarc .ordlist"); if (!list) return;
  const words = ordArc.q.trim().toLowerCase().split(/\s+/).filter(Boolean), k = ordArc.kind;
  const os = (ordArc.d.orders || []).filter((o) => (!k || (k === "other" ? o.kind === "other" || +o.goods > 0 : k === "filament" ? o.kind !== "other" && (o.items || []).length > 0 : !o.invoice))
    && (!words.length || ((h) => words.every((w) => h.includes(w)))(ordHay(o))));
  list.innerHTML = os.map(ordRow).join("") || `<p class="sub crnote">${esc(L("Nothing found."))}</p>`;
  list.querySelectorAll("[data-oopen]").forEach((b) => (b.onclick = () => orderView(b.dataset.oopen)));
  ordFitItems(list);
}
// a purchase from another shop: its shop, its spools or what else, the sum
function ordShopRow(o) {
  const n = (o.items || []).reduce((a, i) => a + i.qty, 0);
  const ps = (o.items || []).map((i) => (products || []).find((p) => String(p.id) === String(i.id))).filter(Boolean);
  const what = [o.shop, n ? Lp(n, "{0} spool", "{0} spools") : "", o.name || ""].filter(Boolean).join(" · ");
  return `<button type="button" class="ordrow" data-oopen="${esc(o.id)}"><span class="ohead"><b>${esc(dateShort(o.date))}</b><span class="oinvtag oshop">${L("Other shop")}</span>${claimTag(o.id)}
      <small class="ohint oxline"><span class="oitems">${esc(what)}</span></small></span>
      ${ps.length ? `<span class="osw" aria-hidden="true">${ps.slice(0, 8).map((p) => sw(p)).join("")}</span>` : ""}
      <b class="otot">${money(o.total)}</b>${CHEV}</button>`;
}
