"""Web server: puts the parts of the API together (filament_tool/api/*.py), answers errors, starts the background threads.

User-facing texts are English; the browser translates them with filament_tool/locales/*.json (de, es, fr, nl).
"""
from __future__ import annotations

import asyncio
import logging
import sqlite3
import threading
import time
from datetime import datetime, timedelta

from starlette.requests import Request
from starlette.responses import JSONResponse

from . import (archive, brands, bundles, clock_ng, clocks, db, habuttons, host, live, logic, notices, offsite, settings, timelapse, vprinter,
               wireless_reader)
from .api import (access, ams, audit, backups, catalog, check3mf, control, exports, hass, machines, messages, orders, pages, printfiles,
                  prints, queue, readers, scans, signin, spools, storage, system, videos, virtualprinter)
from .homeassistant import HAThread
from .live import MOCK, broadcast, printer_label, printers
from .reader import ReaderThread
from .web import App

app = App()
access.install(app)
app.mount("/static", bundles.Static(directory=bundles.STATIC), name="static")
for part in (signin, pages, system, catalog, orders, spools, prints, printfiles, videos, queue, virtualprinter, hass, backups, exports,
             messages, machines, control, ams, storage, check3mf, audit, scans, readers):
    app.include(part.router)


@app.on_start
async def startup() -> None:
    for f in db.DATA_DIR.glob("restore-*.upload"):       # a restore cut off by a power cut: a whole backup copy
        f.unlink(missing_ok=True)
    settings.take_back()
    timelapse.start()
    timelapse.on_change = lambda: broadcast({"type": "timelapse"})
    threading.Thread(target=vprinter.start, daemon=True, name="vprinter-start").start()
    if habuttons.load():
        habuttons.start()
    live.loop = asyncio.get_running_loop()
    host.secure_data_dir()
    from . import __version__
    db.before_version(__version__)
    db.init()
    settings.note_version(__version__)
    if host.HAAPP:
        from . import supervisor
        supervisor.on_start()
    with db.session() as conn:
        brands.fill_shop_prices(conn)
    if not MOCK:
        live.reader = ReaderThread(scans.on_tag, scans.on_status, settings.load, quiet_missing=host.HAAPP)
        live.reader.start()
    live.ha = HAThread(lambda res: broadcast({"type": "changed"}))
    live.ha.start()
    live.watch = notices.Watcher(lambda: dict(printers), printer_label, lambda: live.ha, ams.job_view,
                                 lambda: broadcast({"type": "notices", **notices.unread()}),
                                 lambda: broadcast({"type": "changed"}))
    machines.sync_printers()
    if host.KIND != "pi":   # the Pi uses a systemd timer for this
        threading.Thread(target=_daily_backups, daemon=True, name="daily-backup").start()
    live.watch.start()
    signin.password_hint()
    threading.Thread(target=signin.password_hint_watch, daemon=True, name="password-note").start()
    wireless_reader.start_watch()
    clocks.start()
    clock_ng.start()
    scans.batch_load()
    audit.load()
    if host.KIND == "pi":
        threading.Thread(target=_confirm_update, daemon=True, name="update-guard").start()
    from . import power
    power.check_and_start()
    threading.Thread(target=archive.settle, daemon=True, name="print-archive").start()
    if not MOCK:
        threading.Thread(target=prints.plates_fix, daemon=True, name="print-plates").start()
        threading.Thread(target=prints.thumbs_backfill, daemon=True, name="print-pictures").start()


@app.on_stop
async def shutdown() -> None:
    from . import power
    power.clean_stop()


def _confirm_update() -> None:
    """A freshly updated version that runs for a while works: the update guard is no longer needed (guard.py)."""
    from . import __version__, guard
    time.sleep(guard.CONFIRM_AFTER)
    g = guard.confirm(__version__)
    if g and g.get("auto"):
        notices.add("update", f"autodone:{g.get('to')}", "Security update {0} was installed automatically.",
                    [g.get("to")], "info", "opt:updatetool")


def _daily_backups() -> None:
    """Nightly backup without systemd (Windows app, desktop): at 3:30, or soon after start when today's is missing."""
    from . import daily_backup, invoice
    time.sleep(120)
    while True:
        try:
            today = db.DATA_DIR / "backups" / f"inventory-{datetime.now():%Y-%m-%d}.db"
            if not today.exists() or not today.stat().st_size:
                daily_backup.run(settings.load()["backup_keep_days"])
                offsite.run()
            invoice.tidy(settings.load()["backup_keep_days"])
        except Exception as e:
            logging.getLogger("backup").warning("Daily backup failed: %s", e)
        now = datetime.now()
        nxt = now.replace(hour=3, minute=30, second=0, microsecond=0)
        if nxt <= now:
            nxt += timedelta(days=1)
        time.sleep(min((nxt - now).total_seconds(), 6 * 3600))


@app.on_error(logic.InventoryError)
async def inventory_error(_: Request, exc: logic.InventoryError):
    return JSONResponse({"error": str(exc)}, status_code=409)


# a request body with a missing field or a wrong type (e.g. {"slot_id": "x"}) is the caller's mistake: answer 400
# instead of an "Internal Server Error"; the log keeps the details in case it was a bug after all
@app.on_error(KeyError)
@app.on_error(TypeError)
@app.on_error(ValueError)
@app.on_error(AttributeError)
@app.on_error(OverflowError)            # a number larger than the database can hold
@app.on_error(sqlite3.InterfaceError)    # a list or object where a text or number belongs
@app.on_error(sqlite3.ProgrammingError)
async def bad_request(request: Request, exc: Exception):
    access.api_log.warning("Bad request %s %s: %r", request.method, request.url.path, exc, exc_info=exc)
    return JSONResponse({"error": str(logic.InventoryError("Invalid request"))}, status_code=400)   # (InventoryError: so i18n.py finds the text)


# two screens (or the AMS and a screen) changing the same thing at once: the database turned the later change down
# (slot taken, spool or color deleted in the meantime, database busy): a clear 409 instead of an "Internal Server Error"
@app.on_error(sqlite3.IntegrityError)
@app.on_error(sqlite3.OperationalError)
async def changed_meanwhile(request: Request, exc: Exception):
    if isinstance(exc, sqlite3.OperationalError) and not any(w in str(exc) for w in ("locked", "busy")):
        access.api_log.error("Database error %s %s: %r", request.method, request.url.path, exc, exc_info=exc)
        return JSONResponse({"error": "Internal Server Error"}, status_code=500)
    access.api_log.warning("Conflict %s %s: %r", request.method, request.url.path, exc, exc_info=exc)
    return JSONResponse({"error": str(logic.InventoryError("Changed elsewhere at the same time. Please try again."))}, status_code=409)
