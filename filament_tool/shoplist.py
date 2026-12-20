"""Shopping list: what runs low or is used up, what was noted, ordered and has arrived."""
from __future__ import annotations

import copy
import sqlite3
from datetime import datetime
from typing import Optional

from . import brands, creditbook, orderbook, settings
from .logic import SPOOL_SELECT


def shopping(conn: sqlite3.Connection, st: dict) -> dict:
    """Shopping list: spools running low without a spare, used-up colors and colors below their minimum stock."""
    low = []
    for r in conn.execute(SPOOL_SELECT + " WHERE s.status != 'empty' AND s.remain_pct IS NOT NULL AND s.remain_pct <= ? ORDER BY s.remain_pct",
                          (st["low_remain_pct"],)):
        sp = dict(r)
        # a spare is another spool of the color that is not running low itself, also one in use; a color is listed once
        spare = conn.execute("SELECT 1 FROM spools WHERE product_id = ? AND status != 'empty' AND (remain_pct IS NULL OR remain_pct > ?)",
                             (sp["product_id"], st["low_remain_pct"])).fetchone()
        if not spare and all(x["product_id"] != sp["product_id"] for x in low):
            low.append(sp)
    used_up = [dict(r) for r in conn.execute(
        "SELECT p.*, l.name AS line, l.brand, l.shop_url, MAX(s.updated_at) AS emptied FROM spools s JOIN products p ON p.id = s.product_id "
        "JOIN lines l ON l.id = p.line_id WHERE s.status = 'empty' "
        "AND NOT EXISTS (SELECT 1 FROM spools x WHERE x.product_id = p.id AND x.status != 'empty') "
        "GROUP BY p.id ORDER BY emptied DESC")]
    # removed from the list by hand: hidden until a spool of the color is used up again
    hidden = st.get("used_up_hidden") or {}
    used_up = [p for p in used_up if (p["emptied"] or "") > str(hidden.get(str(p["id"])) or "")]
    # minimum stock per color: fewer spools (not empty) than wanted -> on the list, also before the last one is used up
    below = []
    for pid, want in (st.get("min_stock") or {}).items():
        p = conn.execute("SELECT p.*, l.name AS line, l.brand, l.shop_url, (SELECT COUNT(*) FROM spools s WHERE s.product_id = p.id "
                         "AND s.status != 'empty') AS have FROM products p JOIN lines l ON l.id = p.line_id WHERE p.id = ?",
                         (int(pid),)).fetchone()
        if p and p["have"] < want:
            below.append({**dict(p), "want": want})
    # the same for every color you have (or had) a spool of, unless the color has its own minimum
    dflt = int(st.get("min_stock_all") or 0)
    if dflt:
        own = {str(k) for k in (st.get("min_stock") or {})}
        for p in conn.execute("SELECT p.*, l.name AS line, l.brand, l.shop_url, (SELECT COUNT(*) FROM spools s WHERE s.product_id = p.id "
                              "AND s.status != 'empty') AS have FROM products p JOIN lines l ON l.id = p.line_id "
                              "WHERE EXISTS (SELECT 1 FROM spools s WHERE s.product_id = p.id)"):
            if str(p["id"]) not in own and p["have"] < dflt:
                below.append({**dict(p), "want": dflt})
    below.sort(key=lambda p: (p["line"], p.get("bambu_no") or ""))
    ids = {p["id"] for p in below}
    low = [s for s in low if s["product_id"] not in ids]
    used_up = [p for p in used_up if p["id"] not in ids]
    return {"low": low, "used_up": used_up, "below_min": below}


def open_entries(e: dict) -> bool:
    """#69: an entry that is not ordered yet; per color there is at most one, next to any number of ordered ones."""
    return e.get("state") != "ordered"


def match_entry(e: dict, product_id: int, order: Optional[str]) -> bool:
    """The entry of a color that a request means: the ordered one of that order, else the one not ordered yet."""
    return e["id"] == product_id and (e.get("state") == "ordered" and (e.get("order") or "") == order if order is not None else open_entries(e))


