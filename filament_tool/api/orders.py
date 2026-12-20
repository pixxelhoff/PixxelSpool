"""Shopping list, orders, parcels, invoices, suppliers, spare parts and spending."""
from __future__ import annotations

import re
from typing import Optional

from starlette.concurrency import run_in_threadpool
from starlette.exceptions import HTTPException
from starlette.requests import Request
from starlette.responses import FileResponse

from .. import billing, brands, claims, creditbook, db, insights, logic, orderbook, settings, shoplist, spareparts, suppliers
from ..live import broadcast
from ..web import Body, Query, Router

router = Router()


@router.get("/api/deliveries")
def deliveries_get():
    with db.session() as conn:
        return brands.deliveries(conn)


@router.put("/api/deliveries")
def deliveries_put(payload: dict = Body()):
    with db.session() as conn:
        if "set_refill" in payload:
            n = brands.set_delivery_refill(conn, payload.get("day"), payload.get("line_id"), bool(payload.get("refill")),
                                           bool(payload.get("set_refill")))
        else:
            rf = payload.get("refill")
            n = brands.set_delivery_price(conn, payload.get("day"), payload.get("line_id"), payload.get("price"),
                                          None if rf is None else bool(rf))
        out = brands.deliveries(conn)
    broadcast({"type": "changed"})
    return {"updated": n, "items": out}


@router.get("/api/insights")
def get_insights():
    with db.session() as conn:
        return insights.all_insights(conn)


@router.post("/api/shoplist")
def shoplist_toggle(payload: dict = Body()):
    """Put a color on the shopping list by hand or take it off again."""
    try:
        pid = int(payload.get("product_id"))
    except (TypeError, ValueError):
        raise logic.InventoryError("Color not found")
    with db.session() as conn:
        try:
            q = payload.get("qty")
            o = str(payload["order"])[:20] if payload.get("order") is not None else None   # #69: an ordered entry ("" = older ones)
            if "state" in payload or "refill" in payload:     # #58/#62: only status / refill of a listed color change
                r = payload.get("refill")
                shoplist.set_entry(pid, payload.get("state") if "state" in payload else None, bool(r) if r is not None else None, o)
                if o and payload.get("state") is not None and payload["state"] != "ordered":     # no order any more: its spools count for the color
                    conn.execute("UPDATE spools SET order_id = NULL WHERE order_id = ? AND product_id = ?", (o, pid))
            else:
                shoplist.toggle_noted(conn, pid, bool(payload.get("on", True)), int(q) if q is not None else None, o)
        except ValueError as e:
            raise logic.InventoryError(str(e))
        res = insights.all_insights(conn)
    broadcast({"type": "changed"})
    return res


@router.post("/api/orders")
def order_record(payload: dict = Body()):
    """#64: record a shop order for colors on the shopping list (prices, shipping, Bambu Lab credits).
    "invoice": token of a shop invoice read with /api/invoice/read?order=draft: kept with the order."""
    from .. import invoice
    tok, inv = str(payload.get("invoice") or ""), None
    if tok:
        data = invoice.staged(tok)
        if data is None:
            raise logic.InventoryError("Please choose the invoice again")
        try:
            inv = invoice.read(data)
        except ValueError as e:
            raise logic.InventoryError(str(e))
    with db.session() as conn:
        try:
            order = orderbook.record_order(conn, payload.get("items") or [], payload.get("shipping"),
                                           payload.get("credits_used"), payload.get("credits_earned"), inv, payload.get("gift"))
        except ValueError as e:
            raise logic.InventoryError(str(e))
        if inv is not None:
            invoice.attach(tok, order["id"])
            if order.get("also"):           # the printer etc. of a mixed invoice: its order without filament, same PDF
                invoice.copy(order["id"], order["also"])
        res = insights.all_insights(conn)
    broadcast({"type": "changed"})
    return {**res, "order": order}


@router.post("/api/parcels")
def parcel_set(payload: dict = Body()):
    """#71: a parcel of an order: {"order": order id, "ids": product ids in it, "carrier", "tracking", "id": parcel to change}."""
    try:
        counts = payload.get("counts") if isinstance(payload.get("counts"), dict) else None
        with db.session() as conn:
            orderbook.set_parcel(payload.get("order") or "", payload.get("ids") or [], str(payload.get("carrier") or ""),
                                 str(payload.get("tracking") or ""), str(payload["id"]) if payload.get("id") else None, counts, conn)
    except ValueError as e:
        raise logic.InventoryError(str(e))
    with db.session() as conn:
        res = insights.all_insights(conn)
    broadcast({"type": "changed"})
    return res


