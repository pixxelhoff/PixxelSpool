"""Print history and statistics."""
from __future__ import annotations

import logging
import time
import zipfile

from starlette.responses import FileResponse, JSONResponse

from .. import archive, bambu, db, jobnames, logic, notices, stats
from ..live import broadcast, printers
from ..web import Body, Query, Router
from . import printfiles

router = Router()


def plates_fix() -> None:
    """Prints of a printer that does not name the plate (A1) were recorded as plate 1, with its picture: where the
    archived file holds only one sliced plate, that is the one printed."""
    with db.session() as conn:
        rows = [dict(r) for r in conn.execute("SELECT id, task, file, archive, plate FROM prints WHERE archive IS NOT NULL")]
    n = 0
    for r in rows:
        pls = [p["plate"] for p in (archive.meta(r["archive"]) or {}).get("plates") or []]
        if len(pls) != 1 or r["plate"] == pls[0]:
            continue
        try:
            with zipfile.ZipFile(archive.path(r["archive"])) as z:
                big, small = bambu.plate_pngs(z, pls[0])
        except (OSError, TypeError, zipfile.BadZipFile, ValueError):
            continue
        stats.save_thumb("", "", big, small, print_id=r["id"])
        with db.session(write=True) as conn:
            conn.execute("UPDATE prints SET plate = ? WHERE id = ?", (pls[0], r["id"]))
        n += 1
    if n:
        logging.getLogger("bambu").info("Print history: the plate of %d prints corrected", n)


def thumbs_backfill() -> None:
    """Pictures, and with the print archive on the print files, of prints recorded before PixxelSpool kept them:
    read from the printer once, as long as the files are still there (any folder of its SD card), and only while that
    printer is not printing. A print's file is found by its name, else by a plate that used as much filament and
    shares a word with the print's name. Done for good once every printer was asked (a marker in the picture
    folder); a printer that was busy or not reachable is asked again later."""
    log = logging.getLogger("bambu")
    done = stats.THUMBS / ".filled5"         # 5: the files into the print archive too
    if done.exists():
        return
    time.sleep(90)                      # the printers connect first
    busy = lambda t: not t.snapshot() or bambu.job(t.snapshot())["state"] in ("prepare", "running", "pause")
    for _ in range(12):                 # at most a few hours of attempts, then again at the next start
        later, keep = False, archive.on()
        with db.session() as conn:
            rows = [dict(r) for r in conn.execute("SELECT id, task, name, file, printer, grams, minutes, archive FROM prints "
                                                  "ORDER BY id DESC LIMIT 300")]
        first, todo = next(iter(printers), ""), {}
        for r in rows:
            if (r.get("file") or r.get("name")) and (not stats.thumb_file(r) or keep and not archive.path(r.get("archive"))):
                pid = next((p for p in list(printers) if bambu.name_of(p) == r.get("printer")), first if not r.get("printer") else "")
                todo.setdefault(pid, []).append(r)
        for pid, rs in todo.items():
            cfg, t = bambu.get(pid) if pid else None, printers.get(pid)
            if not cfg or not t:
                continue                 # that printer is gone: nothing to read
            if busy(t):
                later = True             # printing (or not connected): this printer's files wait
                continue
            try:
                files = bambu.list_print_files(cfg)
            except Exception as e:
                later = True
                log.info("Print pictures, %s: %s", bambu.name_of(pid), e)
                continue
            hits, missing = {}, []       # print id -> (path, plate; 0 = the plate the file was sliced for)
            for r in rs:
                path = bambu.match_print_file(files, r.get("file"), r.get("name"))
                if path:
                    hits[r["id"]] = (path, bambu.plate_of(r.get("name")))
                else:
                    missing.append(r)
            # no file of that name: a print's job name often is not its file's name. A plate that used as much
            # filament and shares a word with the name is that print's (every file read once)
            rest = [r for r in missing if (r.get("grams") or 0) >= 1]
            plates = {}
            for path in (files if rest else []):
                if busy(t):
                    later = True
                    break
                try:
                    plates[path] = bambu.print_file_plates(cfg, path)
                except Exception as e:
                    log.info("Print file %s: %s", path, e)
                time.sleep(1)
            for r in rest if plates else []:
                hit = bambu.match_by_content(plates, r.get("name") or r.get("file"), r.get("grams"), r.get("minutes"))
                if hit:
                    hits[r["id"]] = hit
                    missing.remove(r)
                    log.debug("Print file of %s: %s plate %d (by amount)", r.get("name"), *hit)
            # each file read once: the picture of the print's plate, the file into the archive
            byid, got, kept = {r["id"]: r for r in rs}, 0, 0
            for path in dict.fromkeys(p for p, _ in hits.values()):
                if busy(t):
                    later = True
                    break
                try:
                    data = bambu.download_print_file(cfg, path=path)
                    z = zipfile.ZipFile(data)
                    m = bambu.model_name(cfg.get("serial") or "")
                    sha = archive.keep(data, path, "Bambu Lab " + m if m else "") if keep else None
                except bambu.NotYet:
                    missing += [byid[i] for i, (p, _) in hits.items() if p == path]
                    continue
                except Exception as e:
                    later = True
                    log.info("Print file %s: %s", path, e)
                    continue
                for i, (p, plate) in hits.items():
                    if p != path:
                        continue
                    r = byid[i]
                    plate = plate if plate and "Metadata/plate_%d.png" % plate in z.namelist() else bambu.sliced_plate(z)
                    if not stats.thumb_file(r):
                        big, small = bambu.plate_pngs(z, plate)
                        stats.save_thumb(r.get("task"), r.get("file"), big, small, print_id=r["id"])
                        got += big is not None
                    if sha:
                        with db.session() as conn:
                            conn.execute("UPDATE prints SET archive = ?, plate = ? WHERE id = ?", (sha, plate, r["id"]))
                        kept += 1
                time.sleep(2)
            log.info("Print pictures, %s: %d pictures, %d print files kept, of %d prints (%d print files on the printer)%s",
                     bambu.name_of(pid), got, kept, len(rs), len(files),
                     "; no file for: " + ", ".join(dict.fromkeys(r.get("name") or r.get("file") for r in missing)) if missing else "")
        if not later:
            try:
                stats.THUMBS.mkdir(parents=True, exist_ok=True)
                done.write_text("1")
            except OSError:
                pass
            return
        time.sleep(900)


