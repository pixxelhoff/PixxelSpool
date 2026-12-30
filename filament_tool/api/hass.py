"""Home Assistant: state for its integration, meters, climate, buttons, pairing."""
from __future__ import annotations

import asyncio
import json
import logging
import re
import struct
import time
import zlib
from typing import Optional

from starlette.requests import Request
from starlette.responses import FileResponse, JSONResponse, Response

from .. import auth, bambu, camera, clocks, db, dye, habuttons, halink, insights, lengths, live, logic, notices, push, queries, settings, stats, taps, watcher
from ..live import broadcast, printers
from ..web import Body, Router
from . import access, machines, queue, signin, system

router = Router()

# ---------------------------------------------------------------- buttons at the printers (habuttons.py)

def _button_press(pid: str, b: dict) -> None:
    """A taught button was pressed: the build plate is empty, the next print of the queue starts."""
    who = bambu.name_of(pid)
    try:
        name = queue.start_next(pid)
    except logic.InventoryError as e:
        notices.add("print", f"button:{pid}:{int(time.time())}", "Button at {0}: {1}", [who, str(e)], "warn", "queue:")
        broadcast({"type": "queue"})
        broadcast({"type": "notices", **notices.unread()})
        return
    except Exception:
        logging.getLogger("habuttons").exception("start from a button")
        notices.add("print", f"button:{pid}:{int(time.time())}", "Button at {0}: {1}", [who, "The printer refused the command"], "warn", "queue:")
        broadcast({"type": "notices", **notices.unread()})
        return
    notices.add("print", f"button:{pid}:{int(time.time())}", "Started with the button on {1}: {0}", [name, who], "info", "queue:")
    broadcast({"type": "queue"})
    broadcast({"type": "notices", **notices.unread()})


habuttons.on_press = _button_press
habuttons.on_tap = taps.tapped


@router.get("/api/habuttons")
def habuttons_get():
    return habuttons.public()


@router.post("/api/habuttons/learn")
def habuttons_learn(payload: dict = Body()):
    pid = str(payload.get("printer") or "")
    if pid not in printers:
        raise logic.InventoryError("Printer is not connected")
    if not habuttons._endpoint():
        raise logic.InventoryError("Connect Home Assistant first")
    habuttons.learn(pid)
    return habuttons.public()


@router.post("/api/habuttons/stop")
def habuttons_stop():
    habuttons.stop_learning()
    return habuttons.public()


@router.delete("/api/habuttons/{pid}")
def habuttons_remove(pid: str):
    habuttons.remove(pid)
    return habuttons.public()


@router.post("/api/ha/sync")
def ha_sync():
    """Poll Home Assistant now instead of waiting for the next interval."""
    if live.ha is None:
        raise logic.InventoryError("Home Assistant is not active")
    before = live.ha.state.get("polled")
    live.ha.reload()
    end = time.time() + 15
    while time.time() < end and live.ha.state.get("polled") == before:
        time.sleep(0.2)
    return {k: v for k, v in live.ha.state.items() if k != "sensors"}


# ---------------------------------------------------------------- the Home Assistant integration (pixxelspool-hacs)

def _ha_spool(sp: Optional[dict], lang: str) -> Optional[dict]:
    """A spool as the integration shows it."""
    if not sp:
        return None
    color = (sp.get("name_de") if lang == "de" else sp.get("name_en")) or sp.get("color_name") or ""
    pct = sp.get("remain_pct")
    pct = pct if pct is None else round(pct, 1)
    full = float(sp.get("weight_g") or sp.get("net_g") or 0) or None
    if pct is not None:
        left = round(full * pct / 100) if full else None
    else:       # never opened: it is full, as in gramsLeft() of js/check3mf.js; opened and never weighed: nobody knows
        left = None if sp.get("opened_at") or sp.get("ams_slot") else round(full or 1000)
    return {"id": sp.get("id"), "name": " ".join(x for x in (sp.get("line"), color) if x), "line": sp.get("line"),
            "color_name": color, "hex": sp.get("hex"), "bambu_no": sp.get("bambu_no"), "remain_pct": pct,
            "remain_g": left, "slot": sp.get("slot_id"),
            "colors": _ha_colors(sp), "refill": bool(sp.get("is_refill"))}


