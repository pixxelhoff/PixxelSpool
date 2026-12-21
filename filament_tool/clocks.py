"""A pixel clock with AWTRIX NG (TC001, TC002) as the display of PixxelSpool, next to its own apps.

To PixxelSpool it is a wireless reader (wireless_reader.py) without a reader; clock_ng.py talks to it over its HTTP API.
What it shows:

- messages: a scanned spool with its slot, the weight on a PixxelScale, what to put back, an empty spool, a finished print,
  and the notices of PixxelSpool that are put there. Each has a time of its own, after that the next one comes
- in between, in turn with the apps of the clock: the print, the climate of the room, the notices put there

Its settings are in its entry ("clock", see DEFAULTS). Its climate view shows the room sensors of Home Assistant where there
are any, value by value (the heat of the clock warms its own sensor); its own sensor stands in for what is missing (climate),
and for the pages too when Home Assistant has none (room).
"""
from __future__ import annotations

import json
import logging
import math
import re
import threading
import time
from typing import Callable, Optional

from . import db, logic, scales, settings, wireless_reader

log = logging.getLogger("clock")
HOLDS = (0, 5, 10, 20, 30, 60, 300, -1)     # how long a message stays: 0 = not shown, -1 = until a button is pressed
TOPICS = ("attention", "air", "stock")      # notices of PixxelSpool (notices.py), shown once or in turn while unread
MOVABLE = TOPICS                            # each goes where it was put: with the messages or in between
PAGES = (0, 3, 5, 8, 10, 15, 20, 30, 60)    # seconds of an idle view per turn, 0 = not shown
MESSAGES = ("scan", "weight", "back", "empty", "done")
FIXED_IDLE = ("print", "climate")
DONE_SHOW = ("name", "project", "time", "grams", "cost", "printer")        # what a finished print can tell
SOUNDED = ("scan", "weight", "back", "empty", "done", "attention", "air", "stock")      # messages that can have a sound
LIGHTS_TEST_S = 10
FILL_S = 120            # so long a finished print waits for its grams and cost from the statistics
DEFAULTS = {"of": None,         # whose scans and weights: None = all, else ids of readers and scales ("usb": the one on a cable)
            "printer": "",      # "" = the one that is done next
            "scan": 10, "weight": 10, "back": 20, "empty": 20, "done": 60,
            "print": 8, "climate": 5,
            "attention": 60, "air": 20, "stock": 20,
            "where": {"attention": "msg", "air": "msg", "stock": "msg"},
            "done_show": ["name", "time", "grams"],     # after "done", one after the other (DONE_SHOW)
            "mute": [],         # messages without a sound (SOUNDED), with "sound" on
            "air_from": None,   # moisture: from which places (air_sources), None = all
            "air_name": True,   # moisture: the name of the place in front of the value
            "eta": False,       # the print: when it is done (clock time) instead of the time left
            "lights": True,     # three dots on the right: printing, needs you, too humid
            "sound": False,
            "temp_off": -6.0,   # its sensor sits next to the warm display
            "temp_auto": False}     # temp_off learnt from a room sensor of Home Assistant (_learn)
FIRST_S = 5             # a spool on a scale: that long its slot, then the weight
QUEUE = 16              # messages waiting at most (the test of every view fits)
NEWS_G = 15             # this much heavier or lighter on the scale: somebody does something there
ROOM_S = 180            # its climate values count this long
DEMO_S = 4              # each view of the test
OZ = 28.349523125

# words on 32 x 8 pixels: short, capitals
WORDS = {"new": {"de": "NEU", "en": "NEW", "es": "NUEVA", "fr": "NEUF", "nl": "NIEUW"},
         "unknown": {"de": "UNBEKANNT", "en": "UNKNOWN", "es": "DESCONOCIDA", "fr": "INCONNUE", "nl": "ONBEKEND"},
         "empty": {"de": "LEER", "en": "EMPTY", "es": "VACIA", "fr": "VIDE", "nl": "LEEG"},
         "done": {"de": "FERTIG", "en": "DONE", "es": "LISTO", "fr": "FINI", "nl": "KLAAR"},
         "error": {"de": "FEHLER", "en": "ERROR", "es": "ERROR", "fr": "ERREUR", "nl": "FOUT"},
         "stop": {"de": "STOPP", "en": "STOP", "es": "PARADO", "fr": "STOP", "nl": "STOP"},
         "pause": {"de": "PAUSE", "en": "PAUSE", "es": "PAUSA", "fr": "PAUSE", "nl": "PAUZE"},
         "known": {"de": "BEKANNT", "en": "KNOWN", "es": "CONOCIDA", "fr": "CONNUE", "nl": "BEKEND"},
         "short": {"de": "ZU WENIG", "en": "TOO LITTLE", "es": "FALTA", "fr": "MANQUE", "nl": "TE WEINIG"},
         "tight": {"de": "KNAPP", "en": "TIGHT", "es": "JUSTO", "fr": "JUSTE", "nl": "KRAP"},
         "plate": {"de": "PLATTE LEEREN", "en": "CLEAR PLATE", "es": "VACIAR PLACA", "fr": "VIDER PLATEAU", "nl": "PLAAT LEEG"},
         "dry": {"de": "TROCKEN", "en": "DRY", "es": "SECO", "fr": "SEC", "nl": "DROOG"},
         "silica": {"de": "TROCKENMITTEL", "en": "DESICCANT", "es": "DESECANTE", "fr": "DESSICCANT", "nl": "DROOGMIDDEL"},
         "air": {"de": "FENSTER AUF", "en": "OPEN WINDOW", "es": "VENTILAR", "fr": "AERER", "nl": "LUCHTEN"},
         "clogged": {"de": "Düse verstopft", "en": "Nozzle clogged", "es": "Boquilla obstruida", "fr": "Buse bouchée", "nl": "Nozzle verstopt"},
         "gifts": {"de": "Geschenke", "en": "Gifts", "es": "Regalos", "fr": "Cadeaux", "nl": "Cadeaus"},
         "buy": {"de": "NACHKAUFEN", "en": "BUY", "es": "COMPRAR", "fr": "ACHETER", "nl": "KOPEN"},
}
BUSY = {"prepare", "running", "pause", "slicing", "init"}

