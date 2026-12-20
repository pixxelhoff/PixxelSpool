"""Print queue."""
from __future__ import annotations

from typing import Optional

from .. import archive, bambu, db, logic, printqueue, settings
from ..live import broadcast, printers
from ..web import Body, Router
from . import ams, control, printfiles

router = Router()


def _queue_printers() -> list:
    out = []
    for pid in list(printers):
        cfg, t = bambu.get(pid) or {}, printers.get(pid)
        snap = t.snapshot() if t else {}
        jb = bambu.job(snap) if t else {}
        noz = bambu.nozzle_sizes(snap) if t else []      # mounted, and on the H2C also those in its hotend rack
        out.append({"id": pid, "name": bambu.name_of(pid), "model": bambu.model_name(cfg.get("serial") or ""), "nozzles": noz,
                    "online": bool(t and t.state.get("status") == "connected"), "state": jb.get("state") or "",
                    "left_min": jb.get("remaining_min") or 0, "job": jb.get("name") or "",
                    "pending": control.starting(pid) or pid in printfiles.reprinting, "known": bool(t and bambu.startable(t))})
    return out


def view() -> dict:
    with db.session() as conn:
        rows = printqueue.rows(conn)
    prs = _queue_printers()
    metas = {}
    for e in rows:
        if e["sha"] not in metas:
            metas[e["sha"]] = archive.meta(e["sha"])
        e["meta"] = metas[e["sha"]]
    pl = printqueue.plan(rows, prs)
    # ready only when the button would start it: the slots must be picked without asking anyone (as queue_start_next
    # picks). Else it waits for a person (held: the printer it would start on, the "Start" in the queue still opens the
    # dialog), and Home Assistant does not say "the next print waits".
    for e in rows:
        info = pl["entries"][e["id"]]
        if info.get("ready"):
            why = _queue_pick(e, info["ready"])[1]
            if why in _QUEUE_HOLD:
                info.update(ready=None, held=info["ready"], why=why)
    out = []
    for e in rows:
        m = e.pop("meta") or {}
        plate = next((x for x in m.get("plates") or [] if x["plate"] == e["plate"]), {})
        out.append({**e, **pl["entries"][e["id"]], "name": m.get("name") or "", "model": m.get("model") or "", "nozzles": m.get("nozzles") or [], "gone": not m,
                    "plates": len(m.get("plates") or []), "grams": plate.get("grams"), "minutes": plate.get("minutes"),
                    "filaments": plate.get("filaments") or []})
    return {"entries": out, "printers": [{"id": p["id"], "name": p["name"], "model": p["model"], "nozzles": p.get("nozzles") or [], "online": p["online"],
                                          "state": p["state"], "job": p["job"], **pl["printers"][p["id"]],
                                          "sending": printfiles.sending_q.get(p["id"]), "starting": p["id"] not in printfiles.sending_q and p["pending"]} for p in prs]}


@router.get("/api/queue")
def queue_get():
    return view()


@router.post("/api/queue")
def queue_add(payload: dict = Body()):
    """{sha, plate, printer (none: the next free fitting one), copies, prefer: {filament id: product id}}"""
    if not isinstance(payload.get("sha"), str):
        raise logic.InventoryError("Invalid request")
    try:
        with db.session(write=True) as conn:
            qid = printqueue.add(conn, payload["sha"], payload.get("plate"), payload.get("printer"), payload.get("copies", 1), payload.get("prefer"))
    except ValueError as e:
        raise logic.InventoryError(str(e))
    broadcast({"type": "queue"})
    return {"id": qid, **view()}


@router.patch("/api/queue/{qid}")
def queue_change(qid: int, payload: dict = Body()):
    try:
        with db.session(write=True) as conn:
            printqueue.change(conn, qid, payload)
    except ValueError as e:
        raise logic.InventoryError(str(e))
    broadcast({"type": "queue"})
    return view()


@router.put("/api/queue/order")
def queue_order(payload: dict = Body()):
    with db.session(write=True) as conn:
        printqueue.order(conn, payload.get("ids"))
    broadcast({"type": "queue"})
    return view()


