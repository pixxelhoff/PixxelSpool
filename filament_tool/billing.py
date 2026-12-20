"""Shop invoices: matching their lines with an order, so it gets the prices really paid (reading the PDF: invoice.py)."""
from __future__ import annotations

import math
import re
import sqlite3
from datetime import date, datetime
from typing import Optional

from . import creditbook, orderbook, settings, shoplist

# --- shop invoices (PDF): the prices really paid for an order -------------------------------------------------------

INVOICE_DAYS = 7            # an invoice belongs to a recorded order of about the same day …
INVOICE_SHARE = 0.5         # … with at least half of its colors


def _inv_product(conn: sqlite3.Connection, ln: dict) -> Optional[sqlite3.Row]:
    """The color of an invoice line: by the chip's variant id (the start of the SKU), else by its Bambu Lab number."""
    q = "SELECT p.id, p.name_de, p.color_name, l.name AS line, l.price AS list FROM products p JOIN lines l ON l.id = p.line_id WHERE "
    r = conn.execute(q + "p.variant_id = ?", (ln["variant"],)).fetchone() if ln.get("variant") else None
    if not r and ln.get("code"):
        r = conn.execute(q + "p.bambu_no = ?", (ln["code"],)).fetchone()
    if not r and ln.get("variant"):             # a chip assigned to a color by hand
        r = conn.execute(q + "p.id = (SELECT product_id FROM tag_map WHERE variant_id = ?)", (ln["variant"],)).fetchone()
    return r


# Bambu Lab EU store, shipping of "filament & accessories": a flat fee below a subtotal, free above it. Printers, AMS,
# purifier and S1 have their own fee per piece on top, whatever else is in the order (shipping policy of the store).
_FLAT_EU = {"DE": (5.0, 55.0), **{c: (20.0, 119.0) for c in ("CH", "NO", "MT", "CY")},
            **{c: (10.0, 55.0) for c in ("AT", "BE", "NL", "FR", "LU", "IE", "CZ", "PL", "HU", "LV", "LT", "SK", "SI", "EE", "RO",
                                       "BG", "HR", "DK", "SE", "FI", "IT", "ES", "PT", "GR")}}
# a line with a shipping fee of its own: printers, AMS, smoke purifier, S1 (by name; spare parts for them cost less)
_OWN_FEE = re.compile(r"\b(?:A1(?: mini)?|A2L?|P1[PS]|P2S|P3|X1[CE]?|X2D|H2[CDS]|H3|R1|AMS(?: Lite| HT| 2 Pro)?|S1)\b|purifier|rauchreiniger", re.I)
OWN_FEE_MIN = 90.0          # … and a unit price of at least this much


def _own_fee(ln: dict) -> bool:
    unit = float(ln.get("total") or 0) / max(1, int(ln.get("qty") or 1))
    return bool(_OWN_FEE.search(f"{ln.get('name') or ''} {ln.get('color') or ''}")) and unit >= OWN_FEE_MIN


def _flat_fee() -> Optional[tuple]:
    """(fee, free from) for filament and accessories in the user's country, None when not known."""
    st = settings.load()
    return _FLAT_EU.get(str(st.get("country") or "")) if (st.get("store") or "eu") == "eu" else None


def _inv_money(inv: dict, goods: float, filament: float, own: float = 0.0) -> tuple:
    """(shipping, credits used, factor) of the filament part of an invoice. The grand total is what was paid.
    Filament only: shipping minus order discount and credits come from it (the shop rounds its discount); a discount
    larger than the shipping lowers the line prices (factor). With other things on it: Bambu Lab charges printers, AMS
    and purifiers (own) a fee of their own; filament and accessories share one flat fee, charged when they come to
    less than a set sum (5 € below 55 € in Germany), whatever else is in the order. The spools get their share of that
    flat fee, of the order discount and of the credits, by price."""
    total = inv.get("total")
    credit = round(float(inv.get("credit") or 0), 2)
    if filament >= goods - 0.005:
        extra = (float(total) - goods) if total is not None else float(inv.get("shipping") or 0) - float(inv.get("discount") or 0) - credit
        ship = extra + credit
        if total is not None and -0.05 <= ship < -0.004 and not float(inv.get("shipping") or 0) and not float(inv.get("discount") or 0):
            # no shipping, no discount, yet a few cents less paid: the credit line is rounded (39,35 € printed, 3937
            # credits taken), the grand total is what left the account
            credit, ship = round(credit - ship, 2), 0.0
        factor = 1.0
        if ship < 0 and filament > 0:
            factor, ship = max(0.0, 1 + ship / filament), 0.0
        return round(ship, 2), int(round(credit * creditbook.CREDITS_PER_UNIT)), factor
    share = filament / goods if goods > 0 else 0.0
    shipping, discount = float(inv.get("shipping") or 0), float(inv.get("discount") or 0)
    bucket = goods - own                    # filament and accessories
    if own <= 0.005:
        flat = shipping                     # nothing with a fee of its own: the whole shipping is the flat fee
    else:
        rule = _flat_fee()
        after = bucket * (1 - discount / goods) if goods > 0 else bucket
        flat = min(shipping, rule[0]) if rule and after < rule[1] - 0.005 else 0.0
    ship = flat * filament / bucket if bucket > 0 else 0.0
    net = ship - discount * share
    factor = 1.0
    if net < 0 and filament > 0:
        factor, net = max(0.0, 1 + net / filament), 0.0
    return round(net, 2), int(round(credit * share * creditbook.CREDITS_PER_UNIT)), factor