@router.post("/api/shoplist/order")
def shoplist_order(payload: dict = Body()):
    """#68: the order of the shopping list (dragged in "Record an order")."""
    orderbook.reorder(payload.get("ids") or [])
    with db.session() as conn:
        return insights.all_insights(conn)


@router.post("/api/orders/{oid}/again")
def order_again(oid: str):
    """#78: put a recorded order back on the shopping list."""
    with db.session() as conn:
        try:
            n = orderbook.order_again(conn, oid[:20])
        except ValueError as e:
            raise logic.InventoryError(str(e))
        res = insights.all_insights(conn)
    broadcast({"type": "changed"})
    return {**res, "added": n}


@router.get("/api/orders/shop/spools")
def order_shop_spools(order: str = ""):
    """Spools that can go to a purchase from another shop: every one that belongs to no order (also empty ones); with
    order, those of that purchase too (mine: true)."""
    with db.session() as conn:
        rows = conn.execute("SELECT s.id, s.product_id, s.status, s.slot_id, s.order_id, COALESCE(s.received_at, substr(s.created_at, 1, 10)) AS got, "
                            "p.bambu_no, p.name_de, p.name_en, p.color_name, l.name AS line, l.brand FROM spools s "
                            "JOIN products p ON p.id = s.product_id JOIN lines l ON l.id = p.line_id "
                            "ORDER BY got DESC, s.id DESC").fetchall()
        gone = creditbook.gone_orders(conn, settings.load())        # spools of a deleted order can go to another one
        rows = [r for r in rows if not r["order_id"] or r["order_id"] in gone or r["order_id"] == order]
        spoken = orderbook.spoken_for(conn, settings.load())        # spools of a Bambu Lab order from before they knew it themselves
        rows = [r for r in rows if r["id"] not in spoken or (order and r["order_id"] == order)]
    return {"spools": [{"id": r["id"], "product_id": r["product_id"], "bambu_no": r["bambu_no"], "got": r["got"], "line": r["line"], "brand": r["brand"] or "",
                        "name_de": r["name_de"], "name_en": r["name_en"], "color_name": r["color_name"],
                        "empty": r["status"] == "empty", "slot": r["slot_id"] or "", "mine": bool(order) and r["order_id"] == order} for r in rows]}


@router.post("/api/orders/shop/read")
async def order_shop_read(request: Request):
    """Good guesses from the receipt of another shop (raw PDF body) to fill in "Purchase from another shop"."""
    from .. import invoice
    data = await request.body()
    known = {"known": k} if (k := _invoice_known(data)) else {}
    try:
        text = await run_in_threadpool(invoice.text_of, data)
    except invoice.InvoiceError as e:
        if known:
            return known
        raise logic.InventoryError(str(e))
    if invoice.from_bambu(text):
        return {"bambu": True, **known}
    return {**await run_in_threadpool(invoice.guess, text), **known}


@router.post("/api/orders/shop")
def order_shop(payload: dict = Body()):
    """A purchase from another shop for spools that are here: {shop, date, shipping, lines}."""
    try:
        with db.session(write=True) as conn:
            o = orderbook.record_shop(conn, payload.get("shop"), str(payload.get("date") or ""),
                                      payload.get("lines") if isinstance(payload.get("lines"), list) else [], payload.get("shipping"),
                                      str(payload.get("name") or ""), payload.get("goods"), str(payload.get("supplier") or ""),
                                      payload.get("goods_lines") if isinstance(payload.get("goods_lines"), list) else None,
                                      str(payload.get("edit") or ""))
    except ValueError as e:
        raise logic.InventoryError(str(e))
    broadcast({"type": "changed"})
    return o


@router.get("/api/suppliers")
def suppliers_get():
    """The suppliers (Bambu Lab first) with their purchases."""
    return {"suppliers": suppliers.suppliers_view()}


@router.post("/api/suppliers")
def supplier_save(payload: dict = Body()):
    """A supplier: {id?, name, url, carrier, shipping, note, hidden}."""
    try:
        s = suppliers.save_supplier(payload)
    except ValueError as e:
        raise logic.InventoryError(str(e))
    broadcast({"type": "changed"})
    return s


