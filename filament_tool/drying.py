"""Drying: how long spools lie open in humid air, when they need drying, cans and boxes."""
from __future__ import annotations

import sqlite3
from datetime import date, datetime, timedelta

from . import db
from .logic import SPOOL_SELECT


def _day(v):
    if not v:
        return None
    try:
        return datetime.strptime(str(v)[:10], "%Y-%m-%d").date()
    except ValueError:
        return None


def humidity_now(conn: sqlite3.Connection) -> dict:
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


def storage_places(st: dict) -> dict:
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
    hum, places = humidity_now(conn), storage_places(st)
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
