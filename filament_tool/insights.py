"""Derived views on the stock: shopping list, drying hints and usage."""
from __future__ import annotations

import copy
import itertools
import math
import json
import hashlib
import re
import sqlite3
from typing import Optional

from datetime import date, datetime, timedelta

from . import brands, db, settings
from .logic import SPOOL_SELECT


def _day(v):
    if not v:
        return None
    try:
        return datetime.strptime(str(v)[:10], "%Y-%m-%d").date()
    except ValueError:
        return None


def _humidity_now(conn: sqlite3.Connection) -> dict:
    """Latest humidity per storage (readings of the last 2 hours only)."""
    since = (datetime.now() - timedelta(hours=2)).strftime("%Y-%m-%d %H:%M:%S")
    return {r[0]: r[1] for r in conn.execute(
        "SELECT cabinet, hum FROM climate c WHERE hum IS NOT NULL AND ts >= ? AND ts = (SELECT MAX(ts) FROM climate x WHERE x.cabinet = c.cabinet)", (since,))}


def dry_rate(sp: dict, st: dict, hum: dict, places: dict) -> tuple:
    """How fast the drying clock runs for a spool right now (1 = open, 0.5 = dry place, 0 = stands) and why.
    In the AMS or the printer it counts as open; in the dryer, a vacuum bag or a can/box with desiccant it stands;
    a storage whose humidity sensor reads below its limit stops it too; a dry place or a can without desiccant halves it."""
    if sp.get("dryer_until"):
        return 0.0, "dryer"
    if sp.get("ams_slot") or sp.get("status") == "in_use":
        return 1.0, "open"
    cont = {c["id"]: c for c in st.get("containers") or []}.get(sp.get("container") or "")
    if cont and (cont["kind"] == "vacuum" or cont.get("desiccant")):
        return 0.0, "vacuum" if cont["kind"] == "vacuum" else "desiccant"
    place = places.get(sp.get("slot_id") or "") or places.get(sp.get("slot_cab") or "") or {}
    key = place.get("climate_key") or ""
    limit = ((st.get("climate") or {}).get(key) or {}).get("max_hum", 50)
    if key in hum:
        if hum[key] <= limit:
            return 0.0, "sensor"
        return (0.5, "container") if cont else (1.0, "humid")
    if place.get("dry") or cont:
        return 0.5, "container" if cont else "dry_place"
    return 1.0, "open"


def _places(st: dict) -> dict:
    """Storage or reserve key -> its dry switch and the storage whose climate sensor counts for it."""
    out = {c["key"]: {"dry": bool(c.get("dry")), "climate_key": c["key"]} for c in st.get("cabinets") or []}
    for r in st.get("reserves") or []:
        out[r["key"]] = {"dry": bool(r.get("dry")), "climate_key": r.get("cab") or r["key"]}
    # single slots set up as a dry box (slot ids never look like storage keys)
    for c in st.get("cabinets") or []:
        for r, pos, o in db.special_slots(c):
            if o.get("dry"):
                out[db.slot_label(c, r, pos)] = {"dry": True, "climate_key": c["key"]}
    return out


def tick_exposure(conn: sqlite3.Connection, st: dict) -> None:
    """Count the drying clock up to today for every opened spool: whole days times the rate of the spool's place
    now. Opened or dried again: the clock starts from that day. Spools from before count the plain days once."""
    today = date.today()
    hum, places = _humidity_now(conn), _places(st)
    for r in conn.execute(SPOOL_SELECT + " WHERE s.status != 'empty' AND s.opened_at IS NOT NULL").fetchall():
        sp = dict(r)
        since = max(d for d in (_day(sp["opened_at"]), _day(sp.get("dried_at"))) if d) if _day(sp["opened_at"]) else None
        if not since:
            continue
        rate = dry_rate(sp, st, hum, places)[0]
        if sp.get("exposure_since") != since.isoformat() or sp.get("exposure") is None:
            # new start (opened, dried) or a spool from before this version: the days so far, as they were counted before
            exp, last = float(max(0, (today - since).days)) * (1.0 if sp.get("exposure") is None and sp.get("exposure_since") is None else rate), today
        else:
            last = _day(sp.get("exposure_day")) or today
            exp = float(sp["exposure"]) + max(0, (today - last).days) * rate
        if (today - last).days or sp.get("exposure_since") != since.isoformat() or sp.get("exposure") is None:
            conn.execute("UPDATE spools SET exposure = ?, exposure_day = ?, exposure_since = ? WHERE id = ?",
                         (round(exp, 2), today.isoformat(), since.isoformat(), sp["id"]))


def dryer_done(conn: sqlite3.Connection) -> list:
    """Spools whose time in the dryer is over: dried on that day, out of the dryer. Returns them (for the notice)."""
    now = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    done = [dict(r) for r in conn.execute(SPOOL_SELECT + " WHERE s.dryer_until IS NOT NULL AND s.dryer_until <= ?", (now,))]
    for sp in done:
        conn.execute("UPDATE spools SET dryer_until = NULL, dried_at = date(dryer_until) WHERE id = ?", (sp["id"],))
        conn.execute("INSERT INTO events (spool_id, action, detail) VALUES (?, 'dried', 'dryer')", (sp["id"],))
    return done


def drying(conn: sqlite3.Connection, st: dict) -> list:
    out = []
    if not st.get("dry_on", True):          # switched off in the options
        return out
    tick_exposure(conn, st)
    for r in conn.execute(SPOOL_SELECT + " WHERE s.status != 'empty' AND s.opened_at IS NOT NULL AND s.dryer_until IS NULL"):
        sp = dict(r)
        if sp.get("exposure") is None:
            continue
        weeks = st["dry_weeks_dry"] if db.is_dry(sp["line"]) else st["dry_weeks_other"]
        if sp["exposure"] >= weeks * 7:
            sp["open_days"] = int(sp["exposure"])
            out.append(sp)
    out.sort(key=lambda s: -s["open_days"])
    return out


# how much a material suffers from moisture: first in a can (PA/PC, PVA, TPU, then PETG, then ABS/ASA, PLA last)
_SENS = {"PA": 0, "SUP": 0, "TPU": 0, "PETG": 1, "ABS": 2, "OTHER": 2, "PLA": 3}


def containers(conn: sqlite3.Connection, st: dict) -> dict:
    """Cans and boxes: how many are used, which opened spools should go in (most sensitive, rarely used, much left
    first) and, when all are full, a swap with a less sensitive spool inside."""
    conts = [c for c in st.get("containers") or [] if c["kind"] != "vacuum"]
    cap = {c["id"]: c["count"] * c["per"] for c in conts}
    rows = [dict(r) for r in conn.execute(SPOOL_SELECT + " WHERE s.status = 'stored' AND s.opened_at IS NOT NULL AND s.ams_slot IS NULL")]
    last = {r[0]: r[1] for r in conn.execute("SELECT spool_id, MAX(ts) FROM usage GROUP BY spool_id")}
    # unopened spools take up room in a can too
    used = {r[0]: r[1] for r in conn.execute("SELECT container, COUNT(*) FROM spools WHERE status = 'stored' AND container IS NOT NULL GROUP BY container")}
    rank = lambda r: (_SENS.get(db.mat_group(r["line"]), 2), last.get(r["id"]) or "", -(r.get("remain_pct") or 100))
    inside = sorted([r for r in rows if r.get("container") in cap], key=rank)
    outside = sorted([r for r in rows if not r.get("container")], key=rank)
    free = sum(max(0, n - used.get(cid, 0)) for cid, n in cap.items())
    put = outside[:max(0, free)]
    swap = []
    if free <= 0 and inside and outside:
        worst = sorted(inside, key=rank)[::-1]
        for a, b in zip(outside, worst):
            if rank(a) < rank(b) and _SENS.get(db.mat_group(a["line"]), 2) < _SENS.get(db.mat_group(b["line"]), 2):
                swap.append({"in": a["id"], "out": b["id"]})
    pick = lambda r: {k: r.get(k) for k in ("id", "line", "color_name", "name_en", "name_de", "hex", "colors", "slot_id", "remain_pct")}
    return {"list": [{**c, "used": used.get(c["id"], 0), "capacity": c["count"] * c["per"]} for c in st.get("containers") or []],
            "put": [pick(r) for r in put[:30]], "swap": [{"in": pick(next(r for r in outside if r["id"] == x["in"])),
                                                          "out": pick(next(r for r in inside if r["id"] == x["out"]))} for x in swap[:3]]}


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


def _open(e: dict) -> bool:
    """#69: an entry that is not ordered yet; per color there is at most one, next to any number of ordered ones."""
    return e.get("state") != "ordered"


def _match(e: dict, product_id: int, order: Optional[str]) -> bool:
    """The entry of a color that a request means: the ordered one of that order, else the one not ordered yet."""
    return e["id"] == product_id and (e.get("state") == "ordered" and (e.get("order") or "") == order if order is not None else _open(e))


def _got(conn: sqlite3.Connection, lst: list) -> list:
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
            if not _open(lst[i]) and lst[i].get("order"):
                got[i] = sum(1 for r in rows if r["order_id"] == lst[i]["order"])
        if len(idx) == 1:
            got[idx[0]] += sum(1 for c in new if c > lst[idx[0]]["since"])
            continue
        taken = [False] * len(new)
        for i in sorted(idx, key=lambda i: (_open(lst[i]), lst[i].get("order") or "", lst[i]["since"])):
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


def _split(e: dict) -> dict:
    """How many spools of an ordered color are in which parcel: {parcel id: n} (a whole color in one parcel: all of them)."""
    if isinstance(e.get("parcels"), dict):
        return {k: int(v) for k, v in e["parcels"].items()}
    return {e["parcel"]: int(e.get("qty") or 1)} if e.get("parcel") else {}


def _with_split(e: dict, d: dict) -> dict:
    """The entry with these parcels: one parcel with all its spools stays the plain "parcel" of before."""
    e = {k: v for k, v in e.items() if k not in ("parcel", "parcels")}
    d = {k: v for k, v in d.items() if v > 0}
    if len(d) == 1 and next(iter(d.values())) >= int(e.get("qty") or 1):
        e["parcel"] = next(iter(d))
    elif d:
        e["parcels"] = d
    return e


def _fit_split(d: dict, n: int) -> dict:
    """Fewer spools ordered than before: at most n of them in parcels, the last parcel gives up its spools first."""
    for k in reversed(list(d)):
        d[k] -= max(0, min(d[k], sum(d.values()) - n))
    return d


def _parcel_parts(e: dict, got: int, parcels: dict) -> list:
    """The spools of an ordered color still on the way, per parcel ([(parcel id or None, n)]): the spools that came in
    count for the parcel shipped first, then the next one, then for the ones not shipped yet. Those that were here
    before the color went into a parcel ("loose") count for none."""
    want, d = int(e.get("qty") or 1), _split(e)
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
    got = _got(conn, lst)
    orders = {o.get("id"): o for o in st.get("orders") or [] if isinstance(o, dict)}
    parcels = {x.get("id"): x for x in st.get("parcels") or []}
    from .logic import line_info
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
            if e.get("state") == "ordered" and _split(e):
                came.append({**e, "parcel": next(iter(_split(e))), "split": _split(e)})     # remember its parcel in the order: the order still shows it as arrived
            continue
        keep.append(e)
        state = e.get("state") or ("cart" if e.get("cart") else "")
        o = orders.get(e.get("order")) if state == "ordered" else None
        # an ordered color split over parcels: a row per parcel (and one for what is not shipped yet); qty_entry: all still to come
        parts = _parcel_parts(e, g, parcels) if state == "ordered" and _split(e) else [(None, want - g)]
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
        if not _open(e) and _split(e):
            k = (e.get("order") or "", e["id"])
            open_ = {}
            for p in mine:
                if p["state"] == "ordered" and (p["order"], p["id"]) == k and p.get("parcel"):
                    open_[p["parcel"]["id"]] = open_.get(p["parcel"]["id"], 0) + int(p.get("qty") or 0)
            split[k] = [(x, n - open_.get(x, 0)) for x, n in _split(e).items() if n > open_.get(x, 0)]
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
    i = next((k for k, e in enumerate(cur) if _match(e, product_id, order)), None)
    if order is not None and i is None:
        raise ValueError("Color not found")
    got = _got(conn, cur)[i] if i is not None else 0
    lst = [e for k, e in enumerate(cur) if k != i]
    if on and (qty is None or qty > 0):
        old = cur[i] if i is not None else None
        e = dict(old) if old and qty is not None else {"id": product_id, "since": datetime.now().strftime("%Y-%m-%d %H:%M:%S")}
        if qty is not None and old:
            e["qty"] = min(99, qty + got)       # qty is what is still to buy
            # spools already in a parcel stay there, new ones are not shipped yet
            e = _with_split(e, _fit_split(_split(old), e["qty"] - min(got, int(old.get("loose") or 0))))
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
    edit_order(conn, oid, totals=[x.get("total") for x in items])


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
                     "total": _due(sub, float(o.get("shipping") or 0) - _off(o))}
        return {"orders": orders}
    orders.pop(k)
    return {"orders": orders, **_give_back(st, o)}