def _ha_camera(pid: str) -> bool:
    """Does this printer's camera give pictures (Options › Printer)? Then Home Assistant gets it as an entity."""
    cfg = bambu.get(pid)
    return bool(cfg and cfg.get("on", True) and settings.load().get("camera", "off") != "off" and (camera.jpeg_camera(cfg) or camera.available()))


_dyed: dict = {}        # printer -> (picture and colors, the bytes)


def _ha_dyed(pid: str, pic) -> tuple:
    """(what tells the picture apart, its colors): the print in the colors it is really printed in, not those of its file."""
    cols = [c[:3] for c in machines.tint(pid)]
    try:
        at = int(pic.stat().st_mtime)
    except OSError:        # deleted just now
        at = 0
    return f"{pic.stem}-{at}" + (f"-{zlib.crc32(json.dumps(cols).encode()):08x}" if cols else ""), cols


def _ha_picture(pid: str):
    """The plate picture of the print that runs on this printer or ran last (a file), None without one."""
    t = printers.get(pid)
    if not t or bambu.calibrates(t.snapshot().get("print") or {}):
        return None
    jb = bambu.job(t.snapshot())
    return stats.thumb_file({"task": jb.get("task") or jb.get("name"), "file": jb.get("name")}, small=False) if jb.get("name") or jb.get("task") else None


@router.get("/api/ha/picture")
def ha_picture(printer: str = ""):
    p = _ha_picture(printer)
    if not p:
        return JSONResponse({"error": "No picture"}, status_code=404)
    key, cols = _ha_dyed(printer, p)
    if not cols:
        return FileResponse(p, media_type="image/png", headers={"Cache-Control": "no-store"})
    if _dyed.get(printer, ("",))[0] != key:
        try:
            _dyed[printer] = (key, dye.picture(p.read_bytes(), cols))
        except (ValueError, IndexError, zlib.error, struct.error):          # a kind of picture that cannot be dyed, or a damaged one: as it is
            _dyed[printer] = (key, p.read_bytes())
    return Response(_dyed[printer][1], media_type="image/png", headers={"Cache-Control": "no-store"})


def _ha_messages(card: dict) -> list:
    """What the printer says right now (why it paused), as its card shows it. text is None when Bambu Lab describes the code nowhere."""
    return [{"level": m.get("level") or "info", "text": m.get("text") or None}
            for m in card.get("messages") or [] if not m.get("quiet")][:3] if card.get("connected") else []


def _ha_units(trays: list) -> list:
    """Humidity of every AMS, up to where it is good for what is loaded, and the drying that runs. An AMS without a sensor is left out."""
    units: dict = {}
    for t in trays:
        if t.get("ams"):
            units.setdefault(str(t.get("name") or "").split(" · ")[0], []).append(t)
    first = lambda ts, k: next((t[k] for t in ts if t.get(k) is not None), None)
    top = int(settings.load().get("ams_hum_max") or 0)
    return [{"name": u, "humidity": round(hum) if hum is not None else None, "max": top or watcher.ams_hum_limit(ts), "drying": dry}
            for u, ts in units.items() for hum, dry in [(first(ts, "humidity"), first(ts, "drying"))] if hum is not None or dry]


def _ha_colors(sp: dict) -> Optional[list]:
    """The colors of a multi-color spool, None for one color."""
    try:
        cs = [c for c in json.loads(sp.get("colors") or "[]") if isinstance(c, str) and re.fullmatch(r"#[0-9A-Fa-f]{6}", c)]
    except (ValueError, TypeError):
        return None
    return cs if len(cs) > 1 else None


def _ha_print(e: dict) -> dict:
    """A print of the queue as the integration shows it. held: the colors still have to be assigned by hand, so the button
    "Start next print" can't start it."""
    cols = [str(f.get("color") or "")[:7] for f in e.get("filaments") or []]
    pl = queue.plate_of(e)
    return {"id": e["id"], "name": e["name"].removesuffix(".gcode.3mf") + pl if pl else e["name"], "plate": e.get("plate"), "grams": e.get("grams"), "minutes": e.get("minutes"),
            "colors": [c for c in cols if re.fullmatch(r"#[0-9A-Fa-f]{6}", c)], "held": bool(e.get("held"))}


