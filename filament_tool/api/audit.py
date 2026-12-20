"""Stock check: walking through the slots and scanning every spool."""
from __future__ import annotations

import json
import logging
import sqlite3
from typing import Optional

from .. import db, logic, scanning
from ..live import broadcast
from ..web import Body, Router
from . import scans

router = Router()

# reached: the furthest slot gone to (going back does not make the slots after it unchecked); uids: the unknown tags;
# free: spools lying on free slots, asked once at the end (None = not asked yet, "on" = scanning them, "done");
# guess: an unknown tag that may belong to an unscanned spool on another slot, until the page answers
walk: dict = {"active": False, "order": [], "idx": 0, "reached": 0, "seen": {}, "unknown": 0, "last": None, "skipped": [], "uids": [],
              "free": None, "guess": None}
_AUDIT_KEYS = ("active", "order", "idx", "reached", "seen", "unknown", "last", "skipped", "free")


def _audit_state() -> dict:
    return {k: walk[k] for k in _AUDIT_KEYS}


_AUDIT_FILE = db.DATA_DIR / "audit.json"     # the stock check so far, so a restart does not lose it


def changed() -> None:
    """Keep the stock check on disk and tell every open page."""
    try:
        if walk["active"]:
            tmp = _AUDIT_FILE.with_suffix(".tmp")
            tmp.write_text(json.dumps(walk, ensure_ascii=False, default=str), encoding="utf-8")
            tmp.replace(_AUDIT_FILE)
        elif _AUDIT_FILE.exists():
            _AUDIT_FILE.unlink()
    except OSError as e:
        logging.getLogger("audit").warning("Stock check not saved: %s", e)
    broadcast({"type": "audit", **_audit_state()})


