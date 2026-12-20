// Prices, credits, editing an order, invoices
// ------------------------------------------------------------ prices (Options › Manage stock)
const priceEdit = {};   // unsaved prices of lines: line id -> text
const delivEdit = {};   // unsaved delivery prices: "day|line_id" -> text
const dkey = (r) => `${r.day}|${r.line_id}|${r.refill ? 1 : 0}`;
const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const credNum = (n) => (+n || 0).toLocaleString(NUMLOC());
const credInt = (v) => parseInt(String(v || "").replace(/[.,'’\s]/g, ""), 10) || 0;     // BES-7: "1.000" credits are 1000
// the order windows share one look, that of "Record an order": a sheet with ×, title and intro, tiles, a sum card
function ordSheet(head, intro, body, actions, cls = "") {
  const wrap = document.createElement("div"); wrap.className = "dlgwrap";
  wrap.innerHTML = `<div class="dlg orderdlg ordnew ${cls}" role="dialog" aria-modal="true" aria-label="${esc(head)}">
    <button type="button" class="sheetx" data-ox aria-label="${esc(L("Close"))}">×</button>
    <h3>${esc(head)}</h3>${intro ? `<p class="sub">${intro}</p>` : ""}${body}${actions ? `<div class="actions">${actions}</div>` : ""}</div>`;
  document.body.append(wrap);
  requestAnimationFrame(() => wrap.classList.add("in"));
  let after = null;
  const key = (e) => { if (e.key === "Escape" && !document.querySelector("body > .pickmenu") && [...document.querySelectorAll(".dlgwrap")].pop() === wrap) { e.preventDefault(); e.stopPropagation(); close(null); } };
  const close = (v) => { document.removeEventListener("keydown", key, true); wrap.classList.remove("in"); setTimeout(() => wrap.remove(), 180); after?.(v); };
  document.addEventListener("keydown", key, true);
  return { wrap, close, then: (f) => { after = f; } };
}
const kTile = (label, val, cls = "", note = "") => `<div class="kpi kview ${cls}"><span class="sub">${esc(label)}</span><b>${val}</b>${note ? `<small class="sub">${esc(note)}</small>` : ""}</div>`;
// an amount as typed ("1.234,50", "1,234.50", "19,99 €") as a plain number text with a point; like brands.plain_number
function plainNum(v) {
  const t = String(v ?? "").replace(/[\s\u00a0\u202f'’€$£]|CHF|EUR|USD|GBP/gi, "");
  if (t.includes(",") && t.includes(".")) { const dec = t.lastIndexOf(",") > t.lastIndexOf(".") ? "," : "."; return t.split(dec === "," ? "." : ",").join("").replace(",", "."); }
  if (/^-?[1-9]\d{0,2}([.,])\d{3}(\1\d{3})*$/.test(t)) return t.replace(/[.,]/g, "");
  return t.replace(",", ".");
}
const numOf = (v) => { const n = parseFloat(plainNum(v)); return isFinite(n) ? n : 0; };
// a few number and date fields as tiles; resolves their values by id, null when cancelled
function fieldsAsk(title, intro, fields, o = {}) {
  return new Promise((done) => {
    const body = `<div class="kpis ordkpis oa-kpis">${fields.map((f) => `<label class="kpi${f.wide ? " odate" : ""}"><span class="sub">${esc(f.label)}</span>
      <span class="kin"><input id="${f.id}" ${f.type === "date" ? `type="date" max="${todayIso()}"` : 'inputmode="numeric"'} value="${esc(f.value)}"></span></label>`).join("")}</div>
      ${o.note ? `<p class="sub ordhint">${esc(o.note)}</p>` : ""}`;
    const sh = ordSheet(title, esc(intro), body, `<span class="grow"></span><button data-ox>${L("Cancel")}</button><button class="primary" data-ook>${esc(o.ok || L("Save"))}</button>`, "ordsmall");
    sh.then(done);
    const vals = () => Object.fromEntries(fields.map((f) => [f.id, sh.wrap.querySelector("#" + f.id)?.value ?? ""]));
    sh.wrap.onclick = (e) => { if (e.target === sh.wrap || e.target.closest("[data-ox]")) return sh.close(null); if (e.target.closest("[data-ook]")) sh.close(vals()); };
    sh.wrap.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.matches("input")) { e.preventDefault(); sh.close(vals()); } });
    // the first number field: a date field would open the date picker on a phone right away
    requestAnimationFrame(() => sh.wrap.querySelector(`#${(fields.find((f) => f.type !== "date") || fields[0]).id}`)?.select());
  });
}
// take over the numbers of Bambu Lab's credits page
async function credReconcile(d) {
  const v = await fieldsAsk(L("Compare with Bambu Lab"), L("Enter the numbers from the credits page in the Bambu Lab shop. PixxelSpool works out which orders are still pending there."), [
    { id: "crAv", label: L("Available"), value: credNum(d.credits) }, { id: "crPe", label: L("Pending"), value: credNum(d.pending_sum) },
    { id: "crRe", label: L("Redeemed in total"), value: credNum(d.redeemed), wide: true }], { ok: L("Apply") });
  if (!v) return;
  try {
    const r = await api("api/credits", { method: "POST", body: { available: v.crAv.replace(/[.\s]/g, ""), pending: v.crPe.replace(/[.\s]/g, ""), redeemed: v.crRe.replace(/[.\s]/g, "") } });
    await refresh(); loadOrders(); drawInsights();
    if (r.missing > 0) await ask(L("{0} pending credits belong to no order recorded here. Paste the credit history from the Bambu Lab shop: it assigns them to their orders and rewards.", credNum(r.missing)), { title: L("Numbers applied"), info: true, ok: L("OK") });
    else toast(L("Saved"));
  } catch (e) { toast(tr(e.message)); }
}
// the credit history of the Bambu Lab shop, copied and pasted: what each order really earned (promotions too),
// rewards and coupons. The three numbers are compared separately (credReconcile).
function credHistory() {
  const sh = ordSheet(L("Credit history from Bambu Lab"), esc(L("PixxelSpool takes over the credits of each order, also from promotions, and adds rewards and coupons.")),
    `<ol class="chsteps"><li>${L("In the Bambu Lab shop open Account › Credits and there the tab “Recent activity”.")}</li><li>${L("Select the whole page (Cmd+A on a Mac, Ctrl+A on Windows), copy it and paste it below. PixxelSpool picks out the entries by itself.")}</li><li>${L("Does the list have several pages (1, 2 … below it)? Open the next page, copy it the same way and paste it below the first one.")}</li></ol>
    <textarea id="chText" rows="10" class="chtext" placeholder="${esc(L("Paste the copied pages here"))}" aria-label="${esc(L("Credit history"))}"></textarea>`,
    `<span class="grow"></span><button data-ox>${L("Cancel")}</button><button class="primary" data-chgo>${L("Apply")}</button>`, "ordsmall credhist");
  const w = sh.wrap;
  w.addEventListener("click", async (e) => {
    if (e.target === w || e.target.closest("[data-ox]")) return sh.close(null);
    if (!e.target.closest("[data-chgo]")) return;
    try {
      const r = await api("api/credits/history", { method: "POST", body: { text: w.querySelector("#chText").value } });
      sh.close(null); await refresh(); loadOrders();
      const lines = [Lp(r.orders, "{0} order updated", "{0} orders updated"), Lp(r.added, "{0} entry without an order added", "{0} entries without an order added")];
      if (r.unknown.length) lines.push(Lp(r.unknown.length, "{0} order not found here", "{0} orders not found here") + ": " + r.unknown.join(", "));
      await ask(lines.map(esc).join("<br>") + `<span class="dlgnote">${esc(L("Compare the three numbers with Bambu Lab too, so the balance is right."))}</span>`, { html: true, title: L("Credit history applied"), noCancel: true });
    } catch (err) { toast(tr(err.message)); }
  });
  if (matchMedia("(pointer: fine)").matches) requestAnimationFrame(() => w.querySelector("#chText")?.focus());
}
// #170: credits earned with orders, not booked yet (Bambu Lab adds them 14 days after delivery)
const credPending = () => (SET().orders || []).filter((o) => o.credits_booked === false).reduce((a, o) => a + (+o.credits_earned || 0), 0);
// #64: orders and Bambu Lab credits (page Shopping)
// correct a recorded order: day, price of each line, shipping, credits; the price per spool is shared out again
// one line without filament to type in: name, count, price (order without filament, purchase from another shop)
const gRow = (g = {}) => `<li class="gline"><span class="gico" aria-hidden="true">${icon("box")}</span><input class="gname" value="${esc(g.name || "")}" placeholder="${esc(L("e.g. camera, build plate"))}" aria-label="${esc(L("Name"))}" autocomplete="off">
      <input class="gqty" type="number" min="1" max="999" value="${g.qty || 1}" aria-label="${esc(L("Quantity"))}"><span class="sub">×</span>
      <input class="gp" inputmode="decimal" data-money value="${g.total != null ? esc(priceStr(g.total)) : ""}" placeholder="–" aria-label="${esc(L("Price for this line"))}"><span class="sub">${esc(CUR())}</span>
      <button type="button" class="small gdel" data-gdel aria-label="${esc(L("Remove"))}">✕</button></li>`;
async function editOrderDialog(o, balance) {
  const other = o.kind === "other", items = o.items || [];
  // an order without filament: its items line by line (name, count, price), they can be changed, added and taken out
  let goods = [];
  if (other && (o.name || +o.subtotal)) { try { goods = (await api(`api/orders/${encodeURIComponent(o.id)}/goods`)).lines; } catch (e) { goods = []; } }
  const num = numOf;
  const wrap = document.createElement("div"); wrap.className = "dlgwrap";
  const prod = (i) => (products || []).find((p) => String(p.id) === String(i.id));
  const tile = (label, input, unit = "", cls = "", tip = "") => `<label class="kpi ${cls}"${tip ? ` title="${esc(tip)}"` : ""}><span class="sub">${label}</span><span class="kin">${input}${unit ? `<span>${esc(unit)}</span>` : ""}</span></label>`;
  const tiles = `<div class="kpis ordkpis oa-kpis">
      ${tile(L("Ordered on"), `<input type="date" id="eDay" max="${todayIso()}" value="${esc(o.date || "")}">`, "", "odate")}
      ${other && !goods.length ? "" : tile(L("Shipping"), `<input id="eShip" inputmode="decimal" data-money value="${esc(priceStr(o.shipping || 0))}">`, CUR())}
      ${other ? "" : tile(L("Store credit used"), `<input id="eGift" inputmode="decimal" data-money value="${esc(priceStr(o.gift || 0))}">`, CUR(), "", L("A gift card or credit from a referral, in money. These are not Bambu Lab credits."))}
      ${tile(L("Credits used"), `<input id="eUsed" inputmode="numeric" value="${+o.credits_used || 0}">`)}
      ${tile(L("Credits earned"), `<input id="eEarn" inputmode="numeric" value="${+o.credits_earned || 0}">`)}
    </div><div class="ordsum oa-sum" id="eSum"></div>`;
  const list = items.length ? `<div class="oa-list"><ul class="shop orditems ordro">${items.map((i) => `<li><span class="ordchk">${prod(i) ? sw(prod(i)) : `<span class="swatch none"></span>`}<span class="grow"><span class="oname">${esc(`${i.qty}× ${i.name}`)}</span>${i.refill ? `<span class="ometa"><span class="rfl on">${L("Refill")}</span></span>` : ""}</span></span>
      <span class="ordf"><input class="op" inputmode="decimal" data-money value="${esc(priceStr(i.total))}" placeholder="–" aria-label="${esc(L("Price for this line"))}"><span class="sub">${esc(CUR())}</span></span></li>`).join("")}</ul>
    <p class="sub ordhint">${L("Enter the price per line as in the Bambu Lab cart (for 2 spools the price of both, with volume discount).")}</p></div>`
    : goods.length ? `<div class="oa-list"><ul class="shop orditems glines">${goods.map(gRow).join("")}</ul>
      <button type="button" class="small" data-gadd>+ ${L("Add item")}</button><p class="sub ordhint">${L("The price of each line as on the invoice. Together they make the subtotal.")}</p></div>` : "";
  wrap.innerHTML = `<div class="dlg orderdlg ordnew ordedit${list ? "" : " ordsmall"}" role="dialog" aria-modal="true" aria-label="${esc(list || +o.subtotal ? L("Edit order") : L("Edit credits"))}">
    <button type="button" class="sheetx" data-ox aria-label="${esc(L("Close"))}">×</button>
    <h3>${list || +o.subtotal ? L("Edit order") : L("Edit credits")}</h3>
    <p class="sub">${other ? (goods.length ? L("A Bambu Lab order without filament: what it brought, shipping and credits.") : L("Credits without an order of their own, e.g. a reward or a voucher. They usually come from “Paste history”.")) : L("The price per spool is worked out again, also for spools that have arrived. Prices you entered by hand stay.")}</p>
    ${list ? `<div class="ordcols">${list}<div class="oa-side">${tiles}</div></div>` : tiles}
    <div class="actions"><span class="grow"></span><button data-ox>${L("Cancel")}</button><button class="primary" data-ook>${L("Save")}</button></div></div>`;
  document.body.append(wrap);
  requestAnimationFrame(() => wrap.classList.add("in"));
  const q = (s) => wrap.querySelector(s), whole = (s) => credInt(q(s).value);
  const sum = () => {
    let sub = [...wrap.querySelectorAll(other ? ".gp" : ".op")].reduce((a, x) => a + num(x.value), 0);
    if (other) {            // as the server works it out: without prices the sum stays, a discount of the whole invoice too
      const had = goods.some((g) => g.total != null), was = goods.reduce((a, g) => a + (+g.total || 0), 0);
      if (!had && ![...wrap.querySelectorAll(".gp")].some((x) => x.value.trim())) sub = +o.subtotal || 0;
      else if (had && o.invoice) sub = Math.max(0, sub - Math.max(0, was - (+o.subtotal || 0)));
    }
    const ship = num(q("#eShip")?.value), gift = num(q("#eGift")?.value), used = whole("#eUsed");
    const { have, after } = credAfter(o, balance, used, whole("#eEarn"));
    q("#eSum").innerHTML = `${other && !goods.length ? `<div class="ordtot"><span class="sub">${L("Credits afterwards")}</span><b>${credNum(after)}</b></div>`
      : `<div class="ordtot"><span class="sub">${L("Total")}</span><b>${money(Math.max(0, sub + ship - used / 100 - gift))}</b><span class="sub">${esc(L("credits afterwards: {0}", credNum(after)))}</span></div>
      <dl class="ordbrk"><dt>${L("Subtotal")}</dt><dd>${money(sub)}</dd><dt>${L("Shipping")}</dt><dd>${money(ship)}</dd>
      <dt>${L("Credits")}</dt><dd>${used ? "−" : ""}${money(used / 100)}</dd>${gift ? `<dt>${L("Store credit")}</dt><dd>−${money(gift)}</dd>` : ""}</dl>`}
      ${used > have ? `<span class="sub span2 owarn" role="status">${esc(L("That is more than the {0} credits PixxelSpool knows of. Compare your credits with the Bambu Lab shop once.", credNum(have)))}</span>` : ""}`;
  };
  const close = () => { document.removeEventListener("keydown", key, true); wrap.classList.remove("in"); setTimeout(() => wrap.remove(), 180); };
  const key = (e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); } };
  document.addEventListener("keydown", key, true);
  wrap.oninput = wrap.onchange = sum;
  wrap.onclick = async (e) => {
    if (e.target === wrap || e.target.closest("[data-ox]")) return close();
    if (e.target.closest("[data-gadd]")) { q(".glines").insertAdjacentHTML("beforeend", gRow()); q(".glines li:last-child .gname").focus(); return sum(); }
    if (e.target.closest("[data-gdel]")) { e.target.closest("li").remove(); return sum(); }
    const ok = e.target.closest("[data-ook]"); if (!ok || ok.disabled) return;
    ok.disabled = true;
    const gl = [...wrap.querySelectorAll(".glines li")].map((li) => ({ name: li.querySelector(".gname").value.trim(), qty: li.querySelector(".gqty").value, total: plainNum(li.querySelector(".gp").value) })).filter((g) => g.name || g.total !== "");
    if (gl.some((g) => !g.name)) { ok.disabled = false; toast(L("Give every item a name")); return; }
    try {
      const r = await api(`api/orders/${encodeURIComponent(o.id)}`, { method: "PATCH", body: { date: q("#eDay").value, credits_used: q("#eUsed").value.trim(), credits_earned: q("#eEarn").value.trim(),
        ...(other ? (goods.length ? { goods: gl, shipping: q("#eShip").value.trim() } : {}) : { shipping: q("#eShip").value.trim(), gift: q("#eGift").value.trim(), totals: [...wrap.querySelectorAll(".op")].map((x) => x.value.trim()) }) } });
      close(); await refresh(); insights = await api("api/insights").catch(() => insights); drawInsights(); loadOrders();
      toast([L("Saved"), r.spools ? Lp(r.spools, "{0} spool has a new price", "{0} spools have a new price") : "", r.kept ? Lp(r.kept, "{0} keeps its own price", "{0} keep their own price") : ""].filter(Boolean).join(" · "));
    } catch (err) { ok.disabled = false; toast(tr(err.message)); }
  };
  sum();
}
// shop invoices (PDF): read one, show what it changes, apply it (to an order, or as a past order with its spools)
const invPlace = (s) => s.place === "in_use" ? L("In the AMS") : s.place === "empty" ? L("Empty") : s.place || "";
async function invRead(file, order = "") {
  const buf = await file.arrayBuffer();
  const res = await fetch(`api/invoice/read${order ? "?order=" + encodeURIComponent(order) : ""}`, { method: "POST", headers: { "Content-Type": "application/pdf" }, body: buf });
  const d = await res.json().catch(() => ({}));
  if (res.status === 401 && d.login) { showLogin(); return new Promise(() => {}); }
  if (!res.ok) { const err = new Error(tr(d.error || d.detail || res.statusText)); err.unreadable = INV_UNREADABLE.has(d.error || d.detail); err.buf = buf; throw err; }
  return d;
}
// a PDF that is no invoice PixxelSpool can read: it can still go with an order, as an unread invoice
const INV_UNREADABLE = new Set(["This invoice is not from the Bambu Lab store. PixxelSpool can only read invoices of the Bambu Lab store so far.",
  "PixxelSpool cannot read this invoice of the Bambu Lab store", "PixxelSpool cannot read this PDF", "No lines found on this invoice",
  "This invoice was imported already"]);       // (one shop order recorded as two: the second one can keep the PDF too)
