"""Archive of print files: pictures, 3D preview, printing again, upload."""
from __future__ import annotations

import asyncio
import gzip
import hashlib
import io
import json
import logging
import os
import re
import threading
import time
import zipfile
import zlib

from starlette.requests import Request
from starlette.responses import FileResponse, JSONResponse, Response

from .. import archive, bambu, db, dye, logic, printqueue, timelapse
from ..live import broadcast, printers
from ..web import Body, Router
from . import ams, check3mf, control, signin

router = Router()

# ---------------------------------------------------------------- print archive (archive.py)

@router.get("/api/archive")
def archive_list(fit: int = 0):
    """fit (GB, ARC-1): also the files that would go with this much room ("gone"), as the confirmation lists them"""
    out = {"files": archive.listing(), **archive.usage(), "on": archive.on()}
    now = archive_printing()
    for f in out["files"]:
        if f["sha"] in now:
            f["printing"] = now[f["sha"]]
    if fit > 0:
        out["gone"] = [{"sha": f.stem, "name": m.get("name"), "size": n} for f, m, n in archive.prune_plan(fit * 1024 ** 3)]
    return out


def archive_printing() -> dict:
    """Archived files a printer is printing right now: {sha: [printer names]} (its job is the one archived)."""
    out: dict = {}
    for pid, t in list(printers.items()):
        arc = getattr(t, "archived", None) or {}
        if not arc.get("sha"):
            continue
        jb = bambu.job(t.snapshot())
        if jb["state"] in ("prepare", "running", "pause") and jb["task"] == arc.get("task"):
            out.setdefault(arc["sha"], []).append(bambu.name_of(pid))
    return out


@router.delete("/api/archive")
def archive_clear():
    return {"removed": archive.clear()}


@router.get("/api/cache")
def cache_usage():
    """Options › System: what PixxelSpool keeps besides the data, each to delete: 3D previews, print files, timelapses."""
    return {"previews": archive.previews(), "archive": archive.usage(), "timelapse": timelapse.usage()}


@router.delete("/api/cache/previews")
def cache_clear_previews():
    return {"removed": archive.clear_previews()}


def _archived(sha: str) -> dict:
    m = archive.meta(sha)
    if not m:
        raise logic.InventoryError("The print file is no longer in the archive")
    return m


@router.get("/api/archive/{sha}/file")
def archive_file(sha: str):
    m = _archived(sha)
    return FileResponse(archive.path(sha), media_type="application/octet-stream", filename=m["name"])


@router.get("/api/archive/{sha}/thumb")
def archive_thumb(sha: str, plate: int = 0, big: int = 0):
    m, f = archive.meta(sha), archive.path(sha)
    if not m or not f:
        return JSONResponse({"detail": "No picture"}, status_code=404)
    try:
        with zipfile.ZipFile(f) as z:
            png = bambu.plate_pngs(z, plate or (m["plates"][0]["plate"] if m.get("plates") else 1))
    except (OSError, zipfile.BadZipFile, EOFError, ValueError):       # ARC-9: a damaged file has no picture, no 500
        png = (None, None)
    data = png[0] if big or not png[1] else png[1]
    if not data:
        return JSONResponse({"detail": "No picture"}, status_code=404)
    return Response(data, media_type="image/png", headers={"Cache-Control": "private, max-age=86400"})


@router.get("/api/archive/{sha}/toolpath")
def archive_toolpath(sha: str, plate: int = 0, gz: int = 0, detail: str = "std"):
    """The 3D preview of a plate (toolpath.py); gz=1: gzip-compressed as kept, the browser unpacks it; detail: std,
    ext or max – how much of the infill and inner walls of a big print it keeps (each kept apart)."""
    from .. import toolpath
    m = _archived(sha)
    try:
        data = toolpath.cached(archive.path(sha), plate or (m["plates"][0]["plate"] if m.get("plates") else 1), detail)
    except (KeyError, OSError):
        raise logic.InventoryError("The print file has no paths for this plate")
    except (zipfile.BadZipFile, zlib.error, EOFError, ValueError):      # ARC-9: damaged inside (the directory alone was fine); ValueError: threemf.TooLarge
        raise logic.InventoryError("The print file is damaged")
    return Response(data if gz else gzip.decompress(data), media_type="application/octet-stream",
                    headers={"Cache-Control": "no-cache"})