def items_got(conn: sqlite3.Connection, lst: list) -> list:
    """#69: spools added since each entry was listed, per entry. A color can be on the list more than once (ordered
    twice, or ordered and noted again): every new spool counts once, for the oldest order first, then the next one,
    and for the entry not ordered yet last."""
    got = [0] * len(lst)
    by = {}
    for i, e in enumerate(lst):
        by.setdefault(e["id"], []).append(i)
    for pid, idx in by.items():
        rows = conn.execute("SELECT created_at, order_id FROM spools WHERE product_id = ? AND not_ordered = 0 ORDER BY created_at", (pid,)).fetchall()
        new = [r["created_at"] for r in rows if not r["order_id"]]
        for i in idx:                           # spools known to come from an order count for that one only
            if not open_entries(lst[i]) and lst[i].get("order"):
                got[i] = sum(1 for r in rows if r["order_id"] == lst[i]["order"])
        if len(idx) == 1:
            got[idx[0]] += sum(1 for c in new if c > lst[idx[0]]["since"])
            continue
        taken = [False] * len(new)
        for i in sorted(idx, key=lambda i: (open_entries(lst[i]), lst[i].get("order") or "", lst[i]["since"])):
            want = int(lst[i].get("qty") or 1)
            for j, c in enumerate(new):
                if got[i] >= want:
                    break
                if not taken[j] and c > lst[i]["since"]:
                    taken[j] = True
                    got[i] += 1
    return got


def _cart_prices(conn: sqlite3.Connection, st: dict) -> dict:
    """BES-5: the price per spool last paid in the shop cart, per (line, refill), from the recorded orders (before
    shipping and credits, unlike the price a spool got)."""
    out = {}
    for o in st.get("orders") or []:            # oldest first: later orders win
        for it in (o.get("items") or []) if isinstance(o, dict) else []:
            if it.get("price") is None or not str(it.get("id", "")).isdigit():
                continue
            r = conn.execute("SELECT line_id FROM products WHERE id = ?", (int(it["id"]),)).fetchone()
            if r:
                out[(r["line_id"], bool(it.get("refill")))] = it["price"]
    return out


def split_of(e: dict) -> dict:
    """How many spools of an ordered color are in which parcel: {parcel id: n} (a whole color in one parcel: all of them)."""
    if isinstance(e.get("parcels"), dict):
        return {k: int(v) for k, v in e["parcels"].items()}
    return {e["parcel"]: int(e.get("qty") or 1)} if e.get("parcel") else {}


def with_split(e: dict, d: dict) -> dict:
    """The entry with these parcels: one parcel with all its spools stays the plain "parcel" of before."""
    e = {k: v for k, v in e.items() if k not in ("parcel", "parcels")}
    d = {k: v for k, v in d.items() if v > 0}
    if len(d) == 1 and next(iter(d.values())) >= int(e.get("qty") or 1):
        e["parcel"] = next(iter(d))
    elif d:
        e["parcels"] = d
    return e


def fit_split(d: dict, n: int) -> dict:
    """Fewer spools ordered than before: at most n of them in parcels, the last parcel gives up its spools first."""
    for k in reversed(list(d)):
        d[k] -= max(0, min(d[k], sum(d.values()) - n))
    return d


def parcel_parts(e: dict, got: int, parcels: dict) -> list:
    """The spools of an ordered color still on the way, per parcel ([(parcel id or None, n)]): the spools that came in
    count for the parcel shipped first, then the next one, then for the ones not shipped yet. Those that were here
    before the color went into a parcel ("loose") count for none."""
    want, d = int(e.get("qty") or 1), split_of(e)
    loose = min(got, int(e.get("loose") or 0))
    got -= loose
    order = sorted(d, key=lambda k: ((parcels.get(k) or {}).get("date") or "", k))
    parts = [(k, d[k]) for k in order] + [(None, max(0, want - loose - sum(d.values())))]
    out = []
    for k, n in parts:
        used = min(got, n)
        got -= used
        if n - used > 0:
            out.append((k, n - used))
    return out


