"""Orders: recording, parcels, goods without filament, editing, ordering again."""
from __future__ import annotations

import re
import sqlite3
from datetime import date, datetime, timedelta
from typing import Optional

from . import billing, brands, claims, creditbook, settings, shoplist, spareparts, suppliers


def is_day(v) -> bool:
    try:
        return bool(re.fullmatch(r"\d{4}-\d{2}-\d{2}", str(v or ""))) and bool(date.fromisoformat(str(v)))
    except ValueError:
        return False


def number(v, lo: float, hi: float, what: str) -> float:
    s = str(v if v not in (None, "") else 0).strip()
    if what != "credits" and isinstance(v, str):
        s = brands.plain_number(s)
    if what == "credits" and re.fullmatch(r"\d{1,3}(?:[.,'’\s]\d{3})+", s):
        s = re.sub(r"\D", "", s)               # BES-7: whole credits with a thousands separator ("1.000")
    try:
        n = float(s.replace(",", "."))
    except ValueError:
        raise ValueError("Please enter a number")
    if not lo <= n <= hi:
        raise ValueError("Value out of range")
    return n


def paid(price: float, subtotal: float, extra: float) -> float:
    """What a spool really cost: shipping minus credits (extra) shared out over the goods of an order by price."""
    return round(max(0.0, price * (1 + extra / subtotal)), 2) if subtotal > 0 else round(price, 2)


@settings.changes
def record_order(conn: sqlite3.Connection, items: list, shipping=0, credits_used=0, credits_earned=0, inv: Optional[dict] = None, gift=0) -> dict:
    """#64: record a shop order for colors on the shopping list. items: [{id, qty, total, refill}] with the shop price
    of the line (all spools of that color). Shipping and the credits used are shared out over the spools by price, so each entry gets the price you
    really paid per spool; it is filled in when the new spool is scanned. The credits balance changes by
    earned − used. gift: store credit or a gift card redeemed (money, not credits): it lowers the prices like the
    credits but leaves the credits balance alone. The entries become "ordered".
    inv: the shop invoice read for this order (invoice.read): the order gets its day and shop order number, and
    colors on the invoice that are not on the list are added to it (as ordered)."""
    ship, used, earned = number(shipping, 0, 1000, "shipping"), int(number(credits_used, 0, 10 ** 7, "credits")), int(number(credits_earned, 0, 10 ** 7, "credits"))
    gift = round(number(gift, 0, 100000, "store credit"), 2)
    st = settings.load()
    lst = list(st.get("shop_list") or [])
    if inv is not None and inv.get("order_no") and any(isinstance(o, dict) and o.get("shop_no") == inv.get("order_no") and o.get("kind") != "other" for o in st.get("orders") or []):
        raise ValueError("This invoice was imported already")
    by = {e["id"]: e for e in lst if shoplist.open_entries(e)}      # #69: the entries not ordered yet
    if inv is not None:                             # colors of the invoice that were not on the list: on it now
        on_inv = {int(it["id"]) for it in billing.inv_items(conn, inv)["items"]}
        for it in items or []:
            try:
                pid = int(it["id"])
            except (TypeError, ValueError, KeyError):
                continue
            if pid in on_inv and pid not in by:
                e = {"id": pid, "since": datetime.now().strftime("%Y-%m-%d %H:%M:%S"), "qty": 0}
                lst.append(e)
                by[pid] = e
    rows = []
    for it in items or []:
        try:
            pid, qty = int(it["id"]), max(1, min(99, int(it.get("qty") or 1)))
        except (TypeError, ValueError, KeyError):
            continue
        if pid not in by:
            raise ValueError("Color not found")
        # #67: the price of the whole line as in the shop cart (2 spools with volume discount: 21.19 for both);
        # "price" per spool is still accepted
        total = brands._price(it.get("total")) if it.get("total") not in (None, "") else None
        if total is None and it.get("price") not in (None, ""):
            total = round(brands._price(it.get("price")) * qty, 2)
        rows.append({"id": pid, "qty": qty, "total": total, "price": round(total / qty, 4) if total is not None else None,
                     "refill": bool(it.get("refill"))})
    if not rows:
        raise ValueError("Nothing selected")
    alien = [{"id": f"u{n}", "name": u["name"][:80], "qty": int(u.get("qty") or 1), "total": round(float(u.get("total") or 0), 2)}
             for n, u in enumerate(billing.inv_items(conn, inv)["unknown"] if inv is not None else [], 1)]
    subtotal = round(sum(r["total"] for r in rows + alien if r["total"] is not None), 2)
    extra = ship - used / creditbook.CREDITS_PER_UNIT - gift
    stamp = oid = datetime.now().strftime("%Y%m%d%H%M%S")
    taken, n = {o.get("id") for o in st.get("orders") or [] if isinstance(o, dict)}, 1
    while oid in taken:         # two orders in the same second
        oid, n = f"{stamp}-{n}", n + 1
    names = {}
    for r in rows:
        if r["price"] is not None:
            r["paid"] = paid(r["price"], subtotal, extra)
        else:
            r["paid"] = None
        p = conn.execute("SELECT p.*, l.name AS line FROM products p JOIN lines l ON l.id = p.line_id WHERE p.id = ?", (r["id"],)).fetchone()
        names[r["id"]] = f"{p['line']} {p['name_de'] or p['color_name'] or ''}".strip() if p else str(r["id"])
    new = []
    for e, got in zip(lst, shoplist.items_got(conn, lst)):
        r = next((x for x in rows if x["id"] == e["id"]), None) if shoplist.open_entries(e) else None
        if r:
            e = {**{k: v for k, v in e.items() if k not in ("price", "cart")}, "state": "ordered", "qty": min(99, r["qty"] + got),
                 "refill": r["refill"], "order": oid, **({"price": r["paid"]} if r["paid"] is not None else {})}
        new.append(e)
    total = creditbook.due(subtotal, extra)
    balance = int(st.get("credits") or 0)
    day = (inv or {}).get("date") if re.fullmatch(r"\d{4}-\d{2}-\d{2}", str((inv or {}).get("date") or "")) else None
    order = {"id": oid, "date": day or datetime.now().strftime("%Y-%m-%d"), "shipping": round(ship, 2), "credits_used": used,
             "credits_taken": min(balance, used), "credits_earned": earned, "credits_booked": earned == 0, "subtotal": subtotal, "total": total,
             **({"gift": gift} if gift else {}),
             "items": [{"id": r["id"], "name": names[r["id"]], "qty": r["qty"], "total": r["total"],
                       "price": round(r["price"], 2) if r["price"] is not None else None, "paid": r["paid"], "refill": r["refill"]} for r in rows]
             + [{**a, "price": round(a["total"] / max(1, a["qty"]), 2), "paid": paid(a["total"] / max(1, a["qty"]), subtotal, extra), "refill": False} for a in alien]}
    if inv is not None:
        free = {it["id"] for it in billing.inv_items(conn, inv)["items"] if it.get("free")}
        for it in order["items"]:
            if it["id"] in free and not it.get("total"):
                it["free"] = True               # given away by the store (marked on the invoice)
        order["shop_no"] = inv.get("order_no")
        order["invoice"] = billing.inv_meta(inv)
    settings.save({"shop_list": new, "orders": (st.get("orders") or []) + [order],
                   "credits": balance - order["credits_taken"]})     # #170: earned ones come later
    if inv is None:
        return order
    # the printer etc. of a mixed invoice: an order without filament of its own, as when importing it
    also = billing.part_apply(conn, inv, billing.other_part([o for o in st.get("orders") or [] if isinstance(o, dict)], inv, billing.inv_items(conn, inv)), order["invoice"], fresh=True)
    return {**order, "also": also}


