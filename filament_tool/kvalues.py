"""Flow dynamics ("K value", pressure advance) of the spools.

The printer keeps a table of profiles per nozzle diameter, each for one filament (filament_id); every slot uses one of
them (cali_idx, -1: the filament's default). PixxelSpool shows and changes it per slot and remembers it per spool
(spools.k_profile, by the profile's name, which stays when the printer renumbers its table). When that spool comes
into a slot again, the printer gets the same profile again. Printers with one nozzle only: on the H2 series a profile
belongs to a nozzle and an extruder each, which is not done here yet.
"""
from __future__ import annotations

import json
import logging
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from typing import Optional

from . import bambu, db

log = logging.getLogger(__name__)

SETTLE_S = 60               # so long after a spool came in, the printer still picks a profile itself: that is no choice of the user
_seen: dict = {}            # (printer id, slot number) -> (spool id, cali_idx, when it came in) at the last look
_tried: set = set()         # (printer id, slot number, spool id): given back once, not again and again
_later: set = set()         # the same, came in while a print ran: given back once it is over
_lock = threading.Lock()
_work = ThreadPoolExecutor(max_workers=1, thread_name_prefix="kvalues")


def _print(t) -> dict:
    return t.snapshot().get("print") or {}


def can(t) -> bool:
    return bool(t) and bambu.one_nozzle(_print(t))


def slot(t, gid: int) -> dict:
    """What a slot uses and what it could use: {filament_id, cali_idx, k, profiles: [{cali_idx, name, k}]} (the
    printer's profiles for the filament in it)."""
    p = _print(t)
    tray = bambu.tray_at(p, gid)
    fid = tray.get("tray_info_idx") or ""
    rows = [r for r in t.k_table() if r["filament_id"] == fid] if fid else []
    return {"filament_id": fid, "cali_idx": int(bambu._f(tray.get("cali_idx"), -1)), "k": bambu._f(tray.get("k")),
            "nozzle": bambu.nozzle_dia(p), "profiles": sorted(rows, key=lambda r: r["name"].lower())}


def remember(conn, spool_id: int, prof: Optional[dict], nozzle: str) -> None:
    """The profile a spool printed with (None: the default)."""
    conn.execute("UPDATE spools SET k_profile = ? WHERE id = ?",
                 (json.dumps({"name": prof["name"], "filament_id": prof["filament_id"], "k": prof["k"], "nozzle": nozzle}) if prof else None,
                  spool_id))


def remembered(raw: Optional[str]) -> Optional[dict]:
    try:
        d = json.loads(raw) if raw else None
        return d if isinstance(d, dict) and d.get("name") and d.get("filament_id") else None
    except ValueError:
        return None


def look(pid: str, t, give: bool = True) -> None:
    """After the slots changed, in the background: a spool that came into a slot gets its profile back; a profile changed
    for a spool that stays (on the printer, in Bambu Studio or here) is remembered for it. give: the printer may be controlled."""
    if can(t) and t.state.get("status") == "connected":
        _work.submit(_look, pid, t, give and not bambu.signed(_print(t)))


def _look(pid: str, t, give: bool = True) -> None:
    try:
        p = _print(t)
        printing = bambu.job(t.snapshot())["state"] in ("prepare", "running", "pause", "slicing")
        with db.session() as conn:
            spools = {r["ams_slot"]: dict(r) for r in conn.execute(
                "SELECT id, ams_slot, k_profile FROM spools WHERE printer_id = ? AND ams_slot IS NOT NULL AND status = 'in_use'", (pid,))}
        for tray in bambu.ha_trays(t.snapshot()):
            gid = int(tray["entity"].split(":")[1])
            sp, idx, fid = spools.get(tray["name"]), tray.get("cali_idx", -1), tray.get("filament_id") or ""
            with _lock:
                first, before = (pid, gid) not in _seen, _seen.get((pid, gid))
                came = before[2] if before and sp and before[0] == sp["id"] else time.monotonic()
                _seen[(pid, gid)] = (sp["id"], idx, came) if sp and fid else None
                if before and (not sp or before[0] != sp["id"]):
                    _later.discard((pid, gid, before[0]))
                    _tried.discard((pid, gid, before[0]))   # taken out: given back again next time it comes in
            if first or not sp or not fid:          # the first look after the start: only noted
                continue
            mem = remembered(sp["k_profile"])
            slot_ = (pid, gid, sp["id"])
            if not before or before[0] != sp["id"] or slot_ in _later and not printing:         # this spool came into the slot now
                (_later.add if printing else _later.discard)(slot_)
                if not mem or mem["filament_id"] != fid or mem["nozzle"] != bambu.nozzle_dia(p) or printing or not give or slot_ in _tried:
                    continue
                row = next((r for r in t.k_table() if r["filament_id"] == fid and r["name"] == mem["name"]), None)
                if row and row["cali_idx"] != idx:
                    _tried.add(slot_)
                    r = t.control("ksel", {"gid": gid, "cali_idx": row["cali_idx"]})
                    log.info("Flow dynamics of a spool given back on %s: %s", bambu.name_of(pid), "ok" if r["ok"] else r["reason"])
            elif before[1] != idx and time.monotonic() - came > SETTLE_S:     # the same spool, another profile: remember it
                row = next((r for r in t.k_table() if r["cali_idx"] == idx and r["filament_id"] == fid), None) if idx != -1 else None
                if idx != -1 and not row or idx == -1 and mem and mem["nozzle"] != bambu.nozzle_dia(p):    # another nozzle: no choice
                    continue
                with db.session() as conn:
                    remember(conn, sp["id"], row, bambu.nozzle_dia(p))
    except Exception as e:      # noqa: BLE001 - a convenience, never in the way of the stock sync
        log.info("Flow dynamics (%s): %s", bambu.name_of(pid), e)
