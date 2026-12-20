"""Spare parts: in stock and mounted in a printer, with the hours they have printed."""
from __future__ import annotations

import re
import sqlite3
from datetime import datetime

from . import orderbook, settings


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


def part_list() -> list:
    return [p for p in settings.load().get("parts") or [] if isinstance(p, dict)]


@settings.changes
def save_part(p: dict) -> dict:
    """A spare part or accessory: new without an id, else changed. {id?, name, qty, min, price, life (hours), note, order}."""
    parts = part_list()
    old = next((x for x in parts if x.get("id") == p.get("id")), None) if p.get("id") else None
    if p.get("id") and not old:
        raise ValueError("Part not found")
    name = " ".join(str(p.get("name") or "").split())[:80]
    if not name:
        raise ValueError("Enter a name")
    price = p.get("price")
    c = {**(old or {}), "id": old["id"] if old else "p" + datetime.now().strftime("%Y%m%d%H%M%S%f")[:17], "name": name,
         "qty": int(orderbook.number(p.get("qty") or 0, 0, 9999, "amount")), "min": int(orderbook.number(p.get("min") or 0, 0, 999, "amount")),
         "life": int(orderbook.number(p.get("life") or 0, 0, 100000, "amount")), "note": str(p.get("note") or "").strip()[:500]}
    c["price"] = round(orderbook.number(price, 0, 100000, "amount"), 2) if price not in (None, "") else None
    c["kind"] = p.get("kind") if p.get("kind") in PART_KINDS else (old or {}).get("kind") or part_kind(name)
    if p.get("order") and not old:
        c["order"] = str(p["order"])[:40]
    c.setdefault("mounted", [])
    settings.save({"parts": [c if x is old else x for x in parts] if old else parts + [c]})
    return c


@settings.changes
def delete_part(pid: str) -> None:
    parts = part_list()
    if not any(x.get("id") == pid for x in parts):
        raise ValueError("Part not found")
    settings.save({"parts": [x for x in parts if x.get("id") != pid]})


@settings.changes
def mount_part(pid: str, printer: str, day: str = "", take: bool = True) -> dict:
    """Mount one on a printer from this day on (its print hours count from then); take: one less in stock."""
    parts = part_list()
    p = next((x for x in parts if x.get("id") == pid), None)
    if not p:
        raise ValueError("Part not found")
    printer = str(printer or "").strip()[:40]
    if not printer:
        raise ValueError("Choose a printer")
    day = day if orderbook.is_day(day) else datetime.now().strftime("%Y-%m-%d")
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
    parts = part_list()
    if old and new and old != new and any(m.get("printer") == old for x in parts for m in x.get("mounted") or []):
        settings.save({"parts": [{**x, "mounted": [{**m, "printer": new, "was": (m.get("was") or []) + [{"name": old, "until": datetime.now().strftime("%Y-%m-%d %H:%M:%S")}]} if m.get("printer") == old else m
                                                   for m in x.get("mounted") or []]} for x in parts]})


@settings.changes
def unmount_part(pid: str, mid: str, back: bool = False) -> dict:
    """Take a mounted one off (worn out or swapped): it no longer counts. back: it is fine and goes back into stock."""
    parts = part_list()
    p = next((x for x in parts if x.get("id") == pid), None)
    if not p or not any(m.get("id") == mid for m in p.get("mounted") or []):
        raise ValueError("Part not found")
    q = {**p, "qty": min(9999, int(p.get("qty") or 0) + (1 if back else 0)), "mounted": [m for m in p.get("mounted") or [] if m.get("id") != mid]}
    settings.save({"parts": [q if x is p else x for x in parts]})
    return q
