"""Questions about the stock: overview, search, catalog, history, used-up spools."""
from __future__ import annotations

import json
import re
import sqlite3
from pathlib import Path

from . import db, logic, shelves
from .logic import SPOOL_SELECT


def used_up(conn: sqlite3.Connection, limit: int = 2000) -> list:
    """Spools marked as empty, most recently emptied first (for Options › Used-up spools)."""
    rows = conn.execute(
        SPOOL_SELECT.replace("FROM spools s", ", (SELECT MAX(e.ts) FROM events e WHERE e.spool_id = s.id AND e.action = 'empty') "
                             "AS emptied_at FROM spools s")
        + " WHERE s.status = 'empty' ORDER BY COALESCE(emptied_at, s.updated_at) DESC, s.id DESC LIMIT ?", (limit,)).fetchall()
    return [dict(r) for r in rows]


# ---------------------------------------------------------------- queries

def overview(conn: sqlite3.Connection) -> dict:
    """Everything the storage view needs: slots with their spools, counts and spools to put back."""
    slots = [dict(r) for r in conn.execute("SELECT * FROM slots ORDER BY kind, cabinet, row, pos")]
    spools = [dict(r) for r in conn.execute(SPOOL_SELECT + " WHERE s.status != 'empty' "
                                            "ORDER BY l.name, p.bambu_no")]
    used = logic.last_used(conn)
    by_slot: dict = {}
    for sp in spools:
        sp["last_used"] = used.get(sp["id"])
        if sp["slot_id"]:
            by_slot.setdefault(sp["slot_id"], []).append(sp)
    for sl in slots:
        sl["spools"] = by_slot.get(sl["id"], [])
    locks = db.slot_locks(conn)
    if locks:            # what a locked slot is kept for (an empty one shows it)
        names = {r["id"]: dict(r) for r in conn.execute("SELECT p.*, l.name AS line FROM products p JOIN lines l ON l.id = p.line_id "
                 "WHERE p.id IN (SELECT product_id FROM slot_locks)")}
        lines = {r["id"]: r["name"] for r in conn.execute("SELECT id, name FROM lines WHERE id IN (SELECT line_id FROM slot_locks)")}
        for sl in slots:
            k = locks.get(sl["id"])
            if k:
                sl["lock"] = {"auto": k["auto"], "line_id": k["line_id"], "line": lines.get(k["line_id"]),
                              "product": names.get(k["product_id"])}
    shelves.clean_keeps(conn)
    for sid, pid in db.slot_keeps(conn).items():     # kept free for a color on the way: an empty one shows it
        sl = next((x for x in slots if x["id"] == sid and not x["spools"]), None)
        r = sl and conn.execute("SELECT p.*, l.name AS line FROM products p JOIN lines l ON l.id = p.line_id WHERE p.id = ?", (pid,)).fetchone()
        if r:
            sl["keep"] = dict(r)
    stats = {
        "cabinet_slots": sum(1 for s in slots if s["kind"] == "cabinet"),
        "cabinet_used": sum(1 for s in spools if s["in_cabinet"]),
        # locked slots without a spool: not free for other colors
        "cabinet_locked": sum(1 for sl in slots if sl.get("lock") and not sl["spools"]),
        "spools": len(spools),
        "overflow": sum(1 for s in spools if not s["in_cabinet"] and s["slot_id"]),
        "unscanned": sum(1 for s in spools if not s["tray_uid"]),
        "to_return": sum(1 for s in spools if s.get("needs_return")),
        "in_ams": sum(1 for s in spools if s.get("ams_slot")),
        "in_use": sum(1 for s in spools if s["status"] == "in_use"),
    }
    # without a slot: in the AMS with the option "give their slot free" (or the storage is full). Lists have to show them too
    return {"slots": slots, "stats": stats, "loose": [sp for sp in spools if not sp["slot_id"]]}