@settings.changes
def set_entry(product_id: int, state: Optional[str] = None, refill: Optional[bool] = None, order: Optional[str] = None) -> None:
    """#58/#62: status of a noted color ("" noted, "cart" in the Bambu Lab shop cart, "ordered" on the way, "soldout" not available right now) and whether
    it is bought as a refill. Only notes for you, nothing is sent to the shop. A scanned new spool still counts down.
    #69: order picks an ordered entry; marked "ordered" by hand, an entry gets an order of its own (without prices),
    and an ordered entry set back joins the color's entry not ordered yet."""
    lst = settings.load().get("shop_list") or []
    i = next((k for k, e in enumerate(lst) if _match(e, product_id, order)), None)
    if i is None:
        raise ValueError("Color not found")
    e = {k: v for k, v in lst[i].items() if k != "cart"}
    if refill is not None:
        e["refill"] = bool(refill)
    if state is not None:
        new = state if state in ("cart", "ordered", "soldout") else ""
        if new == "ordered" and _open(e):
            e = {**{k: v for k, v in e.items() if k != "price"}, "order": "m" + datetime.now().strftime("%Y%m%d%H%M%S")}
        elif new != "ordered" and not _open(e):
            e = {k: v for k, v in e.items() if k not in ("order", "price")}
            j = next((k for k, x in enumerate(lst) if k != i and _match(x, product_id, None)), None)
            if j is not None:                    # the color is noted again already: one entry with both counts
                o = lst[j]
                lst[j] = {**o, "qty": min(99, int(o.get("qty") or 1) + int(e.get("qty") or 1)), "since": min(o["since"], e["since"])}
                settings.save({"shop_list": [x for k, x in enumerate(lst) if k != i]})
                return
        e["state"] = new
    lst[i] = e
    settings.save({"shop_list": lst})


CREDITS_GUESS_DAYS = 21     # an imported order older than this: its credits are issued already (delivery + 14 days)
CREDITS_PER_UNIT = 100      # Bambu Lab: 100 credits = 1 € (or 1 unit of the shop currency)


def _off(o: dict) -> float:
    """What an order took off its total besides discounts: the credits used (as money) and a store credit or gift card
    redeemed ("gift", money: a referral bonus, a gift card). Both lower the price of each spool; only the credits are
    Bambu Lab points and change the credits balance."""
    return int(o.get("credits_used") or 0) / CREDITS_PER_UNIT + float(o.get("gift") or 0)


def _due(sub: float, extra: float) -> float:
    """The total of an order: never below zero (credits or a voucher can be worth more than the goods)."""
    return round(max(0.0, float(sub) + float(extra)), 2)


CREDITS_DELAY_DAYS = 14     # #170: Bambu Lab books earned credits 14 days after the order arrived
CREDITS_RECENT_DAYS = 60    # orders older than this have long been credited


def _checked(st: dict, o: dict) -> bool:
    """Whether the credits balance was compared with Bambu Lab's page after this order was recorded: the balance typed in
    then is right, so a later change to the order (an invoice added afterwards, a correction) does not move it."""
    at = str(st.get("credits_checked") or "")
    m = re.match(r"[a-z]?(\d{14})", str(o.get("id") or ""))
    rec = m.group(1) if m else str(o.get("date") or "").replace("-", "")[:8] + "235959"
    return bool(at) and rec < at


def _added_since(st: dict, o: dict) -> int:
    """The credits of an order added to the balance after the last comparison with Bambu Lab: the number typed in then
    did not have them yet."""
    return _added(o) if str(o.get("credits_booked_at") or "") > str(st.get("credits_checked") or "") else 0


def _late(st: dict, o: dict) -> bool:
    """Whether the credits earned with an order were booked after the last comparison with Bambu Lab (also when they were
    set to 0 since): a change to them moves the balance."""
    return _booked(o) and str(o.get("credits_booked_at") or "") > str(st.get("credits_checked") or "")


def _gone_orders(conn: sqlite3.Connection, st: dict) -> set:
    """Orders that were deleted but still stand at their spools (so they don't count for another order by themselves):
    by hand or with an invoice these spools can go to another order."""
    have = {str(o.get("id")) for o in st.get("orders") or [] if isinstance(o, dict)}
    return {r[0] for r in conn.execute("SELECT DISTINCT order_id FROM spools WHERE order_id IS NOT NULL")} - have


def _taken(o: dict) -> int:
    """The credits recording an order really took from the balance (never more than there were). Orders from before
    this was kept: all they used."""
    v = o.get("credits_taken")
    return int(v) if isinstance(v, (int, float)) and not isinstance(v, bool) else int(o.get("credits_used") or 0)


def _booked(o: dict) -> bool:
    """Whether the credits earned with an order are in the balance already (orders from before #170: yes)."""
    return o.get("credits_booked", True) is not False


def _added(o: dict) -> int:
    """The credits an order really added to the balance. Nothing for what came from an old invoice or the credit history
    as issued already: the balance had them before ("credits_added" says it since 1.3.1, older ones by their due day)."""
    if not _booked(o):
        return 0
    v = o.get("credits_added")
    if isinstance(v, (int, float)) and not isinstance(v, bool):
        return int(v)
    return 0 if o.get("imported") and not o.get("credits_due") else int(o.get("credits_earned") or 0)


def _before_check(st: dict, o: dict) -> bool:
    """Whether the order is from before the last comparison with Bambu Lab: its credits are in those numbers."""
    at = str(st.get("credits_checked") or "")
    return bool(at) and str(o.get("date") or "").replace("-", "")[:8] <= at[:8]


def _redeemed_now(st: dict, new: list) -> dict:
    """Past orders imported now: the credits they redeemed were counted as "redeemed before" by the last comparison.
    Each remembers what it took off there, so that deleting it gives exactly that back."""
    left = before = int(st.get("credits_used_before") or 0)
    for o in new:
        cut = min(left, int(o.get("credits_used") or 0)) if _before_check(st, o) else 0
        if cut:
            o["redeemed_cut"], left = cut, left - cut
    return {"credits_used_before": left} if left != before else {}


def _give_back(st: dict, o: dict) -> dict:
    """The settings patch for the credits when a recorded order goes away: the balance as without it. One recorded before
    the last comparison with Bambu Lab leaves the balance alone, and what it redeemed stays redeemed."""
    used, before = int(o.get("credits_used") or 0), int(st.get("credits_used_before") or 0)
    if _checked(st, o):
        late = _added_since(st, o)
        return {"credits_used_before": before + used, **({"credits": max(0, int(st.get("credits") or 0) - late)} if late else {})}
    out = {"credits": max(0, int(st.get("credits") or 0) + _taken(o) - _added(o))}
    if int(o.get("redeemed_cut") or 0):
        out["credits_used_before"] = before + int(o["redeemed_cut"])
    return out


def pending_credits(st: dict) -> list:
    """#170: credits earned but not booked yet: [{"order", "credits", "due"}] (due None while the order is on the way)."""
    return [{"order": o.get("id"), "credits": int(o.get("credits_earned") or 0), "due": o.get("credits_due")}
            for o in st.get("orders") or [] if isinstance(o, dict) and not _booked(o) and int(o.get("credits_earned") or 0) > 0]


@settings.changes
def book_credits(st: Optional[dict] = None) -> bool:
    """#170: an order counts as arrived once none of its colors is on the shopping list as ordered any more; its
    earned credits are added to the balance 14 days after that. Returns True when something changed."""
    st = st or settings.load()
    listed = {str(e.get("order") or "") for e in st.get("shop_list") or [] if not _open(e)}
    today = datetime.now().date()
    orders, credits, changed = list(st.get("orders") or []), int(st.get("credits") or 0), False
    for k, o in enumerate(orders):
        if not isinstance(o, dict) or _booked(o):
            continue
        o = dict(o)
        if not o.get("credits_due") and o.get("kind") != "other" and o.get("id") not in listed:
            o["credits_due"] = (today + timedelta(days=CREDITS_DELAY_DAYS)).isoformat()
        if o.get("credits_due") and o["credits_due"] <= today.isoformat():
            credits += int(o.get("credits_earned") or 0)
            o["credits_booked"], o["credits_added"] = True, int(o.get("credits_earned") or 0)
            o["credits_booked_at"] = datetime.now().strftime("%Y%m%d%H%M%S")
        if o != orders[k]:
            orders[k], changed = o, True
    if changed:
        settings.save({"orders": orders, "credits": max(0, credits)})
    return changed


def _received(conn: sqlite3.Connection, o: dict) -> Optional[date]:
    """The day the last spool of a recorded order came in (by its colors, since the order day), None if none did."""
    ids = [int(it["id"]) for it in o.get("items") or [] if str(it.get("id", "")).isdigit()]
    if not ids or not o.get("date"):
        return None
    r = conn.execute(f"SELECT MAX(created_at) FROM spools WHERE product_id IN ({','.join('?' * len(ids))}) AND created_at >= ? AND not_ordered = 0",
                     (*ids, str(o["date"]))).fetchone()[0]
    try:
        return date.fromisoformat(str(r)[:10]) if r else None
    except ValueError:
        return None


def _recent(o: dict) -> bool:
    try:
        return (datetime.now().date() - date.fromisoformat(str(o.get("date"))[:10])).days <= CREDITS_RECENT_DAYS
    except ValueError:
        return False


def credits_view(conn: sqlite3.Connection) -> dict:
    """The Bambu Lab credits as Bambu Lab lists them: available, pending (per order, with the expected day), redeemed.
    early: credits of recent orders that older versions added right when ordering; Bambu Lab most likely still holds them."""
    st = settings.load()
    early = 0
    for o in st.get("orders") or []:
        if "credits_booked" not in o and int(o.get("credits_earned") or 0) > 0 and _recent(o):
            got = _received(conn, o)
            if got is None or got + timedelta(days=CREDITS_DELAY_DAYS) > datetime.now().date():
                early += int(o["credits_earned"])
    pending = pending_credits(st)
    return {"credits": int(st.get("credits") or 0), "pending": pending, "pending_sum": sum(x["credits"] for x in pending),
            "redeemed": sum(int(o.get("credits_used") or 0) for o in st.get("orders") or []) + int(st.get("credits_used_before") or 0),
            "early": early}


