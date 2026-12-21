"""Printer error messages (HMS and print errors) as readable text.

The printer only reports numbers. Bambu Lab publishes the texts per printer model and language (the same source
Bambu Studio uses). They are fetched once a week and cached in data/hms-<model>-<lang>.json.
Without internet access the UI falls back to the code plus a link to the wiki.
"""
from __future__ import annotations

import json
import logging
import re
import threading
import time
import urllib.request
from typing import Optional

from . import db

log = logging.getLogger(__name__)

SOURCE = "https://e.bambulab.com/query.php?lang={lang}&d={dev}"
LINK = "https://e.bambulab.com/index.php?e={ecode}&d={dev}&s=device_hms&lang={lang}"
REFRESH = 7 * 24 * 3600
LANGS = {"de": "de", "en": "en", "es": "es", "fr": "fr", "nl": "nl"}
LEVEL = {1: "bad", 2: "bad", 3: "warn", 4: "info"}   # 1 fatal, 2 serious, 3 common, 4 info
# codes without a text that the printer does not show either, whatever their level (camera status at a print start)
SILENT = {"0C0001000002001B"}
# "The task was canceled." and "Job was cancelled.": nothing is broken, the printer's card leaves them out. The only two
# codes in Bambu Lab's lists (all models) that say nothing more than that; others cancelled because of a fault and stay
CANCELLED = {"0300400C", "0500400E"}
# part of the printer a code belongs to (first byte of the code), for codes Bambu Lab has no text for
AREA = {"03": "Motion system", "05": "Mainboard / network", "07": "AMS", "08": "Toolhead", "0C": "Camera",
        "12": "AMS lite", "18": "AMS HT", "1A": "Hotend rack", "29": "Air filter"}

_lock = threading.Lock()
_mem: dict = {}
_loading: set = set()


def _path(dev: str, lang: str):
    return db.DATA_DIR / f"hms-{dev}-{lang}.json"


def _fetch(dev: str, lang: str) -> None:
    try:
        req = urllib.request.Request(SOURCE.format(lang=lang, dev=dev), headers={"User-Agent": "PixxelSpool"})
        with urllib.request.urlopen(req, timeout=30) as r:
            data = json.loads(r.read(8 * 1024 * 1024))["data"]
        out = {"hms": {}, "err": {}}
        for key, src in (("hms", "device_hms"), ("err", "device_error")):
            block = data.get(src) or {}
            rows = block.get(lang) or block.get("en") or []
            out[key] = {str(r["ecode"]).upper(): r.get("intro", "").strip() for r in rows if r.get("ecode")}
        if out["hms"]:
            _path(dev, lang).write_text(json.dumps(out, ensure_ascii=False), encoding="utf-8")
            with _lock:
                _mem[(dev, lang)] = (time.time(), out)
            log.info("HMS texts loaded: %s/%s (%d)", dev, lang, len(out["hms"]))
    except Exception as e:   # no internet: codes still work without texts
        log.info("HMS texts not loaded: %s", e)
    finally:
        with _lock:
            _loading.discard((dev, lang))


def _texts(dev: str, lang: str) -> dict:
    key = (dev, lang)
    with _lock:
        hit = _mem.get(key)
    if not hit:
        p = _path(dev, lang)
        try:
            hit = (p.stat().st_mtime, json.loads(p.read_text(encoding="utf-8")))
        except (OSError, ValueError):
            hit = (0, {"hms": {}, "err": {}})
        with _lock:
            _mem[key] = hit
    if time.time() - hit[0] > REFRESH:
        with _lock:
            start = key not in _loading
            _loading.add(key)
        if start:
            threading.Thread(target=_fetch, args=key, daemon=True, name="hms").start()
    return hit[1]


def _dev(serial: str) -> str:
    s = re.sub(r"[^0-9A-Za-z]", "", serial or "")[:3].upper()
    return s or "0"


# messages of the laser and cutting modules (H2 series), found by the English text of the code: PixxelSpool is about
# filament, it never shows them. The filament cutter of the extruders and the fire safety stay.
_TOOL = re.compile(r"laser|cutting (?:module|mat|platform|protection|mode)|cutting module|laser/cutting|blade|birdseye|"
                   r"module connector|engrav|2D production|crafttool|grip cutting mat", re.I)


# … but these stay: fire safety, the filament cutter, the camera's foreign object check, the homing laser and height
# probe of the printer itself, and why a 3D print cannot start while a module is on the toolhead
_KEEP = re.compile(r"fire|flame|extinguish|filament cutter|foreign object|horizontal laser|laser height probe|"
                   r"3D printing task|This is a printing task", re.I)


def text_of(ecode: str, dev: str, lang: str) -> str:
    """The text of one code in this language ("" while the list is still loading)."""
    return _texts(dev, LANGS.get(lang, "en"))["hms" if len(ecode) == 16 else "err"].get(ecode, "")


def for_tool(ecode: str, dev: str) -> bool:
    """A message of the laser or cutting module (decode leaves those out)."""
    return _tool_msg(_texts(dev, "en"), "hms" if len(ecode) == 16 else "err", ecode)


def _tool_msg(en: dict, sec: str, ecode: str) -> bool:
    txt = en[sec].get(ecode, "")
    return bool(txt) and bool(_TOOL.search(txt)) and not _KEEP.search(txt)


