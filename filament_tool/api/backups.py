"""Backups: download, restore, network folder, reset."""
from __future__ import annotations

import json
import logging
import os
import re
import shutil
import sqlite3
import tempfile
import threading
import zipfile
import zlib
from datetime import datetime
from pathlib import Path
from urllib.parse import unquote

from starlette.background import BackgroundTask
from starlette.concurrency import run_in_threadpool
from starlette.requests import Request
from starlette.responses import FileResponse, JSONResponse, Response

from .. import auth, bambu, creditbook, db, host, insights, logic, offsite, queries, scanning, settings, stats, zips
from ..live import broadcast, printers
from ..web import Body, Router, to_json
from . import audit, machines, scans, signin

router = Router()

# ------------------------------------------------------------------ backup to a network share

@router.get("/api/offsite")
def offsite_get():
    return offsite.public()


@router.put("/api/offsite")
def offsite_put(payload: dict = Body()):
    try:
        return offsite.save(payload)
    except ValueError as e:
        raise logic.InventoryError(str(e))


@router.delete("/api/offsite")
def offsite_delete():
    offsite.delete()
    return offsite.public()


@router.post("/api/offsite/run")
def offsite_run():
    res = offsite.run(force=True)
    if res is None:
        raise logic.InventoryError("Not set up yet")
    return {**offsite.public(), "result": res}


@router.post("/api/reset")
def reset(payload: dict = Body()):
    if payload.get("confirm") != scanning.RESET_WORD:
        raise logic.InventoryError(f"Please type {scanning.RESET_WORD} to confirm")
    backup = db.backup("before-reset")
    with db.session() as conn:
        n = scanning.reset_storage(conn)
    broadcast({"type": "changed"})
    return {"removed": n, "backup": backup.name}


@router.post("/api/factory-reset")
def factory_reset(payload: dict = Body()):
    """Reset PixxelSpool to a new installation: the data files are deleted on the next start (db._factory_reset).
    No backup is made; the interface recommends downloading one first."""
    if payload.get("confirm") != scanning.RESET_WORD:
        raise logic.InventoryError(f"Please type {scanning.RESET_WORD} to confirm")
    db.RESET_MARKER.write_text("reset requested\n", encoding="utf-8")
    if host.can_restart():
        threading.Timer(1.0, host.restart, kwargs={"must": True}).start()
        return {"restart": True}
    return {"restart": False}


@router.get("/api/backup/download")
def backup_download(ha: int = 0):
    """Backup as ZIP: database and settings. Credentials only go into the file with a password (POST below)."""
    if ha:
        raise logic.InventoryError("Credentials are only backed up with a password")
    tmpzip = _backup_zip(0)
    return FileResponse(tmpzip, media_type="application/zip", filename=_backup_name(datetime.now(), ".zip"),
                        background=BackgroundTask(os.unlink, tmpzip))


@router.post("/api/backup/download")
def backup_download_locked(payload: dict = Body()):
    """Same backup, encrypted with a password of the user's choice (file ending .pspbackup)."""
    tmpzip = _backup_zip(int(bool(payload.get("ha"))))
    try:
        blob = auth.encrypt_file(Path(tmpzip).read_bytes(), str(payload.get("password") or ""))
    except ValueError as e:
        raise logic.InventoryError(str(e))
    finally:
        os.unlink(tmpzip)
    return Response(blob, media_type="application/octet-stream",
                    headers={"Content-Disposition": f'attachment; filename="{_backup_name(datetime.now(), ".pspbackup")}"'})


def _backup_name(now, ext: str) -> str:
    word = {"de": "Sicherung", "es": "copia", "fr": "sauvegarde", "nl": "back-up"}.get(settings.lang(), "backup")   # file name says what and when
    return f"PixxelSpool-{word}-{now:%Y-%m-%d_%H-%M}{ext}"


def _backup_zip(ha: int) -> str:
    """Write the backup ZIP to a temporary file and return its path."""
    fd, tmpdb = tempfile.mkstemp(suffix=".db"); os.close(fd)
    tmpzip = ""
    try:
        src, dst = db.connect(), sqlite3.connect(tmpdb)
        try:
            src.backup(dst)
        finally:
            dst.close(); src.close()
        fd, tmpzip = tempfile.mkstemp(suffix=".zip"); os.close(fd)
        _fill_backup_zip(tmpzip, tmpdb, ha)
        return tmpzip
    except BaseException:               # e.g. no space left: no half file stays behind
        if tmpzip:
            Path(tmpzip).unlink(missing_ok=True)
        raise
    finally:
        os.unlink(tmpdb)


