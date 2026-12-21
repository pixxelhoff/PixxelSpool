"""Camera and control of a printer: light, plug, temperatures, movement, filament settings."""
from __future__ import annotations

import logging
import re
import threading
import time
from typing import Optional

from starlette.requests import Request
from starlette.responses import JSONResponse, Response, StreamingResponse

from .. import bambu, camera, db, kvalues, live, logic, printqueue, push, settings, skipparts
from ..live import broadcast, printer_id, printers
from ..web import Body, Router
from . import ams, signin

router = Router()

# ------------------------------------------------------------ camera (opt-in, Options › Printer)
cameras: dict = {}       # printer id -> camera.Camera, created on first use


def _cam(pid: str) -> camera.Camera:
    if pid not in cameras:
        cameras[pid] = camera.Camera(lambda: (lambda c: c if c and c.get("on", True) else None)(bambu.get(pid)),
                                     lambda: settings.load().get("camera", "off"))
    return cameras[pid]


def _still(pid: str, wait: float = 12):
    """A picture of the camera now (JPEG), None when it is off or sends nothing."""
    if settings.load().get("camera", "off") == "off" or not bambu.get(pid):
        return None
    cam = _cam(pid)
    hd = cam.get_mode() == "max"      # a single picture: at full resolution there
    jpg, end = None if hd else cam.frame, time.time() + wait
    while not jpg and time.time() < end:
        jpg = cam.wait(cam.seq_hd if hd else cam.seq, timeout=2, hd=hd)[1]
    return jpg


push.picture = lambda pid: _still(pid, 5)       # the push through Home Assistant shows what the camera sees


@router.get("/api/camera")
def camera_info(printer: str = ""):
    return {**_cam(printer_id(printer)).info(), "mode": settings.load().get("camera", "off")}


@router.get("/api/camera/snapshot")
def camera_snapshot(printer: str = ""):
    pid = printer_id(printer)
    jpg = _still(pid)
    if not jpg:
        return JSONResponse({"error": _cam(pid).detail or "No camera image"}, status_code=503)
    return Response(jpg, media_type="image/jpeg", headers={"Cache-Control": "no-store"})


