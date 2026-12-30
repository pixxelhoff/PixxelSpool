"""App settings in data/settings.json, shared by all devices (browser-only preferences live in localStorage)."""
from __future__ import annotations

import copy
import functools
import json
import logging
import marshal
import math
import os
import re
import sqlite3
import threading
import time
from datetime import date
from typing import Optional

from . import __version__, db, jsonfile

PATH = db.DATA_DIR / "settings.json"
# the settings as they were when somebody went back to an earlier version; with the backups, so a reset removes them too
NEWER = db.DATA_DIR / "backups" / "settings-newer.json"


# what the Home Assistant integration (pixxelspool-hacs) can offer; Options › Home Assistant switches each on or off
HA_ENTITIES = ("queue", "spools", "storage", "free_slots", "shopping", "used_today", "cost_today", "filament_printed",
               "status", "progress", "time_left", "next_print", "current_spool", "ams_slots", "external_spools", "ready",
               "not_enough_filament", "start_next", "light", "camera", "print_picture",
               "pause_resume", "stop", "home", "bed", "speed",
               "event_print_started", "event_print_paused", "event_print_resumed", "event_print_finished", "event_print_failed",
               "event_queue_ready", "event_not_enough_filament",
               "event_spool_low", "event_spool_empty", "event_below_min")
# off until someone switches them on ("ha_extra"), also on installations from before they existed: a full storage
# easily makes a hundred sensors
HA_EXTRA = ("each_spool",)


DEFAULTS = {
    "cabinets": db.DEFAULT_CABINETS,
    # #174/beta.18: reserves, each on its own: [{"key", "code", "name", "areas", "dry", "cab"}]; "cab" = key of the storage
    # it belongs to (a spare compartment in that cabinet), "" = a place of its own (e.g. a box in the basement)
    "reserves": [],
    # letters in slot codes: {"res": reserve prefix, "back": back row, "front": front row}; fixed when the storage is
    # first saved (printed labels carry them). None: German (Ü/H/V) once set up, else by the chosen language
    "slot_letters": None,
    "app_version": "",        # the version that ran on this data last
    "prev_version": "",       # the version before the last update
    "first_version": "",      # the version this installation was set up with ("" = before 1.4.0-beta.1, not remembered then)
    "news_seen": [],          # messages after the start that were shown once for the installation (news.py)
    "news_topics": None,      # topics of what's new that were shown, by their titles (news.py). None: not remembered yet
    "nopw_hint": {"n": 0, "at": 0},     # the bell note "no app password": how often shown (twice at most) and when last
    "low_remain_pct": 5,
    "tight_pct": 15,          # print check: "tight" when less than the need plus this many percent is left
    "ams_hum_max": 0,         # AMS humidity limit in % (0 = by the loaded material)
    "ams_hum_on": True,       # notice when an AMS is above that limit
    "reader_low_pct": 20,     # wireless reader: notice (and "Today") at or below this battery level (0 = no notice)
    "min_notice": True,       # notice when a color falls below its minimum stock
    "weigh_learn": True,      # prints are counted off with what was learned from weighing (learning.py, stats.yield_of)
    "plan_ask": True,         # planning a print asks whether the build plate is empty ("Don't show again": only when something was printed since)
    "plate_ok": {},           # printer -> what it had printed last when the user said its build plate is empty (planned.mark)
    "ask_empty": True,        # "Mark as empty" for one spool asks first ("Don't ask again" switches it off)
    "room_notice": True,      # #175: notice when CO₂ or fine dust in the room stay above their limit
    "return_min": 0,          # remind after this many minutes that a spool taken out of the AMS is not back yet (0 = off)
    "min_stock_all": 0,       # minimum spools for every color you own (0 = off); min_stock per color wins
    "backup_keep_days": 30,
    "ha_poll_seconds": 30,
    "dry_weeks_dry": 4,       # PETG/TPU/ABS … (dry zone): suggest drying after x weeks opened
    "dry_weeks_other": 12,    # PLA
    "dry_on": True,           # False: no drying hints at all (notices, spool details, storage view)
    "empty_spools": 0,        # empty Bambu spools available for refills
    "reader": "auto",         # auto | usb | pn532
    "find_new": True,         # new readers, scales and pixel clocks show up by themselves (newdevices.py)
    "pn532_bus": 1,
    "pn532_addr": 0x24,
    "scan_pause_ms": 500,     # the reader rests this long after a scan (no double read, no error beep)
    "log_detail": False,      # detailed log (DEBUG) for troubleshooting
    "log_rows": 5,            # entries in the history card of the storage view
    "pn532_port": "",         # serial port of a USB PN532 ("" = find it), e.g. COM3 or /dev/ttyUSB0
    "setup_done": False,      # setup wizard finished
    "lang": "",               # UI language: de | en | es ("" = not chosen yet: follow the browser, fall back to English)
    "ha_on": True,            # Home Assistant on/off, credentials are kept
    "climate": {},            # per cabinet: {"temp": entity_id, "hum": entity_id, "max_hum": 50}
    "ha_off": ["external_spools"],   # entities the Home Assistant integration leaves out (keys of HA_ENTITIES)
    "ha_extra": [],           # entities that are off unless switched on here (keys of HA_EXTRA)
    "plugs": {},              # a plug of Home Assistant per printer: {printer id: "switch.…"}
    "meters": {},             # its energy sensor per printer, for the electricity of the prints: {printer id: "sensor.…"}
    "ams_desiccant": {},      # remind to change the desiccant in an AMS: {"printer id:unit": {"weeks": 4, "at": "2026-12-29" (last changed)}}
    "ams_meters": {},         # the one of an AMS with a power supply of its own, for drying (amsdry.py): {"printer id:unit": "sensor.…"}
    "kwh_price": 0,           # price of a kWh in the currency (0 = not entered: only kWh are shown)
    "kwh_entity": "",         # or a price that changes, from Home Assistant ("sensor.…"): kwh_price counts while it does not answer
    "price_hour": None,       # what others pay per print hour, on top of filament and electricity (prices.py). None: not used yet
    "room": {},               # #175: room air sensors {"temp", "hum", "co2", "pm25", "air": entity_id, "co2_max": 1000, "pm25_max": 25}
    "camera": "off",          # camera in the printer card: off | eco (1 fps) | smooth (5 fps) | max (all frames)
    "update_check": True,
    "count_installs": None,   # count this installation (installs.py). None: nobody has been told yet, so it is not counted
    "counted": "",            # the versions it was counted with (installs.py)
    "show_discontinued": False,   # catalog: also show colours Bambu Lab no longer sells
    "hms_quiet": False,       # #110: also show printer codes without a text that are only "common"/"info"
    "fit_warn": True,
    "queue_hide": False,      # print queue hidden while the advanced control is off (it shows again with it)
    "show_reach": True,       # beta.19: "Lasts about …" for a color from the recent usage (spool card, shopping list)
    "color_order": "hue",     # colors within a line on the levels: "hue" (light to dark, around the wheel) or "number" (Bambu no.)
    "ams_frees": False,       # spools in the AMS give their storage slot free; back out of the AMS they get a slot proposed
    "containers": [],         # cans, boxes, vacuum bags: see clean_containers()
    "space_warn": True,       # beta.18: after an order, say when the storage has too few free slots for the new colors
    "invoice_auto": False,    # shop invoices: apply without asking when everything on it fits
    "budget": 0,              # monthly budget for orders and purchases (0 = none): a bar under Orders, a notice near it
    "invoice_remind": True,   # a week after an order without its shop invoice: a reminder in the bell
    # #172: Bambu Lab volume discount while a sale runs: steps (from n spools pct %), counted per line or over all lines, lines without discount
    "bulk": {"on": False, "per": "all", "tiers": [{"n": 4, "pct": 25}, {"n": 6, "pct": 35}, {"n": 10, "pct": 43}, {"n": 14, "pct": 47}], "skip": [], "add": []},
    # #173: which hints the "Today" bar shows ({hint id: on/off}; missing = its default)
    "today": {},         # which hints the "Today" box shows (hint id -> on/off)
    "ams_view": "printer",    # AMS in the printer card ("printer") or in its own card ("card")
    "show_ext": True,
    "lan_control": False,     # advanced control of printers in LAN-only mode with developer mode (re-read AMS slots …)         # external spool holders in the printer card (a spool assigned there shows anyway)
    "job_done_h": 12,         # printer card: hide a finished/cancelled print after this many hours (0 = until the next print)
    "archive": True,          # keep the print files of prints, to print them again or download them (archive.py)
    "archive_gb": 5,          # room for them; the files printed longest ago go first
    "archive_backup": False,  # Home Assistant app: the print files also go into Home Assistant's backups
    "update_channel": "off",  # "off" = stable only, "beta" = also beta and rc, "alpha" = also alpha
    "pre_auto": False,        # the channel was set once automatically because a pre-release is installed
    "auto_security": True,    # Pi: install security releases by itself (daily check, rollback if it does not start)
    "spool_g_default": 250,   # empty Bambu spool weight for weighing; other brands set their own
    "currency": "€",
    "date_fmt": "auto",       # auto (by language) | dmy. | dmy/ | dmy- | mdy/ | ymd-
    "time_fmt": "auto",       # auto (by language) | 24 | 12
    "country": "",            # ISO code of the country ("" = not chosen yet); suggests the values below, each can be changed
    "store": "eu",            # Bambu Lab store for shop links: us ca eu uk au jp kr asia mx
    "weight_unit": "g",       # g (g/kg) | oz (oz/lb); only shown and typed in like that, stored in grams
    "temp_unit": "c",         # c | f; stored in °C
    "decimal": "auto",        # auto (by language) | , | .
    "paper": "a4",            # paper of the label sheets: a4 | letter
    "theme": "",              # look on every device: system | light | dark ("" = not chosen yet: each device keeps its own)
    "accent": "",             # accent color "#rrggbb" ("" = not chosen yet)
    "shop_list": [],          # colors put on the shopping list by hand (refills: so many of them as refills, the others with a spool): [{"id": product id, "since": "YYYY-MM-DD HH:MM:SS", "qty": n, "state": "cart"|"ordered"|"soldout", "refill": true}]
    "parts": [],              # spare parts and accessories in stock (spareparts.save_part): qty, minimum, mounted on a printer
    "claims": [],             # complaints about orders (claims.save_claim): reason, ticket, status
    "suppliers": None,        # shops bought from (suppliers.save_supplier); None = not set up yet: made from the shops typed so far
    "orders": [],             # #64: shop orders: date, items with prices, shipping, credits used / earned
    "credits": 0,             # #64: Bambu Lab credits you have (100 credits = 1 €)
    "credits_used_before": 0, # credits redeemed in orders that are not recorded here
    "credits_checked": "",    # when the credits were last compared with Bambu Lab's page (YYYYMMDDHHMMSS)
    "parcels": [],            # #71: parcels of an order: [{"id", "order", "carrier", "tracking", "date"}]; shop_list entries point to one
    "used_up_hidden": {},     # "used up" colors removed from the shopping list: {"product id": time of the last empty spool}
    "min_stock": {},          # minimum number of spools per color: {"product id": n}; below it the color goes on the shopping list
    "shop_prices": "",        # date of the Bambu shop prices filled in as standard prices ("" = not yet)
    "donate_use_min": 0,      # minutes the app was open and visible (counted until the donation note was shown)
    "donate_done": False,     # donation note shown (keys renamed in 1.1.0-beta.2, so it comes once more)
}
DONATE_AFTER_MIN = 120        # the donation note appears once after two hours of use
_lock = threading.RLock()      # held while settings are read, changed and written again (see changes())
_log = logging.getLogger("settings")