def _fill_backup_zip(tmpzip: str, tmpdb: str, ha: int) -> None:
    with zipfile.ZipFile(tmpzip, "w", zipfile.ZIP_DEFLATED) as z:
        z.write(tmpdb, "inventory.db")
        if settings.PATH.exists():
            z.write(settings.PATH, "settings.json")
        if (db.DATA_DIR / "job_names.json").exists():
            z.write(db.DATA_DIR / "job_names.json", "job_names.json")
        from .. import invoice
        for f in invoice.kept():                # shop invoices kept with orders
            z.write(f, f"invoices/{f.name}")
        ha_file = db.DATA_DIR / "homeassistant.json"
        if ha and ha_file.exists():
            z.write(ha_file, "homeassistant.json")
        if ha and bambu.CONFIG.exists():
            z.write(bambu.CONFIG, "bambu.json")
            for img in sorted(bambu.IMAGE_DIR.glob("*.img")) if bambu.IMAGE_DIR.exists() else []:   # #169: belong to the printers
                z.write(img, f"printer-images/{img.name}")
        z.writestr("pixxelspool.json", json.dumps({"app": "PixxelSpool", "created": datetime.now().isoformat(timespec="seconds"),
                                                  "with_ha": bool(ha and ha_file.exists())}))


@router.post("/api/backup/restore")
async def backup_restore(request: Request):
    """Restore a backup (ZIP from above, its password-protected form or a single .db). The current state is backed up first."""
    # to a file in the data folder: with many shop invoices a backup can be larger than the memory of a small Pi
    fd, tmp = tempfile.mkstemp(prefix="restore-", suffix=".upload", dir=db.DATA_DIR)
    try:
        size = 0
        with os.fdopen(fd, "wb") as fh:
            async for chunk in request.stream():
                size += len(chunk)
                fh.write(chunk)
        if not size:
            raise logic.InventoryError("No file or file too large")
        return await run_in_threadpool(_restore_upload, Path(tmp), request.headers.get("x-backup-password", ""))
    finally:
        os.unlink(tmp)


_IMG_IN_ZIP = re.compile(r"printer-images/[A-Za-z0-9_-]{1,40}\.img")


def _restore_upload(path: Path, pw: str):
    """The uploaded file: a ZIP, the same protected with a password, or a database."""
    with open(path, "rb") as fh:
        head = fh.read(16)
    if head[:8] == auth.MAGIC:                     # password-protected backup
        if not pw:
            return JSONResponse({"error": "This backup is protected with a password.", "need_password": True}, status_code=409)
        try:
            path.write_bytes(auth.decrypt_file(path.read_bytes(), unquote(pw)))
        except ValueError as e:
            raise logic.InventoryError(str(e))
        with open(path, "rb") as fh:
            head = fh.read(16)
    if head == b"SQLite format 3\x00":
        return _restore({"inventory.db": path.read_bytes()})
    if head[:4] != b"PK\x03\x04":
        return _restore({})
    files = {}
    try:
        with zipfile.ZipFile(path) as z:
            names = z.namelist()
            for name in ("inventory.db", "settings.json", "homeassistant.json", "bambu.json", "job_names.json"):
                if name in names:
                    # a tiny ZIP can unpack to gigabytes and take the device down: check the size first
                    if z.getinfo(name).file_size > (500 if name == "inventory.db" else 5) * 1024 * 1024:
                        raise logic.InventoryError("This is not a PixxelSpool backup (inventory.db missing)")
                    files[name] = zips.read(z, name)
            if "bambu.json" in files:      # #169: own printer pictures
                for name in [n for n in names if _IMG_IN_ZIP.fullmatch(n)][:50]:
                    if z.getinfo(name).file_size <= 512 * 1024:
                        files[name] = zips.read(z, name)
    except (zipfile.BadZipFile, zlib.error, EOFError, NotImplementedError, RuntimeError):     # (RuntimeError: packed with a ZIP password)
        raise logic.InventoryError("The ZIP file is damaged")
    with zipfile.ZipFile(path) as z:
        return _restore(files, pdfs=z)


@router.get("/api/backups")
def backups_list():
    """Automatic backups on this device (nightly, before updates and before risky actions), newest first."""
    return db.list_backups()


