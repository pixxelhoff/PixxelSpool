"""Storages: layout, slots, tidying up."""
from __future__ import annotations

import json

from starlette.exceptions import HTTPException

from .. import db, logic, settings, shelves, tidying
from ..live import broadcast
from ..web import Body, Router
from . import audit

router = Router()


@router.get("/api/reorg")
def reorg(mode: str = "zones"):
    with db.session() as conn:
        return tidying.sort_plan(conn) if mode == "sort" else tidying.reorg_plan(conn)


@router.get("/api/tidy")
def tidy(cab: str = "", keep: int = 0, reserve: int = 0, by: str = "", groups: str = "", gap: int = 0,
         rows: str = "", hue: str = "", pin: str = "", hold: str = "", orders: int = 0, gaps: int = 0, only: str = "",
         prefer: str = "", asis: int = 0):
    """by: "line", "color" or "mix" (colors with the materials mixed); groups: looks as blocks of their own (comma list); rows/hue: "" = the storage's settings;
    pin: JSON {spool id: slot} moved by hand in the preview; hold: spool ids that stay (comma list);
    gaps: only the spools waiting in the reserve go to free slots, the storage stays as it is (bulk inventory; only: just
    these spool ids, comma list); prefer: spool ids whose colors come in from the reserve first (scanned now, comma list);
    asis: each storage in the way it is ordered now (by, groups and gap only count when equal)."""
    try:
        pins = {int(k): str(v) for k, v in (json.loads(pin) if pin else {}).items()}
    except (ValueError, AttributeError):
        raise HTTPException(400, "Invalid pin")
    how = {"by": by or "line", "groups": [g for g in groups.split(",") if g in tidying.TIDY_GROUPS], "gap": max(0, min(9, gap)),
           "rows": None if rows == "" else rows == "1", "hue": None if hue == "" else hue == "1", "pin": pins,
           "hold": [int(x) for x in hold.split(",") if x.strip().isdigit()], "orders": bool(orders),
           "only": [int(x) for x in only.split(",") if x.strip().isdigit()],
           "prefer": [int(x) for x in prefer.split(",") if x.strip().isdigit()], "asis": bool(asis)}
    with db.session() as conn:
        return tidying.gaps_plan(conn, how) if gaps else tidying.tidy_plan(conn, cab, bool(keep), bool(reserve), how)


@router.get("/api/tidy/way")
def tidy_way(by: str = "", groups: str = "", hue: str = ""):
    """The order the storage has now (by, groups, hue), for ordering anew in that same way; by/groups/hue: the way set
    for tidying up, first when equal."""
    own = {"by": by, "groups": [g for g in groups.split(",") if g in tidying.TIDY_GROUPS], "hue": None if hue == "" else hue == "1"}
    with db.session() as conn:
        w = tidying.storage_way(conn, own if by in ("line", "color", "mix") else None)
    return {"by": w["by"], "groups": list(w.get("groups") or []), "hue": w.get("hue")}


@router.post("/api/tidy/back")
def tidy_back(payload: dict = Body()):
    """Tidying up stopped halfway: the moves that take the spools back to where they were ({"target": {spool id: slot}})."""
    raw = payload.get("target")
    if not isinstance(raw, dict) or len(raw) > 5000:
        raise HTTPException(400, "Invalid target")
    try:
        target = {int(k): str(v) for k, v in raw.items() if v}
    except (TypeError, ValueError):
        raise HTTPException(400, "Invalid target")
    with db.session() as conn:
        return {"steps": tidying.tidy_steps(conn, target)[0]}


@router.post("/api/slots/lock")
def slots_lock(payload: dict = Body()):
    """Keep slots for what lies there: {"slots": [ids], "for": "color" | "line" | null (unlock)}."""
    ids, what = payload.get("slots"), payload.get("for")
    if not isinstance(ids, list) or not ids or len(ids) > 2000 or what not in ("color", "line", None):
        raise logic.InventoryError("Invalid request")
    with db.session() as conn:
        n = shelves.lock_slots(conn, [str(x) for x in ids], what)
    broadcast({"type": "changed"})
    return {"ok": True, "count": n}


