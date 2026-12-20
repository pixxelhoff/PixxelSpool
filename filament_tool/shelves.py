"""Slots: free ones, the right one for a spool, locked ones and those kept for a color."""
from __future__ import annotations

import sqlite3
from typing import Optional

from . import db, logic, reserves, scanning, tidying
from .logic import InventoryError, SPOOL_SELECT


def cabinet_spool(conn: sqlite3.Connection, product_id: int) -> Optional[dict]:
    return logic.row(conn.execute(SPOOL_SELECT + " WHERE s.product_id = ? AND s.in_cabinet = 1",
                                  (product_id,)).fetchone())


def multi_cabs() -> set:
    """Keys of the storages that take several spools of one color (option per storage, default: one per color)."""
    return {c["key"] for c in db.cabinets() if c.get("multi")}


def slot_multi(conn: sqlite3.Connection, slot_id: str) -> bool:
    r = conn.execute("SELECT cabinet FROM slots WHERE id = ? AND kind = 'cabinet'", (slot_id,)).fetchone()
    return bool(r) and r["cabinet"] in multi_cabs()


def color_blocks(conn: sqlite3.Connection, product_id: int, slot_id: str, skip: tuple = ()) -> Optional[dict]:
    """The spool of the same color that keeps this one off slot_id: a storage with one spool per color takes a color
    only while no other spool of it has a slot; a storage with several per color takes it always, and its spools keep
    none out of the others."""
    if slot_multi(conn, slot_id):
        return None
    same = [r for r in conn.execute(SPOOL_SELECT + " WHERE s.product_id = ? AND s.in_cabinet = 1", (product_id,))
            if r["id"] not in skip and not slot_multi(conn, r["slot_id"])]
    return dict(same[0]) if same else None


def free_cabinet_slots(conn: sqlite3.Connection) -> list:
    return [r["id"] for r in conn.execute(
        "SELECT id FROM slots WHERE kind = 'cabinet' AND id NOT IN "
        "(SELECT slot_id FROM spools WHERE in_cabinet = 1) ORDER BY " + db.SLOT_ORDER)]


def lock_fit(lock: Optional[dict], product_id: int, line_id: int) -> int:
    """A slot's lock for a spool: 1 = not locked, 2 = kept for its line, 3 = kept for its color, 0 = for something else."""
    if not lock:
        return 1
    if lock["product_id"]:
        return 3 if lock["product_id"] == product_id else 0
    return 2 if lock["line_id"] == line_id else 0


def line_id(conn: sqlite3.Connection, product_id: int) -> Optional[int]:
    r = conn.execute("SELECT line_id FROM products WHERE id = ?", (product_id,)).fetchone()
    return r["line_id"] if r else None


def open_slots(conn: sqlite3.Connection, product_id: int, line: str) -> set:
    """Storage slots (free or not) that neither their material nor a lock keeps this color off."""
    opts, locks, lid = db.slot_opts_by_id(), db.slot_locks(conn), line_id(conn, product_id)
    return {x for x in tidying.free_slots_ordered(conn) if db.slot_takes(opts.get(x), line) and lock_fit(locks.get(x), product_id, lid)}


def fitting_free_slots(conn: sqlite3.Connection, line: str, product_id: int) -> list:
    """Free storage slots this color may go on: slots that name its material first (in their storage), none that exclude
    it and none locked for another color."""
    opts, may = db.slot_opts_by_id(), open_slots(conn, product_id, line)
    free = not_kept(conn, product_id, [s for s in free_cabinet_slots(conn) if s in may])
    return sorted(free, key=lambda s: -(db.slot_takes(opts.get(s), line) == 2))  # stable: storage order stays


def line_of(conn: sqlite3.Connection, product_id: int) -> str:
    r = conn.execute("SELECT l.name FROM products p JOIN lines l ON l.id = p.line_id WHERE p.id = ?",
                     (product_id,)).fetchone()
    return r["name"] if r else ""


