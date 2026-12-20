"""Bambu Lab credits: what orders earned and used, when they are issued, the balance from the shop."""
from __future__ import annotations

import itertools
import math
import re
import sqlite3
from datetime import date, datetime, timedelta
from typing import Optional

from . import orderbook, settings, shoplist

CREDITS_GUESS_DAYS = 21     # an imported order older than this: its credits are issued already (delivery + 14 days)
CREDITS_PER_UNIT = 100      # Bambu Lab: 100 credits = 1 € (or 1 unit of the shop currency)


def money_off(o: dict) -> float:
    """What an order took off its total besides discounts: the credits used (as money) and a store credit or gift card
    redeemed ("gift", money: a referral bonus, a gift card). Both lower the price of each spool; only the credits are
    Bambu Lab points and change the credits balance."""
    return int(o.get("credits_used") or 0) / CREDITS_PER_UNIT + float(o.get("gift") or 0)


def due(sub: float, extra: float) -> float:
    """The total of an order: never below zero (credits or a voucher can be worth more than the goods)."""
    return round(max(0.0, float(sub) + float(extra)), 2)


CREDITS_DELAY_DAYS = 14     # #170: Bambu Lab books earned credits 14 days after the order arrived
CREDITS_RECENT_DAYS = 60    # orders older than this have long been credited


def checked(st: dict, o: dict) -> bool:
    """Whether the credits balance was compared with Bambu Lab's page after this order was recorded: the balance typed in
    then is right, so a later change to the order (an invoice added afterwards, a correction) does not move it."""
    at = str(st.get("credits_checked") or "")
    m = re.match(r"[a-z]?(\d{14})", str(o.get("id") or ""))
    rec = m.group(1) if m else str(o.get("date") or "").replace("-", "")[:8] + "235959"
    return bool(at) and rec < at


def _added_since(st: dict, o: dict) -> int:
    """The credits of an order added to the balance after the last comparison with Bambu Lab: the number typed in then
    did not have them yet."""
    return added_credits(o) if str(o.get("credits_booked_at") or "") > str(st.get("credits_checked") or "") else 0


def late(st: dict, o: dict) -> bool:
    """Whether the credits earned with an order were booked after the last comparison with Bambu Lab (also when they were
    set to 0 since): a change to them moves the balance."""
    return booked(o) and str(o.get("credits_booked_at") or "") > str(st.get("credits_checked") or "")


def gone_orders(conn: sqlite3.Connection, st: dict) -> set:
    """Orders that were deleted but still stand at their spools (so they don't count for another order by themselves):
    by hand or with an invoice these spools can go to another order."""
    have = {str(o.get("id")) for o in st.get("orders") or [] if isinstance(o, dict)}
    return {r[0] for r in conn.execute("SELECT DISTINCT order_id FROM spools WHERE order_id IS NOT NULL")} - have


def taken(o: dict) -> int:
    """The credits recording an order really took from the balance (never more than there were). Orders from before
    this was kept: all they used."""
    v = o.get("credits_taken")
    return int(v) if isinstance(v, (int, float)) and not isinstance(v, bool) else int(o.get("credits_used") or 0)


def booked(o: dict) -> bool:
    """Whether the credits earned with an order are in the balance already (orders from before #170: yes)."""
    return o.get("credits_booked", True) is not False


def added_credits(o: dict) -> int:
    """The credits an order really added to the balance. Nothing for what came from an old invoice or the credit history
    as issued already: the balance had them before ("credits_added" says it since 1.3.1, older ones by their due day)."""
    if not booked(o):
        return 0
    v = o.get("credits_added")
    if isinstance(v, (int, float)) and not isinstance(v, bool):
        return int(v)
    return 0 if o.get("imported") and not o.get("credits_due") else int(o.get("credits_earned") or 0)


def _before_check(st: dict, o: dict) -> bool:
    """Whether the order is from before the last comparison with Bambu Lab: its credits are in those numbers."""
    at = str(st.get("credits_checked") or "")
    return bool(at) and str(o.get("date") or "").replace("-", "")[:8] <= at[:8]


def redeemed_now(st: dict, new: list) -> dict:
    """Past orders imported now: the credits they redeemed were counted as "redeemed before" by the last comparison.
    Each remembers what it took off there, so that deleting it gives exactly that back."""
    left = before = int(st.get("credits_used_before") or 0)
    for o in new:
        cut = min(left, int(o.get("credits_used") or 0)) if _before_check(st, o) else 0
        if cut:
            o["redeemed_cut"], left = cut, left - cut
    return {"credits_used_before": left} if left != before else {}