async function invoiceAttachUnread(order, buf) {
  const res = await fetch(`api/orders/${encodeURIComponent(order)}/invoice`, { method: "POST", headers: { "Content-Type": "application/pdf" }, body: buf });
  const d = await res.json().catch(() => ({}));
  if (!res.ok) { toast(tr(d.error || d.detail || res.statusText)); return false; }
  toast(L("PDF attached to the order"));
  return true;
}
// resolves to {order, spools} to apply, "new" (as a new order instead), or null
function invoiceDialog(p, ordersList) {
  return new Promise((done) => {
    const inv = p.invoice || {}, target = p.order ? (ordersList || []).find((o) => o.id === p.order) : null;
    const prod = (id) => (products || []).find((x) => String(x.id) === String(id));
    const swOf = (id) => prod(id) ? sw(prod(id)) : `<span class="swatch none"></span>`;
    const li = (id, nm, right, cls = "") => `<li class="${cls}"><span class="ordchk">${swOf(id)}<span class="grow"><span class="oname">${nm}</span></span></span><span class="ordf">${right}</span></li>`;
    const name = (x) => esc(`${x.qty}× ${x.name}`) + (x.refill ? ` <span class="rfl on">${L("Refill")}</span>` : "") + (x.free ? ` <span class="ogift">${L("Gift")}</span>` : "");
    const arrow = (a, b) => a == null || Math.abs(+a - +b) < 0.006 ? `<b>${money(b)}</b>` : `<span class="sub">${money(a)}</span> → <b>${money(b)}</b>`;
    const okMark = `<span class="invok">✓</span>`;
    let body, none = false;
    const tile = (label, html, ok) => `<div class="kpi kview${ok ? "" : " kdiff"}"><span class="sub">${esc(label)}</span><b>${html}${ok ? okMark : ""}</b></div>`;
    if (p.kind === "other") {
      // no filament on it (nozzles, an AMS …): to the order without filament of about that day, or a new one
      const same = (a, b) => Math.abs(+a - +b) < 0.006, o = p.old;
      const list = `<ul class="shop orditems ordro">${p.other.map((x) => `<li><span class="ordchk"><span class="grow"><span class="oname">${esc(`${x.qty}× ${x.name}`)}</span></span></span><span class="ordf"><b>${money(x.total)}</b></span></li>`).join("")}</ul>`;
      body = `<p>${esc(p.order ? (p.same ? L("This invoice belongs to your order without filament of {0}.", dateShort(p.date)) : L("This invoice probably belongs to your order without filament of {0}.", dateShort(p.date))) : L("A new order without filament of {0}. It does not change your credits balance.", dateShort(inv.date)))}${p.order && !p.same ? ` <button class="small" data-inew>${L("No, a new order")}</button>` : ""}</p>
        <div class="ordcols"><div class="oa-list">${list}</div><div class="oa-side"><div class="kpis ordkpis oa-kpis">
          ${o ? tile(L("Shipping"), arrow(o.shipping, p.shipping), same(o.shipping, p.shipping)) : kTile(L("Shipping"), money(p.shipping))}
          ${o ? tile(L("Credits used"), (o.credits_used === p.credits_used ? "" : `<span class="sub">${credNum(o.credits_used)}</span> → `) + credNum(p.credits_used), o.credits_used === p.credits_used) : kTile(L("Credits used"), credNum(p.credits_used))}
          <div class="kpi kview odate"><span class="sub">${L("Total")}</span><b>${money(p.total)}</b></div>
        </div>${p.order ? `<p class="sub ordhint">${L("The order gets what you bought and paid. Its credits earned stay as they are.")}</p>` : ""}</div></div>`;
    } else if (p.order) {
      // each line of the order next to the invoice: the same (✓), another price (old → new), another number, or missing
      const same = (a, b) => a != null && b != null && Math.abs(+a - +b) < 0.006;
      const cmp = (l) => {
        if (l.new == null) return [false, `<span class="owarn">${L("not on the invoice")}</span>`];
        const qty = l.qty_invoice !== l.qty, ok = !qty && same(l.old, l.new);
        return [ok, (qty ? `<span class="owarn">${esc(L("{0} on the invoice", l.qty_invoice))}</span> ` : "") + arrow(l.old, l.new) + (ok ? okMark : "")];
      };
      const rows = p.lines.map((l) => [l, ...cmp(l)]);
      const shipOk = same(p.old.shipping, p.shipping), credOk = p.old.credits_used === p.credits_used;
      // a mixed invoice: only its filament part counts against the order, the rest becomes an order of its own
      const fil = p.filament_total ?? null;
      const tot = target && !p.extra.length && fil != null ? [same(target.total, fil), target.total, fil] : null;
      const diff = rows.filter((r) => !r[1]).length + p.extra.length + !shipOk + !credOk + (tot && !tot[0] ? 1 : 0);
      none = !p.lines.some((l) => l.new != null);       // not one color of the order on it: another order's invoice
      body = `<p>${esc(none ? L("This invoice does not fit your order of {0}: none of its colors is on it.", dateShort(p.date)) : p.same ? L("This invoice belongs to your order of {0}.", dateShort(p.date)) : L("This invoice probably belongs to your order of {0}.", dateShort(p.date)))}${p.same ? "" : ` <button class="small" data-inew>${L("No, a new order")}</button>`}</p>
        <div class="ordcols"><div class="oa-list">
          <p class="invcmp ${diff ? "owarn" : "invok"}">${esc(diff ? Lp(diff, "{0} difference to your order", "{0} differences to your order") : L("Everything matches your order"))}</p>
          <ul class="shop orditems ordro">${rows.map(([l, ok, html]) => li(l.id, name(l), html, ok ? "" : "invdiff")).join("")}</ul>
          ${p.extra.length ? `<p class="sub owarn ordhint">${L("Also on the invoice, but not in this order:")} ${esc(p.extra.map((x) => `${x.qty}× ${x.name}`).join(", "))}</p>` : ""}
        </div><div class="oa-side"><div class="kpis ordkpis oa-kpis">
          ${tile(L("Shipping"), arrow(p.old.shipping, p.shipping), shipOk)}
          ${tile(L("Credits used"), (credOk ? "" : `<span class="sub">${credNum(p.old.credits_used)}</span> → `) + credNum(p.credits_used), credOk)}
          ${tot ? `<div class="kpi kview odate${tot[0] ? "" : " kdiff"}"><span class="sub">${L("Total")}</span><b>${arrow(tot[1], tot[2])}${tot[0] ? okMark : ""}</b></div>` : ""}
        </div>${p.lines.some((l) => l.new != null && l.qty_invoice !== l.qty) ? `<p class="sub owarn ordhint">${L("The number of spools on the invoice is taken over.")}</p>` : ""}<p class="sub ordhint">${L("The price per spool is worked out again. Spools with the list price get the price you paid, prices you entered by hand stay.")}</p></div></div>`;
    } else {
      const miss = p.items.reduce((a, it) => a + Math.max(0, it.qty - it.spools.length), 0);
      body = `<p>${esc(L("A new order of {0} with the prices you paid. Tick the spools it came with:", dateShort(inv.date)))}</p>
        <div class="ordcols"><div class="oa-list"><ul class="shop orditems ordro">${p.items.map((it) => li(it.id, name(it), `<b>${money(it.paid)}</b><span class="sub"> ${L("per spool")}</span>`, "invhead") +
          it.spools.map((s) => `<li class="invsp"><label class="ordchk"><input type="checkbox" data-isp="${s.id}"${s.on ? " checked" : ""}><span class="grow"><span class="oname">#${s.id}${invPlace(s) ? " · " + esc(invPlace(s)) : ""}</span><span class="ometa">${s.got ? `<span class="sub">${esc(L("received {0}", dateShort(s.got)))}</span>` : ""}${s.list ? `<span class="sub">${L("list price")}</span>` : ""}${s.own ? `<span class="sub">${L("price entered by hand")}</span>` : ""}</span></span></label><span class="ordf">${arrow(s.price, it.paid)}</span></li>`).join("")).join("")}</ul>
          ${miss ? `<p class="sub ordhint">${esc(Lp(miss, "{0} spool of this invoice is not in PixxelSpool (not scanned yet or used up and deleted).", "{0} spools of this invoice are not in PixxelSpool (not scanned yet or used up and deleted)."))}</p>` : ""}
        </div><div class="oa-side"><div class="kpis ordkpis oa-kpis">${kTile(L("Shipping"), money(p.shipping))}${kTile(L("Credits used"), credNum(p.credits_used))}
          ${p.filament_total != null ? `<div class="kpi kview odate"><span class="sub">${L("Total")}</span><b>${money(p.filament_total)}</b></div>` : ""}</div>
        <p class="sub ordhint">${L("A past order does not change your credits balance.")}</p></div></div>`;
    }
    const goods = (p.other || []).map((x) => `${x.qty}× ${x.name}`).join(", ");
    const rest = [...(p.unknown || []).map((x) => `${x.qty}× ${x.name}${x.code ? ` (${x.code})` : ""}`)];
    const left = rest.join(", ");
    body += `${rest.length ? `<p class="sub owarn ordhint">${esc(L("Not in the catalog yet: {0}", left))}</p>` : ""}
      ${p.other.length && p.kind !== "other" ? `<p class="sub ordhint">${esc(p.rest_done ? L("Not filament: {0}. It is in your order without filament of {1} already.", goods, dateShort(p.rest_done)) : !p.part ? `${L("Not filament, left out:")} ${goods}` : p.part.order
        ? L("Not filament: {0}. It goes to your order without filament of {1} ({2}).", goods, dateShort(p.part.date), money(p.part.total))
        : L("Not filament: {0}. It becomes an order without filament of its own ({1}).", goods, money(p.part.total)))}</p>` : ""}`;
    const sh = ordSheet(L("Invoice for the order of {0}", dateShort(inv.date)), esc([L("Order {0}", inv.order_no || ""), inv.invoice_date && inv.invoice_date !== inv.date ? L("invoice of {0}", dateShort(inv.invoice_date)) : "",
      inv.total != null ? money(inv.total) : ""].filter(Boolean).join(" · ")), body,
      `<span class="grow"></span><button data-ix>${L("Cancel")}</button>${none ? "" : `<button class="primary" data-iok>${p.order ? L("Apply") : L("Add order")}</button>`}`, "invdlg");
    sh.then((v) => done(v ?? null));
    sh.wrap.onclick = (e) => {
      if (e.target === sh.wrap || e.target.closest("[data-ix], [data-ox]")) return sh.close(null);
      if (e.target.closest("[data-inew]")) return sh.close("new");
      if (e.target.closest("[data-iok]")) sh.close({ order: p.order || "new", spools: [...sh.wrap.querySelectorAll("[data-isp]:checked")].map((x) => +x.dataset.isp) });
    };
  });
}
// one invoice: read, ask (or apply at once with the automatic setting), apply. Returns the result or null
async function invoiceFlow(file, order = "", ordersList = [], dups = null) {
  let p = await invRead(file, order);
  if (p.known) {
    if (dups) { dups.push({ file, k: p.known }); return null; }      // several at once: told together at the end
    const v = await invKnown(p.known, p.token ? L("Compare again") : "", !order);
    if (v === "view") { orderView(p.known.id); return null; }
    if (v !== "go") return null;
  }
  if (!products) await loadProducts().catch(() => {});
  if (!p.items.length && !(p.unknown || []).length && !p.order && p.kind !== "other") { await ask(L("There is no filament of the catalog on this invoice."), { title: L("Invoice for the order of {0}", dateShort(p.invoice?.date)), info: true, ok: L("OK") }); return null; }
  const clean = p.kind === "other" ? !!p.same : !(p.unknown || []).length && (p.order ? p.same && !p.extra.length : p.items.every((it) => it.spools.length === it.qty));
  let v = SET().invoice_auto && clean ? { order: p.order || "new", spools: (p.items || []).flatMap((it) => (it.spools || []).filter((s) => s.on).map((s) => s.id)) } : await invoiceDialog(p, ordersList);
  if (v === "new") { p = await invRead(file, "new"); v = await invoiceDialog(p, ordersList); }
  if (!v || v === "new") return null;
  return api("api/invoice/apply", { method: "POST", body: { token: p.token, order: v.order, spools: v.spools } });
}
function invoicePick(multi) {
  return new Promise((done) => {
    const f = document.createElement("input"); f.type = "file"; f.accept = "application/pdf,.pdf"; f.multiple = !!multi;
    f.hidden = true; document.body.append(f);      // in the document: some browsers (WebKit, app views) drop the choice of a loose one
    const end = (files) => { f.remove(); done(files); };
    f.onchange = () => end([...f.files]); f.addEventListener("cancel", () => end([])); f.click();
  });
}
// an invoice or receipt that is kept with an order already: "view", "go" (use it anyway) or null
const invKnown = (k, again, view = true) => ask(k.shop ? L("This receipt is already kept with your purchase at {0} of {1}.", k.shop, dateShort(k.date)) : L("This invoice is already kept with your order of {0}.", dateShort(k.date)),
  { title: L("Already there"), cls: "stack", cancel: L("Close"), choices: [...(view ? [{ label: L("Show order"), value: "view" }] : []), ...(again ? [{ label: again, value: "go" }] : [])] });
async function invoiceRun(files, order, ordersList) {
  let n = 0, sp = 0, attached = false;
  const dups = files.length > 1 ? [] : null;
  for (const f of files) {
    try { const r = await invoiceFlow(f, order, ordersList, dups); if (r) { n++; sp += r.spools || 0; } }
    catch (e) {
      const can = !!(e.unreadable && order && order !== "draft");
      const go = await ask(`<p class="dlgfile">${esc(f.name)}</p><p>${esc(tr(e.message))}</p>${can ? `<p class="sub">${esc(L("You can attach the PDF to the order anyway. PixxelSpool does not read it: the order stays as it is, its invoice tag turns orange."))}</p>` : ""}`,
        { title: L("Invoice not read"), block: true, warn: true, ok: can ? L("Attach anyway") : L("OK"), noCancel: !can });
      if (can && go && await invoiceAttachUnread(order, e.buf)) attached = true;
    }
  }
  if (dups?.length) await ask(`<p>${esc(Lp(dups.length, "{0} invoice was there already and has been left out:", "{0} invoices were there already and have been left out:"))}</p><ul class="invdups">${dups.map((d) => `<li>${esc(d.file.name)}<small class="sub">${esc([d.k.shop, dateShort(d.k.date)].filter(Boolean).join(" · "))}</small></li>`).join("")}</ul>`,
    { title: L("Already there"), block: true, noCancel: true });
  if (attached) { await refresh(); loadOrders(); }
  if (!n) return;
  await refresh(); insights = await api("api/insights").catch(() => insights); drawInsights(); loadOrders();
  toast([Lp(n, "{0} invoice applied", "{0} invoices applied"), sp ? Lp(sp, "{0} spool has a new price", "{0} spools have a new price") : ""].filter(Boolean).join(" · "));
}