@router.get("/api/stats")
def stats_get(frm: str = Query("", alias="from"), to: str = "", printer: str = ""):
    with db.session() as conn:
        return stats.overview(conn, frm, to, printer[:80])


@router.post("/api/job/name")
def job_name(payload: dict = Body()):
    """#192: name and project for a print while it runs (or for its file next time). {"file", "name", "project"}."""
    try:
        r = jobnames.put(str(payload.get("file") or ""), str(payload.get("name") or ""), str(payload.get("project") or ""))
    except ValueError as e:
        raise logic.InventoryError(str(e))
    broadcast({"type": "changed"})
    return r


@router.get("/api/projects")
def projects_get():
    """Project names to choose from for a print (stats.project_names)."""
    with db.session() as conn:
        return stats.project_names(conn, jobnames.projects())


@router.get("/api/prints")
def prints_get(month: str = "", printer: str = "", frm: str = Query("", alias="from"), to: str = ""):
    """Recorded prints of one month (YYYY-MM), e.g. to remove a wrong value from the statistics."""
    with db.session() as conn:
        return stats.prints_of(conn, month, printer[:80], frm, to)


@router.patch("/api/prints/{print_id}")
def print_rename(print_id: int, payload: dict = Body()):
    """Rename one recorded print, or put it into a project (payload "project", empty = none)."""
    with db.session() as conn:
        if "name" in payload and not stats.rename_print(conn, print_id, payload.get("name")):
            raise logic.InventoryError("Print not found")
        if "project" in payload and not stats.set_project(conn, print_id, payload.get("project")):
            raise logic.InventoryError("Print not found")
    return {"ok": True}


@router.put("/api/prints/{print_id}/usage")
def print_usage(print_id: int, payload: dict = Body()):
    """Amounts per spool for a print whose print file could not be read: entered by hand or taken from a .gcode.3mf."""
    with db.session() as conn:
        try:
            ok = stats.set_usage(conn, print_id, payload.get("rows") or [])
        except (ValueError, KeyError, TypeError):
            raise logic.InventoryError("Invalid amounts")
        if not ok:
            raise logic.InventoryError("Print not found")
        r = conn.execute("SELECT task FROM prints WHERE id = ?", (print_id,)).fetchone()
    if r and r["task"]:     # a cancelled print (or one with skipped objects) asked for its amounts: answered
        for k in ("failed:", "skip:"):
            notices.hide_key(k + str(r["task"]).split("|", 1)[0])
    return {"ok": True}


@router.delete("/api/prints/{print_id}")
def print_delete(print_id: int):
    """Remove one recorded print: its filament and cost no longer count in the statistics.
    The spools themselves are not changed."""
    with db.session() as conn:
        if not stats.delete_print(conn, print_id):
            raise logic.InventoryError("Print not found")
    return {"ok": True}


@router.get("/api/prints/{print_id}/thumb")
def print_thumb(print_id: int, big: int = 0):
    """The plate picture of a recorded print, from its print file (small unless big=1)."""
    with db.session() as conn:
        row = conn.execute("SELECT id, task, name, file, archive, plate FROM prints WHERE id = ?", (print_id,)).fetchone()
    p = stats.thumb_file({**row, "file": ""}, small=not big) if row else None
    if row and not p and row["archive"] and row["plate"]:      # before the picture by file name: that one is the last plate's
        r = printfiles.archive_thumb(row["archive"], row["plate"], big)
        if r.status_code == 200:
            return r
    p = p or (stats.thumb_file(dict(row), small=not big) if row else None)
    if not p:
        return JSONResponse({"detail": "No picture"}, status_code=404)
    return FileResponse(p, media_type="image/png", headers={"Cache-Control": "private, max-age=86400"})


@router.get("/api/prints/list")
def prints_history(printer: str = "", q: str = "", sha: str = "", id: int = 0, offset: int = 0, limit: int = 60):
    """The history of prints (Jobs › Prints), in parts, also for one print file (sha) or one print (id)."""
    with db.session() as conn:
        return stats.history(conn, printer[:80], q[:120], sha[:80], id, offset, limit)


@router.get("/api/prints/trash")
def prints_trash():
    """Removed prints of the last 30 days (Jobs › Prints › Deleted)."""
    with db.session() as conn:
        return stats.trash(conn)


@router.post("/api/prints/{print_id}/restore")
def print_restore(print_id: int):
    """Undo the removal of a print: back from the trash (or, removed before there was one, from the newest backup)."""
    with db.session() as conn:
        if not stats.restore_print(conn, print_id):
            row = stats.print_from_backups(print_id)
            if not row or not stats.restore_print(conn, print_id, row):
                raise logic.InventoryError("Print not found")
    return {"ok": True}