def order_goods(o: dict) -> list:
    """What an order without filament brought, from its name ("2× Nozzle, Build plate"): [{name, qty}]."""
    out = []
    for name in [n.strip() for n in re.split(r",\s*", str(o.get("name") or "")) if n.strip()]:
        m = re.match(r"^(\d{1,3})\s*[x×]\s+(.+)$", name)
        out.append({"name": m.group(2)[:80], "qty": int(m.group(1))} if m else {"name": name[:80], "qty": 1})
    return out


RUNNING_GOODS_DAYS = 30
RUNNING_INVOICE_DAYS = 14       # imported from an invoice: an older one has arrived long ago


def _goods_only(o: dict) -> bool:
    """An order without filament: from Bambu Lab (nozzles, plates …) or from another shop with no spools in it."""
    return o.get("kind") == "other" or (o.get("kind") == "shop" and not o.get("items"))


def running_goods(st: dict) -> list:
    """Orders without filament still on the way, for "Running orders": no day of arrival yet (credits due on a day
    that is only estimated do not count as one), not older than RUNNING_GOODS_DAYS (older ones from before this
    existed would all show up at once), not the rewards and coupons from the credit history (they have no invoice)."""
    today = datetime.now().date()
    since, since_inv = ((today - timedelta(days=n)).isoformat() for n in (RUNNING_GOODS_DAYS, RUNNING_INVOICE_DAYS))
    out = []
    for o in st.get("orders") or []:
        if not isinstance(o, dict) or not _goods_only(o) or (o.get("imported") and not o.get("invoice")) or o.get("arrived"):
            continue
        if o.get("credits_due") and not o.get("credits_estimated"):
            continue
        if str(o.get("date") or "")[:10] < (since_inv if o.get("imported") else since) or not (o.get("name") or o.get("goods") or o.get("subtotal")):
            continue
        out.append({"id": o["id"], "kind": o.get("kind"), "shop": o.get("shop") or "", "date": str(o.get("date") or "")[:10],
                    "total": o.get("total"), "goods": [{"name": g["name"], "qty": g.get("qty") or 1} for g in goods_of(o)],
                    "parcels": _goods_parcels(o, _running_list(o)), "invoice": bool(o.get("invoice")), "supplier": o.get("supplier") or ""})
    out.sort(key=lambda x: x["date"], reverse=True)
    return out


def _goods_parcels(o: dict, goods: list) -> list:
    """The parcels of an order without filament: [{id, carrier, tracking, date, items: {place in goods: how many}}].
    A parcel remembers its things by name and place: one renamed later, or read anew from the invoice, stays in it."""
    raw = [p for p in o.get("parcels") or [] if isinstance(p, dict)] if isinstance(o.get("parcels"), list) else \
        [{**o["parcel"], "id": "p1"}] if isinstance(o.get("parcel"), dict) else []      # one for everything, as it was at first
    left, out = [int(g.get("qty") or 1) for g in goods], []
    for p in raw:
        out.append({"id": str(p.get("id") or ""), "carrier": str(p.get("carrier") or ""), "tracking": str(p.get("tracking") or ""),
                    "date": str(p.get("date") or "")[:10], "items": {}})
    def take(k: int, i: int, want: int) -> int:
        n = min(want, left[i])
        if n > 0:
            left[i] -= n
            out[k]["items"][i] = out[k]["items"].get(i, 0) + n
        return max(0, want - n)
    todo = []
    for k, p in enumerate(raw):
        if not isinstance(p.get("goods"), list):
            for i in range(len(goods)):
                take(k, i, left[i])
        else:
            todo += [[k, g.get("i"), str(g.get("name") or ""), int(g.get("qty") or 1), p.get("of")] for g in p["goods"] if isinstance(g, dict)]
    for same in (lambda t, i: t[1] == i and t[2] == goods[i]["name"], lambda t, i: t[2] == goods[i]["name"],
                 lambda t, i: t[1] == i and t[4] == len(goods)):
        for t in todo:
            for i in range(len(goods)):
                if t[3] and same(t, i):
                    t[3] = take(t[0], i, t[3])
    return out


def _with_parcels(o: dict, goods: list, lst: list) -> dict:
    """The order with these parcels (as _goods_parcels lists them), written with the names its things have now."""
    o = {x: v for x, v in o.items() if x not in ("parcel", "parcels")}
    if lst:
        o["parcels"] = [{**{x: v for x, v in p.items() if x != "items"}, "of": len(goods),
                         "goods": [{"i": i, "name": goods[i]["name"], "qty": n} for i, n in sorted(p["items"].items())]} for p in lst[:50]]
    return o


def _follow_parcels(old: dict, o: dict) -> dict:
    """The order after its things were edited: what was in a parcel stays in it, what is new is not shipped yet."""
    if not (old.get("parcels") or old.get("parcel")) or not _goods_only(o):
        return o
    was, now = _running_list(old), _running_list(o)
    before = _with_parcels(old, was, _goods_parcels(old, was))
    return _with_parcels(o, now, _goods_parcels({**o, "parcels": before.get("parcels")}, now))


def _running_list(o: dict) -> list:
    """The things of an order without filament; at least one, so that a parcel has something in it."""
    return [{"name": str(g.get("name") or ""), "qty": int(g.get("qty") or 1)} for g in goods_of(o)] or [{"name": "", "qty": 1}]