def inv_items(conn: sqlite3.Connection, inv: dict) -> dict:
    """The filament of an invoice per color and spool/refill, with what is not filament or not known here."""
    items, other, unknown = {}, [], []
    for ln in inv.get("lines") or []:
        if not ln.get("variant"):
            other.append({"name": ln.get("name") or ln.get("sku") or "", "qty": ln.get("qty") or 1, "total": ln.get("total")})
            continue
        p = _inv_product(conn, ln)
        if not p:
            unknown.append({"name": f"{ln.get('name') or ''} {ln.get('color') or ''}".strip(), "code": ln.get("code") or ln.get("variant"),
                            "qty": ln.get("qty") or 1, "total": ln.get("total")})
            continue
        k = (p["id"], bool(ln.get("refill")), bool(ln.get("gift")))
        it = items.setdefault(k, {"id": p["id"], "name": f"{p['line']} {p['name_de'] or p['color_name'] or ''}".strip(),
                                  "refill": k[1], "qty": 0, "total": 0.0, "list": p["list"], **({"free": True} if k[2] else {})})
        it["qty"] += int(ln.get("qty") or 1)
        it["total"] = round(it["total"] + float(ln.get("total") or 0), 2)
    goods = sum(float(ln.get("total") or 0) for ln in inv.get("lines") or [])
    filament = sum(it["total"] for it in items.values()) + sum(float(u["total"] or 0) for u in unknown)
    own = sum(float(ln.get("total") or 0) for ln in inv.get("lines") or [] if not ln.get("variant") and _own_fee(ln))
    ship, used, factor = _inv_money(inv, goods, filament, own)
    goods_ = list(items.values()) + unknown             # (not in the catalog: the discount holds for it too)
    for it in goods_:
        it["total"] = round(float(it["total"] or 0) * factor, 2)
    off = 0.0
    if goods_ and not other and inv.get("total") is not None:
        off = round(float(inv["total"]) - ship + used / creditbook.CREDITS_PER_UNIT - sum(it["total"] for it in goods_), 2)
    if off and abs(off) < 0.1:                  # only filament: cents lost by rounding each line go on the biggest one
        big = max(goods_, key=lambda it: it["total"])
        big["total"] = round(big["total"] + off, 2)
    return {"items": list(items.values()), "other": other, "unknown": unknown, "shipping": ship, "credits_used": used}


def inv_meta(inv: dict) -> dict:
    """What an order remembers about its invoice: its number, the day it was added and which PDF it is."""
    return {"no": inv.get("invoice_no") or "", "added": datetime.now().strftime("%Y-%m-%d"), **({"pdf": inv["pdf"]} if inv.get("pdf") else {})}


def _inv_summary(inv: dict) -> dict:
    return {k: inv.get(k) for k in ("order_no", "invoice_no", "date", "paid", "invoice_date", "currency", "subtotal", "discount", "credit", "shipping", "total")}


def _inv_guess(orders: list, inv: dict, ids: set) -> Optional[str]:
    """A recorded order this invoice probably belongs to: about the same day, mostly the same colors, no invoice yet."""
    try:
        day = date.fromisoformat(inv.get("date") or "")
    except ValueError:
        return None
    best, score = None, 0.0
    for o in orders:
        if o.get("kind") in ("other", "shop") or o.get("shop_no") or o.get("invoice") or not o.get("items"):
            continue
        try:
            if abs((date.fromisoformat(str(o.get("date"))[:10]) - day).days) > INVOICE_DAYS:
                continue
        except ValueError:
            continue
        mine = {int(it["id"]) for it in o["items"] if str(it.get("id", "")).isdigit()}
        s = len(mine & ids) / max(len(mine | ids), 1)
        if s >= INVOICE_SHARE and s > score:
            best, score = o["id"], s
    return best


def _other_money(inv: dict, got: dict) -> dict:
    """What an invoice without filament (nozzles, an AMS …) says about the order: its goods after discount, shipping,
    credits used and the total paid."""
    goods = sum(float(x.get("total") or 0) for x in got["other"])
    sub = round(goods - float(inv.get("discount") or 0), 2)
    ship = round(float(inv.get("shipping") or 0), 2)
    total = inv.get("total")
    total = round(float(total), 2) if total is not None else round(sub + ship - float(inv.get("credit") or 0), 2)
    return {"subtotal": sub, "shipping": ship, "credits_used": max(0, int(round((sub + ship - total) * creditbook.CREDITS_PER_UNIT))), "total": total}


def _other_fits(o: dict, money: dict) -> bool:
    """Whether an order without filament, recorded by hand, is the one of an invoice: no invoice yet, not a reward or
    voucher from the credit history, and about the same amount (or, with only its credits recorded, none or the same credits used)."""
    if o.get("kind") != "other" or o.get("shop_no") or o.get("invoice") or o.get("imported"):
        return False
    sub = float(o.get("subtotal") or 0)
    if sub:                                     # goods with goods, or what was paid in all (shipping typed into the amount)
        near = lambda a, b: abs(float(a or 0) - float(b or 0)) <= max(1.0, 0.02 * abs(float(b or 0)))
        return near(sub, money["subtotal"]) or near(o.get("total"), money["total"])
    return int(o.get("credits_used") or 0) in (0, int(money["credits_used"]))