def _earn_guess(total, shipping, day: str) -> dict:
    """Credits an imported Bambu Lab order most likely earned: 1 per unit paid for the goods (not the shipping),
    rounded up, as Bambu Lab grants them; promotions (double credits) are not on the invoice, the credit history
    from the shop corrects that. Older than CREDITS_GUESS_DAYS: in the balance already, else still pending."""
    n = int(math.ceil(max(0.0, float(total or 0) - float(shipping or 0)) - 1e-9))
    try:
        old = (datetime.now().date() - date.fromisoformat(str(day)[:10])).days > CREDITS_GUESS_DAYS
    except ValueError:
        old = True
    out = {"credits_earned": n, "credits_estimated": True, "credits_booked": old or not n}
    if not out["credits_booked"]:
        out["credits_due"] = (date.fromisoformat(str(day)[:10]) + timedelta(days=CREDITS_GUESS_DAYS)).isoformat()
    return out


_HIST_MONTHS = {"jan": 1, "ene": 1, "janv": 1, "feb": 2, "fév": 2, "fev": 2, "févr": 2, "mär": 3, "mar": 3, "mrt": 3, "mars": 3, "apr": 4,
                "abr": 4, "avr": 4, "mai": 5, "may": 5, "mei": 5, "jun": 6, "juin": 6, "jul": 7, "juil": 7, "aug": 8, "ago": 8, "aoû": 8,
                "aou": 8, "sep": 9, "sept": 9, "set": 9, "okt": 10, "oct": 10, "nov": 11, "dez": 12, "dec": 12, "dic": 12, "déc": 12}


def _hist_day(s: str) -> str:
    m = re.search(r"(\d{1,2})\.?\s+([^\W\d_]{3,5})\.?\s+(\d{4})", s) or re.search(r"([^\W\d_]{3,5})\.?\s+(\d{1,2}),?\s+(\d{4})", s)
    if not m:
        m2 = re.search(r"(\d{4})-(\d{2})-(\d{2})", s)
        return m2.group(0) if m2 else ""
    d, mon, y = (m.group(1), m.group(2), m.group(3)) if m.group(1).isdigit() else (m.group(2), m.group(1), m.group(3))
    k = mon.lower()
    mo = _HIST_MONTHS.get(k) or _HIST_MONTHS.get(k[:4]) or _HIST_MONTHS.get(k[:3])
    try:
        return date(int(y), mo, int(d)).isoformat() if mo else ""
    except ValueError:
        return ""


def parse_credit_history(text: str) -> list:
    """The "Recent activity" list of the credits page in the Bambu Lab shop, copied as text (any language): one entry
    per amount line ("+154", "- 3.937"): {order, amount (signed), day, pending, label}."""
    out, block = [], []
    for ln in [x.strip() for x in str(text or "").splitlines()]:
        if not ln:
            continue
        m = re.fullmatch(r"([+\-−–])\s?(\d{1,3}(?:[.,'’\s]\d{3})*|\d+)", ln)
        if not m:
            block.append(ln)
            continue
        # an entry is its title, status and date line just above the amount; with the whole page copied (Cmd+A, every
        # page one after the other) the head and foot of the page come before the first entry: they are left out
        # ("Ausstehende Credits" up there would mark the entry as pending)
        block = block[-4:]
        joined = "\n".join(block)
        no = re.search(r"#?\b([A-Z]{2}\d{15,20})\b", joined)
        n = int(re.sub(r"\D", "", m.group(2)))
        out.append({"order": no.group(1) if no else "", "amount": n if m.group(1) == "+" else -n, "day": _hist_day(joined),
                    "pending": any(re.fullmatch(r"(ausstehend|pending|en attente|pendiente|in behandeling|in afwachting)\b.*", b, re.I)
                                   or re.search(r"\b(ausstehend|pending|en attente|pendiente|in behandeling|in afwachting)$", b, re.I) for b in block),
                    "label": next((b for b in block[-3:] if not re.search(r"\d{4}|#", b) and len(b) > 3), "")[:60]})
        block = []
    return out


@settings.changes
def apply_credit_history(text: str) -> dict:
    """Take over the credit history of the Bambu Lab shop: the credits each order really earned (promotions too) and
    whether they are issued yet, and the credits that belong to no order (rewards, coupons) as entries of their own.
    Entries there already are not added twice. The balance itself stays: compare the three numbers for that."""
    rows = parse_credit_history(text)
    if not rows:
        raise ValueError("No credit entries found in the text")
    st = settings.load()
    orders = [dict(o) if isinstance(o, dict) else o for o in st.get("orders") or []]
    earned: dict = {}
    for r in rows:
        if r["order"] and r["amount"] > 0:
            e = earned.setdefault(r["order"], {"n": r["amount"], "issued": False, "day": r["day"]})
            e["n"] = max(e["n"], r["amount"])
            e["issued"] |= not r["pending"]
            e["day"] = min(e["day"] or r["day"], r["day"] or e["day"])      # the first entry is on the order day
    changed, unknown = 0, []
    for no, e in earned.items():
        mine = [o for o in orders if isinstance(o, dict) and o.get("shop_no") == no]
        if not mine:                        # recorded by hand without its order number: same day, same credits
            hit = [o for o in orders if isinstance(o, dict) and not o.get("shop_no") and o.get("kind") != "shop"
                   and str(o.get("date"))[:10] == e["day"] and int(o.get("credits_earned") or 0) == e["n"]]
            if len(hit) == 1:
                hit[0]["shop_no"] = no
                mine = hit
        if not mine:
            unknown.append(no)
            continue
        # one shop order recorded as two (filament and other goods): shared out by what was paid for the goods
        base = [max(0.0, float(o.get("total") or 0) - float(o.get("shipping") or 0)) for o in mine]
        parts = [int(e["n"] * b / sum(base)) if sum(base) else 0 for b in base]
        parts[base.index(max(base))] += e["n"] - sum(parts)
        for o, n in zip(mine, parts):
            # issued once stays issued: the older pages still list the same credits as pending
            # (only guessed from an invoice so far: for a recent order the history knows better)
            had = _added(o)
            was = _booked(o) and int(o.get("credits_earned") or 0) > 0 and (had > 0 or not (o.get("credits_estimated") and _recent(o)))
            new = {"credits_earned": n, "credits_booked": e["issued"] or not n or was}
            if any(o.get(k) != v for k, v in new.items()) or o.get("credits_estimated"):
                o.update(new)
                o.pop("credits_estimated", None)
                if new["credits_booked"]:
                    o["credits_added"] = had            # the balance itself stays
                else:
                    o.pop("credits_added", None)
                if e["issued"]:
                    o.pop("credits_due", None)
                changed += 1
    # rewards and coupons: credits without an order, kept as entries of their own (once)
    added, used = 0, {}                     # id -> label: every entry stands for one row (two rewards of the same amount on one day)
    stamp = "x" + datetime.now().strftime("%Y%m%d%H%M%S")
    for r in rows:
        if r["order"] or not r["day"]:
            continue
        key = "credits_earned" if r["amount"] > 0 else "credits_used"
        fits = [o for o in orders if isinstance(o, dict) and o.get("kind") == "other" and not float(o.get("subtotal") or 0)
                and str(o.get("date"))[:10] == r["day"] and int(o.get(key) or 0) == abs(r["amount"]) and used.get(o["id"], r["label"]) == r["label"]]
        there = next((o for o in fits if o.get("name") == r["label"]), None) or next((o for o in fits if o["id"] not in used), None)
        if there:
            used[there["id"]] = r["label"]
            if not r["pending"] and not _booked(there):         # it was pending the last time and is issued now
                there.update(credits_booked=True, credits_added=0)
                changed += 1
            continue
        added += 1
        used[f"{stamp}-h{added}"] = r["label"]
        orders.append({"id": f"{stamp}-h{added}", "kind": "other", "name": r["label"], "date": r["day"], "imported": True, "items": [],
                       "subtotal": 0, "shipping": 0, "total": 0, "credits_used": max(0, -r["amount"]), "credits_taken": 0,
                       "credits_earned": max(0, r["amount"]), "credits_booked": not r["pending"]})
    patch: dict = {"orders": orders, **_redeemed_now(st, [o for o in orders if isinstance(o, dict) and str(o.get("id")).startswith(f"{stamp}-h")])}
    settings.save(patch)
    return {"orders": changed, "added": added, "unknown": unknown, "entries": len(rows)}


@settings.changes
def reconcile_credits(conn: sqlite3.Connection, available, pending=None, redeemed=None) -> dict:
    """Take over the numbers of Bambu Lab's credits page. The balance is what is typed in; pending says which of the
    recorded orders Bambu Lab has not credited yet, so they are added later and not twice. Returns {"missing": pending
    credits no recorded order explains}."""
    blank = lambda v: v is None or str(v).strip() == ""
    whole = lambda v: int(_num(v, 0, 10 ** 7, "credits"))
    if blank(available):
        raise ValueError("Please enter the credits")
    st = settings.load()
    # the balance as Bambu Lab shows it, and when: orders recorded before it are in it already (see _checked)
    patch: dict = {"credits": whole(available), "credits_checked": datetime.now().strftime("%Y%m%d%H%M%S")}
    missing = 0
    if not blank(pending):
        want, today = whole(pending), datetime.now().date()
        orders = [dict(o) for o in st.get("orders") or []]
        earned = [k for k, o in enumerate(orders) if int(o.get("credits_earned") or 0) > 0]
        open_ = [k for k in earned if not _booked(orders[k])]
        newest = lambda ks: sorted(ks, key=lambda k: (str(orders[k].get("credits_due") or "9999"), str(orders[k].get("date")), k), reverse=True)
        value = lambda ks: sum(int(orders[k]["credits_earned"]) for k in ks)
        # which orders add up to exactly that number? As they are now, else the newest ones of the last weeks
        cand = (newest(open_) + newest([k for k in earned if k not in open_ and _recent(orders[k])]))[:12]
        chosen = open_ if value(open_) == want else None
        if chosen is None:
            chosen = next((list(c) for n in range(len(cand) + 1) for c in itertools.combinations(cand, n) if value(c) == want), None)
        if chosen is None:                  # no match: keep what is pending anyway, as far as it fits
            chosen = []
            for k in newest(open_):
                if value(chosen) + int(orders[k]["credits_earned"]) <= want:
                    chosen.append(k)
            missing = want - value(chosen)
        for k in earned:
            o = orders[k]
            if k in chosen and _booked(o):
                got = _received(conn, o)
                if not got and re.fullmatch(r"\d{4}-\d{2}-\d{2}", str(o.get("arrived") or "")):      # without filament: its day of arrival
                    got = date.fromisoformat(o["arrived"])
                o["credits_booked"] = False
                o.pop("credits_due", None)
                o.pop("credits_added", None)
                if got:
                    o["credits_due"] = max(got + timedelta(days=CREDITS_DELAY_DAYS), today + timedelta(days=1)).isoformat()
            elif k not in chosen:
                o["credits_booked"] = True
        patch["orders"] = orders
    if not blank(redeemed):
        patch["credits_used_before"] = max(0, whole(redeemed) - sum(int(o.get("credits_used") or 0) for o in st.get("orders") or []))
    settings.save(patch)
    return {"missing": missing}


def _is_day(v) -> bool:
    try:
        return bool(re.fullmatch(r"\d{4}-\d{2}-\d{2}", str(v or ""))) and bool(date.fromisoformat(str(v)))
    except ValueError:
        return False


def _num(v, lo: float, hi: float, what: str) -> float:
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