@router.delete("/api/suppliers/{sid}")
def supplier_delete(sid: str):
    try:
        suppliers.delete_supplier(sid)
    except ValueError as e:
        raise logic.InventoryError(str(e))
    broadcast({"type": "changed"})
    return {"ok": True}


@router.post("/api/orders/other")
def order_other(payload: dict = Body()):
    """#171: record an order without filament (for the credits and the spending)."""
    try:
        o = suppliers.record_other(payload.get("name"), str(payload.get("date") or ""), payload.get("amount"), payload.get("shipping"),
                                   payload.get("credits_used"), payload.get("credits_earned"), str(payload.get("arrived") or ""))
    except ValueError as e:
        raise logic.InventoryError(str(e))
    broadcast({"type": "changed"})
    return o


@router.post("/api/orders/{oid}/parcel")
def order_parcel(oid: str, payload: dict = Body({})):
    """A parcel of an order without filament: {"items": {place in its goods: how many}, "carrier", "tracking",
    "id": parcel to change}; no items removes it."""
    try:
        orderbook.order_parcel(oid[:20], str(payload.get("carrier") or ""), str(payload.get("tracking") or ""),
                               payload.get("items") or {}, str(payload.get("id") or "")[:20] or None)
    except ValueError as e:
        raise logic.InventoryError(str(e))
    broadcast({"type": "changed"})
    return {"ok": True}


@router.post("/api/orders/{oid}/arrived")
def order_arrived(oid: str, payload: dict = Body({})):
    try:
        orderbook.order_arrived(oid[:20], str(payload.get("day") or "")[:10])
    except ValueError as e:
        raise logic.InventoryError(str(e))
    broadcast({"type": "changed"})
    return {"ok": True}


@router.get("/api/orders/{oid}/lines")
def order_lines(oid: str):
    """The colors of a recorded order for "Edit order", with how many of each have arrived."""
    with db.session() as conn:
        try:
            return orderbook.order_lines(conn, oid[:20])
        except ValueError as e:
            raise logic.InventoryError(str(e))


@router.patch("/api/orders/{oid}")
def order_edit(oid: str, payload: dict = Body()):
    """Correct a recorded order: {"date", "totals": [price of each line], "shipping", "credits_used", "credits_earned",
    "gift": store credit or gift card redeemed (money), "items": the colors [{id, qty, total, refill}] as the dialog lists them}."""
    totals = payload.get("totals")
    with db.session() as conn:
        try:
            res = orderbook.edit_order(conn, oid[:20], payload.get("date"), totals if isinstance(totals, list) else None, payload.get("shipping"),
                                       payload.get("credits_used"), payload.get("credits_earned"), gift=payload.get("gift"),
                                       lines=payload.get("items") if isinstance(payload.get("items"), list) else None,
                                       goods=payload.get("goods") if isinstance(payload.get("goods"), list) else None)
        except ValueError as e:
            raise logic.InventoryError(str(e))
    broadcast({"type": "changed"})
    return res


@router.delete("/api/orders/{oid}")
def order_delete(oid: str, keep: bool = False):
    """Remove a recorded order; keep: what is still on the way goes back on the shopping list as not ordered."""
    with db.session() as conn:
        try:
            n = orderbook.delete_order(conn, oid[:20], keep)
        except ValueError as e:
            raise logic.InventoryError(str(e))
    from .. import invoice
    invoice.remove(oid[:20])
    broadcast({"type": "changed"})
    return {"ok": True, "open": n}


@router.post("/api/invoice/read")
async def invoice_read(request: Request, order: str = ""):
    """A shop invoice (PDF) for an order: what it would change. order: the recorded order to add it to (empty: the one
    with its shop order number, else a new past order). Returns the plan and a token for /api/invoice/apply.
    order "draft": for an order being recorded ("Record an order"): its lines per color; the token goes with POST /api/orders."""
    from .. import invoice
    data = await request.body()
    # kept with an order already? ("known": the app says so instead of comparing it once more)
    known = _invoice_known(data, order) if order not in ("draft", "new") else None
    try:
        inv = await run_in_threadpool(invoice.read, data)
        tok = invoice.stage(data)
        with db.session() as conn:
            plan = billing.invoice_draft(conn, inv) if order == "draft" else billing.invoice_plan(conn, inv, order[:20] or None)
    except ValueError as e:
        if known:
            return {"known": known}         # nothing to compare: an unread PDF, or an order it no longer fits
        raise logic.InventoryError(str(e))
    if not known and order not in ("draft", "new") and plan.get("same") and not plan.get("part"):      # the same invoice, downloaded once more
        known = billing.invoice_of(plan["order"])
    return {"token": tok, **plan, **({"known": known} if known else {})}