def noted(conn: sqlite3.Connection, st: dict) -> list:
    """Colors put on the shopping list by hand. An entry is done once a new spool of that color has been added."""
    out, keep, came = [], [], []
    lst = st.get("shop_list") or []
    got = items_got(conn, lst)
    orders = {o.get("id"): o for o in st.get("orders") or [] if isinstance(o, dict)}
    parcels = {x.get("id"): x for x in st.get("parcels") or []}
    from .queries import line_info
    info = line_info().get("lines") or {}     # #172: shop list price (spool / refill) for the volume discount
    if str(st.get("currency") or "€").strip() not in ("€", "EUR"):
        info = {}       # the shop prices are euros: not with another currency (only the user's own prices count)
    cart = _cart_prices(conn, st) if lst else {}
    for e, g in zip(lst, got):
        p = conn.execute("SELECT p.*, l.name AS line, l.brand, l.shop_url FROM products p JOIN lines l ON l.id = p.line_id "
                         "WHERE p.id = ?", (e["id"],)).fetchone()
        if not p:
            continue
        # an entry is done once as many new spools of that color were added as were wanted (F11: count per item)
        want = int(e.get("qty") or 1)
        if g >= want:
            if e.get("state") == "ordered" and split_of(e):
                came.append({**e, "parcel": next(iter(split_of(e))), "split": split_of(e)})     # remember its parcel in the order: the order still shows it as arrived
            continue
        keep.append(e)
        state = e.get("state") or ("cart" if e.get("cart") else "")
        o = orders.get(e.get("order")) if state == "ordered" else None
        # an ordered color split over parcels: a row per parcel (and one for what is not shipped yet); qty_entry: all still to come
        parts = parcel_parts(e, g, parcels) if state == "ordered" and split_of(e) else [(None, want - g)]
        for part, n in parts:
            out.append({**dict(p), "qty": n, "qty_total": want, "qty_entry": want - g, "state": state,
                    # beta.15: colors Bambu Lab sells only one way are always bought that way
                    "refill": p["sold_as"] == "refill" or (p["sold_as"] != "spool" and bool(e.get("refill"))),
                    "price": e.get("price"), "order": e.get("order") or "",
                    # BES-5: suggested cart price per spool: as in the last order, else the list price, else the last one paid
                    "price_hint": next((v for v in (cart.get((p["line_id"], False)), None if p["brand"] else (info.get(p["line"]) or {}).get("uvp"))
                                        if v is not None), None) or brands.last_price(conn, e["id"]),
                    "price_hint_refill": next((v for v in (cart.get((p["line_id"], True)), None if p["brand"] else (info.get(p["line"]) or {}).get("uvp_refill"))
                                               if v is not None), None),
                    "uvp": None if p["brand"] else (info.get(p["line"]) or {}).get("uvp"),
                    "uvp_refill": None if p["brand"] else (info.get(p["line"]) or {}).get("uvp_refill"),
                    **({"order_date": o.get("date"), "order_total": o.get("total"), "order_invoice": bool(o.get("invoice"))} if o else {}),
                    **({"parcel": parcels[part]} if part in parcels else {})})
    if len(keep) != len(lst):
        patch = {"shop_list": keep}
        if came:
            orders_l = [dict(o) if isinstance(o, dict) else o for o in st.get("orders") or []]
            for e in came:
                o = next((o for o in orders_l if isinstance(o, dict) and o.get("id") == e.get("order")), None)
                if o:
                    o["items"] = [{**it, **({} if e.get("loose") else {"parcel": e["parcel"]}), **({"parcels": e["split"]} if len(e["split"]) > 1 or e.get("loose") else {})} if it.get("id") == e["id"] and not it.get("parcel") else it
                                  for it in o.get("items") or []]
            patch["orders"] = orders_l
        with settings._lock:        # st was read a moment ago: when another device changed the list since, the next look does it
            now = settings.load()
            if now.get("shop_list") == lst and now.get("orders") == st.get("orders"):
                settings.save(patch)
    return out