@settings.changes
def order_parcel(oid: str, carrier: str = "", tracking: str = "", items: Optional[dict] = None, parcel: Optional[str] = None) -> None:
    """A parcel of an order without filament: what is in it ({place in its goods: how many}), carrier and tracking
    number. A new one without parcel id; nothing in it removes the parcel."""
    st = settings.load()
    orders = list(st.get("orders") or [])
    k = next((n for n, o in enumerate(orders) if isinstance(o, dict) and o.get("id") == oid), None)
    if k is None or not _goods_only(orders[k]):
        raise ValueError("Order not found")
    goods = _running_list(orders[k])
    lst = _goods_parcels(orders[k], goods)
    old = next((p for p in lst if p["id"] == parcel), None) if parcel else None
    if parcel and not old:
        raise ValueError("Parcel not found")
    try:
        want = {int(i): int(n) for i, n in (items or {}).items()}
    except (TypeError, ValueError, AttributeError):
        raise ValueError("Invalid request")
    if any(not 0 <= i < len(goods) or n < 1 for i, n in want.items()):
        raise ValueError("Invalid request")
    others = [p for p in lst if p is not old]
    want = {i: min(n, goods[i]["qty"] - sum(p["items"].get(i, 0) for p in others)) for i, n in want.items()}
    want = {i: n for i, n in want.items() if n > 0}
    if items and not want:
        raise ValueError("This is in another parcel already")
    if want:
        p = {"id": old["id"] if old else "p" + datetime.now().strftime("%Y%m%d%H%M%S%f")[:19], "carrier": carrier if carrier in CARRIERS else "",
             "tracking": " ".join(str(tracking or "").split())[:60], "date": old["date"] if old else datetime.now().strftime("%Y-%m-%d"), "items": want}
        lst = [p if x is old else x for x in lst] if old else lst + [p]
    else:
        lst = others
    orders[k] = _with_parcels(orders[k], goods, lst)
    settings.save({"orders": orders})


def goods_of(o: dict) -> list:
    """What an order without filament brought: its lines with count and price as recorded or read from the invoice,
    else what its name lists (no prices)."""
    gl = o.get("goods_lines")
    return [dict(g) for g in gl] if isinstance(gl, list) and gl else [{**g, "total": None} for g in order_goods(o)]


@settings.changes
def parts_from_order(oid: str, pick: Optional[list] = None) -> int:
    """Items of an order without filament as spare parts in stock: the ones picked ([{name, qty}]), else all of
    them. Items that are in stock already just count up. Returns how many were added."""
    o = next((x for x in settings.load().get("orders") or [] if isinstance(x, dict) and x.get("id") == oid), None)
    if not o or not o.get("name"):
        raise ValueError("Order not found")
    lines = goods_of(o)
    each = {g["name"].lower()[:80].strip(): round(g["total"] / max(1, int(g.get("qty") or 1)), 2) for g in lines if g.get("total") is not None}
    have = lines
    if pick is not None:
        names = {g["name"].lower() for g in lines}
        have = [{"name": " ".join(str(x.get("name") or "").split())[:80], "qty": int(number(x.get("qty") or 1, 1, 999, "amount"))}
                for x in pick if isinstance(x, dict) and " ".join(str(x.get("name") or "").split()).lower() in names]
    parts, n = spareparts.part_list(), 0
    for g in have:
        q, name = g["qty"], g["name"][:80].strip()
        hit = next((x for x in parts if str(x.get("name") or "").lower() == name.lower()), None)
        if hit:
            parts = [{**x, "qty": int(x.get("qty") or 0) + q} if x is hit else x for x in parts]
        else:
            parts.append({"id": "p" + datetime.now().strftime("%Y%m%d%H%M%S%f")[:17] + str(n), "name": name[:80], "qty": q, "min": 0,
                          "kind": spareparts.part_kind(name), "life": spareparts.nozzle_life(name), "note": "", "price": each.get(name.lower()), "order": oid, "mounted": []})
        n += q
    settings.save({"parts": parts})
    return n


def _clean_goods(goods) -> list:
    """Lines without filament as typed in: [{name, qty, total (None: no price)}], empty names left out."""
    gl = []
    if isinstance(goods, list) and len(goods) > 200:
        raise ValueError("Too many items")
    for g in goods if isinstance(goods, list) else []:
        g = g if isinstance(g, dict) else {}
        name = " ".join(str(g.get("name") or "").split())[:120]
        if not name:
            continue
        qty = int(number(g.get("qty") or 1, 1, 999, "amount"))
        t = g.get("total")
        gl.append({"name": name, "qty": qty, "total": round(number(t, 0, 100000, "amount"), 2) if t not in (None, "") else None})
    return gl


def _goods_name(gl: list) -> str:
    return ", ".join(f"{g['qty']}× {g['name']}" if g["qty"] > 1 else g["name"] for g in gl)[:200]