def search(conn: sqlite3.Connection, q: str) -> dict:
    """Search by color, number, line or slot. Returns own spools and matching products not in stock."""
    m = re.fullmatch(r"#\s*(\d{1,7})", q.strip())
    if m:       # the spool number from the label (#27), also an empty spool
        sp = conn.execute(SPOOL_SELECT + " WHERE s.id = ?", (int(m.group(1)),)).fetchone()
        return {"spools": [dict(sp)] if sp else [], "missing": []}
    # BES-9: compared case-folded in Python (SQLite's LIKE folds ASCII only: "ü-s1", "GRÜN"); % and _ are plain characters
    conn.create_function("fold", 1, lambda v: str(v).casefold() if v is not None else None, deterministic=True)
    # every word counts for itself: "PLA black" finds PLA Basic Black too
    words = ["%" + re.sub(r"([\\%_])", r"\\\1", w) + "%" for w in q.casefold().split()[:8]] or ["%"]
    prod = ("p.name_de", "p.name_en", "p.color_name", "p.bambu_no", "l.name")
    hit = lambda cols: " AND ".join("(" + " OR ".join(f"fold({x}) LIKE ? ESCAPE '\\'" for x in cols) + ")" for _ in words)
    args = lambda cols: [w for w in words for _ in cols]
    own = prod + ("s.slot_id", "s.note")     # OPT-3: the note
    spools = [dict(r) for r in conn.execute(
        SPOOL_SELECT + f" WHERE s.status != 'empty' AND {hit(own)} "
        "ORDER BY s.in_cabinet DESC, l.name, p.bambu_no", args(own))]
    missing = [dict(r) for r in conn.execute(
        "SELECT p.*, l.name AS line FROM products p JOIN lines l ON l.id = p.line_id "
        f"WHERE {hit(prod)} AND NOT EXISTS (SELECT 1 FROM spools s WHERE s.product_id = p.id "
        "AND s.status != 'empty') ORDER BY l.name, p.bambu_no LIMIT 30", args(prod))]
    return {"spools": spools, "missing": missing}


def catalog(conn: sqlite3.Connection) -> list:
    """All lines with all colors and the user's stock for each."""
    rows = conn.execute(
        "SELECT p.id, p.bambu_no, p.name_en, p.name_de, p.color_name, p.hex, p.colors, p.kind, "
        "  p.in_catalog, p.discontinued, p.sold_as, l.name AS line, l.shop_url, l.brand, "
        "  (SELECT COUNT(*) FROM spools s WHERE s.product_id = p.id AND s.status != 'empty') AS owned, "
        "  (SELECT slot_id FROM spools s WHERE s.product_id = p.id AND s.in_cabinet = 1) AS cabinet_slot, "
        "  EXISTS (SELECT 1 FROM spools s WHERE s.product_id = p.id) AS ever "      # had a spool once: default minimum applies
        "FROM products p JOIN lines l ON l.id = p.line_id "
        "ORDER BY l.name, p.bambu_no, p.color_name").fetchall()
    lines: dict = {}
    for r in rows:
        lines.setdefault(r["line"], []).append(dict(r))
    info = line_info()
    order = {n: i for i, n in enumerate(info.get("order", []))}
    out = []
    for name, products in lines.items():
        # colours Bambu Lab no longer sells do not count as missing (only shown when switched on in the options)
        active = [p for p in products if not p["discontinued"]]
        owned = sum(1 for p in active if p["owned"])
        out.append({"line": name, "brand": products[0]["brand"], "total": len(active), "owned": owned,
                    "complete": owned == len(active), "products": products,
                    "info": {**info["lines"][name], "as_of": info.get("as_of")} if name in info.get("lines", {}) else None})
    # beta.15: material groups (PLA, PETG, ABS/ASA, TPU, engineering, supports), lines Bambu Lab no longer sells last in their group;
    # the user's own brands after them
    out.sort(key=lambda x: (bool(x["brand"]), order.get(x["line"], len(order)), x["line"]))
    return out


_LINE_INFO: dict = {}


def line_info() -> dict:
    """RRP, notes and order of the Bambu Lab lines (bambu_linien.json, as listed in the Bambu Lab store)."""
    if not _LINE_INFO:
        try:
            with open(Path(__file__).resolve().parent / "bambu_linien.json", encoding="utf-8") as f:
                _LINE_INFO.update(json.load(f))
        except (OSError, ValueError):
            pass
    return _LINE_INFO


def recent_events(conn: sqlite3.Connection, limit: int = 300) -> list:
    """The latest history entries (enough that a big rearrangement still fits, the page shows it as one entry)."""
    return [dict(r) for r in conn.execute(
        "SELECT e.*, p.color_name, p.name_en, p.name_de, p.hex, p.colors, s.is_refill, l.name AS line FROM events e "
        "LEFT JOIN spools s ON s.id = e.spool_id LEFT JOIN products p ON p.id = s.product_id "
        "LEFT JOIN lines l ON l.id = p.line_id ORDER BY e.id DESC LIMIT ?", (limit,))]