@router.post("/api/slots/keep")
def slots_keep(payload: dict = Body()):
    """Tidied up with "colors on order": {"slots": {slot id: product id}} stay free for those colors (replaces the ones before);
    {"remove": [slot ids]} lets these go."""
    gone = payload.get("remove")
    if gone is not None:            # {"remove": [slot ids]}: these slots are free for every color again
        if not isinstance(gone, list) or len(gone) > 2000:
            raise logic.InventoryError("Invalid request")
        with db.session() as conn:
            n = shelves.unkeep(conn, [str(x) for x in gone])
        broadcast({"type": "changed"})
        return {"ok": True, "count": n}
    raw = payload.get("slots")
    if not isinstance(raw, dict) or len(raw) > 2000:
        raise logic.InventoryError("Invalid request")
    try:
        slots = {str(k): int(v) for k, v in raw.items()}
    except (TypeError, ValueError):
        raise logic.InventoryError("Invalid request")
    with db.session() as conn:
        n = shelves.keep_ordered(conn, slots)
    broadcast({"type": "changed"})
    return {"ok": True, "count": n}


@router.get("/api/layout")
def layout_get():
    st = settings.load()
    return {"cabinets": st["cabinets"], "reserves": st.get("reserves") or []}


@router.post("/api/slot_letters")
def slot_letters_set(payload: dict = Body()):
    """Switch the letters of the slot codes (a set like Ü/H/V, RE/B/F, RE/T/D or single letters): every slot is renamed, the spools and the history
    move along. A backup is made first. Printed labels show the old codes afterwards."""
    if "letters" in payload:        # each letter picked on its own
        try:
            new = settings.clean_slot_letters(payload["letters"])
        except ValueError as e:
            raise logic.InventoryError(str(e))
    else:
        new = settings.SLOT_LETTERS.get(str(payload.get("set") or ""))
    if not new:
        raise logic.InventoryError("Unknown letters")
    old = settings.slot_letters()
    if new == old:
        return {"ok": True, "renamed": 0, "slot_letters": old}
    if any(c["code"] == new["res"] for c in db.cabinets()):
        raise logic.InventoryError(f"Code “{new['res']}” is used for the reserves, please choose another one")
    pre = db.backup("before-layout-change")
    settings.store_slot_letters(new)
    try:
        with db.session() as conn:
            res = db.apply_layout(conn, db.cabinets(), db.reserves())
            if not res["ok"]:       # cannot happen (only names change), but never leave half of it
                conn.rollback()
                raise logic.InventoryError("The slot codes could not be changed")
    except Exception:
        settings.store_slot_letters(old)
        raise
    audit.rename_slots(res.pop("map", {}))
    broadcast({"type": "changed"})
    return {**res, "backup": pre.name, "slot_letters": new}