_lock = threading.RLock()
_st: dict = {}          # clock id -> {"rev", "id", "msgs", "told", "temp", "hum", "at"} (not saved)
_scale: dict = {}       # scale id -> {"on", "g", "news": when somebody last did something there}
_jobs: dict = {}        # printer id -> state seen last
_print: dict = {}       # what runs: printer id -> {"pct", "left", "min", "c"}
_ha_seen: dict = {}     # the room from Home Assistant the clocks were told last
_notes: dict = {}       # topic -> [(place, view)] of its unread notices, newest first (TOPICS, also for the lights)
_notes_at = 0.0
_event = 0              # events read up to here
get_printers: Callable[[], dict] = lambda: {}           # set by api/readers.py


def word(key: str) -> str:
    return WORDS[key].get(settings.lang(), WORDS[key]["en"])


def _clocks() -> list:
    return [r for r in wireless_reader.entries() if r.get("kind") == "clock" and r.get("via")]


def config(r: dict) -> dict:
    out = {**DEFAULTS, **{k: v for k, v in (r.get("clock") or {}).items() if k in DEFAULTS}}
    show = out.get("done_show")
    out["done_show"] = [k for k in DONE_SHOW if k in show] if isinstance(show, list) else list(DEFAULTS["done_show"])
    out["mute"] = [k for k in SOUNDED if k in (out.get("mute") if isinstance(out.get("mute"), list) else [])]
    if not (out.get("air_from") is None or isinstance(out.get("air_from"), list)):
        out["air_from"] = None
    where = out.get("where") if isinstance(out.get("where"), dict) else {}
    out["where"] = {k: where[k] if where.get(k) in ("msg", "idle") else DEFAULTS["where"][k] for k in MOVABLE}
    return out


def _idle(cfg: dict) -> list:
    """The views in turn, in their order: the print and the climate always, the notices when put there."""
    return [k for k in FIXED_IDLE + MOVABLE if cfg[k] and (k in FIXED_IDLE or cfg["where"][k] == "idle")]


def _state(rid: str) -> dict:
    # not from 0: after a restart the clock must not take a new message for the one it has put away
    return _st.setdefault(rid, {"rev": int(time.time()) % 1_000_000_000, "id": int(time.time()) % 1_000_000_000, "msgs": []})


# ---------------------------------------------------------------- what a spool looks like on it

def _hex(*values) -> list:
    """Colors as the clock reads them ("RRGGBB"), the first value that has some."""
    for v in values:
        if isinstance(v, str) and v.startswith("["):
            try:
                v = json.loads(v)
            except ValueError:
                continue
        out = [m.group(1).upper() for x in (v if isinstance(v, (list, tuple)) else [v]) if (m := re.match(r"#?([0-9A-Fa-f]{6})", str(x or "")))]
        if out:
            return out[:8]
    return []


def place(sp: dict) -> str:
    """Where the spool belongs or is, short: "A3", "AMS 1-2", "EXT"."""
    slot = str(sp.get("ams_slot") or "")
    if not slot:
        return str(sp.get("slot_id") or "")
    m = re.match(r"AMS (\d+) · Slot (\d+)", slot)
    return f"AMS {m[1]}-{m[2]}" if m else "EXT" if slot.startswith("External") else slot.replace("AMS HT ", "HT ")


def _scan_view(res: dict) -> dict:
    kind, sp, tag = res.get("kind"), res.get("spool") or {}, res.get("tag") or {}
    product = res.get("product") or {}
    if kind == "test":
        return {"k": "done", "t": "OK"}
    c = _hex(sp.get("colors"), sp.get("hex"), product.get("colors"), product.get("hex"), tag.get("color_rgba"))
    if kind in ("new", "duplicate"):
        return {"k": "new", "c": c, "t": word("new"), "t2": str((res.get("proposal") or {}).get("slot_id") or "")}
    if not sp:
        return {"k": "unknown", "c": c, "t": word("unknown")}
    n = {"n": _plain(sp["line"], 30)} if sp.get("line") else {}       # its line, below on a wide clock (clock_wide.py)
    if sp.get("status") == "empty":
        return {"k": "empty", "c": c, "t": word("empty"), **n}
    at = place(sp)
    return {"k": "back" if kind == "misplaced" else "spool", "c": c, "t": at, **n} if at else {"k": "done", "c": c, "t": word("known"), **n}


# ---------------------------------------------------------------- messages: the first one is on the display

def _push(r: dict, what: str, view: dict, hold: Optional[float] = None, spool: Optional[int] = None, live: bool = False, key: str = "",
          at: Optional[int] = None, src: str = "", fill: Optional[dict] = None) -> None:
    """A message for this clock. live: at once, before the ones that wait (a scan), src: from this reader;
    at: its place in the line instead."""
    cfg = config(r)
    hold = cfg[what] if hold is None else hold
    if not hold:
        return
    if what in cfg["mute"]:
        view = {**view, "q": 1}         # quiet: this one without its sound
    with _lock:
        st = _state(r["id"])
        st["id"] += 1
        msg = {"id": st["id"], "what": what, "view": view, "hold": hold, "until": None, "spool": spool, "live": live, "key": key, "src": src,
               "fill": fill}
        # the last scan counts; one spool asks once for the same
        rest = [m for m in st["msgs"] if not (live and m["live"]) and (spool is None or m["spool"] != spool or m["what"] != what)]
        rest.insert(0 if live else len(rest) if at is None else at, msg)
        for m in rest[1:]:
            m["until"] = None       # pushed aside: its time starts over
        st["msgs"] = rest[:QUEUE]
        _changed(st)


