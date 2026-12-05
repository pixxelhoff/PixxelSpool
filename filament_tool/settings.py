"""App settings in data/settings.json, shared by all devices (browser-only preferences live in localStorage)."""
from __future__ import annotations

import copy
import json
import re
import threading
from typing import Optional

from . import __version__, db

PATH = db.DATA_DIR / "settings.json"
DEFAULTS = {
    "cabinets": db.DEFAULT_CABINETS,
    # #174/beta.18: reserves, each on its own: [{"key", "code", "name", "areas", "dry", "cab"}]; "cab" = key of the storage
    # it belongs to (a spare compartment in that cabinet), "" = a place of its own (e.g. a box in the basement)
    "reserves": [],
    # letters in slot codes: {"res": reserve prefix, "back": back row, "front": front row}; fixed when the storage is
    # first saved (printed labels carry them). None: German (Ü/H/V) once set up, else by the chosen language
    "slot_letters": None,
    "tips_seen": [],          # one-time notes already shown (on any device), e.g. "reserves"
    "low_remain_pct": 5,
    "tight_pct": 15,          # print check: "tight" when less than the need plus this many percent is left
    "ams_hum_max": 0,         # AMS humidity limit in % (0 = by the loaded material); above it a notice once a day
    "return_min": 0,          # remind after this many minutes that a spool taken out of the AMS is not back yet (0 = off)
    "min_stock_all": 0,       # minimum spools for every color you own (0 = off); min_stock per color wins
    "backup_keep_days": 30,
    "ha_poll_seconds": 30,
    "dry_weeks_dry": 4,       # PETG/TPU/ABS … (dry zone): suggest drying after x weeks opened
    "dry_weeks_other": 12,    # PLA
    "dry_on": True,           # False: no drying hints at all (notices, spool details, storage view)
    "empty_spools": 0,        # empty Bambu spools available for refills
    "reader": "auto",         # auto | usb | pn532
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
    "room": {},               # #175: room air sensors {"temp", "hum", "co2", "pm25", "air": entity_id, "co2_max": 1000, "pm25_max": 25}
    "camera": "off",          # camera in the printer card: off | eco (1 fps) | smooth (5 fps) | max (all frames)
    "update_check": True,
    "show_discontinued": False,   # catalog: also show colours Bambu Lab no longer sells
    "hms_quiet": False,       # #110: also show printer codes without a text that are only "common"/"info"
    "fit_warn": True,
    "show_reach": True,       # beta.19: "Lasts about …" for a color from the recent usage (spool card, shopping list)
    "space_warn": True,       # beta.18: after an order, say when the storage has too few free slots for the new colors
    # #172: Bambu Lab volume discount while a sale runs: steps (from n spools pct %), counted per line or over all lines, lines without discount
    "bulk": {"on": False, "per": "all", "tiers": [{"n": 4, "pct": 25}, {"n": 6, "pct": 35}, {"n": 10, "pct": 43}, {"n": 14, "pct": 47}], "skip": [], "add": []},
    # #173: which hints the "Today" bar shows ({hint id: on/off}; missing = its default)
    "today": {},         # which hints the "Today" box shows (hint id -> on/off)
    "job_done_h": 12,         # printer card: hide a finished/cancelled print after this many hours (0 = until the next print)
    "update_channel": "off",  # "off" = stable only, "beta" = also beta and rc, "alpha" = also alpha
    "pre_auto": False,        # the channel was set once automatically because a pre-release is installed
    "auto_security": True,    # Pi: install security releases by itself (daily check, rollback if it does not start)
    "spool_g_default": 250,   # empty Bambu spool weight for weighing; other brands set their own
    "currency": "€",
    "date_fmt": "auto",       # auto (by language) | dmy. | dmy/ | mdy/ | ymd-
    "time_fmt": "auto",       # auto (by language) | 24 | 12
    "shop_list": [],          # colors put on the shopping list by hand: [{"id": product id, "since": "YYYY-MM-DD HH:MM:SS", "qty": n, "state": "cart"|"ordered"|"soldout", "refill": true}]
    "orders": [],             # #64: shop orders: date, items with prices, shipping, credits used / earned
    "credits": 0,             # #64: Bambu Lab credits you have (100 credits = 1 €)
    "parcels": [],            # #71: parcels of an order: [{"id", "order", "carrier", "tracking", "date"}]; shop_list entries point to one
    "min_stock": {},          # minimum number of spools per color: {"product id": n}; below it the color goes on the shopping list
    "shop_prices": "",        # date of the Bambu shop prices filled in as standard prices ("" = not yet)
    "donate_use_min": 0,      # minutes the app was open and visible (counted until the donation note was shown)
    "donate_done": False,     # donation note shown (keys renamed in 1.1.0-beta.2, so it comes once more)
}
DONATE_AFTER_MIN = 120        # the donation note appears once after two hours of use
_lock = threading.Lock()