def _paid(price: float, subtotal: float, extra: float) -> float:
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
    ship, used, earned = _num(shipping, 0, 1000, "shipping"), int(_num(credits_used, 0, 10 ** 7, "credits")), int(_num(credits_earned, 0, 10 ** 7, "credits"))
    gift = round(_num(gift, 0, 100000, "store credit"), 2)
    st = settings.load()
    lst = list(st.get("shop_list") or [])
    if inv is not None and inv.get("order_no") and any(isinstance(o, dict) and o.get("shop_no") == inv.get("order_no") and o.get("kind") != "other" for o in st.get("orders") or []):
        raise ValueError("This invoice was imported already")
    by = {e["id"]: e for e in lst if _open(e)}      # #69: the entries not ordered yet
    if inv is not None:                             # colors of the invoice that were not on the list: on it now
        on_inv = {int(it["id"]) for it in _inv_items(conn, inv)["items"]}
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
             for n, u in enumerate(_inv_items(conn, inv)["unknown"] if inv is not None else [], 1)]
    subtotal = round(sum(r["total"] for r in rows + alien if r["total"] is not None), 2)
    extra = ship - used / CREDITS_PER_UNIT - gift
    stamp = oid = datetime.now().strftime("%Y%m%d%H%M%S")
    taken, n = {o.get("id") for o in st.get("orders") or [] if isinstance(o, dict)}, 1
    while oid in taken:         # two orders in the same second
        oid, n = f"{stamp}-{n}", n + 1
    names = {}
    for r in rows:
        if r["price"] is not None:
            r["paid"] = _paid(r["price"], subtotal, extra)
        else:
            r["paid"] = None
        p = conn.execute("SELECT p.*, l.name AS line FROM products p JOIN lines l ON l.id = p.line_id WHERE p.id = ?", (r["id"],)).fetchone()
        names[r["id"]] = f"{p['line']} {p['name_de'] or p['color_name'] or ''}".strip() if p else str(r["id"])
    new = []
    for e, got in zip(lst, _got(conn, lst)):
        r = next((x for x in rows if x["id"] == e["id"]), None) if _open(e) else None
        if r:
            e = {**{k: v for k, v in e.items() if k not in ("price", "cart")}, "state": "ordered", "qty": min(99, r["qty"] + got),
                 "refill": r["refill"], "order": oid, **({"price": r["paid"]} if r["paid"] is not None else {})}
        new.append(e)
    total = _due(subtotal, extra)
    balance = int(st.get("credits") or 0)
    day = (inv or {}).get("date") if re.fullmatch(r"\d{4}-\d{2}-\d{2}", str((inv or {}).get("date") or "")) else None
    order = {"id": oid, "date": day or datetime.now().strftime("%Y-%m-%d"), "shipping": round(ship, 2), "credits_used": used,
             "credits_taken": min(balance, used), "credits_earned": earned, "credits_booked": earned == 0, "subtotal": subtotal, "total": total,
             **({"gift": gift} if gift else {}),
             "items": [{"id": r["id"], "name": names[r["id"]], "qty": r["qty"], "total": r["total"],
                       "price": round(r["price"], 2) if r["price"] is not None else None, "paid": r["paid"], "refill": r["refill"]} for r in rows]
             + [{**a, "price": round(a["total"] / max(1, a["qty"]), 2), "paid": _paid(a["total"] / max(1, a["qty"]), subtotal, extra), "refill": False} for a in alien]}
    if inv is not None:
        free = {it["id"] for it in _inv_items(conn, inv)["items"] if it.get("free")}
        for it in order["items"]:
            if it["id"] in free and not it.get("total"):
                it["free"] = True               # given away by the store (marked on the invoice)
        order["shop_no"] = inv.get("order_no")
        order["invoice"] = _inv_meta(inv)
    settings.save({"shop_list": new, "orders": (st.get("orders") or []) + [order],
                   "credits": balance - order["credits_taken"]})     # #170: earned ones come later
    if inv is None:
        return order
    # the printer etc. of a mixed invoice: an order without filament of its own, as when importing it
    also = _part_apply(conn, inv, _other_part([o for o in st.get("orders") or [] if isinstance(o, dict)], inv, _inv_items(conn, inv)), order["invoice"], fresh=True)
    return {**order, "also": also}


def _part_hours(conn: sqlite3.Connection, m: dict) -> float:
    """Print hours of a mounted part since its day (from the recorded prints): under the printer's name now, and under
    earlier names up to the day it was renamed (another printer may have that name now)."""
    since, mins = str(m.get("since") or ""), 0.0
    for name, until in [*((w["name"], w["until"]) for w in m.get("was") or [] if isinstance(w, dict)), (m.get("printer") or "", "9999")]:
        mins += conn.execute("SELECT COALESCE(SUM(minutes), 0) FROM prints WHERE printer = ? AND ts >= ? AND ts < ?", (name, since, until)).fetchone()[0] or 0
        since = max(since, until)
    return round(mins / 60, 1)


def parts_view(conn: sqlite3.Connection) -> list:
    """Spare parts and accessories: stock, minimum, and where one is mounted with its print hours since then."""
    out = []
    for p in settings.load().get("parts") or []:
        if not isinstance(p, dict):
            continue
        ms = [{**m, "hours": _part_hours(conn, m)} for m in p.get("mounted") or []]
        life = float(p.get("life") or 0)
        out.append({**p, "mounted": ms, "low": int(p.get("min") or 0) > 0 and int(p.get("qty") or 0) < int(p.get("min") or 0),
                    "worn": bool(life) and any(m["hours"] >= life for m in ms)})
    return sorted(out, key=lambda p: (not (p["low"] or p["worn"]), str(p.get("name") or "").lower()))


def nozzle_life(name: str) -> int:
    """Print hours a nozzle of this name usually lasts (0: not a nozzle)."""
    return PART_KINDS.get(part_kind(name), 0)


# what kind of part it is, chosen in its window: a nozzle by its material, with the print hours it usually lasts
# what a nozzle usually lasts in print hours, by its material: Bambu Lab names no figure (a nozzle is swapped by its
# state); these are common values from users for PLA/PETG. Abrasive filament (CF, GF) wears it much faster.
PART_KINDS = {"nozzle_hardened": 1000, "nozzle_steel": 500, "nozzle_carbide": 3000, "hotend": 0, "plate": 0, "fan": 0, "other": 0}


def part_kind(name: str) -> str:
    """The kind a part of this name most likely is (chosen in advance, the user can change it)."""
    n = str(name or "")
    if re.search(r"fan|l[üu]fter|ventil", n, re.I):
        return "fan"
    if re.search(r"plate|platte|plaque|placa|\bPEI\b", n, re.I):
        return "plate"
    if re.search(r"d[üu]se|nozzle|boquilla|buse|mondstuk|hotend", n, re.I):
        for kind, pat in (("nozzle_carbide", r"wolfram|tungsten|carbide|karbid|carbure"), ("nozzle_hardened", r"geh[äa]rt|hardened|endurecid|tremp|gehard"),
                          ("nozzle_steel", r"edelstahl|stainless|inoxidable|inox|roestvrij")):
            if re.search(pat, n, re.I):
                return kind
        return "hotend" if re.search(r"hotend", n, re.I) else "nozzle_steel"      # a plain nozzle is stainless steel
    return "other"


def _parts() -> list:
    return [p for p in settings.load().get("parts") or [] if isinstance(p, dict)]


@settings.changes
def save_part(p: dict) -> dict:
    """A spare part or accessory: new without an id, else changed. {id?, name, qty, min, price, life (hours), note, order}."""
    parts = _parts()
    old = next((x for x in parts if x.get("id") == p.get("id")), None) if p.get("id") else None
    if p.get("id") and not old:
        raise ValueError("Part not found")
    name = " ".join(str(p.get("name") or "").split())[:80]
    if not name:
        raise ValueError("Enter a name")
    price = p.get("price")
    c = {**(old or {}), "id": old["id"] if old else "p" + datetime.now().strftime("%Y%m%d%H%M%S%f")[:17], "name": name,
         "qty": int(_num(p.get("qty") or 0, 0, 9999, "amount")), "min": int(_num(p.get("min") or 0, 0, 999, "amount")),
         "life": int(_num(p.get("life") or 0, 0, 100000, "amount")), "note": str(p.get("note") or "").strip()[:500]}
    c["price"] = round(_num(price, 0, 100000, "amount"), 2) if price not in (None, "") else None
    c["kind"] = p.get("kind") if p.get("kind") in PART_KINDS else (old or {}).get("kind") or part_kind(name)
    if p.get("order") and not old:
        c["order"] = str(p["order"])[:40]
    c.setdefault("mounted", [])
    settings.save({"parts": [c if x is old else x for x in parts] if old else parts + [c]})
    return c


@settings.changes
def delete_part(pid: str) -> None:
    parts = _parts()
    if not any(x.get("id") == pid for x in parts):
        raise ValueError("Part not found")
    settings.save({"parts": [x for x in parts if x.get("id") != pid]})


@settings.changes
def mount_part(pid: str, printer: str, day: str = "", take: bool = True) -> dict:
    """Mount one on a printer from this day on (its print hours count from then); take: one less in stock."""
    parts = _parts()
    p = next((x for x in parts if x.get("id") == pid), None)
    if not p:
        raise ValueError("Part not found")
    printer = str(printer or "").strip()[:40]
    if not printer:
        raise ValueError("Choose a printer")
    day = day if _is_day(day) else datetime.now().strftime("%Y-%m-%d")
    if day > datetime.now().strftime("%Y-%m-%d"):
        raise ValueError("The date is in the future")
    if take and int(p.get("qty") or 0) < 1:
        raise ValueError("None left in stock")
    q = {**p, "qty": int(p.get("qty") or 0) - (1 if take else 0),
         "mounted": (p.get("mounted") or []) + [{"id": "m" + datetime.now().strftime("%Y%m%d%H%M%S%f")[:17], "printer": printer, "since": day}]}
    settings.save({"parts": [q if x is p else x for x in parts]})
    return q


@settings.changes
def printer_renamed(old: str, new: str) -> None:
    """The parts mounted on a printer go along with its new name; its earlier prints keep counting."""
    parts = _parts()
    if old and new and old != new and any(m.get("printer") == old for x in parts for m in x.get("mounted") or []):
        settings.save({"parts": [{**x, "mounted": [{**m, "printer": new, "was": (m.get("was") or []) + [{"name": old, "until": datetime.now().strftime("%Y-%m-%d %H:%M:%S")}]} if m.get("printer") == old else m
                                                   for m in x.get("mounted") or []]} for x in parts]})


@settings.changes
def unmount_part(pid: str, mid: str, back: bool = False) -> dict:
    """Take a mounted one off (worn out or swapped): it no longer counts. back: it is fine and goes back into stock."""
    parts = _parts()
    p = next((x for x in parts if x.get("id") == pid), None)
    if not p or not any(m.get("id") == mid for m in p.get("mounted") or []):
        raise ValueError("Part not found")
    q = {**p, "qty": min(9999, int(p.get("qty") or 0) + (1 if back else 0)), "mounted": [m for m in p.get("mounted") or [] if m.get("id") != mid]}
    settings.save({"parts": [q if x is p else x for x in parts]})
    return q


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
        have = [{"name": " ".join(str(x.get("name") or "").split())[:80], "qty": int(_num(x.get("qty") or 1, 1, 999, "amount"))}
                for x in pick if isinstance(x, dict) and " ".join(str(x.get("name") or "").split()).lower() in names]
    parts, n = _parts(), 0
    for g in have:
        q, name = g["qty"], g["name"][:80].strip()
        hit = next((x for x in parts if str(x.get("name") or "").lower() == name.lower()), None)
        if hit:
            parts = [{**x, "qty": int(x.get("qty") or 0) + q} if x is hit else x for x in parts]
        else:
            parts.append({"id": "p" + datetime.now().strftime("%Y%m%d%H%M%S%f")[:17] + str(n), "name": name[:80], "qty": q, "min": 0,
                          "kind": part_kind(name), "life": nozzle_life(name), "note": "", "price": each.get(name.lower()), "order": oid, "mounted": []})
        n += q
    settings.save({"parts": parts})
    return n


CLAIM_REASONS = ("defect", "wrong", "missing", "damaged", "other")
CLAIM_STATES = ("open", "replacement", "refund", "done", "rejected")