def arrived(conn: sqlite3.Connection, st: dict, mine: list) -> list:
    """Spools of an order that is still on its way in part: what already came in, so the order shows it as arrived
    until the whole order is in (then the order leaves the list)."""
    left = {}
    for p in mine:
        if p["state"] == "ordered":
            left[(p["order"], p["id"])] = left.get((p["order"], p["id"]), 0) + int(p.get("qty") or 0)
    running = {k[0] for k in left}
    parcels = {x.get("id"): x for x in st.get("parcels") or []}
    busy = {(p["order"], p["parcel"]["id"]) for p in mine if p["state"] == "ordered" and p.get("parcel")}
    rest = {(p["order"], p["id"]): p["parcel"]["id"] for p in mine if p["state"] == "ordered" and p.get("parcel")}   # the others of this color
    split: dict = {}            # (order, color) -> [(parcel, spools of it that came in)] for a color split over parcels
    for e in st.get("shop_list") or []:
        if not open_entries(e) and split_of(e):
            k = (e.get("order") or "", e["id"])
            open_ = {}
            for p in mine:
                if p["state"] == "ordered" and (p["order"], p["id"]) == k and p.get("parcel"):
                    open_[p["parcel"]["id"]] = open_.get(p["parcel"]["id"], 0) + int(p.get("qty") or 0)
            split[k] = [(x, n - open_.get(x, 0)) for x, n in split_of(e).items() if n > open_.get(x, 0)]
    loose = {(e.get("order") or "", e["id"]) for e in st.get("shop_list") or [] if e.get("loose")}     # some came without a parcel
    used: dict = {}             # color -> spools already shown with an order: two orders never show the same one

    def where(o: dict, pid: int, n: int) -> list:
        mine = used.setdefault(pid, set())
        rows = conn.execute("SELECT id, slot_id, order_id FROM spools WHERE product_id = ? AND not_ordered = 0 "
                            "AND (order_id = ? OR (order_id IS NULL AND created_at >= ?)) ORDER BY order_id IS NULL, created_at, id",
                            (pid, o["id"], str(o.get("date") or ""))).fetchall()
        rows = [r for r in rows if r["id"] not in mine][:n]
        mine.update(r["id"] for r in rows)
        return [r["slot_id"] for r in rows]
    asked = {int(it["id"]) for o in st.get("orders") or [] if isinstance(o, dict) and o.get("id") in running
             for it in o.get("items") or [] if str(it.get("id")).isdigit()}
    out = []
    for o in st.get("orders") or []:
        if isinstance(o, dict) and o.get("id") not in running:      # complete: its spools are not those of a later order
            for it in o.get("items") or []:
                if str(it.get("id")).isdigit() and int(it["id"]) in asked:
                    where(o, int(it["id"]), int(it.get("qty") or 1))
        if not isinstance(o, dict) or o.get("id") not in running:
            continue
        # spools that came in before their parcel was remembered: the one parcel of the order with nothing left in it
        # still to come, per line (a color can be on the order as a spool and as a refill): first on the line that says so
        away: dict = {}
        onway = {p["id"]: bool(p.get("refill")) for p in mine if p["state"] == "ordered" and p["order"] == o["id"]}
        for it in sorted(o.get("items") or [], key=lambda it: bool(it.get("refill")) != onway.get(it.get("id"), False)):
            k = (o["id"], it.get("id"))
            away[id(it)] = min(left.get(k, 0), int(it.get("qty") or 1))
            if k in left:
                left[k] -= away[id(it)]
        came = [x["id"] for x in parcels.values() if x.get("order") == o["id"] and (o["id"], x["id"]) not in busy]
        guess = came[0] if len(came) == 1 else None
        for it in o.get("items") or []:
            try:
                pid = int(it.get("id"))
            except (TypeError, ValueError):
                continue
            n = int(it.get("qty") or 1) - away.get(id(it), 0)
            if n <= 0:
                continue
            p = conn.execute("SELECT p.*, l.name AS line, l.brand FROM products p JOIN lines l ON l.id = p.line_id WHERE p.id = ?", (pid,)).fetchone()
            if p:
                # where they went: the spools known to come from this order, else the first ones added since the order day
                slots, first = where(o, pid, n), 0
                parts = []
                for x, m in split.get((o["id"], pid)) or (list(it["parcels"].items()) if isinstance(it.get("parcels"), dict) else []):
                    m = min(m, n - first)
                    if m > 0:
                        parts.append((x, m, slots[first:first + m]))
                        first += m
                if n > first:
                    parts.append((it.get("parcel") or (None if parts or (o["id"], pid) in loose else rest.get((o["id"], pid)) or guess), n - first, slots[first:]))
                for parcel, m, sl in parts:
                    out.append({**dict(p), "qty": m, "order": o["id"], "refill": bool(it.get("refill")), "price": it.get("paid"), "slots": sl,
                                "arrived": True, **({"parcel": parcels[parcel]} if parcel in parcels else {})})
    return out