def ams_free_slot(conn: sqlite3.Connection, spool_id: int) -> None:
    """Option "Spools in the AMS give their slot free": the spool went into the AMS, its storage slot is free now."""
    from . import settings
    if settings.load().get("ams_frees"):
        row = conn.execute("SELECT slot_id, product_id FROM spools WHERE id = ?", (spool_id,)).fetchone()
        if row and lock_fit(db.slot_locks(conn).get(row["slot_id"]), row["product_id"], line_id(conn, row["product_id"])) > 1:
            return          # locked for it: the slot waits
        conn.execute("UPDATE spools SET ams_from = slot_id, slot_id = NULL, in_cabinet = 0 "
                     "WHERE id = ? AND ams_slot IS NOT NULL AND slot_id IS NOT NULL", (spool_id,))


def ams_frees_switched(conn: sqlite3.Connection, on: bool) -> int:
    """The option was switched: it counts at once for the spools that are in the AMS already. On: their slots become
    free (returns how many). Off: they get their old slot back if nobody took it, else a free one or the reserve."""
    if on:
        rows = conn.execute("SELECT id FROM spools WHERE ams_slot IS NOT NULL AND slot_id IS NOT NULL").fetchall()
        for r in rows:
            ams_free_slot(conn, r["id"])
        return sum(conn.execute("SELECT slot_id IS NULL FROM spools WHERE id = ?", (r["id"],)).fetchone()[0] for r in rows)
    rows = conn.execute("SELECT id, product_id, ams_from FROM spools WHERE ams_slot IS NOT NULL AND slot_id IS NULL").fetchall()
    for r in rows:              # first all old slots, then a place for those whose slot is taken
        if r["ams_from"]:
            try:
                conn.execute("UPDATE spools SET slot_id = ?, in_cabinet = ?, ams_from = NULL WHERE id = ?",
                             (r["ams_from"], scanning.check_target(conn, r["product_id"], r["ams_from"], r["id"]), r["id"]))
            except InventoryError:
                pass
    for r in rows:
        ams_back_slot(conn, r["id"])
    return 0


def ams_back_slot(conn: sqlite3.Connection, spool_id: int) -> None:
    """Out of the AMS without a slot (it gave its slot free): a free slot, else the reserve."""
    row = conn.execute("SELECT product_id, slot_id FROM spools WHERE id = ?", (spool_id,)).fetchone()
    if not row or row["slot_id"]:
        return
    try:
        slot, in_cab = propose_slot(conn, row["product_id"])
    except InventoryError:
        try:
            slot, in_cab = reserves.reserve_for(conn, line_of(conn, row["product_id"])), 0
        except InventoryError:
            return
    conn.execute("UPDATE spools SET slot_id = ?, in_cabinet = ?, ams_from = NULL WHERE id = ?", (slot, in_cab, spool_id))


def keep_ordered(conn: sqlite3.Connection, slots: dict) -> int:
    """Tidied up with "colors on order": the slots the plan kept free ({slot id: product id}) stay kept for those colors
    until a spool comes there (db: keep_new/keep_move) or the color is no longer on order. Replaces the ones before."""
    conn.execute("DELETE FROM slot_keep")
    n = 0
    for sid, pid in slots.items():
        # also a slot whose spool moves away while tidying up: it shows (and counts) once it is free
        free = conn.execute("SELECT cabinet, row, pos FROM slots WHERE id = ? AND kind = 'cabinet'", (sid,)).fetchone()
        if free and conn.execute("SELECT 1 FROM products WHERE id = ?", (pid,)).fetchone():
            conn.execute("INSERT OR REPLACE INTO slot_keep VALUES (?, ?, ?, ?)", (*tuple(free), pid))
            n += 1
    return n


def unkeep(conn: sqlite3.Connection, slot_ids: list) -> int:
    """These slots are no longer kept free for a color on the way."""
    return sum(conn.execute("DELETE FROM slot_keep WHERE (cabinet, row, pos) = (SELECT cabinet, row, pos FROM slots WHERE id = ?)", (sid,)).rowcount
               for sid in dict.fromkeys(slot_ids))


