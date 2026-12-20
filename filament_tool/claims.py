"""Complaints about something ordered."""
from __future__ import annotations

import re
from datetime import datetime

from . import orderbook, settings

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
        gl = o.get("goods_lines") if isinstance(o.get("goods_lines"), list) else orderbook.order_goods(o)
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
    refund = orderbook.number(p.get("refund") or 0, 0, 100000, "amount") if status == "refund" else 0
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


def claims_follow(st: dict, oid: str, gl: list) -> dict:
    """The lines of an order without filament changed: its complaints are about a line by its place ("g0"), so they move
    to where that line is now. Only renamed: the place stays. Taken out: the complaint keeps its name ("gone…")."""
    o = next((o for o in st.get("orders") or [] if isinstance(o, dict) and o.get("id") == oid), {})
    was, names = orderbook.goods_of(o), [str(g.get("name") or "") for g in gl]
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
