"""Statistics tab: stock value, usage, cost and recorded prints.

Prices: the spool's own price (spools.price) wins, otherwise the line's estimated price (lines.price).
Price per gram = price / net weight. Usage comes from the remaining-percent history (AMS, weighing),
prints are recorded by watcher.Watcher when a job finishes or fails.
"""
from __future__ import annotations

import functools
import hashlib
import json
import os
import re
import sqlite3
import unicodedata
import zipfile
from datetime import date, datetime, timedelta
from typing import Optional

from . import db, jsonfile, learning, lengths, misprints, prices, settings
from .brands import DEFAULT_NET_G
from .logic import SPOOL_SELECT


def _net(sp: dict) -> float:
    return float(sp.get("weight_g") or sp.get("net_g") or DEFAULT_NET_G)


def _price(sp: dict):
    p = sp.get("price") if sp.get("price") is not None else sp.get("line_price")
    return float(p) if p is not None else None


def per_gram(conn: sqlite3.Connection, spool_id: int):
    """Price per gram of a spool, or None when no price is known."""
    r = conn.execute(SPOOL_SELECT + " WHERE s.id = ?", (spool_id,)).fetchone()
    if not r:
        return None
    sp = dict(r)
    p = _price(sp)
    return p / _net(sp) if p is not None else None


def _book(conn: sqlite3.Connection, rows: list, share: float = 1.0) -> tuple:
    """Detail rows, grams and cost (None while a spool has no price) for [{spool_id, slot, grams}]."""
    detail, grams, cost, known = [], 0.0, 0.0, True
    for r in rows:
        g = round(float(r.get("grams") or 0) * share, 1)
        pg = per_gram(conn, r["spool_id"]) if r.get("spool_id") else None
        c = round(g * pg, 2) if pg is not None else 0.0 if r.get("grams") is not None and not g else None     # nothing taken from it costs nothing
        known &= c is not None
        grams += g
        cost += c or 0
        detail.append({"slot": r.get("slot"), "spool_id": r.get("spool_id"), "grams": g, "cost": c})
        if r.get("until"):          # changed during the print: in the AMS only until then
            detail[-1]["until"] = r["until"]
        if r.get("due", 1) < 1:     # weighed during the print: only this share still had to come off the spool
            detail[-1]["due"] = round(r["due"], 4)
        if r.get("tag") and not r.get("spool_id"):      # a Bambu spool that is not in storage (yet)
            detail[-1]["tag"] = r["tag"]
        if r.get("fils"):           # the filaments of the print file printed from this slot: [[id, colour sliced with]]
            detail[-1]["fils"] = r["fils"]
    return detail, round(grams, 1), (round(cost, 2) if known and rows else None)


def _use_bound(conn: sqlite3.Connection, detail: list, sign: int = 1, ts: str = "", also: tuple = (), real: bool = False, late: bool = False) -> None:
    """Spools the AMS doesn't measure are used up here by the print: the ones assigned by hand (no Bambu tag), all in
    an AMS lite and those that were weighed (their weight counts, not the AMS). ts: when the print ended (empty = now); whoever was weighed or went into the AMS lite after it has that
    print already in its remaining amount. also: spools that were assigned by hand during the print and may be out of the
    AMS by now. Each row notes in "used" whether it was counted off and in "off" how many points, for a later correction.
    real: the amounts were weighed (learning.weighed), they come off as they are.
    late: a print booked before is corrected (amsmatch.use_grams)."""
    from .amsmatch import use_grams
    from .logic import get_spool
    ts = ts or datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    for d in detail:
        if not d.get("spool_id") or (d.get("grams") or 0) <= 0:
            continue
        sp = conn.execute("SELECT s.ams_bound, s.counted_since, s.measured_at, s.weighed, p.line_id FROM spools s JOIN products p ON p.id = s.product_id "
                          "WHERE s.id = ?", (d["spool_id"],)).fetchone()
        end = ts if "due" in d else d.get("until") or ts
        due = d.get("due", 1)
        counts = bool(sp and not (sp["measured_at"] and sp["measured_at"] >= end)
                      and (sp["ams_bound"] or sp["weighed"] or d["spool_id"] in also or sp["counted_since"] and sp["counted_since"] <= end))
        if sign > 0:
            d["used"] = int(counts)
        elif not d.get("used", sp and sp["ams_bound"]):      # older prints have no note: only spools assigned by hand were counted
            counts = False
        if counts:
            if sign > 0:
                f = 1 if real else yield_of(conn, sp["line_id"])
                if f != 1:
                    d["per"] = f
                # taken off during the print and marked as empty: it stays so, but this share is gone when it comes back
                d["off"] = use_grams(conn, d["spool_id"], d["grams"] * due / f, late or bool(d.get("until")))
            else:   # amounts changed by hand: give back what was booked before
                s = get_spool(conn, d["spool_id"])
                if s["remain_pct"] is not None:      # marked as empty: it stays so, but has this much when it comes back
                    off = d["off"] if d.get("off") is not None else d["grams"] / (d.get("per") or 1) * 100 / float(s["weight_g"] or s["net_g"] or 1000)
                    conn.execute("UPDATE spools SET remain_pct = ? WHERE id = ?", (round(min(100.0, float(s["remain_pct"]) + off), 3), d["spool_id"]))


def swap_spool(conn: sqlite3.Connection, slot: str, wrong: int, right: Optional[int]) -> None:
    """A spool put in during a print was guessed wrong, and that came out only after the print was booked: its share goes to
    the right one (None: not known). Only this one print: what was printed from it later, as the spool a print began with, is no guess."""
    since = conn.execute("SELECT MAX(ts) FROM events WHERE spool_id = ? AND action = 'to_ams'", (wrong,)).fetchone()[0]
    found = []
    for r in conn.execute("SELECT id, ts, state, note, skipped, detail FROM prints WHERE ts >= ?", (since or "9",)).fetchall():
        try:
            detail = json.loads(r["detail"] or "[]")
            found += [(r, detail, i) for i, d in enumerate(detail) if d.get("spool_id") == wrong]
        except (ValueError, TypeError, AttributeError):
            continue
    if len(found) != 1:
        return
    r, detail, i = found[0]
    d = detail[i]
    if d.get("slot") != slot or not any(x.get("slot") == slot for x in detail[:i]):
        return
    _use_bound(conn, [d], -1, r["ts"], _by_hand([d]))
    new = _book(conn, [{**d, "spool_id": right}])[0]
    _use_bound(conn, new, 1, r["ts"], real=learning.weighed(r), late=True)
    detail[i] = new[0]
    costs = [x.get("cost") for x in detail]
    conn.execute("UPDATE prints SET detail = ?, cost = ? WHERE id = ?", (json.dumps(detail), None if None in costs else round(sum(costs), 2), r["id"]))
    learn(conn)


LATE_DAYS = 30


def late_spool(conn: sqlite3.Connection, spool_id: int, pid: str, slot: str, tag: str = "", measures: bool = True) -> None:
    """A new spool in the AMS, added only after it was printed from: its shares, booked without a spool, are its own. Known
    by its tag; one put in during a print only at the last print of this printer, not longer than a day ago."""
    from . import bambu
    from .amsmatch import use_grams
    mine: dict = {}         # print -> (its detail, which rows)
    for r in conn.execute("SELECT id, detail FROM prints WHERE ts >= datetime('now','localtime',?) AND instr(detail, ?)", (f"-{LATE_DAYS} days", f'"tag": "{tag}"')).fetchall() if tag else ():
        detail = json.loads(r["detail"])
        mine[r["id"]] = detail, [i for i, d in enumerate(detail) if d.get("tag") == tag and not d.get("spool_id")]
    r = conn.execute("SELECT id, detail FROM prints WHERE (printer = ? OR printer IS NULL) AND ts >= datetime('now','localtime','-1 day') ORDER BY id DESC LIMIT 1", (bambu.name_of(pid),)).fetchone()
    detail = json.loads(r["detail"] or "[]") if r else []
    at = [i for i, d in enumerate(detail) if d.get("slot") == slot]
    if len(at) > 1 and not detail[at[-1]].get("spool_id") and not detail[at[-1]].get("tag"):
        mine[r["id"]] = detail, at[-1:]
    for pr, (detail, rows) in mine.items():
        for i in rows:
            d = detail[i] = {**_book(conn, [{**detail[i], "spool_id": spool_id}])[0][0], "used": 0}
            if not measures:        # AMS lite: nobody else takes it off
                d.update(used=1, off=use_grams(conn, spool_id, d["grams"]))
        costs = [x.get("cost") for x in detail]
        conn.execute("UPDATE prints SET detail = ?, cost = ? WHERE id = ?", (json.dumps(detail), None if None in costs else round(sum(costs), 2), pr))