@settings.changes
def record_shop(conn: sqlite3.Connection, shop: str, day: str, lines: list, shipping=0, name: str = "", goods=0, supplier: str = "",
                goods_lines: Optional[list] = None, edit: str = "") -> dict:
    """A purchase from another shop, recorded for spools that are here
    already: lines [{id: product, total: price of all its spools, spools: [spool ids]}]. No credits, no invoice needed.
    The spools get the price paid (shipping shared out by price) and belong to the purchase from now on.
    name, goods: what else was bought (no filament: a camera, plates …) and what it cost; a purchase may have only that.
    goods_lines: the same line by line [{name, qty, total}], instead of name and goods.
    edit: the id of a purchase recorded before, changed to this; spools taken out of it are free again (with their price)."""
    old = None
    if edit:
        old = next((o for o in settings.load().get("orders") or [] if isinstance(o, dict) and o.get("id") == edit and o.get("kind") == "shop"), None)
        if not old:
            raise ValueError("Order not found")
    # the supplier chosen, or the one with this name, or a new one with it
    sups, sorders = suppliers.sup_all(settings.load())
    sup = next((x for x in sups if x.get("id") == supplier and supplier != suppliers.BAMBU_SUP), None) if supplier else None
    if supplier and not sup:
        raise ValueError("Supplier not found")
    shop = sup["name"] if sup else " ".join(str(shop or "").split())[:60]
    if not shop:
        raise ValueError("Enter the shop")
    if suppliers.sup_key(shop) == suppliers.sup_key("Bambu Lab"):
        raise ValueError("For Bambu Lab, record the order with “Record an order”.")
    sup = sup or next((x for x in sups if suppliers.sup_key(x.get("name")) == suppliers.sup_key(shop) and x.get("id") != suppliers.BAMBU_SUP), None)
    if not sup:
        sup = {"id": "l" + datetime.now().strftime("%Y%m%d%H%M%S%f")[:17], "name": shop, "url": "", "carrier": "", "note": "", "shipping": None, "hidden": False}
        sups = sups + [sup]
    if not is_day(day):
        raise ValueError("Enter the day of the purchase")
    if day > datetime.now().strftime("%Y-%m-%d"):
        raise ValueError("The day lies in the future")
    ship = number(shipping, 0, 1000, "shipping")
    gl = _clean_goods(goods_lines) if goods_lines is not None else []
    if goods_lines is not None:
        goods, name = round(sum(g["total"] or 0 for g in gl), 2), _goods_name(gl)
    goods = round(number(goods, 0, 100000, "amount"), 2)
    name = " ".join(str(name or "").split())[:200]
    rows, seen, spoken = [], set(), spoken_for(conn, settings.load())
    for ln in lines or []:
        try:
            pid = int(ln["id"])
            ids = sorted({int(x) for x in ln.get("spools") or []})
        except (TypeError, ValueError, KeyError):
            raise ValueError("Color not found")
        # spools of this purchase that are not in PixxelSpool any more: they were paid for all the same
        was = [it for it in (old or {}).get("items") or [] if str(it.get("id")) == str(pid)]
        here = conn.execute("SELECT COUNT(*) FROM spools WHERE product_id = ? AND order_id = ?", (pid, edit)).fetchone()[0] if was else 0
        new = len(ids) - (conn.execute(f"SELECT COUNT(*) FROM spools WHERE order_id = ? AND id IN ({','.join('?' * len(ids))})", (edit, *ids)).fetchone()[0] if was and ids else 0)
        gone = max(0, sum(int(it.get("qty") or 1) for it in was) - here - new) if was else 0       # one added now takes the place of a deleted one
        if ln.get("missing") is not None:
            gone = min(gone, max(0, int(number(ln["missing"], 0, 999, "amount"))))                    # left out by hand
        if not ids and not gone:
            continue
        conn.executemany("UPDATE spools SET order_id = NULL WHERE id = ? AND order_id = ?", [(x, g) for x in ids for g in creditbook.gone_orders(conn, settings.load())])
        sp = conn.execute(f"SELECT id, product_id, order_id, bought_refill, price, price_own FROM spools WHERE id IN ({','.join('?' * len(ids))})", ids).fetchall()
        if spoken & set(ids) or len(sp) != len(ids) or any(r["product_id"] != pid or (r["order_id"] and r["order_id"] != edit) or r["id"] in seen for r in sp):
            raise ValueError("A spool belongs to an order already")
        seen.update(ids)
        total = brands._price(ln.get("total")) if ln.get("total") not in (None, "") else None
        if total is None:
            raise ValueError("Enter a price for every color")
        p = conn.execute("SELECT p.*, l.name AS line FROM products p JOIN lines l ON l.id = p.line_id WHERE p.id = ?", (pid,)).fetchone()
        own = {r["id"] for r in sp if edit and r["order_id"] == edit and r["price_own"]}        # a price typed in at the spool stays
        rows.append({"id": pid, "qty": len(ids) + gone, "total": total, "spools": ids, "own": own,
                     "refill": sum(1 for r in sp if r["bought_refill"]) * 2 > len(sp) if sp else bool(was[0].get("refill")),
                     "name": f"{p['line']} {p['name_de'] or p['color_name'] or ''}".strip() if p else str(pid)})
    if not rows and not goods and not gl:
        raise ValueError("Choose spools or enter what else you bought")
    st = settings.load()
    if old:
        oid = edit
        keep = sorted(seen)
        marks = ",".join("?" * len(keep))
        conn.execute("UPDATE spools SET order_id = NULL WHERE order_id = ?" + (f" AND id NOT IN ({marks})" if keep else ""), [oid, *keep])
    else:
        taken = {str(o.get("id")) for o in st.get("orders") or [] if isinstance(o, dict)}
        stamp = oid = "s" + datetime.now().strftime("%Y%m%d%H%M%S")
        n = 1
        while oid in taken:
            oid, n = f"{stamp}-{n}", n + 1
    subtotal = round(sum(r["total"] for r in rows) + goods, 2)
    for r in rows:
        r["paid"] = paid(r["total"] / r["qty"], subtotal, ship)
        conn.executemany("UPDATE spools SET order_id = ?, price = ?, price_own = 0 WHERE id = ? AND (order_id IS NULL OR order_id = ?)",
                         [(oid, r["paid"], i, oid) for i in r["spools"] if i not in r["own"]])
    order = {"id": oid, "kind": "shop", "shop": shop, "supplier": sup["id"], "date": day, **({"name": name} if name else {}), **({"goods": goods} if goods else {}), **({"goods_lines": gl} if gl else {}), "shipping": round(ship, 2), "credits_used": 0, "credits_taken": 0,
             "credits_earned": 0, "credits_booked": True, "subtotal": subtotal, "total": round(subtotal + ship, 2),
             "items": [{"id": r["id"], "name": r["name"], "qty": r["qty"], "total": r["total"], "price": round(r["total"] / r["qty"], 2),
                        "paid": r["paid"], "refill": r["refill"]} for r in rows]}
    if sup.get("hidden"):           # bought there again: it shows again
        sups = [{**x, "hidden": False} if x is sup else x for x in sups]
    base = sorders if sorders is not None and not isinstance(st.get("suppliers"), list) else (st.get("orders") or [])
    if old:     # the purchase changed: what else it has (receipt, complaints) stays
        order = {**{k: v for k, v in old.items() if k not in ("name", "goods", "goods_lines")}, **order}
        order = _follow_parcels(old, order)
        settings.save({"orders": [order if isinstance(o, dict) and o.get("id") == oid else o for o in base], "suppliers": sups, **claims.claims_follow(st, oid, gl)})
    else:
        settings.save({"orders": base + [order], "suppliers": sups})
    return order


@settings.changes
def order_arrived(oid: str, day: str = "") -> None:
    """The day an order arrived (YYYY-MM-DD, empty = today): its earned credits come 14 days later. Also corrects the
    day of an order whose credits are in the balance already: they are taken out again if they are not due yet."""
    st = settings.load()
    orders = list(st.get("orders") or [])
    k = next((n for n, o in enumerate(orders) if isinstance(o, dict) and o.get("id") == oid), None)
    if k is None:
        raise ValueError("Order not found")
    today = datetime.now().date()
    try:
        got = date.fromisoformat(day) if day else today
    except ValueError:
        raise ValueError("Please choose a date")
    if got > today:
        raise ValueError("The date is in the future")
    if str(orders[k].get("date") or "")[:10] > got.isoformat():
        raise ValueError("That day is before the order date")      # BES-10: the credits would be booked at once
    due = got + timedelta(days=creditbook.CREDITS_DELAY_DAYS)
    o, credits = {**orders[k], "credits_due": due.isoformat(), "arrived": got.isoformat()}, int(st.get("credits") or 0)
    if creditbook.booked(o) and int(o.get("credits_earned") or 0) > 0 and not creditbook.added_credits(orders[k]):
        o = {**orders[k], "arrived": got.isoformat(), "credits_added": 0}       # an old invoice, or issued says the history: in the balance before
    elif creditbook.booked(o) and due > today and int(o.get("credits_earned") or 0) > 0:
        credits = max(0, credits - creditbook.added_credits(orders[k]))
        o["credits_booked"] = False
        o.pop("credits_added", None)
    orders[k] = o
    settings.save({"orders": orders, "credits": credits})
    creditbook.book_credits()


