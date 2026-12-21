"""The reader: a scanned tag, storing several spools at once, the reader test."""
from __future__ import annotations

import json
import logging
import threading
import time
from typing import Optional

from starlette.responses import JSONResponse

from .. import clocks, db, live, logic, scanning, settings, tidying
from ..live import MOCK, broadcast
from ..web import Body, Router
from . import audit, machines

router = Router()

last_scan: Optional[dict] = None

batch: dict = {"active": False, "tags": [], "items": []}
_BATCH_FILE = db.DATA_DIR / "batch.json"     # the spools scanned so far, so a restart does not lose them
batch_lock = threading.Lock()      # a scan and storing the list never at the same time
BATCH_UNDO = db.DATA_DIR / "batch-undo.json"     # the list stored last, to discard it from the preview (also after a restart)


def _batch_save() -> None:
    try:
        if batch["active"]:
            tmp = _BATCH_FILE.with_suffix(".tmp")
            tmp.write_text(json.dumps({"active": True, "tags": batch["tags"]}, ensure_ascii=False, default=str), encoding="utf-8")
            tmp.replace(_BATCH_FILE)
        elif _BATCH_FILE.exists():
            _BATCH_FILE.unlink()
    except OSError as e:
        logging.getLogger("batch").warning("Scanned spools not saved: %s", e)


def batch_set(**kw) -> None:
    """Change the bulk inventory, keep it on disk and tell every open page."""
    batch.update(**kw)
    _batch_save()
    broadcast({"type": "batch", **_batch_state()})