YIELD_MIN = 3       # so many spools of a line must have run out before they count
YIELD_OFF = 0.1     # further off than this, prints are missing (spool opened earlier, other slicer): not used


def yield_of(conn: sqlite3.Connection, line_id) -> float:
    """Grams by the print files per gram of filament, learned from the spools of this line that ran out during a print and
    from those weighed again and again (learning.py): 1.03 = a 1000 g spool lasts for prints of 1030 g. 1 while nothing is known."""
    if settings.load().get("weigh_learn") is False:
        return 1.0
    got, enough = known_yields(conn, line_id)
    return round(learning.middle(got), 3) if enough else 1.0


def known_yields(conn: sqlite3.Connection, line_id) -> tuple:
    """([(factor, grams)], whether that is enough to count on)."""
    got = sorted(r["ran_g"] / _net(dict(r)) for r in conn.execute(
        "SELECT s.ran_g, s.weight_g, l.net_g FROM spools s JOIN products p ON p.id = s.product_id JOIN lines l ON l.id = p.line_id "
        "WHERE l.id = ? AND s.status = 'empty' AND s.ran_g IS NOT NULL ORDER BY s.ran_out DESC LIMIT 15", (line_id,)))
    got = [(x, 1000) for x in got if abs(x - 1) <= YIELD_OFF]
    weighed = learning.stretches(conn, line_id)
    return got + weighed, len(got) >= YIELD_MIN or len(weighed) >= learning.NEED_N and sum(g for _, g in weighed) >= learning.NEED_G


def learn(conn: sqlite3.Connection) -> None:
    """What was printed from the spools that ran out: summed up from the prints once they are checked out, and again when a
    print is recorded or corrected. Nothing for a spool that was already used when it came to PixxelSpool, or while the
    amounts of a print from its time are missing."""
    learning.refresh(conn)
    want = {r["id"]: dict(r) for r in conn.execute(
        "SELECT id, ran_out, opened_at FROM spools WHERE status = 'empty' AND ran_out IS NOT NULL "
        "AND (ran_g IS NULL OR ran_out >= datetime('now', 'localtime', '-60 days'))")}
    if not want:
        return
    sums, real, start = dict.fromkeys(want, 0.0), dict.fromkeys(want, 0.0), {}
    unknown = []
    for r in conn.execute("SELECT ts, state, note, skipped, detail FROM prints").fetchall():
        if r["note"] == "file":
            unknown.append(r["ts"])
        try:
            for d in json.loads(r["detail"] or "[]"):
                if d.get("spool_id") in sums:
                    sums[d["spool_id"]] += float(d.get("grams") or 0)
                    real[d["spool_id"]] += float(d.get("grams") or 0) if learning.weighed(r) else 0
                    start[d["spool_id"]] = min(r["ts"], start.get(d["spool_id"], r["ts"]))
        except (ValueError, TypeError, AttributeError):
            continue
    for sid, sp in want.items():
        # full at first: either the AMS or a weighing said so, or the first thing known of it is a print counted off
        first = conn.execute("SELECT remain_pct, datetime(ts, '+5 seconds') AS ts FROM usage WHERE spool_id = ? ORDER BY id LIMIT 1", (sid,)).fetchone()
        whole = sp["opened_at"] and (not first or first["remain_pct"] >= 97 or first["ts"] >= start.get(sid, "9")) and not any(sp["opened_at"] <= t <= sp["ran_out"] for t in unknown) \
            and real[sid] <= sums[sid] * learning.FAILED      # weighed by hand: says nothing about the print files
        conn.execute("UPDATE spools SET ran_g = ? WHERE id = ?", (round(sums[sid], 1) if whole and sums[sid] > 0 else None, sid))


MISSED = 12     # points the reading of the AMS may fall behind the counted rest before prints must be missing


def missed_prints(conn: sqlite3.Connection, trays: list) -> list:
    """At the start of a print: weighed spools the AMS has seen shrink much more than PixxelSpool counted. Something was
    printed without it (switched off, print file not readable), so from now on the AMS counts again. Returns their ids."""
    out = []
    for t in trays or []:
        remain = t.get("remain")
        if not t.get("tray_uuid") or t.get("measures") is False or not isinstance(remain, (int, float)) or remain <= 0:
            continue
        sp = conn.execute("SELECT id, remain_pct, weighed_off FROM spools WHERE tray_uid = ? AND weighed = 1 AND weighed_off IS NOT NULL "
                          "AND remain_pct IS NOT NULL AND status != 'empty'", (t["tray_uuid"],)).fetchone()
        if sp and remain - sp["remain_pct"] < sp["weighed_off"] - MISSED:
            ams_counts(conn, sp["id"], remain)
            out.append(sp["id"])
    return out


def ams_counts(conn: sqlite3.Connection, spool_id: int, remain: Optional[float] = None) -> None:
    """The weight of this spool no longer counts, the reading of the AMS does. remain: what it says right now (known from
    now on: amounts corrected at an earlier print leave it alone)."""
    from .logic import log
    if conn.execute("UPDATE spools SET weighed = 0, weighed_off = NULL, remain_pct = COALESCE(?, remain_pct), "
                    "measured_at = CASE WHEN ? THEN datetime('now','localtime') ELSE measured_at END, measured_g = CASE WHEN ? THEN NULL ELSE measured_g END, "
                    "updated_at = datetime('now','localtime') WHERE id = ? AND weighed = 1", (remain, remain is not None, remain is not None, spool_id)).rowcount:
        log(conn, spool_id, "ams_value", f"{round(remain)} %" if remain is not None else "")


def _by_hand(rows: list) -> tuple:
    """Spools that were assigned by hand during the print (see watcher.Watcher), or whose amount was counted off before."""
    return tuple(r["spool_id"] for r in rows if r.get("spool_id") and (r.get("bound") or r.get("used")))


def record_print(conn: sqlite3.Connection, task: str, name: str, state: str, rows: list, progress: float = 100,
                 printer: str = "", note: str = "", file: str = "", project: str = "",
                 minutes: Optional[float] = None, ts: str = "") -> bool:
    """Record a finished or failed print once per task.

    rows: [{spool_id, slot, grams}] with the full amount from the print file; a failed print is scaled by progress.
    note: "file" when the print file could not be read (no amounts). minutes: duration of the whole print, as announced.
    ts: when it ended, if that was not just now.
    """
    if not task or conn.execute("SELECT 1 FROM prints WHERE task = ?", (task,)).fetchone():
        return False
    share = 1.0 if state == "finish" else max(0.0, min(1.0, (progress or 0) / 100))
    project = spelled(conn, project) if project else ""
    detail, grams, cost = _book(conn, rows, share)
    _use_bound(conn, detail, also=_by_hand(rows))
    conn.execute("INSERT INTO prints (task, name, state, grams, cost, detail, printer, note, file, project, minutes, ts) "
                 "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, COALESCE(?, datetime('now', 'localtime')))",
                 (task, name, state, grams, cost, json.dumps(detail), printer or None, note or None, file or None, project or None, minutes, ts or None))
    learn(conn)
    return True