def _changed(st: dict) -> None:
    """The time of the first message runs from now on, and the clock gets the news."""
    if st["msgs"] and st["msgs"][0]["until"] is None:
        m = st["msgs"][0]
        m["until"] = math.inf if m["hold"] < 0 else time.monotonic() + m["hold"]
    st["rev"] += 1


def _drop(rid: str, gone: Callable[[dict], bool]) -> None:
    with _lock:
        st = _state(rid)
        left = [m for m in st["msgs"] if not gone(m)]
        if len(left) != len(st["msgs"]):
            st["msgs"] = left
            _changed(st)


def held(rid: str, msg_id) -> float:
    """How long this message stays (seconds, -1: until a button is pressed), 0 when it is gone."""
    with _lock:
        return next((m["hold"] for m in _state(rid)["msgs"] if m["id"] == msg_id), 0)


def put_away(rid: str, msg_id) -> None:
    """The middle button of the clock: this message is done."""
    _drop(rid, lambda m: m["id"] == msg_id)


def _watches(r: dict, source: str) -> bool:
    of = config(r)["of"]
    return of is None or source in of


def _spool_view(sid: Optional[int]) -> Optional[dict]:
    if not sid:
        return None
    try:
        with db.session() as conn:
            return _scan_view({"kind": "known", "spool": logic.get_spool(conn, sid)})
    except logic.InventoryError:
        return None


def scanned(source: str, res: Optional[dict]) -> None:
    """A spool on this reader ("usb" or the id of a wireless one); res: the result the pages get too, None: not readable."""
    try:
        clocks = [r for r in _clocks() if _watches(r, source)]
        if not clocks:
            return
        view = _scan_view(res) if res else {"k": "error", "t": word("error")}
        sid = ((res or {}).get("spool") or {}).get("id")
        src = wireless_reader.entry(source)
        weighs = bool(src and src.get("kind") == "scale" and scales.ready(src))
        for r in clocks:
            hold = config(r)["scan"]
            if weighs and hold and config(r)["weight"]:         # its weight comes next, the slot once more when it is taken off
                hold = FIRST_S if hold < 0 else min(hold, FIRST_S)
            if sid:         # it is in somebody's hand: no need to ask for it any longer
                _drop(r["id"], lambda m: m["spool"] == sid and m["what"] == "back")
            _push(r, "scan", view, hold, sid, live=True, src=source)
    except Exception:       # a display must never stop a scan
        log.exception("scan not shown")


def weighed(scale: dict, p: dict) -> dict:
    """A hello of a PixxelScale. Returns what its answer holds besides the usual ("fast": report every second)."""
    try:
        return _weighed(scale, p)
    except Exception:
        log.exception("weight not shown")
        return {}


def _weighed(scale: dict, p: dict) -> dict:
    clocks = [r for r in _clocks() if config(r)["weight"] and _watches(r, scale["id"])]
    if not clocks:
        return {}
    st, key, g, now = _scale.setdefault(scale["id"], {}), f"w:{scale['id']}", p.get("grams"), time.monotonic()
    if p.get("on") is not True or not scales.valid(g) or not scales.ready(scale):
        if st.pop("on", False):
            view = None if scale.get("at") else _spool_view((scale.get("on") or {}).get("spool"))
            for r in clocks:
                _drop(r["id"], lambda m: m["key"] == key)
                if view and view["k"] == "spool":        # taken off: where does it go now?
                    _push(r, "scan", view, spool=scale["on"]["spool"], live=True)
        return {}
    if st.get("on") and scale.get("at") and scales.printing(scale["at"]["printer"]):
        st["g"] = g                                      # it gets lighter by itself
    elif not st.get("on") or abs(g - st["g"]) >= NEWS_G:
        st.update(on=True, g=g, news=now)
    about, step = scales.about(scale), scales.step_g(scale)
    net, tare = about.get("net_g"), about.get("tare_g")
    rest = int(round(g))
    if tare is not None:
        rest = max(0, step * round((g - tare) / step))
        if abs(g - tare - st.get("rest", -1e9)) < step * 0.8:       # on the edge between two steps it would jump to and fro
            rest = st["rest"]
        st["rest"] = rest
    oz = settings.load().get("weight_unit") == "oz"
    view = {"k": "weight", "c": _hex((about.get("color") or {}).get("colors"), about.get("hex")), "g": round(rest / OZ) if oz else rest,
            "t": "oz" if oz else "g", "st": p.get("steady") is True, **({"n": _plain(about["spool_name"], 30)} if about.get("spool_name") else {}), **({"p": round(min(100, rest * 100 / net), 1)} if net and tare is not None else {})}
    for r in clocks:
        cst = _state(r["id"])
        with _lock:
            m = next((m for m in cst["msgs"] if m["key"] == key), None)
            told = cst.setdefault("told", {})
            if m:
                if m["until"] not in (None, math.inf) and told.get(key) != st["news"]:
                    m["until"] = now + m["hold"]
                if m["view"] != view:
                    m["view"] = view
                    cst["rev"] += 1
            elif told.get(key) != st["news"]:            # once for each time somebody does something there
                first = cst["msgs"][0] if cst["msgs"] else None
                own = bool(first and first["live"] and first["src"] == scale["id"])     # the slot of the spool on it comes first
                if not own:         # a spool taken off before, or one nobody knows, is over; a slot from another reader comes again
                    _drop(r["id"], lambda m: m["live"] and (not m["src"] or m["view"]["k"] in ("unknown", "error", "done")))
                _push(r, "weight", view, key=key, at=1 if own else 0)
            told[key] = st["news"]
    return {"fast": scales.WATCH_S} if now - st["news"] < 60 else {}


