"""Derived views on the stock: usage, reach, spending against the budget, and all of it together for the start page."""
from __future__ import annotations

import json
import sqlite3
from datetime import datetime, timedelta
from typing import Optional

from . import creditbook, drying, orderbook, settings, shoplist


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
    shop, mine = shoplist.shopping(conn, st), shoplist.noted(conn, st)
    if creditbook.book_credits():                      # #170: after noted(): arrived orders have left the list by now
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
    from .queries import line_info
    bulk_lines = sorted(k for k, v in (line_info().get("lines") or {}).items() if v.get("bulk"))   # lines with the shop's volume discount
    return {"shopping": {**shop, "noted": mine, "arrived": shoplist.arrived(conn, st, mine), "refills_stored": refills, "bulk_lines": bulk_lines,
                         "goods_orders": orderbook.running_goods(st)}, "drying": drying.drying(conn, st), "containers": drying.containers(conn, st), "usage": consumption(conn)}
