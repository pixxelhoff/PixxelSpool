"""Actions on spools: take out, put back, move, swap, change, delete, several at once."""
from __future__ import annotations

import json
import re
import sqlite3
from datetime import datetime
from typing import Optional

from . import db, logic, reserves, scanning, shelves
from .logic import InventoryError, SPOOL_SELECT


# ---------------------------------------------------------------- actions

def take(conn: sqlite3.Connection, spool_id: int) -> dict:
    """Take a spool out for printing; it keeps its slot and is marked as in use."""
    s = logic.get_spool(conn, spool_id)
    if s["status"] == "empty":
        raise InventoryError("Spool is marked as empty")
    conn.execute("UPDATE spools SET status = 'in_use', updated_at = datetime('now','localtime'), "
                 "opened_at = COALESCE(opened_at, date('now','localtime')) WHERE id = ?", (spool_id,))
    logic.log(conn, spool_id, "taken_out", s["slot_id"] or "")
    return logic.get_spool(conn, spool_id)


def put_back(conn: sqlite3.Connection, spool_id: int) -> dict:
    """Put a spool back into storage; spools without a slot get a new one."""
    s = logic.get_spool(conn, spool_id)
    unempty(conn, s)
    if s["status"] == "empty" or s["slot_id"] is None:
        slot, in_cab = shelves.propose_slot(conn, s["product_id"])
        conn.execute("UPDATE spools SET slot_id = ?, in_cabinet = ? WHERE id = ?",
                     (slot, in_cab, spool_id))
    conn.execute("UPDATE spools SET status = 'stored', needs_return = 0, ams_slot = NULL, "
                 "updated_at = datetime('now','localtime') WHERE id = ?", (spool_id,))
    _still_in_ams(conn, s)
    s = logic.get_spool(conn, spool_id)
    logic.log(conn, spool_id, "put_back", s["slot_id"])
    return s


def count_empty(conn: sqlite3.Connection, n: int) -> None:
    """Change the count of empty spools (settings) once the action is saved: an action that fails changes nothing."""
    from . import settings
    db.after_commit(conn, lambda: settings.save({"empty_spools_delta": n}))


def unempty(conn: sqlite3.Connection, s: dict) -> None:
    """A spool marked as empty by mistake comes back: the empty spool counted then is taken back (mark_empty)."""
    if s["status"] != "empty":
        return
    if s["empty_counted"] if s["empty_counted"] is not None else not s["is_refill"]:
        count_empty(conn, -1)
    conn.execute("UPDATE spools SET empty_counted = NULL, empty_ams = NULL WHERE id = ?", (s["id"],))


def _still_in_ams(conn: sqlite3.Connection, s: dict) -> None:
    """Undo of "empty" for a spool (s: as it was while empty) that never left the AMS: it is in its AMS slot again."""
    if s["status"] == "empty" and s["empty_ams"]:
        if conn.execute("SELECT 1 FROM spools WHERE ams_slot = ? AND printer_id IS ? AND id != ?", (s["empty_ams"], s["printer_id"], s["id"])).fetchone():
            return          # another spool sits there by now
        hand = not s["tray_uid"] or s["tray_uid"].startswith("NFC-")      # assigned by hand, the AMS can't read it
        conn.execute("UPDATE spools SET status = 'in_use', ams_slot = ?, ams_bound = ? WHERE id = ?", (s["empty_ams"], 1 if hand else 0, s["id"]))
        shelves.ams_free_slot(conn, s["id"])


