"""Reserve areas: which one fits, spools used rarely, moving into live stock and back."""
from __future__ import annotations

import sqlite3
from datetime import datetime
from typing import Optional

from . import actions, db, logic, shelves, tidying
from .logic import InventoryError, SPOOL_SELECT


def multi_slot(conn: sqlite3.Connection, product_id: int, line: str) -> Optional[str]:
    """A further spool of a color: a free slot in a storage with several spools per color that takes this material,
    the storage that already holds the color first, there the free slot closest to it."""
    keys = shelves.multi_cabs()
    if not keys:
        return None
    cabs = [c for c in db.cabinets() if c["key"] in keys and db.takes(c, line)]
    if not cabs:
        return None
    order = tidying.free_slots_ordered(conn)
    pos = {s: i for i, s in enumerate(order)}
    sib = [r["slot_id"] for r in conn.execute("SELECT slot_id FROM spools WHERE product_id = ? AND in_cabinet = 1",
                                              (product_id,)) if r["slot_id"] in pos]
    free = set(shelves.fitting_free_slots(conn, line, product_id))
    kept = shelves.kept_slots(conn, product_id, [s for s in order if s in free and s in {r["id"] for r in conn.execute(
        "SELECT id, cabinet FROM slots WHERE kind = 'cabinet'") if r["cabinet"] in keys}])
    if kept:
        return kept[0]
    cab_of = {r["id"]: r["cabinet"] for r in conn.execute("SELECT id, cabinet FROM slots WHERE kind = 'cabinet'")}
    home = {cab_of.get(s) for s in sib}
    for c in sorted(cabs, key=lambda c: (c["key"] not in home, -db.takes(c, line))):
        cand = [s for s in order if s in free and cab_of.get(s) == c["key"]]
        if cand:
            near = [pos[s] for s in sib if cab_of.get(s) == c["key"]]
            if not near:        # the color is not in this storage yet: where it keeps the order, as a new color
                return tidying.in_order(conn, product_id, cand)
            return min(cand, key=lambda s: (min((abs(pos[s] - n), pos[s] < n) for n in near), pos[s]))
    return None


# a color counts as rarely used when it was not printed for this many months (set per reserve, default 3)
RARE_MONTHS = 3


def _rare_reserve(conn: sqlite3.Connection, home: str) -> Optional[tuple]:
    """A reserve that also takes rarely used colors: the one of this storage first, then any other.
    (reserve slot id, days without printing after which a color counts as rarely used)"""
    res = [r for r in db.reserves() if r.get("rare")]
    for r in sorted(res, key=lambda r: (r.get("cab") != home, bool(r.get("cab")))):
        if conn.execute("SELECT 1 FROM slots WHERE id = ?", (db.overflow_id(r["key"]),)).fetchone():
            return db.overflow_id(r["key"]), 30 * int(r.get("rare_months") or RARE_MONTHS)
    return None


def idle_days(conn: sqlite3.Connection, spool_ids: list) -> dict:
    """Days since a spool was last printed with: filament went down, or it was in the AMS; never printed:
    since it came in. {spool_id: days}"""
    if not spool_ids:
        return {}
    used = logic.last_used(conn)
    q = ",".join("?" * len(spool_ids))
    ams = {r[0]: r[1] for r in conn.execute(
        f"SELECT spool_id, MAX(ts) FROM events WHERE action IN ('to_ams', 'from_ams') AND spool_id IN ({q}) GROUP BY spool_id", spool_ids)}
    since = {r[0]: r[1] for r in conn.execute(
        f"SELECT id, COALESCE(received_at, created_at) FROM spools WHERE id IN ({q})", spool_ids)}
    today = datetime.now()
    out = {}
    for sid in spool_ids:
        ts = max((t for t in (used.get(sid), ams.get(sid), since.get(sid)) if t), default=None)
        try:
            out[sid] = (today - datetime.fromisoformat(str(ts)[:19])).days if ts else 0
        except ValueError:
            out[sid] = 0
    return out