def fill_print(conn: sqlite3.Connection, task: str, rows: list, share: float = 1.0) -> bool:
    """Amounts for a print recorded without them (note "file") or with those of an earlier print ("copy"), read from
    its print file after the print."""
    r = conn.execute("SELECT id, ts, detail FROM prints WHERE task = ? AND note IN ('file', 'copy')", (task,)).fetchone()
    if not r:
        return False
    old = json.loads(r["detail"] or "[]")
    _use_bound(conn, old, -1, r["ts"], _by_hand(old))
    detail, grams, cost = _book(conn, rows, share)
    _use_bound(conn, detail, 1, r["ts"], _by_hand(old) + _by_hand(rows), late=True)
    conn.execute("UPDATE prints SET detail = ?, grams = ?, cost = ?, note = NULL WHERE id = ?",
                 (json.dumps(detail), grams, cost, r["id"]))
    learn(conn)
    return True


def set_usage(conn: sqlite3.Connection, print_id: int, rows: list) -> bool:
    """Amounts entered by hand (or taken from a .gcode.3mf) for a print whose file could not be read.
    rows: [{spool_id, grams}]. Spools the AMS doesn't measure are used up by the difference to what was booked before."""
    r = conn.execute("SELECT ts, state, skipped, detail FROM prints WHERE id = ?", (print_id,)).fetchone()
    if not r:
        return False
    try:
        old = json.loads(r["detail"] or "[]")
    except ValueError:
        old = []
    clean = []
    gone = [d for d in old if not d.get("spool_id") and d.get("product_id") and (d.get("grams") or 0) > 0]      # of spools deleted since
    for x in rows or []:
        g = float(x.get("grams") or 0)
        if g < 0 or g > 100000:
            raise ValueError()
        sid = int(x["spool_id"]) if x.get("spool_id") not in (None, "") else None
        if sid is not None and not conn.execute("SELECT 1 FROM spools WHERE id = ?", (sid,)).fetchone():
            raise ValueError()
        if g > 0:
            same = sorted((d for d in old if sid is not None and d.get("spool_id") == sid), key=lambda d: d.get("slot") != x.get("slot"))
            was = same[0] if same else {}
            clean.append({"spool_id": sid, "grams": g, "slot": x.get("slot") or was.get("slot"), "fils": next((d["fils"] for d in same if d.get("fils")), None),
                          **{k: was[k] for k in ("until", "due") if k in was}})
            if sid is None and gone:
                clean[-1]["gone"] = gone.pop(next((n for n, d in enumerate(gone) if d.get("slot") == x.get("slot")), 0))
    _use_bound(conn, old, -1, r["ts"], _by_hand(old))
    detail, grams, cost = _book(conn, clean)
    for x, d in zip(clean, detail):
        if x.get("gone"):       # its color and price stay with the print
            d.update({k: v for k, v in x["gone"].items() if k not in ("spool_id", "grams", "cost", "used", "off", "per")})
            d["cost"] = round(d["grams"] * x["gone"]["cost"] / x["gone"]["grams"], 2) if x["gone"].get("cost") is not None else None
    if detail and any(x.get("gone") for x in clean):
        cost = None if any(d["cost"] is None for d in detail) else round(sum(d["cost"] for d in detail), 2)
    # also when it is out of the AMS by now. Nobody measures a spool without a Bambu tag: what is entered for it always comes off
    bare = tuple(x["id"] for x in conn.execute("SELECT id FROM spools WHERE tray_uid IS NULL OR tray_uid LIKE 'NFC-%'"))
    _use_bound(conn, detail, 1, r["ts"], _by_hand(old) + bare, learning.weighed({**dict(r), "note": "hand"}), late=True)
    conn.execute("UPDATE prints SET detail = ?, grams = ?, cost = ?, note = ? WHERE id = ?",
                 (json.dumps(detail), grams, cost, "hand" if clean else None, print_id))
    learn(conn)
    return True


def fill_costs(conn: sqlite3.Connection, spool: Optional[int] = None) -> int:
    """Prints recorded before their spools had a price (e.g. delivery prices entered later, free spools at 0):
    compute the missing cost from the stored detail as soon as every spool used has a price. Called wherever a price is
    entered or changed, so the history, "Today", Home Assistant and the export agree with the statistics. Returns the count.
    spool: only its price changed, so only its prints are looked at (thousands of prints take a small computer half a second)."""
    n = 0
    mine, arg = (" AND detail LIKE ?", (f'%"spool_id": {int(spool)}%',)) if spool else ("", ())      # 5 finds 51 as well, that does no harm
    for r in conn.execute("SELECT id, detail FROM prints WHERE cost IS NULL AND grams > 0" + mine, arg).fetchall():
        try:
            detail = json.loads(r["detail"] or "[]")
        except ValueError:
            continue
        if not detail:
            continue
        total = 0.0
        for d in detail:
            if d.get("cost") is None:
                pg = per_gram(conn, d["spool_id"]) if d.get("spool_id") else None
                if pg is None:
                    break
                d["cost"] = round(float(d.get("grams") or 0) * pg, 2)
            total += d["cost"]
        else:
            # only if its amounts were not corrected at this moment
            n += conn.execute("UPDATE prints SET cost = ?, detail = ? WHERE id = ? AND detail = ?", (round(total, 2), json.dumps(detail), r["id"], r["detail"])).rowcount
    return n + _paid_costs(conn, spool, mine, arg)


def _paid_costs(conn: sqlite3.Connection, spool: Optional[int], mine: str, arg: tuple) -> int:
    """The price really paid for a spool came or changed after its prints (an invoice, a delivery price): their cost
    follows it. Spools without a price of their own keep the cost of the day, at the usual price of their line."""
    paid, n = {}, 0
    for s in conn.execute(SPOOL_SELECT + " WHERE s.price IS NOT NULL" + (" AND s.id = ?" if spool else ""), (spool,) if spool else ()):
        paid[s["id"]] = float(s["price"]) / _net(dict(s))
    for r in conn.execute("SELECT id, cost, detail FROM prints WHERE cost IS NOT NULL AND grams > 0" + mine, arg).fetchall() if paid else ():
        try:
            detail = json.loads(r["detail"] or "[]")
        except ValueError:
            continue
        new = [round(float(d.get("grams") or 0) * paid[d["spool_id"]], 2) if d.get("spool_id") in paid else d.get("cost") for d in detail]
        if not detail or None in new or new == [d.get("cost") for d in detail]:
            continue
        for d, c in zip(detail, new):
            d["cost"] = c
        n += conn.execute("UPDATE prints SET cost = ?, detail = ? WHERE id = ? AND detail = ?", (round(sum(new), 2), json.dumps(detail), r["id"], r["detail"])).rowcount
    return n


def price_gone(conn: sqlite3.Connection, spools: list) -> None:
    """These spools lost their own price (taken back, or the line price chosen instead): their prints cost what the line
    costs, or it is not known. Else a price typed by mistake would stay in them."""
    now = {i: per_gram(conn, i) for i in spools}

    def again(detail) -> Optional[tuple]:
        """(cost, detail) of a print with these spools, None when it has none of them."""
        try:
            detail = json.loads(detail or "[]")
        except ValueError:
            return None
        mine = [d for d in detail if d.get("spool_id") in now and (d.get("grams") or 0) > 0]
        for d in mine:
            pg = now[d["spool_id"]]
            d["cost"] = round(d["grams"] * pg, 2) if pg is not None else None
        costs = [d.get("cost") for d in detail]
        return (None if None in costs else round(sum(costs), 2), json.dumps(detail)) if mine else None

    for r in conn.execute("SELECT id, detail FROM prints WHERE detail LIKE '%spool_id%'").fetchall() if now else ():
        if new := again(r["detail"]):
            conn.execute("UPDATE prints SET cost = ?, detail = ? WHERE id = ?", (*new, r["id"]))
    for r in conn.execute("SELECT id, row FROM prints_trash WHERE row LIKE '%spool_id%'").fetchall() if now else ():      # also of a removed print: it may be brought back
        row = json.loads(r["row"])
        if new := again(row.get("detail")):
            row["cost"], row["detail"] = new
            conn.execute("UPDATE prints_trash SET row = ? WHERE id = ?", (json.dumps(row), r["id"]))