def _other_plan(orders: list, inv: dict, oid: Optional[str], target: Optional[dict], same: Optional[dict], res: dict, got: dict) -> dict:
    """An invoice without filament: it goes to an order without filament (the one given, the one with its shop order
    number, else one of about the same day without an invoice, as added by hand in earlier versions), else a new one."""
    try:
        day = date.fromisoformat(inv.get("date") or "")
    except ValueError:
        day = None
    if not target and oid != "new" and day:
        near, money = [], _other_money(inv, got)
        for o in orders:
            if not _other_fits(o, money):
                continue
            try:
                gap = abs((date.fromisoformat(str(o.get("date"))[:10]) - day).days)
            except ValueError:
                continue
            if gap <= INVOICE_DAYS:
                near.append((gap, o))
        target = min(near, key=lambda x: x[0])[1] if near else None
        res["guessed"] = bool(target)
    res.update(kind="other", **_other_money(inv, got))
    if target:
        res["order"], res["date"], res["same"] = target["id"], target.get("date"), bool(same and same["id"] == target["id"])
        res["old"] = {"shipping": target.get("shipping") or 0, "credits_used": int(target.get("credits_used") or 0),
                      "subtotal": target.get("subtotal") or 0, "total": target.get("total") or 0}
    return res


def other_part(orders: list, inv: dict, got: dict) -> Optional[dict]:
    """The rest of an invoice with filament and other things (a printer, a plate …): it becomes an order without filament
    of its own (or goes to one of about the same day added by hand in earlier versions), so the spending is complete.
    {name, subtotal, shipping, credits_used, total, order (that one or None)}; None when there is nothing else on it."""
    if not got["other"] or inv.get("total") is None:
        return None
    goods = sum(float(ln.get("total") or 0) for ln in inv.get("lines") or [])
    mine = sum(float(x.get("total") or 0) for x in got["other"])
    used_f = int(got["credits_used"])
    filament = sum(it["total"] for it in got["items"]) + sum(float(u.get("total") or 0) for u in got["unknown"])
    total = round(float(inv["total"]) - filament - got["shipping"] + used_f / creditbook.CREDITS_PER_UNIT, 2)
    used = max(0, int(round(float(inv.get("credit") or 0) * creditbook.CREDITS_PER_UNIT)) - used_f)
    sub = round(mine - float(inv.get("discount") or 0) * (mine / goods if goods > 0 else 0), 2)
    ship = round(min(float(inv.get("shipping") or 0), max(0.0, total - sub + used / creditbook.CREDITS_PER_UNIT)), 2)
    sub = round(total - ship + used / creditbook.CREDITS_PER_UNIT, 2)      # what is left, so both orders add up to the invoice
    if _rest_done(orders, inv, got):
        return None                         # recorded with this invoice already
    near = None
    try:
        day = date.fromisoformat(inv.get("date") or "")
        cands = [(abs((date.fromisoformat(str(o.get("date"))[:10]) - day).days), o) for o in orders
                 if _other_fits(o, {"subtotal": sub, "credits_used": used, "total": total}) and re.fullmatch(r"\d{4}-\d{2}-\d{2}", str(o.get("date"))[:10])]
        cands = [c for c in cands if c[0] <= INVOICE_DAYS]
        near = min(cands, key=lambda c: c[0])[1] if cands else None
    except ValueError:
        pass
    return {"name": _other_name(got), "lines": got["other"], "subtotal": sub, "shipping": ship, "credits_used": used, "total": total,
            "order": near["id"] if near else None, "date": near.get("date") if near else None}


def _rest_done(orders: list, inv: dict, got: dict) -> Optional[str]:
    """The day of the order without filament that holds the rest of this mixed invoice already, None when there is none."""
    return next((str(o.get("date") or "") for o in orders if got["other"] and o.get("kind") == "other" and o.get("shop_no")
                 and o.get("shop_no") == inv.get("order_no")), None)


def _filament_total(inv: dict, got: dict) -> Optional[float]:
    """What the filament part of an invoice cost, with its shipping and credits: the whole invoice when it holds nothing else."""
    if inv.get("total") is None:
        return None
    if not got["other"]:
        return float(inv["total"])
    filament = sum(it["total"] for it in got["items"]) + sum(float(u.get("total") or 0) for u in got["unknown"])
    return round(filament + got["shipping"] - int(got["credits_used"]) / creditbook.CREDITS_PER_UNIT, 2)