@router.post("/api/backups/restore")
def backups_restore(payload: dict = Body()):
    """Restore one of the automatic backups listed above (by its name from the list, nothing else)."""
    name = str(payload.get("name") or "")
    if name not in {b["name"] for b in db.list_backups()}:
        raise logic.InventoryError("Backup not found")
    path = db.DATA_DIR / name
    files = {"inventory.db": path.read_bytes()}
    companion = path.with_name(path.stem + "-settings.json")   # settings saved next to a "before-restore" copy
    if companion.exists():
        files["settings.json"] = companion.read_bytes()
    remove = ()
    kept = path.with_name(path.stem + "-files.zip")    # OPT-4: printers, Home Assistant, print names, printer pictures
    if kept.exists():
        try:
            with zipfile.ZipFile(kept) as z:
                for name in z.namelist():
                    if name in _CRED_FILES or re.fullmatch(r"printer-images/[A-Za-z0-9_-]{1,40}\.img", name):
                        files[name] = zips.read(z, name)
                if "absent.json" in z.namelist():
                    remove = tuple(n for n in json.loads(zips.read(z, "absent.json")) if n in _CRED_FILES)
        except (zipfile.BadZipFile, OSError, ValueError) as e:
            logging.getLogger("backup").warning("Saved printer and Home Assistant files not usable: %s", e)
    return _restore(files, remove)


_CRED_FILES = ("homeassistant.json", "bambu.json", "job_names.json")