@router.patch("/api/archive/{sha}")
def archive_rename(sha: str, payload: dict = Body()):
    """{"name"}: another name for an archived file (its ending stays)."""
    _archived(sha)
    try:
        name = archive.rename(sha, payload.get("name"))
    except ValueError:
        raise logic.InventoryError("Enter a name")
    if not name:
        raise logic.InventoryError("The print file is no longer in the archive")
    return {"name": name}


@router.delete("/api/archive/{sha}")
def archive_remove(sha: str, unused: int = 0):
    """unused: just uploaded and then cancelled. It only goes when nothing uses it by now (another window may have
    queued or started it)."""
    _archived(sha)
    if unused:
        with db.session() as conn:
            used = sha in printqueue.shas(conn) or conn.execute("SELECT 1 FROM prints WHERE archive = ? LIMIT 1", (sha,)).fetchone()
        if used or sha in archive_printing() or reprinting or any(control.starting(pid) for pid in list(printers)):
            return {"ok": False}
    ok = archive.remove(sha)
    if unused:
        broadcast({"type": "archive"})
    return {"ok": ok}


def _noz_fits(m: dict, t) -> bool:
    """The nozzle(s) the file was sliced for are on the printer (mounted, or in the H2C's hotend rack)."""
    return printqueue._noz_fits(m.get("nozzles"), bambu.nozzle_sizes(t.snapshot()))


def _noz_why(m: dict) -> str:
    """Why a file does not fit the printer's nozzle, with the size it was sliced for (as the queue says it)."""
    noz = " / ".join(sorted({f"{n:g}" for n in m.get("nozzles") or [] if n}))
    return f"Sliced for a {noz} mm nozzle" if noz else str(logic.InventoryError("Sliced for another nozzle size"))


def _model_fits(model: str, cfg: dict) -> bool:
    """A print file is only printed on the printer model it was sliced for."""
    norm = lambda s: str(s or "").lower().replace("bambu lab", "").strip()
    mine = norm(bambu.model_name(cfg.get("serial") or ""))
    return not norm(model) or not mine or norm(model) == mine     # ARC-10: a model PixxelSpool does not know yet: allowed