def clean_keeps(conn: sqlite3.Connection) -> None:
    """Slots kept for colors on the way: gone once the color is no longer on order (shopping list) or has its slot."""
    if not conn.execute("SELECT 1 FROM slot_keep LIMIT 1").fetchone():
        return
    from . import settings
    on_way = {int(e["id"]) for e in settings.load().get("shop_list") or [] if e.get("state") == "ordered" and str(e.get("id", "")).isdigit()}
    for sid, pid in db.slot_keeps(conn).items():
        placed = conn.execute("SELECT 1 FROM spools WHERE product_id = ? AND in_cabinet = 1 AND slot_id IS NOT NULL", (pid,)).fetchone()
        if pid not in on_way or placed:
            conn.execute("DELETE FROM slot_keep WHERE (cabinet, row, pos) = (SELECT cabinet, row, pos FROM slots WHERE id = ?)", (sid,))


def not_kept(conn: sqlite3.Connection, product_id: int, slots: list) -> list:
    """Without the slots kept free for other colors on the way, unless nothing else is left (a soft hold)."""
    keeps = db.slot_keeps(conn)
    rest = [x for x in slots if keeps.get(x, product_id) == product_id]
    return rest or slots


def kept_slots(conn: sqlite3.Connection, product_id: int, free: list) -> list:
    """Of these free slots the one kept free for this color on the way, else the ones locked for this color, else those
    locked for its line (of one storage)."""
    mine = [x for x, pid in db.slot_keeps(conn).items() if pid == product_id and x in free]
    if mine:
        return mine[:1]
    locks, lid = db.slot_locks(conn), line_id(conn, product_id)
    for want in (3, 2):
        mine = [x for x in free if lock_fit(locks.get(x), product_id, lid) == want]
        if mine:
            cab = lambda x: conn.execute("SELECT cabinet FROM slots WHERE id = ?", (x,)).fetchone()["cabinet"]
            return mine[:1] if want == 3 else [x for x in mine if cab(x) == cab(mine[0])]
    return []


def propose_slot(conn: sqlite3.Connection, product_id: int) -> tuple:
    """(slot_id, in_cabinet) for a new spool of this product.

    Color already on a rod -> its cabinet's shelf (reserve). Else the slot locked for it, then a free slot in the matching
    cabinet, then anywhere.
    """
    line = line_of(conn, product_id)
    home = db.home_cabinet(line)
    if cabinet_spool(conn, product_id) is None:
        choice = slot_choices(conn, product_id, line)
        if choice:
            return (choice[0] if len(choice) == 1 else tidying.in_order(conn, product_id, choice)), 1
        try:            # no storage takes its material: the reserve, and only without any reserve a storage set for others
            return reserves.reserve_slot(conn, home, line), 0
        except InventoryError:
            choice = slot_choices(conn, product_id, line, foreign=True)
            if choice:
                return choice[0], 1
            raise InventoryError("The storage is full and there is no reserve. Free a slot or add a reserve in the storage settings.")
    else:
        multi = reserves.multi_slot(conn, product_id, line)
        if multi:
            return multi, 1
    try:
        return reserves.reserve_slot(conn, home, line), 0
    except InventoryError:
        raise InventoryError("A spool of this type is already in storage, and there is no reserve for further spools.")


def slot_choices(conn: sqlite3.Connection, product_id: int, line: str, foreign: bool = False) -> list:
    """The free slots a new spool of this product may go to, all in one storage: the slots locked or kept for its
    color, else the free slots of the storage that suits it best (one that names this material, or has a free slot
    that does, first, then those that take everything; the home storage before its equals). A storage set for other
    materials only where a slot of it names this one ("What goes in here?"), or with foreign (no reserve at all)."""
    free = fitting_free_slots(conn, line, product_id)
    kept = kept_slots(conn, product_id, free)
    if kept:
        return kept
    home = db.home_cabinet(line)
    opts = db.slot_opts_by_id()
    if not foreign:
        shut = [db.cab_prefix(c["key"]) for c in db.cabinets() if not db.takes(c, line)]
        free = [x for x in free if db.slot_takes(opts.get(x), line) == 2 or not any(x.startswith(p) for p in shut)]
    named = [x for x in free if db.slot_takes(opts.get(x), line) == 2]
    rank = {c["key"]: (-2 if any(x.startswith(db.cab_prefix(c["key"])) for x in named) else -db.takes(c, line), c["key"] != home)
            for c in db.cabinets()}
    for key in sorted(rank, key=lambda k: rank[k]):
        mine = [x for x in free if x.startswith(db.cab_prefix(key))]
        if mine:
            return mine
    return free[:1]