def _invoice_known(data: bytes, order: str = "") -> Optional[dict]:
    """The order this PDF is kept with ({id, date, shop}); order: only when it is this one."""
    from .. import invoice
    ids = [i for i in invoice.holders(data) if not order or i == order]
    return next((k for k in (billing.invoice_of(i, True) for i in ids) if k), None)


@router.post("/api/invoice/apply")
def invoice_apply(payload: dict = Body()):
    """Apply a read invoice: {"token", "order": order to add it to (empty as above), "spools": spool ids of a new order}."""
    from .. import invoice
    data = invoice.staged(str(payload.get("token") or ""))
    if data is None:
        raise logic.InventoryError("Please choose the invoice again")
    spools = payload.get("spools") if isinstance(payload.get("spools"), list) else []
    try:
        inv = invoice.read(data)
        with db.session(write=True) as conn:
            res = billing.invoice_apply(conn, inv, str(payload.get("order") or "")[:20] or None, spools)
    except ValueError as e:
        raise logic.InventoryError(str(e))
    invoice.attach(str(payload.get("token")), res["order"])
    if res.get("also"):                     # the printer etc. of a mixed invoice: its order without filament, same PDF
        invoice.copy(res["order"], res["also"])
    broadcast({"type": "changed"})
    return res


@router.delete("/api/orders/{oid}/invoice")
def order_invoice_remove(oid: str):
    """Take the invoice off an order (PDF and shop order number); prices, shipping and credits stay."""
    from .. import invoice
    try:
        billing.invoice_remove(oid[:20])
    except ValueError as e:
        raise logic.InventoryError(str(e))
    invoice.remove(oid[:20])
    broadcast({"type": "changed"})
    return {"ok": True}


@router.post("/api/orders/{oid}/invoice")
async def order_invoice_unread(oid: str, request: Request):
    """Attach a PDF PixxelSpool cannot read (body: the PDF) to an order anyway; the order shows it as an unread invoice."""
    from .. import invoice
    data = await request.body()
    if not data.startswith(b"%PDF") or len(data) > invoice.MAX_BYTES:
        raise logic.InventoryError("This is not a PDF file")
    try:
        meta = billing.invoice_unread(oid[:20], invoice.mark(data))
    except ValueError as e:
        raise logic.InventoryError(str(e))
    invoice.put(oid[:20], data)
    broadcast({"type": "changed"})
    return {"ok": True, "invoice": meta}


@router.get("/api/orders/{oid}/goods")
def order_goods_lines(oid: str):
    """What an order without filament brought, line by line (count, price when its invoice says it)."""
    try:
        with db.session() as conn:
            return {"lines": billing.goods_lines(conn, oid[:20])}
    except ValueError as e:
        raise logic.InventoryError(str(e))


@router.get("/api/orders/{oid}/invoice")
def order_invoice(oid: str):
    """The invoice (PDF) kept with an order."""
    from .. import invoice
    f = invoice.path(oid[:20])
    if not f:
        raise HTTPException(404, "No invoice")
    o = next((x for x in settings.load().get("orders") or [] if isinstance(x, dict) and x.get("id") == oid[:20]), {})
    name = re.sub(r"[^0-9A-Za-z_-]", "", str(o.get("shop_no") or oid))[:40] or "invoice"
    return FileResponse(f, media_type="application/pdf", filename=f"invoice-{name}.pdf", content_disposition_type="inline")


@router.get("/api/spending")
def spending_get(frm: str = Query("", alias="from"), to: str = ""):
    """#77: spending per month and line, credits saved (#86: in a time range)."""
    with db.session() as conn:
        return insights.spending(conn, frm, to)


