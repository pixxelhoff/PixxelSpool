"""A scanned tag: known or new spool, storing many at once, retrofitted stickers."""
from __future__ import annotations

import json
import re
import sqlite3
from typing import Optional

from . import actions, db, logic, reserves, shelves, tidying
from .logic import InventoryError, SPOOL_SELECT


# ---------------------------------------------------------------- scanning

def handle_scan(conn: sqlite3.Connection, tag: dict, ask_order: bool = False) -> dict:
    """Handle a scanned tag. Only changes data when the result is unambiguous. ask_order: an unscanned spool of a color
    that is in an open order is not linked right away, the page asks whether this one came with the order."""
    known = conn.execute(SPOOL_SELECT + " WHERE s.tray_uid = ?", (tag["tray_uid"],)).fetchone()
    if known is not None:
        if not known["tag_json"] and "hotend_min_c" in tag:
            conn.execute("UPDATE spools SET tag_json = ? WHERE id = ?", (json.dumps(tag), known["id"]))
        return {"kind": "known", "tag": tag, "spool": dict(known)}

    m = conn.execute("SELECT product_id FROM tag_map WHERE variant_id = ?",
                     (tag["variant_id"],)).fetchone()
    if m is None:  # the Bambu catalog knows the tag's variant id
        m = conn.execute("SELECT id AS product_id FROM products WHERE variant_id = ?",
                         (tag["variant_id"],)).fetchone()
    if m is None:
        return {"kind": "unmapped", "tag": tag, "candidates": candidates_for(conn, tag)}

    product_id = m["product_id"]
    if tag.get("color_rgba"):
        conn.execute("UPDATE products SET hex = ? WHERE id = ? AND hex IS NULL",
                     ("#" + tag["color_rgba"][:6], product_id))

    # An unscanned spool from the initial stock? Then link it (rod spool first).
    # (not one assigned by hand to an AMS slot: that one sits in the printer, not on the reader)
    seed = conn.execute(
        "SELECT id FROM spools WHERE product_id = ? AND tray_uid IS NULL AND status != 'empty' AND ams_slot IS NULL "
        "ORDER BY in_cabinet DESC, is_refill, id LIMIT 1", (product_id,)).fetchone()
    def link():
        _LINKED[seed["id"]] = dict(conn.execute("SELECT tag_uid, weight_g, production, tag_json, received_at FROM spools WHERE id = ?",
                                                (seed["id"],)).fetchone())      # for "No, it's a new spool" (unlink_new)
        apply_tag(conn, seed["id"], tag)
        logic.log(conn, seed["id"], "linked", f"Tag {tag['tray_uid'][:8]}")
        return {"kind": "linked", "tag": tag, "spool": logic.get_spool(conn, seed["id"])}
    if seed is not None:
        from . import orderbook
        if not (ask_order and orderbook.next_order(conn, product_id)):
            return link()

    product = dict(conn.execute(
        "SELECT p.*, l.name AS line FROM products p JOIN lines l ON l.id = p.line_id "
        "WHERE p.id = ?", (product_id,)).fetchone())
    try:
        prop = proposal(conn, product_id, product.get("line") or "")
    except InventoryError as e:     # no reserve: same color already on a rod, or the storage is full
        if seed is not None:
            return link()
        return {"kind": "duplicate", "tag": tag, "product": product, "msg": str(e)}
    prop["seed_slot"] = (logic.get_spool(conn, seed["id"])["slot_id"] or "–") if seed is not None else None
    return {"kind": "new", "tag": tag, "product": product, "proposal": prop}