def _named(conn: sqlite3.Connection, detail: list) -> list:
    """Print detail rows with the spool's line, colour and swatch for the per-filament view."""
    out = []
    for d in detail:
        d = dict(d)
        if d.get("spool_id"):
            r = conn.execute(SPOOL_SELECT + " WHERE s.id = ?", (d["spool_id"],)).fetchone()
            if r:
                d.update({k: r[k] for k in ("line", "brand", "color_name", "name_en", "name_de", "hex", "colors", "swatch", "bambu_no")})
        out.append(d)
    return out


def _gradient(d: dict) -> list:
    """[the colours] of a spool whose colour changes along the filament, else []."""
    if "gradient" not in (d.get("line") or "").lower():
        return []
    try:
        cs = d["colors"] if isinstance(d.get("colors"), list) else json.loads(d.get("colors") or "[]")
    except ValueError:
        return []
    cs = [c for c in cs if re.fullmatch(r"#[0-9A-Fa-f]{6}", str(c))]
    return [cs] if len(cs) > 1 else []


def recolor(detail: list, fils: Optional[list] = None) -> list:
    """The colours a print really has, when another slot was chosen than in the slicer: [[filament id, colour of the
    print file, colour of the spool]] for all its filaments, or [] when nothing differs (or it cannot be told).
    detail: rows of _named. fils: the plate's filaments in the print file, for prints recorded before the rows
    kept them; several filaments are then told apart by their amounts, only when there is no doubt.
    A gradient spool ("PLA Basic Gradient") adds its colours as a fourth value, for the 3D view."""
    from . import archive
    rows = sorted((d for d in detail if (d.get("grams") or 0) > 0 and d.get("hex")), key=lambda d: -d["grams"])
    if not rows:
        return []
    got: dict = {}
    for d in rows:                      # changed during the print: the spool with the larger part
        for fid, col in d.get("fils") or []:
            got.setdefault(fid, [fid, col, d["hex"], *_gradient(d)])
    if not got:
        need = sorted((f for f in fils or [] if (f.get("grams") or 0) > 0), key=lambda f: -f["grams"])
        if len(need) == 1:
            got = {need[0]["id"]: [need[0]["id"], need[0]["color"], rows[0]["hex"], *_gradient(rows[0])]}
        elif need and len(need) == len(rows):
            k = sum(d["grams"] for d in rows) / sum(f["grams"] for f in need)
            near = all(abs(d["grams"] - f["grams"] * k) <= max(0.3, f["grams"] * k * 0.04) for d, f in zip(rows, need))
            apart = all(a["grams"] - b["grams"] > max(0.6, a["grams"] * 0.1) for a, b in zip(need, need[1:]))
            if near and apart:
                got = {f["id"]: [f["id"], f["color"], d["hex"], *_gradient(d)] for d, f in zip(rows, need)}
    out = [x for x in got.values() if re.fullmatch(r"#[0-9A-Fa-f]{6}", x[1] or "") and re.fullmatch(r"#[0-9A-Fa-f]{6}", x[2] or "")]
    return out if any(len(x) > 3 or archive.de00(x[1], x[2]) > 2 for x in out) else []


def _recolored(row: dict, detail: list) -> dict:
    """{"recolor": …} for a recorded print (see recolor), {} when its colours are those of the print file."""
    fils = None
    if row.get("archive") and not any(d.get("fils") for d in detail):
        from . import archive
        pl = (archive.meta(row["archive"]) or {}).get("plates") or []
        fils = next((p.get("filaments") for p in pl if p.get("plate") == row.get("plate")), pl[0].get("filaments") if len(pl) == 1 else None)
    m = recolor(detail, fils)
    return {"recolor": m} if m else {}


def _first_printer() -> str:
    """Name of the first printer: prints recorded before PixxelSpool knew printer names belong to it."""
    from . import bambu
    return bambu.name_of("p1") if bambu.printers() else ""


def _pf(printer: str) -> tuple:
    """two printers: SQL condition and parameters for the printer filter of the statistics ("" = all printers)."""
    if not printer:
        return "", ()
    return " AND COALESCE(printer, ?) = ?", (_first_printer(), printer)


def prints_of(conn: sqlite3.Connection, month: str, printer: str = "", frm: str = "", to: str = "") -> list:
    """Recorded prints of one month (YYYY-MM), newest first; printer = only that printer's."""
    if len(month) != 7 or month[4] != "-" or not (month[:4] + month[5:]).isdigit():
        return []
    w, a = _pf(printer)
    if _day(frm) or _day(to):       # only the days of the chosen period, like the number on the button
        frm, to = period(frm, to)
        w, a = w + " AND ts >= ? AND ts <= ?", (*a, frm, to + " 99")
    return [_print(conn, r) for r in conn.execute("SELECT * FROM prints WHERE substr(ts, 1, 7) = ?" + w + " ORDER BY ts DESC, id DESC", (month, *a)).fetchall()]


def cut_of(r) -> list:
    """The numbers of the objects skipped in a recorded print, [] when not known (only how many)."""
    try:
        return sorted(int(x) for x in json.loads(r["cut"] or "{}"))
    except (TypeError, ValueError):
        return []


def _print(conn: sqlite3.Connection, r) -> dict:
    """A recorded print as the lists and its card show it."""
    p = {k: r[k] for k in ("id", "ts", "name", "state", "grams", "cost", "project", "note", "printer", "skipped", "kwh", "power_cost")}
    try:
        p["detail"] = _named(conn, json.loads(r["detail"] or "[]"))
    except ValueError:
        p["detail"] = []
    p["cut"] = cut_of(r)
    p.update(misprints.about(conn, r), **prices.about(conn, r))
    p.update(_archived(dict(r)))
    p["thumb"] = _pictured(dict(r), p)      # STA-10: the plate picture, like the list of recent prints
    p.update(_recolored(dict(r), p["detail"]))
    return p


def _whole(text) -> str:
    """In small letters, for the search. The name of a file from a Mac can hold its "ü" in two parts, typed it is one."""
    return unicodedata.normalize("NFC", str(text or "")).lower()