def mark_empty(conn: sqlite3.Connection, spool_id: int) -> dict:
    """Spool used up: its slot becomes free. Returns a successor suggestion from the reserve."""
    s = logic.get_spool(conn, spool_id)
    if s["status"] == "empty" and not (s["slot_id"] or s["in_cabinet"] or s["ams_slot"]):
        return {"spool": s, "freed_slot": None, "successor": None}      # already empty (double tap, two screens): nothing again
    freed = s["slot_id"] if s["in_cabinet"] else None
    conn.execute("UPDATE spools SET status = 'empty', in_cabinet = 0, slot_id = NULL, needs_return = 0, ams_slot = NULL, "
                 "updated_at = datetime('now','localtime') WHERE id = ?", (spool_id,))
    logic.log(conn, spool_id, "empty", s["slot_id"] or "")
    conn.execute("UPDATE spools SET refill_ask = 0 WHERE id = ?", (spool_id,))
    if s["status"] != "empty":
        # a loose refill has no spool to give back; other brands only if their spools take refills (setting of the line)
        counted = (not s["is_refill"] or bool(s["ams_slot"])) and (not s["brand"] or bool(s["count_empty"]))
        if counted:
            count_empty(conn, 1)   # the empty spool can now take a refill
        # still in the AMS: it keeps reporting the tag, the spool stays empty all the same (homeassistant.apply)
        conn.execute("UPDATE spools SET empty_counted = ?, empty_ams = ?, dryer_until = NULL WHERE id = ?", (1 if counted else 0, s["ams_slot"], spool_id))
    from .stats import learn
    learn(conn)
    successor = None
    if not freed and s["ams_slot"] and shelves.cabinet_spool(conn, s["product_id"]) is None:
        # it gave its slot free in the AMS: the next one from the reserve gets a free slot instead
        if conn.execute("SELECT 1 FROM spools WHERE product_id = ? AND in_cabinet = 0 AND status = 'stored'", (s["product_id"],)).fetchone():
            try:
                slot, in_cab = shelves.propose_slot(conn, s["product_id"])
                freed = slot if in_cab else None
            except InventoryError:
                pass
    if freed:
        r = conn.execute(SPOOL_SELECT + " WHERE s.product_id = ? AND s.in_cabinet = 0 "
                         "AND s.status = 'stored' ORDER BY s.is_refill, s.id LIMIT 1",
                         (s["product_id"],)).fetchone()
        successor = logic.row(r)
    return {"spool": logic.get_spool(conn, spool_id), "freed_slot": freed, "successor": successor}


def move(conn: sqlite3.Connection, spool_id: int, slot_id: str, manual: bool = False, force: bool = False, back: bool = False) -> dict:
    """Move a spool to another slot (the target must be free or a shelf). manual: the user picked the slot
    on purpose, so "Reorganize" does not suggest moving it away again. force: also onto a slot locked for something else.
    back: tidying up is undone, it lay there before (also with a second one of its color, from before that was switched off)."""
    s = logic.get_spool(conn, spool_id)
    in_cab = scanning.check_target(conn, s["product_id"], slot_id, spool_id, force, back)
    locks = db.slot_locks(conn)
    unempty(conn, s)
    conn.execute("UPDATE spools SET slot_id = ?, in_cabinet = ?, manual_place = ?, "
                 "status = CASE status WHEN 'empty' THEN 'stored' ELSE status END, "
                 "updated_at = datetime('now','localtime') WHERE id = ?",
                 (slot_id, in_cab, 1 if manual else 0, spool_id))
    if in_cab and s["in_cabinet"]:
        shelves.carry_locks(conn, [(s["product_id"], s["slot_id"], slot_id)], locks)
    _still_in_ams(conn, s)
    logic.log(conn, spool_id, "moved", f"{s['slot_id'] or 'hand'} -> {slot_id}")     # STA-9: from the hand, not "None"
    return logic.get_spool(conn, spool_id)


def update_spool(conn: sqlite3.Connection, spool_id: int, fields: dict) -> dict:
    allowed = {"is_refill", "note", "received_at", "opened_at"}
    fields = {k: v for k, v in fields.items() if k in allowed or k == "used_empty_spool"}
    # checked first, so nothing is half saved: is_refill yes/no (also 1/0), a day not after today, a note of plain text
    if "is_refill" in fields and fields["is_refill"] not in (True, False):      # (1 == True, 0 == False)
        raise InventoryError("Invalid request")
    for k in ("received_at", "opened_at"):
        if k in fields and fields[k] is not None:
            v = str(fields[k])
            try:
                ok = bool(re.fullmatch(r"\d{4}-\d{2}-\d{2}", v)) and datetime.strptime(v, "%Y-%m-%d") <= datetime.now()
            except ValueError:
                ok = False
            if not ok:
                raise InventoryError("Invalid date")
            fields[k] = v
    if "note" in fields:
        if fields["note"] is not None and not isinstance(fields["note"], str):
            raise InventoryError("Invalid request")
        fields["note"] = fields["note"][:1000] if fields["note"] is not None else None
    if "is_refill" in fields:
        before = logic.get_spool(conn, spool_id)["is_refill"]
        now = fields["is_refill"] = 1 if fields["is_refill"] else 0
        if now != before:
            conn.execute("UPDATE spools SET refill_ask = 0 WHERE id = ?", (spool_id,))
            # only the way back (refill now on an empty spool from the stock) uses up an empty spool,
            # and only when the user says so (asked in the browser)
            used = bool(not now and fields.get("used_empty_spool"))
            if used:
                count_empty(conn, -1)
            # in the history, so a changed count of empty spools can be traced back
            logic.log(conn, spool_id, "refill_on" if now else "refill_off", "empty spools −1" if used else "")
    for k, v in fields.items():
        if k in allowed:
            conn.execute(f"UPDATE spools SET {k} = ? WHERE id = ?", (v, spool_id))
    return logic.get_spool(conn, spool_id)


