"""Timelapse videos of the printers."""
from __future__ import annotations

import re
from typing import Optional

from starlette.requests import Request
from starlette.responses import FileResponse, JSONResponse, Response, StreamingResponse

from .. import bambu, db, logic, timelapse
from ..live import broadcast, printers
from ..web import Router

router = Router()


@router.delete("/api/cache/timelapse")
def cache_clear_timelapse():
    """Only the copies here: on the printers nothing is deleted."""
    return {"removed": timelapse.clear()}


# ---------------------------------------------------------------- timelapse videos of the printers

def _lapse_cfg(pid: str) -> Optional[dict]:
    """The connection data of a printer that can be reached now, else None."""
    t = printers.get(pid)
    return bambu.get(pid) if t and t.state.get("status") == "connected" else None


def _lapse_prints(conn, pid: str) -> list:
    first = next(iter(printers), "")
    return [dict(r) for r in conn.execute("SELECT id, ts, minutes, name, state FROM prints WHERE printer = ? OR (? AND printer IS NULL)",
                                          (bambu.name_of(pid), pid == first))]


@router.get("/api/timelapse")
def timelapse_list(fresh: int = 1):
    """The videos of all printers, newest first, each with the print it shows (when that is clear)."""
    out = {"printers": [], "videos": []}
    for p in timelapse.listing({pid: _lapse_cfg(pid) for pid in list(printers)}, bool(fresh)):
        pid, name = p["printer"], bambu.name_of(p["printer"])
        with db.session() as conn:
            prints = {r["id"]: r for r in _lapse_prints(conn, pid)} if p["videos"] else {}
        laps = [v for v in p["videos"] if v["kind"] == "timelapse"]
        recs = [v for v in p["videos"] if v["kind"] == "recording"]
        z = timelapse.zone(laps or recs, list(prints.values()))
        for v in p["videos"]:
            v["ts"] = v["ts"] and timelapse.local(v["ts"], z)
        # a timelapse per print, a recording in parts of ten minutes: each part to the print it lies in
        of = {**timelapse.match(laps, list(prints.values())), **timelapse.match(recs, list(prints.values()), many=True)}
        out["printers"].append({"id": pid, "name": name, "error": p["error"], "count": len(p["videos"]), "at": p["at"]})
        for v in p["videos"]:
            r = prints.get(of.get(v["id"]))
            out["videos"].append({**v, "printer": name, "print": {k: r[k] for k in ("id", "name", "state")} if r else None})
    out["videos"].sort(key=lambda v: v["ts"] or "", reverse=True)
    return out


@router.get("/api/timelapse/{vid}/picture")
def timelapse_picture(vid: str):
    p = timelapse.picture(vid)
    if not p:
        return JSONResponse({"detail": "No picture"}, status_code=404)
    with open(p, "rb") as f:
        kind = "image/png" if f.read(4) == b"\x89PNG" else "image/jpeg"
    return FileResponse(p, media_type=kind, headers={"Cache-Control": "private, max-age=86400"})


@router.get("/api/timelapse/{vid}/video")
def timelapse_video(request: Request, vid: str, download: int = 0, fast: int = 0):
    """The video itself, in parts as the browser asks for them (Range). fast=1: its clock runs twice as fast (Safari, 4x)."""
    p = timelapse.video(vid)
    if not p:
        return JSONResponse({"detail": "No video"}, status_code=404)
    if fast:
        patches, size = timelapse.faster(p), p.stat().st_size
        if not patches:
            return JSONResponse({"detail": "No video"}, status_code=404)
        m = re.fullmatch(r"bytes=(\d{0,15})-(\d{0,15})", request.headers.get("range", "").strip())
        m = m if m and (m[1] or m[2]) else None
        a, b = 0, size - 1
        if m:
            a, b = (int(m[1]), min(int(m[2] or b), b)) if m[1] else (max(0, size - int(m[2])), b)
            if a > b:
                return Response(status_code=416, headers={"Content-Range": f"bytes */{size}"})
        head = {"Cache-Control": "private, max-age=86400", "Accept-Ranges": "bytes", "Content-Length": str(b - a + 1)}
        if m:
            head["Content-Range"] = f"bytes {a}-{b}/{size}"
        return StreamingResponse(timelapse.part(p, a, b, patches), status_code=206 if m else 200, media_type="video/mp4", headers=head)
    name = None
    if download:
        try:
            name = timelapse.find(vid, list(printers))[1]["name"].rsplit(".", 1)[0] + ".mp4"
        except timelapse.LapseError:
            name = "timelapse.mp4"
    return FileResponse(p, media_type="video/mp4", filename=name, headers={"Cache-Control": "private, max-age=86400"})


@router.get("/api/timelapse/{vid}")
def timelapse_state(vid: str):
    return timelapse.state(vid)


@router.delete("/api/timelapse/{vid}")
def timelapse_remove(vid: str):
    """Delete a video for good, on the printer too."""
    try:
        pid, v = timelapse.find(vid, list(printers))
        timelapse.remove(vid, pid, v, _lapse_cfg(pid))
    except timelapse.LapseError as e:
        raise logic.InventoryError(str(e))
    broadcast({"type": "timelapse"})
    return {"ok": True}


@router.post("/api/timelapse/{vid}/stop")
def timelapse_stop(vid: str):
    """Its window was closed while it was being fetched: give up."""
    return timelapse.stop(vid)


@router.post("/api/timelapse/{vid}")
def timelapse_load(vid: str):
    """Fetch a video from its printer (the page then asks for its state until it is ready)."""
    try:
        pid, v = timelapse.find(vid, list(printers))
        return timelapse.load(vid, pid, v, _lapse_cfg(pid))
    except timelapse.LapseError as e:
        raise logic.InventoryError(str(e))