def history(conn: sqlite3.Connection, printer: str = "", q: str = "", sha: str = "", pid: int = 0, offset: int = 0, limit: int = 60,
            star: bool = False, tags: Optional[list] = None, why: str = "", frm: str = "", to: str = "") -> dict:
    """The history (Jobs › Prints): recorded prints, newest first, in parts of limit, with the sums of all that match.
    q: every word has to be in the name, project, printer, a tag or a filament, or q is a project in quotes: just its prints; sha: the prints of one file; pid: one
    print; star, tags (ids): only those marked like that (marks.py). why: only the failed prints with this reason, "none": without one (misprints.py).
    frm, to: only the days of this period, as the statistics count them."""
    from . import archive, marks
    w, a = _pf(printer)
    if _day(frm) or _day(to):
        frm, to = period(frm, to)
        w, a = w + " AND ts >= ? AND ts <= ?", (*a, frm, to + " 99")
    if sha:
        w, a = w + " AND archive = ?", (*a, sha)
    if pid:
        w, a = w + " AND id = ?", (*a, pid)
    rows = conn.execute("SELECT * FROM prints WHERE 1 = 1" + w + " ORDER BY ts DESC, id DESC", a).fetchall()
    mark, named = marks.every(conn), marks.tags(conn)
    if star or tags:
        rows = [r for r in rows if marks.fits(mark.get(marks.key_of(r)), star, tags or [])]
    if why:
        rows = [r for r in rows if misprints.bad(r) and (r["reason"] or "none") == why]
    first, words = _first_printer(), _whole(q).split()
    proj = str(q or "").strip()
    if len(proj) > 2 and proj[0] == proj[-1] == '"' and any(r["project"] == proj[1:-1] for r in rows):    # Statistics > Projects leads here with exactly this project
        rows, words = [r for r in rows if r["project"] == proj[1:-1]], []
    if words:
        text = {r["id"]: " ".join(str(r[k] or "") for k in ("brand", "line", "color_name", "name_en", "name_de")) for r in conn.execute(SPOOL_SELECT)}

        tag = {t["id"]: t["name"] for t in named}

        def hit(r) -> bool:
            try:
                fil = [text.get(d.get("spool_id")) or " ".join(str(d.get(k) or "") for k in ("brand", "line", "color_name", "name_en", "name_de")) for d in json.loads(r["detail"] or "[]")]
            except (ValueError, AttributeError):
                fil = []
            t = _whole(" ".join([str(r["name"] or ""), str(r["project"] or ""), str(r["printer"] or first), *fil,
                          *(tag.get(i, "") for i in (mark.get(marks.key_of(r)) or {"tags": []})["tags"])]))
            return all(x in t for x in words)
        rows = [r for r in rows if hit(r)]
    cost = [r["cost"] for r in rows if r["cost"] is not None]
    part = rows[max(0, offset):max(0, offset) + max(1, min(limit, 500))]
    out = [{**_print(conn, r), "mark": marks.key_of(r), **(mark.get(marks.key_of(r)) or {"star": False, "tags": []})} for r in part]
    for p in out:
        p["printer"] = p["printer"] or first
    names = [r[0] for r in conn.execute("SELECT COALESCE(printer, ?) AS p FROM prints GROUP BY p ORDER BY p", (first,)) if r[0]]
    return {"prints": out, "tags": named, "stars": any(m["star"] for m in mark.values()), "design": (archive.meta(sha) or {}).get("design") if sha else None, "count": len(rows), "failed": sum(1 for r in rows if misprints.bad(r)), "ok": sum(1 for r in rows if r["state"] != "failed" and not r["reason"]), "grams": round(sum(r["grams"] or 0 for r in rows), 1), "cost": round(sum(cost), 2) if cost else None,
            "unpriced": sum(1 for r in rows if r["cost"] is None and (r["grams"] or 0) > 0), "printers": names,
            "projects": [r[0] for r in conn.execute("SELECT project FROM prints WHERE project IS NOT NULL GROUP BY project ORDER BY MAX(ts) DESC")],
            "trash": conn.execute("SELECT COUNT(*) FROM prints_trash WHERE ts >= datetime('now', 'localtime', ?)", (TRASH_DAYS,)).fetchone()[0]}


def rename_print(conn: sqlite3.Connection, print_id: int, name: str) -> bool:
    """Give a recorded print another name (the printer's job name does not always fit). Empty = "Print job"."""
    name = " ".join(str(name or "").split())[:120]
    return conn.execute("UPDATE prints SET name = ? WHERE id = ?", (name or None, print_id)).rowcount > 0


def spelled(conn: sqlite3.Connection, project: str) -> str:
    """A project as its other prints have it: "kunde müller" is no second one beside "Kunde Müller"."""
    project = " ".join(str(project or "").split())[:80]
    names = [r[0] for r in conn.execute("SELECT project FROM prints WHERE project IS NOT NULL GROUP BY project ORDER BY MAX(ts) DESC")]
    return project if project in names else next((n for n in names if n.casefold() == project.casefold()), project)


def set_project(conn: sqlite3.Connection, print_id: int, project: str) -> bool:
    """Put a print into a project (several prints of one thing, a gift, an order). Empty = no project."""
    project = " ".join(str(project or "").split())[:80]
    was = conn.execute("SELECT project FROM prints WHERE id = ?", (print_id,)).fetchone()
    if was and was[0] and project != was[0] and project.casefold() == was[0].casefold():       # only its spelling: for all its prints
        return conn.execute("UPDATE prints SET project = ? WHERE project = ?", (project, was[0])).rowcount > 0
    project = spelled(conn, project)
    return conn.execute("UPDATE prints SET project = ? WHERE id = ?", (project or None, print_id)).rowcount > 0


PROJECT_DAYS = 90       # a project without a print for this long is not suggested any more (typing its name still finds it)


def project_names(conn: sqlite3.Connection, named: Optional[list] = None) -> dict:
    """Projects to choose from, the last used first: {"recent": […], "older": […]}. named: projects given to files whose
    print is not recorded yet (jobnames.projects)."""
    rows = conn.execute("SELECT project, MAX(ts) >= datetime('now', 'localtime', ?) AS new FROM prints WHERE COALESCE(project, '') != '' "
                        "GROUP BY project ORDER BY MAX(ts) DESC", (f"-{PROJECT_DAYS} days",)).fetchall()
    known = {r["project"] for r in rows}
    return {"recent": [p for p in dict.fromkeys(named or []) if p not in known] + [r["project"] for r in rows if r["new"]],
            "older": [r["project"] for r in rows if not r["new"]]}


def price_history(conn: sqlite3.Connection, lo: str = "0000", hi: str = "9999") -> list:
    """Paid price per spool by delivery day, per line, spools and refills apart (F13). Free spools (0) are left out.
    Only lines with at least two deliveries with a price."""
    by: dict = {}
    for r in conn.execute("SELECT l.id AS line_id, l.name AS line, l.price AS line_price, s.received_at AS day, s.bought_refill AS rf, "
                          "AVG(s.price) AS price, COUNT(*) AS n FROM spools s JOIN products p ON p.id = s.product_id "
                          "JOIN lines l ON l.id = p.line_id WHERE s.price > 0 AND s.received_at IS NOT NULL AND s.received_at >= ? AND s.received_at <= ? "
                          "GROUP BY l.id, s.received_at, s.bought_refill ORDER BY s.received_at", (lo, hi)):
        b = by.setdefault(r["line_id"], {"line": r["line"], "line_price": r["line_price"], "points": [], "refill_points": []})
        b["refill_points" if r["rf"] else "points"].append({"day": r["day"], "price": round(r["price"], 2), "spools": r["n"]})
    return sorted((b for b in by.values() if len(b["points"]) + len(b["refill_points"]) >= 2),
                  key=lambda b: -(len(b["points"]) + len(b["refill_points"])))


def projects(conn: sqlite3.Connection, lo: str = "0000", hi: str = "9999", printer: str = "") -> list:
    """All projects with their prints counted together, newest first. cost: of the prints with a price, unpriced: how many have none (the sum is a minimum then)."""
    w, a = _pf(printer)
    return [{"name": r["project"], "count": r["n"], "grams": round(r["g"] or 0), "cost": round(r["c"], 2) if r["c"] is not None else None, "unpriced": r["unknown"],
             "kwh": round(r["kwh"], 3) if r["kwh"] else None, "power": round(r["pw"], 2) if r["pw"] else None, "first": r["first"], "last": r["last"]}
            for r in conn.execute("SELECT project, COUNT(*) AS n, SUM(grams) AS g, SUM(cost) AS c, SUM(kwh) AS kwh, SUM(power_cost) AS pw, "
                                  "SUM(CASE WHEN cost IS NULL AND grams > 0 THEN 1 ELSE 0 END) AS unknown, MIN(ts) AS first, MAX(ts) AS last "
                                  "FROM prints WHERE project IS NOT NULL AND ts >= ? AND ts <= ?" + w + " GROUP BY project ORDER BY MAX(ts) DESC", (lo, hi, *a))]


def filaments(conn: sqlite3.Connection, lo: str = "0000", hi: str = "9999", printer: str = "") -> list:
    """The filaments printed in the range, most used first (a deleted spool counts for its color, STA-2)."""
    w, a = _pf(printer)
    per: dict = {}
    of = {r[0]: r[1] for r in conn.execute("SELECT id, product_id FROM spools")}
    for r in conn.execute("SELECT detail FROM prints WHERE ts >= ? AND ts <= ?" + w, (lo, hi, *a)):
        try:
            detail = json.loads(r["detail"] or "[]")
        except ValueError:
            continue
        for d in detail:
            pid = of.get(d.get("spool_id")) or d.get("product_id")
            if pid and (d.get("grams") or 0) > 0:
                per[pid] = per.get(pid, 0) + d["grams"]
    out = []
    for pid, g in sorted(per.items(), key=lambda x: -x[1])[:60]:
        p = conn.execute("SELECT p.*, l.name AS line FROM products p JOIN lines l ON l.id = p.line_id WHERE p.id = ?", (pid,)).fetchone()
        if p:
            out.append({**dict(p), "grams": round(g)})
    return out