def cabinet_sibling(conn: sqlite3.Connection, spool_id: int) -> Optional[dict]:
    s = logic.get_spool(conn, spool_id)
    if s["in_cabinet"] or s["status"] == "empty":
        return None
    return logic.row(conn.execute(SPOOL_SELECT + " WHERE s.product_id = ? AND s.in_cabinet = 1 AND s.id != ?",
                                  (s["product_id"], spool_id)).fetchone())


def swap_with_cabinet(conn: sqlite3.Connection, spool_id: int) -> dict:
    """Put this spool on the rod and the current rod spool of the same color in its place (e.g. the shelf)."""
    s = logic.get_spool(conn, spool_id)
    if s["status"] == "empty":
        raise InventoryError("Spool is marked as empty")
    other = cabinet_sibling(conn, spool_id)
    if other is None:
        raise InventoryError("No spool of the same color on a rod")
    cab_slot, my_slot = other["slot_id"], s["slot_id"] or reserves.default_overflow(conn)
    conn.execute("UPDATE spools SET slot_id = ?, in_cabinet = 0, updated_at = datetime('now','localtime') WHERE id = ?",
                 (my_slot, other["id"]))
    conn.execute("UPDATE spools SET slot_id = ?, in_cabinet = 1, updated_at = datetime('now','localtime') WHERE id = ?",
                 (cab_slot, spool_id))
    logic.log(conn, spool_id, "swapped", f"{my_slot} -> {cab_slot}")
    logic.log(conn, other["id"], "swapped", f"{cab_slot} -> {my_slot}")
    return {"spool": logic.get_spool(conn, spool_id), "other": logic.get_spool(conn, other["id"])}


def swap_spools(conn: sqlite3.Connection, spool_id: int, other_id: int, force: bool = False) -> dict:
    """Exchange the places of two spools (moving a spool onto an occupied rod slot). Locks for their colors go along.
    force: also onto a slot that stays locked for something else."""
    a, b = logic.get_spool(conn, spool_id), logic.get_spool(conn, other_id)
    if "empty" in (a["status"], b["status"]):      # an empty spool has no place to give
        raise InventoryError("Spool is marked as empty")
    if a["id"] == b["id"] or not b["slot_id"]:
        raise InventoryError("Swapping only works with another spool in a place")
    a_slot, b_slot = a["slot_id"] or reserves.default_overflow(conn), b["slot_id"]
    if a_slot == b_slot:
        raise InventoryError("Both spools are already in the same place")
    kind = {r["id"]: r["kind"] for r in conn.execute("SELECT id, kind FROM slots WHERE id IN (?, ?)", (a_slot, b_slot))}
    for sp, slot in ((a, b_slot), (b, a_slot)):
        if kind.get(slot) == "cabinet":        # one rod spool per filament: a third spool of that color blocks it
            same = shelves.color_blocks(conn, sp["product_id"], slot, (a["id"], b["id"]))
            if same is not None:
                raise InventoryError(f"This filament is already in the cabinet ({same['slot_id']}). Further spools belong on the shelves.")
    locks, moves = db.slot_locks(conn), [(a["product_id"], a_slot, b_slot), (b["product_id"], b_slot, a_slot)]
    both = kind.get(a_slot) == kind.get(b_slot) == "cabinet"
    for (pid, frm, to), (other, _, _) in zip(moves, reversed(moves)):
        # the other color's lock goes along to frm (_carry_locks), unless frm stays locked for a line or a third color
        goes = both and (locks.get(to) or {}).get("product_id") == other \
            and (frm not in locks or locks[frm]["product_id"] in (pid, other)) and (not locks[to]["auto"] or shelves.lock_cab(conn, frm))
        if not force and not goes:
            shelves.check_lock(conn, pid, to)
    # rod slots are unique: free the first one before the two spools change places
    conn.execute("UPDATE spools SET slot_id = NULL, in_cabinet = 0 WHERE id = ?", (a["id"],))
    for sp, slot in ((b, a_slot), (a, b_slot)):
        conn.execute("UPDATE spools SET slot_id = ?, in_cabinet = ?, updated_at = datetime('now','localtime') WHERE id = ?",
                     (slot, 1 if kind.get(slot) == "cabinet" else 0, sp["id"]))
    if both:
        shelves.carry_locks(conn, moves, locks)
    logic.log(conn, a["id"], "swapped", f"{a_slot} -> {b_slot}")
    logic.log(conn, b["id"], "swapped", f"{b_slot} -> {a_slot}")
    return {"spool": logic.get_spool(conn, a["id"]), "other": logic.get_spool(conn, b["id"])}


