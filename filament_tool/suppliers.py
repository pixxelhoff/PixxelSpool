"""Shops bought from."""
from __future__ import annotations

import hashlib
import re
from datetime import date, datetime, timedelta

from . import creditbook, orderbook, settings

# suppliers: the shops bought from (page Shopping). Bambu Lab is always there; the others are written once and
# then chosen for a purchase from another shop. A purchase keeps the shop's name too, so exports stay as they were.
BAMBU_SUP = "bambu"


def sup_key(name) -> str:
    return " ".join(str(name or "").split()).casefold()


def sup_all(st: dict) -> tuple:
    """(suppliers, orders or None): the first time, every shop typed for a purchase from another shop becomes a supplier
    and its purchases point to it (the orders come back changed then, to be saved with the suppliers)."""
    if isinstance(st.get("suppliers"), list):
        return [x for x in st["suppliers"] if isinstance(x, dict)], None
    sups, by, orders = [], {}, []
    for o in st.get("orders") or []:
        if isinstance(o, dict) and o.get("kind") == "shop" and sup_key(o.get("shop")):
            k = sup_key(o["shop"])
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
        elif o.get("kind") == "shop" and (o.get("supplier") == s["id"] or (not o.get("supplier") and sup_key(o.get("shop")) == sup_key(s["name"]))):
            out.append(o)
    return sorted(out, key=lambda o: str(o.get("date") or ""), reverse=True)


def suppliers_view() -> list:
    """Every supplier with its purchases: how many, the sum this year, the last one, open complaints."""
    st = settings.load()
    sups, _ = sup_all(st)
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
    sups, orders = sup_all(st)
    sid = str(p.get("id") or "")
    old = next((x for x in sups if x.get("id") == sid), None) if sid else None
    if sid and not old and sid != BAMBU_SUP:
        raise ValueError("Supplier not found")
    name = "Bambu Lab" if sid == BAMBU_SUP else " ".join(str(p.get("name") or "").split())[:60]
    if not name:
        raise ValueError("Enter the shop")
    if sid != BAMBU_SUP and (sup_key(name) == sup_key("Bambu Lab") or any(sup_key(x.get("name")) == sup_key(name) for x in sups if x is not old)):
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
         "carrier": p.get("carrier") if p.get("carrier") in orderbook.CARRIERS else "", "note": str(p.get("note") or "").strip()[:500],
         "shipping": round(orderbook.number(ship, 0, 1000, "shipping"), 2) if ship not in (None, "") else None}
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
    sups, orders = sup_all(st)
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
    amt, ship = orderbook.number(amount, 0, 100000, "amount"), orderbook.number(shipping, 0, 1000, "shipping")
    used, earned = int(orderbook.number(credits_used, 0, 10 ** 7, "credits")), int(orderbook.number(credits_earned, 0, 10 ** 7, "credits"))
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
         "subtotal": round(amt, 2), "total": creditbook.due(amt, ship - used / creditbook.CREDITS_PER_UNIT), "items": []}
    if valid(arrived) and earned:
        o["credits_due"] = (date.fromisoformat(arrived) + timedelta(days=creditbook.CREDITS_DELAY_DAYS)).isoformat()
    settings.save({"orders": (st.get("orders") or []) + [o], "credits": balance - o["credits_taken"]})
    creditbook.book_credits()
    return o
