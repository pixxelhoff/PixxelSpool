"""Overview, settings, system info, updates, remote access, news and logs."""
from __future__ import annotations

import logging
import platform
import re
import subprocess
import threading
import time
from datetime import date

from starlette.requests import Request
from starlette.responses import PlainTextResponse

from .. import (archive, auth, bambu, brands, clocks, db, host, live, logic, logs, newdevices, news, notices, queries, remote, settings, shelves, spooltrash,
                stats, updater, wireless_reader)
from ..live import MOCK, broadcast, printers
from ..web import Body, Router
from . import ams, pages, signin, virtualprinter

router = Router()


@router.get("/api/overview")
def overview():
    from .. import __version__
    with db.session() as conn:
        data = queries.overview(conn)
        data["spools_deleted"] = spooltrash.count(conn)
        data["prints_today"] = conn.execute("SELECT COUNT(*) FROM prints WHERE substr(ts, 1, 10) = date('now', 'localtime')").fetchone()[0]
        # #173: filament used today (finished prints) and spools in storage untouched for half a year, for the "Today" bar
        g, c = conn.execute("SELECT SUM(grams), SUM(cost) FROM prints WHERE substr(ts, 1, 10) = date('now', 'localtime')").fetchone()
        data["used_today"] = {"grams": round(g or 0, 1), "cost": round(c, 2) if c is not None else None}
        data["idle_spools"] = conn.execute(
            "SELECT COUNT(*) FROM spools s WHERE s.status = 'stored' AND COALESCE((SELECT MAX(u.ts) FROM usage u WHERE u.spool_id = s.id), "
            "s.opened_at, s.created_at) < datetime('now', 'localtime', '-180 days')").fetchone()[0]
    data["reader"] = live.reader_state
    data["wreaders"] = wireless_reader.summary()
    data["ha"] = {k: v for k, v in (live.ha.state if live.ha else {}).items() if k not in ("sensors", "switches", "meters", "energy")}
    data["ha"]["room"] = clocks.room(data["ha"].get("room"))
    data["printers"] = [{"id": pid, "name": bambu.name_of(pid), "status": t.state.get("status"), "detail": t.state.get("detail"),
                         "offline": bool(t.state.get("offline")), "seen": t.state.get("seen")}
                        for pid, t in printers.items()]
    # summary for the status menu: connected if any printer is
    conn_ = [p for p in data["printers"] if p["status"] == "connected"]
    data["bambu"] = {"status": "connected", "detail": ", ".join(p["detail"] for p in conn_)} if conn_ else \
        {k: v for k, v in (data["printers"][0] if data["printers"] else {"status": "off"}).items() if k in ("status", "detail", "offline", "seen")}
    data["ams"] = ams.view()
    data["jobs"] = [j for j in (ams.job_view(pid) for pid in printers) if j]
    data["job"] = next((j for j in data["jobs"] if j["active"]), data["jobs"][0] if data["jobs"] else None)
    data["settings"] = cfg = settings.load()
    cfg["slot_letters"] = settings.slot_letters(cfg)      # the ones in use (also before they are fixed)
    data["notices"] = notices.unread()
    data["host"] = host.info()
    data["version"] = __version__        # another one than the page's: it is loaded anew (followLang)
    return data


@router.get("/api/phone")
def phone_link(request: Request, home: bool = False, addr: str = ""):
    """The address a phone opens PixxelSpool at, with a QR code: the remote access address (HTTPS) when it runs,
    otherwise (or with home) the local one, which only works in the home network. addr: a Tailscale address typed in
    by hand (Docker, where Tailscale runs on the server and PixxelSpool cannot ask it)."""
    if addr:
        m = re.fullmatch(r"(?:https?://)?([a-z0-9-]+(?:\.[a-z0-9-]+)*\.ts\.net)/?", addr.strip().lower())
        if not m:
            raise logic.InventoryError("Please enter the address that ends in .ts.net")
        return {"url": f"https://{m[1]}/", "local": False, "qr": remote.qr_svg(f"https://{m[1]}/", omitsize=True)}
    st = {} if home or not remote._ts() else remote.status()
    if st.get("url"):
        url, local = st["url"].rstrip("/") + "/", False
    else:
        _, url, _ = pages.label_bases(request, "")
        local = True
    return {"url": url, "local": local, "qr": remote.qr_svg(url, omitsize=True)}