_KEEP_IN_PRINT = ("product_id", "line", "brand", "color_name", "name_en", "name_de", "hex", "colors", "swatch", "bambu_no")


def forget_in_prints(conn: sqlite3.Connection, s: dict) -> None:
    """Prints that used a spool being deleted keep its line and color as text (like the history does) instead of its id:
    a new spool may later get the same id and the old prints would show it, its price and its color (STA-2)."""
    like = f'%"spool_id": {int(s["id"])}%'
    keep = {k: s.get(k) for k in _KEEP_IN_PRINT}

    def forget(detail: list) -> bool:
        hit = False
        for d in detail:
            if isinstance(d, dict) and d.get("spool_id") == s["id"]:
                d.update(keep, spool_id=None)
                hit = True
        return hit
    for r in conn.execute("SELECT id, detail FROM prints WHERE detail LIKE ?", (like,)).fetchall():
        try:
            detail = json.loads(r["detail"] or "[]")
        except ValueError:
            continue
        if forget(detail):
            conn.execute("UPDATE prints SET detail = ? WHERE id = ?", (json.dumps(detail), r["id"]))
    for r in conn.execute("SELECT id, row FROM prints_trash WHERE row LIKE ?", (like.replace('"', '\\"'),)).fetchall():
        try:
            row = json.loads(r["row"])
            detail = json.loads(row.get("detail") or "[]")
        except (ValueError, AttributeError):
            continue
        if forget(detail):
            row["detail"] = json.dumps(detail)
            conn.execute("UPDATE prints_trash SET row = ? WHERE id = ?", (json.dumps(row), r["id"]))


def delete_spool(conn: sqlite3.Connection, spool_id: int) -> None:
    """Delete a spool completely (e.g. added by mistake). History entries are kept as text."""
    s = logic.get_spool(conn, spool_id)
    conn.execute("DELETE FROM usage WHERE spool_id = ?", (spool_id,))
    conn.execute("UPDATE events SET spool_id = NULL WHERE spool_id = ?", (spool_id,))
    forget_in_prints(conn, s)
    conn.execute("DELETE FROM spools WHERE id = ?", (spool_id,))
    logic.log(conn, None, "deleted", f"{s['line']} {s.get('color_name') or ''} ({s['slot_id'] or '–'})".strip())


BULK_ACTIONS = ("price", "empty", "reserve", "dried", "delete")


def bulk(conn: sqlite3.Connection, ids: list, action: str, price=None) -> dict:
    """Apply one action to several spools. Spools where it is not possible are skipped and reported."""
    if action not in BULK_ACTIONS:
        raise InventoryError("Unknown action")
    if action == "price":
        from .brands import _price
        price = _price(price)
    done, skipped = 0, []
    undo = []           # what the action overwrote, so it can be taken back (price, dried, reserve)
    first_event = conn.execute("SELECT COALESCE(MAX(id), 0) FROM events").fetchone()[0]
    for sid in dict.fromkeys(int(i) for i in ids or []):
        try:
            if action in ("price", "dried", "reserve"):
                before = logic.get_spool(conn, sid)
                undo.append({"id": sid, "price": before.get("price"), "price_own": before.get("price_own"), "dried_at": before.get("dried_at"),
                             "slot_id": before.get("slot_id"), "in_cabinet": before.get("in_cabinet")})
            if action == "price":
                logic.get_spool(conn, sid)
                conn.execute("UPDATE spools SET price = ?, price_own = 1 WHERE id = ?", (price, sid))
            elif action == "empty":
                mark_empty(conn, sid)
            elif action == "reserve":
                reserves.to_reserve(conn, sid)
            elif action == "dried":
                logic.get_spool(conn, sid)
                conn.execute("UPDATE spools SET dried_at = date('now','localtime') WHERE id = ?", (sid,))
                logic.log(conn, sid, "dried", "")
            elif action == "delete":
                delete_spool(conn, sid)
            done += 1
        except InventoryError as e:
            if undo and undo[-1]["id"] == sid:
                undo.pop()
            skipped.append({"id": sid, "error": str(e)})
    return {"done": done, "skipped": skipped, "undo": {"action": action, "items": undo, "after_event": first_event} if undo else None}