@router.get("/api/archive/{sha}/plan")
def archive_plan(sha: str):
    """For "Print again": the file's plates, and per printer whether it can print it now (why not) with its loaded
    slots and a slot for each filament of each plate."""
    m = _archived(sha)
    out = []
    for pid in list(printers):
        cfg, t = bambu.get(pid) or {}, printers.get(pid)
        why = ""
        if not _model_fits(m.get("model"), cfg):
            why = "Sliced for another printer model"
        elif t and not _noz_fits(m, t):
            why = _noz_why(m)
        elif signin.adv_why():
            why = signin.adv_why()
        elif not t or t.state.get("status") != "connected":
            why = "Printer is not connected"
        elif bambu.signed(t.snapshot().get("print") or {}) or t.state.get("locked"):
            why = "The printer allows this only in LAN-only mode with developer mode"
        elif bambu.job(t.snapshot())["state"] in ("prepare", "running", "pause", "slicing"):
            why = "Not while the printer is printing"
        elif control.starting(pid):
            why = str(logic.InventoryError("A print file is on its way to this printer already"))
        elif not bambu.startable(t):
            why = str(logic.InventoryError("The printer has not reported its state yet"))
        slots = []
        if t and not why:
            for x in bambu.ha_trays(t.snapshot(), bambu.model_name(cfg.get("serial") or "")):
                if x.get("type") and x["type"] != "Empty":
                    slots.append({"gid": int(x["entity"].split(":", 1)[1]), "name": x["name"], "type": x["type"],
                                  "color": x["color"], "label": x.get("label") or "", "fid": x.get("filament_id") or ""})
            # what is left in each slot, so the dialog warns before the start when it may not be enough
            view = {x["name"]: x for x in ams.view(pid)} if slots else {}
            for s in slots:
                v = view.get(s["name"])
                if v:
                    s.update(have_g=ams.tray_left(v), slack=ams.tray_slack(v), low=ams.tray_low(v), weighed=bool((v.get("spool") or {}).get("weighed")),
                             same=[o["gid"] for o in slots if o is not s and v.get("ams") and (view.get(o["name"]) or {}).get("ams")
                                   and ams.same_filament(v, view[o["name"]])])
        out.append({"id": pid, "name": bambu.name_of(pid), "model": bambu.model_name(cfg.get("serial") or ""), "why": why,
                    "slots": slots, "pick": {p["plate"]: archive.suggest(p["filaments"], slots) for p in m.get("plates") or []} if slots else {}})
    # RM: per plate the spools of the last print of this file (with their product), so the dialog maps each filament
    # to the spool used last time (in the AMS) or says where it lies in the storage
    last: dict = {}
    with db.session() as conn:
        for r in conn.execute("SELECT plate, detail FROM prints WHERE archive = ? ORDER BY ts DESC, id DESC", (sha,)):
            try:
                rows = [d for d in json.loads(r["detail"] or "[]") if isinstance(d, dict) and d.get("spool_id")]
            except (TypeError, ValueError):
                continue
            k = r["plate"] or (m["plates"][0]["plate"] if m.get("plates") else 1)
            if rows and k not in last:
                last[k] = []
                for d in rows:
                    sp = conn.execute(logic.SPOOL_SELECT + " WHERE s.id = ?", (d["spool_id"],)).fetchone()
                    if sp:
                        last[k].append({"spool_id": sp["id"], "grams": d.get("grams") or 0, "product_id": sp["product_id"], "line": sp["line"],
                                        "hex": sp["hex"], "bambu_no": sp["bambu_no"], "color_name": sp["color_name"],
                                        "name_en": sp["name_en"], "name_de": sp["name_de"], "status": sp["status"]})
        # RM-6: a filament with its Bambu filament id (kept since 1.2): the product of that line with the closest color,
        # so a file never printed still finds the same product (Bambu color number) in the AMS or the storage
        plates = []
        for p in m.get("plates") or []:
            fils = []
            for fe in p.get("filaments") or []:
                fe = dict(fe)
                if fe.get("fid"):
                    best = min(((archive._cdist(fe["color"], r["hex"]), r) for r in conn.execute(
                        "SELECT p.id, p.bambu_no, p.hex, p.color_name, p.name_en, p.name_de, l.name AS line FROM products p JOIN lines l ON l.id = p.line_id "
                        "WHERE p.material_id = ? AND p.hex IS NOT NULL", (fe["fid"],))), default=None, key=lambda t: t[0])
                    if best and best[0] <= 24:
                        fe.update(product_id=best[1]["id"], bambu_no=best[1]["bambu_no"],
                                  name={k: best[1][k] for k in ("line", "color_name", "name_en", "name_de")})      # shown next to the one it is printed with
                fils.append(fe)
            plates.append({**p, "filaments": fils})
    return {**m, "plates": plates, "printers": out, "last": last}


