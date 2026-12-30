"""Drying in the AMS: when it ran, and its electricity (the printers report neither afterwards).

One row per drying in the table "dryings", also without a meter (then only when and how long). An AMS with a power supply
of its own has a meter of its own (option "ams_meters": {"p1:0": "sensor.…"}). An AMS the printer powers hangs on the
printer's meter: what the printer uses idle (learned while it does nothing, table "energy_idle") is taken off. While a
print runs on the same meter the two cannot be told apart: the drying counts with its usual power then (est = 1), and the
print gets that much less.

The spools that lay in it the whole time (the first minutes may still change them) count as dried afterwards when it was
hot and long enough for their material (bambu.dried).
"""
from __future__ import annotations

import json
import sqlite3
import time
from typing import Callable, Optional

from . import bambu, db, energy, settings
from .logic import SPOOL_SELECT

STEP_S = 60             # how often a running drying is written down
IDLE_S = 300            # and the idle use of a printer
REST_S = 900            # after a print, a drying or with a heater on, a printer counts as idle only after this time
GAP_S = 900             # not seen for longer: how it went on meanwhile is not known
IDLE_H, IDLE_KEEP_H = 3, 72     # hours until the idle use counts, and how many it looks back
IDLE_MAX_KW = 0.1
MIN_MIN = 3             # shorter: switched on and off again
LOAD_S = 600            # so long after its start a spool may still be put in


def _stamp(t: float) -> str:
    return time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(t))


def idle_kw(conn: sqlite3.Connection, pid: str, entity: str) -> Optional[float]:
    r = conn.execute("SELECT * FROM energy_idle WHERE printer = ?", (pid,)).fetchone()
    return min(IDLE_MAX_KW, r["kwh"] / r["hours"]) if r and r["entity"] == entity and r["hours"] >= IDLE_H else None


def usual_kw(conn: sqlite3.Connection, r: sqlite3.Row) -> Optional[float]:
    """What this AMS takes while drying: from this drying as far as nothing was printed, else from its last ones."""
    if r["clean_h"] >= 0.5:
        return r["clean_kwh"] / r["clean_h"]
    k = conn.execute("SELECT SUM(clean_kwh) AS k, SUM(clean_h) AS h FROM (SELECT clean_kwh, clean_h FROM dryings WHERE pid = ? AND unit = ? "
                     "AND clean_h > 0 ORDER BY id DESC LIMIT 5)", (r["pid"], r["unit"])).fetchone()
    return k["k"] / k["h"] if k["h"] and k["h"] >= 0.5 else None


def _inside(conn: sqlite3.Connection, pid: str, ams: str) -> list:
    return [r[0] for r in conn.execute("SELECT id FROM spools WHERE printer_id = ? AND status != 'empty' AND (ams_slot = ? OR substr(ams_slot, 1, ?) = ?) ORDER BY ams_slot",
                                       (pid, ams, len(ams) + 3, ams + " · "))]