def _ha_days(n: int = 7) -> list:
    """Filament, cost and electricity of the last n days, today last (the card "Usage")."""
    with db.session() as conn:
        got = {r[0]: r for r in conn.execute(
            "SELECT substr(ts, 1, 10), COUNT(*), SUM(grams), SUM(cost), SUM(kwh), SUM(power_cost) FROM prints "
            "WHERE ts >= date('now', 'localtime', ?) GROUP BY 1", (f"-{n - 1} days",))}
        days = [conn.execute("SELECT date('now', 'localtime', ?)", (f"-{i} days",)).fetchone()[0] for i in range(n - 1, -1, -1)]
    rnd = lambda v, k: round(v, k) if v is not None else None
    return [{"day": d, "prints": r[1] if r else 0, "grams": rnd(r[2] or 0, 1) if r else 0, "cost": rnd(r[3], 2) if r else None,
             "kwh": rnd(r[4], 3) if r else None, "power": rnd(r[5], 2) if r else None} for d in days for r in [got.get(d)]]


def _ha_storage(ov: dict, lang: str) -> tuple[list, list]:
    """Every spool that is not empty, in the order of the storage view, and the shelves it lies in (rows of slot codes,
    the free ones too): the entity "Spools in storage" and the dashboard card of the integration (idea and first version: mohoel)."""
    cfg = ov.get("settings") or {}
    names = {c["key"]: " · ".join(x for x in (c.get("name"), c.get("label")) if x) or c.get("code") for c in cfg.get("cabinets") or []}
    names.update({r["key"]: r.get("name") or r.get("code") for r in cfg.get("reserves") or []})
    spools, shelves, seen = [], {}, set()
    trays = {t["spool"]["id"]: t for t in ov.get("ams") or [] if t.get("spool")}
    printers = {p["id"]: p.get("name") for p in ov.get("printers") or []}

    def add(sp: dict, where: str, cab) -> None:
        if sp["id"] in seen:
            return
        seen.add(sp["id"])
        spools.append({**_ha_spool(sp, lang), "brand": sp.get("brand") or "Bambu Lab", "material": db.material(sp.get("line") or "") or None,
                       "cabinet": cab, "location": "ams" if sp.get("ams_slot") else where,
                       # where in the printer: "AMS 1 · Slot 2" or "External spool", as the entities of the printer name it
                       "tray": (trays.get(sp["id"]) or {}).get("name"), "printer": printers.get((trays.get(sp["id"]) or {}).get("printer"))})

    for s in ov.get("slots") or []:
        key, where = s.get("cabinet"), "storage" if s.get("kind") == "cabinet" else "overflow"
        name = names.get(key) or key
        shelf = shelves.setdefault((where, key), {"name": name, "reserve": where == "overflow", "rows": {}})
        shelf["rows"].setdefault(s.get("row"), []).append(s["id"])
        for sp in s.get("spools") or []:
            add(sp, where, name)
    for sp in ov.get("loose") or []:
        add(sp, "none", None)
    return spools, [{**x, "rows": list(x["rows"].values())} for x in shelves.values()]