def check_lock(conn: sqlite3.Connection, product_id: int, slot_id: str) -> None:
    if not lock_fit(db.slot_locks(conn).get(slot_id), product_id, line_id(conn, product_id)):
        raise InventoryError(f"Slot {slot_id} is locked for another filament")


def _pos_of(conn: sqlite3.Connection, slot_id: str) -> tuple:
    r = conn.execute("SELECT cabinet, row, pos FROM slots WHERE id = ? AND kind = 'cabinet'", (slot_id,)).fetchone()
    if r is None:
        raise InventoryError(f"Slot {slot_id} doesn't exist")
    return tuple(r)


def lock_slots(conn: sqlite3.Connection, slot_ids: list, what: Optional[str]) -> int:
    """Lock slots for what lies there: what = "color" (only this color may go there again) or "line" (every color of that
    line); a locked slot without a spool keeps what it was locked for. None = unlock."""
    n, locks = 0, db.slot_locks(conn)
    for sid in dict.fromkeys(slot_ids):
        pos = _pos_of(conn, sid)
        if what is None:
            n += conn.execute("DELETE FROM slot_locks WHERE cabinet = ? AND row = ? AND pos = ?", pos).rowcount
            continue
        r = conn.execute("SELECT s.product_id, p.line_id FROM spools s JOIN products p ON p.id = s.product_id "
                         "WHERE s.slot_id = ? AND s.in_cabinet = 1", (sid,)).fetchone()
        old = locks.get(sid) or {}
        pid = r["product_id"] if r else old.get("product_id")
        lid = r["line_id"] if r else old.get("line_id") or (line_id(conn, pid) if pid else None)
        if not (pid if what == "color" else lid):
            raise InventoryError("Only a slot with a spool can be locked")
        conn.execute("INSERT OR REPLACE INTO slot_locks VALUES (?, ?, ?, ?, ?, 0)", (*pos, pid if what == "color" else None, lid if what != "color" else None))
        n += 1
    return n


def lock_cab(conn: sqlite3.Connection, slot_id: str) -> bool:
    """The slot is in a storage with the option "lock" (each slot keeps its color)."""
    return conn.execute("SELECT 1 FROM slots WHERE id = ? AND cabinet IN (SELECT cabinet FROM lock_cabs)", (slot_id,)).fetchone() is not None


def carry_locks(conn: sqlite3.Connection, moves: list, locks: dict) -> None:
    """Spools changed their storage slot by hand ([(product, from, to)]): a lock for their color goes along, the old slot
    is free. locks: how it was before. A slot that is locked for a line or for another color keeps its lock.
    A lock from the option "lock" of a storage only goes along into a storage with that option, else it stays."""
    cab = {r["id"] for r in conn.execute("SELECT id FROM slots WHERE kind = 'cabinet'")}
    own = [(pid, a, b) for pid, a, b in moves if a and b and a != b and (locks.get(a) or {}).get("product_id") == pid
           and (not locks[a]["auto"] or lock_cab(conn, b))]
    gone = {a for _, a, _ in own}
    own = [(pid, a, b) for pid, a, b in own if b in cab and (b not in locks or b in gone or locks[b]["product_id"] == pid)]
    for _, a, _ in own:
        conn.execute("DELETE FROM slot_locks WHERE cabinet = ? AND row = ? AND pos = ?", _pos_of(conn, a))
    for pid, a, b in own:
        conn.execute("INSERT OR REPLACE INTO slot_locks VALUES (?, ?, ?, ?, NULL, ?)", (*_pos_of(conn, b), pid, locks[a]["auto"]))
    for pid, a, b in moves:     # a storage with the option "lock": who takes over a slot that got free that way
        if b in cab and b in gone and not any(b == x for _, _, x in own):
            conn.execute("INSERT OR IGNORE INTO slot_locks (cabinet, row, pos, product_id, auto) SELECT cabinet, row, pos, ?, 1 FROM slots "
                         "WHERE id = ? AND cabinet IN (SELECT cabinet FROM lock_cabs)", (pid, b))