# ---------------------------------------------------------------- printers, events, the time running out

def _left(minutes: float) -> str:
    m = int(minutes or 0)
    return f"{m // 60:02d}:{m % 60:02d}" if m < 6000 else f"{m // 60}h"       # hh:mm


def _look_printers(clocks: list) -> bool:
    news = False
    for pid, t in list(get_printers().items()):
        st = t.state
        job = st.get("job") or {}
        now = job.get("state") if st.get("status") == "connected" else None
        if not now:
            continue
        before, _jobs[pid] = _jobs.get(pid), now
        c, run = [], None
        if now in BUSY:
            trays = st.get("trays") or []
            c = _hex(next((x.get("color") for x in trays if x.get("active") and x.get("color")), None))
        if now in BUSY and now != "pause":      # a paused print makes no progress: its message says so once, then the clock is free
            run = {"pct": int(job.get("progress") or 0), "left": _left(job.get("remaining_min")), "min": job.get("remaining_min") or 0, "c": c}
        if run != _print.get(pid):
            _print[pid] = run
            news = True
        if before in BUSY and now != before:
            for r in clocks:
                if config(r)["printer"] not in ("", pid):
                    continue
                _drop(r["id"], lambda m: m["key"] == f"p:{pid}")
                if now == "finish":
                    from . import bambu, jobnames
                    given = jobnames.get(job.get("name") or "")      # the name and project given to this file before
                    info = {"name": given.get("name") or job.get("name") or "", "project": given.get("project") or "",
                            "min": getattr(t, "total_min", None), "printer": bambu.name_of(pid)}
                    show = config(r)["done_show"]
                    _push(r, "done", {"k": "done", "c": c, "t": "", "more": _done_more(show, info, c)}, key=f"p:{pid}",     # the tick says it
                          fill={"pid": pid, "info": info, "at": time.monotonic()} if {"grams", "cost"} & set(show) else None)
                elif now == "failed":
                    _push(r, "done", {"k": "error", "c": c, "t": word("stop")}, key=f"p:{pid}")
                elif now == "pause":
                    _push(r, "done", {"k": "warn", "c": c, "t": word("pause")}, key=f"p:{pid}")
    for pid in [p for p in _print if p not in get_printers()]:
        news = bool(_print.pop(pid)) or news
    return news


def _done_more(show: list, info: dict, c: list) -> list:
    """What a finished print tells after "done", in this order: its name, how long it took, filament, cost, printer."""
    s = settings.load()
    out = []
    for k in show:
        if k == "name" and info.get("name"):
            out.append({"k": "note", "t": _plain(re.sub(r"(\.gcode)?(\.3mf)?$", "", str(info["name"]), flags=re.I), 40)})
        elif k == "project" and info.get("project"):
            out.append({"k": "project", "t": _plain(info["project"], 40)})
        elif k == "time" and isinstance(info.get("min"), (int, float)) and info["min"] > 0:
            out.append({"k": "time", "t": _left(info["min"])})
        elif k == "grams" and isinstance(info.get("grams"), (int, float)) and info["grams"] > 0:
            g = info["grams"]
            out.append({"k": "spool", "c": c, "t": f"{g / 28.3495:.1f}oz" if s.get("weight_unit") == "oz" else str(round(g)), "g": round(g)})
        elif k == "cost" and isinstance(info.get("cost"), (int, float)) and info["cost"] > 0:
            from .insights import money_txt
            out.append({"k": "note", "t": money_txt(info["cost"], s)})
        elif k == "printer" and info.get("printer"):
            out.append({"k": "printer", "t": _plain(info["printer"], 20)})
    return out


def _fill_done(clocks: list) -> None:
    """A finished print on a clock gets its grams and cost as soon as the statistics have it."""
    now = time.monotonic()
    for r in clocks:
        with _lock:
            waiting = [m for m in _state(r["id"])["msgs"] if m.get("fill")]
        for m in waiting:
            f = m["fill"]
            with db.session() as conn:
                row = conn.execute("SELECT name, project, grams, cost, minutes FROM prints WHERE printer = ? AND ts >= datetime('now', 'localtime', '-10 minutes') "
                                   "ORDER BY id DESC LIMIT 1", (f["info"]["printer"],)).fetchone()
            if not row and now - f["at"] < FILL_S:
                continue
            with _lock:
                if row:
                    info = {**f["info"], "grams": row["grams"], "cost": row["cost"], "min": f["info"].get("min") or row["minutes"],
                            "project": f["info"].get("project") or row["project"] or ""}
                    m["view"] = {**m["view"], "more": _done_more(config(r)["done_show"], info, m["view"].get("c") or [])}
                m["fill"] = None
                _state(r["id"])["rev"] += 1


def _look_events(clocks: list) -> None:
    """Spools that left the AMS or were marked as empty (the history has them, whoever did it)."""
    global _event
    with db.session() as conn:
        rows = conn.execute("SELECT id, action, spool_id, detail FROM events WHERE id > ? ORDER BY id", (_event,)).fetchall()
        if not rows:
            return
        _event = rows[-1]["id"]
        for e in rows[-50:]:
            what = "empty" if e["action"] == "empty" else "back" if e["action"] == "from_ams" and e["detail"] == "to put back" else ""
            if not what or not e["spool_id"]:
                continue
            try:
                sp = logic.get_spool(conn, e["spool_id"])
            except logic.InventoryError:
                continue
            c = _hex(sp.get("colors"), sp.get("hex"))
            if what == "back" and (sp.get("ams_slot") or not sp.get("slot_id")):
                continue
            view = {"k": "empty", "c": c, "t": word("empty")} if what == "empty" else {"k": "back", "c": c, "t": sp["slot_id"]}
            for r in clocks:
                _push(r, what, view, spool=sp["id"])