def spoken_for(conn: sqlite3.Connection, st: dict) -> set:
    """The spools that came with a recorded Bambu Lab order though they do not say so (older versions): they have the
    price paid there. They cannot be part of a purchase from another shop; any other spool without an order can."""
    out, every = set(), all_order_spools(conn, st)
    for o in st.get("orders") or []:
        if not isinstance(o, dict) or o.get("kind") in ("shop", "other"):
            continue
        paid: dict = {}
        for it in o.get("items") or []:
            if it.get("paid") is not None:
                paid.setdefault(str(it.get("id")), []).append(float(it["paid"]))
        for pid, rows in (every.get(o.get("id")) or {}).items():
            out.update(r["id"] for r in rows if r["price"] is not None and any(abs(float(r["price"]) - x) < 0.006 for x in paid.get(str(pid), [])))
    return out


def order_spools(conn: sqlite3.Connection, st: dict, oid: str) -> dict:
    """The spools that came with a recorded order: {product id: rows}. Known from the spool, else (older versions) the
    first ones of the color since the order day that no earlier order took."""
    return all_order_spools(conn, st).get(oid) or {}


def all_order_spools(conn: sqlite3.Connection, st: dict) -> dict:
    """The same for all orders in one go: {order id: {product id: rows}}."""
    colors, bought = {}, {}
    for r in conn.execute("SELECT id, product_id, price, price_own, created_at, order_id, not_ordered FROM spools ORDER BY created_at, id"):
        if r["order_id"] is not None:
            bought.setdefault(r["order_id"], []).append(r)
        if r["not_ordered"] == 0:
            colors.setdefault(int(r["product_id"]), []).append(r)
    used, out = set(), {}
    for o in st.get("orders") or []:
        if not isinstance(o, dict):
            continue
        oid = o.get("id")
        mine = out.setdefault(oid, {})
        if o.get("kind") == "shop":             # another shop: exactly the spools chosen for it, also ones noted as not ordered
            for r in bought.get(oid) or []:
                used.add(r["id"])
                mine.setdefault(int(r["product_id"]), []).append(r)
            continue
        for it in o.get("items") or []:
            if not str(it.get("id", "")).isdigit():
                continue
            pid, day, want = int(it["id"]), str(o.get("date") or ""), max(1, int(it.get("qty") or 1))
            of = colors.get(pid) or []
            rows = [r for r in of if r["order_id"] == oid and r["id"] not in used]
            rows = (rows + [r for r in of if r["order_id"] is None and r["created_at"] >= day and r["id"] not in used] if len(rows) < want else rows)[:want]
            used.update(r["id"] for r in rows)
            mine.setdefault(pid, []).extend(rows)
    return out


def order_lines(conn: sqlite3.Connection, oid: str) -> dict:
    """The colors of a recorded order as "Edit order" shows them, like the lines of "Record an order": the color, number,
    price of the line, refill, and how many of its spools have arrived already (those cannot be taken out)."""
    st = settings.load()
    o = next((x for x in st.get("orders") or [] if isinstance(x, dict) and x.get("id") == oid), None)
    if o is None:
        raise ValueError("Order not found")
    mine, out, came = order_spools(conn, st, oid), [], {}
    for it in o.get("items") or []:
        if not str(it.get("id", "")).isdigit():
            continue
        p = conn.execute("SELECT p.*, l.name AS line, l.brand FROM products p JOIN lines l ON l.id = p.line_id WHERE p.id = ?", (int(it["id"]),)).fetchone()
        if p:
            qty, rest = max(1, int(it.get("qty") or 1)), came.setdefault(int(it["id"]), len(mine.get(int(it["id"])) or []))
            came[int(it["id"])] = rest - min(rest, qty)
            out.append({**dict(p), "qty": qty, "total": it.get("total"), "refill": bool(it.get("refill")),
                        **({"free": True} if it.get("free") else {}), "arrived": min(rest, qty)})
    return {"order": {**o, "cred_fixed": creditbook.checked(st, o), "cred_late": creditbook.late(st, o)}, "lines": out,
            "extra": [{"name": it.get("name"), "qty": it.get("qty"), "total": it.get("total")} for it in o.get("items") or [] if not str(it.get("id", "")).isdigit()]}


def on_way(conn: sqlite3.Connection, lst: list, oid: str, pid: int, left: int, refill: bool) -> list:
    """The shopping list with left spools of a color still on the way with order oid (0: none any more). A color on the
    list and not ordered yet becomes part of the order."""
    lst = list(lst)
    i = next((n for n, e in enumerate(lst) if shoplist.match_entry(e, pid, oid)), None)
    if left <= 0:
        return [e for n, e in enumerate(lst) if n != i]
    if i is None:
        i = next((n for n, e in enumerate(lst) if shoplist.open_entries(e) and e["id"] == pid), None)
        if i is not None:
            lst[i] = {**{a: b for a, b in lst[i].items() if a not in ("price", "cart")}, "state": "ordered", "order": oid}
        else:
            lst.append({"id": pid, "since": datetime.now().strftime("%Y-%m-%d %H:%M:%S"), "state": "ordered", "order": oid})
            i = len(lst) - 1
    d = shoplist.split_of(lst[i])
    lst[i] = {**lst[i], "refill": refill, "qty": 99}
    got = shoplist.items_got(conn, lst)[i]
    lst[i]["qty"] = min(99, left + got)         # the entry counts the spools added since, like the list does
    if d:                                       # spools in a parcel stay there, new ones are not shipped yet
        lst[i] = shoplist.with_split(lst[i], shoplist.fit_split(d, lst[i]["qty"] - min(got, int(lst[i].get("loose") or 0))))
    return lst