def part_apply(conn: sqlite3.Connection, inv: dict, part: Optional[dict], meta: dict, fresh: bool = False) -> Optional[str]:
    """Record the rest of a mixed invoice (see _other_part). Returns the id of that order without filament. fresh: with an
    order being recorded now, so no past one: it is on its way and takes its credits from the balance."""
    if not part:
        return None
    plan = {"order": part["order"], "other": part.get("lines") or [], **{k: part[k] for k in ("subtotal", "shipping", "credits_used", "total")}}
    st = settings.load()
    if part["order"]:
        orders = [({**o, "shop_no": inv.get("order_no"), "invoice": meta, "subtotal": part["subtotal"], "name": o.get("name") or part["name"],
                    **({} if o.get("goods_lines") else {"goods_lines": _goods_lines(part.get("lines"))})}
                   if isinstance(o, dict) and o.get("id") == part["order"] else o) for o in st.get("orders") or []]
        settings.save({"orders": orders})
        orderbook.edit_order(conn, part["order"], None, None, part["shipping"], part["credits_used"])
        return part["order"]
    r = _other_apply(conn, inv, {**plan, "name": part["name"]}, meta, fresh)
    return r["order"]


def _goods_lines(other: list) -> list:
    """The lines without filament of an invoice, each with its count and price: [{name, qty, total}]."""
    out = []
    for x in other or []:
        name = re.sub(r"^Bambu Lab\s+", "", str(x.get("name") or "").split(" - ")[0]).strip()[:120]
        if name:
            try:
                total = round(float(x["total"]), 2) if x.get("total") is not None else None
            except (TypeError, ValueError):
                total = None
            out.append({"name": name, "qty": int(x.get("qty") or 1), "total": total})
    return out[:200]


def goods_lines(conn: sqlite3.Connection, oid: str) -> list:
    """What an order without filament brought, line by line: from its invoice with count and price (read once from the
    PDF kept with it for orders recorded before this was stored), else from its name without prices."""
    st = settings.load()
    o = next((x for x in st.get("orders") or [] if isinstance(x, dict) and x.get("id") == oid), None)
    if not o:
        raise ValueError("Order not found")
    if isinstance(o.get("goods_lines"), list):
        return o["goods_lines"]
    if o.get("kind") == "other" and o.get("invoice") and not o["invoice"].get("unread"):
        from . import invoice
        f = invoice.path(oid[:20])
        try:
            inv = invoice.read(f.read_bytes()) if f else None
        except Exception:       # an invoice that cannot be read now: the names it has
            inv = None
        if inv and (not o.get("shop_no") or inv.get("order_no") == o.get("shop_no")):
            lines = _goods_lines(inv_items(conn, inv)["other"])
            if lines:
                with settings._lock:
                    now = settings.load()
                    settings.save({"orders": [{**x, "goods_lines": lines} if isinstance(x, dict) and x.get("id") == oid else x
                                              for x in now.get("orders") or []]})
                return lines
    return [{**g, "total": None} for g in orderbook.order_goods(o)]


def _other_name(got: dict) -> str:
    """A short name for what was bought: the line names without "Bambu Lab" and the store's description after " - "."""
    short = (re.sub(r"^Bambu Lab\s+", "", str(x.get("name") or "").split(" - ")[0]).strip() for x in got["other"])
    out = ""
    for n in (n for n in short if n):       # whole names only, up to 200 characters (the list shows what fits)
        if out and len(out) + 2 + len(n) > 200:
            break
        out = f"{out}, {n}" if out else n[:200]
    return out


def invoice_of(oid: str, unread: bool = False) -> Optional[dict]:
    """The order {id, date, shop} when it has its invoice already; unread: one that could not be read counts too."""
    o = next((o for o in settings.load().get("orders") or [] if isinstance(o, dict) and o.get("id") == oid), None)
    if not o or not o.get("invoice") or (o["invoice"].get("unread") and not unread):
        return None
    return {"id": o["id"], "date": o.get("date"), "shop": o.get("shop") or ""}