def proposal(conn: sqlite3.Connection, product_id: int, line: str) -> dict:
    """Where a new spool of this color goes (the proposal of a scan). BES-2: asked again when the slot proposed at the
    scan was taken meanwhile. Raises InventoryError when there is no place."""
    slot, in_cab = shelves.propose_slot(conn, product_id)
    try:            # where it would go as a spare (delivery scan: "to reserve")
        spare = slot if not in_cab else reserves.reserve_for(conn, line)
    except InventoryError:
        spare = None
    swap = None
    if not in_cab and shelves.cabinet_spool(conn, product_id) is None:
        # storage full and a new color: a rarely used color can make room (reserve with "rarely used colors")
        swap = reserves.rare_swap(conn, product_id)
        if swap:
            slot, in_cab = swap["slot_id"], 1
    older = None        # a stored spool of this color waits in a reserve: that one should get the slot first
    if in_cab and not swap:
        r = conn.execute("SELECT s.slot_id FROM spools s JOIN slots sl ON sl.id = s.slot_id WHERE s.product_id = ? AND s.in_cabinet = 0 "
                         "AND s.status = 'stored' AND sl.kind = 'overflow' ORDER BY s.id LIMIT 1", (product_id,)).fetchone()
        older = r["slot_id"] if r else None
    return {"slot_id": slot, "in_cabinet": in_cab, "reserve_id": spare, "swap": swap, "older": older,
            "full": not in_cab and shelves.cabinet_spool(conn, product_id) is None,
            # not full: the free slots are kept for other colors or take other materials
            "blocked": not in_cab and shelves.cabinet_spool(conn, product_id) is None and bool(shelves.free_cabinet_slots(conn))}


# spool id -> its tag fields before a scan linked it to an unscanned spool (gone after a restart)
_LINKED: dict = {}


def unlink_new(conn: sqlite3.Connection, spool_id: int, tag: dict) -> dict:
    """A scan linked this tag to an unscanned spool, but the spool scanned is a new one: the old spool gets back its
    state from before (no tag), the scanned one is stored as a new spool (see store_auto). Returns the new spool."""
    s = logic.get_spool(conn, spool_id)
    last = conn.execute("SELECT action FROM events WHERE spool_id = ? ORDER BY id DESC LIMIT 1", (spool_id,)).fetchone()
    if not tag.get("tray_uid") or s["tray_uid"] != tag["tray_uid"] or not last or last["action"] != "linked":
        raise InventoryError("This spool was not just linked with that tag")
    b = _LINKED.get(spool_id) or {"tag_uid": None, "weight_g": s["weight_g"], "production": s["production"], "tag_json": None,
                                  "received_at": s["received_at"]}
    conn.execute("UPDATE spools SET tray_uid = NULL, tag_uid = ?, weight_g = ?, production = ?, tag_json = ?, received_at = ?, "
                 "updated_at = datetime('now', 'localtime') WHERE id = ?",
                 (b["tag_uid"], b["weight_g"], b["production"], b["tag_json"], b["received_at"], spool_id))
    logic.log(conn, spool_id, "tag_released", tag["tray_uid"][:8])
    new, _ = store_auto(conn, tag, s["product_id"], ordered=False)      # "I had it already" was the answer before
    _LINKED.pop(spool_id, None)
    return new


def apply_tag(conn: sqlite3.Connection, spool_id: int, tag: dict) -> None:
    conn.execute(
        "UPDATE spools SET tray_uid = ?, tag_uid = ?, weight_g = ?, production = ?, "
        "tag_json = COALESCE(?, tag_json), "
        "received_at = COALESCE(received_at, date('now', 'localtime')), "
        "updated_at = datetime('now', 'localtime') WHERE id = ?",
        (tag["tray_uid"], tag.get("uid"), tag.get("weight_g"), tag.get("production"),
         json.dumps(tag) if "hotend_min_c" in tag else None, spool_id))


def candidates_for(conn: sqlite3.Connection, tag: dict) -> list:
    """Products that might match the tag: same line first, unmapped ones first."""
    rows = conn.execute(
        "SELECT p.id, p.color_name, p.name_en, p.name_de, p.bambu_no, p.hex, l.name AS line, "
        "  (SELECT COUNT(*) FROM tag_map t WHERE t.product_id = p.id) AS mapped "
        "FROM products p JOIN lines l ON l.id = p.line_id "
        "ORDER BY (l.name = ?) DESC, mapped, l.name, p.bambu_no",
        (tag.get("detailed_type", ""),)).fetchall()
    return [dict(r) for r in rows]


