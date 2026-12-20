"""Spools in the AMS: recognising them, assigning one to a slot, taking it out, what a print used."""
from __future__ import annotations

import sqlite3
from typing import Optional

from . import actions, logic, reserves, scanning, shelves
from .logic import InventoryError, SPOOL_SELECT


def _hex_dist(a: str, b: str) -> int:
    try:
        x, y = bytes.fromhex(a.lstrip("#")[:6]), bytes.fromhex(b.lstrip("#")[:6])
    except (ValueError, AttributeError):
        return 10 ** 6
    if len(x) != 3 or len(y) != 3:
        return 10 ** 6
    return sum((i - j) ** 2 for i, j in zip(x, y))


def ams_products(conn: sqlite3.Connection, tray: dict) -> list:
    """Products matching an AMS spool exactly (same Bambu material id and color)."""
    hexc = (tray.get("color") or "")[:7].lower()
    return [r["id"] for r in conn.execute(
        "SELECT p.id FROM products p WHERE p.material_id = ? AND lower(p.hex) = ? ORDER BY p.in_catalog DESC, p.id",
        (tray.get("filament_id"), hexc)).fetchall()]


def ams_candidates(conn: sqlite3.Connection, tray: dict, limit: int = 30) -> list:
    """Products to pick from when the AMS color is not in the catalog: same material first, then by color."""
    hexc = (tray.get("color") or "")[:7].lower()
    rows = [dict(r) for r in conn.execute(
        "SELECT p.id, p.color_name, p.name_en, p.name_de, p.bambu_no, p.hex, p.colors, p.material_id, l.name AS line "
        "FROM products p JOIN lines l ON l.id = p.line_id WHERE p.in_catalog = 1 OR EXISTS "
        "(SELECT 1 FROM spools s WHERE s.product_id = p.id)").fetchall()]
    same = tray.get("filament_id") or ""
    typ = (tray.get("type") or "").upper()
    for r in rows:
        r["same"] = bool(same) and r["material_id"] == same
        r["dist"] = _hex_dist(r["hex"] or "", hexc)
    # nothing with the same material id: fall back to lines named like the AMS type (e.g. "PLA")
    if not any(r["same"] for r in rows) and typ:
        for r in rows:
            r["same"] = (r["line"] or "").upper().split(" ")[0] == typ.split(" ")[0]
    rows.sort(key=lambda r: (not r["same"], r["dist"]))
    return [{k: r[k] for k in ("id", "color_name", "name_en", "name_de", "bambu_no", "hex", "colors", "line", "same")}
            for r in rows[:limit]]