@router.get("/api/remote")
def remote_status():
    return remote.status()


@router.post("/api/remote")
def remote_action(request: Request, payload: dict = Body()):
    """Remote access: {"action": "login" | "https_on" | "https_off" | "on" | "off" | "logout"}."""
    act = payload.get("action")
    if act in ("login", "on", "https_on") and not auth.enabled():
        raise logic.InventoryError("Remote access needs an app password: set one in Options › System first.")
    try:
        if act == "login":
            return remote.login()
        if act == "https_on":
            return remote.enable_https((request.scope.get("server") or (None, 8000))[1] or 8000)
        if act == "https_off":
            return remote.disable_https()
        if act in ("on", "off"):
            return remote.set_on(act == "on")
        if act == "logout":
            return remote.logout()
    except (ValueError, OSError, subprocess.SubprocessError) as e:
        raise logic.InventoryError(str(e))
    raise logic.InventoryError("Unknown action")


def _news_facts(since: str = "", got: str = "") -> dict:
    """What the conditions of the messages after the start are checked against (news.py)."""
    from .. import __version__
    st = settings.load()
    prs = bambu.printers()
    has = {"printer": prs, "ha": live.ha is not None and live.ha.state.get("status") == "connected", "orders": st.get("orders"),
           "reader": live.reader_state.get("kind") or [r for r in wireless_reader.entries() if r.get("kind") != "clock"], "control": st.get("lan_control"),
           "counting": st["count_installs"] is not None}
    return {"version": __version__, "since": since, "first_version": st["first_version"], "prev_version": st["prev_version"],
            "setup_done": bool(st["setup_done"]), "today": date.today(), "seen": st["news_seen"], "topics": st["news_topics"], "device_seen": got[:2000].split(","),
            "host": host.KIND, "models": [bambu.model_name(p.get("serial") or "") for p in prs], "facts": {k for k, v in has.items() if v}}


@router.get("/api/news")
def news_due(since: str = "", got: str = "", show: str = "", greeted: bool = False, page: str = "", only: str = ""):
    """The message to open after the start, if one is due. since: the version this device saw last, got: the ids it has
    shown (those that come once per device). greeted: it has just shown a greeting. show: one message by its id or "latest", whatever its conditions say.
    page: the version of the page that asks. One that is still open from before an update (up to 1.4.1 they do not say theirs) knows neither
    the new messages nor their texts: it gets nothing, and the version it saw last stays, so that everything comes once it is loaded anew. only: see news.pick."""
    c = {**_news_facts(since, got), "greeted": greeted}
    if not show and page != c["version"]:
        return {"more": False, "version": since, "early": False, "notes": "", "item": None}
    if not show:
        since = c["since"] = news.since(c, updater._ver)
    if show:
        item = news.find(show, c["version"], updater._ver)
        notes = updater.local_notes("") if show == "latest" or (item or {}).get("release") else ""
    elif only in news.ONLY:
        notes, item = "", news.pick(c, updater._ver, only=only)
    else:
        notes = updater.local_notes(since) if c["setup_done"] and since and not news.quiet(c["version"], since, updater._ver) else ""
        item = news.pick(c, updater._ver, notes)
    # what follows a greeting: the version's news, or nothing (a new installation has nothing to catch up on)
    more = bool(show or notes or (news.pick({**c, "greeted": True}, updater._ver) or {}).get("release")) if item and item.get("scene") else False
    out = news.shown(item, c, updater._ver) if item else None
    if out and item.get("year"):
        with db.session() as conn:
            out["year"] = {"year": item["year"], **stats.so_far(conn)}
    return {"more": more, "version": c["version"], "early": updater._prerelease(updater._ver(c["version"])), "notes": notes, "item": out}