@settings.changes
def save_claim(p: dict) -> dict:
    """A complaint about an order: a defective spool, a wrong or missing item, a damaged parcel. New without an id,
    else changed. {id?, order, items: [{id, name, qty}], reason, ticket, status, refund, note}. Closed (not open, not
    waiting for a replacement) it gets the day it was closed."""
    st = settings.load()
    orders = {o.get("id"): o for o in st.get("orders") or [] if isinstance(o, dict)}
    claims = [c for c in st.get("claims") or [] if isinstance(c, dict)]
    old = next((c for c in claims if c.get("id") == p.get("id")), None) if p.get("id") else None
    if p.get("id") and not old:
        raise ValueError("Complaint not found")
    oid = old["order"] if old else str(p.get("order") or "")
    o = orders.get(oid)
    if not o:
        raise ValueError("Order not found")
    have = {str(i.get("id")): i for i in o.get("items") or []}
    if not have or o.get("goods_lines"):        # what is no filament: its lines ("g0", "g1" …), as the order view lists them
        gl = o.get("goods_lines") if isinstance(o.get("goods_lines"), list) else order_goods(o)
        have.update({f"g{n}": {"id": f"g{n}", "name": g.get("name"), "qty": g.get("qty") or 1} for n, g in enumerate(gl)})
    for i in (old or {}).get("items") or []:    # a line not on the order any more: the complaint keeps it
        have.setdefault(str(i.get("id")), i)
    rows, items = list(o.get("items") or []), []
    for it in p.get("items") or []:
        i = have.get(str(it.get("id")))
        n = it.get("n")                         # the same color twice (a spool and a refill): which of the lines
        n = n if isinstance(n, int) and 0 <= n < len(rows) and str(rows[n].get("id")) == str(it.get("id")) else None
        i = rows[n] if n is not None else i
        try:
            q = max(1, min(int(it.get("qty") or 1), int(i.get("qty") or 1))) if i else 0
        except (TypeError, ValueError):
            q = 1
        if i:
            items.append({"id": i.get("id"), "name": i.get("name"), "qty": q, **({"n": n} if n is not None else {})})
    what = " ".join(str(p.get("what") or "").split())[:120]
    if not items and not what:
        raise ValueError("Choose what the complaint is about")
    reason = p.get("reason") if p.get("reason") in CLAIM_REASONS else "other"
    status = p.get("status") if p.get("status") in CLAIM_STATES else "open"
    refund = _num(p.get("refund") or 0, 0, 100000, "amount") if status == "refund" else 0
    today = datetime.now().strftime("%Y-%m-%d")
    closed = status not in ("open", "replacement")
    c = {"id": old["id"] if old else "c" + datetime.now().strftime("%Y%m%d%H%M%S%f")[:17], "order": oid, "items": items,
         **({"what": what} if what else {}), "reason": reason, "status": status,
         "ticket": " ".join(str(p.get("ticket") or "").split())[:60], "note": str(p.get("note") or "").strip()[:1000],
         "opened": (old or {}).get("opened") or today, **({"refund": round(refund, 2)} if refund else {}),
         **({"closed": (old or {}).get("closed") or today} if closed else {})}
    settings.save({"claims": [c if x is old else x for x in claims] if old else claims + [c]})
    return c


@settings.changes
def delete_claim(cid: str) -> None:
    st = settings.load()
    claims = [c for c in st.get("claims") or [] if isinstance(c, dict)]
    if not any(c.get("id") == cid for c in claims):
        raise ValueError("Complaint not found")
    settings.save({"claims": [c for c in claims if c.get("id") != cid]})


def budget_month(st: Optional[dict] = None, month: str = "") -> dict:
    """What this month's orders and purchases cost (by their day) against the monthly budget: {month, spent, budget}."""
    st = st or settings.load()
    month = month or datetime.now().strftime("%Y-%m")
    spent = sum(float(o.get("total") or 0) for o in st.get("orders") or [] if isinstance(o, dict) and str(o.get("date") or "")[:7] == month)
    return {"month": month, "spent": round(spent, 2), "budget": float(st.get("budget") or 0)}


def money_txt(v: float, st: Optional[dict] = None) -> str:
    """An amount as the app shows it (for notices): 12,50 € or 12.50 $."""
    st = st or settings.load()
    cur = st.get("currency") or "€"
    dec = st.get("decimal") if st.get("decimal") in (",", ".") else ("." if (st.get("lang") or "en") == "en" else ",")
    n = f"{v:,.2f}".replace(",", "\x00").replace(".", dec).replace("\x00", "." if dec == "," else ",")
    return f"{n} {cur}"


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
        qty = int(_num(g.get("qty") or 1, 1, 999, "amount"))
        t = g.get("total")
        gl.append({"name": name, "qty": qty, "total": round(_num(t, 0, 100000, "amount"), 2) if t not in (None, "") else None})
    return gl


def _claims_follow(st: dict, oid: str, gl: list) -> dict:
    """The lines of an order without filament changed: its complaints are about a line by its place ("g0"), so they move
    to where that line is now. Only renamed: the place stays. Taken out: the complaint keeps its name ("gone…")."""
    o = next((o for o in st.get("orders") or [] if isinstance(o, dict) and o.get("id") == oid), {})
    was, names = goods_of(o), [str(g.get("name") or "") for g in gl]
    claims, changed = [], False
    for c in st.get("claims") or []:
        if isinstance(c, dict) and c.get("order") == oid:
            its = []
            for it in c.get("items") or []:
                if re.fullmatch(r"g\d+", str(it.get("id"))):
                    n, name = int(str(it["id"])[1:]), str(it.get("name") or "")
                    if not (n < len(names) and names[n] == name):
                        moved = [i for i, x in enumerate(names) if x == name and not (i < len(was) and str(was[i].get("name") or "") == name)]
                        n = moved[0] if moved else n if len(was) == len(names) and n < len(names) and names[n] not in {x.get("name") for x in was} \
                            else names.index(name) if name in names else None
                    it = {**it, "id": f"g{n}", "name": names[n]} if n is not None else {**it, "id": "gone-" + str(it["id"])}
                its.append(it)
            if its != (c.get("items") or []):
                c, changed = {**c, "items": its}, True
        claims.append(c)
    return {"claims": claims} if changed else {}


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
    sups, sorders = _sup_all(settings.load())
    sup = next((x for x in sups if x.get("id") == supplier and supplier != BAMBU_SUP), None) if supplier else None
    if supplier and not sup:
        raise ValueError("Supplier not found")
    shop = sup["name"] if sup else " ".join(str(shop or "").split())[:60]
    if not shop:
        raise ValueError("Enter the shop")
    if _sup_key(shop) == _sup_key("Bambu Lab"):
        raise ValueError("For Bambu Lab, record the order with “Record an order”.")
    sup = sup or next((x for x in sups if _sup_key(x.get("name")) == _sup_key(shop) and x.get("id") != BAMBU_SUP), None)
    if not sup:
        sup = {"id": "l" + datetime.now().strftime("%Y%m%d%H%M%S%f")[:17], "name": shop, "url": "", "carrier": "", "note": "", "shipping": None, "hidden": False}
        sups = sups + [sup]
    if not _is_day(day):
        raise ValueError("Enter the day of the purchase")
    if day > datetime.now().strftime("%Y-%m-%d"):
        raise ValueError("The day lies in the future")
    ship = _num(shipping, 0, 1000, "shipping")
    gl = _clean_goods(goods_lines) if goods_lines is not None else []
    if goods_lines is not None:
        goods, name = round(sum(g["total"] or 0 for g in gl), 2), _goods_name(gl)
    goods = round(_num(goods, 0, 100000, "amount"), 2)
    name = " ".join(str(name or "").split())[:200]
    rows, seen, spoken = [], set(), _spoken_for(conn, settings.load())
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
            gone = min(gone, max(0, int(_num(ln["missing"], 0, 999, "amount"))))                    # left out by hand
        if not ids and not gone:
            continue
        conn.executemany("UPDATE spools SET order_id = NULL WHERE id = ? AND order_id = ?", [(x, g) for x in ids for g in _gone_orders(conn, settings.load())])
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
        r["paid"] = _paid(r["total"] / r["qty"], subtotal, ship)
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
        settings.save({"orders": [order if isinstance(o, dict) and o.get("id") == oid else o for o in base], "suppliers": sups, **_claims_follow(st, oid, gl)})
    else:
        settings.save({"orders": base + [order], "suppliers": sups})
    return order


# suppliers: the shops bought from (page Shopping). Bambu Lab is always there; the others are written once and
# then chosen for a purchase from another shop. A purchase keeps the shop's name too, so exports stay as they were.
BAMBU_SUP = "bambu"


def _sup_key(name) -> str:
    return " ".join(str(name or "").split()).casefold()


def _sup_all(st: dict) -> tuple:
    """(suppliers, orders or None): the first time, every shop typed for a purchase from another shop becomes a supplier
    and its purchases point to it (the orders come back changed then, to be saved with the suppliers)."""
    if isinstance(st.get("suppliers"), list):
        return [x for x in st["suppliers"] if isinstance(x, dict)], None
    sups, by, orders = [], {}, []
    for o in st.get("orders") or []:
        if isinstance(o, dict) and o.get("kind") == "shop" and _sup_key(o.get("shop")):
            k = _sup_key(o["shop"])
            if k not in by:
                # the id comes from the name: the same every time until the list is saved (the page passes it back)
                by[k] = {"id": "l" + hashlib.sha1(k.encode()).hexdigest()[:12], "name": " ".join(str(o["shop"]).split())[:60]}
                sups.append(by[k])
            o = {**o, "supplier": by[k]["id"]}
        orders.append(o)
    return sups, orders


def _sup_orders(st: dict, s: dict) -> list:
    """The purchases of a supplier (Bambu Lab: every order that is not from another shop)."""
    out = []
    for o in st.get("orders") or []:
        if not isinstance(o, dict):
            continue
        if s["id"] == BAMBU_SUP:
            if o.get("kind") != "shop":
                out.append(o)
        elif o.get("kind") == "shop" and (o.get("supplier") == s["id"] or (not o.get("supplier") and _sup_key(o.get("shop")) == _sup_key(s["name"]))):
            out.append(o)
    return sorted(out, key=lambda o: str(o.get("date") or ""), reverse=True)


def suppliers_view() -> list:
    """Every supplier with its purchases: how many, the sum this year, the last one, open complaints."""
    st = settings.load()
    sups, _ = _sup_all(st)
    bam = next((x for x in sups if x.get("id") == BAMBU_SUP), {})
    year = datetime.now().strftime("%Y")
    claims = [c for c in st.get("claims") or [] if isinstance(c, dict) and c.get("status") in ("open", "replacement")]
    out = []
    for s in [{**bam, "id": BAMBU_SUP, "name": "Bambu Lab", "url": bam.get("url") or f"https://{st.get('store') if st.get('store') in settings.STORES else 'eu'}.store.bambulab.com", "fixed": True}] + \
             [x for x in sups if x.get("id") != BAMBU_SUP]:
        os_ = _sup_orders(st, s)
        ids = {o["id"] for o in os_}
        out.append({**s, "count": len(os_), "year": round(sum(float(o.get("total") or 0) for o in os_ if str(o.get("date") or "").startswith(year)), 2),
                    "last": str(os_[0].get("date") or "")[:10] if os_ else "", "claims": sum(1 for c in claims if c.get("order") in ids),
                    "orders": [{"id": o["id"], "date": str(o.get("date") or "")[:10], "total": o.get("total"), "kind": o.get("kind") or "",
                                "what": ", ".join([f"{i.get('qty')}× {i.get('name')}" if int(i.get("qty") or 1) > 1 else str(i.get("name"))
                                                   for i in o.get("items") or []][:6] + ([o["name"]] if o.get("name") else []))[:160]} for o in os_[:60]]})
    return out