@router.get("/api/ha/state")
def ha_state(request: Request):
    """Everything the Home Assistant integration shows, in one answer (it asks every 30 s and when something changed).
    Once a Home Assistant is paired, only with a key (or for a signed-in browser with an app password)."""
    from .. import __version__
    if halink.any_link() and not halink.authenticate(request.headers.get("authorization", "")) \
            and not (auth.enabled() and (access.sidebar_signed_in(request) or auth.signed_in(request.cookies))):
        return JSONResponse({"error": "Pair Home Assistant again: Options › Devices and connections › Home Assistant", "pair": True}, status_code=401)
    st, lang = settings.load(), settings.lang()
    ov = system.overview()
    stats = ov.get("stats") or {}
    q = queue.view()
    with db.session() as conn:
        shop = insights.shop_view(conn)
        # everything printed so far: grams, and metres as in the statistics
        printed = {"grams": round(conn.execute("SELECT TOTAL(grams) FROM prints").fetchone()[0]), "m": round(lengths.total(conn), 1)}
        gone = [r for r in queries.used_up(conn, 500) if (r.get("emptied_at") or r.get("updated_at") or "") >= time.strftime("%Y-%m-%d", time.localtime(time.time() - 86400))]
    nm = lambda p: " ".join(x for x in (p.get("line"), (p.get("name_de") if lang == "de" else p.get("name_en")) or p.get("color_name")) if x)
    col = lambda p: {"name": nm(p), "hex": p.get("hex"), "product": p.get("product_id") or p.get("id")}      # "low" lists spools, the others colors
    buy = [{**col(p), "why": "below_min"} for p in shop.get("below_min") or []] \
        + [{**col(p), "why": "low"} for p in shop.get("low") or []] \
        + [{**col(p), "why": "used_up"} for p in shop.get("used_up") or []] \
        + [{**col(p), "why": "ordered" if p.get("state") == "ordered" else "noted", "qty": p.get("qty")}
           for p in shop.get("noted") or []]       # on the shopping list by hand (Shop › Shopping list)
    cards = {c["id"]: c for c in machines.printer_status()["printers"]}
    jobs = {j.get("printer"): j for j in ov.get("jobs") or []}
    devices = []
    for qp in q["printers"]:
        pid, c = qp["id"], cards.get(qp["id"]) or {}
        trays = [t for t in ov.get("ams") or [] if t.get("printer") == pid]
        slots = [{"key": str(t.get("entity") or "").split(":", 1)[-1], "name": t.get("name"), "external": not t.get("ams"),
                  "type": t.get("type") if t.get("type") not in (None, "", "Empty") else None, "color": (t.get("color") or "")[:7] or None,
                  "active": bool(t.get("active")), "occupied": t.get("occupied") is True,      # a spool is in it, also without a known material
                  "spool": _ha_spool(t.get("spool"), lang)} for t in trays]
        cur = next((x for x in slots if x["active"]), None)
        nxt = next((e for e in q["entries"] if e["id"] == qp.get("next")), None)
        job, pic = jobs.get(pid) or {}, _ha_picture(pid)
        # a calibration is no print: when it is over the printer is just ready. As "finish" the integration (any version)
        # would tell automations that a print has finished
        cal, st_now = bool(c.get("calibration")), c.get("state") or ("offline" if not c.get("connected") else "idle")
        if cal and st_now in ("finish", "failed"):
            st_now = "idle"
        elif c.get("prepares"):     # before the first layer, as on its card
            st_now = "prepare"
        short = [{"slot": r["slot"], "need_g": r["need_g"], "have_g": r["have_g"], "spool": (_ha_spool(r.get("spool"), lang) or {}).get("name")}
                 for r in job.get("rows") or [] if r.get("state") == "short"] if job.get("active") else []
        devices.append({"id": pid, "name": qp["name"], "model": qp["model"], "connected": bool(c.get("connected")),
                         "state": st_now, "calibration": cal, "progress": c.get("progress"),
                         "remaining_min": c.get("remaining_min"), "job": (("" if st_now == "idle" else push._tr("Calibrating")) if cal else c.get("name")) or None, "layer": c.get("layer"), "layers": c.get("layers"),
                         "light": c.get("light"), "speed": (c.get("ctl") or {}).get("speed"), "locked": bool(c.get("locked")),
                         "plug": c.get("plug"), "current": cur, "slots": slots, "short": short,
                         "messages": _ha_messages(c), "units": _ha_units(trays) if c.get("connected") else [],
                         "camera": _ha_camera(pid), "picture": _ha_dyed(pid, pic)[0] if pic else None,      # picture: changes with the print
                         "ready": bool(nxt and qp["ready"]),
                         "next": _ha_print(nxt) if nxt else None})
    storage, shelves = _ha_storage(ov, lang)
    return {"version": __version__, "advanced": signin.adv_allowed(), "currency": st.get("currency") or "EUR",
            "off": st.get("ha_off") or [], "extra": st.get("ha_extra") or [], "storage": storage, "shelves": shelves,
            "emptied": [{"id": r["id"], "name": nm(r), "hex": r.get("hex")} for r in gone],     # spools used up in the last day
            "stock": {"spools": stats.get("spools"), "slots": stats.get("cabinet_slots"), "used": stats.get("cabinet_used"),
                      "free": max(0, (stats.get("cabinet_slots") or 0) - (stats.get("cabinet_used") or 0)),
                      "overflow": stats.get("overflow"), "in_ams": stats.get("in_ams"), "unscanned": stats.get("unscanned")},
            "today": {"grams": (ov.get("used_today") or {}).get("grams"), "cost": (ov.get("used_today") or {}).get("cost"),
                      "prints": ov.get("prints_today")},
            "printed": printed,
            "days": _ha_days(),
            "shopping": buy,
            "queue": [{**_ha_print(e), "printer": e.get("printer"), "printer_now": e.get("printer_now"), "ready": e.get("ready"), "start_at": e.get("start_at")} for e in q["entries"]],
            "printers": devices}