def invoice_plan(conn: sqlite3.Connection, inv: dict, oid: Optional[str] = None) -> dict:
    """What applying an invoice does. With an order (given, or one with the same shop order number): the new price of
    each of its lines, shipping and credits. Without: a new (past) order, and the spools it came with: per color the
    oldest ones since the order day that belong to no other order (those with a price of their own are not ticked)."""
    st = settings.load()
    orders = [o for o in st.get("orders") or [] if isinstance(o, dict)]
    got = inv_items(conn, inv)
    res = {"invoice": _inv_summary(inv), **got, "order": None, "guessed": False}
    bare = not got["items"] and not got["unknown"] and bool(got["other"])     # no filament on it at all
    # the order recorded with this invoice already (a mixed invoice has one with filament and one without)
    same = next((o for o in orders if o.get("shop_no") and o.get("shop_no") == inv.get("order_no") and (o.get("kind") == "other") == bare), None)
    if oid == "new" and same:
        raise ValueError("This invoice was imported already")
    target = next((o for o in orders if o.get("id") == oid), None) if oid and oid != "new" else same
    if oid and oid != "new" and not target:
        raise ValueError("Order not found")
    if same and target and same["id"] != target["id"]:
        raise ValueError("This invoice was imported already")         # it is the invoice of another order
    if target and target.get("kind") == "shop":
        raise ValueError("This is a purchase from another shop")
    if bare and target and target.get("kind") != "other":
        raise ValueError("There is no filament on this invoice")
    if not target and oid != "new":         # probably an order recorded from the shopping list: add it to that one
        g = _inv_guess(orders, inv, {it["id"] for it in got["items"]})
        target = next((o for o in orders if o.get("id") == g), None)
        res["guessed"] = bool(target)
    if bare and (not target or target.get("kind") == "other"):
        return _other_plan(orders, inv, oid, target, same, res, got)
    if target:
        if target.get("kind") == "other":
            raise ValueError("This order has no filament")
        res["order"], res["date"], res["same"] = target["id"], target.get("date"), bool(same and same["id"] == target["id"])
        free, alien = list(got["items"]), list(got["unknown"])
        lines = []
        for it in target.get("items") or []:
            hit = next((x for x in free if str(x["id"]) == str(it.get("id")) and x["refill"] == bool(it.get("refill"))), None) \
                or next((x for x in free if str(x["id"]) == str(it.get("id"))), None)
            if hit:
                free.remove(hit)
            elif not str(it.get("id", "")).isdigit():       # not in the catalog, from this invoice: known by its name
                hit = next((x for x in alien if x["name"][:80] == it.get("name")), None)
                if hit:
                    alien.remove(hit)
            lines.append({"id": it.get("id"), "name": it.get("name"), "qty": it.get("qty"), "refill": bool(it.get("refill")),
                          "old": it.get("total"), "new": hit["total"] if hit else None, "qty_invoice": hit["qty"] if hit else 0,
                          "free": bool(hit and hit.get("free"))})
        for x in list(free):        # the color is on the invoice twice (spool and refill, or one as a gift), in the order once
            ln = next((ln for ln in lines if str(ln["id"]) == str(x["id"]) and ln["new"] is not None), None)
            if ln:
                ln.update(new=round(ln["new"] + x["total"], 2), qty_invoice=ln["qty_invoice"] + x["qty"], free=ln["free"] and bool(x.get("free")))
                free.remove(x)
        for ln in lines:            # the other way round (noted as a spool and a refill, on the invoice once): each its share
            n = max(1, int(ln["qty"] or 1))
            x = next((x for x in lines if str(x["id"]) == str(ln["id"]) and x["new"] is not None and x["qty_invoice"] > max(1, int(x["qty"] or 1))), None)
            if ln["new"] is None and x:
                n = min(n, x["qty_invoice"] - max(1, int(x["qty"] or 1)))
                ln.update(new=round(x["new"] * n / x["qty_invoice"], 2), qty_invoice=n)
                x.update(new=round(x["new"] - ln["new"], 2), qty_invoice=x["qty_invoice"] - n)
        res["lines"], res["extra"] = lines, free
        res["old"] = {"shipping": target.get("shipping") or 0, "credits_used": int(target.get("credits_used") or 0)}
        res["part"], res["rest_done"] = other_part(orders, inv, got), _rest_done(orders, inv, got)
        # store credit typed in for the order: the invoice may have taken it off already (as a discount or credit), then it
        # is not taken off twice. A total that fits the order as it was recorded says so, else a discount of that size
        fil, gift, was = _filament_total(inv, got), float(target.get("gift") or 0), float(target.get("total") or 0)
        if gift and fil is not None:
            all_ = fil + sum(float(ln["old"] or 0) for ln in lines if ln["new"] is None)       # colors not on it keep their price
            off = float(inv.get("discount") or 0) + max(0.0, float(inv.get("credit") or 0) - int(target.get("credits_used") or 0) / creditbook.CREDITS_PER_UNIT)
            if abs(all_ - was) < 0.05 or (off > gift - 0.05 and abs(all_ - was - gift) >= 0.05):
                gift = 0.0
            fil = round(max(0.0, fil - gift), 2)
        res["filament_total"], res["gift"] = fil, gift
        return res
    taken = set()
    for mine in orderbook.all_order_spools(conn, st).values():
        for rows in mine.values():
            taken.update(r["id"] for r in rows)
    gone = creditbook.gone_orders(conn, st)
    day = inv.get("date") or "0000-00-00"
    sub = sum(it["total"] for it in got["items"]) + sum(float(u.get("total") or 0) for u in got["unknown"])
    extra = got["shipping"] - got["credits_used"] / creditbook.CREDITS_PER_UNIT
    for it in got["items"]:
        it["paid"] = orderbook.paid(it["total"] / max(1, it["qty"]), sub, extra)
        rows = conn.execute(
            "SELECT s.id, s.price, s.price_own, s.bought_refill, s.status, s.slot_id, s.order_id, "
            "COALESCE(s.received_at, substr(s.created_at, 1, 10)) AS got FROM spools s WHERE s.product_id = ? "
            "AND COALESCE(s.received_at, substr(s.created_at, 1, 10)) >= ? ORDER BY (s.bought_refill = ?) DESC, got, s.id",
            (it["id"], day, 1 if it["refill"] else 0)).fetchall()
        rows = [r for r in rows if r["id"] not in taken and (not r["order_id"] or r["order_id"] in gone)][:it["qty"]]
        it["spools"] = [{"id": r["id"], "place": r["slot_id"] if r["status"] == "stored" else r["status"], "got": r["got"],
                         "price": r["price"], "own": bool(r["price_own"]),
                         "list": r["price"] is not None and it.get("list") is not None and abs(float(r["price"]) - float(it["list"])) < 0.006,
                         "on": not r["price_own"]} for r in rows]
    res["part"], res["rest_done"] = other_part(orders, inv, got), _rest_done(orders, inv, got)
    res["filament_total"] = _filament_total(inv, got)
    return res