@settings.changes
def save_supplier(p: dict) -> dict:
    """A supplier: new without an id, else changed. {id?, name, url, carrier, shipping, note, hidden}. Bambu Lab keeps
    its name; renaming another one renames its purchases too."""
    st = settings.load()
    sups, orders = _sup_all(st)
    sid = str(p.get("id") or "")
    old = next((x for x in sups if x.get("id") == sid), None) if sid else None
    if sid and not old and sid != BAMBU_SUP:
        raise ValueError("Supplier not found")
    name = "Bambu Lab" if sid == BAMBU_SUP else " ".join(str(p.get("name") or "").split())[:60]
    if not name:
        raise ValueError("Enter the shop")
    if sid != BAMBU_SUP and (_sup_key(name) == _sup_key("Bambu Lab") or any(_sup_key(x.get("name")) == _sup_key(name) for x in sups if x is not old)):
        raise ValueError("This supplier exists already")
    url = str(p.get("url") or "").strip()[:200]
    if url and (re.match(r"(?!https?://)[a-z][a-z0-9+.-]*:(?!\d)", url, re.I) or url.split("?")[0].count("://") > 1):
        raise ValueError("Enter a valid web address")       # a typo in the start ("hhttps://")
    if url and not re.match(r"https?://", url, re.I):
        url = "https://" + url
    if url and not re.fullmatch(r"https?://[^\s/$.?#:@][^\s]*", url, re.I):
        raise ValueError("Enter a valid web address")
    ship = p.get("shipping")
    c = {**(old or {}), "id": sid or "l" + datetime.now().strftime("%Y%m%d%H%M%S%f")[:17], "name": name, "url": url,
         "carrier": p.get("carrier") if p.get("carrier") in CARRIERS else "", "note": str(p.get("note") or "").strip()[:500],
         "shipping": round(_num(ship, 0, 1000, "shipping"), 2) if ship not in (None, "") else None}
    if sid != BAMBU_SUP:
        c["hidden"] = bool(p.get("hidden"))
    if old and old.get("name") != name:         # its purchases carry the new name (exports, lists)
        orders = [{**o, "shop": name} if isinstance(o, dict) and o.get("kind") == "shop" and o.get("supplier") == sid else o
                  for o in (orders if orders is not None else st.get("orders") or [])]
    sups = [c if x is old else x for x in sups] if old else sups + [c]
    settings.save({"suppliers": sups, **({"orders": orders} if orders is not None else {})})
    return c


@settings.changes
def delete_supplier(sid: str) -> None:
    """Delete a supplier without purchases (one with purchases is hidden instead, the page offers that)."""
    st = settings.load()
    sups, orders = _sup_all(st)
    s = next((x for x in sups if x.get("id") == sid), None)
    if not s or sid == BAMBU_SUP:
        raise ValueError("Supplier not found")
    if _sup_orders({**st, "orders": orders if orders is not None else st.get("orders")}, s):
        raise ValueError("This supplier has purchases. Hide it instead.")
    settings.save({"suppliers": [x for x in sups if x is not s], **({"orders": orders} if orders is not None else {})})


@settings.changes
def record_other(name: str, day: str = "", amount=0, shipping=0, credits_used=0, credits_earned=0, arrived: str = "") -> dict:
    """#171: credits of an order without filament (nozzles, plates …), added by hand (the form only asks for the credits).
    arrived (YYYY-MM-DD, empty = still on the way) starts the 14 days until the earned credits are booked."""
    name = " ".join(str(name or "").split())[:80]
    amt, ship = _num(amount, 0, 100000, "amount"), _num(shipping, 0, 1000, "shipping")
    used, earned = int(_num(credits_used, 0, 10 ** 7, "credits")), int(_num(credits_earned, 0, 10 ** 7, "credits"))
    if not used and not earned:
        raise ValueError("Please enter the credits")
    valid = lambda d: bool(re.fullmatch(r"\d{4}-\d{2}-\d{2}", str(d or "")))
    day = day if valid(day) else datetime.now().strftime("%Y-%m-%d")
    if valid(arrived) and arrived < day:
        raise ValueError("That day is before the order date")
    if max(day, arrived if valid(arrived) else "") > datetime.now().strftime("%Y-%m-%d"):
        raise ValueError("The date is in the future")
    st = settings.load()
    taken = {str(x.get("id")) for x in st.get("orders") or [] if isinstance(x, dict)}
    oid, n = "x" + datetime.now().strftime("%Y%m%d%H%M%S"), 1
    while oid in taken:                     # two in the same second
        oid, n = "x" + datetime.now().strftime("%Y%m%d%H%M%S") + str(n), n + 1
    balance = int(st.get("credits") or 0)
    o = {"id": oid, "kind": "other", "name": name, "date": day,
         "shipping": round(ship, 2), "credits_used": used, "credits_taken": min(balance, used), "credits_earned": earned, "credits_booked": earned == 0,
         "subtotal": round(amt, 2), "total": _due(amt, ship - used / CREDITS_PER_UNIT), "items": []}
    if valid(arrived) and earned:
        o["credits_due"] = (date.fromisoformat(arrived) + timedelta(days=CREDITS_DELAY_DAYS)).isoformat()
    settings.save({"orders": (st.get("orders") or []) + [o], "credits": balance - o["credits_taken"]})
    book_credits()
    return o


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
    due = got + timedelta(days=CREDITS_DELAY_DAYS)
    o, credits = {**orders[k], "credits_due": due.isoformat(), "arrived": got.isoformat()}, int(st.get("credits") or 0)
    if _booked(o) and int(o.get("credits_earned") or 0) > 0 and not _added(orders[k]):
        o = {**orders[k], "arrived": got.isoformat(), "credits_added": 0}       # an old invoice, or issued says the history: in the balance before
    elif _booked(o) and due > today and int(o.get("credits_earned") or 0) > 0:
        credits = max(0, credits - _added(orders[k]))
        o["credits_booked"] = False
        o.pop("credits_added", None)
    orders[k] = o
    settings.save({"orders": orders, "credits": credits})
    book_credits()


def _spoken_for(conn: sqlite3.Connection, st: dict) -> set:
    """The spools that came with a recorded Bambu Lab order though they do not say so (older versions): they have the
    price paid there. They cannot be part of a purchase from another shop; any other spool without an order can."""
    out, every = set(), _all_order_spools(conn, st)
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


def _order_spools(conn: sqlite3.Connection, st: dict, oid: str) -> dict:
    """The spools that came with a recorded order: {product id: rows}. Known from the spool, else (older versions) the
    first ones of the color since the order day that no earlier order took."""
    return _all_order_spools(conn, st).get(oid) or {}


def _all_order_spools(conn: sqlite3.Connection, st: dict) -> dict:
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
    mine, out, came = _order_spools(conn, st, oid), [], {}
    for it in o.get("items") or []:
        if not str(it.get("id", "")).isdigit():
            continue
        p = conn.execute("SELECT p.*, l.name AS line, l.brand FROM products p JOIN lines l ON l.id = p.line_id WHERE p.id = ?", (int(it["id"]),)).fetchone()
        if p:
            qty, rest = max(1, int(it.get("qty") or 1)), came.setdefault(int(it["id"]), len(mine.get(int(it["id"])) or []))
            came[int(it["id"])] = rest - min(rest, qty)
            out.append({**dict(p), "qty": qty, "total": it.get("total"), "refill": bool(it.get("refill")),
                        **({"free": True} if it.get("free") else {}), "arrived": min(rest, qty)})
    return {"order": {**o, "cred_fixed": _checked(st, o), "cred_late": _late(st, o)}, "lines": out,
            "extra": [{"name": it.get("name"), "qty": it.get("qty"), "total": it.get("total")} for it in o.get("items") or [] if not str(it.get("id", "")).isdigit()]}