@router.post("/api/layout")
def layout_apply(payload: dict = Body()):
    settings.fix_slot_letters()     # from the first saved storage on, the letters stay (printed labels)
    # keys in use until now: a storage or reserve added while another is removed must not take over its key
    st = settings.load()
    with db.session() as conn:
        taken = {r[0] for r in conn.execute("SELECT DISTINCT cabinet FROM slots")}
    taken |= {c.get("key") for c in (st.get("cabinets") or []) + (st.get("reserves") or [])} | set(st.get("climate") or {})
    taken = {str(k) for k in taken if k}
    try:
        cabs = settings.clean_cabinets(payload.get("cabinets"), taken)
        # #174: reserves without storage unit (left out = keep the saved ones)
        resv = payload["reserves"] if "reserves" in payload else settings.load().get("reserves")
        # a reserve in a storage that is saved together with it: "tmp" stands for the key the storage has just got
        new = {str(c["tmp"]): k["key"] for c, k in zip(payload["cabinets"], cabs) if c.get("tmp") and not c.get("key")}
        if new and isinstance(resv, list):
            resv = [{**r, "cab": new.get(str(r.get("cab")), r.get("cab"))} if isinstance(r, dict) else r for r in resv]
        resv = settings.clean_reserves(resv, cabs, taken)
    except ValueError as e:
        raise logic.InventoryError(str(e))
    if payload.get("check"):        # only what the change would do, for asking first; nothing is saved
        with db.session() as conn:
            res = _layout_check(conn, cabs, resv)
            conn.rollback()
        return res
    pre = db.backup("before-layout-change")
    with db.session(write=True) as conn:
        res = db.apply_layout(conn, cabs, resv)
        if not res["ok"]:
            conn.rollback()
            pre.unlink(missing_ok=True)
            pre.with_name(pre.stem + "-settings.json").unlink(missing_ok=True)
            return res
        settings.store_cabinets(cabs, resv)
    audit.rename_slots(res.pop("map", {}))
    broadcast({"type": "changed"})
    return {**res, "backup": pre.name, "cabinets": cabs, "reserves": resv}


def _layout_check(conn, cabs: list, resv: list) -> dict:
    """What saving this layout would do beyond the obvious (runs it, the caller rolls back): slot codes that change
    ("renamed", printed labels), slots kept free for a color that go ("kept"), colors lying more than once in a storage
    that no longer takes several per color ("dups"), spools of a material the storage no longer takes ("mats")."""
    old = {c["key"]: c for c in db.cabinets()}
    what = "l.name || ' ' || p.color_name"
    dups, mats = [], []
    for c in cabs:
        o = old.get(c["key"])
        if not o:
            continue
        if o.get("multi") and not c.get("multi"):
            dups += [{"cab": c["name"], "what": r[0], "n": r[1]} for r in conn.execute(
                f"SELECT {what}, COUNT(*) FROM spools s JOIN slots sl ON sl.id = s.slot_id JOIN products p ON p.id = s.product_id "
                "JOIN lines l ON l.id = p.line_id WHERE s.in_cabinet = 1 AND sl.kind = 'cabinet' AND sl.cabinet = ? "
                "GROUP BY s.product_id HAVING COUNT(*) > 1", (c["key"],))]
        if (o.get("mats") or []) != (c.get("mats") or []):
            n = sum(1 for r in conn.execute("SELECT l.name FROM spools s JOIN slots sl ON sl.id = s.slot_id JOIN products p ON p.id = s.product_id "
                                            "JOIN lines l ON l.id = p.line_id WHERE s.in_cabinet = 1 AND sl.kind = 'cabinet' AND sl.cabinet = ?", (c["key"],))
                    if db.takes(o, r[0]) and not db.takes(c, r[0]))
            if n:
                mats.append({"cab": c["name"], "n": n})
    locks = conn.execute("SELECT k.cabinet, k.row, k.pos, sl.id, COALESCE(l2.name || ' ' || p.color_name, l.name) FROM slot_locks k "
                         "JOIN slots sl ON sl.kind = 'cabinet' AND sl.cabinet = k.cabinet AND sl.row = k.row AND sl.pos = k.pos "
                         "LEFT JOIN products p ON p.id = k.product_id LEFT JOIN lines l2 ON l2.id = p.line_id "
                         "LEFT JOIN lines l ON l.id = k.line_id").fetchall()
    res = db.apply_layout(conn, cabs, resv)
    if not res["ok"]:
        return res
    have = {tuple(r) for r in conn.execute("SELECT cabinet, row, pos FROM slots WHERE kind = 'cabinet'")}
    kept = [{"slot": r[3], "what": r[4] or ""} for r in locks if (r[0], r[1], r[2]) not in have]
    return {"ok": True, "check": True, "renamed": sorted(res["map"].items()), "removed": res["removed"], "kept": kept, "dups": dups, "mats": mats}