def load() -> None:
    try:
        data = json.loads(_AUDIT_FILE.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return
    if isinstance(data, dict) and data.get("active") and isinstance(data.get("order"), list):
        fresh(True, data["order"])
        walk.update({k: data[k] for k in ("idx", "reached", "seen", "unknown", "skipped", "uids", "free") if k in data})


def fresh(active: bool = False, order: list = ()) -> None:
    walk.update(active=active, order=list(order), idx=0, reached=0, seen={}, unknown=0, last=None, skipped=[], uids=[],
                free=None, guess=None)


def _audit_seeds(conn: sqlite3.Connection, tag: dict) -> list:
    """Unscanned spools (in a place, not in the AMS) of the color a tag PixxelSpool doesn't know yet stands for."""
    if tag.get("plain") or not tag.get("variant_id"):
        return []
    m = (conn.execute("SELECT product_id FROM tag_map WHERE variant_id = ?", (tag["variant_id"],)).fetchone()
         or conn.execute("SELECT id AS product_id FROM products WHERE variant_id = ?", (tag["variant_id"],)).fetchone())
    return [dict(r) for r in conn.execute(
        "SELECT id, slot_id FROM spools WHERE product_id = ? AND tray_uid IS NULL AND status != 'empty' AND ams_slot IS NULL "
        "AND slot_id IS NOT NULL ORDER BY in_cabinet DESC, is_refill, id", (m["product_id"],))] if m else []


def _audit_apply(conn: sqlite3.Connection, spool_id: int, tag: dict):
    """Link the tag to that spool (as a normal scan would do, only with the right spool)."""
    scanning.apply_tag(conn, spool_id, tag)
    logic.log(conn, spool_id, "linked", f"Tag {tag['tray_uid'][:8]}")
    return conn.execute(logic.SPOOL_SELECT + " WHERE s.id = ?", (spool_id,)).fetchone()


def _audit_link(conn: sqlite3.Connection, tag: dict, here: Optional[str]):
    """A tag PixxelSpool doesn't know yet: an unscanned spool of its color is expected on this slot? Then it is that
    one, the tag is linked to it. One on another slot only: the page asks whether it is that one (guess)."""
    seeds = _audit_seeds(conn, tag) if here else []
    seed = next((x for x in seeds if x["slot_id"] == here), None)
    if seed:
        return _audit_apply(conn, seed["id"], tag)
    # asked once per tag: after "No" it is an unknown tag. Several such spools on other slots: all are offered
    # (those not checked yet first)
    others = [x for x in seeds if str(x["id"]) not in walk["seen"]] + [x for x in seeds if str(x["id"]) in walk["seen"]]
    others = [x for i, x in enumerate(others) if x["slot_id"] not in [y["slot_id"] for y in others[:i]]]  # one per slot
    if others and tag.get("tray_uid") not in walk["uids"]:
        walk["guess"] = {"tag": tag, "spool_id": others[0]["id"], "spool_ids": [x["id"] for x in others[:12]],
                         "found_at": here}
    return None


def rename_slots(rename: dict) -> None:
    """Slot codes changed while a stock check runs: its slots and findings move along."""
    if not (walk["active"] and rename):
        return
    walk["order"] = [rename.get(x, x) for x in walk["order"]]
    walk["skipped"] = [rename.get(x, x) for x in walk["skipped"]]
    for st in walk["seen"].values():
        st["found_at"] = rename.get(st.get("found_at"), st.get("found_at"))
    walk["last"] = None
    changed()


def _audit_done(conn: sqlite3.Connection, slot: Optional[str]) -> bool:
    """Every spool expected on this slot (not in the AMS, not taken out) is checked already."""
    ids = [r["id"] for r in conn.execute("SELECT id FROM spools WHERE slot_id = ? AND status = 'stored' AND ams_slot IS NULL",
                                         (slot,))]
    return all(str(i) in walk["seen"] for i in ids)


def _audit_unknown(uid) -> None:
    if uid not in walk["uids"]:       # the same tag twice is still one unknown spool
        walk["uids"].append(uid)
    walk["unknown"] = len(walk["uids"])


def scan(tag: dict) -> None:
    free = walk.get("free") == "on"        # spools from free slots: found, but on no slot of the walk
    here = None if free else walk["order"][walk["idx"]] if walk["order"] else None
    if walk.get("guess"):                  # a question left open: that tag counts as unknown, as before
        _audit_unknown(walk["guess"]["tag"].get("tray_uid"))
        walk["guess"] = None
    guess = None
    with db.session() as conn:
        r = conn.execute(logic.SPOOL_SELECT + " WHERE s.tray_uid = ?", (tag.get("tray_uid"),)).fetchone()
        linked = r is None and not free and _audit_link(conn, tag, here)
        r = r or linked or None
        if r is None and walk.get("guess"):
            g = walk["guess"]
            guess = [dict(x) for i in (g.get("spool_ids") or [g["spool_id"]])
                     for x in [conn.execute(logic.SPOOL_SELECT + " WHERE s.id = ?", (i,)).fetchone()] if x]
        nxt = walk["idx"] + 1
        while nxt < len(walk["order"]) and walk["order"][nxt] != (r and r["slot_id"]) and _audit_done(conn, walk["order"][nxt]):
            nxt += 1        # slots whose spools are all taken out or in the AMS: nothing to scan there
        if (not free and r is not None and r["slot_id"] != here and nxt < len(walk["order"]) and walk["order"][nxt] == r["slot_id"]
                and _audit_done(conn, here)):
            # this slot is complete and the spool belongs on the next one: the walk was on its way there already
            walk["idx"], walk["reached"] = nxt, max(walk["reached"], nxt)
            here = r["slot_id"]
    if linked:
        broadcast({"type": "changed"})
    if r is None and guess:             # "Is this the spool from …?"
        walk["last"] = {"kind": "guess", "spool": guess[0], "spools": guess, "found_at": here}
    elif r is None:
        _audit_unknown(tag.get("tray_uid"))
        walk["last"] = {"kind": "unknown"}
    elif r["status"] == "empty":        # marked as empty, but here it is: the page offers to store it again
        walk["last"] = {"kind": "empty", "spool": dict(r), "found_at": here}
    else:
        sp = dict(r)
        kind = "free" if free else "ok" if sp["slot_id"] == here else "misplaced"
        walk["seen"][str(sp["id"])] = {"kind": kind, "found_at": here}
        # on its slot, but taken out or in the AMS according to PixxelSpool: the page offers "Put back"
        out = kind == "ok" and (sp["status"] == "in_use" or sp["ams_slot"])
        walk["last"] = {"kind": "out" if out else kind, "spool": sp, "found_at": here}
    changed()


@router.get("/api/audit")
def audit_get():
    return _audit_state()


@router.post("/api/audit/start")
def audit_start(payload: dict = Body({})):
    """Start the stock check. A running check is never started over (another page joins it), and spools scanned for
    the bulk inventory are only dropped with drop_batch=true (the page asks first)."""
    if walk["active"]:
        raise logic.InventoryError("A stock check is running. Finish or cancel it first.")
    if scans.batch["active"] and scans.batch["tags"] and not (payload or {}).get("drop_batch"):
        raise logic.InventoryError("A bulk inventory is running. Finish or cancel it first.")
    with db.session() as conn:
        rows = conn.execute("SELECT DISTINCT s.slot_id, sl.kind, sl.cabinet, sl.row, sl.pos FROM spools s "
                            "JOIN slots sl ON sl.id = s.slot_id WHERE s.status != 'empty'").fetchall()
    # the storages, then the reserves, each in the order of the settings (as the storage page shows them)
    rank = {c["key"]: i for i, c in enumerate(db.cabinets() + db.reserves())}
    rows = sorted(rows, key=lambda r: (r["kind"] != "cabinet", rank.get(r["cabinet"], len(rank)), r["cabinet"], r["row"], r["pos"]))
    scans.batch_set(active=False, tags=[], items=[])     # the bulk inventory bar must go away on every screen
    db.backup("before-audit")       # what the check books, swaps or empties can be undone as a whole
    fresh(True, [r[0] for r in rows])
    changed()
    return _audit_state()


@router.post("/api/audit/goto")
def audit_goto(payload: dict = Body()):
    """Go to a slot. skip=true: the current slot stays unchecked (not counted as missing in the result)."""
    cur = walk["order"][walk["idx"]] if walk["order"] else None
    if payload.get("skip") and cur and cur not in walk["skipped"]:
        walk["skipped"].append(cur)
    elif not payload.get("skip") and cur in walk["skipped"] and int(payload.get("idx", 0)) > walk["idx"]:
        walk["skipped"].remove(cur)
    walk["idx"] = max(0, min(int(payload.get("idx", 0)), max(len(walk["order"]) - 1, 0)))
    walk["reached"] = max(walk.get("reached", 0), walk["idx"])
    walk["last"] = None
    if walk.get("guess"):        # walked on without answering: an unknown tag, as before
        _audit_unknown(walk["guess"]["tag"].get("tray_uid"))
        walk["guess"] = None
    changed()
    return _audit_state()


@router.post("/api/audit/confirm")
def audit_confirm(payload: dict = Body()):
    sid, at = payload.get("spool_id"), payload.get("found_at")
    # only while a stock check runs, for a spool id and a slot code (nothing else lands in the state sent to every page)
    if not walk["active"] or not isinstance(sid, int) or isinstance(sid, bool) \
            or not (at is None or isinstance(at, str) and len(at) <= 40):
        raise logic.InventoryError("Invalid request")
    sid = str(sid)
    if not payload.get("undo"):
        with db.session() as conn:
            logic.get_spool(conn, int(sid))       # "Spool not found"
    if payload.get("undo"):
        walk["seen"].pop(sid, None)
    elif payload.get("missing"):      # "Missing": the spool is not on its slot
        walk["seen"][sid] = {"kind": "missing", "found_at": None, "manual": True}
    else:
        walk["seen"][sid] = {"kind": "ok", "found_at": payload.get("found_at"), "manual": True}
    last = walk["last"] or {}
    if last.get("kind") == "unknown" or str((last.get("spool") or {}).get("id")) == sid:   # dealt with: the walk goes on
        walk["last"] = None
    changed()
    return _audit_state()


@router.post("/api/audit/guess")
def audit_guess(payload: dict = Body()):
    """The answer to "Is this the spool from …?": yes = the tag is linked to that spool (spool_id: the one picked of
    several), found here; no = unknown tag."""
    g = walk.get("guess")
    if not walk["active"] or not g:
        raise logic.InventoryError("Invalid request")
    cands = g.get("spool_ids") or [g["spool_id"]]
    pick = payload.get("spool_id")
    pick = int(pick) if isinstance(pick, (int, str)) and str(pick).isdigit() else None if pick is None else -1
    if payload.get("yes") is True and pick is not None and pick not in cands:
        raise logic.InventoryError("Invalid request")
    pick = cands[0] if pick is None else pick
    walk["guess"], uid = None, g["tag"].get("tray_uid")
    sp = None
    if payload.get("yes") is True:
        with db.session() as conn:
            free = conn.execute("SELECT 1 FROM spools WHERE id = ? AND tray_uid IS NULL", (pick,)).fetchone()
            taken = conn.execute("SELECT 1 FROM spools WHERE tray_uid = ?", (uid,)).fetchone()
            sp = dict(_audit_apply(conn, pick, g["tag"])) if free and not taken else None
    if sp:
        kind = "ok" if sp["slot_id"] == g["found_at"] else "misplaced"
        walk["seen"][str(sp["id"])] = {"kind": kind, "found_at": g["found_at"]}
        walk["last"] = {"kind": kind, "spool": sp, "found_at": g["found_at"]}
        broadcast({"type": "changed"})
    else:
        _audit_unknown(uid)
        walk["last"] = {"kind": "unknown"}
    changed()
    return _audit_state()


@router.post("/api/audit/free")
def audit_free(payload: dict = Body()):
    """End of the walk: scan the spools lying on free slots now (on=true), or that part is done (on=false)."""
    if not walk["active"]:
        raise logic.InventoryError("Invalid request")
    walk["free"], walk["last"] = ("on" if payload.get("on") is True else "done"), None
    changed()
    return _audit_state()


@router.post("/api/audit/stop")
def audit_stop():
    fresh()
    changed()
    return _audit_state()