@router.post("/api/archive/{sha}/print")
def archive_print(sha: str, payload: dict = Body()):
    """Print an archived file again: {printer, plate, slots: {filament id: slot gid}, bed_leveling, timelapse}.
    The file goes onto the printer's SD card first (unless it is there already)."""
    m = _archived(sha)
    plate, slots = payload.get("plate"), payload.get("slots") or {}
    # ARC-13: wrong types are a plain "Invalid request", not a traceback; a plate number with a fraction is not taken
    if not isinstance(payload.get("printer"), str) or not isinstance(slots, dict) \
            or isinstance(plate, bool) or not isinstance(plate, (int, float, str)) or not re.fullmatch(r"\d+", str(plate).removesuffix(".0")):
        raise logic.InventoryError("Invalid request")
    if payload["printer"] not in printers:
        raise logic.InventoryError("Printer is not connected")
    t = control.ctl_printer(payload)
    cfg = bambu.get(t.pid) or {}
    if not _model_fits(m.get("model"), cfg):
        raise logic.InventoryError("Sliced for another printer model")
    if not _noz_fits(m, t):
        raise logic.InventoryError(_noz_why(m))
    pl = next((p for p in m.get("plates") or [] if p["plate"] == int(str(plate).removesuffix(".0"))), None)
    if not pl:
        raise logic.InventoryError("This plate is not in the print file")
    trays = {int(x["entity"].split(":", 1)[1]): x for x in bambu.ha_trays(t.snapshot(), bambu.model_name(cfg.get("serial") or ""))
             if x.get("type") and x["type"] != "Empty"}
    try:
        picked = {int(k): int(v) for k, v in slots.items() if v not in (None, "")}
    except (TypeError, ValueError):
        picked = {}
    if any(picked.get(fe["id"]) not in trays for fe in pl["filaments"]):
        raise logic.InventoryError("Choose a loaded slot for every filament")
    if any(archive.wrong_material(fe["type"], trays[picked[fe["id"]]]["type"]) for fe in pl["filaments"]):
        raise logic.InventoryError("A slot holds another material than the file was sliced for. Slice it again in Bambu Studio.")
    # ARC-2: another kind of the material, or one nobody knows, only after the user said yes to it in the dialog (force)
    if not payload.get("force") and any(not archive._same_type(fe["type"], trays[picked[fe["id"]]]["type"]) for fe in pl["filaments"]):
        raise logic.InventoryError("A slot holds another material than the print file asks for")
    m1, m2 = archive.mapping(m.get("filaments") or 0, {fe["id"]: picked[fe["id"]] for fe in pl["filaments"]})
    if not archive.intact(sha):     # ARC-9: a damaged file is not sent to the printer
        raise logic.InventoryError("The print file is damaged")
    with _reprint_lock:         # ARC-3: the same printer is not sent a second file while the first one is still on its way
        if t.pid in reprinting or control.starting(t.pid):    # _starting: checked again here, a second request may have waited
            raise logic.InventoryError("A print file is on its way to this printer already")
        reprinting.add(t.pid)
        if payload.get("queue") not in (None, ""):
            sending_q[t.pid] = payload["queue"]      # the queue shows "sending" at this entry
    if t.pid in sending_q:
        broadcast({"type": "queue"})
    try:
        try:
            # printed with other colors than in the file: the printer's screen shows the picture in those (dye.py)
            cols = dye.colors(pl["filaments"], {fe["id"]: trays[picked[fe["id"]]].get("color") for fe in pl["filaments"]})
            own = dye.copy(archive.path(sha), sha, pl["plate"], cols) if cols else None
            try:
                local = own or archive.path(sha)
                remote = bambu.upload_print_file(cfg, local, m["name"], sha[:6], dye.sent(t.pid, sha))
                dye.sent(t.pid, sha, os.path.getsize(local))
            finally:
                if own:
                    dye.remove(own)
        except Exception as e:
            logging.getLogger("bambu").warning("Print file %s not sent to the printer: %s", m["name"], e)
            raise logic.InventoryError("The print file could not be sent to the printer")
        base = remote.rsplit("/", 1)[-1]
        name = base[:-len(".gcode.3mf")] if base.lower().endswith(".gcode.3mf") else base.rsplit(".", 1)[0]
        jb = bambu.job(t.snapshot())       # the state and task before the start: any change of them is the printer's answer
        r = t.start_print(remote, name, pl["plate"], m1, m2, payload.get("bed_leveling") is not False, bool(payload.get("timelapse")))
        if r["ok"]:
            # Q4: busy until the printer reports the print (see _starting)
            control.start_pending[t.pid] = {"at": time.time(), "state": jb["state"], "task": jb["task"]}
    finally:
        with _reprint_lock:
            reprinting.discard(t.pid)
            sent = sending_q.pop(t.pid, None) is not None
        if sent:
            broadcast({"type": "queue"})
    if not r["ok"]:
        logging.getLogger("bambu").warning("Printer refused to print %s: %s", remote, r["reason"])
        if r.get("locked"):
            raise logic.InventoryError("The printer allows this only in LAN-only mode with developer mode")
        raise logic.InventoryError("The printer refused the command")
    archive.touch(sha)
    if payload.get("queue") not in (None, ""):         # started from the print queue: one copy of it done
        # S9: only when it is this entry's file and plate (model and nozzle were checked above)
        with db.session(write=True) as conn:
            row = printqueue.started(conn, payload["queue"], sha, pl["plate"])
        if row:
            control.sent_entry[t.pid] = row
        broadcast({"type": "queue"})
    return {"ok": True}