def rare_swap(conn: sqlite3.Connection, product_id: int) -> Optional[dict]:
    """Storage full and a new color comes: the spool of a color not printed for a while goes into a reserve that
    takes rarely used colors, its slot is free for the new one. None when there is no such reserve or spool."""
    line = shelves.line_of(conn, product_id)
    home = db.home_cabinet(line)
    found = _rare_reserve(conn, home)
    if not found:
        return None
    res, rare_days = found
    cabs = {c["key"]: c for c in db.cabinets()}
    opts = db.slot_opts_by_id()
    rows = [dict(r) for r in conn.execute(
        SPOOL_SELECT + " WHERE s.in_cabinet = 1 AND s.status = 'stored' AND s.ams_slot IS NULL AND sl.kind = 'cabinet'")]
    locks = db.slot_locks(conn)        # a locked slot never makes room
    rows = [r for r in rows if db.takes(cabs.get(r["slot_cab"]) or {}, line) and db.slot_takes(opts.get(r["slot_id"]), line)
            and r["slot_id"] not in locks]
    idle = idle_days(conn, [r["id"] for r in rows])
    rows = [r for r in rows if idle.get(r["id"], 0) >= rare_days]
    if not rows:
        return None
    r = max(rows, key=lambda r: (r["slot_cab"] == home, idle[r["id"]]))
    # the area of that reserve as for a spare spool: the one with most spools of its line, else the emptiest
    key = conn.execute("SELECT cabinet FROM slots WHERE id = ?", (res,)).fetchone()
    res = (_reserve_area(conn, key[0], r["line"]) if key else None) or res
    return {"spool_id": r["id"], "slot_id": r["slot_id"], "reserve_id": res, "days": idle[r["id"]],
            "name": f"{r['line']} {r.get('name_de') or r['color_name']}", "hex": r.get("hex")}


def rare_out(conn: sqlite3.Connection, spool_id: int, reserve_id: str) -> None:
    """Carry out a rare_swap: the rarely used spool goes into the reserve, its slot is free."""
    # RM-9: the reserve comes from the browser: only an area of a reserve that takes rarely used colors
    sl = conn.execute("SELECT kind, cabinet FROM slots WHERE id = ?", (reserve_id,)).fetchone()
    if not sl or sl["kind"] != "overflow" or not any(r.get("rare") and r["key"] == sl["cabinet"] for r in db.reserves()):
        raise InventoryError("This is not a reserve for rarely used colors. Please scan the spool again.")
    s = logic.get_spool(conn, spool_id)
    conn.execute("UPDATE spools SET slot_id = ?, in_cabinet = 0, updated_at = datetime('now','localtime') WHERE id = ?",
                 (reserve_id, spool_id))
    logic.log(conn, spool_id, "moved", f"{s['slot_id']} -> {reserve_id} (rarely used)")


def rare_back(conn: sqlite3.Connection, spool_id: int) -> None:
    """A spool from a reserve for rarely used colors was printed again: it gets a free slot in storage, if there is
    one and its color has none yet. It comes out of the AMS with "put back", so the new slot is shown there."""
    row = conn.execute("SELECT s.product_id, s.slot_id, sl.kind, sl.cabinet FROM spools s JOIN slots sl ON sl.id = s.slot_id "
                       "WHERE s.id = ?", (spool_id,)).fetchone()
    if not row or row["kind"] != "overflow":
        return
    if not any(r.get("rare") and r["key"] == row["cabinet"] for r in db.reserves()):
        return
    if shelves.cabinet_spool(conn, row["product_id"]) is not None:
        return
    free = shelves.fitting_free_slots(conn, shelves.line_of(conn, row["product_id"]), row["product_id"])
    if not free:
        return
    slot, in_cab = shelves.propose_slot(conn, row["product_id"])
    if not in_cab:
        return
    conn.execute("UPDATE spools SET slot_id = ?, in_cabinet = 1 WHERE id = ?", (slot, spool_id))
    logic.log(conn, spool_id, "moved", f"{row['slot_id']} -> {slot} (printed again)")


