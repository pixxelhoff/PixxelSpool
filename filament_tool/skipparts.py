"""Skipping objects of the running print, as Bambu Studio's "Skip objects".

The objects come from the print file: Metadata/slice_info.config lists those of each plate (identify_id, name) and
whether the slicer labelled them (label_object_enabled: without it the printer cannot tell them apart). The picture
Metadata/pick_<plate>.png shows the plate from above with every object in a colour of its own: red + green * 256 +
blue * 65536 is its identify_id (SkipPartCanvas in Bambu Studio). The printer skips with "skip_objects" and reports what
it skipped in "s_obj". The file is the one in the print archive, else it is fetched from the printer once per print.
"""
from __future__ import annotations

import logging
import secrets
import threading
import xml.etree.ElementTree as ET
import zipfile
from typing import Optional

from . import bambu, zips

log = logging.getLogger(__name__)

BUSY = ("running", "pause")
_cache: dict = {}           # printer id -> ((number of the print, task), {"plate", "objects", "labelled", "pick"})
_lock = threading.Lock()
_reading: dict = {}         # printer id -> lock: one download of a print's file at a time
_boot = secrets.token_hex(4)
MAX_OBJECTS = 64            # as in Bambu Studio: with more the printer cannot skip


class SkipError(ValueError):
    pass


def supported(p: dict) -> bool:
    return bambu._fun_bit(p, 49)


def _read(z: zipfile.ZipFile, plate: int) -> dict:
    if z.getinfo("Metadata/slice_info.config").file_size > 5 * 1024 * 1024:     # a few KB normally: no zip bomb
        raise SkipError("Print file not readable")
    root = ET.fromstring(zips.read(z, "Metadata/slice_info.config"))
    plates = root.findall("plate")
    pl = next((p for p in plates if any(m.get("key") == "index" and m.get("value") == str(plate) for m in p.findall("metadata"))),
              plates[0] if len(plates) == 1 else None)
    if pl is None:
        raise SkipError("Print file not readable")
    meta = {m.get("key"): m.get("value") for m in pl.findall("metadata")}
    objs = []
    for o in pl.findall("object"):
        i = o.get("identify_id") or ""
        if i.isdigit() and int(i) < 1 << 24:
            objs.append({"id": int(i), "name": (o.get("name") or "")[:120], "skipped": o.get("skipped") == "true"})
    pick = None
    try:
        if z.getinfo(f"Metadata/pick_{plate}.png").file_size <= 8 * 1024 * 1024:
            pick = zips.read(z, f"Metadata/pick_{plate}.png")
    except KeyError:
        pass
    return {"plate": plate, "objects": objs, "labelled": meta.get("label_object_enabled") == "true", "pick": pick}


def _file(t, jb: dict) -> dict:
    with _lock:
        lk = _reading.setdefault(t.pid, threading.Lock())
    with lk:
        return _file_once(t, jb)


def _token(t, jb: dict) -> str:
    """Tells the print the objects were shown for: ids are often the same in the next one."""
    return f"{_boot}:{t.print_no}:{jb['task']}"


def _file_once(t, jb: dict) -> dict:
    """The objects of the running print's file (cached for the print)."""
    now = (t.print_no, jb["task"])      # a print started at the printer has the same task every time
    with _lock:
        got = _cache.get(t.pid)
        if got and got[0] == now:
            return got[1]
    from . import archive
    arc = t.archived if t.archived and t.archived.get("task") == jb["task"] else None
    f = archive.path(arc["sha"]) if arc else None
    try:
        if f:
            with zipfile.ZipFile(f) as z:
                d = _read(z, int(arc.get("plate") or jb.get("plate") or 1))
        else:
            cfg = bambu.get(t.pid)
            if not cfg:
                raise SkipError("Printer is not connected")
            if not jb["name"]:
                raise SkipError("The print file could not be read")
            z = zipfile.ZipFile(bambu.download_print_file(cfg, jb["name"], exact=True))
            total = {"remaining_min": t.total_min, "progress": 0} if t.total_min else {}     # tells the plates apart also later on
            plate = bambu.real_plate(z, jb.get("plate") or 1, {**jb, **total}, t._sent_plate(jb), unsure=0)
            if not plate:
                raise SkipError("The printer does not say which plate of the file it prints")
            d = _read(z, plate)
    except SkipError:
        raise
    except Exception as e:      # not on the printer any more, unreadable
        log.info("Objects of the print (%s): %s", bambu.name_of(t.pid), type(e).__name__)
        raise SkipError("The print file could not be read")
    with _lock:
        _cache[t.pid] = (now, d)
    return d


def objects(t) -> dict:
    """{"print", "objects": [{id, name, skipped}], "pick": bool, "plate"}: what can be skipped of the running print."""
    snap = t.snapshot()
    p, jb = snap.get("print") or {}, bambu.job(snap)
    if jb["state"] not in BUSY or jb["calibration"]:
        raise SkipError("Only while a print runs")
    if not supported(p):
        raise SkipError("This printer cannot skip objects")
    d = _file(t, jb)
    if not d["labelled"] or len(d["objects"]) < 2:
        raise SkipError("This print has no objects to skip: it needs at least two, and “Label objects” switched on in the slicer")
    if len(d["objects"]) > MAX_OBJECTS:
        raise SkipError("The printer can skip objects only in prints with up to 64 objects")
    done = {int(x) for x in p.get("s_obj") or [] if str(x).isdigit()}
    return {"print": _token(t, jb), "plate": d["plate"], "pick": bool(d["pick"]),
            "objects": [{**o, "skipped": o["skipped"] or o["id"] in done} for o in d["objects"]]}


def pick(t) -> Optional[bytes]:
    jb = bambu.job(t.snapshot())
    return _file(t, jb)["pick"] if jb["state"] in BUSY else None


def skip(t, ids, of) -> dict:
    """Skip these objects; at least one has to stay (to skip everything is to cancel the print)."""
    d = objects(t)
    if of != d["print"]:
        raise SkipError("Another print is running now")
    left = {o["id"] for o in d["objects"] if not o["skipped"]}
    if not isinstance(ids, list) or not ids or any(not isinstance(i, int) or isinstance(i, bool) or i not in left for i in ids):
        raise SkipError("Invalid request")
    if not left - set(ids):
        raise SkipError("At least one object has to stay. To stop everything, cancel the print.")
    return t.request({"print": {"command": "skip_objects", "obj_list": sorted(set(ids))}})
