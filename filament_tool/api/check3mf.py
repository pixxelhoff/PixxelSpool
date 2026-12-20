"""Checking a 3MF file: colors, amounts, what is missing."""
from __future__ import annotations

import asyncio
import base64
import gzip
import io
import logging
import re
import secrets
import threading
import time
import zipfile
import zlib

from starlette.requests import Request
from starlette.responses import JSONResponse, Response

from .. import archive, bambu, db, logic, queries
from ..live import printers
from ..web import Body, Router
from . import ams, machines

router = Router()


@router.post("/api/3mf")
async def threemf_analyze(request: Request):
    from .. import threemf
    blob = await request.body()
    if not blob:
        raise logic.InventoryError("No file received")
    if len(blob) > 150 * 1024 * 1024:
        raise logic.InventoryError("The file is too large (max. 150 MB)")
    try:
        return await asyncio.to_thread(threemf.analyze, blob)
    except threemf.ThreeMFError as e:
        raise logic.InventoryError(str(e))
    except Exception as e:  # broken or unusual file
        raise logic.InventoryError(f"Could not read the file ({type(e).__name__})")


# --- 3MF analysis as a background job with progress (large models take a while, above all on a Pi)
_tmf_jobs: dict = {}
_tmf_lock = threading.Lock()
_tmf_one = threading.Lock()         # ARC-5: one analysis at a time (memory); the next waits its turn instead of cancelling it
_TMF_GONE = 20                      # s without a look at a job: its page is gone, it makes room when another one waits


_tmf_kept: dict = {}         # token -> (time, file): the sliced print file just checked, on disk for a while
_TMF_KEEP_S, _TMF_KEEP_N = 3600, 3
_TMF_DIR = db.DATA_DIR / "3mf-check"     # with its 3D preview beside it (toolpath.cached_path)


def _tmf_drop(tok: str) -> None:
    t = _tmf_kept.pop(tok, None)
    if t:
        for f in _TMF_DIR.glob(f"{tok}.*"):
            f.unlink(missing_ok=True)


def _tmf_keep(blob: bytes) -> str:
    with _tmf_lock:
        now = time.time()
        for k, (t, _) in list(_tmf_kept.items()):
            if now - t > _TMF_KEEP_S:
                _tmf_drop(k)
        while len(_tmf_kept) >= _TMF_KEEP_N:
            _tmf_drop(min(_tmf_kept, key=lambda k: _tmf_kept[k][0]))
        if not _tmf_kept and _TMF_DIR.is_dir():       # left over from before a restart
            for f in _TMF_DIR.iterdir():
                f.unlink(missing_ok=True)
        tok = secrets.token_hex(8)
        _TMF_DIR.mkdir(parents=True, exist_ok=True)
        f = _TMF_DIR / f"{tok}.3mf"
        f.write_bytes(blob)
        _tmf_kept[tok] = (now, f)
        return tok


def kept_file(tok: str):
    with _tmf_lock:
        kept = _tmf_kept.get(tok) if re.fullmatch(r"[0-9a-f]{16}", tok or "") else None
    if not kept or not kept[1].exists():
        raise logic.InventoryError("Load the file again")
    return kept[1]


@router.get("/api/3mf/kept/{tok}/thumb")
def threemf_kept_thumb(tok: str, plate: int = 1, big: int = 1):
    """The plate picture of the print file just checked (3MF check), as in the print archive."""
    try:
        with zipfile.ZipFile(kept_file(tok)) as z:
            png = bambu.plate_pngs(z, plate or 1)
    except (OSError, zipfile.BadZipFile, EOFError, ValueError):
        png = (None, None)
    data = png[0] if big or not png[1] else png[1]
    if not data:
        return JSONResponse({"detail": "No picture"}, status_code=404)
    return Response(data, media_type="image/png", headers={"Cache-Control": "private, max-age=3600"})


@router.get("/api/3mf/kept/{tok}/toolpath")
def threemf_kept_toolpath(tok: str, plate: int = 1, gz: int = 0, detail: str = "std"):
    """The 3D preview of a plate of the print file just checked (as /api/archive/{sha}/toolpath)."""
    from .. import toolpath
    try:
        data = toolpath.cached(kept_file(tok), plate or 1, detail)
    except (KeyError, OSError):
        raise logic.InventoryError("The print file has no paths for this plate")
    except (zipfile.BadZipFile, zlib.error, EOFError, ValueError):   # ValueError: threemf.TooLarge
        raise logic.InventoryError("The print file is damaged")
    return Response(data if gz else gzip.decompress(data), media_type="application/octet-stream",
                    headers={"Cache-Control": "no-cache"})