@router.get("/api/orders")
def orders_get():
    if creditbook.book_credits():
        broadcast({"type": "changed"})
    with db.session() as conn:
        # newest first by their date (an older one can be added later)
        orders = sorted(reversed(settings.load().get("orders") or []), key=lambda o: str(o.get("date") or ""), reverse=True)
        ids = {o.get("id") for o in settings.load().get("orders") or [] if isinstance(o, dict)}     # (older versions left those of deleted orders)
        claims = [c for c in settings.load().get("claims") or [] if isinstance(c, dict) and c.get("order") in ids]
        st = settings.load()
        orders = [{**o, "cred_fixed": creditbook.checked(st, o), "cred_late": bool(creditbook.late(st, o))} if isinstance(o, dict) else o for o in orders]     # compared since: edits leave the balance alone
        return {"orders": orders, "budget": insights.budget_month(), "claims": claims, **creditbook.credits_view(conn)}


@router.get("/api/parts")
def parts_get():
    with db.session() as conn:
        orders = [{"id": o["id"], "date": o.get("date"), "shop": o.get("shop") or "", "goods": [{"name": g["name"], "qty": g.get("qty") or 1} for g in orderbook.goods_of(o)]}
                  for o in settings.load().get("orders") or [] if isinstance(o, dict) and o.get("kind") in ("other", "shop") and o.get("name")
                  and (float(o.get("subtotal") or 0) or float(o.get("goods") or 0))]       # not rewards and vouchers (credits only)
        return {"parts": spareparts.parts_view(conn), "orders": sorted(orders, key=lambda o: str(o["date"]), reverse=True), "kinds": spareparts.PART_KINDS}


@router.post("/api/parts")
def part_save(payload: dict = Body()):
    try:
        if payload.get("from_order"):
            n = orderbook.parts_from_order(str(payload["from_order"]), payload["pick"] if isinstance(payload.get("pick"), list) else None)
            broadcast({"type": "changed"})
            return {"added": n}
        if payload.get("mount"):
            r = spareparts.mount_part(str(payload.get("id") or ""), payload.get("printer"), str(payload.get("day") or ""), payload.get("take") is not False)
        elif payload.get("unmount"):
            r = spareparts.unmount_part(str(payload.get("id") or ""), str(payload.get("unmount")), payload.get("back") is True)
        else:
            r = spareparts.save_part(payload)
    except ValueError as e:
        raise logic.InventoryError(str(e))
    broadcast({"type": "changed"})
    return r


@router.delete("/api/parts/{pid}")
def part_delete(pid: str):
    try:
        spareparts.delete_part(pid)
    except ValueError as e:
        raise logic.InventoryError(str(e))
    broadcast({"type": "changed"})
    return {"ok": True}


@router.post("/api/claims")
def claim_save(payload: dict = Body()):
    """A complaint about an order: new (without id) or changed."""
    try:
        c = claims.save_claim(payload)
    except ValueError as e:
        raise logic.InventoryError(str(e))
    broadcast({"type": "changed"})
    return c


@router.delete("/api/claims/{cid}")
def claim_delete(cid: str):
    try:
        claims.delete_claim(cid)
    except ValueError as e:
        raise logic.InventoryError(str(e))
    broadcast({"type": "changed"})
    return {"ok": True}


@router.post("/api/credits/history")
def credits_history(payload: dict = Body()):
    """The credit history copied from the credits page of the Bambu Lab shop: credits per order, rewards, coupons."""
    try:
        res = creditbook.apply_credit_history(str(payload.get("text") or "")[:200000])
    except ValueError as e:
        raise logic.InventoryError(str(e))
    broadcast({"type": "changed"})
    return res


@router.post("/api/credits")
def credits_reconcile(payload: dict = Body()):
    """Compare the credits with Bambu Lab's page: available, pending and redeemed as shown there."""
    try:
        with db.session() as conn:
            res = creditbook.reconcile_credits(conn, payload.get("available"), payload.get("pending"), payload.get("redeemed"))
    except ValueError as e:
        raise logic.InventoryError(str(e))
    broadcast({"type": "changed"})
    return res


@router.post("/api/minstock")
def min_stock(payload: dict = Body()):
    """Set the minimum stock of a color: {"product_id": id, "n": spools (0 = none)}."""
    try:
        pid, n = int(payload.get("product_id")), int(payload.get("n") or 0)
    except (TypeError, ValueError):
        raise logic.InventoryError("Color not found")
    with db.session() as conn:
        try:
            orderbook.set_min_stock(conn, pid, max(0, n))
        except ValueError as e:
            raise logic.InventoryError(str(e))
        res = insights.all_insights(conn)
    broadcast({"type": "changed"})
    return res