def _relines(conn: sqlite3.Connection, st: dict, o: dict, lines: list, mine: dict) -> tuple:
    """Edit order: the colors of the order as the dialog lists them now ([{id, qty, total, refill}], in their order).
    A color can come from the shopping list, change its number or refill, or leave the order (back on the shopping list,
    not ordered); spools that have arrived already stay part of it. Returns (items, shopping list)."""
    oid = o["id"]
    old: dict = {}                              # a color can be there twice: as a spool and as a refill, or one as a gift
    for it in o.get("items") or []:
        old.setdefault(str(it.get("id")), []).append(it)
    lst, items, sums = list(st.get("shop_list") or []), [], {}
    for ln in lines or []:
        try:
            pid, qty = int(ln["id"]), max(1, min(99, int(ln.get("qty") or 1)))
        except (TypeError, ValueError, KeyError):
            continue
        p = conn.execute("SELECT p.*, l.name AS line FROM products p JOIN lines l ON l.id = p.line_id WHERE p.id = ?", (pid,)).fetchone()
        if not p:
            raise ValueError("Color not found")
        refill = p["sold_as"] == "refill" or (p["sold_as"] != "spool" and bool(ln.get("refill")))
        was = old.get(str(pid)) or []
        free = [it for it in was if not any(it is x for x in (sums.get(pid) or {}).get("used", []))]
        prev = next((it for it in free if bool(it.get("refill")) == refill and bool(it.get("free")) == bool(ln.get("free"))), None) \
            or next((it for it in free if bool(it.get("refill")) == refill), None) or (free[0] if free else None)
        name = prev.get("name") if prev and prev.get("name") else f"{p['line']} {p['name_de'] or p['color_name'] or ''}".strip()
        total = brands._price(ln.get("total")) if ln.get("total") not in (None, "") else None
        items.append({**{a: b for a, b in (prev or {}).items() if a not in ("paid",)}, "id": pid, "name": name, "qty": qty, "total": total,
                      "refill": refill, **({"paid": prev.get("paid")} if prev and "paid" in prev else {})})
        x = sums.setdefault(pid, {"qty": 0, "refill": refill, "name": name, "used": [], "grew": False})
        x["qty"] += qty
        if not prev or qty > int(prev.get("qty") or 1) or bool(prev.get("refill")) != refill:
            x["grew"], x["refill"] = True, refill                # the line with more spools than before is the one on its way
        if prev:
            x["used"].append(prev)
    for pid, x in sums.items():
        came, was = len(mine.get(pid) or []), old.get(str(pid)) or []
        if x["qty"] < came:
            raise ValueError(f"More spools of this color have arrived already: {x['name']}")
        left = x["qty"] - came
        if was:     # only what the number changed by: a spool deleted since, or never linked, is not on its way again
            n = next((n for n, e in enumerate(lst) if shoplist.match_entry(e, pid, oid)), None)
            before = max(0, int(lst[n].get("qty") or 1) - shoplist.items_got(conn, lst)[n]) if n is not None else 0
            if n is not None and not x["grew"]:
                x["refill"] = bool(lst[n].get("refill"))
            left = min(left, max(0, before + x["qty"] - sum(max(1, int(it.get("qty") or 1)) for it in was)))
        lst = on_way(conn, lst, oid, pid, left, x["refill"])
    for k, its in old.items():
        if not k.isdigit():
            items.extend(its)                   # not a color of the catalog: stays as it is
            continue
        if int(k) in sums:
            continue
        it = its[0]
        if mine.get(int(k)):
            raise ValueError(f"Spools of this color have arrived already: {it.get('name') or k}")
        lst = on_way(conn, lst, oid, int(k), 0, False)
        if not any(shoplist.open_entries(e) and e["id"] == int(k) for e in lst):      # not bought after all: back on the shopping list
            lst.append({"id": int(k), "since": datetime.now().strftime("%Y-%m-%d %H:%M:%S"), "qty": min(99, sum(int(x.get("qty") or 1) for x in its)),
                        **({"refill": True} if it.get("refill") else {})})
    if not items:
        raise ValueError("Nothing selected")
    return items, lst