@settings.changes
def toggle_noted(conn: sqlite3.Connection, product_id: int, on: bool, qty: Optional[int] = None, order: Optional[str] = None) -> None:
    """Put a color on the shopping list (qty spools, default 1) or take it off. With qty on a listed color only the
    number changes; spools added since it was listed still count. #69: without order this is the entry not ordered
    yet (a new one even if the color is already ordered), with order the ordered entry of that order."""
    if not conn.execute("SELECT 1 FROM products WHERE id = ?", (product_id,)).fetchone():
        raise ValueError("Color not found")
    cur = settings.load().get("shop_list") or []
    i = next((k for k, e in enumerate(cur) if match_entry(e, product_id, order)), None)
    if order is not None and i is None:
        raise ValueError("Color not found")
    got = items_got(conn, cur)[i] if i is not None else 0
    lst = [e for k, e in enumerate(cur) if k != i]
    if on and (qty is None or qty > 0):
        old = cur[i] if i is not None else None
        e = dict(old) if old and qty is not None else {"id": product_id, "since": datetime.now().strftime("%Y-%m-%d %H:%M:%S")}
        if qty is not None and old:
            e["qty"] = min(99, qty + got)       # qty is what is still to buy
            # spools already in a parcel stay there, new ones are not shipped yet
            e = with_split(e, fit_split(split_of(old), e["qty"] - min(got, int(old.get("loose") or 0))))
        else:
            e["qty"] = min(99, qty or 1)
        if i is not None:
            lst.insert(i, e)                     # keeps its place (#68: sorted like the order)
        else:
            lst.append(e)
    elif order is not None and got == 0:
        # #135: an ordered color taken off by hand before any spool of it came in: it was not bought after all. Take
        # it out of the recorded order too; an order left empty goes away with its shipping and credits.
        o = next((o for o in settings.load().get("orders") or [] if isinstance(o, dict) and o.get("id") == order), {})
        part = int(cur[i].get("qty") or 1)
        if sum(int(it.get("qty") or 1) for it in o.get("items") or [] if str(it.get("id")) == str(product_id)) > part:
            settings.save({"shop_list": lst})       # only some of them were on the way (the number was raised later)
            _reshare(conn, order, product_id, -part, bool(cur[i].get("refill")))
            return
        orders = _drop_from_order(settings.load(), order, product_id)
        if orders is not None:
            settings.save({"shop_list": lst, **orders})
            _reshare(conn, order)                # BES-4: shipping and credits over the spools that are left
            return
    was = copy.deepcopy({k: settings.load().get(k) or [] for k in ("shop_list", "orders")})
    settings.save({"shop_list": lst})
    if order is not None and on and qty is not None and i is not None:
        try:
            _reshare(conn, order, product_id, e["qty"] - int(old.get("qty") or 1), bool(old.get("refill")))     # BES-4: fewer (or more) spools of an ordered color
        except Exception:                        # refused (e.g. a price out of range): nothing of it stays
            settings.save(was)
            raise