def reserve_slot(conn: sqlite3.Connection, home: str, line: str = "") -> str:
    """The reserve for a spare spool of a storage: a reserve that belongs to that storage, then one in a place of its
    own (the one matching the dry zone first), then one of another storage. line: the spool's line – a reserve that
    names its material comes first, then one that takes everything, one set for other materials only last.
    Raises when there is no reserve at all: then a second spool of a color already on a rod has no place."""
    res = db.reserves()
    mats = next((c.get("mats") or [] for c in db.cabinets() if c["key"] == home), [])
    fit = lambda r: (0 if not r.get("mats") else 1 if set(r["mats"]) & set(mats or db.MAT_GROUPS) else 2)
    order = ([r for r in res if r.get("cab") == home]
             + sorted([r for r in res if not r.get("cab")], key=fit)
             + sorted([r for r in res if r.get("cab") and r.get("cab") != home], key=fit))
    if line:
        order.sort(key=lambda r: -db.takes(r, line))     # stable: the order above stays within each group
    for r in order:
        area = _reserve_area(conn, r["key"], line)
        if area:
            return area
    r = conn.execute("SELECT id FROM slots WHERE kind = 'overflow' ORDER BY cabinet, row LIMIT 1").fetchone()
    if r:
        return r["id"]
    raise InventoryError("There is no reserve yet. You can add one in the storage settings.")


def _reserve_area(conn: sqlite3.Connection, key: str, line: str = "") -> Optional[str]:
    """The area (box, shelf) of a reserve for a spare spool: the one that already holds the most spools of its line,
    else the one with the fewest spools (the first one when equal). None when the reserve has no slots."""
    areas = [r["id"] for r in conn.execute("SELECT id FROM slots WHERE kind = 'overflow' AND cabinet = ? ORDER BY row", (key,))]
    if len(areas) <= 1:
        return areas[0] if areas else None
    q = ",".join("?" * len(areas))
    n, same = {a: 0 for a in areas}, {a: 0 for a in areas}
    for r in conn.execute("SELECT s.slot_id, l.name FROM spools s JOIN products p ON p.id = s.product_id JOIN lines l ON l.id = p.line_id "
                          f"WHERE s.status != 'empty' AND s.slot_id IN ({q})", areas):
        n[r[0]] += 1
        same[r[0]] += r[1] == line
    if line and any(same.values()):
        return max(areas, key=lambda a: same[a])      # max keeps the first of equals
    return min(areas, key=lambda a: n[a])


def reserve_for(conn: sqlite3.Connection, line: str) -> str:
    """The reserve for a spare spool of this line (see reserve_slot)."""
    return reserve_slot(conn, db.home_cabinet(line), line)


def default_overflow(conn: sqlite3.Connection) -> str:
    r = conn.execute("SELECT id FROM slots WHERE kind = 'overflow' ORDER BY cabinet, row LIMIT 1").fetchone()
    if not r:
        raise InventoryError("There is no reserve yet. You can add one in the storage settings.")
    return r["id"]


def to_reserve(conn: sqlite3.Connection, spool_id: int) -> dict:
    """Move a spool from its rod to its cabinet's shelf (reserve); the rod slot becomes free."""
    s = logic.get_spool(conn, spool_id)
    if not s["in_cabinet"]:
        raise InventoryError("Spool is already in the reserve")
    target = reserve_for(conn, s['line'])
    conn.execute("UPDATE spools SET slot_id = ?, in_cabinet = 0, updated_at = datetime('now','localtime') WHERE id = ?",
                 (target, spool_id))
    logic.log(conn, spool_id, "to_reserve", f"{s['slot_id']} -> {target}")
    return {"spool": logic.get_spool(conn, spool_id), "freed": s["slot_id"]}


def to_live(conn: sqlite3.Connection, spool_id: int) -> dict:
    """Move a spool from the reserve onto a rod: swaps with the same color or takes a free slot."""
    s = logic.get_spool(conn, spool_id)
    if s["status"] == "empty":
        raise InventoryError("Spool is marked as empty")
    if s["in_cabinet"]:
        raise InventoryError("Spool is already on a rod")
    slot, in_cab = shelves.propose_slot(conn, s["product_id"])
    if not in_cab and actions.cabinet_sibling(conn, spool_id):
        return actions.swap_with_cabinet(conn, spool_id)
    if not in_cab:
        raise InventoryError("No free rod found")
    conn.execute("UPDATE spools SET slot_id = ?, in_cabinet = 1, updated_at = datetime('now','localtime') WHERE id = ?",
                 (slot, spool_id))
    logic.log(conn, spool_id, "to_live", f"{s['slot_id']} -> {slot}")
    return {"spool": logic.get_spool(conn, spool_id), "other": None}