def delete_print(conn: sqlite3.Connection, print_id: int) -> bool:
    """Remove one recorded print (e.g. a wrong value). Prints are recorded once when the job ends,
    so a removed print does not come back by itself; it is kept for 30 days so "Undo" can bring it back."""
    r = conn.execute("SELECT * FROM prints WHERE id = ?", (print_id,)).fetchone()
    if not r:
        return False
    conn.execute("DELETE FROM prints_trash WHERE ts < datetime('now', 'localtime', ?)", (TRASH_DAYS,))
    conn.execute("INSERT OR REPLACE INTO prints_trash (id, row) VALUES (?, ?)", (print_id, json.dumps(dict(r))))
    conn.execute("DELETE FROM prints WHERE id = ?", (print_id,))
    return True


def restore_print(conn: sqlite3.Connection, print_id: int, row: Optional[dict] = None) -> bool:
    """Put a removed print back as it was (from the trash, or the given row). Spools are not changed: removing did not either."""
    if row is None:
        t = conn.execute("SELECT row FROM prints_trash WHERE id = ?", (print_id,)).fetchone()
        if not t:
            return False
        row = json.loads(t["row"])
    if conn.execute("SELECT 1 FROM prints WHERE id = ? OR task = ?", (print_id, row.get("task"))).fetchone():
        return False
    cols = [c["name"] for c in conn.execute("PRAGMA table_info(prints)") if c["name"] in row]
    conn.execute(f"INSERT INTO prints ({', '.join(cols)}) VALUES ({', '.join('?' * len(cols))})", [row[c] for c in cols])
    conn.execute("DELETE FROM prints_trash WHERE id = ?", (print_id,))
    return True


TRASH_DAYS = "-30 days"


def trash(conn: sqlite3.Connection) -> list:
    """Removed prints of the last 30 days, last removed first: what "Undo" can still bring back."""
    conn.execute("DELETE FROM prints_trash WHERE ts < datetime('now', 'localtime', ?)", (TRASH_DAYS,))
    out = []
    for r in conn.execute("SELECT id, ts, row FROM prints_trash ORDER BY ts DESC, id DESC"):
        p = json.loads(r["row"])
        out.append({**{k: p.get(k) for k in ("name", "ts", "state", "grams", "cost", "printer", "project")}, "id": r["id"], "deleted": r["ts"]})
    return out


def print_from_backups(print_id: int) -> Optional[dict]:
    """A print removed before the trash existed: its row from the newest automatic backup that still has it."""
    for b in db.list_backups():
        path = db.DATA_DIR / b["name"]
        if path.suffix != ".db":
            continue
        try:
            src = sqlite3.connect(f"file:{path}?mode=ro", uri=True)
            src.row_factory = sqlite3.Row
            r = src.execute("SELECT * FROM prints WHERE id = ?", (print_id,)).fetchone()
            src.close()
        except sqlite3.Error:
            continue
        if r:
            return dict(r)
    return None


# the picture of a print: the plate image the slicer puts into the print file (Metadata/plate_N.png, and a small one
# when there is), saved when the file is read for the amounts. Found by the printer's job, else by the file name
# (the same file printed again, also when its file could not be read that time)
THUMBS = db.DATA_DIR / "thumbs"
THUMBS_MAX = 800        # files; the oldest go first


def _tkey(kind: str, s: str) -> str:
    return kind + "-" + hashlib.sha1(s.encode("utf-8", "replace")).hexdigest()[:20]


def _tasked(task) -> str:
    """The job id of a print, "" when there is none: "0" stands for many prints (printed from the SD card)."""
    task = str(task or "").split("|")[0]
    return "" if task in ("", "0") else task


def save_thumb(task: str, name: str, big: Optional[bytes], small: Optional[bytes] = None, print_id: int = 0) -> None:
    """Keeps the plate picture under the job id and the file name (a running print), or the recorded print's id."""
    if not big:
        return
    try:
        THUMBS.mkdir(parents=True, exist_ok=True)
        task = _tasked(task)
        for key in {_tkey("t", task) if task else "", _tkey("n", name) if name else "", "p-%d" % print_id if print_id else ""} - {""}:
            jsonfile.write(THUMBS / f"{key}.png", big)
            if small:
                jsonfile.write(THUMBS / f"{key}-s.png", small)
            elif (THUMBS / f"{key}-s.png").exists():
                (THUMBS / f"{key}-s.png").unlink()
        files = sorted(THUMBS.glob("*.png"), key=lambda p: p.stat().st_mtime)
        for p in files[:max(0, len(files) - THUMBS_MAX)]:
            p.unlink()
    except OSError:
        pass


def own_thumb(print_id: int, task: str) -> None:
    """A recorded print from the SD card or the LAN ("local:…") gets a picture of its own: the next one of this name, another plate
    or another file, has the same key. From its file in the print archive; without one the picture kept under the job."""
    from . import archive, printerfiles
    key = _tkey("t", task)
    try:
        with db.session() as conn:
            r = conn.execute("SELECT archive, plate FROM prints WHERE id = ?", (print_id,)).fetchone()
        f = archive.path(r["archive"]) if r and r["archive"] else None
        if f:       # the job may be that of two printers at once, each with a file of its own
            with zipfile.ZipFile(f) as z:
                return save_thumb("", "", *printerfiles.plate_pngs(z, r["plate"]), print_id=print_id)
        for end in ("-s.png", ".png"):
            if (THUMBS / f"{key}{end}").exists():
                os.replace(THUMBS / f"{key}{end}", THUMBS / f"p-{print_id}{end}")
    except (OSError, ValueError, zipfile.BadZipFile, sqlite3.Error):        # a picture is never worth holding up the watcher
        pass


def print_ids(conn: sqlite3.Connection) -> tuple:
    """(which print has which id, removed ones in the trash included; the highest id given out so far)."""
    rows = [dict(r) for r in conn.execute("SELECT id, task, ts FROM prints")]
    rows += [{**json.loads(r["row"]), "id": r["id"]} for r in conn.execute("SELECT id, row FROM prints_trash")]
    ids = {r["id"]: _tasked(r.get("task")) or r.get("ts") for r in rows}
    seq = conn.execute("SELECT seq FROM sqlite_sequence WHERE name = 'prints'").fetchone()
    return ids, max([seq[0] if seq else 0, *ids])


def top_thumb() -> int:
    """The highest id of a print with a picture (p-<id>.png)."""
    return max((int(m[1]) for f in THUMBS.glob("p-*.png") if (m := re.match(r"p-(\d+)", f.name))), default=0)


def drop_thumbs(before: dict, after: dict) -> None:
    """After a restore: the pictures kept under the id of a print (p-<id>.png) that is another print now."""
    for f in THUMBS.glob("p-*.png"):
        m = re.match(r"p-(\d+)", f.name)
        i = int(m.group(1)) if m else 0
        if i in after and before.get(i) != after[i]:
            f.unlink(missing_ok=True)


def thumb_file(row: dict, small: bool = True):
    """The picture of a recorded print (row: task, name, file), the small one if there is one; None if there is none."""
    from . import bambu
    task = _tasked(row.get("task"))
    file = row.get("file") or ""
    for key in ("p-%d" % row["id"] if row.get("id") else "", _tkey("t", task) if task else "",
                _tkey("n", file) if file else "", _tkey("n", bambu._bare(file)) if file else ""):
        if not key:
            continue
        for p in ((THUMBS / f"{key}-s.png", THUMBS / f"{key}.png") if small else (THUMBS / f"{key}.png",)):
            if p.is_file():
                return p
    return None


def _archived(row: dict) -> dict:
    """The print's file in the print archive (its id, the plate printed), if it is still there."""
    from . import archive
    sha = row.get("archive")
    return {"archive": sha if sha and archive.path(sha) else None, "plate": row.get("plate")}