def give_back(st: dict, o: dict) -> dict:
    """The settings patch for the credits when a recorded order goes away: the balance as without it. One recorded before
    the last comparison with Bambu Lab leaves the balance alone, and what it redeemed stays redeemed."""
    used, before = int(o.get("credits_used") or 0), int(st.get("credits_used_before") or 0)
    if checked(st, o):
        late = _added_since(st, o)
        return {"credits_used_before": before + used, **({"credits": max(0, int(st.get("credits") or 0) - late)} if late else {})}
    out = {"credits": max(0, int(st.get("credits") or 0) + taken(o) - added_credits(o))}
    if int(o.get("redeemed_cut") or 0):
        out["credits_used_before"] = before + int(o["redeemed_cut"])
    return out


def pending_credits(st: dict) -> list:
    """#170: credits earned but not booked yet: [{"order", "credits", "due"}] (due None while the order is on the way)."""
    return [{"order": o.get("id"), "credits": int(o.get("credits_earned") or 0), "due": o.get("credits_due")}
            for o in st.get("orders") or [] if isinstance(o, dict) and not booked(o) and int(o.get("credits_earned") or 0) > 0]


@settings.changes
def book_credits(st: Optional[dict] = None) -> bool:
    """#170: an order counts as arrived once none of its colors is on the shopping list as ordered any more; its
    earned credits are added to the balance 14 days after that. Returns True when something changed."""
    st = st or settings.load()
    listed = {str(e.get("order") or "") for e in st.get("shop_list") or [] if not shoplist.open_entries(e)}
    today = datetime.now().date()
    orders, credits, changed = list(st.get("orders") or []), int(st.get("credits") or 0), False
    for k, o in enumerate(orders):
        if not isinstance(o, dict) or booked(o):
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


def received(conn: sqlite3.Connection, o: dict) -> Optional[date]:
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
            got = received(conn, o)
            if got is None or got + timedelta(days=CREDITS_DELAY_DAYS) > datetime.now().date():
                early += int(o["credits_earned"])
    pending = pending_credits(st)
    return {"credits": int(st.get("credits") or 0), "pending": pending, "pending_sum": sum(x["credits"] for x in pending),
            "redeemed": sum(int(o.get("credits_used") or 0) for o in st.get("orders") or []) + int(st.get("credits_used_before") or 0),
            "early": early}


def earn_guess(total, shipping, day: str) -> dict:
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
            had = added_credits(o)
            was = booked(o) and int(o.get("credits_earned") or 0) > 0 and (had > 0 or not (o.get("credits_estimated") and _recent(o)))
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
            if not r["pending"] and not booked(there):         # it was pending the last time and is issued now
                there.update(credits_booked=True, credits_added=0)
                changed += 1
            continue
        added += 1
        used[f"{stamp}-h{added}"] = r["label"]
        orders.append({"id": f"{stamp}-h{added}", "kind": "other", "name": r["label"], "date": r["day"], "imported": True, "items": [],
                       "subtotal": 0, "shipping": 0, "total": 0, "credits_used": max(0, -r["amount"]), "credits_taken": 0,
                       "credits_earned": max(0, r["amount"]), "credits_booked": not r["pending"]})
    patch: dict = {"orders": orders, **redeemed_now(st, [o for o in orders if isinstance(o, dict) and str(o.get("id")).startswith(f"{stamp}-h")])}
    settings.save(patch)
    return {"orders": changed, "added": added, "unknown": unknown, "entries": len(rows)}


@settings.changes
def reconcile_credits(conn: sqlite3.Connection, available, pending=None, redeemed=None) -> dict:
    """Take over the numbers of Bambu Lab's credits page. The balance is what is typed in; pending says which of the
    recorded orders Bambu Lab has not credited yet, so they are added later and not twice. Returns {"missing": pending
    credits no recorded order explains}."""
    blank = lambda v: v is None or str(v).strip() == ""
    whole = lambda v: int(orderbook.number(v, 0, 10 ** 7, "credits"))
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
        open_ = [k for k in earned if not booked(orders[k])]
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
            if k in chosen and booked(o):
                got = received(conn, o)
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