def bulk_undo(conn: sqlite3.Connection, data: dict) -> dict:
    """Take back the last bulk action: restore price / drying date, or move spools back from the reserve
    onto their rod if it is still free. The history entries the action wrote are removed again."""
    action, items, after = data["action"], data["items"], int(data.get("after_event") or 0)
    done, skipped = 0, []
    for it in items:
        sid = int(it["id"])
        now = conn.execute("SELECT product_id, status, in_cabinet FROM spools WHERE id = ?", (sid,)).fetchone()
        if now is None:         # deleted in the meantime
            skipped.append({"id": sid, "error": "Spool not found"})
            continue
        if action == "price":
            conn.execute("UPDATE spools SET price = ?, price_own = ? WHERE id = ?", (it["price"], it.get("price_own") or 0, sid))
        elif action == "dried":
            conn.execute("UPDATE spools SET dried_at = ? WHERE id = ?", (it["dried_at"], sid))
            conn.execute("DELETE FROM events WHERE id > ? AND spool_id = ? AND action = 'dried'", (after, sid))
        elif action == "reserve":
            # changed since (used up, back on a rod), or its slot is gone, taken, locked or its color lies there by now: as it is
            try:
                if now["status"] == "empty":
                    raise InventoryError("Spool is marked as empty")
                if now["in_cabinet"]:
                    raise InventoryError("Spool is already on a rod")
                in_cab = scanning.check_target(conn, now["product_id"], it["slot_id"], sid)
            except InventoryError as e:
                skipped.append({"id": sid, "error": str(e)})
                continue
            conn.execute("UPDATE spools SET slot_id = ?, in_cabinet = ?, updated_at = datetime('now','localtime') WHERE id = ?",
                         (it["slot_id"], in_cab, sid))
            conn.execute("DELETE FROM events WHERE id > ? AND spool_id = ? AND action = 'to_reserve'", (after, sid))
        done += 1
    return {"done": done, "skipped": skipped}


def add_manual(conn: sqlite3.Connection, product_id: int, reserve: bool = False, price: Optional[float] = None,
               from_order: Optional[bool] = None, order: Optional[str] = None) -> dict:
    """Add a spool without scanning (e.g. still sealed in foil). When it is scanned later, handle_scan links
    the tag to it instead of creating a duplicate. from_order, order: as in adopt_ams."""
    from . import orderbook
    if not conn.execute("SELECT 1 FROM products WHERE id = ?", (product_id,)).fetchone():
        raise InventoryError("Color not found")     # e.g. an own color deleted on another screen
    o = (orderbook.next_order(conn, product_id, order) if from_order is not False else None) or {}
    refill = 1 if o.get("refill") else 0
    price = o.get("price") if price is None else price
    line = shelves.line_of(conn, product_id)
    slot, in_cab = (reserves.reserve_for(conn, line), 0) if reserve else shelves.propose_slot(conn, product_id)
    cur = conn.execute("INSERT INTO spools (product_id, slot_id, in_cabinet, note, received_at, price, is_refill, bought_refill, not_ordered, order_id) "
                       "VALUES (?, ?, ?, NULL, date('now','localtime'), ?, ?, ?, ?, ?)",
                       (product_id, slot, in_cab, price, refill, refill, 1 if from_order is False else 0, o.get("order") or None))
    logic.log(conn, cur.lastrowid, "stored", f"{slot} (manual, not scanned yet)")
    return logic.get_spool(conn, cur.lastrowid)