@settings.changes
def edit_order(conn: sqlite3.Connection, oid: str, day=None, totals: Optional[list] = None, shipping=None, credits_used=None,
               credits_earned=None, relist: bool = False, gift=None, lines: Optional[list] = None, goods: Optional[list] = None) -> dict:
    """Correct a recorded order: its day, the price of each line (totals, as the order lists them), shipping and credits;
    None leaves a value alone. The price per spool is shared out again and goes to the spools of the order, those still
    on the way included; a spool with a price of its own (entered by hand) keeps it.
    Returns {"order", "spools": spools with a new price, "kept": spools that kept theirs}."""
    st = settings.load()
    orders = list(st.get("orders") or [])
    k = next((n for n, o in enumerate(orders) if isinstance(o, dict) and o.get("id") == oid), None)
    if k is None:
        raise ValueError("Order not found")
    old, other = orders[k], orders[k].get("kind") == "other"
    o = {**old, "items": [dict(it) for it in old.get("items") or []]}
    mine = order_spools(conn, st, oid)
    relisted = None
    if lines is not None and not other:         # the colors themselves changed (number, refill, taken out, added)
        o["items"], relisted = _relines(conn, st, o, lines, mine)
        totals = [it.get("total") for it in o["items"]]
    if goods is not None and other:             # what it brought, line by line: name, count, price (optional)
        gl, was = _clean_goods(goods), [g for g in old.get("goods_lines") or [] if isinstance(g, dict)]
        cost = lambda ls: round(sum(float(g.get("total") or 0) for g in ls), 2)
        priced = any(g.get("total") is not None for g in was)
        if not gl and (was or old.get("name")) and float(old.get("subtotal") or 0):
            raise ValueError("Enter at least one item, or delete the order")
        o["goods_lines"] = gl
        o["name"] = _goods_name(gl)
        o = _follow_parcels(old, o)
        if any(g["total"] is not None for g in gl) or priced:
            # a discount of the whole order (on the invoice) is not in its lines: it stays
            less = max(0.0, cost(was) - float(old.get("subtotal") or 0)) if priced and old.get("invoice") else 0.0
            o["subtotal"] = round(max(0.0, cost(gl) - less), 2)
    if day is not None:
        try:
            d = date.fromisoformat(str(day))
        except ValueError:
            raise ValueError("Please choose a date")
        if d > datetime.now().date():
            raise ValueError("The date is in the future")
        first = min((str(r["created_at"])[:10] for rows in mine.values() for r in rows), default="")
        if first and d.isoformat() > first and d.isoformat() != old.get("date"):
            raise ValueError("The first spool of this order came in before that day")
        if old.get("arrived") and d.isoformat() > str(old["arrived"]) and d.isoformat() != old.get("date"):
            raise ValueError("That day is before the order date")
        o["date"] = d.isoformat()
    if shipping is not None:
        o["shipping"] = round(number(shipping, 0, 1000, "shipping"), 2)
    was_gift = float(old.get("gift") or 0)
    if gift is not None:
        o["gift"] = round(number(gift, 0, 100000, "store credit"), 2)
        if not o["gift"]:
            o.pop("gift")
    was_used, was_earned = int(old.get("credits_used") or 0), int(old.get("credits_earned") or 0)
    used = was_used if credits_used is None else int(number(credits_used, 0, 10 ** 7, "credits"))
    earned = was_earned if credits_earned is None else int(number(credits_earned, 0, 10 ** 7, "credits"))
    if other and not used and not earned and not (old.get("shop_no") or old.get("imported")):
        raise ValueError("Please enter the credits")
    # BES-3: give back only what the order took, and take no more than there is
    have = int(st.get("credits") or 0) + creditbook.taken(old)
    o.update(credits_used=used, credits_earned=earned, credits_taken=creditbook.taken(old) if used == was_used or old.get("imported") else min(have, used))     # an imported one never took any
    if earned != was_earned:
        o.pop("credits_estimated", None)        # typed in by hand
    n = kept = 0
    lst = relisted if relisted is not None else st.get("shop_list") or []
    if other:
        o["total"] = creditbook.due(float(o.get("subtotal") or 0), float(o.get("shipping") or 0) - creditbook.money_off(o))
    else:
        if totals is not None:
            if len(totals) != len(o["items"]):
                raise ValueError("The order has changed in the meantime")
            for it, t in zip(o["items"], totals):
                it["total"] = brands._price(t) if t not in (None, "") else None
                it["price"] = round(it["total"] / max(1, int(it.get("qty") or 1)), 2) if it["total"] is not None else None
        o["subtotal"] = sub = round(sum(float(it["total"]) for it in o["items"] if it.get("total") is not None), 2)
        extra = float(o.get("shipping") or 0) - creditbook.money_off(o)
        o["total"] = creditbook.due(sub, extra)
        if totals is not None or shipping is not None or used != was_used or abs(float(o.get("gift") or 0) - was_gift) > 0.005:
            done: set = set()
            for it in o["items"]:
                before = it.get("paid")
                it["paid"] = paid(float(it["total"]) / max(1, int(it.get("qty") or 1)), sub, extra) if it.get("total") is not None else None
                if not str(it.get("id", "")).isdigit():
                    continue
                pid = int(it["id"])
                # the spools of this line (a color can be on an order twice: as a spool and as a refill, or one as a gift)
                rows = mine.get(pid) or []
                if sum(1 for x in o["items"] if str(x.get("id")) == str(it["id"])) > 1:
                    near = [r for r in rows if r["id"] not in done and (r["price"] is None or (before is not None and abs(float(r["price"]) - float(before)) < 0.006))]
                    rows = (near + [r for r in rows if r["id"] not in done and r not in near])[:max(1, int(it.get("qty") or 1))]
                    done.update(r["id"] for r in rows)
                lp = brands.line_price(conn, pid) if relist else None
                for r in rows if it["paid"] != before or relist else []:
                    if r["price"] is not None and it["paid"] is not None and abs(float(r["price"]) - float(it["paid"])) < 0.006:
                        continue                # has that price already
                    if r["price"] is None or (before is not None and abs(float(r["price"]) - float(before)) < 0.006) \
                            or (lp is not None and not r["price_own"] and abs(float(r["price"]) - float(lp)) < 0.006):    # invoice: list price → paid
                        n += conn.execute("UPDATE spools SET price = ? WHERE id = ?", (it["paid"], r["id"])).rowcount
                    else:
                        kept += 1
                twin = any(x is not it and str(x.get("id")) == str(it["id"]) and bool(x.get("refill")) != bool(it.get("refill")) for x in o["items"])
                lst = [({**{a: b for a, b in e.items() if a != "price"}, **({"price": it["paid"]} if it["paid"] is not None else {})})
                       if shoplist.match_entry(e, pid, oid) and not (twin and bool(e.get("refill")) != bool(it.get("refill"))) else e for e in lst]
    credits = have - o["credits_taken"]
    if creditbook.added_credits(old):
        credits += earned - was_earned          # in the balance already: only the difference
        o["credits_added"] = max(0, creditbook.added_credits(old) + earned - was_earned)
    if creditbook.checked(st, old):                       # compared with Bambu Lab since: that balance stays, so does the redeemed sum
        credits = int(st.get("credits") or 0) + (earned - was_earned if creditbook.late(st, old) else 0)
        if creditbook.late(st, old):
            o["credits_added"] = max(0, creditbook.added_credits(old) + earned - was_earned)
        o["credits_taken"] = used if not old.get("imported") else creditbook.taken(old)
        if used != was_used:
            st["credits_used_before"] = max(0, int(st.get("credits_used_before") or 0) - (used - was_used))
    elif earned and not was_earned:             # earned credits added later: they come 14 days after the delivery as usual
        o["credits_booked"] = False
        if not other and not any(not shoplist.open_entries(e) and e.get("order") == oid for e in lst):
            got = creditbook.received(conn, old) or date.fromisoformat(str(o["date"])[:10])
            o["credits_due"] = (got + timedelta(days=creditbook.CREDITS_DELAY_DAYS)).isoformat()
            if old.get("imported") and o["credits_due"] <= datetime.now().date().isoformat():     # a past order: the balance had them long ago
                o.update(credits_booked=True, credits_added=0)
    if not earned:
        o["credits_booked"] = True
        o.pop("credits_due", None)
    orders[k] = o
    settings.save({"orders": orders, "shop_list": lst, "credits": max(0, credits), **(claims.claims_follow(st, oid, o["goods_lines"]) if goods is not None and other else {}),
                   **({"credits_used_before": st["credits_used_before"]} if "credits_used_before" in st else {})})
    creditbook.book_credits()
    return {"order": o, "spools": n, "kept": kept}


@settings.changes
def delete_order(conn: sqlite3.Connection, oid: str, keep: bool = False) -> int:
    """Remove a recorded order; the credits balance goes back as before. Its spools stay with their prices. What is still
    on the way leaves the shopping list, or with keep goes back on it as not ordered yet. Returns how many spools that were."""
    st = settings.load()
    o = next((x for x in st.get("orders") or [] if isinstance(x, dict) and x.get("id") == oid), None)
    if not o:
        raise ValueError("Order not found")
    lst = st.get("shop_list") or []
    out, back, n = [], [], 0
    for e, g in zip(lst, shoplist.items_got(conn, lst)):
        if shoplist.open_entries(e) or (e.get("order") or "") != oid:
            out.append(e)
            continue
        left = int(e.get("qty") or 1) - g
        if left > 0:
            n += left
            back.append((e, left))
    for e, left in back if keep else []:
        j = next((i for i, x in enumerate(out) if shoplist.match_entry(x, e["id"], None)), None)
        if j is not None:                       # the color is noted again already: one entry with both counts
            out[j] = {**out[j], "qty": min(99, int(out[j].get("qty") or 1) + left)}
        else:
            out.append({"id": e["id"], "since": datetime.now().strftime("%Y-%m-%d %H:%M:%S"), "qty": left,
                        **({"refill": True} if e.get("refill") else {})})
    if o.get("kind") == "shop":                 # another shop: its spools can go to a purchase again
        conn.execute("UPDATE spools SET order_id = NULL WHERE order_id = ?", (oid,))
    # its spools must not count for another order of the same color now
    for rows in ([] if o.get("kind") == "shop" else order_spools(conn, st, oid).values()):
        conn.executemany("UPDATE spools SET order_id = ? WHERE id = ? AND order_id IS NULL", [(oid, r["id"]) for r in rows])
    settings.save({"orders": [x for x in st.get("orders") or [] if x is not o], "shop_list": out, **creditbook.give_back(st, o),
                   "claims": [c for c in st.get("claims") or [] if not (isinstance(c, dict) and c.get("order") == oid)],     # its complaints go with it
                   "parcels": [x for x in st.get("parcels") or [] if x.get("order") != oid]})
    return n