@router.post("/api/news/seen")
def news_seen(payload: dict = Body()):
    """answer: true or false, for a message that can be refused. Without one it was not answered, and comes again."""
    if isinstance(payload.get("topics"), list):         # what's new was closed: from now on these are known, on every device
        c, new = _news_facts(), {t for t in payload["topics"] if isinstance(t, str)}
        had = news.known(c, updater._ver) | new
        settings.mark_topics([t for t in news.topics_of(c["version"], updater._ver) if t in had])
        return {"ok": True}
    ask = next((n.get("ask") for n in news.NEWS if n["id"] == payload.get("id")), None)
    if ask and not isinstance(payload.get("answer"), bool):
        return {"ok": True}
    if ask:
        settings.answer(ask, payload["answer"])
    settings.mark_news(str(payload.get("id") or ""), {n["id"] for n in news.NEWS})
    return {"ok": True}


@router.get("/api/system")
def system_info():
    """Raspberry Pi: system version, automatic security updates and live values (Options › Raspberry Pi)."""
    if host.KIND != "pi":
        return {"pi": False}
    return {"pi": True, "started": live.started, **host.os_info(), "stats": host.system_stats()}


@router.get("/api/update")
def update_status():
    return updater.status()


@router.post("/api/update")
def update_action(payload: dict = Body()):
    """Updates: {"action": "check"} | {"action": "install"} | {"action": "rollback", "version": "v1.10.1"}."""
    act = payload.get("action")
    restart = host.restart if host.can_restart() else None
    try:
        if act == "check":
            updater.check(force=True)
            return updater.status()
        if act == "install":
            return updater.start("latest", restart)
        if act == "rollback":
            return updater.start(str(payload.get("version") or ""), restart)
    except (ValueError, OSError) as e:
        raise logic.InventoryError(str(e))
    raise logic.InventoryError("Unknown action")


@router.get("/api/logs")
def api_logs(level: str = "", q: str = "", limit: int = 500):
    """Recent log lines for the viewer in Options › System, newest first (secrets redacted)."""
    return {"lines": logs.lines(level, q, max(1, min(limit, 2000)))}


def _diag() -> dict:
    """Facts for a bug report: version, platform, printer models, reader. No names, addresses, codes or tokens."""
    from .. import __version__
    try:
        models = [p.get("model") or "?" for p in bambu.printers()]
    except Exception:       # noqa: BLE001 - a broken printer config must not break the bug report
        models = []
    st = settings.load()
    return {"version": __version__, "platform": host.KIND, "os": f"{platform.system()} {platform.release()} ({platform.machine()})",
            "python": platform.python_version(), "printers": models, "reader": live.reader_state.get("kind") or "",
            "reader_status": live.reader_state.get("status") or "", "lang": st.get("lang") or "",
            "update_channel": st.get("update_channel"), "ha": bool(st.get("ha_on")), "mock": MOCK}


@router.get("/api/diag")
def api_diag():
    return _diag()


@router.get("/api/logs/download")
def api_logs_download():
    """The log file as plain text for support requests (secrets redacted), with the facts of _diag() on top."""
    from .. import __version__
    d = _diag()
    head = (f"# PixxelSpool {__version__} · {time.strftime('%Y-%m-%d %H:%M:%S')}\n"
            + "".join(f"# {k}: {', '.join(v) if isinstance(v, list) else v}\n" for k, v in d.items() if k != "version") + "\n")
    name = f"pixxelspool-log-{time.strftime('%Y%m%d-%H%M')}.txt"
    return PlainTextResponse(head + logs.export_text(), headers={"Content-Disposition": f'attachment; filename="{name}"'})


@router.get("/api/events/recent")
def recent():
    with db.session() as conn:
        return queries.recent_events(conn)