def _reshare(conn: sqlite3.Connection, oid: str, product_id: Optional[int] = None, by: int = 0, refill: bool = False) -> None:
    """BES-4: after a color left a recorded order, or the number of spools of one changed (product_id, by how many; on the
    line with or without refill, when the color is there twice), share
    shipping and credits out again over what is left, like editing the order does."""
    orders = list(settings.load().get("orders") or [])
    k = next((n for n, o in enumerate(orders) if isinstance(o, dict) and o.get("id") == oid), None)
    if k is None:                                # gone with its last color
        return
    items = [dict(it) for it in orders[k].get("items") or []]
    if product_id is not None:
        its = [x for x in items if str(x.get("id")) == str(product_id)]
        its.sort(key=lambda x: bool(x.get("refill")) != refill)
        if not its or not by:
            return
        for it in its:
            n = max(1, int(it.get("qty") or 1))
            qty = max(0, min(99, n + by))
            total, per = it.get("total"), it.get("unit")        # the unrounded price, so that 3, 2 and 3 again cost the same
            if total is None:
                per = None
            elif per is None or abs(per * n - float(total)) > 0.006:
                per = round(float(total) / n, 6)
            by += n - qty
            if qty or len(items) == 1:
                it.update(qty=qty or 1, total=round(per * (qty or 1), 2) if per is not None else None, unit=per)
            else:                               # none of this line is left
                items = [x for x in items if x is not it]
            if by >= 0:
                break
        orders[k] = {**orders[k], "items": items}
        settings.save({"orders": orders})
    orderbook.edit_order(conn, oid, totals=[x.get("total") for x in items])


def _drop_from_order(st: dict, oid: str, product_id: int) -> Optional[dict]:
    """The settings patch that removes a color from recorded order oid (None if the order or the color is not in it):
    the order without it, or no order at all, and the credits balance without what an empty order changed."""
    orders = list(st.get("orders") or [])
    k = next((n for n, o in enumerate(orders) if isinstance(o, dict) and o.get("id") == oid), None)
    if k is None:
        return None
    o = orders[k]
    items = [it for it in o.get("items") or [] if str(it.get("id")) != str(product_id)]
    if len(items) == len(o.get("items") or []):
        return None
    if items:
        sub = round(sum(float(it.get("total") or 0) for it in items), 2)
        orders[k] = {**o, "items": items, "subtotal": sub,
                     "total": creditbook.due(sub, float(o.get("shipping") or 0) - creditbook.money_off(o))}
        return {"orders": orders}
    orders.pop(k)
    return {"orders": orders, **creditbook.give_back(st, o)}


@settings.changes
def set_entry(product_id: int, state: Optional[str] = None, refill: Optional[bool] = None, order: Optional[str] = None) -> None:
    """#58/#62: status of a noted color ("" noted, "cart" in the Bambu Lab shop cart, "ordered" on the way, "soldout" not available right now) and whether
    it is bought as a refill. Only notes for you, nothing is sent to the shop. A scanned new spool still counts down.
    #69: order picks an ordered entry; marked "ordered" by hand, an entry gets an order of its own (without prices),
    and an ordered entry set back joins the color's entry not ordered yet."""
    lst = settings.load().get("shop_list") or []
    i = next((k for k, e in enumerate(lst) if match_entry(e, product_id, order)), None)
    if i is None:
        raise ValueError("Color not found")
    e = {k: v for k, v in lst[i].items() if k != "cart"}
    if refill is not None:
        e["refill"] = bool(refill)
    if state is not None:
        new = state if state in ("cart", "ordered", "soldout") else ""
        if new == "ordered" and open_entries(e):
            e = {**{k: v for k, v in e.items() if k != "price"}, "order": "m" + datetime.now().strftime("%Y%m%d%H%M%S")}
        elif new != "ordered" and not open_entries(e):
            e = {k: v for k, v in e.items() if k not in ("order", "price")}
            j = next((k for k, x in enumerate(lst) if k != i and match_entry(x, product_id, None)), None)
            if j is not None:                    # the color is noted again already: one entry with both counts
                o = lst[j]
                lst[j] = {**o, "qty": min(99, int(o.get("qty") or 1) + int(e.get("qty") or 1)), "since": min(o["since"], e["since"])}
                settings.save({"shop_list": [x for k, x in enumerate(lst) if k != i]})
                return
        e["state"] = new
    lst[i] = e
    settings.save({"shop_list": lst})