def _on_way(conn: sqlite3.Connection, lst: list, oid: str, pid: int, left: int, refill: bool) -> list:
    """The shopping list with left spools of a color still on the way with order oid (0: none any more). A color on the
    list and not ordered yet becomes part of the order."""
    lst = list(lst)
    i = next((n for n, e in enumerate(lst) if _match(e, pid, oid)), None)
    if left <= 0:
        return [e for n, e in enumerate(lst) if n != i]
    if i is None:
        i = next((n for n, e in enumerate(lst) if _open(e) and e["id"] == pid), None)
        if i is not None:
            lst[i] = {**{a: b for a, b in lst[i].items() if a not in ("price", "cart")}, "state": "ordered", "order": oid}
        else:
            lst.append({"id": pid, "since": datetime.now().strftime("%Y-%m-%d %H:%M:%S"), "state": "ordered", "order": oid})
            i = len(lst) - 1
    d = _split(lst[i])
    lst[i] = {**lst[i], "refill": refill, "qty": 99}
    got = _got(conn, lst)[i]
    lst[i]["qty"] = min(99, left + got)         # the entry counts the spools added since, like the list does
    if d:                                       # spools in a parcel stay there, new ones are not shipped yet
        lst[i] = _with_split(lst[i], _fit_split(d, lst[i]["qty"] - min(got, int(lst[i].get("loose") or 0))))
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
            n = next((n for n, e in enumerate(lst) if _match(e, pid, oid)), None)
            before = max(0, int(lst[n].get("qty") or 1) - _got(conn, lst)[n]) if n is not None else 0
            if n is not None and not x["grew"]:
                x["refill"] = bool(lst[n].get("refill"))
            left = min(left, max(0, before + x["qty"] - sum(max(1, int(it.get("qty") or 1)) for it in was)))
        lst = _on_way(conn, lst, oid, pid, left, x["refill"])
    for k, its in old.items():
        if not k.isdigit():
            items.extend(its)                   # not a color of the catalog: stays as it is
            continue
        if int(k) in sums:
            continue
        it = its[0]
        if mine.get(int(k)):
            raise ValueError(f"Spools of this color have arrived already: {it.get('name') or k}")
        lst = _on_way(conn, lst, oid, int(k), 0, False)
        if not any(_open(e) and e["id"] == int(k) for e in lst):      # not bought after all: back on the shopping list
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
    mine = _order_spools(conn, st, oid)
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
        o["shipping"] = round(_num(shipping, 0, 1000, "shipping"), 2)
    was_gift = float(old.get("gift") or 0)
    if gift is not None:
        o["gift"] = round(_num(gift, 0, 100000, "store credit"), 2)
        if not o["gift"]:
            o.pop("gift")
    was_used, was_earned = int(old.get("credits_used") or 0), int(old.get("credits_earned") or 0)
    used = was_used if credits_used is None else int(_num(credits_used, 0, 10 ** 7, "credits"))
    earned = was_earned if credits_earned is None else int(_num(credits_earned, 0, 10 ** 7, "credits"))
    if other and not used and not earned and not (old.get("shop_no") or old.get("imported")):
        raise ValueError("Please enter the credits")
    # BES-3: give back only what the order took, and take no more than there is
    have = int(st.get("credits") or 0) + _taken(old)
    o.update(credits_used=used, credits_earned=earned, credits_taken=_taken(old) if used == was_used or old.get("imported") else min(have, used))     # an imported one never took any
    if earned != was_earned:
        o.pop("credits_estimated", None)        # typed in by hand
    n = kept = 0
    lst = relisted if relisted is not None else st.get("shop_list") or []
    if other:
        o["total"] = _due(float(o.get("subtotal") or 0), float(o.get("shipping") or 0) - _off(o))
    else:
        if totals is not None:
            if len(totals) != len(o["items"]):
                raise ValueError("The order has changed in the meantime")
            for it, t in zip(o["items"], totals):
                it["total"] = brands._price(t) if t not in (None, "") else None
                it["price"] = round(it["total"] / max(1, int(it.get("qty") or 1)), 2) if it["total"] is not None else None
        o["subtotal"] = sub = round(sum(float(it["total"]) for it in o["items"] if it.get("total") is not None), 2)
        extra = float(o.get("shipping") or 0) - _off(o)
        o["total"] = _due(sub, extra)
        if totals is not None or shipping is not None or used != was_used or abs(float(o.get("gift") or 0) - was_gift) > 0.005:
            done: set = set()
            for it in o["items"]:
                before = it.get("paid")
                it["paid"] = _paid(float(it["total"]) / max(1, int(it.get("qty") or 1)), sub, extra) if it.get("total") is not None else None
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
                       if _match(e, pid, oid) and not (twin and bool(e.get("refill")) != bool(it.get("refill"))) else e for e in lst]
    credits = have - o["credits_taken"]
    if _added(old):
        credits += earned - was_earned          # in the balance already: only the difference
        o["credits_added"] = max(0, _added(old) + earned - was_earned)
    if _checked(st, old):                       # compared with Bambu Lab since: that balance stays, so does the redeemed sum
        credits = int(st.get("credits") or 0) + (earned - was_earned if _late(st, old) else 0)
        if _late(st, old):
            o["credits_added"] = max(0, _added(old) + earned - was_earned)
        o["credits_taken"] = used if not old.get("imported") else _taken(old)
        if used != was_used:
            st["credits_used_before"] = max(0, int(st.get("credits_used_before") or 0) - (used - was_used))
    elif earned and not was_earned:             # earned credits added later: they come 14 days after the delivery as usual
        o["credits_booked"] = False
        if not other and not any(not _open(e) and e.get("order") == oid for e in lst):
            got = _received(conn, old) or date.fromisoformat(str(o["date"])[:10])
            o["credits_due"] = (got + timedelta(days=CREDITS_DELAY_DAYS)).isoformat()
            if old.get("imported") and o["credits_due"] <= datetime.now().date().isoformat():     # a past order: the balance had them long ago
                o.update(credits_booked=True, credits_added=0)
    if not earned:
        o["credits_booked"] = True
        o.pop("credits_due", None)
    orders[k] = o
    settings.save({"orders": orders, "shop_list": lst, "credits": max(0, credits), **(_claims_follow(st, oid, o["goods_lines"]) if goods is not None and other else {}),
                   **({"credits_used_before": st["credits_used_before"]} if "credits_used_before" in st else {})})
    book_credits()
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
    for e, g in zip(lst, _got(conn, lst)):
        if _open(e) or (e.get("order") or "") != oid:
            out.append(e)
            continue
        left = int(e.get("qty") or 1) - g
        if left > 0:
            n += left
            back.append((e, left))
    for e, left in back if keep else []:
        j = next((i for i, x in enumerate(out) if _match(x, e["id"], None)), None)
        if j is not None:                       # the color is noted again already: one entry with both counts
            out[j] = {**out[j], "qty": min(99, int(out[j].get("qty") or 1) + left)}
        else:
            out.append({"id": e["id"], "since": datetime.now().strftime("%Y-%m-%d %H:%M:%S"), "qty": left,
                        **({"refill": True} if e.get("refill") else {})})
    if o.get("kind") == "shop":                 # another shop: its spools can go to a purchase again
        conn.execute("UPDATE spools SET order_id = NULL WHERE order_id = ?", (oid,))
    # its spools must not count for another order of the same color now
    for rows in ([] if o.get("kind") == "shop" else _order_spools(conn, st, oid).values()):
        conn.executemany("UPDATE spools SET order_id = ? WHERE id = ? AND order_id IS NULL", [(oid, r["id"]) for r in rows])
    settings.save({"orders": [x for x in st.get("orders") or [] if x is not o], "shop_list": out, **_give_back(st, o),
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
        cur = next((p for p in noted(conn, settings.load()) if p["id"] == pid and p["state"] != "ordered"), None)
        toggle_noted(conn, pid, True, min(99, (cur["qty"] if cur else 0) + qty))
        set_entry(pid, None, bool(it.get("refill")))
        n += qty
    return n


def spending(conn: sqlite3.Connection, frm: str = "", to: str = "") -> dict:
    """#77: what the spools cost: per month (by the day received), per line with the price per kg, and what the
    Bambu Lab credits saved. Uses the price paid per spool (entered per delivery, or filled in from an order).
    #86: frm/to (YYYY-MM-DD) limit it to a time range; without them the last 12 months (STA-5: calendar months,
    like the bars of the statistics, not the last 12 months that had spools)."""
    from .stats import period, _day, _months, _month_span
    custom = bool(_day(frm) or _day(to))
    frm, to = period(frm, to)
    lo, hi = frm or ("0000-00-00" if custom else _months()[0] + "-01"), to
    day = "COALESCE(s.received_at, substr(s.created_at, 1, 10))"
    months = [dict(r) for r in conn.execute(
        f"SELECT substr({day}, 1, 7) AS month, COUNT(*) AS spools, ROUND(SUM(s.price), 2) AS total FROM spools s "
        f"WHERE s.price IS NOT NULL AND {day} >= ? AND {day} <= ? GROUP BY month ORDER BY month DESC LIMIT ?",
        (lo, hi, 120))]
    # STA-5: months without a spool show as empty bars, as in the statistics: from the start of the range, but not
    # before PixxelSpool was used (first print recorded or spool received), to its end
    have = {m["month"]: m for m in months}
    used = [str(r[0])[:7] for r in conn.execute("SELECT MIN(ts) FROM prints UNION ALL SELECT MIN(received_at) FROM spools") if r[0]]
    first = max(lo[:7], min(used + list(have))) if used or have else ""
    if first:
        y, mo = int(hi[:4]), int(hi[5:7]) - 119          # at most the last 120 months
        first = max(first, f"{y + (mo - 1) // 12:04d}-{(mo - 1) % 12 + 1:02d}")
        months = [have.get(m) or {"month": m, "spools": 0, "total": 0} for m in reversed(_month_span(first, hi[:7]))]
    lines = []
    for r in conn.execute(
            "SELECT l.name AS line, SUM(COALESCE(s.weight_g, l.net_g, 1000)) AS grams, COUNT(*) AS spools, ROUND(SUM(s.price), 2) AS total, "
            "SUM(CASE WHEN s.bought_refill = 1 THEN 1 ELSE 0 END) AS refills "
            "FROM spools s JOIN products p ON p.id = s.product_id JOIN lines l ON l.id = p.line_id "
            f"WHERE s.price IS NOT NULL AND {day} >= ? AND {day} <= ? GROUP BY l.id ORDER BY total DESC", (lo, hi)):
        d = dict(r)
        d["per_kg"] = round(d["total"] * 1000 / (d.pop("grams") or 1000), 2)
        lines.append(d)
    unpriced = conn.execute("SELECT COUNT(*) FROM spools WHERE price IS NULL").fetchone()[0]
    orders = [o for o in settings.load().get("orders") or [] if lo <= str(o.get("date") or "") <= hi]
    other = [o for o in orders if o.get("kind") == "other"]
    return {"months": list(reversed(months)), "lines": lines, "unpriced": unpriced,
            "total": round(sum(m["total"] or 0 for m in months), 2),
            "credits_used": sum(int(o.get("credits_used") or 0) for o in orders),
            "credits_earned": sum(int(o.get("credits_earned") or 0) for o in orders),
            "shipping": round(sum(float(o.get("shipping") or 0) for o in orders), 2), "orders": len(orders),
            "other": round(sum(float(o.get("subtotal") or 0) for o in other) + sum(float(o.get("goods") or 0) for o in orders if o.get("kind") == "shop"), 2),
            "other_n": len(other) + sum(1 for o in orders if o.get("kind") == "shop" and o.get("goods"))}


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
    got = dict(zip(range(len(lst)), _got(conn, lst))) if conn is not None else {}
    out = []
    for i, e in enumerate(lst):
        if e.get("state") == "ordered" and (e.get("order") or "") == order:
            d, qty = _split(e), int(e.get("qty") or 1)
            away = dict(_parcel_parts(e, got.get(i, 0), pmap))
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
            e = _with_split({k: v for k, v in e.items() if k != "loose"}, d)
            if n and _split(e):
                e["loose"] = n
        out.append(e)
    used = {k for e in out for k in _split(e)}
    if want and not parcel and pid not in used:         # tapped twice, or recorded on another device a moment ago
        raise ValueError("This is in another parcel already")
    running = {e.get("order") or "" for e in out if e.get("state") == "ordered"}
    used |= {x["id"] for x in parcels if x.get("order") in running}     # arrived parcels stay while their order runs
    if not want:                                # removed by hand
        used -= {pid} - {k for e in out for k in _split(e)}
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
    settings.save({"shop_list": sorted(lst, key=lambda e: pos.get(e["id"], len(pos)) if _open(e) else len(pos))})


def next_order(conn: sqlite3.Connection, product_id: int, order: Optional[str] = None) -> Optional[dict]:
    """The oldest open order (or just this one) a spool of this color is still missing from: {"order", "price", "refill"}, or None."""
    lst = settings.load().get("shop_list") or []
    miss = [e for e, g in zip(lst, _got(conn, lst)) if e["id"] == product_id and not _open(e) and g < int(e.get("qty") or 1)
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


REACH_DAYS = 60


def consumption(conn: sqlite3.Connection) -> dict:
    """Usage from the recorded prints (per spool and month). The remaining-percent history is not used: weighing and
    corrections would count as printed filament."""
    months: dict = {}
    per_product: dict = {}
    per60: dict = {}        # grams per color in the last REACH_DAYS days, for "lasts about …"
    since30 = (datetime.now() - timedelta(days=30)).strftime("%Y-%m-%d")
    since60 = (datetime.now() - timedelta(days=REACH_DAYS)).strftime("%Y-%m-%d")
    for r in conn.execute("SELECT ts, grams, detail FROM prints ORDER BY ts"):
        months[r["ts"][:7]] = months.get(r["ts"][:7], 0) + (r["grams"] or 0)
        if r["ts"][:10] < since60:
            continue
        try:
            detail = json.loads(r["detail"] or "[]")
        except ValueError:
            continue
        for d in detail:
            sp = conn.execute("SELECT product_id FROM spools WHERE id = ?", (d.get("spool_id"),)).fetchone() if d.get("spool_id") \
                else {"product_id": d["product_id"]} if d.get("product_id") else None      # a deleted spool: its color (STA-2)
            if sp:
                per60[sp["product_id"]] = per60.get(sp["product_id"], 0) + (d.get("grams") or 0)
                if r["ts"][:10] >= since30:
                    per_product[sp["product_id"]] = per_product.get(sp["product_id"], 0) + (d.get("grams") or 0)
    top = []
    for pid, g in sorted(per_product.items(), key=lambda x: -x[1])[:10]:
        p = conn.execute("SELECT p.*, l.name AS line FROM products p JOIN lines l ON l.id = p.line_id WHERE p.id = ?",
                         (pid,)).fetchone()
        if p:
            top.append({**dict(p), "grams": round(g)})
    first = conn.execute("SELECT MIN(ts) FROM prints").fetchone()[0]
    # usage per day: over the last REACH_DAYS days, or since the first print (at least two weeks, so one big
    # print on day one does not make a spool "last 2 days")
    days = REACH_DAYS
    if first:
        try:
            days = max(14, min(REACH_DAYS, (datetime.now() - datetime.fromisoformat(str(first)[:19])).days or 0))
        except ValueError:
            pass
    rate = {str(pid): round(g / days, 2) for pid, g in per60.items() if g > 0}
    # STA-3: all prints of the last 30 days (top30 has only those with a spool), the same number as in the statistics
    grams30 = conn.execute("SELECT COALESCE(SUM(grams), 0) FROM prints WHERE ts >= datetime('now', 'localtime', '-30 days')").fetchone()[0] or 0
    return {"months": [{"month": m, "grams": round(g)} for m, g in sorted(months.items())][-12:],
            "top30": top, "grams30": round(grams30), "since": first, "rate": rate, "rate_days": days}


def all_insights(conn: sqlite3.Connection) -> dict:
    st = settings.load()
    shop, mine = shopping(conn, st), noted(conn, st)
    if book_credits():                      # #170: after noted(): arrived orders have left the list by now
        st = settings.load()
    # a color you put on the list yourself shows up there only, not a second time under low / used up / missing;
    # taken off the list again, it is back in its old place
    ids = {p["id"] for p in mine}
    # #56: below the minimum stays visible until the noted spools cover the gap ("need" = still missing after the
    # noted ones); the button there puts exactly that number on the list
    qty = {}
    for p in mine:                          # #69: a color can be on the list more than once (ordered and noted again)
        qty[p["id"]] = qty.get(p["id"], 0) + int(p.get("qty") or 0)
    below = []
    for p in shop["below_min"]:
        need = p["want"] - p["have"] - qty.get(p["id"], 0)
        if need > 0:
            below.append({**p, "noted": qty.get(p["id"], 0), "need": need})
    shop = {"below_min": below,
            "low": [s for s in shop["low"] if s["product_id"] not in ids],
            "used_up": [p for p in shop["used_up"] if p["id"] not in ids]}
    # #63: loose refills in storage (each needs an empty spool), for the spool balance at the top of the list
    refills = conn.execute("SELECT COUNT(*) FROM spools WHERE is_refill = 1 AND status = 'stored'").fetchone()[0]
    from .logic import line_info
    bulk_lines = sorted(k for k, v in (line_info().get("lines") or {}).items() if v.get("bulk"))   # lines with the shop's volume discount
    return {"shopping": {**shop, "noted": mine, "arrived": arrived(conn, st, mine), "refills_stored": refills, "bulk_lines": bulk_lines,
                         "goods_orders": running_goods(st)}, "drying": drying(conn, st), "containers": containers(conn, st), "usage": consumption(conn)}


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
        return round(ship, 2), int(round(credit * CREDITS_PER_UNIT)), factor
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
    return round(net, 2), int(round(credit * share * CREDITS_PER_UNIT)), factor


def _inv_items(conn: sqlite3.Connection, inv: dict) -> dict:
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
        off = round(float(inv["total"]) - ship + used / CREDITS_PER_UNIT - sum(it["total"] for it in goods_), 2)
    if off and abs(off) < 0.1:                  # only filament: cents lost by rounding each line go on the biggest one
        big = max(goods_, key=lambda it: it["total"])
        big["total"] = round(big["total"] + off, 2)
    return {"items": list(items.values()), "other": other, "unknown": unknown, "shipping": ship, "credits_used": used}


def _inv_meta(inv: dict) -> dict:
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
    return {"subtotal": sub, "shipping": ship, "credits_used": max(0, int(round((sub + ship - total) * CREDITS_PER_UNIT))), "total": total}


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


def _other_part(orders: list, inv: dict, got: dict) -> Optional[dict]:
    """The rest of an invoice with filament and other things (a printer, a plate …): it becomes an order without filament
    of its own (or goes to one of about the same day added by hand in earlier versions), so the spending is complete.
    {name, subtotal, shipping, credits_used, total, order (that one or None)}; None when there is nothing else on it."""
    if not got["other"] or inv.get("total") is None:
        return None
    goods = sum(float(ln.get("total") or 0) for ln in inv.get("lines") or [])
    mine = sum(float(x.get("total") or 0) for x in got["other"])
    used_f = int(got["credits_used"])
    filament = sum(it["total"] for it in got["items"]) + sum(float(u.get("total") or 0) for u in got["unknown"])
    total = round(float(inv["total"]) - filament - got["shipping"] + used_f / CREDITS_PER_UNIT, 2)
    used = max(0, int(round(float(inv.get("credit") or 0) * CREDITS_PER_UNIT)) - used_f)
    sub = round(mine - float(inv.get("discount") or 0) * (mine / goods if goods > 0 else 0), 2)
    ship = round(min(float(inv.get("shipping") or 0), max(0.0, total - sub + used / CREDITS_PER_UNIT)), 2)
    sub = round(total - ship + used / CREDITS_PER_UNIT, 2)      # what is left, so both orders add up to the invoice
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
    return round(filament + got["shipping"] - int(got["credits_used"]) / CREDITS_PER_UNIT, 2)


def _part_apply(conn: sqlite3.Connection, inv: dict, part: Optional[dict], meta: dict, fresh: bool = False) -> Optional[str]:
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
        edit_order(conn, part["order"], None, None, part["shipping"], part["credits_used"])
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
            lines = _goods_lines(_inv_items(conn, inv)["other"])
            if lines:
                with settings._lock:
                    now = settings.load()
                    settings.save({"orders": [{**x, "goods_lines": lines} if isinstance(x, dict) and x.get("id") == oid else x
                                              for x in now.get("orders") or []]})
                return lines
    return [{**g, "total": None} for g in order_goods(o)]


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
    got = _inv_items(conn, inv)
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
        res["part"], res["rest_done"] = _other_part(orders, inv, got), _rest_done(orders, inv, got)
        # store credit typed in for the order: the invoice may have taken it off already (as a discount or credit), then it
        # is not taken off twice. A total that fits the order as it was recorded says so, else a discount of that size
        fil, gift, was = _filament_total(inv, got), float(target.get("gift") or 0), float(target.get("total") or 0)
        if gift and fil is not None:
            all_ = fil + sum(float(ln["old"] or 0) for ln in lines if ln["new"] is None)       # colors not on it keep their price
            off = float(inv.get("discount") or 0) + max(0.0, float(inv.get("credit") or 0) - int(target.get("credits_used") or 0) / CREDITS_PER_UNIT)
            if abs(all_ - was) < 0.05 or (off > gift - 0.05 and abs(all_ - was - gift) >= 0.05):
                gift = 0.0
            fil = round(max(0.0, fil - gift), 2)
        res["filament_total"], res["gift"] = fil, gift
        return res
    taken = set()
    for mine in _all_order_spools(conn, st).values():
        for rows in mine.values():
            taken.update(r["id"] for r in rows)
    gone = _gone_orders(conn, st)
    day = inv.get("date") or "0000-00-00"
    sub = sum(it["total"] for it in got["items"]) + sum(float(u.get("total") or 0) for u in got["unknown"])
    extra = got["shipping"] - got["credits_used"] / CREDITS_PER_UNIT
    for it in got["items"]:
        it["paid"] = _paid(it["total"] / max(1, it["qty"]), sub, extra)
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
    res["part"], res["rest_done"] = _other_part(orders, inv, got), _rest_done(orders, inv, got)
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
        paid = float(o.get("subtotal") or 0) - int(o.get("credits_used") or 0) / CREDITS_PER_UNIT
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
    got = _inv_items(conn, inv)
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
    part = _other_part([o for o in st.get("orders") or [] if isinstance(o, dict)], inv, got)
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
    meta = {**_inv_meta({"pdf": pdf}), "unread": True}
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
        edit_order(conn, plan["order"], None, None, plan["shipping"], plan["credits_used"])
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
             **_earn_guess(plan["total"], plan["shipping"], inv.get("date") or "")}
    if fresh:
        balance = int(st.get("credits") or 0)
        order = {**{k: v for k, v in order.items() if k not in ("imported", "credits_due")}, "credits_taken": min(balance, plan["credits_used"]),
                 "credits_booked": not order["credits_earned"]}
        settings.save({"orders": (st.get("orders") or []) + [order], "credits": balance - order["credits_taken"]})
        return {"order": new, "spools": 0, "kept": 0}
    settings.save({"orders": (st.get("orders") or []) + [order], **_redeemed_now(st, [order])})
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
    mine = _order_spools(conn, {**st, "orders": [{**x, "items": items} if isinstance(x, dict) and x.get("id") == oid else x for x in st["orders"]]}, oid)
    for pid in pids:
        e = next((n for n, x in enumerate(lst) if _match(x, pid, oid)), None)
        before = max(0, int(lst[e].get("qty") or 1) - _got(conn, lst)[e]) if e is not None else 0
        more = 0 if o.get("imported") else count(items, pid) - count(was, pid)      # (a past order has nothing on its way)
        left = max(0, min(count(items, pid) - len(mine.get(pid) or []), before + more))
        refill = next(bool(it.get("refill")) for it in items if str(it.get("id")) == str(pid))
        if e is not None:
            lst = _on_way(conn, lst, oid, pid, left, bool(lst[e].get("refill")))
        else:                                   # the color noted for another time stays as it is
            lst += _on_way(conn, [], oid, pid, left, refill)
    return items, lst


@settings.changes
def invoice_apply(conn: sqlite3.Connection, inv: dict, oid: Optional[str] = None, spools: Optional[list] = None) -> dict:
    """Apply an invoice. To an order (oid, or the one with its shop order number): the prices of its lines, shipping and
    credits, worked out again for its spools as when editing it. Else a new past order: it does not touch the credits
    balance (the shop took and gave them long ago), and the spools listed (ids from the plan) get its price.
    Returns {"order": id, "spools": spools with a new price, "kept": spools that kept theirs}."""
    plan = invoice_plan(conn, inv, oid)
    meta = _inv_meta(inv)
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
        r = edit_order(conn, plan["order"], None, totals, plan["shipping"], plan["credits_used"], None, relist=True, gift=plan.get("gift"))
        st = settings.load()
        free = [bool(ln.get("free")) for ln in plan["lines"]]
        def mark(o):
            items = [({**it, "free": True} if f else {k: v for k, v in it.items() if k != "free"}) for it, f in zip(o.get("items") or [], free)] \
                if len(free) == len(o.get("items") or []) else o.get("items")
            return {**o, "shop_no": inv.get("order_no"), "invoice": meta, "items": items}
        orders = [(mark(o) if isinstance(o, dict) and o.get("id") == plan["order"] else o) for o in st.get("orders") or []]
        settings.save({"orders": orders})
        also = _part_apply(conn, inv, plan.get("part"), meta)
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
    extra = plan["shipping"] - plan["credits_used"] / CREDITS_PER_UNIT
    want = {int(x) for x in spools or [] if str(x).isdigit()}
    changed, gone = 0, _gone_orders(conn, st)
    for it in plan["items"] + alien:            # shared out over every line
        it["paid"] = _paid(it["total"] / max(1, it["qty"]), sub, extra)
    for it in plan["items"]:
        for s in it["spools"]:
            if s["id"] in want:
                conn.executemany("UPDATE spools SET order_id = NULL WHERE id = ? AND order_id = ?", [(s["id"], g) for g in gone])
                changed += conn.execute("UPDATE spools SET order_id = ?, price = ?, price_own = 0 WHERE id = ? AND order_id IS NULL",
                                        (new, it["paid"], s["id"])).rowcount
    order = {"id": new, "date": inv.get("date") or datetime.now().strftime("%Y-%m-%d"), "shop_no": inv.get("order_no"), "invoice": meta,
             "imported": True, "shipping": plan["shipping"], "credits_used": plan["credits_used"], "credits_taken": 0,
             **_earn_guess(round(sub + extra, 2), plan["shipping"], inv.get("date") or ""), "subtotal": sub, "total": round(sub + extra, 2),
             "items": [{"id": it["id"], "name": it["name"], "qty": it["qty"], "total": it["total"],
                        "price": round(it["total"] / max(1, it["qty"]), 2), "paid": it["paid"], "refill": bool(it.get("refill")),
                        **({"free": True} if it.get("free") else {})} for it in plan["items"] + alien]}
    settings.save({"orders": (st.get("orders") or []) + [order], **_redeemed_now(st, [order])})
    also = _part_apply(conn, inv, plan.get("part"), meta)
    return {"order": new, "spools": changed, "kept": 0, "also": also}