def _tmf_extra(res: dict, blob: bytes) -> None:
    """For the picture of the check: a sliced file names its plates (time, grams; picture and 3D come from the kept
    file), a project file brings the slicer's plate picture along (small, as a data URL)."""
    if not res:
        return
    try:
        with zipfile.ZipFile(io.BytesIO(blob)) as z:
            if res.get("sliced"):
                res["plates"] = [{k: p.get(k) for k in ("plate", "grams", "minutes")} for p in archive.describe(z).get("plates") or []]
            else:
                big, small = bambu.plate_pngs(z, 1)
                png = big if big and len(big) < 600_000 else small
                if png:
                    res["thumb"] = "data:image/png;base64," + base64.b64encode(png).decode()
    except (OSError, KeyError, ValueError, zipfile.BadZipFile, EOFError):
        pass


def _tmf_run(job: dict, blob: bytes) -> None:
    from .. import threemf

    def stop() -> bool:
        return job["cancel"] or (time.time() - job["seen"] > _TMF_GONE
                                 and any(not j["done"] and j is not job for j in list(_tmf_jobs.values())))

    def prog(frac: float) -> None:
        if stop():
            raise threemf.Cancelled("Cancelled")
        job["progress"] = round(frac, 3)
    try:
        while not _tmf_one.acquire(timeout=0.5):
            if stop():
                raise threemf.Cancelled("Cancelled")
        try:
            job["result"] = threemf.analyze(blob, prog)
        finally:
            _tmf_one.release()
        if (job["result"] or {}).get("sliced"):     # "Add to queue" / "Print now" take it from here: no second upload
            job["result"]["keep"] = _tmf_keep(blob)
        _tmf_extra(job["result"], blob)
    except threemf.Cancelled:
        job["error"] = "Cancelled"
    except threemf.ThreeMFError as e:
        job["error"] = str(e)
    except MemoryError:
        job["error"] = "Not enough free memory on this device for such a large model. Slice it in Bambu Studio and load the .gcode.3mf instead: it is much smaller."
    except Exception as e:  # broken or unusual file
        logging.getLogger("3mf").warning("3MF analysis failed: %r", e)
        job["error"] = f"Could not read the file ({type(e).__name__})"
    finally:
        job["progress"], job["done"], job["ended"] = 1.0, True, time.time()


@router.post("/api/3mf/jobs")
async def threemf_job_start(request: Request):
    blob = await request.body()
    if not blob:
        raise logic.InventoryError("No file received")
    if len(blob) > 150 * 1024 * 1024:
        raise logic.InventoryError("The file is too large (max. 150 MB)")
    with _tmf_lock:
        for jid, j in list(_tmf_jobs.items()):
            if j["done"] and time.time() - j["ended"] > 600:
                _tmf_jobs.pop(jid, None)
        if sum(not j["done"] for j in _tmf_jobs.values()) >= 3:      # files waiting take memory too
            raise logic.InventoryError("Other files are being analyzed right now. Please try again in a moment.")
        jid = secrets.token_hex(8)
        job = _tmf_jobs[jid] = {"progress": 0.0, "done": False, "cancel": False, "result": None, "error": None, "ended": 0,
                                "seen": time.time()}
    threading.Thread(target=_tmf_run, args=(job, blob), daemon=True, name="3mf").start()
    return {"id": jid}


@router.post("/api/fit")
def fit_check(payload: dict = Body()):
    """#167: do these Bambu Lab lines suit the printer? With "printer"/"nozzles" (from a 3MF file) against those,
    else against the connected printers: a line is only reported when it suits none of them. Returns {line: issues}."""
    info = queries.line_info().get("lines") or {}
    lines = [x for x in (payload.get("lines") or []) if isinstance(x, str)][:100]
    if payload.get("printer") or payload.get("nozzles"):
        model = re.sub(r"^Bambu Lab\s+", "", str(payload.get("printer") or "")).strip()
        cand = []
        for n in payload.get("nozzles") or []:
            if isinstance(n, dict):
                try:
                    d = float(n["diameter"]) if n.get("diameter") is not None else None
                except (TypeError, ValueError):
                    d = None
                cand.append({"diameter": d, "material": str(n.get("material") or "")})
        targets = [(model, cand)]
    else:
        targets = [(bambu.model_name(t._serial), bambu.slot_nozzles(t.state).get("*") or [])
                   for pid, t in list(printers.items()) if machines.direct(pid)]
    out = {}
    for name in lines:
        li = info.get(name)
        if not li or not targets:
            continue
        per = [ams.line_issues(li, cand, model) for model, cand in targets]
        if all(per):
            out[name] = per[0]
    return out


@router.get("/api/3mf/jobs/{jid}")
def threemf_job_get(jid: str):
    job = _tmf_jobs.get(jid)
    if not job:
        raise logic.InventoryError("Unknown job")
    job["seen"] = time.time()
    out = {"progress": job["progress"], "done": job["done"]}
    if job["done"]:
        out["error"], out["result"] = job["error"], job["result"]
        _tmf_jobs.pop(jid, None)
    return out


@router.delete("/api/3mf/jobs/{jid}")
def threemf_job_cancel(jid: str):
    job = _tmf_jobs.pop(jid, None)
    if job:
        job["cancel"] = True
    return {"ok": True}