@router.get("/api/ha/meters")
def ha_meters():
    """Energy sensors from Home Assistant, for the electricity of a printer's prints (energy.py)."""
    return (live.ha.state.get("meters") if live.ha else None) or []


@router.get("/api/ha/tariffs")
def ha_tariffs():
    """Prices per kWh from Home Assistant, for a tariff that changes during the day (energy.py)."""
    return (live.ha.state.get("tariffs") if live.ha else None) or []


@router.get("/api/ha/switches")
def ha_switches():
    """Switches from Home Assistant (plugs first) for assigning a plug to a printer."""
    return (live.ha.state.get("switches") if live.ha else None) or []


@router.get("/api/ha/sensors")
def ha_sensors():
    """Temperature and humidity sensors from Home Assistant for assigning them to cabinets."""
    return (live.ha.state.get("sensors") if live.ha else None) or []


@router.get("/api/climate")
def climate(days: int = 7):
    from .. import homeassistant
    with db.session() as conn:
        series = homeassistant.history(conn, days)
        last = dict(conn.execute("SELECT cabinet, MAX(ts) FROM climate GROUP BY cabinet").fetchall())
    now = (live.ha.state.get("climate") if live.ha else None) or {}
    st = settings.load()
    out = []
    for c in st["cabinets"]:
        cfg = (st.get("climate") or {}).get(c["key"]) or {}
        if not (cfg.get("temp") or cfg.get("hum")) and c["key"] not in series:
            continue
        out.append({"key": c["key"], "name": c["name"], "max_hum": cfg.get("max_hum", 50),
                    "ok_hum": cfg.get("ok_hum", cfg.get("max_hum", 50) - 10),
                    "now": now.get(c["key"]), "series": series.get(c["key"], []), "last": last.get(c["key"])})
    return {"days": days, "cabinets": out, "room": clocks.room(live.ha.state.get("room") if live.ha else None)}


@router.get("/api/ha/region")
def ha_region():
    """Country, currency and units from Home Assistant, as a suggestion for Land und Einheiten."""
    from .. import homeassistant
    return homeassistant.region()


@router.get("/api/ha/config")
def ha_config_get():
    from .. import homeassistant
    return homeassistant.public_config()


@router.put("/api/ha/config")
async def ha_config_put(payload: dict = Body()):
    from .. import homeassistant
    try:
        res = await asyncio.to_thread(homeassistant.save_config, payload.get("url"), payload.get("token"))
    except ValueError as e:
        raise logic.InventoryError(str(e))
    broadcast({"type": "changed"})
    return res


@router.delete("/api/ha/config")
def ha_config_delete():
    """Home Assistant switched off with "Delete data": address, token and sensor assignments go, the switch stays off."""
    from .. import homeassistant
    homeassistant.delete_config()
    settings.save({"ha_on": False, "climate": {}})
    if live.ha:
        live.ha.reload()
    broadcast({"type": "changed"})
    return homeassistant.public_config()


@router.get("/api/ha/links")
def ha_links():
    """Home Assistant installations paired with the integration, and whether a pairing code is running."""
    return halink.listing()


@router.post("/api/ha/links/code")
def ha_links_code(payload: dict = Body({})):
    if payload.get("cancel"):
        halink.cancel_code()
        return halink.listing()
    return halink.new_code()


@router.delete("/api/ha/links/{lid}")
def ha_links_remove(lid: str):
    halink.remove(lid)
    return halink.listing()


@router.post(access.HA_PAIR)
def ha_pair(request: Request, payload: dict = Body()):
    """Called by the integration while it is set up, with the code from the options: gives its key."""
    try:
        return halink.pair(payload.get("code"), payload.get("name"), signin.client_key(request))
    except halink.PairError as e:
        return JSONResponse({"error": str(e)}, status_code=403)