class Watch:
    """Follows the dryings of all printers; look() at every pass of the notices thread."""

    def __init__(self, reading: Callable[[str], Optional[float]], fresh: Callable[[str], Optional[float]]):
        """reading(key): the last known value of a meter ("p1", "p1:0"); fresh(entity): asked just now."""
        self.reading, self.fresh = reading, fresh
        self._on: dict = {}         # printer -> its units drying at the last look
        self._print: dict = {}      # printer -> it printed then
        self._at: dict = {}         # printer -> when that was written
        self._busy: dict = {}       # printer -> when it last did anything
        self._done: list = []       # the dryings that ended, for the notices (take)

    def take(self) -> list:
        """The dryings with spools in them that ended since: {"id", "ams", "printer", "dried": [spool], "not": [spool]}."""
        out, self._done = self._done, []
        return out

    def forget(self, conn: sqlite3.Connection, pid: str) -> None:
        for d in (self._on, self._print, self._at, self._busy):
            d.pop(pid, None)
        conn.execute("DELETE FROM energy_idle WHERE printer = ?", (pid,))
        for r in conn.execute("SELECT * FROM dryings WHERE pid = ? AND ended IS NULL", (pid,)).fetchall():
            self._end(conn, r, r["seen"])
        conn.execute("UPDATE dryings SET pid = '' WHERE pid = ?", (pid,))      # the same printer added again gets the same id

    def anew(self) -> None:
        """A backup was restored, see watcher.Watcher.anew."""
        for d in (self._on, self._print, self._at, self._busy, self._done):
            d.clear()

    def look(self, conn: sqlite3.Connection, pid: str, name: str, p: dict, printing: bool, now: Optional[float] = None) -> bool:
        """True when a drying began or ended."""
        now = now or time.time()
        units = {u["unit"]: u for u in bambu.dry_units(p)}
        on, before = {k for k, u in units.items() if u["drying"]}, self._on.get(pid)
        edge = before is not None and (on != before or printing != self._print.get(pid))
        if on or printing or bambu.heating(p):
            self._busy[pid] = now
        if before is not None and not edge and 0 <= now - self._at.get(pid, 0) < (STEP_S if on else IDLE_S):
            return False
        self._on[pid], self._print[pid], self._at[pid] = on, printing, now
        st = settings.load()
        main, own = (st.get("meters") or {}).get(pid) or "", st.get("ams_meters") or {}
        got: dict = {}

        def value(key: str, ent: str) -> Optional[float]:
            if ent not in got:
                got[ent] = (self.fresh(ent) if edge else None)
                if got[ent] is None:
                    got[ent] = self.reading(key)
            return got[ent]

        rows = conn.execute("SELECT * FROM dryings WHERE pid = ? AND ended IS NULL", (pid,)).fetchall()
        meter = {}
        for uid in {r["unit"] for r in rows} | on:
            key = f"{pid}:{uid}"
            ent = own.get(key) or ("" if (units.get(uid) or {}).get("own") else main)
            meter[uid] = (ent, value(key if own.get(key) else pid, ent) if ent else None)
        self._count(conn, pid, rows, meter, main, printing, now)
        new, stale = False, set()
        for r in rows:
            r = conn.execute("SELECT * FROM dryings WHERE id = ?", (r["id"],)).fetchone()
            over = r["seen"] + r["left_min"] * 60
            if r["unit"] in on and now - r["seen"] > GAP_S and now > over + GAP_S:      # its time ran out unseen: what dries now is another one
                self._end(conn, r, over)
                stale.add(r["unit"])
            elif r["unit"] in on:
                ids, had = _inside(conn, pid, r["ams"]), json.loads(r["spools"])
                conn.execute("UPDATE dryings SET seen = ?, left_min = ?, spools = ? WHERE id = ?",
                             (now, units[r["unit"]]["drying"]["min"], json.dumps(ids if now - r["start"] <= LOAD_S else [i for i in had if i in ids]), r["id"]))
            else:
                self._end(conn, r, now if now - r["seen"] <= GAP_S else min(now, over))
                new = True
        for uid in on - {r["unit"] for r in rows} | stale:
            u, (ent, v) = units[uid], meter[uid]
            d = u["drying"]
            # seen from its start: it did not run at the last look, or hardly any of the time set is over
            late = (before is None or uid in stale) and not (d.get("set") and d["set"] - d["min"] <= 5)
            conn.execute("INSERT INTO dryings (ts, start, seen, pid, printer, unit, ams, temp, filament, left_min, entity, last, at, printing, late, spools) "
                         "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                         (_stamp(now), now, now, pid, name, uid, u["name"], d["temp"], d["filament"][:40], d["min"], ent, v, now, int(printing), int(late), json.dumps(_inside(conn, pid, u["name"]))))
            new = True
        if not on and main and now - self._busy.get(pid, self._busy.setdefault(pid, now)) > REST_S:
            self._idle(conn, pid, main, value(pid, main), now)
        return new

    def _count(self, conn: sqlite3.Connection, pid: str, rows: list, meter: dict, main: str, printing: bool, now: float) -> None:
        """What the meters grew by since the last look goes to the dryings that ran."""
        for ent in {e for e, _ in meter.values() if e}:
            same = [r for r in rows if meter[r["unit"]][0] == ent]
            v = next((x for e, x in meter.values() if e == ent), None)
            for r in [r for r in same if r["entity"] != ent or r["last"] is None]:      # its meter was chosen (or answers) only now
                conn.execute("UPDATE dryings SET entity = ?, last = ?, at = ?, printing = ?, late = CASE WHEN ? - start > 300 THEN 1 ELSE late END WHERE id = ?",
                             (ent, v, now, int(printing), now, r["id"]))
            same = [r for r in same if r["entity"] == ent and r["last"] is not None]
            if not same:
                continue
            ids = [r["id"] for r in same]
            marks = ",".join("?" * len(ids))
            if v is None:       # no answer: what comes later belongs to this time as well
                if printing:
                    conn.execute(f"UPDATE dryings SET printing = 1 WHERE id IN ({marks})", ids)
                continue
            for r in same:
                secs = max(0.0, now - r["at"])
                d = energy.grown(r["last"], v, secs, r["ams"])
                p = energy.weigh(conn, "dryings", r, now, d is not None or bool(r["printing"]) != printing)
                if d is None and bool(r["printing"]) == printing:
                    continue        # not moved yet
                part, hours, n = d or 0.0, secs / 3600, len(same)
                est, clean = int(now - r["seen"] > GAP_S), False
                ran = min(hours, (r["seen"] - r["at"]) / 3600 + r["left_min"] / 60)      # not after its end
                if ent == main and r["printing"]:
                    kw, est = usual_kw(conn, r), 1
                    part = min(part / n, max(0.0, (kw or 0) * ran))
                    conn.execute("UPDATE energy SET used = used - ?, cost = cost - ?, priced = priced - ? WHERE printer = ?",
                                 (part, part * (p or 0), 0 if p is None else part, pid))
                elif ent == main:
                    idle = idle_kw(conn, pid, ent)
                    est, part, clean = int(est or idle is None), max(0.0, part - (idle or 0) * hours) / n, not est
                else:
                    part, clean = part / n, not est
                if now - r["seen"] > GAP_S and not (ent == main and r["printing"]):      # what else ran meanwhile is not known
                    kw = usual_kw(conn, r)
                    part = min(part, kw * ran) if kw else part * (ran / hours if hours else 0)
                conn.execute("UPDATE dryings SET used = used + ?, last = ?, at = ?, printing = ?, est = MAX(est, ?), clean_kwh = clean_kwh + ?, clean_h = clean_h + ?, "
                             "cost = cost + ?, priced = priced + ? WHERE id = ?",
                             (part, r["last"] if d is None else v, now, int(printing), est, part if clean else 0, hours if clean else 0,
                              part * (p or 0), 0 if p is None else part, r["id"]))

    def _end(self, conn: sqlite3.Connection, r: sqlite3.Row, at: float) -> None:
        if at - r["start"] < MIN_MIN * 60:
            conn.execute("DELETE FROM dryings WHERE id = ?", (r["id"],))
            return
        used, cost = energy.total(r) if r["entity"] and r["used"] > 0 else (None, None)
        conn.execute("UPDATE dryings SET ended = ?, minutes = ?, kwh = ?, power_cost = ? WHERE id = ?",
                     (_stamp(at), round((at - r["start"]) / 60), used, cost, r["id"]))
        self._dried(conn, r, at)

    def _dried(self, conn: sqlite3.Connection, r: sqlite3.Row, at: float) -> None:
        out: dict = {True: [], False: []}
        for sid in json.loads(r["spools"]):
            sp = conn.execute(SPOOL_SELECT + " WHERE s.id = ? AND s.status != 'empty'", (sid,)).fetchone()
            if not sp:
                continue
            ok = bambu.dried(db.material(sp["line"]), r["unit"] >= bambu.HT_BASE, r["temp"], (at - r["start"]) / 60)
            out[ok].append(dict(sp))
            if ok:
                conn.execute("UPDATE spools SET dried_at = ? WHERE id = ?", (_stamp(at)[:10], sid))
                conn.execute("INSERT INTO events (spool_id, action, detail) VALUES (?, 'dried', ?)", (sid, r["ams"]))
        if out[True] or out[False]:
            self._done.append({"id": r["id"], "ams": r["ams"], "printer": r["printer"], "dried": out[True], "not": out[False]})

    def _idle(self, conn: sqlite3.Connection, pid: str, ent: str, v: Optional[float], now: float) -> None:
        if v is None:
            return
        r = conn.execute("SELECT * FROM energy_idle WHERE printer = ?", (pid,)).fetchone()
        if not r or r["entity"] != ent:
            conn.execute("INSERT OR REPLACE INTO energy_idle (printer, entity, kwh, hours, last, at) VALUES (?, ?, 0, 0, ?, ?)", (pid, ent, v, now))
            return
        secs = now - r["at"]
        if not 0 < secs <= REST_S:      # something else ran in between
            conn.execute("UPDATE energy_idle SET last = ?, at = ? WHERE printer = ?", (v, now, pid))
            return
        d, h = energy.grown(r["last"], v, secs, pid), r["hours"] + secs / 3600
        k, half = r["kwh"] + (d or 0), 0.5 if h > IDLE_KEEP_H else 1
        conn.execute("UPDATE energy_idle SET kwh = ?, hours = ?, last = ?, at = ? WHERE printer = ?", (k * half, h * half, r["last"] if d is None else v, now, pid))


SUMS = "COUNT(*) AS n, COUNT(kwh) AS nk, SUM(kwh) AS kwh, SUM(power_cost) AS pw, COALESCE(SUM(minutes), 0) AS mins, MAX(late) AS late, SUM(est AND kwh IS NOT NULL) AS est"


def _sum(r: sqlite3.Row) -> dict:
    return {"count": r["n"], "measured": r["nk"], "kwh": round(r["kwh"], 3) if r["nk"] else None, "power": round(r["pw"], 2) if r["pw"] is not None else None, "minutes": r["mins"]}


def overview(conn: sqlite3.Connection, lo: str, hi: str, cond: str = "", args: tuple = ()) -> dict:
    """For the statistics: the finished dryings of a time range added up, per month, and the list with a running one."""
    q = "FROM dryings WHERE ts >= ? AND ts <= ?" + cond
    out = _sum(conn.execute(f"SELECT {SUMS} {q} AND ended IS NOT NULL", (lo, hi, *args)).fetchone())
    out["months"] = {r["m"]: {"kwh": r["kwh"] or 0, "power": r["pw"] or 0, "count": r["n"]}
                     for r in conn.execute(f"SELECT substr(ts, 1, 7) AS m, {SUMS} {q} AND ended IS NOT NULL GROUP BY 1", (lo, hi, *args))}
    out["runs"] = [{**dict(r), "kwh": r["kwh"] if r["ended"] else round(r["used"], 4) or None}
                   for r in conn.execute(f"SELECT id, ts, ended, printer, unit, ams, temp, filament, minutes, left_min, start, kwh, used, power_cost AS power, est, late {q} ORDER BY id DESC LIMIT 200", (lo, hi, *args))]
    return out


def total(conn: sqlite3.Connection) -> dict:
    return _sum(conn.execute(f"SELECT {SUMS} FROM dryings WHERE ended IS NOT NULL").fetchone())
