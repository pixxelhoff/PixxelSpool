"""Electricity of a print, from a plug with a meter in Home Assistant (Bambu Lab printers do not report theirs).

A sensor in kWh is chosen per printer (option "meters"). While a print runs its growth is added up in the table "energy",
so a restart of PixxelSpool or a meter that starts at 0 again does not spoil it; at the end the sum goes to the print
with the price per kWh of that day (prints.kwh, prints.power_cost). A print whose start was not seen gets none.

A price that changes during the day comes from an entity in Home Assistant (option "kwh_entity"). Then every step of the meter
costs what a kWh cost since the step before, weighted by time: a meter that moves once an hour may have two prices in one step.
The price entered by hand counts while the entity does not answer.
"""
from __future__ import annotations

import logging
import math
import re
import sqlite3
import time
import unicodedata
from typing import NamedTuple, Optional

log = logging.getLogger("energy")
UNITS = {"Wh": 0.001, "kWh": 1.0, "MWh": 1000.0}
MAX_KW = 4.0            # more than a plug can deliver: such a jump is the meter's, not the printer's
PRICE_KEEP_S = 2 * 3600     # an entity that does not answer: its last price counts this long
PRICE_STEP_S = 300          # how often the time at an unchanged price is written down
PRICE_GAP_S = 2 * PRICE_STEP_S      # longer than this without a look: what a kWh cost meanwhile is not known
HUNDREDTHS = {"ct", "cent", "cents", "c", "¢", "øre", "öre", "ore", "p", "pence", "gr", "hal"}
COINS = {"kr", "kr.", "zł", "kč", "ft", "lei", "fr", "fr.", "лв"}
START_PCT = 3           # up to here a print counts from its start (Home Assistant was not ready the moment it began)


def kwh(state: Optional[dict]) -> Optional[float]:
    """The reading of an energy sensor in kWh, None when there is none."""
    k = UNITS.get(str(((state or {}).get("attributes") or {}).get("unit_of_measurement") or ""))
    try:
        v = float((state or {}).get("state"))
    except (TypeError, ValueError):
        return None
    return round(v * k, 5) if k and 0 <= v < 1e12 else None


def meters(states: list) -> list:
    """Energy sensors for the pickers in the options."""
    out = []
    for st in states:
        a = st.get("attributes") or {}
        if st["entity_id"].startswith("sensor.") and a.get("unit_of_measurement") in UNITS and a.get("device_class") == "energy":
            out.append({"entity": st["entity_id"], "name": str(a.get("friendly_name") or st["entity_id"]), "state": st.get("state"),
                        "unit": a["unit_of_measurement"]})
    return sorted(out, key=lambda x: x["name"].lower())


def per_kwh(state: Optional[dict]) -> Optional[float]:
    """The price of a kWh from a price entity ("EUR/kWh", "ct/kWh", "€/MWh" …), None when it is none. It can be below 0."""
    unit = str(((state or {}).get("attributes") or {}).get("unit_of_measurement") or "").strip()
    m = re.fullmatch(r"(\S+?)\s*/\s*([kKM]?)[Ww][Hh]", unit)
    if not m:
        return None
    coin, big = m.groups()
    small = coin.lower() in HUNDREDTHS
    # not "g/kWh" and "gCO2eq/kWh"
    if not (small or coin.lower() in COINS or re.fullmatch("[A-Z]{3}", coin) or any(unicodedata.category(c) == "Sc" for c in coin)):
        return None
    try:
        v = float((state or {}).get("state"))
    except (TypeError, ValueError):
        return None
    v = v / (100 if small else 1) * {"": 1000, "M": 0.001}.get(big, 1)
    return round(v, 6) if math.isfinite(v) and abs(v) < 1e6 else None


def tariffs(states: list) -> list:
    """Price entities for the picker in the options."""
    out = []
    for st in states:
        a = st.get("attributes") or {}
        if st["entity_id"].split(".")[0] in ("sensor", "input_number", "number") and per_kwh(st) is not None:
            out.append({"entity": st["entity_id"], "name": str(a.get("friendly_name") or st["entity_id"]), "state": st.get("state"),
                        "unit": a["unit_of_measurement"]})
    return sorted(out, key=lambda x: x["name"].lower())


_heard: dict = {"entity": "", "price": None, "at": 0.0}     # the last price Home Assistant gave


def heard(entity: str, value: Optional[float], now: Optional[float] = None) -> None:
    """The price entity was read. None: it has no price right now, the last one stays."""
    global _heard
    if entity and value is not None:
        _heard = {"entity": entity, "price": value, "at": now or time.time()}


def rate(now: Optional[float] = None) -> Optional[float]:
    """What a kWh costs right now: as the entity says, else as entered. None: not known."""
    from . import settings
    now, h, ent = now or time.time(), _heard, settings.load().get("kwh_entity")
    if ent and h["entity"] == ent and now - h["at"] <= PRICE_KEEP_S:
        return h["price"]
    return price() or None