_reprint_lock, reprinting = threading.Lock(), set()
sending_q: dict = {}       # printer id -> the queue entry whose file is on its way to it right now


# ---------------------------------------------------------------- print queue (printqueue.py)

_ARCHIVE_UPLOADS_MAX = 2       # files of up to 150 MB each in memory at once: more would fill a Pi's memory
_archive_uploads = [0]
_archive_uploads_lock = threading.Lock()


class _UploadSlot:
    """One of the few uploads into the archive at a time (taken before the file is read into memory)."""

    def __enter__(self):
        with _archive_uploads_lock:
            if _archive_uploads[0] >= _ARCHIVE_UPLOADS_MAX:
                raise logic.InventoryError("Other files are being analyzed right now. Please try again in a moment.")
            _archive_uploads[0] += 1

    def __exit__(self, *_a):
        with _archive_uploads_lock:
            _archive_uploads[0] -= 1


@router.post("/api/archive/upload")
async def archive_upload(request: Request, name: str = ""):
    """A sliced print file (.gcode.3mf) into the print archive, to print it or put it into the queue."""
    with _UploadSlot():
        blob = await request.body()
        if not blob:
            raise logic.InventoryError("No file received")
        if len(blob) > 150 * 1024 * 1024:
            raise logic.InventoryError("The file is too large (max. 150 MB)")
        return await _archive_blob(blob, name)


@router.post("/api/archive/checked/{token}")
async def archive_checked(token: str, name: str = ""):
    """The print file just checked (3MF check) into the print archive, without uploading it again."""
    f = check3mf.kept_file(token)
    with _UploadSlot():
        return await _archive_blob(await asyncio.to_thread(f.read_bytes), name)


async def _archive_blob(blob: bytes, name: str) -> dict:
    if not archive.on():
        raise logic.InventoryError("Turn on the print archive in the options first")
    from .. import threemf
    try:
        info = await asyncio.to_thread(archive.describe, zipfile.ZipFile(io.BytesIO(blob)))
    except threemf.TooLarge:
        raise logic.InventoryError("The file is too large.")
    except (zipfile.BadZipFile, zlib.error, EOFError, NotImplementedError, RuntimeError, ValueError):     # (RuntimeError: packed with a ZIP password)
        raise logic.InventoryError("This is not a valid 3MF file.")
    if not info["plates"]:
        raise logic.InventoryError("This file is not sliced yet: in Bambu Studio choose File › Export › Export plate sliced file and load the .gcode.3mf.")
    mine = await asyncio.to_thread(lambda: hashlib.sha256(blob).hexdigest())
    known = archive.path(mine) is not None
    sha = await asyncio.to_thread(archive.keep, blob, str(name or "print")[:200])
    if not sha:
        raise logic.InventoryError("There is no room left in the print archive for this file")
    broadcast({"type": "archive"})
    # new: not there before. The page drops it again when its window is cancelled (archive_remove, unused)
    return {**(archive.meta(sha) or {}), "new": sha == mine and not known}