@settings.changes
def order_again(conn: sqlite3.Connection, oid: str) -> int:
    """#78: put the colors of a recorded order back on the shopping list (on top of what is noted already), with
    the same number of spools and refill choice. Returns the number of spools added."""
    o = next((x for x in settings.load().get("orders") or [] if x.get("id") == oid), None)
    if not o:
        raise ValueError("Order not found")
    n = 0
    for it in o.get("items") or []:
        try:
            pid, qty = int(it["id"]), max(1, min(99, int(it.get("qty") or 1)))
        except (TypeError, ValueError, KeyError):
            continue
        if not conn.execute("SELECT 1 FROM products WHERE id = ?", (pid,)).fetchone():
            continue
        cur = next((p for p in shoplist.noted(conn, settings.load()) if p["id"] == pid and p["state"] != "ordered"), None)
        shoplist.toggle_noted(conn, pid, True, min(99, (cur["qty"] if cur else 0) + qty))
        shoplist.set_entry(pid, None, bool(it.get("refill")))
        n += qty
    return n


CARRIERS = ("dhl", "dpd", "ups", "gls", "hermes", "fedex", "post_at", "other")


@settings.changes
def set_parcel(order: str, ids: list, carrier: str = "", tracking: str = "", parcel: Optional[str] = None,
               counts: Optional[dict] = None, conn: Optional[sqlite3.Connection] = None) -> None:
    """#71: Bambu Lab often ships one order in several parcels. Mark which colors of an order are in a parcel
    (ids = product ids) with the carrier and tracking number; a new parcel without parcel id, no ids = remove it.
    counts {product id: n}: only n of a color's spools still on the way are in it (the others come in another parcel)."""
    st = settings.load()
    lst, parcels = st.get("shop_list") or [], list(st.get("parcels") or [])
    try:
        want = {int(x) for x in ids or []}
    except (TypeError, ValueError):
        raise ValueError("Color not found")
    order = str(order or "")
    if parcel and not any(x["id"] == parcel for x in parcels):
        raise ValueError("Parcel not found")
    pid = parcel or "p" + datetime.now().strftime("%Y%m%d%H%M%S%f")[:19]
    try:
        counts = {int(k): int(v) for k, v in (counts or {}).items()}
    except (TypeError, ValueError):
        raise ValueError("Invalid request")
    pmap = {x.get("id"): x for x in parcels}
    got = dict(zip(range(len(lst)), shoplist.items_got(conn, lst))) if conn is not None else {}
    out = []
    for i, e in enumerate(lst):
        if e.get("state") == "ordered" and (e.get("order") or "") == order:
            d, qty = shoplist.split_of(e), int(e.get("qty") or 1)
            away = dict(shoplist.parcel_parts(e, got.get(i, 0), pmap))
            here = {k: v - away.get(k, 0) for k, v in d.items()}        # what of each parcel came in already
            loose = lambda: max(0, got.get(i, 0) - sum(here.get(k, 0) for k in d))      # … and what came without one
            if e["id"] in want:
                d.setdefault(pid, 0)
                n = qty - loose() - sum(v for k, v in d.items() if k != pid)
                if e["id"] in counts:       # what the page shows still on the way, plus what of this parcel came in already
                    n = min(n, max(1, counts[e["id"]] + here.get(pid, 0)))
                d[pid] = max(0, n)          # (none left: all of them are in another parcel already)
            elif want and here.get(pid, 0) > 0:     # taken out of the parcel: only what of it came in already stays with it
                d[pid] = here[pid]
            else:
                d.pop(pid, None)
            n = loose() if d else 0
            e = shoplist.with_split({k: v for k, v in e.items() if k != "loose"}, d)
            if n and shoplist.split_of(e):
                e["loose"] = n
        out.append(e)
    used = {k for e in out for k in shoplist.split_of(e)}
    if want and not parcel and pid not in used:         # tapped twice, or recorded on another device a moment ago
        raise ValueError("This is in another parcel already")
    running = {e.get("order") or "" for e in out if e.get("state") == "ordered"}
    used |= {x["id"] for x in parcels if x.get("order") in running}     # arrived parcels stay while their order runs
    if not want:                                # removed by hand
        used -= {pid} - {k for e in out for k in shoplist.split_of(e)}
    if want:
        p = {"id": pid, "order": order, "carrier": carrier if carrier in CARRIERS else "", "tracking": str(tracking or "").strip()[:60],
             "date": next((x["date"] for x in parcels if x["id"] == pid), datetime.now().strftime("%Y-%m-%d"))}
        parcels = [x for x in parcels if x["id"] != pid] + [p]
    parcels = [x for x in parcels if x["id"] in used]        # parcels whose spools have all arrived are dropped
    settings.save({"shop_list": out, "parcels": parcels})


@settings.changes
def reorder(ids: list) -> None:
    """#68: sort the shopping list like the shop order (ids first in that order, the rest behind)."""
    lst = settings.load().get("shop_list") or []
    pos = {}
    for i, x in enumerate(ids or []):
        try:
            pos.setdefault(int(x), i)
        except (TypeError, ValueError):
            continue
    settings.save({"shop_list": sorted(lst, key=lambda e: pos.get(e["id"], len(pos)) if shoplist.open_entries(e) else len(pos))})


def next_order(conn: sqlite3.Connection, product_id: int, order: Optional[str] = None) -> Optional[dict]:
    """The oldest open order (or just this one) a spool of this color is still missing from: {"order", "price", "refill"}, or None."""
    lst = settings.load().get("shop_list") or []
    miss = [e for e, g in zip(lst, shoplist.items_got(conn, lst)) if e["id"] == product_id and not shoplist.open_entries(e) and g < int(e.get("qty") or 1)
            and (order is None or (e.get("order") or "") == order)]
    if not miss:
        return None
    e = min(miss, key=lambda e: (e.get("order") or "", e["since"]))
    r = conn.execute("SELECT sold_as FROM products WHERE id = ?", (product_id,)).fetchone()
    sold = r["sold_as"] if r else None
    return {"order": e.get("order") or "", "price": e.get("price"), "refill": sold == "refill" or (sold != "spool" and bool(e.get("refill")))}


@settings.changes
def set_min_stock(conn: sqlite3.Connection, product_id: int, n: int) -> None:
    """Minimum number of spools of one color (0 = no minimum: on the list only when the last one is used up; kept
    as 0 when there is a minimum for all colors)."""
    if not conn.execute("SELECT 1 FROM products WHERE id = ?", (product_id,)).fetchone():
        raise ValueError("Color not found")
    st = settings.load()
    ms = dict(st.get("min_stock") or {})
    ms.pop(str(product_id), None)
    if n > 0 or st.get("min_stock_all"):
        ms[str(product_id)] = min(99, int(n))
    settings.save({"min_stock": ms})