def map_variant(conn: sqlite3.Connection, variant_id: str, product_id: int) -> None:
    conn.execute("INSERT OR REPLACE INTO tag_map (variant_id, product_id) VALUES (?, ?)",
                 (variant_id, product_id))
    logic.log(conn, None, "assigned", f"{variant_id} -> product {product_id}")


def create_product(conn: sqlite3.Connection, line: str, color_name: str,
                   bambu_no: Optional[str], hex_color: Optional[str]) -> int:
    """Create a product (and its line if needed). Returns the product id."""
    from .db import ZONES, DEFAULT_ZONE
    bambu_no = (bambu_no or "").strip() or None
    if bambu_no and not re.fullmatch(r"[0-9A-Za-z-]{1,16}", bambu_no):
        raise InventoryError("Please enter the Bambu Lab number as on the label (digits)")
    if bambu_no and conn.execute("SELECT 1 FROM products WHERE bambu_no = ?", (bambu_no,)).fetchone():
        raise InventoryError("There is already a color with this number. Choose it in the list.")
    if hex_color and not re.fullmatch(r"#[0-9A-Fa-f]{6}", hex_color):
        hex_color = None
    conn.execute("INSERT OR IGNORE INTO lines (name, zone) VALUES (?, ?)",
                 (line, ZONES.get(line, DEFAULT_ZONE)))
    line_id = conn.execute("SELECT id FROM lines WHERE name = ?", (line,)).fetchone()["id"]
    cur = conn.execute("INSERT INTO products (id, line_id, color_name, name_de, name_en, bambu_no, hex) "
                       "VALUES (?, ?, ?, ?, ?, ?, ?)",
                       (db.next_product(conn), line_id, color_name, color_name, color_name, bambu_no or None, hex_color))
    return cur.lastrowid