EARN_RATE = 2.0     # Bambu Lab EU store: 2 credits per unit paid (rounded up), shipping not counted


def earn_rate(st: dict) -> float:
    """Credits earned per unit paid (spools minus credits used), from the user's own recent orders (their shop or level
    may give other rates); EARN_RATE without such orders. For the estimate in "Record an order"."""
    rates = []
    for o in reversed(st.get("orders") or []):
        if not isinstance(o, dict) or o.get("kind") == "other" or o.get("credits_estimated"):
            continue
        paid = float(o.get("subtotal") or 0) - int(o.get("credits_used") or 0) / creditbook.CREDITS_PER_UNIT
        if paid >= 5 and int(o.get("credits_earned") or 0) > 0:
            rates.append(int(o["credits_earned"]) / paid)
        if len(rates) == 5:
            break
    if not rates:
        return EARN_RATE
    rates.sort()
    return math.floor(rates[len(rates) // 2] * 10 + 1e-6) / 10    # 2.004 (rounded up by the shop) is 2.0


def invoice_draft(conn: sqlite3.Connection, inv: dict) -> dict:
    """An invoice read while recording an order ("Record an order"): its filament per color (one line per color, as in
    the dialog), shipping and credits as they go to the spools, and the order it was recorded with already, if any."""
    st = settings.load()
    got = inv_items(conn, inv)
    bare = not got["items"] and not got["unknown"]      # the two parts of a mixed invoice are two orders
    same = next((o for o in st.get("orders") or [] if isinstance(o, dict) and o.get("shop_no") and o.get("shop_no") == inv.get("order_no")
                 and (o.get("kind") == "other") == bare), None)
    lines: dict = {}
    for it in got["items"]:
        ln = lines.get(it["id"])
        if not ln:
            p = conn.execute("SELECT p.*, l.name AS line, l.brand FROM products p JOIN lines l ON l.id = p.line_id WHERE p.id = ?",
                             (it["id"],)).fetchone()
            lines[it["id"]] = {**(dict(p) if p else {"id": it["id"]}), "name": it["name"], "qty": it["qty"], "total": it["total"],
                               "refill": it["refill"], "_refills": it["qty"] if it["refill"] else 0}
        else:                               # spools and refills of one color: one line, refill if most were refills
            ln["qty"] += it["qty"]
            ln["total"] = round(ln["total"] + it["total"], 2)
            ln["_refills"] += it["qty"] if it["refill"] else 0
            ln["refill"] = ln["_refills"] * 2 > ln["qty"]
    for ln in lines.values():
        ln.pop("_refills", None)
    part = other_part([o for o in st.get("orders") or [] if isinstance(o, dict)], inv, got)
    return {"invoice": _inv_summary(inv), "items": list(lines.values()), "other": got["other"], "unknown": got["unknown"],
            "shipping": got["shipping"], "credits_used": got["credits_used"], "earn_rate": earn_rate(st),
            "part": {k: part[k] for k in ("order", "date", "total")} if part else None,
            "same": {"id": same["id"], "date": same.get("date")} if same else None}


@settings.changes
def invoice_remove(oid: str) -> None:
    """Take the invoice off an order: its PDF goes (by the caller), the order forgets the invoice and its shop order
    number, so the invoice can be added again (to this order or another one). Prices, shipping and credits stay."""
    st = settings.load()
    orders, found = [], False
    for o in st.get("orders") or []:
        if isinstance(o, dict) and o.get("id") == oid and (o.get("invoice") or o.get("shop_no")):
            o, found = {k: v for k, v in o.items() if k not in ("invoice", "shop_no")}, True
        orders.append(o)
    if not found:
        raise ValueError("This order has no invoice")
    settings.save({"orders": orders})


@settings.changes
def invoice_unread(oid: str, pdf: str = "") -> dict:
    """A PDF PixxelSpool cannot read (another shop, a delivery note …), attached to an order anyway: the order keeps it
    as its invoice, marked unread; nothing on the order changes. Its PDF is stored by the caller."""
    st = settings.load()
    o = next((x for x in st.get("orders") or [] if isinstance(x, dict) and x.get("id") == oid), None)
    if not o:
        raise ValueError("Order not found")
    if o.get("invoice"):
        raise ValueError("This order has an invoice already. Remove it first.")
    meta = {**inv_meta({"pdf": pdf}), "unread": True}
    settings.save({"orders": [({**x, "invoice": meta} if isinstance(x, dict) and x.get("id") == oid else x) for x in st.get("orders") or []]})
    return meta


def _other_apply(conn: sqlite3.Connection, inv: dict, plan: dict, meta: dict, fresh: bool = False) -> dict:
    """Apply an invoice without filament: what was bought and paid goes to the order without filament, its credits as
    when editing it; or a new past order without filament (credits earned: 0 until entered, the balance stays; not a
    past one with fresh, see _part_apply)."""
    st = settings.load()
    name = plan.get("name") or _other_name(plan)
    if plan["order"]:
        orders = [({**o, "shop_no": inv.get("order_no"), "invoice": meta, "subtotal": plan["subtotal"], "goods_lines": _goods_lines(plan.get("other")),
                    # the same invoice again: its names as read now (a better reading replaces an old one)
                    "name": name if o.get("shop_no") and o.get("shop_no") == inv.get("order_no") else o.get("name") or name}
                   if isinstance(o, dict) and o.get("id") == plan["order"] else o) for o in st.get("orders") or []]
        settings.save({"orders": orders})
        orderbook.edit_order(conn, plan["order"], None, None, plan["shipping"], plan["credits_used"])
        return {"order": plan["order"], "spools": 0, "kept": 0}
    taken = {str(o.get("id")) for o in st.get("orders") or [] if isinstance(o, dict)}
    stamp = "x" + datetime.now().strftime("%Y%m%d%H%M%S")
    new, n = stamp, 1
    while new in taken:
        new, n = f"{stamp}-{n}", n + 1
    order = {"id": new, "kind": "other", "name": name, "date": inv.get("date") or datetime.now().strftime("%Y-%m-%d"),
             "shop_no": inv.get("order_no"), "invoice": meta, "imported": True, "shipping": plan["shipping"],
             "credits_used": plan["credits_used"], "credits_taken": 0,
             "subtotal": plan["subtotal"], "total": plan["total"], "items": [], "goods_lines": _goods_lines(plan.get("other")),
             **creditbook.earn_guess(plan["total"], plan["shipping"], inv.get("date") or "")}
    if fresh:
        balance = int(st.get("credits") or 0)
        order = {**{k: v for k, v in order.items() if k not in ("imported", "credits_due")}, "credits_taken": min(balance, plan["credits_used"]),
                 "credits_booked": not order["credits_earned"]}
        settings.save({"orders": (st.get("orders") or []) + [order], "credits": balance - order["credits_taken"]})
        return {"order": new, "spools": 0, "kept": 0}
    settings.save({"orders": (st.get("orders") or []) + [order], **creditbook.redeemed_now(st, [order])})
    return {"order": new, "spools": 0, "kept": 0}


def _inv_numbers(conn: sqlite3.Connection, st: dict, o: dict, lines: list) -> tuple:
    """The colors of an order with the number of spools its invoice says (lines of the plan), never fewer than came with
    the order. More than noted: spools that are here already count for it, the others are on their way. Returns (items, shopping list)."""
    lst, oid, was = list(st.get("shop_list") or []), o["id"], o["items"]
    items = [{**it, "qty": ln["qty_invoice"]} if ln["new"] is not None and ln.get("qty_invoice") else it for it, ln in zip(was, lines)]
    count = lambda its, pid: sum(max(1, int(it.get("qty") or 1)) for it in its if str(it.get("id")) == str(pid))
    pids = [pid for pid in dict.fromkeys(int(it["id"]) for it in was if str(it.get("id", "")).isdigit()) if count(items, pid) != count(was, pid)]
    for pid in pids:
        came = conn.execute("SELECT COUNT(*) FROM spools WHERE product_id = ? AND order_id = ? AND not_ordered = 0", (pid, oid)).fetchone()[0]
        if came > count(items, pid):
            k = next(n for n, it in enumerate(items) if str(it.get("id")) == str(pid))
            items[k] = {**items[k], "qty": int(items[k]["qty"]) + came - count(items, pid)}
    mine = orderbook.order_spools(conn, {**st, "orders": [{**x, "items": items} if isinstance(x, dict) and x.get("id") == oid else x for x in st["orders"]]}, oid)
    for pid in pids:
        e = next((n for n, x in enumerate(lst) if shoplist.match_entry(x, pid, oid)), None)
        before = max(0, int(lst[e].get("qty") or 1) - shoplist.items_got(conn, lst)[e]) if e is not None else 0
        more = 0 if o.get("imported") else count(items, pid) - count(was, pid)      # (a past order has nothing on its way)
        left = max(0, min(count(items, pid) - len(mine.get(pid) or []), before + more))
        refill = next(bool(it.get("refill")) for it in items if str(it.get("id")) == str(pid))
        if e is not None:
            lst = orderbook.on_way(conn, lst, oid, pid, left, bool(lst[e].get("refill")))
        else:                                   # the color noted for another time stays as it is
            lst += orderbook.on_way(conn, [], oid, pid, left, refill)
    return items, lst


@settings.changes
def invoice_apply(conn: sqlite3.Connection, inv: dict, oid: Optional[str] = None, spools: Optional[list] = None) -> dict:
    """Apply an invoice. To an order (oid, or the one with its shop order number): the prices of its lines, shipping and
    credits, worked out again for its spools as when editing it. Else a new past order: it does not touch the credits
    balance (the shop took and gave them long ago), and the spools listed (ids from the plan) get its price.
    Returns {"order": id, "spools": spools with a new price, "kept": spools that kept theirs}."""
    plan = invoice_plan(conn, inv, oid)
    meta = inv_meta(inv)
    if plan.get("kind") == "other":
        return _other_apply(conn, inv, plan, meta)
    if plan["order"]:
        if not any(ln["new"] is not None for ln in plan["lines"]):
            raise ValueError("This invoice does not fit this order: none of its colors is on it")
        st = settings.load()                    # filament on it that is not in the catalog (yet): lines of the order too
        at = next(n for n, o in enumerate(st["orders"]) if isinstance(o, dict) and o.get("id") == plan["order"])
        its = list(st["orders"][at].get("items") or [])
        there = [it.get("name") for it in its if not str(it.get("id", "")).isdigit()]
        # never more than the invoice says: a line of the order it does not name is most likely this very filament
        room = sum(float(x.get("total") or 0) for x in plan["items"] + plan["unknown"]) \
            - sum(float((ln["new"] if ln["new"] is not None else ln["old"]) or 0) for ln in plan["lines"]) + 0.02
        for u in plan["unknown"]:
            if u["name"][:80] in there:
                there.remove(u["name"][:80])     # each line of the order stands for one of the invoice
                continue
            if float(u.get("total") or 0) > room:
                continue
            room -= float(u.get("total") or 0)
            its.append({"id": f"u{1 + max([int(str(it['id'])[1:]) for it in its if re.fullmatch(r'u[0-9]+', str(it.get('id')))], default=0)}",
                        "name": u["name"][:80], "qty": int(u.get("qty") or 1), "total": round(float(u.get("total") or 0), 2), "refill": False})
            plan["lines"].append({"old": its[-1]["total"], "new": its[-1]["total"]})
        its, lst = _inv_numbers(conn, st, {**st["orders"][at], "items": its}, plan["lines"])
        if its != st["orders"][at].get("items"):
            st["orders"][at] = {**st["orders"][at], "items": its}
            settings.save({"orders": st["orders"], "shop_list": lst})
        totals = [("" if (ln["new"] if ln["new"] is not None else ln["old"]) is None else str(ln["new"] if ln["new"] is not None else ln["old"]))
                  for ln in plan["lines"]]
        r = orderbook.edit_order(conn, plan["order"], None, totals, plan["shipping"], plan["credits_used"], None, relist=True, gift=plan.get("gift"))
        st = settings.load()
        free = [bool(ln.get("free")) for ln in plan["lines"]]
        def mark(o):
            items = [({**it, "free": True} if f else {k: v for k, v in it.items() if k != "free"}) for it, f in zip(o.get("items") or [], free)] \
                if len(free) == len(o.get("items") or []) else o.get("items")
            return {**o, "shop_no": inv.get("order_no"), "invoice": meta, "items": items}
        orders = [(mark(o) if isinstance(o, dict) and o.get("id") == plan["order"] else o) for o in st.get("orders") or []]
        settings.save({"orders": orders})
        also = part_apply(conn, inv, plan.get("part"), meta)
        return {"order": plan["order"], "spools": r.get("spools", 0), "kept": r.get("kept", 0), "also": also}
    if not plan["items"] and not plan["unknown"]:
        raise ValueError("No filament of the catalog on this invoice")
    st = settings.load()
    taken = {str(o.get("id")) for o in st.get("orders") or [] if isinstance(o, dict)}
    stamp = "i" + datetime.now().strftime("%Y%m%d%H%M%S")
    new, n = stamp, 1
    while new in taken:
        new, n = f"{stamp}-{n}", n + 1
    alien = [{"id": f"u{n}", "name": u["name"][:80], "qty": int(u.get("qty") or 1), "total": round(float(u.get("total") or 0), 2)}
             for n, u in enumerate(plan["unknown"], 1)]         # not in the catalog (yet): a line with its price all the same
    sub = round(sum(it["total"] for it in plan["items"] + alien), 2)
    extra = plan["shipping"] - plan["credits_used"] / creditbook.CREDITS_PER_UNIT
    want = {int(x) for x in spools or [] if str(x).isdigit()}
    changed, gone = 0, creditbook.gone_orders(conn, st)
    for it in plan["items"] + alien:            # shared out over every line
        it["paid"] = orderbook.paid(it["total"] / max(1, it["qty"]), sub, extra)
    for it in plan["items"]:
        for s in it["spools"]:
            if s["id"] in want:
                conn.executemany("UPDATE spools SET order_id = NULL WHERE id = ? AND order_id = ?", [(s["id"], g) for g in gone])
                changed += conn.execute("UPDATE spools SET order_id = ?, price = ?, price_own = 0 WHERE id = ? AND order_id IS NULL",
                                        (new, it["paid"], s["id"])).rowcount
    order = {"id": new, "date": inv.get("date") or datetime.now().strftime("%Y-%m-%d"), "shop_no": inv.get("order_no"), "invoice": meta,
             "imported": True, "shipping": plan["shipping"], "credits_used": plan["credits_used"], "credits_taken": 0,
             **creditbook.earn_guess(round(sub + extra, 2), plan["shipping"], inv.get("date") or ""), "subtotal": sub, "total": round(sub + extra, 2),
             "items": [{"id": it["id"], "name": it["name"], "qty": it["qty"], "total": it["total"],
                        "price": round(it["total"] / max(1, it["qty"]), 2), "paid": it["paid"], "refill": bool(it.get("refill")),
                        **({"free": True} if it.get("free") else {})} for it in plan["items"] + alien]}
    settings.save({"orders": (st.get("orders") or []) + [order], **creditbook.redeemed_now(st, [order])})
    also = part_apply(conn, inv, plan.get("part"), meta)
    return {"order": new, "spools": changed, "kept": 0, "also": also}