def _keep_cred_files(pre: Path) -> None:
    """OPT-4: printers, Home Assistant, print names and printer pictures as they are now, next to the "before restore"
    copy (owner-readable only), so restoring that copy really brings back the state before. Files that do not exist
    are listed as "absent": restoring removes them again."""
    target = pre.with_name(pre.stem + "-files.zip")
    try:
        with open(os.open(str(target), os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "wb") as fh, \
                zipfile.ZipFile(fh, "w", zipfile.ZIP_DEFLATED) as z:
            absent = []
            for name in _CRED_FILES:
                f = db.DATA_DIR / name
                if f.exists():
                    z.write(f, name)
                else:
                    absent.append(name)
            for img in sorted(bambu.IMAGE_DIR.glob("*.img")) if bambu.IMAGE_DIR.exists() else []:
                z.write(img, f"printer-images/{img.name}")
            z.writestr("absent.json", json.dumps(absent))
    except OSError as e:
        logging.getLogger("backup").warning("Printer and Home Assistant files not saved with the backup: %s", e)


def _restore_invoices(z) -> tuple:
    """The shop invoices of a backup ZIP, one after another. Returns how many could not be taken over (no space left, or
    damaged in the ZIP: the rest of the backup is in place already then) and the orders that got theirs."""
    from .. import invoice
    skipped, done = 0, set()
    for i in z.infolist():
        if invoice.IN_ZIP.match(i.filename) and i.file_size <= invoice.MAX_BYTES:
            if shutil.disk_usage(db.DATA_DIR).free < i.file_size + 200 * 1024 * 1024:
                skipped += 1
                continue
            try:
                invoice.put_back(i.filename, zips.read(z, i))
                done.add(Path(i.filename).stem)
            except (zipfile.BadZipFile, zlib.error, EOFError, OSError, NotImplementedError, RuntimeError) as e:
                logging.getLogger("backup").warning("Invoice %s of the backup not usable: %s", i.filename, e)
                skipped += 1
    if skipped:
        logging.getLogger("backup").warning("%d invoices of the backup not restored", skipped)
    return skipped, done


def _check_restored() -> None:
    """What the pages ask for first has to work with the restored data: numbers JSON does not know, or text where a
    number belongs, would leave the app empty. Raises when it does not."""
    with db.session() as conn:
        for part in (queries.overview(conn), stats.overview(conn), insights.budget_month(), creditbook.credits_view(conn)):
            to_json(part)


def _restore(files: dict, remove: tuple = (), pdfs=None) -> dict:
    """Replace database (and settings/credentials if given) with the files of a backup. The current state is backed up first.
    pdfs: the open ZIP with the shop invoices; they are taken out one at a time, after everything else was accepted.
    remove: files of _CRED_FILES that did not exist in the state restored (OPT-4, "before restore" copies)."""
    from .. import __version__
    if "inventory.db" not in files:
        raise logic.InventoryError("This is not a PixxelSpool backup (inventory.db missing)")
    fd, tmp = tempfile.mkstemp(suffix=".db"); os.close(fd)
    Path(tmp).write_bytes(files["inventory.db"])
    try:
        chk = sqlite3.connect(tmp)
        try:
            tables = {r[0] for r in chk.execute("SELECT name FROM sqlite_master WHERE type='table'")}
            ok = chk.execute("PRAGMA integrity_check").fetchone()[0] == "ok"
        except sqlite3.DatabaseError:                    # cut off or no database at all
            tables, ok = set(), False
        finally:
            chk.close()
        if not {"spools", "slots", "products"} <= tables or not ok:
            raise logic.InventoryError("The database in the backup is incomplete or damaged")
        for name in ("settings.json", "homeassistant.json", "bambu.json", "job_names.json"):
            if name in files and not isinstance(json.loads(files[name]), dict):
                raise ValueError(name)
        if "settings.json" in files:
            settings.check(files["settings.json"])       # before anything is replaced
        pre = db.backup("before-restore")
        if remove or any(n in files for n in _CRED_FILES):
            _keep_cred_files(pre)
        keys = auth.passkeys_keep()
        with db.session() as conn:
            ids_was, top = stats.print_ids(conn)
        inv_of = lambda: {o.get("id"): (o["invoice"].get("no"), o["invoice"].get("added"), o["invoice"].get("pdf")) for o in settings.load().get("orders") or []
                          if isinstance(o, dict) and isinstance(o.get("invoice"), dict)}
        inv_was = inv_of()
        chk = sqlite3.connect(tmp)                       # triggers and views of the file do not come along, PixxelSpool makes its own
        for kind, name in chk.execute("SELECT type, name FROM sqlite_master WHERE type IN ('trigger', 'view')").fetchall():
            chk.execute(f'DROP {kind.upper()} IF EXISTS "{name.replace(chr(34), chr(34) * 2)}"')
        chk.execute("DROP TABLE IF EXISTS passkeys")     # nor do its passkeys, not even for a moment
        chk.commit(); chk.close()
        srcc, dstc = sqlite3.connect(tmp), db.connect()
        try:
            srcc.backup(dstc)
        finally:
            srcc.close(); dstc.close()
        if "settings.json" in files:
            settings.restore(files["settings.json"])
            if settings.load().get("lan_control") and signin.password_needed() and not auth.enabled():
                settings.save({"lan_control": False})       # no printer control without a password from a backup
        try:
            db.init()
            _check_restored()
            with db.session() as conn:      # ids of prints are never given out twice, and no print shows the picture of another
                ids, _ = stats.print_ids(conn)
                db.prints_counter(conn, top)
        except Exception as e:      # a backup PixxelSpool can't work with: everything as it was, instead of an app that does not start
            logging.getLogger("backup").warning("Restored backup not usable: %r", e, exc_info=e)
            srcc, dstc = sqlite3.connect(pre), db.connect()
            try:
                srcc.backup(dstc)
            finally:
                srcc.close(); dstc.close()
            kept = pre.with_name(pre.stem + "-settings.json")
            if "settings.json" in files and kept.exists():
                settings.PATH.write_bytes(kept.read_bytes())
            db.init()
            auth.passkeys_put(keys)
            raise logic.InventoryError("The backup can't be used. Your data is unchanged.")
        stats.drop_thumbs(ids_was, ids)
        auth.passkeys_put(keys)
        if "job_names.json" in files:
            (db.DATA_DIR / "job_names.json").write_bytes(files["job_names.json"])
        from .. import invoice
        skipped, fresh = _restore_invoices(pdfs) if pdfs else (0, set())
        invoice.bring_back({i: "" if i in fresh else str(v[2] or "") for i, v in inv_of().items()}, {i for i, v in inv_of().items() if i in inv_was and inv_was[i] != v and i not in fresh})
        for name in remove:
            if name in _CRED_FILES and name not in files:
                (db.DATA_DIR / name).unlink(missing_ok=True)
        if "homeassistant.json" in files:
            ha_file = db.DATA_DIR / "homeassistant.json"
            ha_file.write_bytes(files["homeassistant.json"]); ha_file.chmod(0o600)
        if "bambu.json" in files or "bambu.json" in remove:
            if "bambu.json" in files:
                bambu.CONFIG.write_bytes(files["bambu.json"]); bambu.CONFIG.chmod(0o600)
            for old in bambu.IMAGE_DIR.glob("*.img") if bambu.IMAGE_DIR.exists() else []:
                old.unlink(missing_ok=True)
            for name, blob in files.items():
                if name.startswith("printer-images/"):
                    bambu.IMAGE_DIR.mkdir(parents=True, exist_ok=True)
                    (bambu.IMAGE_DIR / name.split("/", 1)[1]).write_bytes(blob)
            for t in printers.values():
                t.reload()
            machines.sync_printers()
        settings.note_version(__version__)
    except (ValueError, RecursionError):
        raise logic.InventoryError("The settings in the backup are damaged")
    finally:
        os.unlink(tmp)
    # OPT-1: a stock check or bulk inventory of the state before does not fit the restored one: both end
    if audit.walk["active"]:
        audit.fresh()
        audit.changed()
    with scans.batch_lock:
        if scans.batch["active"]:
            scans.batch_set(active=False, tags=[], items=[])
        scans.BATCH_UNDO.unlink(missing_ok=True)
    broadcast({"type": "changed"})
    return {"ok": True, "restored": sorted(n for n in files if "/" not in n), "previous": pre.name, **({"skipped_invoices": skipped} if skipped else {})}