def store_new(conn: sqlite3.Connection, tag: dict, product_id: int, slot_id: str,
              is_refill: bool = False, price: Optional[float] = None, manual: bool = False, not_ordered: bool = False, order: str = "",
              force: bool = False) -> dict:
    """Store a new (scanned) spool. manual: the user picked another slot than the suggested one.
    not_ordered (#180): an older spool scanned for the first time, it does not count as delivered for an open order.
    order: the recorded order it came with. force: also on a slot locked for something else."""
    if conn.execute("SELECT 1 FROM spools WHERE tray_uid = ?", (tag["tray_uid"],)).fetchone():
        raise InventoryError("This spool is already registered")
    in_cab = check_target(conn, product_id, slot_id, None, force)
    cur = conn.execute(
        "INSERT INTO spools (product_id, is_refill, bought_refill, slot_id, in_cabinet, price, manual_place, not_ordered, order_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        (product_id, 1 if is_refill else 0, 1 if is_refill else 0, slot_id, in_cab, price, 1 if manual else 0, 1 if not_ordered else 0, order or None))
    apply_tag(conn, cur.lastrowid, tag)
    logic.log(conn, cur.lastrowid, "stored", slot_id)
    return logic.get_spool(conn, cur.lastrowid)


def store_auto(conn: sqlite3.Connection, tag: dict, product_id: int, reserve: bool = False, prefer: str = "", ordered: bool = True) -> tuple:
    """Store a scanned spool without asking (spool, newly stored). The slot is chosen now, not when it was scanned: two spools
    scanned quickly one after the other would get the same one. prefer: the order being scanned, before all others. ordered: False for a spool that came with none."""
    old = conn.execute(SPOOL_SELECT + " WHERE s.tray_uid = ?", (tag["tray_uid"],)).fetchone()
    if old is not None:         # scanned twice (both sides of a spool), or another screen was faster
        return dict(old), False
    from . import orderbook
    o = ordered and ((orderbook.next_order(conn, product_id, prefer) if prefer else None) or orderbook.next_order(conn, product_id)) or {}
    slot = reserves.reserve_for(conn, shelves.line_of(conn, product_id)) if reserve else shelves.propose_slot(conn, product_id)[0]
    return store_new(conn, tag, product_id, slot, bool(o.get("refill")), o.get("price"), not_ordered=not ordered, order=o.get("order") or ""), True


def check_target(conn: sqlite3.Connection, product_id: int, slot_id: str,
                 spool_id: Optional[int], force: bool = False, back: bool = False) -> int:
    slot = conn.execute("SELECT * FROM slots WHERE id = ?", (slot_id,)).fetchone()
    if slot is None:
        raise InventoryError(f"Slot {slot_id} doesn't exist")
    if slot["kind"] == "overflow":
        return 0
    holder = conn.execute("SELECT id FROM spools WHERE slot_id = ? AND in_cabinet = 1",
                          (slot_id,)).fetchone()
    if holder is not None and holder["id"] != spool_id:
        raise InventoryError(f"Slot {slot_id} is occupied")
    same = None if back else shelves.color_blocks(conn, product_id, slot_id, (spool_id,))
    if same is not None:
        raise InventoryError(f"This filament is already in the cabinet ({same['slot_id']}). Further spools belong on the shelves.")
    if not force and not back:
        shelves.check_lock(conn, product_id, slot_id)
    return 1


# ---------------------------------------------------------------- reset, bulk inventory

RESET_WORD = "RESET"


def reset_storage(conn: sqlite3.Connection) -> int:
    """Remove all spools. Catalog, tag mappings and slots stay."""
    n = conn.execute("SELECT COUNT(*) FROM spools").fetchone()[0]
    for r in conn.execute("SELECT id FROM spools").fetchall():      # new spools start at number 1 again: old prints must not show them
        actions.forget_in_prints(conn, logic.get_spool(conn, r["id"]))
    conn.execute("DELETE FROM usage")
    conn.execute("UPDATE events SET spool_id = NULL")
    conn.execute("DELETE FROM spools")
    conn.execute("DELETE FROM slot_locks")
    logic.log(conn, None, "reset", f"{n} spools removed")
    return n


def batch_preview(conn: sqlite3.Connection, tag: dict, before: list = ()) -> dict:
    """Like handle_scan but without changing anything (for the bulk inventory list). before: the tags scanned earlier
    in the same list; those of the same color are stored first as batch_commit does, so a second spool of a color shows
    as new (not as the same unscanned spool of the stock) or as having no place."""
    began = not conn.in_transaction
    if began:       # the write lock right away: waits while the list is being stored instead of failing as "locked"
        conn.execute("BEGIN IMMEDIATE")
    conn.execute("SAVEPOINT preview")
    try:
        reserve = tidying.has_reserve(conn)
        for t in before:
            if t.get("tray_uid") == tag.get("tray_uid") or t.get("variant_id") != tag.get("variant_id"):
                continue
            p = handle_scan(conn, t)        # links an unscanned spool of the stock
            if p["kind"] == "new":
                try:
                    slot = reserves.reserve_for(conn, p["product"].get("line") or "") if reserve else shelves.propose_slot(conn, p["product"]["id"])[0]
                    store_new(conn, t, p["product"]["id"], slot)
                except InventoryError:
                    pass
        r = handle_scan(conn, tag)
    finally:
        conn.execute("ROLLBACK TO preview")
        conn.execute("RELEASE preview")
        if began:
            conn.rollback()
    return r


_TAG_FIELDS = ("tray_uid", "tag_uid", "weight_g", "production", "tag_json", "received_at")     # what _apply_tag sets


def batch_discard(conn: sqlite3.Connection, items: list) -> dict:
    """Undo a stored list ("Discard the scans", before anything was put away) as if it was never scanned. items:
    batch_commit's results. New spools are deleted, spools of the stock linked now lose the tag again, spools stored
    again are empty again. Only spools that still carry the scanned tag (changed meanwhile: left as they are)."""
    out = {"deleted": 0, "unlinked": 0, "emptied": 0}
    for x in items:
        sp, b = x.get("spool") or {}, x.get("before")
        row = conn.execute("SELECT * FROM spools WHERE id = ?", (sp.get("id"),)).fetchone()
        if row is None or not row["tray_uid"] or row["tray_uid"] != sp.get("tray_uid"):
            continue
        if x.get("action") == "new":
            actions.delete_spool(conn, row["id"])
            out["deleted"] += 1
        elif x.get("action") == "linked" and b:
            conn.execute("UPDATE spools SET " + ", ".join(f"{k} = ?" for k in _TAG_FIELDS) + ", updated_at = datetime('now','localtime') "
                         "WHERE id = ?", (*(b.get(k) for k in _TAG_FIELDS), row["id"]))
            logic.log(conn, row["id"], "tag_released", f"Tag {row['tray_uid'][:8]}")
            out["unlinked"] += 1
        elif x.get("action") == "restored" and b and row["status"] != "empty":
            conn.execute("UPDATE spools SET status = 'empty', slot_id = NULL, in_cabinet = 0, needs_return = ?, ams_slot = ?, "
                         "empty_counted = ?, empty_ams = ?, manual_place = ?, updated_at = datetime('now','localtime') WHERE id = ?",
                         (b.get("needs_return") or 0, b.get("ams_slot"), b.get("empty_counted"), b.get("empty_ams"),
                          b.get("manual_place") or 0, row["id"]))
            if b.get("empty_counted") if b.get("empty_counted") is not None else not row["is_refill"]:
                actions.count_empty(conn, 1)       # as _unempty took it back
            logic.log(conn, row["id"], "empty", row["slot_id"] or "")
            out["emptied"] += 1
    return out


def batch_commit(conn: sqlite3.Connection, tags: list, reserve: bool = False, from_order: bool = False,
                 restore: tuple = ()) -> list:
    """Store all collected spools, sorted by line and number so neighbours on the rods match.
    reserve: all new spools go to the reserve of their storage instead of a slot.
    from_order: spools of colors in an open order came with it (price and refill from there), else they are older stock.
    restore: tray uids of spools marked as empty that are stored again (the page asked), like new ones ("restored").
    Returns the placement list sorted by slot; linked and restored spools carry "before" (for batch_discard)."""
    from . import orderbook
    results = []
    previews = [(t, batch_preview(conn, t)) for t in tags]
    untagged = {r["id"]: dict(r) for r in conn.execute(        # spools of the stock that a scan may link now
        "SELECT id, " + ", ".join(_TAG_FIELDS) + " FROM spools WHERE tray_uid IS NULL")}

    def order(item):
        r = item[1]
        prod = r.get("product") or r.get("spool") or {}
        return db.sort_key(prod.get("line") or "", prod.get("bambu_no"))

    for tag, _ in sorted(previews, key=order):
        r = handle_scan(conn, tag, ask_order=from_order)
        if r["kind"] == "new":
            if reserve:
                slot = reserves.reserve_for(conn, r["product"].get("line") or shelves.line_of(conn, r["product"]["id"]))
            else:
                slot, _cab = shelves.propose_slot(conn, r["product"]["id"])
            o = orderbook.next_order(conn, r["product"]["id"])
            mine = (o or {}) if from_order else {}
            spool = store_new(conn, tag, r["product"]["id"], slot, bool(mine.get("refill")), mine.get("price"),
                              not_ordered=bool(o) and not from_order, order=mine.get("order") or "")
            results.append({"action": "new", "spool": spool})
        elif r["kind"] == "duplicate":
            results.append({"action": "duplicate", "tag": tag, "product": r["product"]})
        elif r["kind"] == "known" and r["spool"]["status"] == "empty" and tag["tray_uid"] in restore:
            sp = r["spool"]
            try:
                slot = reserves.reserve_for(conn, sp["line"]) if reserve else shelves.propose_slot(conn, sp["product_id"])[0]
            except InventoryError:          # no place at all: it stays marked as empty
                results.append({"action": "known", "spool": sp})
                continue
            before = {k: sp[k] for k in ("needs_return", "ams_slot", "empty_counted", "empty_ams", "manual_place")}
            actions.unempty(conn, sp)
            conn.execute("UPDATE spools SET status = 'stored', slot_id = ?, in_cabinet = ?, needs_return = 0, ams_slot = NULL, "
                         "updated_at = datetime('now','localtime') WHERE id = ?", (slot, check_target(conn, sp["product_id"], slot, sp["id"]), sp["id"]))
            logic.log(conn, sp["id"], "put_back", slot)
            results.append({"action": "restored", "spool": logic.get_spool(conn, sp["id"]), "before": before})
        elif r["kind"] == "linked":
            results.append({"action": "linked", "spool": r["spool"], "before": untagged.get(r["spool"]["id"])})
        elif r["kind"] == "known":
            results.append({"action": "known", "spool": r["spool"]})
        else:
            results.append({"action": "unknown", "tag": tag})

    def place(x):
        sid = (x.get("spool") or {}).get("slot_id") or "ZZZ"
        s = conn.execute("SELECT kind, cabinet, row, pos FROM slots WHERE id = ?", (sid,)).fetchone()
        return (0, s["cabinet"], s["row"], s["pos"]) if s and s["kind"] == "cabinet" else \
               (1, s["cabinet"], s["row"], 0) if s else (2, "", 0, 0)
    results.sort(key=place)
    return results


# ------------------------------------------------------------------ retrofitted tags (NTAG stickers)

def unlinked_spools(conn: sqlite3.Connection) -> list:
    """Spools without a tag that can get a sticker."""
    return [dict(r) for r in conn.execute(
        SPOOL_SELECT + " WHERE s.tray_uid IS NULL AND s.status != 'empty' ORDER BY l.name, p.color_name, s.id")]


def plain_scan(conn: sqlite3.Connection, tag: dict) -> dict:
    known = conn.execute(SPOOL_SELECT + " WHERE s.tray_uid = ?", (tag["tray_uid"],)).fetchone()
    if known is not None:
        return {"kind": "known", "tag": None, "spool": dict(known)}
    return {"kind": "plain", "tag": tag, "unlinked": unlinked_spools(conn)}


def link_plain(conn: sqlite3.Connection, spool_id: int, tag: dict) -> dict:
    """Link a retrofitted sticker (NFC-<UID>) to a spool without a tag."""
    uid = str(tag.get("uid") or "").upper()
    if not uid or not re.fullmatch(r"[0-9A-F]{8,20}", uid) or tag.get("tray_uid") != "NFC-" + uid:
        raise InventoryError("Invalid tag")
    sp = logic.get_spool(conn, spool_id)
    if sp["tray_uid"]:
        raise InventoryError("This spool already has a tag")
    other = conn.execute("SELECT id FROM spools WHERE tray_uid = ?", (tag["tray_uid"],)).fetchone()
    if other is not None:
        raise InventoryError("This tag already belongs to another spool")
    conn.execute("UPDATE spools SET tray_uid = ?, tag_uid = ?, updated_at = datetime('now', 'localtime') WHERE id = ?",
                 (tag["tray_uid"], uid, spool_id))
    logic.log(conn, spool_id, "linked", f"Tag {uid[:8]}")
    return logic.get_spool(conn, spool_id)


def unlink_plain(conn: sqlite3.Connection, spool_id: int) -> dict:
    """Release a retrofitted sticker from its spool (Bambu tags cannot be released)."""
    sp = logic.get_spool(conn, spool_id)
    if not str(sp["tray_uid"] or "").startswith("NFC-"):
        raise InventoryError("Only added sticker tags can be removed")
    conn.execute("UPDATE spools SET tray_uid = NULL, tag_uid = NULL, updated_at = datetime('now', 'localtime') WHERE id = ?",
                 (spool_id,))
    logic.log(conn, spool_id, "tag_released", sp["tray_uid"][4:12])
    return logic.get_spool(conn, spool_id)