# ---------------------------------------------------------------- notices of PixxelSpool (bell): printer, air, stock

GROUPS = {"attention": ("printer:hms:", "job:job:", "print:queue:"),
          "air": ("climate:hum:", "climate:amshum:", "dry:dryerdone:", "care:desiccant:", "room:room:"),
          "stock": ("stock:low:", "minstock:mingrp:")}
NOTES_S = 5             # how often the unread notices are looked at
NOTES_DAYS = 2          # older unread ones are not shown in turn any more


def air_sources() -> list:
    """Where moisture notices come from, [key, name, group]: each cabinet with a humidity sensor, the AMS of each printer,
    the dryer, the desiccant, airing the room."""
    from . import bambu
    st = settings.load()
    cl = st.get("climate") or {}
    out = [[f"cab:{c['key']}", str(c.get("name") or c["key"]), "cab"] for c in st.get("cabinets") or [] if (cl.get(c["key"]) or {}).get("hum")]
    out += [[f"ams:{p['id']}", str(p.get("name") or ""), "ams"] for p in bambu.printers()]
    return out + [["dryer", "", "dryer"], ["desiccant", "", "desiccant"], ["room", "", "room"]]


def _air_sample() -> str:
    """The name of a place for the test: the first cabinet with a sensor, else the AMS."""
    cab = next((n for k, n, g in air_sources() if g == "cab"), "")
    return _plain(cab, 20) if cab else "AMS"


def _air_src(kind: str, key: str) -> str:
    """The place of a moisture notice (air_sources), "" for other notices."""
    part = key.split(":")
    if kind == "climate" and part[0] == "hum" and len(part) > 1:
        return f"cab:{part[1]}"
    if kind == "climate" and part[0] == "amshum" and len(part) > 1:
        return f"ams:{part[1]}"
    return {"dry": "dryer", "care": "desiccant", "room": "room"}.get(kind, "")


def _wants(cfg: dict, src: str) -> bool:
    return not src or cfg.get("air_from") is None or src in cfg["air_from"]


def _named(cfg: dict, v: dict) -> dict:
    """Without the name of the place when the clock should show only the value."""
    return v if cfg.get("air_name", True) or "bare" not in v else {**v, "t": v["bare"]}


def _topic(kind: str, key: str) -> str:
    full = f"{kind}:{key}"
    return next((t for t, pre in GROUPS.items() if full.startswith(pre)), "")


def _spool_colors(link: str) -> list:
    m = re.match(r"spool:(\d+)$", link or "")
    if not m:
        return []
    try:
        with db.session() as conn:
            sp = logic.get_spool(conn, int(m[1]))
    except Exception:
        return []
    return _hex(sp.get("colors"), sp.get("hex"))


def _plain(text: str, most: int = 60) -> str:
    """Text the clocks can draw: letters without accents (but ä ö ü), no sentence after the first."""
    import unicodedata
    t = re.split(r"(?<=[.!?])\s", str(text or "").strip())[0].rstrip(".")
    t = t.replace("ß", "ss")
    t = "".join(c if c.lower() in "äöü" else unicodedata.normalize("NFKD", c).encode("ascii", "ignore").decode() for c in t)
    t = re.sub(r"[^A-Za-z0-9ÄÖÜäöü .,:%+!?°-]", " ", t)
    return re.sub(r"\s+", " ", t).strip()[:most]


def _note_view(kind: str, key: str, args: list, level: str, link: str) -> Optional[dict]:
    """A notice as a view of the clock: a symbol (or the spool in its color) and a short word."""
    num = lambda v: str(round(v)) if isinstance(v, (int, float)) else str(v or "")
    if kind == "printer":
        # what is wrong in words, running through (the code stays in the bell: nobody reads "0300" on a clock)
        text = _plain(args[1]) if len(args) > 1 and args[1] else ""
        return {"k": "error" if level == "bad" else "warn", "t": text or word("error")}
    if kind == "job":
        return {"k": "spool", "c": _spool_colors(link) or ["FF8C00"], "t": word("short" if key.endswith(":short") else "tight")}
    if kind == "print":
        return {"k": "warn", "t": word("plate")}
    if key.startswith("hum:"):          # "bare": the value alone (air_name off)
        val = f"{num(args[1] if len(args) > 1 else '')}%"
        return {"k": "drop", "t": f"{_plain(str(args[0]), 20)} {val}" if args and args[0] else val, "bare": val}
    if key.startswith("amshum:"):
        val = f"{num(args[0] if args else '')}%"
        return {"k": "drop", "t": f"{_plain(str(args[3]), 20) if len(args) > 3 and args[3] else 'AMS'} {val}", "bare": val}
    if kind == "dry":
        return {"k": "dried", "c": _spool_colors(link), "t": word("dry")}
    if kind == "care":
        return {"k": "drop", "t": word("silica")}
    if kind == "stock":
        pct = args[1] if len(args) > 1 and isinstance(args[1], (int, float)) else None
        return {"k": "spool", "c": _spool_colors(link) or ["FF8C00"], "t": f"{num(pct)}%" if pct is not None else word("buy"), **({"p": pct} if pct is not None else {})}
    if kind == "minstock":
        return {"k": "warn", "t": word("buy")}
    if kind == "room":
        return {"k": "warn", "t": word("air")}
    return None