def adopt_ams(conn: sqlite3.Connection, tray: dict, product_id: Optional[int] = None, from_order: Optional[bool] = None,
              order: Optional[str] = None) -> dict:
    """Take over a spool that sits in the AMS without scanning it (the AMS has read its Bambu tag).

    An unscanned spool of the same color already in storage is linked (no second spool). Otherwise a new spool
    is added with a storage slot. product_id: chosen by the user when the color is not in the catalog.
    from_order: the color is in an open order and the spool came with it (True: always a new spool, with the price and
    refill of the order) or not (False: it does not count as delivered). order: which one, with several."""
    from . import orderbook
    uuid = (tray.get("tray_uuid") or "").upper()
    if not uuid:
        raise InventoryError("There is no spool with a Bambu tag in this AMS slot")
    if conn.execute("SELECT 1 FROM spools WHERE tray_uid = ?", (uuid,)).fetchone():
        raise InventoryError("This spool is already in storage")
    if product_id is None:
        prods = ams_products(conn, tray)
        if not prods:
            hexc = (tray.get("color") or "")[:7].lower()
            raise InventoryError(f"Color {hexc} ({tray.get('label') or tray.get('type')}) not found in the catalog")
        product_id = prods[0]
    elif conn.execute("SELECT 1 FROM products WHERE id = ?", (product_id,)).fetchone() is None:
        raise InventoryError("Color not found")
    try:
        weight = int(float(tray.get("tray_weight") or 0)) or None
    except ValueError:
        weight = None
    tag = {"tray_uid": uuid, "uid": (tray.get("tag_uid") or "")[:8].upper() or None, "weight_g": weight, "production": None}
    # an unscanned spool of this color (added by hand or from the initial stock): link it, rod spool first
    seed = conn.execute(
        "SELECT id FROM spools WHERE product_id = ? AND tray_uid IS NULL AND status != 'empty' AND ams_slot IS NULL "
        "ORDER BY in_cabinet DESC, (opened_at IS NOT NULL) DESC, is_refill, id LIMIT 1", (product_id,)).fetchone()
    if seed is not None and not from_order:
        sid = seed["id"]
        scanning.apply_tag(conn, sid, tag)
        if not conn.execute("SELECT slot_id FROM spools WHERE id = ?", (sid,)).fetchone()["slot_id"]:
            slot, in_cab = shelves.propose_slot(conn, product_id)
            conn.execute("UPDATE spools SET slot_id = ?, in_cabinet = ? WHERE id = ?", (slot, in_cab, sid))
        logic.log(conn, sid, "linked", f"Tag {uuid[:8]}")
        linked = True
    else:
        slot, in_cab = shelves.propose_slot(conn, product_id)
        o = (orderbook.next_order(conn, product_id, order) if from_order is not False else None) or {}
        refill = 1 if o.get("refill") else 0
        cur = conn.execute("INSERT INTO spools (product_id, slot_id, in_cabinet, price, is_refill, bought_refill, not_ordered, order_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                           (product_id, slot, in_cab, o.get("price"), refill, refill, 1 if from_order is False else 0, o.get("order") or None))
        sid = cur.lastrowid
        scanning.apply_tag(conn, sid, tag)
        logic.log(conn, sid, "stored", f"{slot} (taken over from AMS)")
        linked = False
    remain = tray.get("remain")
    conn.execute("UPDATE spools SET status = 'in_use', ams_slot = ?, printer_id = ?, needs_return = 0, "
                 "opened_at = COALESCE(opened_at, date('now','localtime')), "
                 "remain_pct = COALESCE(?, remain_pct) WHERE id = ?",
                 (tray.get("name"), tray.get("printer") or "p1",
                  remain if isinstance(remain, (int, float)) and remain > 0 else None, sid))      # 0 %: just put in, not measured yet
    if not linked:
        sib = actions.cabinet_sibling(conn, sid)
        if sib and not sib["opened_at"] and sib["status"] == "stored":
            actions.swap_with_cabinet(conn, sid)
    logic.log(conn, sid, "to_ams", tray.get("name") or "")
    conn.execute("UPDATE spools SET refill_ask = 1 WHERE id = ? AND is_refill = 1", (sid,))
    shelves.ams_free_slot(conn, sid)
    return {**logic.get_spool(conn, sid), "linked": linked}


def no_tag_tray(tray: dict) -> bool:
    """An occupied AMS slot or external holder whose spool has no Bambu tag (the printer only knows the material
    set by hand). An AMS slot also counts when the AMS reports a spool but no material is set for it."""
    typ = (tray.get("type") or "").strip()
    name = str(tray.get("name") or "")
    if tray.get("tray_uuid") or not (name.startswith("AMS ") or name.startswith("External spool")):
        return False
    if name.startswith("External spool"):   # #111: no sensor there, a spool can be assigned even without a material set
        return True
    return (bool(typ) and typ.lower() != "empty") or (name.startswith("AMS ") and tray.get("occupied") is True)


def assign_candidates(conn: sqlite3.Connection, tray: dict, refill: bool = False) -> list:
    """Spools from storage that may sit in this AMS slot: not empty, not in an AMS. Spools without a Bambu tag first,
    then the same material (AMS type vs. line name), then the closest color.
    refill: put in during a print (the AMS reads a chip only afterwards): the same material first, then spools from the
    reserve, the same color first, oldest first; once the AMS reads the chip, PixxelSpool corrects a wrong guess by itself."""
    hexc = (tray.get("color") or "")[:7].lower()
    typ = (tray.get("type") or "").upper().split(" ")[0]
    rows = [dict(r) for r in conn.execute(
        SPOOL_SELECT + " WHERE s.status != 'empty' AND s.ams_slot IS NULL").fetchall()]
    for r in rows:
        uid = r["tray_uid"] or ""
        r["chip"] = bool(uid) and not uid.startswith("NFC-")
        r["same"] = bool(typ) and typ in (r["line"] or "").upper().replace("-", " ").split(" ")
        r["dist"] = _hex_dist(r["hex"] or "", hexc)
    if refill:
        for r in rows:
            r["reserve"] = bool(r["slot_id"]) and not r["in_cabinet"]
        rows.sort(key=lambda r: (not r["same"], not r["reserve"], max(r["dist"], 3000) if hexc else 0, r["received_at"] or "9999", r["id"]))
    else:
        rows.sort(key=lambda r: (r["chip"], not r["same"], r["dist"], r["id"]))
    return [{k: r.get(k) for k in ("id", "line", "brand", "color_name", "name_en", "name_de", "hex", "colors", "slot_id",
                                   "remain_pct", "status", "tray_uid", "same", "chip", "opened_at", "weight_g", "net_g", "reserve")}
            for r in rows]


def assign_ams(conn: sqlite3.Connection, tray: dict, spool_id: int) -> dict:
    """Tell PixxelSpool which stored spool sits in an AMS slot without a Bambu tag. The spool then counts
    as in the AMS (its storage slot stays reserved) until the slot is empty again; finished prints use it up."""
    if not no_tag_tray(tray):
        raise InventoryError("Only a spool without a Bambu tag in an AMS slot can be assigned")
    pid = tray.get("printer") or "p1"
    if conn.execute("SELECT 1 FROM spools WHERE ams_slot = ? AND printer_id = ? AND ams_bound = 1",
                    (tray["name"], pid)).fetchone():
        raise InventoryError("A spool is already assigned to this AMS slot")
    s = logic.get_spool(conn, spool_id)
    if s["status"] == "empty":
        raise InventoryError("Spool is marked as empty")
    if s["ams_slot"]:
        raise InventoryError("This spool is already in the AMS")
    # what it was before, with its slot ("stored@S-1-2"), for a wrong choice (unbind_back). A new spool is opened now and full
    # ("stored*@S-1-2"): the printer can't measure one without a chip
    new = not s["opened_at"] and s["remain_pct"] is None
    if new:
        conn.execute("UPDATE spools SET opened_at = date('now','localtime'), remain_pct = 100 WHERE id = ?", (spool_id,))
    conn.execute("UPDATE spools SET ams_prev = (CASE WHEN needs_return = 1 THEN 'return' ELSE status END) || "
                 f"'{'*' if new else ''}' || COALESCE('@' || slot_id, ''), status = 'in_use', ams_slot = ?, printer_id = ?, ams_bound = 1, ams_auto = 0, dryer_until = NULL, "
                 "needs_return = 0, updated_at = datetime('now','localtime') WHERE id = ?", (tray["name"], pid, spool_id))
    if s["slot_id"] is None:
        slot, in_cab = shelves.propose_slot(conn, s["product_id"])
        conn.execute("UPDATE spools SET slot_id = ?, in_cabinet = ? WHERE id = ?", (slot, in_cab, spool_id))
    logic.log(conn, spool_id, "to_ams", tray["name"])
    shelves.ams_free_slot(conn, spool_id)
    return logic.get_spool(conn, spool_id)


def unbind_back(conn: sqlite3.Connection, spool_id: int) -> None:
    """A spool assigned by hand to an AMS slot was the wrong one: it is where it was before, on its old slot too."""
    s = logic.get_spool(conn, spool_id)
    prev, _, slot = str(s["ams_prev"] or "").partition("@")
    if prev.endswith("*") and s["remain_pct"] == 100 and not s["weighed"]:      # nothing printed with it: still unopened
        conn.execute("UPDATE spools SET opened_at = NULL, remain_pct = NULL WHERE id = ?", (spool_id,))
    prev = prev.rstrip("*")
    prev = prev if prev in ("stored", "in_use", "return") else "stored"
    conn.execute("UPDATE spools SET status = ?, ams_slot = NULL, printer_id = NULL, needs_return = ?, ams_bound = 0, ams_prev = NULL, "
                 "updated_at = datetime('now','localtime') WHERE id = ?",
                 ("in_use" if prev == "return" else prev, 1 if prev == "return" else 0, spool_id))
    if not s["slot_id"]:        # it had given its slot free (option "ams_frees")
        if slot:
            try:
                conn.execute("UPDATE spools SET slot_id = ?, in_cabinet = ? WHERE id = ?",
                             (slot, scanning.check_target(conn, s["product_id"], slot, spool_id), spool_id))
            except InventoryError:
                pass
        shelves.ams_back_slot(conn, spool_id)


def unassign_ams(conn: sqlite3.Connection, spool_id: int) -> dict:
    """Undo a wrong assignment: the spool is back where it was before, no "put back" reminder."""
    s = logic.get_spool(conn, spool_id)
    if not s["ams_bound"] or not s["ams_slot"]:
        raise InventoryError("This spool was not assigned by hand")
    unbind_back(conn, spool_id)
    logic.log(conn, spool_id, "from_ams", "assignment undone")
    return logic.get_spool(conn, spool_id)


def taken_out(conn: sqlite3.Connection, spool_id: int) -> None:
    """Taken out of its AMS slot or off the external holder: to be put back (the AMS, or a scale there, noticed it)."""
    conn.execute("UPDATE spools SET ams_slot = NULL, printer_id = NULL, needs_return = 1 WHERE id = ?", (spool_id,))
    shelves.ams_back_slot(conn, spool_id)     # it gave its slot free while in the AMS: a free slot, else the reserve
    reserves.rare_back(conn, spool_id)         # from the reserve for rarely used colors: back into storage if there is room
    logic.log(conn, spool_id, "from_ams", "to put back")


def use_grams(conn: sqlite3.Connection, spool_id: int, grams: float) -> float:
    """A print used this many grams of a spool the AMS can't measure (no Bambu tag): lower its remaining percent.
    Unknown remaining amount counts as a full spool, like in the statistics. Returns by how many points it went down."""
    s = logic.get_spool(conn, spool_id)
    if grams <= 0 or s["status"] == "empty":
        return 0
    net = float(s["weight_g"] or s["net_g"] or 1000)
    base = float(s["remain_pct"]) if s["remain_pct"] is not None else 100.0
    pct = round(max(0.0, base - grams * 100 / net), 1)
    conn.execute("UPDATE spools SET remain_pct = ?, opened_at = COALESCE(opened_at, date('now','localtime')), "
                 "updated_at = datetime('now','localtime') WHERE id = ?", (pct, spool_id))
    conn.execute("INSERT INTO usage (spool_id, remain_pct) VALUES (?, ?)", (spool_id, pct))
    return round(base - pct, 2)


def refill_on_spool(conn: sqlite3.Connection, spool_id: int, used_empty_spool: bool) -> dict:
    """A refill was found in the AMS, so it now sits on a spool: it is no longer a refill. used_empty_spool:
    the user took that spool from the stock of empty spools (counter −1)."""
    s = logic.get_spool(conn, spool_id)
    conn.execute("UPDATE spools SET refill_ask = 0, is_refill = 0 WHERE id = ?", (spool_id,))
    if s["is_refill"]:
        if used_empty_spool:
            actions.count_empty(conn, -1)
        logic.log(conn, spool_id, "refill_off", "empty spools −1" if used_empty_spool else "")
    return logic.get_spool(conn, spool_id)