def batch_load() -> None:
    try:
        data = json.loads(_BATCH_FILE.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return
    tags = [t for t in (data.get("tags") or []) if isinstance(t, dict) and t.get("tray_uid")] if isinstance(data, dict) else []
    if not (isinstance(data, dict) and data.get("active")):
        return
    with db.session() as conn:      # read again: the storage may have changed since
        items = [scanning.batch_preview(conn, t, tags[:i]) for i, t in enumerate(tags)]
    batch.update(active=True, tags=tags, items=items)


testing = {"until": 0.0}
link_next = {"spool_id": None, "until": 0.0}   # "retrofit tag": the next sticker placed belongs to this spool


def _plain_scan(tag: dict, source: str) -> None:
    """Retrofitted tag (NTAG sticker): show the linked spool, or offer to link it."""
    global last_scan
    if batch["active"]:
        broadcast({"type": "toast", "text": "Sticker tags don't work while storing several spools"})
        return
    with db.session() as conn:
        sid = link_next["spool_id"] if time.time() < link_next["until"] else None
        link_next.update(spool_id=None, until=0.0)
        if sid is not None:
            try:
                result = {"kind": "linked", "tag": None, "spool": scanning.link_plain(conn, sid, tag)}
            except logic.InventoryError as e:
                result = {**scanning.plain_scan(conn, tag), "msg": str(e)}
        else:
            result = scanning.plain_scan(conn, tag)
    last_scan = result
    if result["kind"] in ("known", "linked") and result.get("spool"):
        machines.recent_plain.update(spool_id=result["spool"]["id"], at=time.time())
    broadcast({"type": "scan", "result": result})
    clocks.scanned(source, result)
    if result["kind"] == "linked":
        broadcast({"type": "changed"})


def on_tag(tag: dict, source: str = "usb") -> None:
    """source: the id of a wireless reader (for the clocks that show what it reads)."""
    global last_scan
    if time.time() < testing["until"] or not settings.load().get("setup_done"):
        # read test (options / setup): only show the result, do not touch the stock
        broadcast({"type": "testscan", "tag": tag})
        clocks.scanned(source, {"kind": "test"})
        return
    if audit.walk["active"] and not (tag.get("plain") and time.time() < link_next["until"]):   # a sticker being linked goes on
        audit.scan(tag)
        clocks.scanned(source, audit.walk["last"])
        return
    if tag.get("plain"):
        _plain_scan(tag, source)
        return
    if batch["active"]:
        with batch_lock:       # while the list is being stored, a scan waits and then counts as a scan of its own
            if batch["active"]:
                if any(t["tray_uid"] == tag["tray_uid"] for t in batch["tags"]):
                    broadcast({"type": "batch", "dup": True, **_batch_state()})
                    clocks.scanned(source, {"kind": "test"})
                    return
                with db.session() as conn:
                    preview = scanning.batch_preview(conn, tag, batch["tags"])
                batch_set(tags=batch["tags"] + [tag], items=batch["items"] + [preview])
                clocks.scanned(source, preview)
                return
    with db.session(write=True) as conn:
        result = scanning.handle_scan(conn, tag, ask_order=True)
    last_scan = result
    broadcast({"type": "scan", "result": result})
    clocks.scanned(source, result)


def on_status(status: str, detail: str) -> None:
    if status == "read_error":  # short glitch while placing a spool, the reader stays ready
        broadcast({"type": "readerror", "detail": detail})
        clocks.scanned("usb", None)
        return
    live.reader_state.update(status=status, detail=detail, kind=live.reader.kind if live.reader else None)
    broadcast({"type": "reader", **live.reader_state})


def _batch_state() -> dict:
    return {"active": batch["active"], "items": batch["items"], "uids": [t.get("tray_uid") for t in batch["tags"]]}


@router.get("/api/batch")
def batch_get():
    return _batch_state()


@router.post("/api/batch/start")
def batch_start():
    if audit.walk["active"]:
        raise logic.InventoryError("A stock check is running. Finish or cancel it first.")
    if not batch["active"]:        # already running (another page, before a restart): the list stays
        batch_set(active=True, tags=[], items=[])
        BATCH_UNDO.unlink(missing_ok=True)       # the list before can no longer be discarded
    return _batch_state()


@router.post("/api/batch/cancel")
def batch_cancel():
    batch_set(active=False, tags=[], items=[])
    return _batch_state()


@router.post("/api/batch/remove")
def batch_remove(payload: dict = Body()):
    """Take one scanned spool off the list again (tray_uid)."""
    uid = str((payload or {}).get("uid") or "")
    with batch_lock:
        tags = [t for t in batch["tags"] if t.get("tray_uid") != uid]
        with db.session() as conn:      # the ones after it may read differently now (a further spool of its color)
            items = [scanning.batch_preview(conn, t, tags[:i]) for i, t in enumerate(tags)]
        batch_set(tags=tags, items=items)
    return _batch_state()


@router.post("/api/batch/finish")
def batch_finish(payload: dict = Body({})):
    """Store the scanned spools. reserve: the new ones go to the reserve first, to be put in their slots from there
    (falls back to free slots when there is no reserve; "reserve" in the answer says which). restore: tray uids of
    spools marked as empty that are stored again."""
    reserve = bool((payload or {}).get("reserve"))
    restore = tuple(u for u in (payload or {}).get("restore") or [] if isinstance(u, str))
    db.backup("before-batch")
    with batch_lock:       # a scan meanwhile waits, then counts as a scan of its own (not dropped with the list)
        with db.session() as conn:
            reserve = reserve and tidying.has_reserve(conn)
            result = scanning.batch_commit(conn, batch["tags"], reserve, bool((payload or {}).get("from_order")), restore)
        batch_set(active=False, tags=[], items=[])
        try:
            BATCH_UNDO.write_text(json.dumps([x for x in result if x["action"] in ("new", "linked", "restored")],
                                             ensure_ascii=False, default=str), encoding="utf-8")
        except OSError as e:
            logging.getLogger("batch").warning("Stored list not kept for discarding: %s", e)
    broadcast({"type": "changed"})
    return {"items": result, "reserve": reserve}


@router.post("/api/batch/discard")
def batch_discard():
    """Discard the list stored last ("Discard the scans" in the preview): as if it was never scanned (see
    logic.batch_discard). {"ok": false} when there is none (stored before this existed)."""
    with batch_lock:
        try:
            items = json.loads(BATCH_UNDO.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return {"ok": False}
        db.backup("before-batch-discard", series=False)
        with db.session() as conn:
            out = scanning.batch_discard(conn, items if isinstance(items, list) else [])
        BATCH_UNDO.unlink(missing_ok=True)
    broadcast({"type": "changed"})
    return {"ok": True, **out}


@router.post("/api/simulate")
def simulate(tag: dict = Body()):
    """Trigger a scan without a reader (test server only)."""
    if not MOCK:
        return JSONResponse({"error": "Not found"}, status_code=404)
    on_tag(tag)
    return last_scan


@router.get("/api/reader/ports")
def reader_ports():
    """USB serial ports for a PN532 board (radio sticks left out) and the one set in the options."""
    from .. import reader
    return {**reader.port_choices(), "current": settings.load().get("pn532_port") or ""}


@router.post("/api/reader/test")
def reader_test(payload: dict = Body()):
    testing["until"] = time.time() + 120 if payload.get("on") else 0.0
    return {"on": bool(payload.get("on"))}