def noticed(kind: str, key: str, title: str, args: list, level: str, link: str) -> None:
    """A new notice in the bell (notices.add): once on the clocks that have its topic with the messages."""
    topic = _topic(kind, key)
    clocks = _clocks() if topic else []
    view = _note_view(kind, key, args or [], level, link) if clocks else None
    if not view:
        return
    src = _air_src(kind, key) if topic == "air" else ""
    for r in clocks:
        cfg = config(r)
        if cfg["where"][topic] == "msg" and cfg[topic] and _wants(cfg, src):
            _push(r, topic, _named(cfg, view), key=f"n:{key}")
    global _notes_at
    _notes_at = 0       # in turn and the lights: at once


def _look_notes() -> bool:
    """The newest unread notice of each topic (in turn while unread, and the lights). True when that changed."""
    global _notes_at
    if time.monotonic() - _notes_at < NOTES_S:
        return False
    _notes_at = time.monotonic()
    found = {}
    with db.session() as conn:
        rows = conn.execute("SELECT kind, key, args, level, link FROM notices WHERE read = 0 AND hidden = 0 "
                            "AND ts >= datetime('now', 'localtime', ?) ORDER BY id DESC LIMIT 300", (f"-{NOTES_DAYS} days",)).fetchall()
    for row in rows:
        t = _topic(row["kind"], row["key"])
        src = _air_src(row["kind"], row["key"]) if t == "air" else ""
        if t in TOPICS and len(found.get(t, [])) < 20 and src not in [s for s, _ in found.get(t, [])]:
            try:
                args = json.loads(row["args"] or "[]")
            except ValueError:
                args = []
            v = _note_view(row["kind"], row["key"], args, row["level"], row["link"])
            if v:
                found.setdefault(t, []).append((src, v))
    if found == _notes:
        return False
    _notes.clear()
    _notes.update(found)
    return True


def tick() -> None:
    clocks = _clocks()
    if not clocks:
        _print.clear()
        _jobs.clear()
        return
    news = _look_printers(clocks)
    news = _look_notes() or news
    ha = _ha_room()
    if {k: round(v, 1) for k, v in ha.items()} != _ha_seen:
        _ha_seen.clear()
        _ha_seen.update({k: round(v, 1) for k, v in ha.items()})
        news = True
    for r in clocks:        # the test of the status lights is over; its own warmth learnt from Home Assistant
        _learn(r, ha)
        st = _state(r["id"])
        if st.get("lights_test") and time.time() >= st["lights_test"]:
            st["lights_test"] = 0
            st["rev"] += 1
    if news:
        for r in clocks:
            _state(r["id"])["rev"] += 1
    _look_events(clocks)
    _fill_done(clocks)
    now = time.monotonic()
    for r in clocks:
        _drop(r["id"], lambda m: m["until"] is not None and m["until"] <= now)


def _run() -> None:
    global _event
    while True:
        try:
            with db.session() as conn:      # what happened before is no news
                _event = conn.execute("SELECT COALESCE(MAX(id), 0) FROM events").fetchone()[0]
            break
        except Exception:
            time.sleep(5)
    idle = 0
    while True:
        time.sleep(1 if not idle else 5)
        try:
            idle = not _clocks()
            if idle:        # a clock paired later starts with what happens from then on
                with db.session() as conn:
                    _event = conn.execute("SELECT COALESCE(MAX(id), 0) FROM events").fetchone()[0]
            tick()
        except Exception:
            log.exception("clock")
            time.sleep(10)


def start() -> None:
    threading.Thread(target=_run, daemon=True, name="clocks").start()


# ---------------------------------------------------------------- the answer for the clock

def rev(rid: str) -> int:
    return _state(rid)["rev"]


def _running(r: dict) -> Optional[dict]:
    want = config(r)["printer"]
    runs = [v for k, v in list(_print.items()) if v and want in ("", k)]
    return min(runs, key=lambda v: (v["min"] or 1e9, -v["pct"])) if runs else None


def answer(r: dict) -> dict:
    """Everything the clock needs, always complete: it may have missed the answers before."""
    cfg, st = config(r), _state(r["id"])
    with _lock:
        number, m = st["rev"], st["msgs"][0] if st["msgs"] else None
        show = {"id": m["id"], **m["view"]} if m else None
    run = _running(r)
    notes = {}      # the newest unread notice of each topic, from the places this clock wants
    for t, cands in list(_notes.items()):
        v = next((v for src, v in cands if _wants(cfg, src)), None)
        if v:
            notes[t] = _named(cfg, v)
    return {"rev": number,
            "print": {"pct": run["pct"], "left": _left_of(cfg, run), "at": _at(cfg, run), "c": run["c"]} if run else None, "show": show,
            "room": _ha_room(), "notes": {k: notes[k] for k in TOPICS if k in _idle(cfg) and k in notes},
            "lights": [True] * 3 if time.time() < st.get("lights_test", 0) else [bool(run), "attention" in notes, "air" in notes] if cfg["lights"] else []}


def _at(cfg: dict, run: dict) -> bool:
    """Is the time of the print when it is done (clock time) and not the time left?"""
    return bool(cfg["eta"] and run.get("min"))


def _left_of(cfg: dict, run: dict) -> str:
    """Time left, or when it is done ("14:35"; with 12 hours "2:35")."""
    if not cfg["eta"] or not run.get("min"):
        return run["left"]
    t = time.localtime(time.time() + float(run["min"]) * 60)
    fmt = str(settings.load().get("time_fmt") or "auto")
    h12 = settings.lang() == "en" if fmt == "auto" else fmt == "12"
    return f"{(t.tm_hour % 12) or 12}:{t.tm_min:02d}" if h12 else f"{t.tm_hour}:{t.tm_min:02d}"