@router.delete("/api/queue/{qid}")
def queue_remove(qid: int):
    with db.session(write=True) as conn:
        printqueue.remove(conn, qid)
    for pid, row in list(control.sent_entry.items()):     # removed while its print starts: it does not come back when that fails
        if row["id"] == qid:
            control.sent_entry.pop(pid, None)
    broadcast({"type": "queue"})
    return view()


# why the button cannot start an entry that is next: a person has to pick the slots ("Start" in the queue)
_QUEUE_HOLD = (str(logic.InventoryError("No loaded slot with the right material for every filament: start it in PixxelSpool")),
               str(logic.InventoryError("Start it in PixxelSpool: the colours do not match the AMS")))


def _queue_pick(e: dict, pid: str) -> tuple:
    """The slots for a queue entry on this printer without asking anyone: ({filament id: gid}, "") or (None, why)."""
    try:
        p = next((x for x in printfiles.archive_plan(e["sha"])["printers"] if x["id"] == pid), None)
        plate = next((x for x in (archive.meta(e["sha"]) or {}).get("plates") or [] if x["plate"] == e["plate"]), {})
    except logic.InventoryError as ex:
        return None, str(ex)
    if not p or p["why"]:
        return None, p["why"] if p else "Printer is not connected"
    if not plate or any(not any(archive._same_type(fe["type"], s["type"]) for s in p["slots"]) for fe in plate.get("filaments") or []):
        return None, _QUEUE_HOLD[0]
    # Q3: as the "Print again" dialog picks: the replacement colours chosen for the entry, else the same material in a
    # close colour, one colour per slot. Anything less sure is left to a person.
    spools = {x.get("name"): (x.get("spool") or {}).get("product_id") for x in ams.view(pid)}
    pick = archive.auto_pick(plate.get("filaments") or [], [{**x, "product_id": spools.get(x["name"])} for x in p["slots"]], e.get("prefer"))
    return (pick, "") if pick is not None else (None, _QUEUE_HOLD[1])


def start_next(pid: str) -> str:
    """Start the next print of the queue on this printer (a button at the printer, taught here or pressed via the Home
    Assistant integration: pressing it says the build plate is empty). Only what "Start" in the queue would start; the slots are picked by material and color. Returns its name."""
    v = view()
    pr = next((p for p in v["printers"] if p["id"] == pid), None)
    if not pr:
        raise logic.InventoryError("Printer is not connected")
    e = next((x for x in v["entries"] if x.get("ready") == pid), None)
    if not e:
        held = next((x for x in v["entries"] if x.get("held") == pid), None)
        if held:
            raise logic.InventoryError(held["why"])
        if pr.get("busy"):
            raise logic.InventoryError("The printer is still printing")
        if not pr.get("online"):
            raise logic.InventoryError("Printer is not connected")
        if not bambu.startable(printers.get(pid)):
            raise logic.InventoryError("The printer has not reported its state yet")
        raise logic.InventoryError("Nothing in the queue for this printer")
    pick, why = _queue_pick(e, pid)
    if pick is None:
        raise logic.InventoryError(why)
    printfiles.archive_print(e["sha"], {"printer": pid, "plate": e["plate"], "slots": {str(k): v for k, v in pick.items()},
                                        "bed_leveling": True, "timelapse": False, "queue": e["id"]})
    return e["name"]


@router.post("/api/queue/next")
def queue_next_start(payload: dict = Body()):
    """Start the next print of the queue on a printer ({printer}): the "Start next print" button of the Home Assistant
    integration."""
    if "start_next" in (settings.load().get("ha_off") or []):     # the entity switched off in Options › Home Assistant
        raise logic.InventoryError("“Start next print” is switched off in PixxelSpool (Options › Home Assistant)")
    return {"ok": True, "name": start_next(str(payload.get("printer") or ""))}


def queue_next(pid: str) -> Optional[str]:
    """The name of the print that comes next on this printer (for the notice when a print has finished)."""
    try:
        v = view()
    except Exception:
        return None
    nid = next((p["next"] for p in v["printers"] if p["id"] == pid), None)
    e = next((x for x in v["entries"] if x["id"] == nid), None)
    return e["name"] if e else None     # printers a print file is being sent to right now (archive_print)