def _pictured(row: dict, p: dict) -> bool:
    """Is there a picture of this print? p: with _archived(). Those of old prints made room (THUMBS_MAX), their print file
    still has it (api/prints.print_thumb)."""
    return thumb_file(row) is not None or bool(p["archive"] and p["plate"]) and _in_file(p["archive"], p["plate"])


@functools.lru_cache(2000)
def _in_file(sha: str, plate: int) -> bool:
    """Has this archived print file (always the same under its id) a picture of the plate?"""
    from . import archive
    try:
        with zipfile.ZipFile(archive.path(sha)) as z:
            names = set(z.namelist())       # as printerfiles.plate_pngs: a plate of this file does not show the picture of another
            return f"Metadata/plate_{plate}.png" in names or "Metadata/plate_1.png" in names and f"Metadata/plate_{plate}.gcode" not in names
    except (OSError, ValueError, TypeError, AttributeError, EOFError, zipfile.BadZipFile):
        return False


def _months(n: int = 12) -> list:
    d = date.today().replace(day=1)
    out = []
    for _ in range(n):
        out.append(d.strftime("%Y-%m"))
        d = (d - timedelta(days=1)).replace(day=1)
    return out[::-1]


def _day(v) -> str:
    """A YYYY-MM-DD date from the query, or "" when missing or not a date."""
    try:
        return date.fromisoformat(str(v or "")[:10]).isoformat()
    except ValueError:
        return ""


def period(frm: str = "", to: str = "") -> tuple:
    """#86: the chosen time range as (from, to) days; empty from = everything, empty to = today."""
    frm, to = _day(frm), _day(to) or date.today().isoformat()
    if frm and frm > to:
        frm, to = to, frm
    return frm, to


def _month_span(first: str, last: str) -> list:
    """All months from first to last (YYYY-MM), at most the last 10 years."""
    out, y, m = [], int(first[:4]), int(first[5:7])
    while f"{y:04d}-{m:02d}" <= last:
        out.append(f"{y:04d}-{m:02d}")
        y, m = (y + 1, 1) if m == 12 else (y, m + 1)
    return out[-120:]


def so_far(conn: sqlite3.Connection) -> dict:
    """Everything printed with PixxelSpool until now, for the New Year greeting (news.py): prints, grams, and the
    filaments used most."""
    rows = conn.execute("SELECT grams, detail FROM prints").fetchall()
    per: dict = {}
    for r in rows:
        try:
            detail = json.loads(r["detail"] or "[]")
        except ValueError:
            continue
        for d in detail:
            sp = conn.execute("SELECT product_id FROM spools WHERE id = ?", (d["spool_id"],)).fetchone() if d.get("spool_id") else None
            pid = sp["product_id"] if sp else d.get("product_id")
            if pid and (d.get("grams") or 0) > 0:
                per[pid] = per.get(pid, 0) + d["grams"]
    top = [conn.execute("SELECT p.color_name, p.name_en, p.name_de, p.hex, p.colors, l.name AS line FROM products p JOIN lines l ON l.id = p.line_id WHERE p.id = ?", (pid,)).fetchone()
           for pid in sorted(per, key=lambda k: -per[k])[:8]]
    return {"prints": len(rows), "grams": round(sum(r["grams"] or 0 for r in rows)), "top": [dict(t) for t in top if t]}