def changes(fn):
    """For functions that read the settings, change them and save them: one after another, so that two devices saving at
    the same moment don't undo each other (an order just recorded was gone). With a database connection the write lock
    of the database comes first, always in this order: nobody waits for the other."""
    @functools.wraps(fn)
    def run(*a, **kw):
        conn = a[0] if a and isinstance(a[0], sqlite3.Connection) else None
        if conn is not None and not conn.in_transaction:
            conn.execute("BEGIN IMMEDIATE")
        with _lock:
            return fn(*a, **kw)
    return run


GONE = ("tips_seen", "new_models_seen")      # keys of older versions, no longer used


def _store(cur: dict, keep: bool = True) -> None:
    """Write the settings in one step: a power cut while saving must never leave half a file (the storages, orders and
    credits live here), and another thread never reads one. keep: keys in the file this version does not know stay, a
    newer version wrote them."""
    if keep:
        cur = {**cur, **{k: v for k, v in _as_dict(PATH).items() if k not in DEFAULTS and k not in cur and k not in GONE}}
    global _ready
    jsonfile.save(PATH, cur, indent=2, sync=True)
    _ready, _LET_CACHE[0] = (None, b"", {}), None       # not left to the date of the file: two changes can share one


def _as_dict(path) -> dict:
    """A settings file as it is, {} when it can't be read."""
    return jsonfile.load(path)