@router.get("/api/camera/stream")
def camera_stream(printer: str = "", hd: int = 0, raw: int = 0):
    """MJPEG stream for an <img>. Ends after 10 minutes; the page reconnects. hd=1: full resolution (large window).
    raw=1: the same bytes with a neutral type, read by the page itself in Home Assistant's sidebar. Home Assistant cuts
    the boundary off a multipart type, and Safari refuses to hand a multipart answer to a script."""
    pid = printer_id(printer)
    cfg = bambu.get(pid)
    if settings.load().get("camera", "off") == "off" or not cfg or not cfg.get("on", True):
        return JSONResponse({"error": "Camera is switched off"}, status_code=404)
    cam = _cam(pid)

    def gen():
        start = last = time.time()
        seq = -1
        while time.time() < start + 600:
            new, jpg = cam.wait(seq, timeout=5, hd=bool(hd))
            fresh = new != seq and jpg
            seq = new
            if not fresh:
                if cam.status == "off" and time.time() > start + 5:
                    return
                # DRU-4: no picture for 20 s and the camera is not running (error, still connecting): end, so the
                # page notices it, asks /api/camera why and shows that
                if cam.status != "on" and time.time() - last > 20:
                    return
                continue
            last = time.time()
            yield b"--frame\r\nContent-Type: image/jpeg\r\nContent-Length: " + str(len(jpg)).encode() + b"\r\n\r\n" + jpg + b"\r\n"

    return StreamingResponse(gen(), media_type="application/octet-stream" if raw else "multipart/x-mixed-replace; boundary=frame",
                             headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"})


def _onoff(v) -> bool:
    """"on" of a request from outside (the Home Assistant integration, scripts): true/false, 1/0 or "on"/"off".
    Anything else is an error: the text "off" must never switch something on."""
    if isinstance(v, bool):
        return v
    if v in (0, 1):
        return bool(v)
    if isinstance(v, str) and v.strip().lower() in ("on", "off", "true", "false"):
        return v.strip().lower() in ("on", "true")
    raise logic.InventoryError("“on” must be true or false")


@router.post("/api/printer/light")
def printer_light(payload: dict = Body()):
    """Switch a printer's chamber light: {"on": true|false, "printer": id}."""
    t = printers.get(printer_id(payload.get("printer") or ""))
    if not t:
        raise logic.InventoryError("Printer is not connected")
    on = _onoff(payload.get("on"))
    try:
        t.set_light(on)
    except ValueError as e:
        raise logic.InventoryError(str(e))
    return {"ok": True, "light": "on" if on else "off"}


@router.post("/api/printer/plug")
def printer_plug(payload: dict = Body()):
    """Switch the printer's plug in Home Assistant (Options › Home Assistant): {"printer": id, "on": bool, "force"}.
    Off while it prints only with force (the page asks first)."""
    pid = printer_id(payload.get("printer") or "")
    ent = (settings.load().get("plugs") or {}).get(pid)
    if not ent:
        raise logic.InventoryError("No plug for this printer")
    on = _onoff(payload.get("on"))
    t = printers.get(pid)
    # S10: off without asking only while the printer surely does not print: connected, its state reported since then
    # and idle, finished or failed. Not connected or not known yet: it could be printing, so the page asks first.
    if not on and not payload.get("force") and not (t and bambu.startable(t)):
        if t and t.state.get("status") == "connected" and bambu.job(t.snapshot())["state"] in ("prepare", "running", "pause", "slicing"):
            raise logic.InventoryError("The printer is printing")
        raise logic.InventoryError("The printer's state is unknown: switch it off anyway?")
    from .. import homeassistant
    try:
        homeassistant.switch(ent, on)
    except ValueError as e:
        logging.getLogger("homeassistant").warning("Plug %s not switched: %s", ent, e)
        raise logic.InventoryError("Home Assistant did not switch the plug")
    if live.ha:
        p = (live.ha.state.get("plugs") or {}).get(pid)
        if p:
            p["state"] = "on" if on else "off"       # until the next poll says it
        live.ha.reload()
    broadcast({"type": "changed"})
    return {"ok": True, "state": "on" if on else "off"}


@router.post("/api/printer/reread")
def printer_reread(payload: dict = Body()):
    """Let the AMS read a slot's tag again: {"printer": id, "entity": "bambu:<slot>"} (not the external holders).
    Advanced control: only with the option "lan_control" (the printer in LAN-only mode with developer mode)."""
    signin.adv_check()
    t = printers.get(printer_id(payload.get("printer") or ""))
    if not t:
        raise logic.InventoryError("Printer is not connected")
    ent = str(payload.get("entity") or "")
    try:
        gid = int(ent.split(":", 1)[1]) if ent.startswith("bambu:") else -1
    except ValueError:
        gid = -1
    if gid < 0 or gid in (254, 255) or (16 <= gid < bambu.HT_BASE) or gid > bambu.HT_BASE + 7:
        raise logic.InventoryError("Only AMS slots can be read again")
    try:
        r = t.reread_slot(gid)
    except ValueError as e:
        raise logic.InventoryError(str(e))
    if not r["ok"]:
        logging.getLogger("bambu").info("Printer refused to read %s again: %s", ent, r["reason"])
        raise t.refusal(r)
    return {"ok": True}


def ctl_printer(payload: dict, printing: bool = False):
    """The printer for an advanced control command: the option on (with a password where one is needed), connected,
    not printing (unless printing). Not printing also means: its state is known since it connected, and no print
    just sent to it is still on its way."""
    signin.adv_check()
    t = printers.get(printer_id(payload.get("printer") or ""))
    if not t:
        raise logic.InventoryError("Printer is not connected")
    if bambu.signed(t.snapshot().get("print") or {}):
        raise logic.InventoryError("The printer allows this only in LAN-only mode with developer mode")
    if not printing:
        if bambu.job(t.snapshot())["state"] in ("prepare", "running", "pause", "slicing"):
            raise logic.InventoryError("Not while the printer is printing")
        if starting(t.pid):
            raise logic.InventoryError("A print file is on its way to this printer already")
        if t.state.get("status") != "connected":
            raise logic.InventoryError("Printer is not connected")
        if not bambu.startable(t):
            raise logic.InventoryError("The printer has not reported its state yet")
    return t


# Q4: a print just started: the printer takes a few seconds to report it (until then it still says "finish"), and in
# that time nothing may start a second one (a double press, the queue's next entry)
START_PENDING_S = 90
sent_entry: dict = {}         # printer id -> the queue entry whose copy was sent to it last, until that print ends
start_pending: dict = {}       # printer id -> {at: when a print was sent, state, task: the printer's job state and task then}


def starting(pid: str) -> bool:
    sp = start_pending.get(pid)
    if sp is None:
        return False
    t = printers.get(pid)
    jb = bambu.job(t.snapshot()) if t else {}
    # any change of the state after the start (also to failed, finish or idle: the printer refused it or was done at
    # once) is the printer's answer; a new task id alone is not (some firmware reports it while still showing "finish",
    # and a second start in that moment is what this marker prevents)
    if time.time() - sp["at"] > START_PENDING_S or (t and jb["state"] != sp["state"]):
        start_pending.pop(pid, None)       # the printer took it up (or never will): its own state counts again
        if t and jb["state"] == sp["state"] and jb["task"] == sp["task"] and not sp.get("calibration"):
            queue_tried(pid, False)
        return False
    return True


def queue_tried(pid: str, printed: bool) -> None:
    """The print started last on this printer is over. Not printed (it failed before the first layer, or the printer
    never began): its copy goes back into the queue."""
    row = sent_entry.pop(pid, None)
    if row and not printed:
        with db.session(write=True) as conn:
            printqueue.back(conn, row)
        broadcast({"type": "queue"})


def _slot_setting(conn, tray: dict) -> Optional[dict]:
    """The spool assigned by hand to a slot, as the printer should know it (ams_filament_setting)."""
    r = conn.execute("SELECT p.hex, p.material_id, l.name AS line FROM spools s JOIN products p ON p.id = s.product_id "
                     "JOIN lines l ON l.id = p.line_id WHERE s.ams_slot = ? AND s.printer_id = ? AND s.ams_bound = 1",
                     (tray["name"], tray.get("printer") or "p1")).fetchone()
    return bambu.filament_setting(db.material(r["line"]) or "PLA", r["hex"], r["material_id"] or "") if r else None


def send_slot(tray: dict) -> None:
    """A spool assigned by hand: with advanced control on, the printer (and so Bambu Studio) is told what it is,
    instead of showing an unknown filament. In the background, a refusal only goes to the log."""
    t = printers.get(tray.get("printer") or "")
    if not signin.adv_allowed() or not t or not str(tray.get("entity", "")).startswith("bambu:") \
            or bambu.signed(t.snapshot().get("print") or {}):
        return

    def run():
        # not during a print (that could change what the running print uses): afterwards, checked every minute
        for _ in range(24 * 60):
            if bambu.job(t.snapshot())["state"] not in ("prepare", "running", "pause", "slicing"):
                break
            time.sleep(60)
        with db.session() as conn:
            s = _slot_setting(conn, tray)     # still assigned there?
        if not s or not signin.adv_allowed():
            return
        try:
            r = t.control("slot_info", {"gid": int(tray["entity"].split(":")[1]), **s})
            if not r["ok"]:
                logging.getLogger("bambu").info("Printer did not take the spool for %s: %s", tray["name"], r["reason"])
        except Exception as e:     # noqa: BLE001 - only a convenience
            logging.getLogger("bambu").info("Could not send the spool for %s: %s", tray["name"], e)
    threading.Thread(target=run, daemon=True).start()


# what may be sent while a print runs (moving, the extruder and loading may not)
CTL_PRINTING = ("pause", "resume", "stop", "speed", "temp", "fan", "airduct", "dry", "dry_stop", "option")


CTL_HA = ("pause", "resume", "stop", "speed")       # all the integration sends: its key may do nothing else here


@router.post("/api/printer/ctl")
def printer_ctl(request: Request, payload: dict = Body()):
    """Advanced control as in Bambu Studio's device tab: {"printer", "action", ...} (see BambuThread.control).
    Slots by "entity" (bambu:<gid>); "slot_info" sends the spool assigned to it; "dry" takes the presets."""
    act = str(payload.get("action") or "")
    if getattr(request.state, "ha_key", False) and act not in CTL_HA:
        return JSONResponse({"error": "Not with the key of Home Assistant"}, status_code=403)
    t = ctl_printer(payload, printing=act in CTL_PRINTING)
    a = dict(payload)
    try:
        if act in ("load", "unload", "slot_info", "ksel"):
            ent = str(payload.get("entity") or "")
            if not re.fullmatch(r"bambu:\d{1,3}", ent):      # DRU-7: no "bambu:-5" or "bambu:x"
                raise ValueError("Invalid request")
            a["gid"] = int(ent.split(":")[1])
        if act == "slot_info":
            tray = next((x for x in ams.view() if x.get("entity") == payload.get("entity") and x["printer"] == printer_id(payload.get("printer") or "")), None)
            with db.session() as conn:
                s = _slot_setting(conn, tray) if tray else None
            if not s:
                raise ValueError("No spool is assigned to this slot")
            a.update(s)
        if act == "ksel":
            return _ksel(t, a)
        if act == "calibrate":      # until the printer reports it, nothing else may start
            jb = bambu.job(t.snapshot())
            out = _ctl_answer(t.control(act, a))
            start_pending[t.pid] = {"at": time.time(), "state": jb["state"], "task": jb["task"], "calibration": True}
            return out
        return _ctl_answer(t.control(act, a))     # "dry": the softening point comes from the preset (COD-4)
    except ValueError as e:
        raise logic.InventoryError(str(e))
    except (TypeError, KeyError):
        raise logic.InventoryError("Invalid request")


def _ksel(t, a: dict) -> dict:
    """Another flow dynamics profile for a slot; the spool in it keeps it (kvalues.py)."""
    if not kvalues.can(t):
        raise logic.InventoryError("Flow dynamics profiles can be chosen here for printers with one nozzle")
    out = _ctl_answer(t.control("ksel", a))
    tray = next((x for x in ams.view() if x.get("entity") == f"bambu:{a['gid']}" and x["printer"] == t.pid), None)
    sp = (tray or {}).get("spool")
    if sp:
        k = kvalues.slot(t, a["gid"])
        with db.session() as conn:
            kvalues.remember(conn, sp["id"], next((r for r in k["profiles"] if r["cali_idx"] == int(a["cali_idx"])), None), k["nozzle"])
    return out


@router.get("/api/printer/objects")
def printer_objects(printer: str = ""):
    """The objects of the running print, to skip some (skipparts.py)."""
    t = ctl_printer({"printer": printer}, printing=True)
    try:
        return skipparts.objects(t)
    except skipparts.SkipError as e:
        raise logic.InventoryError(str(e))


@router.get("/api/printer/objects/pick")
def printer_objects_pick(printer: str = ""):
    """The picture of the plate the objects are picked on (each object in the colour of its id)."""
    t = ctl_printer({"printer": printer}, printing=True)
    try:
        png = skipparts.pick(t)
    except skipparts.SkipError as e:
        raise logic.InventoryError(str(e))
    if not png:
        return JSONResponse({"error": "No picture"}, status_code=404)
    return Response(png, media_type="image/png", headers={"Cache-Control": "no-store"})


@router.post("/api/printer/skip")
def printer_skip(payload: dict = Body()):
    """Skip objects of the running print: {"printer", "print" (from the list of objects), "ids": [identify_id, ...]}."""
    t = ctl_printer(payload, printing=True)
    try:
        return _ctl_answer(skipparts.skip(t, payload.get("ids"), payload.get("print")))
    except skipparts.SkipError as e:
        raise logic.InventoryError(str(e))


@router.get("/api/printer/kvalues")
def printer_kvalues(printer: str = "", entity: str = ""):
    """The flow dynamics of a slot: the K value in use and the printer's profiles for its filament, and the one its spool
    printed with before (by name)."""
    t = ctl_printer({"printer": printer}, printing=True)
    if not re.fullmatch(r"bambu:\d{1,3}", entity):
        raise logic.InventoryError("Invalid request")
    if not kvalues.can(t):
        raise logic.InventoryError("Flow dynamics profiles can be chosen here for printers with one nozzle")
    gid = int(entity.split(":")[1])
    try:
        out = kvalues.slot(t, gid)
    except ValueError as e:
        raise logic.InventoryError(str(e))
    tray = next((x for x in ams.view() if x.get("entity") == entity and x["printer"] == t.pid), None)
    sp = (tray or {}).get("spool")
    if sp:
        with db.session() as conn:
            r = conn.execute("SELECT k_profile FROM spools WHERE id = ?", (sp["id"],)).fetchone()
        out["remembered"] = kvalues.remembered(r and r["k_profile"])
    return out


def _ctl_answer(r: dict) -> dict:
    if not r["ok"]:
        logging.getLogger("bambu").info("Printer refused a command: %s", r["reason"])
        raise bambu.BambuThread.refusal(r)
    return {"ok": True}


@router.post("/api/printer/move")
def printer_move(payload: dict = Body()):
    """Move an axis (advanced control): {"printer": id, "axis": "X" | "Y" | "Z" (default, the bed), "step": -10 | -1 | 1 | 10}
    (the bed: minus is up, as in Bambu Studio)."""
    t = ctl_printer(payload)
    step, axis = payload.get("step"), payload.get("axis") or "Z"
    if step not in (-10, -1, 1, 10) or axis not in ("X", "Y", "Z"):
        raise logic.InventoryError("Invalid request")
    try:
        return _ctl_answer(t.move_axis(axis, float(step)))
    except ValueError as e:
        raise logic.InventoryError(str(e))


@router.post("/api/printer/home")
def printer_home(payload: dict = Body()):
    """Home all axes (advanced control): {"printer": id}."""
    t = ctl_printer(payload)
    try:
        return _ctl_answer(t.go_home())
    except ValueError as e:
        raise logic.InventoryError(str(e))