def load() -> dict:
    """Settings merged over DEFAULTS (missing keys get their default)."""
    try:
        data = json.loads(PATH.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        data = {}
    out = copy.deepcopy(DEFAULTS)
    if "update_channel" not in data and data.get("update_pre"):
        data = {**data, "update_channel": "alpha"}      # before beta.1 the switch offered alpha and beta together
    for k, v in data.items():
        if k in out and k not in ("climate", "min_stock", "today", "room") and isinstance(out[k], dict) and isinstance(v, dict):
            out[k].update({kk: vv for kk, vv in v.items() if kk in out[k]})
        elif k in out:
            out[k] = v
    # running an alpha/beta/rc: the channel starts at that stage (once; changing it afterwards sticks)
    if not out["pre_auto"] and re.search(r"-(alpha|beta|rc)\b", __version__):
        out["update_channel"] = "alpha" if "-alpha" in __version__ else "beta"
        out["pre_auto"] = True
    if out["update_channel"] not in ("off", "beta", "alpha"):
        out["update_channel"] = "off"
    return out


UNITS = ("rod", "level")
# Ü (Überlauf), H (hinten), V (vorne) mean nothing outside German. "RE" is not a valid storage code then, the
# reserve slots (RE-S1) would start like the slots of such a storage (RE-1-1).
SLOT_LETTERS = {"de": {"res": "Ü", "back": "H", "front": "V"},
                "en": {"res": "RE", "back": "B", "front": "F"},
                "es": {"res": "RE", "back": "T", "front": "D"}}
# each letter can also be picked on its own (Options › Set up storage); the front letter only names the front row
SLOT_CHOICES = {"res": ("Ü", "R", "RE", "RS"), "back": ("H", "B", "T", "R"), "front": ("V", "F", "D")}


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
        PATH.write_text(json.dumps(cur, ensure_ascii=False, indent=2), encoding="utf-8")


def fix_slot_letters() -> dict:
    """Store the letters for good (on saving the storage: from now on labels may be printed)."""
    with _lock:
        cur = load()
        if not (isinstance(cur.get("slot_letters"), dict) and cur["slot_letters"].get("res")):
            cur["slot_letters"] = dict(slot_letters(cur))
            PATH.write_text(json.dumps(cur, ensure_ascii=False, indent=2), encoding="utf-8")
        return cur["slot_letters"]
LANGS = ("de", "en", "es")


def lang(accept: str = "") -> str:
    """UI language: the saved choice, else the best match from the browser's Accept-Language header, else English."""
    saved = load().get("lang")
    if saved in LANGS:
        return saved
    for part in (accept or "").split(","):
        code = part.split(";")[0].strip().lower()[:2]
        if code in LANGS:
            return code
    return "en"


def clean_cabinets(raw) -> list:
    """Validate the cabinet layout coming from the UI. Raises ValueError with a user-facing message."""
    if not isinstance(raw, list) or not raw:
        raise ValueError("There must be at least one storage unit")
    if len(raw) > 12:
        raise ValueError("At most 12 storage units")
    out, keys = [], set()
    for i, c in enumerate(raw):
        if not isinstance(c, dict):
            raise ValueError("Invalid storage data")
        code = str(c.get("code") or "").strip().upper()
        if not re.fullmatch(r"[A-ZÄÖ]{1,3}", code):
            raise ValueError(f"Code “{code or '–'}”: please use 1–3 letters (e.g. L, R, KE)")
        if code == slot_letters()["res"]:
            raise ValueError(f"Code “{code}” is used for the reserves, please choose another one")
        key = str(c.get("key") or "").strip()
        if not key or key in keys:
            key = "K" + str(max([int(k[1:]) for k in keys if re.fullmatch(r"K\d+", k)] + [2]) + 1)
        keys.add(key)
        name = _clean_text(c.get("name"), code)
        out.append({
            "key": key, "code": code, "name": name,
            "label": str(c.get("label") or "").strip()[:24],
            "unit": c.get("unit") if c.get("unit") in UNITS else "rod",
            "rows": _clamp(c.get("rows"), 1, 26, 5),
            "per_row": _clamp(c.get("per_row"), 1, 40, 5),
            "numbering": "alpha" if c.get("numbering") == "alpha" else "num",
            "shelves": 0,       # beta.18: reserves are entries of their own ("reserves", "cab" = this storage)
            "dry": bool(c.get("dry")),
            "lower_from": _clamp(c.get("lower_from"), 0, 26, 0),
            # show the part below the divider to the right of the upper part when the screen is wide enough
            "lower_beside": bool(c.get("lower_beside")),
            # #177: two rows per level (front and back), the back slots get a letter (S-1-3H, see SLOT_LETTERS)
            "depth": 2 if str(c.get("depth")) == "2" else 1,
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


def clean_reserves(raw, cabs: list) -> list:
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
            key = "U" + str(max([int(k[1:]) for k in keys if re.fullmatch(r"U\d+", k)] + [0]) + 1)
        keys.add(key)
        out.append({"key": key, "code": code, "name": _clean_text(c.get("name"), code),
                    "areas": _clamp(c.get("areas"), 1, 9, 1), "dry": bool(c.get("dry")),
                    "cab": c.get("cab") if c.get("cab") in cab_keys else ""})
    # a reserve may carry the code of a storage unit (its slots are Ü-<code><n>, the storage's <code>-…)
    codes = [c["code"] for c in out]
    if len(set(codes)) != len(codes):
        raise ValueError("Each code may only be used once")
    for a in codes:
        for b in codes:
            if a != b and b.startswith(a):
                raise ValueError(f"Codes “{a}” and “{b}” are too similar (one starts like the other)")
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
        cur.pop("cab_names", None); cur.pop("cab_labels", None)
        PATH.write_text(json.dumps(cur, ensure_ascii=False, indent=2), encoding="utf-8")
        return cur


def _clean_text(v, fallback: str, n: int = 24) -> str:
    v = str(v or "").strip()[:n]
    return v or fallback


def _clamp(v, lo: int, hi: int, fallback: int) -> int:
    try:
        return max(lo, min(hi, int(v)))
    except (TypeError, ValueError):
        return fallback


def save(patch: dict) -> dict:
    with _lock:
        cur = load()
        if "low_remain_pct" in patch:
            cur["low_remain_pct"] = _clamp(patch["low_remain_pct"], 0, 50, 5)
        for k, lo, hi, d in (("tight_pct", 0, 100, 15), ("ams_hum_max", 0, 90, 0), ("return_min", 0, 1440, 0), ("min_stock_all", 0, 9, 0)):
            if k in patch:
                cur[k] = _clamp(patch[k], lo, hi, d)
        if "backup_keep_days" in patch:
            cur["backup_keep_days"] = _clamp(patch["backup_keep_days"], 3, 365, 30)
        if "ha_poll_seconds" in patch:
            cur["ha_poll_seconds"] = _clamp(patch["ha_poll_seconds"], 10, 600, 30)
        if "dry_weeks_dry" in patch:
            cur["dry_weeks_dry"] = _clamp(patch["dry_weeks_dry"], 1, 104, 4)
        if "dry_weeks_other" in patch:
            cur["dry_weeks_other"] = _clamp(patch["dry_weeks_other"], 1, 104, 12)
        if "empty_spools" in patch:
            cur["empty_spools"] = _clamp(patch["empty_spools"], 0, 999, 0)
        if "empty_spools_delta" in patch:
            cur["empty_spools"] = _clamp(cur["empty_spools"] + int(patch["empty_spools_delta"]), 0, 999, 0)
        if patch.get("reader") in ("auto", "usb", "pn532"):
            cur["reader"] = patch["reader"]
        if "pn532_bus" in patch:
            cur["pn532_bus"] = _clamp(patch["pn532_bus"], 0, 20, 1)
        if "pn532_addr" in patch:
            cur["pn532_addr"] = _clamp(patch["pn532_addr"], 0x08, 0x77, 0x24)
        if "scan_pause_ms" in patch:
            cur["scan_pause_ms"] = _clamp(patch["scan_pause_ms"], 0, 5000, 500)
        if "log_rows" in patch:
            cur["log_rows"] = _clamp(patch["log_rows"], 1, 50, 5)
        if "pn532_port" in patch:
            port = str(patch["pn532_port"] or "").strip()[:64]
            cur["pn532_port"] = port if re.fullmatch(r"[\w./\\:-]*", port) else ""
        if patch.get("date_fmt") in ("auto", "dmy.", "dmy/", "mdy/", "ymd-"):
            cur["date_fmt"] = patch["date_fmt"]
        if str(patch.get("time_fmt")) in ("auto", "24", "12"):
            cur["time_fmt"] = str(patch["time_fmt"])
        if patch.get("update_channel") in ("off", "beta", "alpha"):
            cur["update_channel"] = patch["update_channel"]
        for k in ("ha_on", "update_check", "auto_security", "dry_on", "log_detail", "show_discontinued", "hms_quiet", "fit_warn", "space_warn", "show_reach"):
            if k in patch:
                cur[k] = bool(patch[k])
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
        if "currency" in patch:     # € $ £ CHF or any short symbol (kr, zł …)
            c = re.sub(r"\s+", " ", re.sub(r"[<>&\"'`\\]", "", str(patch["currency"] or ""))).strip()[:4]
            if c.upper() in ("EUR", "EURO"):
                c = "€"
            if c:
                cur["currency"] = c
        if isinstance(patch.get("tips_seen"), list):
            cur["tips_seen"] = [str(x)[:30] for x in patch["tips_seen"] if isinstance(x, str)][:50]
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
        if isinstance(patch.get("room"), dict):
            r = patch["room"]
            ent = lambda x: x if isinstance(x, str) and re.fullmatch(r"sensor\.[\w.]+", x or "") else ""
            cur["room"] = {**{k: ent(r.get(k)) for k in ("temp", "hum", "co2", "pm25", "air")},
                           "co2_max": _clamp(r.get("co2_max"), 400, 5000, 1000), "pm25_max": _clamp(r.get("pm25_max"), 1, 500, 25)}
        if str(patch.get("job_done_h")) in ("0", "1", "3", "6", "12", "24"):
            cur["job_done_h"] = int(patch["job_done_h"])
        if patch.get("camera") in ("off", "eco", "smooth", "max"):
            cur["camera"] = patch["camera"]
        if patch.get("lang") in LANGS:
            cur["lang"] = patch["lang"]
        if "setup_done" in patch:
            cur["setup_done"] = bool(patch["setup_done"])
        if isinstance(patch.get("shop_prices"), str):
            cur["shop_prices"] = patch["shop_prices"][:10]
        if isinstance(patch.get("shop_list"), list):
            clean, seen = [], set()
            for e in patch["shop_list"]:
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
                        price = round(float(e["price"]), 2) if e.get("price") is not None and 0 <= float(e["price"]) <= 10000 else None
                    except (TypeError, ValueError):
                        price = None
                    order = str(e.get("order") or "")[:20]
                    parcel = str(e.get("parcel") or "")[:20] if state == "ordered" else ""    # #71: shipped in this parcel
                    clean.append({"id": pid, "since": since, "qty": qty, **({"state": state} if state else {}), **({"parcel": parcel} if parcel else {}),
                                  **({"refill": True} if e.get("refill") is True else {}),
                                  **({"price": price} if price is not None else {}), **({"order": order} if order else {})})
            cur["shop_list"] = clean[:300]
        # #64: recorded shop orders (written by insights.record_order) and the Bambu Lab credits balance
        if isinstance(patch.get("orders"), list):
            def _order(o: dict) -> dict:     # numbers stay numbers (the page shows them), the rest stays as written
                o = dict(o)
                for k in ("total", "shipping", "credits_used", "credits_earned"):
                    if k in o and not (isinstance(o[k], (int, float)) and not isinstance(o[k], bool) and abs(o[k]) < 1e7):
                        o.pop(k)
                if not isinstance(o.get("items", []), list):
                    o["items"] = []
                return o
            cur["orders"] = [_order(o) for o in patch["orders"] if isinstance(o, dict)][-100:]
        if "credits" in patch:
            cur["credits"] = _clamp(patch.get("credits"), 0, 10 ** 7, 0)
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
                if 1 <= v <= 99:
                    ms[k] = v
            cur["min_stock"] = dict(list(ms.items())[:500])
        PATH.write_text(json.dumps(cur, ensure_ascii=False, indent=2), encoding="utf-8")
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
        PATH.write_text(json.dumps(cur, ensure_ascii=False, indent=2), encoding="utf-8")
        return {"done": show, "show": show}