def heard(r: dict, p: dict) -> None:
    """What its sensor measures (clock_ng.py reads it from the clock)."""
    st = _state(r["id"])
    num = lambda v, lo, hi: float(v) if isinstance(v, (int, float)) and not isinstance(v, bool) and lo <= v <= hi else None
    st.update(temp=num(p.get("temp"), -40, 85), hum=num(p.get("hum"), 0, 100), at=time.time())


# ---------------------------------------------------------------- its sensor as the climate of the room

def _corrected(r: dict) -> dict:
    """What it measures, without its own warmth: the same water in cooler air is more humidity in percent (Magnus formula)."""
    st = _state(r["id"])
    temp, hum = st.get("temp"), st.get("hum")
    if time.time() - st.get("at", 0) > ROOM_S:
        return {}
    out, real = {}, None
    if temp is not None:
        real = temp + config(r)["temp_off"]
        out["temp"] = round(real, 1)
    if hum is not None:
        full = lambda t: math.exp(17.62 * t / (243.12 + t))
        out["hum"] = round(min(100.0, hum * full(temp) / full(real)) if real is not None else hum, 1)
    return out


LEARN_S = 600           # how often a clock learns its own warmth from the room sensor of Home Assistant


def _learn(r: dict, ha: dict) -> None:
    """With a room sensor in Home Assistant the clock learns its own warmth by itself, in small steps (not in its first
    minutes, while it warms up): should Home Assistant be gone, its own value fits."""
    st, now = _state(r["id"]), time.time()
    if "temp" not in ha or st.get("temp") is None or now - st.get("at", 0) > ROOM_S:
        return
    if now < st.setdefault("learn_at", now + LEARN_S):
        return
    st["learn_at"] = now + LEARN_S
    cfg = config(r)
    want = round(ha["temp"] - st["temp"], 1)
    if abs(want - cfg["temp_off"]) < 0.3 or not -20 <= want <= 5:
        return
    wireless_reader.keep(r, clock={**cfg, "temp_off": round(cfg["temp_off"] + (want - cfg["temp_off"]) / 2, 1), "temp_auto": True})


def _ha_room() -> dict:
    """Temperature and humidity from the room sensors picked in the options of Home Assistant, if there are any."""
    from . import live
    ha = getattr(live, "ha", None)
    have = (ha.state.get("room") if ha else None) or {}
    return {k: round(float(have[k]), 1) for k in ("temp", "hum")
            if isinstance(have.get(k), (int, float)) and not isinstance(have.get(k), bool)}


def climate(r: dict) -> dict:
    """What its climate view shows: Home Assistant first, value by value, what is missing there from its own sensor.
    "from": where each value comes from ("ha" or "clock")."""
    ha, own = _ha_room(), _corrected(r)
    if "hum" in own and "hum" not in ha and "temp" in ha and _state(r["id"]).get("temp") is not None:
        full = lambda t: math.exp(17.62 * t / (243.12 + t))     # its humidity, for the temperature of the room
        t = _state(r["id"])["temp"]
        own["hum"] = round(min(100.0, _state(r["id"])["hum"] * full(t) / full(ha["temp"])), 1)
    out = {**own, **ha}
    if out:
        out["from"] = {k: "ha" if k in ha else "clock" for k in ("temp", "hum") if k in out}
    return out


def room(have: Optional[dict]) -> dict:
    """The climate of the room for the pages: the sensors of Home Assistant, and what is missing there from a clock."""
    have = dict(have or {})
    if "temp" in have and "hum" in have:
        return have
    for r in _clocks():
        mine = _corrected(r)
        if mine:
            # temperature and humidity only together from one place, unless Home Assistant has one of them
            limits = settings.load().get("room") or {}
            return {**mine, **have, "co2_max": limits.get("co2_max", 1000), "pm25_max": limits.get("pm25_max", 25)}
    return have


# ---------------------------------------------------------------- for the pages

def about(r: dict) -> dict:
    """What the list of readers knows about a clock."""
    with _lock:
        msgs = _state(r["id"])["msgs"]
        now = msgs[0]["view"]["k"] if msgs else None
    return {"clock": config(r), "room": climate(r), "own": _corrected(r), "shows": now, "air_sources": air_sources(),
            "wide": bool(r.get("wide"))}          # 52 x 16 (TC002), as clock_ng.py found out