def keep_for_newer() -> None:
    """Going back to an earlier version: up to 1.3 it drops every setting it does not know (spare parts, complaints,
    budget …) with its first start. A copy waits for the next update, see take_back()."""
    try:
        with _lock:
            NEWER.parent.mkdir(parents=True, exist_ok=True)
            with open(os.open(str(NEWER), os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "wb") as f:
                f.write(PATH.read_bytes())
    except OSError as e:
        _log.warning("Settings not kept for the next update: %s", e)


def take_back() -> None:
    """The first start after keep_for_newer(): what the earlier version dropped comes back. Only keys that are missing
    now, what it changed meanwhile stays (app_version: versions before 1.2 do not write it, and it was not this one that
    ran last). Has to run before anything is stored, which would fill in the defaults."""
    if not NEWER.exists():
        return
    try:
        with _lock:
            cur = _read()
            gone = {k: v for k, v in _as_dict(NEWER).items() if k not in cur and k != "app_version"}
            if gone:
                _store({**cur, **gone})
                _log.info("Settings back after going back to an earlier version: %s", ", ".join(sorted(gone)))
            NEWER.unlink()
    except OSError as e:
        _log.warning("Settings of the newer version not taken back: %s", e)


def _read() -> dict:
    """The stored settings. A damaged file (older versions could leave one after a power cut) is replaced by the newest
    copy kept with the backups, instead of starting with an empty storage."""
    for n in range(20):
        try:
            text = PATH.read_text(encoding="utf-8")
            break
        except FileNotFoundError:
            return {}
        except UnicodeDecodeError:
            text = ""
            break
        except PermissionError:         # Windows: the file is being replaced, or a virus scanner holds it for a moment.
            if n == 19:                 # Never go on as if there were no settings: the next save would write them empty
                raise
            time.sleep(0.02)
    try:
        data = json.loads(text)
        if isinstance(data, dict):
            return data
    except ValueError:
        pass
    for p in sorted((db.DATA_DIR / "backups").glob("inventory-*-settings.json"), key=lambda p: p.stat().st_mtime, reverse=True):
        try:
            data = json.loads(p.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            continue
        if isinstance(data, dict) and data:
            _log.warning("settings.json is damaged, using the copy from %s", p.name)
            try:
                os.replace(PATH, PATH.with_name("settings.damaged.json"))
                _store(data)
            except OSError as e:
                _log.warning("settings.json not repaired: %s", e)
            return data
    _log.warning("settings.json is damaged and there is no copy of it")
    return {}


def _bad(what: str) -> ValueError:
    """Only for the log: the page shows "The settings in the backup are damaged"."""
    return ValueError(what)


def _clean_shop_list(raw: list) -> list:
    """The shopping list as PixxelSpool writes it: from the page as well as from a backup."""
    clean, seen = [], set()
    for e in raw:
        try:
            pid, since = int(e["id"]), str(e.get("since") or "")[:19]
        except (TypeError, ValueError, KeyError):
            continue
        try:
            qty = max(1, min(99, int(e.get("qty") or 1)))
        except (TypeError, ValueError):
            qty = 1
        # state: "" = noted, "cart" = in the shop cart, "ordered" = on the way; refill = buy as refill
        state = e.get("state") if e.get("state") in ("cart", "ordered", "soldout") else ("cart" if e.get("cart") is True else "")
        # #69: a color can be on the list once not ordered yet and once per order
        key = (pid, str(e.get("order") or "")[:20] if state == "ordered" else None)
        if key not in seen and re.fullmatch(r"\d{4}-\d\d-\d\d \d\d:\d\d:\d\d", since):
            seen.add(key)
            # #64: price per spool from a recorded order (shipping and credits included) and the order's id
            try:
                price = round(float(e["price"]), 2) if e.get("price") is not None and 0 <= float(e["price"]) <= 10 ** 7 else None
            except (TypeError, ValueError):
                price = None
            order = str(e.get("order") or "")[:20]
            parcel = str(e.get("parcel") or "")[:20] if state == "ordered" else ""    # #71: shipped in this parcel
            # the color split over several parcels: how many of its spools are in which parcel
            split = {}
            if state == "ordered" and isinstance(e.get("parcels"), dict):
                for k, v in list(e["parcels"].items())[:20]:
                    try:
                        if 1 <= int(v) <= 999:
                            split[str(k)[:20]] = int(v)
                    except (TypeError, ValueError):
                        pass
            clean.append({"id": pid, "since": since, "qty": qty, **({"state": state} if state else {}), **({"parcel": parcel} if parcel and not split else {}),
                          **({"parcels": split} if split else {}),
                          # spools of it that came in without a parcel
                          **({"came": {k: min(99, v) for k, v in e["came"].items() if k in split and isinstance(v, int) and v > 0}} if split and isinstance(e.get("came"), dict) else {}),
                          **({"loose": min(99, e["loose"])} if split and isinstance(e.get("loose"), int) and e["loose"] > 0 else {}),
                          **({"refill": True} if e.get("refill") is True else {"refills": e["refills"]} if isinstance(e.get("refills"), int) and 0 < e["refills"] < qty else {}),
                          **({"price": price} if price is not None else {}), **({"order": order} if order else {})})
    return clean[:300]


def _number(v, whole: bool = False, lo: float = -1e10, hi: float = 1e10):
    """v when it is a usable number, else None. An order in rupiah or dong comes to tens of millions (most)."""
    if not isinstance(v, (int, float)) or isinstance(v, bool) or not lo <= v <= hi:
        return None
    return int(v) if whole else v


def _clean_order(o: dict) -> dict:
    """Numbers stay numbers (the page shows and adds them), lists stay lists of entries; the rest stays as written."""
    o = dict(o)
    for k in ("total", "shipping", "subtotal", "goods", "gift", "credits_used", "credits_taken", "credits_earned", "credits_added", "redeemed_cut"):
        if o.get(k) is not None and _number(o[k]) is None or k in o and o[k] is None and k not in ("goods", "gift", "subtotal"):
            o.pop(k)
    for k in ("items", "goods_lines"):
        if k not in o:
            continue
        rows = []
        for it in o[k] if isinstance(o[k], list) else []:
            if not isinstance(it, dict) or not re.fullmatch(r"[\w-]{0,40}", str(it.get("id", ""))):
                continue
            it = {**it, "qty": _number(it.get("qty"), True, 1, 9999) or 1}
            for n in ("total", "price", "paid", "unit"):
                if it.get(n) is not None and _number(it[n]) is None:
                    it[n] = None
            rows.append(it)
        o[k] = rows
    for k in ("invoice", "parcel", "exchange"):
        if k in o and not isinstance(o[k], dict):
            o.pop(k)
    if "parcels" in o:
        ok = [p for p in o["parcels"] if isinstance(p, dict) and re.fullmatch(r"[\w-]{1,20}", str(p.get("id") or ""))] if isinstance(o["parcels"], list) else []
        o["parcels"] = [{**p, "goods": [{"i": _number(g.get("i"), True, 0, 9999), "name": str(g.get("name") or "")[:80], "qty": _number(g.get("qty"), True, 1, 9999) or 1}
                                        for g in (p.get("goods") if isinstance(p.get("goods"), list) else []) if isinstance(g, dict)]} for p in ok[:50]]
    return o


def _clean_backup_lists(data: dict) -> None:
    """Orders, shopping list, parts, complaints and suppliers of a backup: what the page could not work with, or what
    would end up in it as more than text (a prepared file), is left out."""
    text = lambda v: isinstance(v, str) and bool(v)
    if "shop_list" in data:
        data["shop_list"] = _clean_shop_list(data["shop_list"])
    if "orders" in data:
        data["orders"] = [_clean_order(o) for o in data["orders"] if text(o.get("id"))]
        for o in data["orders"]:
            for k in ("date", "credits_due", "arrived"):
                if o.get(k) is not None and not re.fullmatch(r"\d{4}-\d\d-\d\d.*", str(o[k])):
                    o[k] = "2020-01-01" if k == "date" else None
    if "parcels" in data:
        data["parcels"] = [p for p in data["parcels"] if text(p.get("id")) and isinstance(p.get("order", ""), str)]
    if "parts" in data:
        out = []
        for p in data["parts"]:
            if not text(p.get("id")) or not text(p.get("name")):
                continue
            p = {**p, "qty": _number(p.get("qty"), True, 0, 9999) or 0}
            for k in ("min", "life", "price"):
                if p.get(k) is not None and _number(p[k]) is None:
                    p.pop(k)
            p["mounted"] = [m for m in (p.get("mounted") if isinstance(p.get("mounted"), list) else []) if isinstance(m, dict) and text(m.get("id"))]
            out.append(p)
        data["parts"] = out
    if "claims" in data:
        out = []
        for c in data["claims"]:
            if not text(c.get("id")) or not text(c.get("order")):
                continue
            c = {**c, "items": [{**i, "qty": _number(i.get("qty"), True, 1, 9999) or 1} for i in (c.get("items") if isinstance(c.get("items"), list) else [])
                                if isinstance(i, dict) and isinstance(i.get("id"), (str, int))]}
            if "refund" in c and _number(c["refund"]) is None:
                c.pop("refund")
            out.append(c)
        data["claims"] = out
    if data.get("suppliers"):
        data["suppliers"] = [x for x in data["suppliers"] if text(x.get("id")) and text(x.get("name"))]
    if "climate" in data:
        data["climate"] = {k: v for k, v in data["climate"].items() if isinstance(v, dict)}
    for limits in (data.get("room") or {}, *(data.get("climate") or {}).values()):
        for k in ("max_hum", "ok_hum", "co2_max", "pm25_max"):
            if k in limits and _number(limits[k]) is None:
                limits.pop(k)
    if data.get("bulk"):
        tiers = data["bulk"].get("tiers")
        data["bulk"]["tiers"] = [t for t in (tiers if isinstance(tiers, list) else []) if isinstance(t, dict) and None not in (_number(t.get("n")), _number(t.get("pct")))]


def _finite(v) -> bool:
    """No Infinity or NaN anywhere: the pages could not be answered with them."""
    if isinstance(v, (list, dict)):
        return all(_finite(x) for x in (v.values() if isinstance(v, dict) else v))
    return not isinstance(v, float) or math.isfinite(v)


def check(blob: bytes) -> dict:
    """The settings of a backup, looked through before they replace anything: PixxelSpool would not start any more with
    storages it can't read. Raises ValueError when they are unusable; a single odd value falls back to its default."""
    data = json.loads(blob)
    if not isinstance(data, dict):
        raise _bad("settings")
    if not _finite(data):
        raise _bad("number")
    number = lambda v: isinstance(v, (int, float)) and not isinstance(v, bool)
    for k, dflt in DEFAULTS.items():
        v = data.get(k)
        if v is None or dflt is None or type(v) is type(dflt) or number(v) and number(dflt):
            continue
        if isinstance(dflt, (list, dict)):
            raise _bad(k)
        data.pop(k)
    for k in ("cabinets", "reserves", "orders", "shop_list", "parcels", "containers", "claims", "parts", "suppliers"):
        if not all(isinstance(x, dict) for x in data.get(k) or []):
            raise _bad(k)
    for c in list(data.get("cabinets") or []) + list(data.get("reserves") or []):
        if not re.fullmatch(r"[^\W\d_]{1,6}", str(c.get("code") or "")) or not re.fullmatch(r"[\w-]{1,24}", str(c.get("key") or "")):
            raise _bad("storage code")
        if "unit" in c and c["unit"] not in UNITS:       # as store_cabinets; the pages take it as it is
            c["unit"] = "rod"
        for k, hi in (("rows", 100), ("per_row", 100), ("areas", 100), ("shelves", 100)):
            if k in c and not (isinstance(c[k], int) and 0 <= c[k] <= hi):
                raise _bad(k)
    if any(not isinstance(c.get("rows"), int) or not isinstance(c.get("per_row"), int) for c in data.get("cabinets") or []):
        raise _bad("storage size")
    if "cabinets" in data and not data["cabinets"]:
        raise _bad("cabinets")
    if any(not str(e.get("id", "")).isdigit() for e in data.get("shop_list") or []):
        raise _bad("shop_list")
    good = simple(data)
    for k in ("currency", "accent", "country", *CHOICES):       # not one of them: its default counts
        if k in data and k not in good:
            data.pop(k)
    data.update(good)
    _clean_backup_lists(data)
    if "containers" in data:
        data["containers"] = clean_containers(data["containers"])
    if data.get("min_stock"):
        data["min_stock"] = {k: v for k, v in data["min_stock"].items() if str(k).isdigit() and isinstance(v, int)}
    let = data.get("slot_letters")
    if let and not all(re.fullmatch(r"[^\W\d_]{1,2}", str(x)) for x in let.values()):
        data.pop("slot_letters")
    return data


def restore(blob: bytes) -> None:
    """Take over the settings file of a backup."""
    data = check(blob)
    with _lock:
        data["counted"] = " ".join(dict.fromkeys(f"{data.get('counted') or ''} {load()['counted']}".split()))      # not counted again after it
        told = (data.get("count_installs"), load()["count_installs"])      # a no stays a no, whichever of the two it is in; None is no answer
        data["count_installs"] = None if told == (None, None) else False not in told
        _store(data, keep=False)


def note_version(version: str) -> None:
    """Remember which version ran on this data last (main.startup backs up before another one touches it), which one
    before the last update and which one the installation began with: news.py tells by them who has updated."""
    with _lock:
        cur = load()
        if cur.get("app_version") != version:
            if cur.get("app_version"):
                cur["prev_version"] = cur["app_version"]
            elif not cur.get("setup_done"):
                cur["first_version"] = version
            cur["app_version"] = version
            _store(cur)


def mark_news(nid: str, known) -> None:
    """A message after the start was shown; ids that are no longer in the list are dropped."""
    with _lock:
        cur = load()
        if nid in known and nid not in cur["news_seen"]:
            cur["news_seen"] = [x for x in cur["news_seen"] if x in known] + [nid]
            _store(cur)


def mark_topics(titles: list) -> None:
    """These topics of what's new were shown: the whole list as it is from now on."""
    with _lock:
        cur = load()
        if cur["news_topics"] != titles:
            cur["news_topics"] = titles
            _store(cur)


def answer(key: str, yes: bool) -> None:
    """The answer to a message that can be refused (news.py, ask): a no always counts. A yes only while nobody has answered yet,
    because the message may still be open on a second device after somebody said no on the first."""
    with _lock:
        cur = load()
        if cur[key] is None or not yes:
            cur[key] = yes
            _store(cur)


def note_counted(version: str) -> None:
    """This installation was counted with this version (installs.py). The ones before stay noted, for somebody who goes back."""
    with _lock:
        cur = load()
        cur["counted"] = " ".join([*cur["counted"].split(), version][-50:])
        _store(cur)


_ready: tuple = (None, b"", {})       # (what the file looks like, all settings, single ones): load() and one()


def _state():
    try:
        s = PATH.stat()
        return s.st_ino, s.st_mtime_ns, s.st_size
    except OSError:
        return None


def load() -> dict:
    """The settings, the caller's own copy. Worked out once for every state of the file (every change makes a new one)."""
    global _ready
    now = _state()
    if now and _ready[0] == now:
        return marshal.loads(_ready[1])
    out = _load()
    if now and now == _state():
        _ready = (now, marshal.dumps(out), {})
    return out


def one(key: str):
    """One setting, the caller's own copy: for what is asked for a thousand times (storages, letters, language)."""
    r = _ready
    if not r[0] or r[0] != _state():
        load()
        r = _ready
    if r[0] is None:
        return load().get(key)
    if key not in r[2]:
        r[2][key] = marshal.dumps(marshal.loads(r[1]).get(key))
    return marshal.loads(r[2][key])


def _load() -> dict:
    """Settings merged over DEFAULTS (missing keys get their default)."""
    data = _read()
    out = copy.deepcopy(DEFAULTS)
    if "update_channel" not in data and data.get("update_pre"):
        data = {**data, "update_channel": "alpha"}      # before beta.1 the switch offered alpha and beta together
    if "news_seen" not in data and isinstance(data.get("new_models_seen"), list):
        data = {**data, "news_seen": [f"model-{m}" for m in data["new_models_seen"]]}     # its own list before 1.4.0-beta.1
    for k, v in data.items():
        if k in out and k not in ("climate", "min_stock", "used_up_hidden", "today", "room", "plugs", "meters", "ams_meters", "ams_desiccant", "plate_ok") and isinstance(out[k], dict) and isinstance(v, dict):
            out[k].update({kk: vv for kk, vv in v.items() if kk in out[k]})
        elif k in out:
            out[k] = v
    # running an alpha/beta/rc: the channel starts at that stage (once; changing it afterwards sticks)
    if not out["pre_auto"] and re.search(r"-(alpha|beta|rc)\b", __version__):
        out["update_channel"] = "alpha" if "-alpha" in __version__ else "beta"
        out["pre_auto"] = True
    if out["update_channel"] not in ("off", "beta", "alpha"):
        out["update_channel"] = "off"
    _migrate_mats(out)
    return out


UNITS = ("rod", "level", "box")
# Ü (Überlauf), H (hinten), V (vorne) mean nothing outside German. "RE" is not a valid storage code then, the
# reserve slots (RE-S1) would start like the slots of such a storage (RE-1-1).
SLOT_LETTERS = {"de": {"res": "Ü", "back": "H", "front": "V"},
                "en": {"res": "RE", "back": "B", "front": "F"},
                "es": {"res": "RE", "back": "T", "front": "D"},
                "fr": {"res": "RE", "back": "A", "front": "D"},      # arrière / devant
                "nl": {"res": "RE", "back": "A", "front": "V"}}      # achter / voor
# each letter can also be picked on its own (Options › Set up storage); the front letter only names the front row
SLOT_CHOICES = {"res": ("Ü", "R", "RE", "RS"), "back": ("H", "B", "T", "R", "A"), "front": ("V", "F", "D")}


def clean_slot_letters(raw) -> dict:
    """Validate letters picked in the UI. Raises ValueError with a user-facing message."""
    if not isinstance(raw, dict):
        raise ValueError("Unknown letters")
    out = {k: str(raw.get(k) or "").strip().upper() for k in SLOT_CHOICES}
    if any(out[k] not in SLOT_CHOICES[k] for k in SLOT_CHOICES):
        raise ValueError("Unknown letters")
    if out["back"] == out["front"]:
        raise ValueError("The back and front row need different letters")
    return out


_LET_CACHE: list = [None, None]   # (mtime, size) of settings.json -> letters: slot labels ask for them per slot


def slot_letters(cfg: Optional[dict] = None) -> dict:
    """The letters of the slot codes: the saved ones; an installation set up before they existed keeps the German
    ones; a new one takes those of its language."""
    if not cfg:
        try:
            st = PATH.stat()
            key = (st.st_mtime_ns, st.st_size)
        except OSError:
            key = None
        if key and _LET_CACHE[0] == key:
            return dict(_LET_CACHE[1])
        out = _slot_letters_of(load())
        if key:
            _LET_CACHE[:] = [key, dict(out)]
        return dict(out)
    return _slot_letters_of(cfg)


def _slot_letters_of(cfg: dict) -> dict:
    saved = cfg.get("slot_letters")
    if isinstance(saved, dict) and all(isinstance(saved.get(k), str) and saved.get(k) for k in ("res", "back", "front")):
        return saved
    if cfg.get("setup_done"):
        return SLOT_LETTERS["de"]
    return SLOT_LETTERS.get(cfg.get("lang") if cfg.get("lang") in LANGS else "en")


def store_slot_letters(letters: dict) -> None:
    with _lock:
        cur = load()
        cur["slot_letters"] = dict(letters)
        _store(cur)


def fix_slot_letters() -> dict:
    """Store the letters for good (on saving the storage: from now on labels may be printed)."""
    with _lock:
        cur = load()
        if not (isinstance(cur.get("slot_letters"), dict) and cur["slot_letters"].get("res")):
            cur["slot_letters"] = dict(slot_letters(cur))
            _store(cur)
        return cur["slot_letters"]
LANGS = ("de", "en", "es", "fr", "nl")


# the 9 Bambu Lab online stores (shop links and label QR codes lead there)
STORES = ("us", "ca", "eu", "uk", "au", "jp", "kr", "asia", "mx")


def store_plate(printer: str, mark: str) -> None:
    """The user said that this printer's build plate is empty. mark "": that is over (planned._plates)."""
    with _lock:
        cur = load()
        ok = cur.get("plate_ok") or {}
        if ok.get(printer, "") != mark:
            cur["plate_ok"] = {**{k: v for k, v in ok.items() if k != printer}, **({printer: mark} if mark else {})}
            _store(cur)


def store_url(q: str) -> str:
    """Search page of the chosen Bambu Lab store."""
    from urllib.parse import quote
    st = load().get("store") or "eu"
    return f"https://{st if st in STORES else 'eu'}.store.bambulab.com/search?q=" + quote(q)


def most(limit: float, cfg: Optional[dict] = None) -> float:
    """The largest amount that can be entered: in won, yen or forint a spool costs thousands."""
    cur = str((load() if cfg is None else cfg).get("currency") or "€").strip().upper()
    return limit if cur in ("€", "EUR", "$", "£", "CHF") else limit * 1000


def decimal_sep() -> str:
    d = load().get("decimal")
    return d if d in (",", ".") else "." if lang() == "en" else ","


def unit_text(text: str) -> str:
    """A text with grams or °C (notices, history, push) in the units from the options: "850 g" -> "1.87 lb", "55 °C" -> "131 °F".
    Stored values stay in grams and °C; only what is shown changes."""
    cfg = load()
    oz, fahr = cfg.get("weight_unit") == "oz", cfg.get("temp_unit") == "f"
    if not (oz or fahr) or not isinstance(text, str):
        return text
    dec = decimal_sep()

    def num(v: float, d: int) -> str:
        return f"{v:.{d}f}".replace(".", dec)
    if oz:
        def w(m):
            g = float(m.group(1).replace(",", ".")) * (1000 if m.group(2) == "kg" else 1)
            o = g / 28.349523125
            return num(o / 16, 2) + " lb" if o >= 16 else num(o, 0 if not o else 2 if o < 1 else 1 if o < 10 else 0) + " oz"
        text = re.sub(r"(\d+(?:[.,]\d+)?)[ \u00a0]?(kg|g)\b", w, text)
    if fahr:
        f = lambda c: str(round(float(c) * 9 / 5 + 32))
        text = re.sub(r"(\d+(?:[.,]\d+)?)(?:[ \u00a0]?[–-][ \u00a0]?(\d+(?:[.,]\d+)?))?[ \u00a0]?°C",
                      lambda m: f(m.group(1).replace(",", ".")) + ("–" + f(m.group(2).replace(",", ".")) if m.group(2) else "") + " °F", text)
    return text


def lang(accept: str = "") -> str:
    """UI language: the saved choice, else the best match from the browser's Accept-Language header, else English."""
    saved = one("lang")
    if saved in LANGS:
        return saved
    for part in (accept or "").split(","):
        code = part.split(";")[0].strip().lower()[:2]
        if code in LANGS:
            return code
    return "en"


def color_name(p) -> str:
    """The name of a color as the page shows it (cname in static/js/core.js): German in German, else Bambu Lab's English one."""
    p = dict(p)
    return (p.get("name_de") if lang() == "de" else p.get("name_en")) or p.get("color_name") or ""


def clean_cabinets(raw, taken=()) -> list:
    """Validate the cabinet layout coming from the UI. Raises ValueError with a user-facing message.
    taken: keys in use until now – a new storage never gets one of them (a removed one's spools, locks, sensor)."""
    if not isinstance(raw, list) or not raw:
        raise ValueError("There must be at least one storage unit")
    if len(raw) > 12:
        raise ValueError("At most 12 storage units")
    out, keys = [], set()
    for c in raw:
        if not isinstance(c, dict):
            raise ValueError("Invalid storage data")
        if _clamp(c.get("rows"), 1, 26, 0) == 0 or _clamp(c.get("per_row"), 1, 40, 0) == 0:   # no shape chosen yet
            raise ValueError("Choose whether it is a cabinet, a rod or boxes")
        code = str(c.get("code") or "").strip().upper()
        if not re.fullmatch(r"[A-ZÄÖ]{1,3}", code):
            raise ValueError(f"Code “{code or '–'}”: please use 1–3 letters (e.g. L, R, KE)")
        if code == slot_letters()["res"]:
            raise ValueError(f"Code “{code}” is used for the reserves, please choose another one")
        key = str(c.get("key") or "").strip()
        if not re.fullmatch(r"[\w-]{1,24}", key) or key in keys:
            key = "K" + str(max([int(k[1:]) for k in keys | set(taken) if re.fullmatch(r"K\d+", k)] + [2]) + 1)
        keys.add(key)
        name = _clean_text(c.get("name"), code)
        rows, per_row = _clamp(c.get("rows"), 1, 26, 5), _clamp(c.get("per_row"), 1, 40, 5)
        levels = _levels(c.get("levels"), rows, per_row)
        if levels:
            per_row = max(levels)
            if len(set(levels)) == 1:   # every level the same again: plain "slots per level"
                levels = []
        out.append({
            "key": key, "code": code, "name": name,
            "label": str(c.get("label") or "").strip()[:24],
            "unit": c.get("unit") if c.get("unit") in UNITS else "rod",
            "rows": rows,
            "per_row": per_row,           # with "levels": the most slots of a level
            # slots per level when they differ (empty = every level has per_row)
            "levels": levels,
            # options of single slots, "row-position" -> off (removed; with gap: the numbers go on without it), dry (dry box),
            # mats (only these materials); with two rows per level they count for the front and the back slot, unless the
            # back slot has its own ("row-<100 + position>")
            "slot_opts": _slot_opts(c.get("slot_opts"), rows, levels or [per_row] * rows, str(c.get("depth")) == "2"),
            "numbering": "alpha" if c.get("numbering") == "alpha" else "num",
            "shelves": 0,       # beta.18: reserves are entries of their own ("reserves", "cab" = this storage)
            "dry": bool(c.get("dry")),     # "dry place": closed, desiccant or dehumidifier (drying clock half as fast)
            "mats": _mats(c.get("mats")),
            "lower_from": _clamp(c.get("lower_from"), 0, 26, 0),
            # show the part below the divider to the right of the upper part when the screen is wide enough
            "lower_beside": bool(c.get("lower_beside")),
            # #177: two rows per level (front and back), the back slots get a letter (S-1-3H, see SLOT_LETTERS)
            "depth": 2 if str(c.get("depth")) == "2" else 1,
            # several spools of one color get slots here (next to each other) instead of going to the reserve
            "multi": bool(c.get("multi")),
            # tidy up / new spools: every line starts on a level of its own (a level holds one line)
            "line_rows": bool(c.get("line_rows")),
            # every slot stays with the color that lies there, also when the spool is empty (db.slot_locks)
            "lock": bool(c.get("lock")),
        })
    codes = [c["code"] for c in out]
    if len(set(codes)) != len(codes):
        raise ValueError("Each code may only be used once")
    for a in codes:
        for b in codes:
            if a != b and b.startswith(a):
                raise ValueError(f"Codes “{a}” and “{b}” are too similar (one starts like the other)")
    names = [c["name"].lower() for c in out]
    if len(set(names)) != len(names):
        raise ValueError("Every storage unit needs its own name")
    return out


def _levels(v, rows: int, per_row: int) -> list:
    """Slots per level, one number per level (empty: not given)."""
    if not isinstance(v, list) or len(v) != rows:
        return []
    return [_clamp(x, 1, 40, per_row) for x in v]


def _slot_opts(v, rows: int, levels: list, deep: bool = False) -> dict:
    """Options of single slots: only slots that exist and only options that are set. A back slot (deep) is only stored
    when it differs from the front slot, also when it has no options at all."""
    out, back = {}, {}
    if not isinstance(v, dict):
        return out
    for k, o in v.items():
        m = re.fullmatch(r"(\d+)-(\d+)", str(k))
        if not m or not isinstance(o, dict):
            continue
        r, p = int(m.group(1)), int(m.group(2))
        behind = p > db.BACK
        if not (1 <= r <= rows and 1 <= (p - db.BACK if behind else p) <= levels[r - 1]) or (behind and not deep):
            continue
        x = {}
        if o.get("off"):
            x["off"] = True
            if o.get("gap"):
                x["gap"] = True
        if o.get("dry"):
            x["dry"] = True
        if _mats(o.get("mats")):
            x["mats"] = _mats(o.get("mats"))
        if behind:
            back[f"{r}-{p}"] = x
        elif x:
            out[f"{r}-{p}"] = x
    for k, x in back.items():
        r, p = map(int, k.split("-"))
        if x != out.get(f"{r}-{p - db.BACK}", {}):
            out[k] = x
    return out


def _mats(v) -> list:
    """What goes into a storage: material groups (db.MAT_GROUPS), empty = everything."""
    if not isinstance(v, list):
        return []
    out = [g for g in db.MAT_GROUPS if g in v]
    return [] if len(out) == len(db.MAT_GROUPS) else out


def _migrate_mats(out: dict) -> None:
    """beta: the dry zone becomes "what goes in here": a storage with the dry zone takes the moisture-sensitive
    materials, one without it PLA if there is a dry zone besides, else everything. The dry switch stays as "dry place"."""
    cabs, res = out.get("cabinets") or [], out.get("reserves") or []
    if all("mats" in c for c in cabs) and all("mats" in r for r in res):
        return
    any_dry = any(c.get("dry") for c in cabs)
    for c in list(cabs) + list(res):
        if "mats" not in c:
            c["mats"] = list(db.SENSITIVE) if c.get("dry") else (["PLA"] if any_dry and c in cabs else [])


def clean_containers(raw) -> list:
    """Cans, boxes and vacuum bags (Options › Set up storage): kind, name, how many, spools per container, desiccant,
    reminder to check the desiccant every x weeks (0 = none) and when it was last checked."""
    out, ids = [], set()
    for c in raw if isinstance(raw, list) else []:
        if not isinstance(c, dict) or len(out) >= 20:
            continue
        cid = str(c.get("id") or "")
        if not re.fullmatch(r"c\d{1,4}", cid) or cid in ids:
            cid = "c" + str(max([int(x[1:]) for x in ids] + [int(str(x.get("id"))[1:]) for x in raw if isinstance(x, dict) and re.fullmatch(r"c\d{1,4}", str(x.get("id") or ""))] + [0]) + 1)
        ids.add(cid)
        kind = c.get("kind") if c.get("kind") in ("can", "box", "vacuum") else "can"
        checked = str(c.get("checked_at") or "")[:10]
        out.append({"id": cid, "kind": kind, "name": _clean_text(c.get("name"), "")[:24],
                    "count": _clamp(c.get("count"), 1, 99, 1), "per": _clamp(c.get("per"), 1, 20, 1),
                    "desiccant": bool(c.get("desiccant")) and kind != "vacuum",
                    "check_weeks": _clamp(c.get("check_weeks"), 0, 52, 0) if kind != "vacuum" else 0,
                    "checked_at": checked if re.fullmatch(r"\d{4}-\d{2}-\d{2}", checked) else ""})
    return out


def clean_reserves(raw, cabs: list, taken=()) -> list:
    """#174/beta.18: validate the reserves. A reserve belongs to a storage ("cab") or stands on its own. Its slot codes
    are Ü-<code><n> (RE-… in English and Spanish), so the codes only have to differ among the reserves. Raises ValueError with a user-facing message."""
    if raw is None:
        return []
    if not isinstance(raw, list) or len(raw) > 12:
        raise ValueError("At most 12 reserves")
    out, keys, cab_keys = [], {c["key"] for c in cabs}, {c["key"] for c in cabs}
    for c in raw:
        if not isinstance(c, dict):
            raise ValueError("Invalid storage data")
        code = str(c.get("code") or "").strip().upper()
        if not re.fullmatch(r"[A-ZÄÖ]{1,3}", code):
            raise ValueError(f"Code “{code or '–'}”: please use 1–3 letters (e.g. L, R, KE)")
        key = str(c.get("key") or "").strip()
        if not re.fullmatch(r"U\d+", key) or key in keys:
            key = "U" + str(max([int(k[1:]) for k in keys | set(taken) if re.fullmatch(r"U\d+", k)] + [0]) + 1)
        keys.add(key)
        out.append({"key": key, "code": code, "name": _clean_text(c.get("name"), code),
                    "areas": _clamp(c.get("areas"), 1, 99, 1), "dry": bool(c.get("dry")), "mats": _mats(c.get("mats")),
                    # also takes colors not printed for RARE_DAYS when the storage is full (idea with mohoel)
                    "rare": bool(c.get("rare")),
                    "rare_months": _clamp(c.get("rare_months"), 1, 12, 3),
                    "cab": c.get("cab") if c.get("cab") in cab_keys else ""})
    # a reserve may carry the code of a storage unit (its slots are Ü-<code><n>, the storage's <code>-…)
    codes = [c["code"] for c in out]
    if len(set(codes)) != len(codes):
        raise ValueError("Each code may only be used once")
    # #181: no check whether one code starts like another: codes are letters and the area numbers follow, so Ü-A11
    # (reserve A, area 11) and Ü-AB1 (reserve AB, area 1) can't be mixed up
    names = [c["name"].lower() for c in cabs] + [c["name"].lower() for c in out]
    if len(set(names)) != len(names):
        raise ValueError("Every storage unit needs its own name")
    return out


def store_cabinets(cabs: list, reserves: Optional[list] = None) -> dict:
    with _lock:
        cur = load()
        cur["cabinets"] = cabs
        if reserves is not None:
            cur["reserves"] = reserves
        # the sensor of a removed storage goes too: a new one may get its key
        keys = {c["key"] for c in cabs} | {r["key"] for r in cur.get("reserves") or []}
        cur["climate"] = {k: v for k, v in (cur.get("climate") or {}).items() if k in keys}
        cur.pop("cab_names", None); cur.pop("cab_labels", None)
        _store(cur)
        return cur


def restore_cabinets(old: dict) -> None:
    """The storages as they were in old (settings read before store_cabinets): the slots could not be changed."""
    with _lock:
        cur = load()
        for k in ("cabinets", "reserves", "climate"):
            cur.pop(k, None)
            if k in old:
                cur[k] = old[k]
        _store(cur)


def _clean_text(v, fallback: str, n: int = 24) -> str:
    v = str(v or "").strip()[:n]
    return v or fallback


def _clamp(v, lo: int, hi: int, fallback: int) -> int:
    try:
        return max(lo, min(hi, v if isinstance(v, int) else round(float(str(v).replace(",", ".")))))
    except (TypeError, ValueError, OverflowError):
        return fallback


# values that stand on their own, see simple(): key -> lowest, highest, instead of what is no number
RANGES = {
    "low_remain_pct": (0, 50, 5), "tight_pct": (0, 100, 15), "ams_hum_max": (0, 90, 0), "return_min": (0, 1440, 0),
    "min_stock_all": (0, 9, 0), "reader_low_pct": (0, 50, 20), "backup_keep_days": (3, 365, 30), "ha_poll_seconds": (10, 600, 30),
    "dry_weeks_dry": (1, 104, 4), "dry_weeks_other": (1, 104, 12), "empty_spools": (0, 999, 0), "pn532_bus": (0, 20, 1),
    "pn532_addr": (0x08, 0x77, 0x24), "scan_pause_ms": (0, 5000, 500), "log_rows": (1, 50, 5),
}
CHOICES = {
    "reader": ("auto", "usb", "pn532"), "date_fmt": ("auto", "dmy.", "dmy/", "dmy-", "mdy/", "ymd-"), "time_fmt": ("auto", "24", "12"),
    "store": STORES, "weight_unit": ("g", "oz"), "temp_unit": ("c", "f"), "decimal": ("auto", ",", "."), "paper": ("a4", "letter"),
    "theme": ("system", "light", "dark"), "color_order": ("hue", "number"), "ams_view": ("printer", "card"),
    "update_channel": ("off", "beta", "alpha"),
}
SWITCHES = (
    "show_ext", "lan_control", "ha_on", "update_check", "auto_security", "dry_on", "ams_hum_on", "min_notice",
    "room_notice", "log_detail", "show_discontinued", "hms_quiet", "fit_warn", "space_warn", "invoice_auto",
    "invoice_remind", "show_reach", "queue_hide", "ams_frees", "ask_empty", "plan_ask", "weigh_learn", "archive",
    "archive_backup", "find_new")


def simple(patch: dict) -> dict:
    """The values of a change that stand on their own, those that are usable: a number is moved into its range, something
    unknown is left out."""
    out = {k: _clamp(patch[k], *r) for k, r in RANGES.items() if k in patch}
    out.update({k: str(patch[k]) for k, ok in CHOICES.items() if str(patch.get(k)) in ok})
    out.update({k: bool(patch[k]) for k in SWITCHES if k in patch})
    if isinstance(patch.get("count_installs"), bool):      # None in a backup: still not told
        out["count_installs"] = patch["count_installs"]
    if "pn532_port" in patch:
        port = str(patch["pn532_port"] or "").strip()[:64]
        out["pn532_port"] = port if re.fullmatch(r"[\w./\\:-]*", port) else ""
    if "country" in patch and re.fullmatch(r"[A-Z]{2}|", str(patch["country"] or "")):
        out["country"] = str(patch["country"] or "")
    if re.fullmatch(r"#[0-9a-f]{6}", str(patch.get("accent") or "")):
        out["accent"] = patch["accent"]
    # € $ £ CHF or any short symbol (kr, zł …)
    c = re.sub(r"\s+", " ", re.sub(r"[<>&\"'`\\]", "", str(patch.get("currency") or ""))).strip()[:4].strip()
    if c:
        out["currency"] = "€" if c.upper() in ("EUR", "EURO") else c
    return out


def _is_day(v) -> bool:
    try:
        return bool(date.fromisoformat(v))
    except (TypeError, ValueError):
        return False


def _into(cur: dict, change) -> dict:
    """{"plugs": {"p1": "switch.a1"}}: only these entries of a group, None takes one out. The others stay as they are now (another
    device may have chosen one at the same moment)."""
    out = {}
    for key, new in change.items() if isinstance(change, dict) else ():
        if key in ("today", "climate", "plugs", "meters", "ams_meters", "ams_desiccant", "room") and isinstance(new, dict):
            out[key] = {k: v for k, v in {**(cur.get(key) or {}), **new}.items() if v is not None}
    return out


def save(patch: dict) -> dict:
    with _lock:
        cur = load()
        if "into" in patch:
            patch = {**patch, **_into(cur, patch["into"])}
        cur.update(simple(patch))
        if "empty_spools_delta" in patch:
            cur["empty_spools"] = _clamp(cur["empty_spools"] + int(patch["empty_spools_delta"]), 0, 999, 0)
        if isinstance(patch.get("bulk"), dict):
            b = patch["bulk"]
            tiers = []
            for t in b.get("tiers") or []:
                try:
                    n, pct = int(t.get("n")), float(str(t.get("pct")).replace(",", "."))
                except (TypeError, ValueError, AttributeError):
                    continue
                if 1 <= n <= 999 and 0 < pct < 100 and n not in [x["n"] for x in tiers]:
                    tiers.append({"n": n, "pct": round(pct, 1)})
            cur["bulk"] = {"on": bool(b.get("on")), "per": "all" if b.get("per") == "all" else "line",
                           "tiers": sorted(tiers, key=lambda x: x["n"])[:10],
                           "skip": [str(x)[:60] for x in b.get("skip") or [] if isinstance(x, str)][:200],
                           "add": [str(x)[:60] for x in b.get("add") or [] if isinstance(x, str)][:200]}
        if "budget" in patch:
            try:
                cur["budget"] = round(min(most(100000.0, cur), max(0.0, float(str(patch["budget"] or 0).replace(",", ".")))), 2)
            except ValueError:
                pass
        if "containers" in patch:
            cur["containers"] = clean_containers(patch["containers"])
        if isinstance(patch.get("nopw_hint"), dict):
            h = patch["nopw_hint"]
            cur["nopw_hint"] = {"n": _clamp(h.get("n", 0), 0, 9, 0), "at": max(0, int(h.get("at") or 0))}
        if isinstance(patch.get("today"), dict):
            cur["today"] = {str(k)[:20]: bool(v) for k, v in patch["today"].items() if re.fullmatch(r"[a-z]{2,20}", str(k))}
        if isinstance(patch.get("climate"), dict):
            keys = {c["key"] for c in cur["cabinets"]}
            clean = {}
            for k, v in patch["climate"].items():
                if k in keys and isinstance(v, dict):
                    ent = lambda x: x if isinstance(x, str) and re.fullmatch(r"sensor\.[\w.]+", x or "") else ""
                    mx = _clamp(v.get("max_hum"), 10, 95, 50)
                    clean[k] = {"temp": ent(v.get("temp")), "hum": ent(v.get("hum")), "max_hum": mx,
                                # green range in the chart: up to ok_hum, yellow from there up to the warning limit
                                "ok_hum": _clamp(v.get("ok_hum"), 5, mx - 1, max(5, mx - 10))}
            cur["climate"] = clean
        if isinstance(patch.get("ha_off"), list):
            cur["ha_off"] = sorted({x for x in patch["ha_off"] if x in HA_ENTITIES})
        if isinstance(patch.get("ha_extra"), list):
            cur["ha_extra"] = sorted({x for x in patch["ha_extra"] if x in HA_EXTRA})
        if isinstance(patch.get("plugs"), dict):
            cur["plugs"] = {str(k)[:20]: v for k, v in patch["plugs"].items()
                            if re.fullmatch(r"p\d{1,3}", str(k)) and isinstance(v, str) and re.fullmatch(r"switch\.[\w.]{1,120}", v)}
        if isinstance(patch.get("meters"), dict):
            cur["meters"] = {str(k)[:20]: v for k, v in patch["meters"].items()
                             if re.fullmatch(r"p\d{1,3}", str(k)) and isinstance(v, str) and re.fullmatch(r"sensor\.[\w.]{1,120}", v)}
        if isinstance(patch.get("ams_meters"), dict):
            cur["ams_meters"] = {str(k)[:20]: v for k, v in patch["ams_meters"].items()
                                 if re.fullmatch(r"p\d{1,3}:\d{1,3}", str(k)) and isinstance(v, str) and re.fullmatch(r"sensor\.[\w.]{1,120}", v)}
        if isinstance(patch.get("ams_desiccant"), dict):
            cur["ams_desiccant"] = {str(k): {"weeks": min(52, max(1, int(v["weeks"]))), "at": str(v["at"])} for k, v in patch["ams_desiccant"].items()
                                    if re.fullmatch(r"p\d{1,3}:\d{1,3}", str(k)) and isinstance(v, dict) and str(v.get("weeks")).isdigit() and int(v["weeks"]) and _is_day(v.get("at"))}
        if "kwh_price" in patch:
            from .brands import InventoryError
            try:
                cur["kwh_price"] = round(min(most(1000.0, cur), max(0.0, float(str(patch["kwh_price"] or 0).strip().replace(",", ".")))), 4)
            except ValueError:
                raise InventoryError("Please enter a number")
        if isinstance(patch.get("kwh_entity"), str) and re.fullmatch(r"((sensor|input_number|number)\.[\w.]{1,120})?", patch["kwh_entity"]):
            cur["kwh_entity"] = patch["kwh_entity"]
        if "price_hour" in patch:
            from . import prices
            from .brands import InventoryError
            try:
                v = patch["price_hour"]
                cur["price_hour"] = None if v is None or v == "" else round(min(prices.MOST, max(0.0, float(v))), 6)
            except (TypeError, ValueError):
                raise InventoryError("Please enter a number")
        if isinstance(patch.get("room"), dict):
            r = patch["room"]
            ent = lambda x: x if isinstance(x, str) and re.fullmatch(r"sensor\.[\w.]+", x or "") else ""
            cur["room"] = {**{k: ent(r.get(k)) for k in ("temp", "hum", "co2", "pm25", "air")},
                           "co2_max": _clamp(r.get("co2_max"), 400, 5000, 1000), "pm25_max": _clamp(r.get("pm25_max"), 1, 500, 25)}
        if str(patch.get("job_done_h")) in ("0", "1", "3", "6", "12", "24"):
            cur["job_done_h"] = int(patch["job_done_h"])
        if str(patch.get("archive_gb")) in ("1", "2", "5", "10", "20", "50"):
            cur["archive_gb"] = int(patch["archive_gb"])
        if patch.get("camera") in ("off", "eco", "smooth", "max"):
            cur["camera"] = patch["camera"]
        if patch.get("lang") in LANGS:
            cur["lang"] = patch["lang"]
        if "setup_done" in patch:
            cur["setup_done"] = bool(patch["setup_done"])
        if isinstance(patch.get("shop_prices"), str):
            cur["shop_prices"] = patch["shop_prices"][:16]
        if isinstance(patch.get("shop_list"), list):
            cur["shop_list"] = _clean_shop_list(patch["shop_list"])
        # #64: recorded shop orders (written by orderbook.record_order) and the Bambu Lab credits balance
        if isinstance(patch.get("suppliers"), list):  # written by suppliers.save_supplier / record_shop
            cur["suppliers"] = [dict(c) for c in patch["suppliers"] if isinstance(c, dict)][:500]
        if isinstance(patch.get("parts"), list):      # written by spareparts.save_part / mount_part
            cur["parts"] = [dict(c) for c in patch["parts"] if isinstance(c, dict)][:1000]
        if isinstance(patch.get("claims"), list):     # written by claims.save_claim
            cur["claims"] = [dict(c) for c in patch["claims"] if isinstance(c, dict)][:1000]
        if isinstance(patch.get("orders"), list):
            cur["orders"] = [_clean_order(o) for o in patch["orders"] if isinstance(o, dict)][-10000:]     # never drop a recorded purchase
        for k in ("credits", "credits_used_before"):
            if k in patch:
                cur[k] = _clamp(patch.get(k), 0, 10 ** 7, 0)
        if "credits_checked" in patch and re.fullmatch(r"\d{14}|", str(patch["credits_checked"] or "")):
            cur["credits_checked"] = str(patch["credits_checked"] or "")
        if isinstance(patch.get("parcels"), list):
            cur["parcels"] = [{"id": str(x.get("id") or "")[:20], "order": str(x.get("order") or "")[:20],
                               "carrier": str(x.get("carrier") or "")[:20], "tracking": str(x.get("tracking") or "").strip()[:60],
                               "date": str(x.get("date") or "")[:10]} for x in patch["parcels"] if isinstance(x, dict) and x.get("id")][-100:]
        if isinstance(patch.get("min_stock"), dict):
            ms = {}
            for k, v in patch["min_stock"].items():
                try:
                    k, v = str(int(k)), int(v)
                except (TypeError, ValueError):
                    continue
                if 0 <= v <= 99:
                    ms[k] = v
            cur["min_stock"] = dict(list(ms.items())[:500])
        if isinstance(patch.get("used_up_hidden"), dict):
            uh = dict(cur.get("used_up_hidden") or {})
            for k, v in patch["used_up_hidden"].items():
                if str(k).isdigit():
                    if v:
                        uh[str(k)] = str(v)[:25]
                    else:
                        uh.pop(str(k), None)
            cur["used_up_hidden"] = dict(list(uh.items())[-500:])
        _store(cur)
        return cur


def count_use(minutes, ready: bool) -> dict:
    """Add minutes of use. Once two hours are reached and the browser is ready (no dialog open), the donation note is due, exactly once."""
    with _lock:
        cur = load()
        if cur.get("donate_done"):
            return {"done": True, "show": False}
        cur["donate_use_min"] = _clamp(cur.get("donate_use_min"), 0, 10 ** 6, 0) + _clamp(minutes, 0, 5, 0)
        show = bool(ready) and cur["donate_use_min"] >= DONATE_AFTER_MIN
        cur["donate_done"] = show
        _store(cur)
        return {"done": show, "show": show}