def weigh(conn: sqlite3.Connection, table: str, r: sqlite3.Row, now: float, moved: bool = False) -> Optional[float]:
    """Note how long a kWh has cost how much since the last step of the meter; table: "energy" or "dryings", r: its row.
    moved: the meter made a step, the answer is what a kWh of it cost (None: not known) and the next one begins."""
    p, old, at, s, secs = rate(now), r["rate"], r["rated"], r["rate_sum"], r["rate_s"]
    if p is not None:
        gone = max(0.0, now - at) if old is not None else 0.0
        if not moved and old == p and gone < PRICE_STEP_S:
            return None         # not a write every few seconds
        if old is not None:     # the old price counted until now; after a gap nobody knows when it changed
            s, secs = s + gone * (old if gone <= PRICE_GAP_S else (old + p) / 2), secs + gone
        old, at = p, now
    elif not moved:
        return None
    step = s / secs if secs > 0 else p
    if moved:
        s = secs = 0.0
    key = "printer" if table == "energy" else "id"
    conn.execute(f"UPDATE {table} SET rate = ?, rated = ?, rate_sum = ?, rate_s = ? WHERE {key} = ?", (old, at, s, secs, r[key]))
    return step


class Used(NamedTuple):
    kwh: float
    cost: Optional[float]


def total(r: sqlite3.Row) -> Used:
    """What a print or a drying used and what that cost. r: its row, with "used", "cost", "priced" (the kWh with a price) and "rate"."""
    from . import settings
    used = round(r["used"], 4)
    if not settings.load().get("kwh_entity"):       # one price for all of it
        return Used(used, round(used * p, 4) if (p := price()) else None)
    if r["priced"] > r["used"] * 0.02:              # what had no price costs as much as the rest
        return Used(used, round(r["cost"] / r["priced"] * r["used"], 4))
    return Used(used, round(used * p, 4) if (p := r["rate"] if r["rate"] is not None else rate()) is not None else None)


def grown(last: float, value: float, secs: float, name: str) -> Optional[float]:
    """What a meter grew by between two readings, None when it has not moved."""
    if value == last or last - 0.5 < value < last and value >= last * 0.5:
        return None     # nothing used; a small step back is an older reading that came late, or rounding
    d = value - last
    if d < 0:           # a meter that began again at 0 (a new day, a power cut)
        d = value if value < last * 0.5 else 0.0
    if d > MAX_KW * max(0.0, secs) / 3600 + 0.05:
        log.info("Meter of %s jumped by %.2f kWh: not counted", name, d)
        return 0.0
    return d


def count(conn: sqlite3.Connection, pid: str, task: str, entity: str, value: Optional[float], begin: bool, now: Optional[float] = None) -> None:
    """A reading during the print. begin: the print is at its start, so it may be counted from here."""
    now = now or time.time()
    r = conn.execute("SELECT * FROM energy WHERE printer = ?", (pid,)).fetchone()
    if r and (r["task"] != task or r["entity"] != entity):
        conn.execute("DELETE FROM energy WHERE printer = ?", (pid,))
        r = None
    if value is None:
        return
    if not r:
        if begin:
            conn.execute("INSERT INTO energy (printer, task, entity, last, used, at, rate, rated) VALUES (?, ?, ?, ?, 0, ?, ?, ?)",
                         (pid, task, entity, value, now, rate(now), now))
        return
    d = grown(r["last"], value, now - r["at"], pid)
    p = weigh(conn, "energy", r, now, d is not None)
    if d is None:
        return
    conn.execute("UPDATE energy SET last = ?, used = used + ?, at = ?, cost = cost + ?, priced = priced + ? WHERE printer = ?",
                 (value, d, now, d * (p or 0), 0 if p is None else d, pid))


def finish(conn: sqlite3.Connection, pid: str, task: str) -> Optional[Used]:
    """The print is over: what it used, None when its start was not seen or the meter never moved."""
    r = conn.execute("SELECT * FROM energy WHERE printer = ?", (pid,)).fetchone()
    conn.execute("DELETE FROM energy WHERE printer = ?", (pid,))
    return total(r) if r and r["task"] == task and r["used"] > 0 else None


def price() -> float:
    """The price of a kWh as entered by hand, 0: none."""
    from . import settings
    return float(settings.load().get("kwh_price") or 0)


def book(conn: sqlite3.Connection, print_id: int, used: Used) -> None:
    conn.execute("UPDATE prints SET kwh = ?, power_cost = ? WHERE id = ?", (used.kwh, used.cost, print_id))


def average(conn: sqlite3.Connection, lo: str, hi: str, cond: str = "", args: tuple = ()) -> Optional[float]:
    """What a kWh really cost in a time range, over all prints and dryings that have a cost."""
    r = conn.execute("SELECT SUM(c) AS c, SUM(k) AS k FROM (" + " UNION ALL ".join(
        f"SELECT power_cost AS c, kwh AS k FROM {t} WHERE power_cost IS NOT NULL AND ts >= ? AND ts <= ?{cond}" for t in ("prints", "dryings")) + ")",
        (lo, hi, *args) * 2).fetchone()
    return round(r["c"] / r["k"], 4) if r["k"] else None


def fill(conn: sqlite3.Connection) -> None:
    """Prints and dryings measured before a price was entered get their cost with the first one."""
    p = price()
    for t in ("prints", "dryings") if p else ():
        # looked for first: an UPDATE takes the write lock, also when there is nothing to do
        if conn.execute(f"SELECT 1 FROM {t} WHERE kwh IS NOT NULL AND power_cost IS NULL LIMIT 1").fetchone():
            conn.execute(f"UPDATE {t} SET power_cost = ROUND(kwh * ?, 4) WHERE kwh IS NOT NULL AND power_cost IS NULL", (p,))