def overview(conn: sqlite3.Connection, frm: str = "", to: str = "", printer: str = "") -> dict:
    """Data for the statistics tab: stock (now), and for the chosen time range (#86; default the last 12 months)
    usage/cost/spending per month, recent prints and totals. printer: usage, cost and prints of that printer only
    (stock and spending belong to no printer; this_month and prints_all of the overview are always of all)."""
    from . import amsdry, energy
    try:
        energy.fill(conn)
        fill_costs(conn)
        conn.commit()       # from here on it only reads: adding everything up takes a while, nobody has to wait for it to write
    except sqlite3.OperationalError as e:
        if not db.cannot_write(e):
            raise
        conn.rollback()     # no room: the costs are filled in another time, the page shows what there is
    w, a = _pf(printer)
    custom = bool(_day(frm) or _day(to))
    frm, to = period(frm, to)
    # prints.ts is "YYYY-MM-DD HH:MM:SS". STA-4: the default range is the 12 months of the bars, for the lists and totals too
    lo, hi = frm or ("0000-00-00" if custom else _months()[0] + "-01"), to + " 99"
    spools = [dict(r) for r in conn.execute(SPOOL_SELECT)]
    active = [s for s in spools if s["status"] != "empty"]
    by_mat: dict = {}
    rest_g = value = rest_m = 0.0
    priced = 0
    for s in active:
        mat = {"SUPPORT": "Support", "SONSTIGES": "Other", "OTHER": "Other", "": "Other"}.get(db.material(s["line"]), db.material(s["line"]))
        frac = (s["remain_pct"] if s["remain_pct"] is not None else 100) / 100
        g = _net(s) * frac
        m = by_mat.setdefault(mat, {"material": mat, "spools": 0, "grams": 0.0, "m": 0.0})
        long = g * lengths.per_gram(s["line"], s.get("brand"))
        m["spools"] += 1
        m["grams"] += g
        m["m"] += long
        rest_g += g
        rest_m += long
        p = _price(s)
        if p is not None:
            value += p * frac
            priced += 1
    # Usage per month (grams and cost) from the recorded prints. The remaining-percent history is not used here:
    # weighing, corrections and values reported when a spool is loaded would count as printed filament.
    # Months before PixxelSpool was used (no print recorded, no spool received yet) are left out, so a new
    # installation does not show a year of empty bars.
    first = [str(r[0])[:7] for r in conn.execute("SELECT MIN(ts) FROM prints UNION ALL SELECT MIN(received_at) FROM spools UNION ALL SELECT MIN(ts) FROM dryings") if r[0]]
    start = min(first) if first else date.today().strftime("%Y-%m")
    span = _month_span(max(start, frm[:7]) if frm else start, to[:7]) if custom else [m for m in _months() if m >= start]
    months = {m: {"month": m, "grams": 0.0, "cost": 0.0, "spent": 0.0, "prints": 0, "unpriced": 0, "kwh": 0.0, "power": 0.0, "m": 0.0} for m in span}
    dry = amsdry.overview(conn, lo, hi, w, a)       # drying in the AMS: electricity of its own
    # STA-7: unpriced = prints with filament but without a cost (a spool without a price): the cost is more than shown
    for r in conn.execute("SELECT substr(ts, 1, 7) AS m, COALESCE(SUM(grams), 0) AS g, COALESCE(SUM(cost), 0) AS c, "
                          "SUM(CASE WHEN cost IS NULL AND grams > 0 THEN 1 ELSE 0 END) AS u, COALESCE(SUM(kwh), 0) AS kwh, COALESCE(SUM(power_cost), 0) AS pw FROM prints WHERE ts >= ? AND ts <= ?" + w + " GROUP BY m", (lo, hi, *a)):
        if r["m"] in months:
            months[r["m"]]["grams"] += r["g"]
            months[r["m"]]["cost"] += r["c"]
            months[r["m"]]["unpriced"] += r["u"] or 0
            months[r["m"]]["kwh"] += r["kwh"]
            months[r["m"]]["power"] += r["pw"]
    for k, v in dry.pop("months").items():
        if k in months:
            months[k].update(dry_kwh=round(v["kwh"], 3), dry_power=round(v["power"], 2), dryings=v["count"])
    # Spending: spool prices by month received
    for s in spools:
        d = str(s.get("received_at") or "")
        m, p = d[:7], _price(s)
        if m in months and p is not None and lo <= d <= hi:
            months[m]["spent"] += p
    for r in conn.execute("SELECT substr(ts, 1, 7) AS m, COUNT(*) AS n FROM prints WHERE ts >= ? AND ts <= ?" + w + " GROUP BY m", (lo, hi, *a)):
        if r["m"] in months:
            months[r["m"]]["prints"] = r["n"]
    first, ago = _first_printer(), (datetime.now() - timedelta(days=30)).strftime("%Y-%m-%d %H:%M:%S")
    long_all, long_30, long_by = 0.0, 0.0, {}        # metres: of the range and printer chosen, of the last 30 days, per printer
    for ts, name, m in lengths.printed(conn):
        name = name or first or "–"
        if ts >= ago:
            long_30 += m
        if lo <= ts <= hi:
            long_by[name] = long_by.get(name, 0) + m
            if not printer or name == printer:
                long_all += m
                if ts[:7] in months:
                    months[ts[:7]]["m"] += m
    for m in months.values():
        for k in ("grams", "cost", "spent", "kwh", "power", "m"):
            m[k] = round(m[k], {"grams": 0, "kwh": 3, "m": 1}.get(k, 2))
    prints = []
    for r in conn.execute("SELECT * FROM prints WHERE ts >= ? AND ts <= ?" + w + " ORDER BY id DESC LIMIT ?", (lo, hi, *a, 100 if custom else 30)):
        p = dict(r)
        try:
            p["detail"] = _named(conn, json.loads(p["detail"] or "[]"))
        except ValueError:
            p["detail"] = []
        row = dict(p)
        p.update(_recolored(p, p["detail"]))
        p.update(misprints.about(conn, row), **prices.about(conn, row), **_archived(p))
        p["thumb"] = _pictured(row, p)
        prints.append(p)
    tot = conn.execute("SELECT COUNT(*) AS n, COALESCE(SUM(grams), 0) AS g, SUM(cost) AS c, "
                       f"SUM(CASE WHEN {misprints.GOOD} THEN 1 ELSE 0 END) AS ok, SUM(CASE WHEN {misprints.BAD} THEN 1 ELSE 0 END) AS bad, SUM(kwh) AS kwh, SUM(power_cost) AS pw, COUNT(kwh) AS nk FROM prints WHERE ts >= ? AND ts <= ?" + w, (lo, hi, *a)).fetchone()
    # per printer (prints without a printer belong to the first one)
    first = _first_printer()
    by_printer: dict = {}
    for r in conn.execute("SELECT printer, COUNT(*) AS n, COALESCE(SUM(grams), 0) AS g, SUM(cost) AS c, SUM(CASE WHEN cost IS NULL AND grams > 0 THEN 1 ELSE 0 END) AS u "
                          "FROM prints WHERE ts >= ? AND ts <= ? GROUP BY printer", (lo, hi)):
        name = r["printer"] or first or "–"
        b = by_printer.setdefault(name, {"printer": name, "count": 0, "grams": 0.0, "cost": None, "unpriced": 0})
        b["count"] += r["n"]
        b["unpriced"] += r["u"] or 0
        b["grams"] += r["g"]
        if r["c"] is not None:
            b["cost"] = round((b["cost"] or 0) + r["c"], 2)
    for p in prints:
        p["printer"] = p.get("printer") or first
    since30 = (datetime.now() - timedelta(days=30)).strftime("%Y-%m-%d")
    used30 = sum(v["grams"] for k, v in months.items() if k >= since30[:7])
    # overview: the colors in stock (one entry per spool, the ring draws them by hue), how the spools stand, and how
    # long the stock lasts at the usage of the last 90 days (all printers)
    since90 = (datetime.now() - timedelta(days=90)).strftime("%Y-%m-%d")
    first90 = conn.execute("SELECT MIN(ts) FROM prints").fetchone()[0]
    span90 = max(14, min(90, (datetime.now() - datetime.fromisoformat(str(first90)[:19])).days)) if first90 else 90      # as insights.consumption
    used90 = 90 / span90 * conn.execute("SELECT COALESCE(SUM(grams), 0) FROM prints WHERE ts >= ?", (since90,)).fetchone()[0]
    g6 = {r[0]: r[1] or 0 for r in conn.execute("SELECT substr(ts, 1, 7), SUM(grams) FROM prints WHERE ts >= ? GROUP BY 1", (_months(6)[0] + "-01",))}
    colors = [{"id": s["id"], "hex": s.get("hex"), "colors": s.get("colors"), "name_de": s.get("name_de"), "name_en": s.get("name_en"),
               "color_name": s.get("color_name"), "line": s.get("line"), "is_refill": s.get("is_refill"), "pid": s.get("product_id"),
               "g": round(_net(s) * ((s["remain_pct"] if s["remain_pct"] is not None else 100) / 100))} for s in active]
    state = {"stored": sum(1 for s in active if s["status"] == "stored"), "in_ams": sum(1 for s in active if s["status"] == "in_use" and s.get("ams_slot")),
             "out": sum(1 for s in active if s["status"] == "in_use" and not s.get("ams_slot")),
             "opened": sum(1 for s in active if s.get("opened_at")), "refill": sum(1 for s in active if s.get("is_refill"))}
    return {
        "stock": {"spools": len(active), "grams": round(rest_g), "value": round(value, 2), "priced": priced,
                  "m": round(rest_m, 1), "materials": sorted(({**m, "grams": round(m["grams"]), "m": round(m["m"], 1)} for m in by_mat.values()), key=lambda x: -x["grams"]),
                  "empty_total": sum(1 for s in spools if s["status"] == "empty"),
                  "colors": colors, "state": state,
                  "per_month": round(used90 / 3), "reach_months": round(rest_g / (used90 / 3), 1) if used90 >= 50 else None,
                  # STA-12: the bars of that card: the last 6 months of all printers, whatever range or printer is chosen
                  "months6": [{"month": m, "grams": round(g6.get(m, 0))} for m in _months(6)]},
        "months": list(months.values()),
        "prints": prints,
        "prints_total": {"count": tot["n"], "ok": tot["ok"] or 0, "failed": tot["bad"] or 0, "grams": round(tot["g"]), "m": round(long_all, 1), "cost": round(tot["c"], 2) if tot["c"] is not None else None,
                         # electricity: of the prints that were measured (energy.py), None when there is none
                         "kwh": round(tot["kwh"], 3) if tot["nk"] else None, "power": round(tot["pw"], 2) if tot["pw"] is not None else None, "measured": tot["nk"]},
        "dry": dry, "dry_all": amsdry.total(conn),
        "kwh_avg": energy.average(conn, lo, hi, w, a),      # what a kWh really cost, with a price that changes
        "used_month": round(used30),
        "projects": projects(conn, lo, hi, printer),
        "misprints": misprints.overview(conn, lo, hi, w, a),
        "filaments": filaments(conn, lo, hi, printer),
        "price_history": price_history(conn, lo, hi),
        "range": {"from": frm, "to": to, "custom": custom},
        "this_month": dict(conn.execute("SELECT COUNT(*) AS prints, COALESCE(SUM(grams), 0) AS grams, SUM(cost) AS cost, SUM(CASE WHEN cost IS NULL AND grams > 0 THEN 1 ELSE 0 END) AS unpriced FROM prints "
                                        "WHERE ts >= datetime('now', 'localtime', '-30 days')").fetchone()) | {"m": round(long_30, 1)},
        "prints_all": dict(conn.execute("SELECT COUNT(*) AS count, SUM(cost) AS cost, SUM(kwh) AS kwh, SUM(power_cost) AS power, SUM(CASE WHEN cost IS NULL AND grams > 0 THEN 1 ELSE 0 END) AS unpriced FROM prints").fetchone()),
        "trash": conn.execute("SELECT COUNT(*) FROM prints_trash WHERE ts >= datetime('now', 'localtime', ?)", (TRASH_DAYS,)).fetchone()[0],
        # two printers: printers that printed anything (for the filter), the first one also for prints without a name
        "printers": sorted({r[0] or first for r in conn.execute("SELECT printer FROM prints UNION SELECT printer FROM dryings")} - {""}),
        "printer": printer,
        "by_printer": sorted(({**b, "grams": round(b["grams"]), "m": round(long_by.get(b["printer"], 0), 1)} for b in by_printer.values()), key=lambda b: -b["grams"])
        if len(by_printer) > 1 else [],
    }