@router.post("/api/system")
def system_action(payload: dict = Body()):
    """Shut down or reboot the Pi, or only restart PixxelSpool (Linux only)."""
    action = payload.get("action")
    if action not in ("poweroff", "reboot", "restart"):
        raise logic.InventoryError("Unknown action")
    if action == "restart":
        # systemd (Pi) or the Windows app start PixxelSpool again
        if not host.can_restart():
            raise logic.InventoryError("Restart only works when PixxelSpool runs as a service")
        threading.Timer(1.0, host.restart).start()
        return {"ok": True}
    if host.KIND != "pi":
        raise logic.InventoryError("Only works on the Raspberry Pi")
    try:
        from .. import daily_backup
        daily_backup.run(settings.load()["backup_keep_days"])
    except Exception:
        pass
    subprocess.Popen(["systemctl", action])
    return {"ok": True}


@router.post("/api/usage")
def count_usage(payload: dict = Body()):
    """The browser reports each minute it is open and visible; after two hours it gets the donation note once."""
    return settings.count_use(payload.get("minutes", 1), payload.get("ready", False))


@router.get("/api/settings")
def get_settings():
    cfg = settings.load()
    return {**cfg, "slot_letters": settings.slot_letters(cfg)}


@router.put("/api/settings")
def put_settings(payload: dict = Body()):
    old = settings.load()
    # written by their own functions only, which check them (orderbook.record_order, save_part …)
    payload = {k: v for k, v in payload.items() if k not in ("orders", "parts", "suppliers", "claims", "credits_checked", "credits_used_before")}
    # bool(): settings.save stores bool(value), so 1 or "yes" switch it on as well
    if bool(payload.get("lan_control")) and not old.get("lan_control") and signin.password_needed() and not auth.enabled():
        raise signin.adv_pw_error()
    cur = settings.save(payload)
    if payload.get("kwh_price"):        # prints measured before it was entered
        from .. import energy
        with db.session() as conn:
            energy.fill(conn)
    if cur.get("lang") != old.get("lang"):
        virtualprinter.refresh()           # its name in the slicer follows the language
    if cur.get("lan_control") and not old.get("lan_control"):     # switched on again: try every printer once more
        for t in list(printers.values()):
            t.state.pop("locked", None)
    if cur.get("currency") != old.get("currency"):
        with db.session() as conn:
            brands.currency_changed(conn, old.get("currency"), cur.get("currency"))
            stats.fill_costs(conn)
    if cur.get("containers") != old.get("containers"):      # a removed can: its spools lie open again (a new can may get its number)
        ids = [c["id"] for c in cur.get("containers") or []]
        with db.session() as conn:
            conn.execute(f"UPDATE spools SET container = NULL WHERE container IS NOT NULL AND container NOT IN ({','.join('?' * len(ids))})", ids)
    freed = 0
    if bool(cur.get("ams_frees")) != bool(old.get("ams_frees")):
        with db.session(write=True) as conn:        # no spool takes a slot between looking for a free one and using it
            freed = shelves.ams_frees_switched(conn, bool(cur.get("ams_frees")))
    if any(cur.get(k) != old.get(k) for k in ("archive_gb", "archive_backup")):
        threading.Thread(target=archive.settle, daemon=True, name="print-archive").start()
    if cur.get("find_new") != old.get("find_new"):
        newdevices.tell()
    if cur.get("log_detail") != old.get("log_detail"):
        logs.set_detail(bool(cur.get("log_detail")))
        logging.getLogger("logs").info("Detailed log %s", "on" if cur.get("log_detail") else "off")
    if live.ha and any(cur.get(k) != old.get(k) for k in ("ha_on", "climate", "room", "plugs", "meters", "ams_meters", "kwh_entity", "ha_poll_seconds")):
        live.ha.reload()
    if live.reader and any(cur.get(k) != old.get(k) for k in ("reader", "pn532_bus", "pn532_addr", "pn532_port")):
        live.reader_state.update(status="starting", detail="Switching reader …")
        broadcast({"type": "reader", **live.reader_state})
        live.reader.reload()
    broadcast({"type": "changed"})
    return {**cur, "slot_letters": settings.slot_letters(cur), **({"slots_freed": freed} if freed else {})}


@router.post("/api/setup/done")
def setup_done():
    settings.fix_slot_letters()     # before setup_done: unsaved letters would fall back to the German ones after it
    cur = settings.save({"setup_done": True})
    signin.password_hint()
    broadcast({"type": "changed"})
    return cur