# a spool that ran out: the printer reports it in up to three ways at once, and in steps (wait while the rest is purged,
# then "insert a new one" or "switched to another slot"). Per slot (or AMS) only the most telling one is shown
_RUNOUT = re.compile(r"^(07|12|18)(\w\w)(?:2(\d)000002000[15]|2(\d)0000030002|(70)0000020007|(8011|[8C]030)|2(\d)0000030001)$")


def _runout(ecode: str) -> Optional[tuple]:
    """(AMS, slot or "", rank) of a message "filament ran out", the lowest rank says the most; None for others."""
    if ecode == "03008015":         # external spool of the A1
        return "", "", 3
    m = _RUNOUT.match(ecode)
    if not m:
        return None
    ams = m[1] if m[1] == "12" else m[1] + m[2]
    return (ams, m[3] or m[4], 0) if m[3] or m[4] else (ams, "", 2) if m[5] else (ams, "", 3) if m[6] else (ams, m[7], 4)


# loading or unloading the external spool by hand, the printer asks for each step: pull the filament out, push it in,
# does it come out of the nozzle? No error; it comes as an HMS code and as a print error at once
_HAND = re.compile(r"^(?:(?:07|12|18)F[EF](?:800[367]|C0(?:0[3689A]|1[012])|200000020004|700000020003)|12FF8005)$")


def by_hand(ecode: str) -> bool:
    """The printer asks for something while the external spool is loaded or unloaded by hand."""
    return bool(_HAND.match(ecode))


def passing(ecode: str) -> bool:
    """Only a step on the way ("filament ran out, please wait"): what comes of it follows within a minute."""
    r = _runout(ecode)
    return bool(r) and r[2] == 4


def ran_out(hms: list) -> dict:
    """The AMS slots whose spool just ran out, from the raw messages: {code: (AMS unit, slot, switched to another slot)};
    (None, None, False) for an external spool. Messages without a slot are left out: they come with one that has it."""
    out = {}
    for h in hms or []:
        try:
            ecode = f"{int(h.get('attr', 0)):08X}{int(h.get('code', 0)):08X}"
        except (TypeError, ValueError, AttributeError):
            continue
        r = _runout(ecode)
        if not r:
            continue
        if ecode[2:4] in ("FE", "FF"):
            out[ecode] = (None, None, False)
        elif r[1]:
            out[ecode] = ((128 if ecode[:2] == "18" else 0) + int(ecode[2:4], 16), int(r[1]), ecode.endswith("00030002"))
    return out


def _once(msgs: list) -> list:
    """The messages without those that say the same as another one: see _RUNOUT."""
    outs = {m["ecode"]: r for m in msgs if (r := _runout(m["ecode"]))}
    def told(a: tuple) -> bool:
        return any(b[2] < a[2] and (b[0] == a[0] or not a[0]) and (not a[1] or not b[1] or a[1] == b[1]) for b in outs.values())
    msgs = [m for m in msgs if m["ecode"] not in outs or not told(outs[m["ecode"]])]
    hand = [m for m in msgs if by_hand(m["ecode"])]     # one is enough: the print error is the step it waits for now
    return [m for m in msgs if m not in hand[:-1]]


def decode(hms: list, print_error: int, serial: str, lang: str, quiet: bool = False) -> list:
    """Current messages as a list of {code, ecode, text, level, area, quiet, url}. Codes without a text that are only
    "common" or "info", or in SILENT, are left out unless `quiet` (Options: show them as a quiet line)."""
    lang = LANGS.get(lang, "en")
    dev = _dev(serial)
    t = _texts(dev, lang)
    en = t if lang == "en" else _texts(dev, "en")
    out, seen = [], set()
    for h in hms or []:
        try:
            attr, code = int(h.get("attr", 0)), int(h.get("code", 0))
        except (TypeError, ValueError, AttributeError):
            continue
        ecode = f"{attr:08X}{code:08X}"
        if ecode in seen or _tool_msg(en, "hms", ecode):
            continue
        seen.add(ecode)
        text, level = t["hms"].get(ecode, ""), LEVEL.get(code >> 16, "bad")
        # #110: no text and only "common"/"info": the printer itself does not show these (e.g. network codes)
        out.append({"code": "_".join(ecode[i:i + 4] for i in range(0, 16, 4)), "ecode": ecode,
                    "text": text, "level": "info" if by_hand(ecode) else level, "area": AREA.get(ecode[:2], ""),
                    "quiet": not text and (level in ("warn", "info") or ecode in SILENT),
                    "url": LINK.format(ecode=ecode, dev=dev, lang=lang)})
    try:
        pe = int(print_error or 0)
    except (TypeError, ValueError):
        pe = 0
    if pe:
        ecode = f"{pe:08X}"
        if _tool_msg(en, "err", ecode):
            pass
        elif not any(e["ecode"].startswith(ecode[:4]) and e["ecode"].endswith(ecode[4:]) for e in out):
            out.append({"code": f"{ecode[:4]}_{ecode[4:]}", "ecode": ecode, "text": t["err"].get(ecode, ""),
                        "level": "info" if by_hand(ecode) else "bad", "area": AREA.get(ecode[:2], ""), "quiet": False,
                        "url": LINK.format(ecode=ecode, dev=dev, lang=lang)})
    out = _once(out)
    return out if quiet else [m for m in out if not m["quiet"]]