def change(rid: str, patch: dict) -> None:
    """Settings from the options; what does not fit raises ValueError. "thermometer": what one next to it shows (°C)."""
    r = wireless_reader.entry(rid)
    if r is None or r.get("kind") != "clock":
        raise KeyError(rid)
    cfg, new = config(r), {}
    for k, v in patch.items():
        where = {**cfg["where"], **(patch.get("where") if isinstance(patch.get("where"), dict) else {})}
        if type(v) is int and (k in MESSAGES and v in HOLDS or k in FIXED_IDLE and v in PAGES
                               or k in MOVABLE and v in (HOLDS if where.get(k) == "msg" else PAGES)):
            new[k] = v
        elif k == "where" and isinstance(v, dict) and all(x in MOVABLE and y in ("msg", "idle") for x, y in v.items()):
            new[k] = {**cfg["where"], **v}
        elif k == "done_show" and isinstance(v, list) and all(x in DONE_SHOW for x in v):
            new[k] = [x for x in DONE_SHOW if x in v]
        elif k == "mute" and isinstance(v, list) and all(x in SOUNDED for x in v):
            new[k] = [x for x in SOUNDED if x in v]
        elif k == "air_from" and (v is None or isinstance(v, list) and all(isinstance(x, str) and len(x) < 60 for x in v)):
            new[k] = v
        elif k in ("sound", "eta", "lights", "air_name") and isinstance(v, bool):
            new[k] = v
        elif k == "of" and (v is None or isinstance(v, list) and all(isinstance(x, str) for x in v)):
            known = {"usb"} | {x["id"] for x in wireless_reader.entries() if x.get("kind") != "clock"}
            new[k] = None if v is None else [x for x in v if x in known]
        elif k == "printer" and isinstance(v, str) and (not v or v in get_printers()):
            new[k] = v
        elif k == "thermometer" and isinstance(v, (int, float)) and not isinstance(v, bool) and -20 <= v <= 60:
            temp = _state(rid).get("temp")
            if temp is None or time.time() - _state(rid).get("at", 0) > ROOM_S:
                raise ValueError("The clock does not measure anything right now")
            if abs(v - temp) > 20:
                raise ValueError("This temperature is too far from what the clock measures")
            new["temp_off"] = round(float(v) - temp, 1)
            new["temp_auto"] = False
        else:
            raise ValueError("Unknown setting")
    for k in MOVABLE:       # moved: a time that fits where it is now
        where = new.get("where", cfg["where"])[k]
        v = new.get(k, cfg[k])
        if v not in (HOLDS if where == "msg" else PAGES):
            new[k] = min((x for x in (HOLDS if where == "msg" else PAGES) if x > 0), key=lambda x: abs(x - abs(v)) if v != -1 else -x)
    wireless_reader.keep(r, clock={**cfg, **new})
    st = _state(rid)
    with _lock:
        for k in MESSAGES + MOVABLE:
            if new.get(k) == 0 or k in MOVABLE and config(wireless_reader.entry(rid))["where"][k] == "idle":
                _drop(rid, lambda m, k=k: m["what"] == k)
        st["rev"] += 1
    wireless_reader.changed()


def _first_printer() -> str:
    from . import bambu
    pid = next(iter(get_printers()), "")
    return bambu.name_of(pid) if pid else "X1C"


def _sample() -> dict:
    """Spools of the stock for the test: they look like what will be shown later."""
    with db.session() as conn:
        rows = [dict(x) for x in conn.execute(logic.SPOOL_SELECT + " WHERE s.status != 'empty' AND s.slot_id IS NOT NULL ORDER BY s.in_cabinet DESC, s.id DESC LIMIT 2")]
    one = rows[0] if rows else {"hex": "#F55A74", "slot_id": "A3"}
    two = rows[1] if len(rows) > 1 else {"hex": "#0086D6", "slot_id": "B2"}
    return {"one": one, "two": two}


def test(rid: str, what: str = "") -> int:
    """Show every view that is switched on once, one after the other (or only this one). Returns how long that takes."""
    r = wireless_reader.entry(rid)
    if r is None or r.get("kind") != "clock":
        raise KeyError(rid)
    if not wireless_reader.online(rid):
        raise ValueError("The clock is not reachable right now")
    if what == "lights":            # the three status lights for 10 s
        with _lock:
            st = _state(rid)
            st["lights_test"] = time.time() + LIGHTS_TEST_S
            st["rev"] += 1
        return LIGHTS_TEST_S
    cfg, s = config(r), _sample()
    c1, c2 = (_hex(x.get("colors"), x.get("hex")) or ["FFFFFF"] for x in (s["one"], s["two"]))
    run = _running(r) or {"pct": 42, "left": _left(83), "min": 83, "c": c1}
    oz = settings.load().get("weight_unit") == "oz"
    n1, n2 = ({"n": _plain(x["line"], 30)} if x.get("line") else {} for x in (s["one"], s["two"]))
    views = [("scan", {"k": "spool", "c": c1, "t": str(s["one"]["slot_id"]), **n1}),
             ("scan", {"k": "new", "c": c2, "t": word("new"), "t2": str(s["two"]["slot_id"])}),
             ("scan", {"k": "unknown", "t": word("unknown")}),
             ("weight", {"k": "weight", "c": c1, "g": 26 if oz else 742, "t": "oz" if oz else "g", "p": 74.2, "st": True, **n1}),
             ("back", {"k": "back", "c": c2, "t": str(s["two"]["slot_id"]), **n2}),
             ("empty", {"k": "empty", "c": c1, "t": word("empty"), **n1}),
             ("done", {"k": "done", "c": c1, "t": "", "more": _done_more(cfg["done_show"], {
                 "name": "Benchy", "project": word("gifts"), "min": 134, "grams": 34, "cost": 1.23, "printer": _first_printer()}, c1)}),
             ("attention", {"k": "error", "t": _plain(word("clogged"))}), ("air", _named(cfg, {"k": "drop", "t": f"{_air_sample()} 62%", "bare": "62%"})),
             ("stock", {"k": "spool", "c": c2, "t": "8%", "p": 8, **n2}),
             ("print", {"k": "print", "p": run["pct"], "t": _left_of(cfg, run), "t2": "at" if _at(cfg, run) else "", "c": run["c"]}),
             ("climate", {"k": "climate"}), ("climate", {"k": "climate", "part": "hum"})]
    views = [(k, v) for k, v in views if (k == what if what else cfg[k])]
    if what and not views:
        raise ValueError("Unknown view")
    sec = lambda v: 4 if v["k"] == "climate" else 8 if v["k"] == "print" else 5 if v["k"] == "new" else DEMO_S + 5 * len(v.get("more") or [])       # several pictures in one
    with _lock:
        _drop(rid, lambda m: m["what"] == "test")
        for i, (k, v) in enumerate(views):
            _push(r, "test", {**v, "q": 1} if k in cfg["mute"] else v, hold=sec(v), at=i)
    return sum(sec(v) for _, v in views)


wireless_reader.clock_about = about
