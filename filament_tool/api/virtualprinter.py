"""The virtual printer that receives files from the slicer."""
from __future__ import annotations

import io
import os
import re
import threading
import time
import zipfile
from pathlib import Path

from starlette.exceptions import HTTPException
from starlette.requests import Request
from starlette.responses import Response

from .. import archive, db, logic, notices, printqueue, vprinter
from ..live import broadcast
from ..web import Body, Router

router = Router()

# ---------------------------------------------------------------- virtual printer (vprinter.py, prototype)

_VP_MAX = 150 * 1024 * 1024     # as an upload into the archive
_vp_one = threading.Lock()      # one received file at a time in memory (each one comes in a thread of its own)


def _vp_file(path: str, name: str, plate) -> None:
    """A print file sent from the slicer to the virtual printer: into the archive and the queue."""
    with _vp_one:
        _vp_file_one(path, name, plate)


def _vp_lost(name: str, off: bool = False) -> None:
    """Received, but it cannot be printed from here: the slicer said "sent", so it has to be said."""
    key, args = f"vprinter-lost:{int(time.time())}:{name[:80]}", [name.rsplit(".gcode.3mf", 1)[0].rsplit(".3mf", 1)[0]]
    if off:
        notices.add("print", key, "Received from the slicer, but the print archive is switched off: {0}", args, "warn", "opt:arcopts")
    else:
        notices.add("print", key, "Received from the slicer, but not added to the print queue: {0}", args, "warn", "opt:vpopt")


def _vp_file_one(path: str, name: str, plate) -> None:
    size, raw = 0, None
    try:
        size = os.path.getsize(path)
        if size <= _VP_MAX:
            raw = Path(path).read_bytes()
    except OSError:
        pass
    finally:
        try:
            os.unlink(path)
        except OSError:
            pass
    if raw is None:
        vprinter._event(f"{name}: too large ({size // 2 ** 20} MB, at most {_VP_MAX // 2 ** 20} MB) or not readable, not queued")
        _vp_lost(name)
        return
    try:
        zipfile.ZipFile(io.BytesIO(raw)).testzip()
    except Exception:
        vprinter._event(f"{name}: the file arrived incomplete ({len(raw) // 1024} KB), not queued")
        _vp_lost(name)
        return
    sha = archive.keep(raw, name)
    if not sha:
        vprinter._event(f"{name}: not sliced, the print archive is off or has no room, not queued")
        _vp_lost(name, off=not archive.on())
        return
    m = archive.meta(sha) or {}
    plates = [p["plate"] for p in m.get("plates") or []]
    try:
        with db.session(write=True) as conn:
            printqueue.add(conn, sha, plate if plate in plates else (plates[0] if plates else 1), None, 1)
    except ValueError as e:
        vprinter._event(f"{name}: {e}")
        _vp_lost(name)
        return
    vprinter._event(f"{name} is in the print queue")
    notices.add("print", f"vprinter:{sha[:12]}:{int(time.time())}", "Received from the slicer: {0} – it is in the print queue",
                [name.rsplit(".gcode.3mf", 1)[0].rsplit(".3mf", 1)[0]], "info", "queue:")
    broadcast({"type": "queue"})
    broadcast({"type": "archive"})


vprinter.on_file = _vp_file


def refresh() -> None:
    """The virtual printers follow the models of the printers and the language: start them again (in the background,
    a start waits until it listens)."""
    if vprinter.load().get("on"):
        threading.Thread(target=vprinter.start, daemon=True, name="vprinter-refresh").start()


@router.get("/api/vprinter")
def vprinter_get(request: Request):
    # the port this server answers on: for the link that opens the page outside Home Assistant (downloads)
    return {**vprinter.public(), "port": (request.scope.get("server") or (None, 8000))[1]}


@router.put("/api/vprinter")
def vprinter_put(payload: dict = Body()):
    vprinter.save(payload)
    vprinter.start()        # waits until it listens or gave up
    return vprinter.public()


@router.get("/api/vprinter/ca.pem")
def vprinter_ca():
    return Response(vprinter.ca_pem(), media_type="application/x-pem-file",
                    headers={"Content-Disposition": 'attachment; filename="pixxelspool-virtual-printer-ca.pem"'})


@router.put("/api/vprinter/original")
def vprinter_original_put(payload: dict = Body()):
    """The slicer's own printer.cer ({"text"}), as it was before the certificate of PixxelSpool went in: kept to put it back."""
    text = str(payload.get("text") or "")
    if not _pem_certs(text):
        raise logic.InventoryError("This is not a certificate file (printer.cer)")
    try:
        vprinter.keep_original(text.encode())
    except ValueError as e:
        raise logic.InventoryError(str(e))
    return vprinter.public()


_PEM = r"-----BEGIN CERTIFICATE-----\r?\n[A-Za-z0-9+/=\r\n]+?-----END CERTIFICATE-----"


def _pem_certs(text: str) -> bool:
    """S7: one or more valid X.509 certificates in PEM form and nothing else (the file is offered for download and
    goes back into the slicer's folder later)."""
    from cryptography import x509
    blocks = re.findall(_PEM, text)
    if not blocks or len(blocks) > 50 or re.sub(r"\s", "", re.sub(_PEM, "", text)):
        return False
    try:
        for b in blocks:
            x509.load_pem_x509_certificate(b.encode())
    except ValueError:
        return False
    return True


@router.get("/api/vprinter/original")
def vprinter_original_get():
    p = vprinter.ORIGINAL
    if not p.exists():
        raise HTTPException(404, "No original kept")
    return Response(p.read_bytes(), media_type="application/x-x509-ca-cert",
                    headers={"Content-Disposition": 'attachment; filename="printer.cer"'})
