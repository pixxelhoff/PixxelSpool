"""PixxelScale: a spool holder that weighs the spool on it and reads its tag (firmware/esphome-reader/pixxelscale.yaml).

To PixxelSpool it is a wireless reader (wireless_reader.py) with a weight. It stands alone (a spool is weighed on it and
put away again) or is the external spool holder of a printer ("at" in its entry). What happens here:

- a spool was scanned and hangs steady (/api/wreader/weight, arrived): its rest is entered. At a printer the spool is
  assigned to the external holder; the one that was there before is to be put back
- with every hello (heard): taken off -> no longer at the holder, to put back; while it hangs there the rest in the
  books follows the scale, but never during a print: a print is counted off at its end, so the scale only corrects what
  is left a minute later
- at the holder of a printer the filament pulls on the spool as long as it is loaded (up to 25 g, depending on how
  steeply it runs off): then the scale is no weight. The books take its weight when it is hung on before loading, and
  once more a minute after the filament was unloaded
- per scale: "auto" off = the weight is only shown and waits for "Take it"; heavier than in the books by
  "ask_g" or more = PixxelSpool asks first (a spool only gets lighter: it rubs, an end cap is missing, something hangs on
  it). "popup": the pages show a window when a spool was weighed, else a short note. A weight taken can be undone
- a spool without a tag, assigned by hand to the holder the scale stands at, gets the weight as well
- orders from the setup window (zero, calibrate) and the live weight for it
"""
from __future__ import annotations

import logging
import threading
import time
from typing import Callable, Optional

from . import amsmatch, brands, db, logic, settings, wireless_reader

log = logging.getLogger("scale")
QUIET_S = 15 * 60       # weighed again within this time: no new history entry and no note (only the rest changes)
GONE_G = 60             # lighter than this nothing hangs on it (as in the firmware)
OFF_S = 15              # empty this long = the spool was taken off (shorter: only lifted)
SETTLE_S = 60           # on its own, after a print: first its grams are counted off, then the scale has the last word
OTHER_G = 25            # without a tag: this much heavier or lighter than before is another spool
OTHER_PULL_G = 60       # ... while the pull of the filament just unloaded is still in the last weight
LOAD_G = 50             # zeroed with more than this on it: the zero point is wrong
HEAVY_G = 200           # this much heavier than a full spool (or 20 %, if that is more): that weight is wrong
STEPS = (1, 5, 10)      # per scale (reader["step"]): what is left is shown and entered in these steps, smaller differences are no news
STEP_G = 5              # the default: the same spool hung up again is a few grams off, finer it only looks
ORDER_S = 60            # an order the scale did not carry out by then has failed
WATCH_S = 20            # a window shows the live weight: the scale says hello every second (renewed while it is open)
ASKS = (10, 15, 25, 50) # per scale (reader["ask_g"]): this much heavier than in the books, PixxelSpool asks before it takes it
ASK_G = 15              # the default: the scale is good to a gram or two, the books after a print to a few grams
PENDING_S = 5 * 60       # a weight that waits can still be taken this long after the spool was taken off
UNDO_S = 15 * 60        # a weight taken can be undone this long (as long as nothing else changed the spool)

_lock = threading.RLock()
_st: dict = {}          # scale id -> {"empty_since", "printed_at", "order", "watch_until", "why", "told", "unloaded_at",
                        #   "pending" (a weight not taken yet), "kept" (one the user did not want), "undo"} (not saved)
_last: dict = {}        # spool id -> when a scale last wrote a history entry for it
# set by api/readers.py
broadcast: Callable[[dict], None] = lambda msg: None
printing: Callable[[str], bool] = lambda pid: False                 # a print runs on this printer
loaded: Callable[[dict], Optional[bool]] = lambda at: None          # the filament of this holder sits in a nozzle (None: not known)
on_assigned: Callable[[dict], None] = lambda tray: None             # tell the printer what hangs there
on_hung: Callable[[int], None] = lambda spool_id: None              # a scan on the scale is not one for the AMS


def _state(rid: str) -> dict:
    return _st.setdefault(rid, {})


def _pulled(at: Optional[dict]) -> bool:
    """The printer pulls on the spool at this holder: it prints, or the filament is loaded."""
    return bool(at) and (printing(at["printer"]) or loaded(at) is True)


def _seat(at: Optional[dict]) -> Optional[dict]:
    return {"name": at["slot"], "printer": at["printer"]} if at else None


# ---------------------------------------------------------------- the holder of a printer

def _release(conn, at: dict, keep: Optional[int] = None) -> list:
    """Spools PixxelSpool has at this holder are no longer there: to be put back, as when the AMS reports a slot empty."""
    gone = [r["id"] for r in conn.execute("SELECT id FROM spools WHERE ams_slot = ? AND printer_id = ? AND status != 'empty'",
                                          (at["slot"], at["printer"])) if r["id"] != keep]
    for sid in gone:
        amsmatch.taken_out(conn, sid)
    return gone


def _seated(conn, at: dict) -> Optional[int]:
    r = conn.execute("SELECT id FROM spools WHERE ams_slot = ? AND printer_id = ? AND ams_bound = 1 AND status != 'empty'",
                     (at["slot"], at["printer"])).fetchone()
    return r["id"] if r else None


def _seat_spool(conn, at: dict, sid: int) -> bool:
    """The spool hangs at this holder now. True when that is news to PixxelSpool."""
    sp = logic.get_spool(conn, sid)
    if sp["status"] == "empty" or (sp["ams_slot"] == at["slot"] and sp["printer_id"] == at["printer"]):
        return False
    _release(conn, at, keep=sid)
    if sp["ams_slot"]:          # came straight from an AMS slot or another holder
        amsmatch.taken_out(conn, sid)
    amsmatch.assign_ams(conn, _seat(at), sid)
    return True


# ---------------------------------------------------------------- weight -> rest

def auto(r: dict) -> bool:
    return r.get("auto") is not False


def ask_g(r: dict) -> int:
    return r["ask_g"] if r.get("ask_g") in ASKS else ASK_G


def _spool_brief(sp: dict) -> dict:
    return {k: sp.get(k) for k in ("id", "line", "brand", "color_name", "name_en", "name_de", "hex", "colors", "is_refill", "slot_id", "ams_slot")}


_UNDO_COLS = ("remain_pct", "weighed", "weighed_off", "measured_g", "measured_at", "opened_at", "ran_out", "ran_g", "updated_at")


def weigh(r: dict, sid: int, grams, quiet: bool = False, at: Optional[dict] = None, force: bool = False, show: bool = False) -> dict:
    """The weight of a scale as the rest of this spool, as if weighed by hand. {"rest_g", "pct", "place"} or
    {"weigh": why not}. at: it was just hung on this holder (the pages say so). Not taken while "auto" is off for this
    scale ("manual") or when it is clearly heavier than in the books ("heavier"): it waits in "pending" for take().
    force: the user said to take it. show: it was just hung up, the pages say so even if it was weighed a moment ago."""
    show = show or bool(at)
    quiet = quiet or time.time() - _last.get(sid, 0) < QUIET_S
    st = _state(r["id"])
    try:
        with db.session(write=True) as conn:
            sp = logic.get_spool(conn, sid)
            if sp["status"] == "empty":
                return {"weigh": "empty"}
            if _too_heavy(sp, grams):
                return {"weigh": "too heavy"}
            tare, net = brands.tare_g(sp), brands.net_g(sp)
            if grams >= tare:
                grams = tare + step_g(r) * round((grams - tare) / step_g(r))
            grams = int(round(grams))
            if grams < tare:
                return {"weigh": "too light"}
            rest, before = grams - tare, None if sp["remain_pct"] is None else int(round(net * float(sp["remain_pct"]) / 100))
            kept = st.get("kept")
            if not force and kept and kept["spool"] == sid and abs(kept["g"] - grams) < max(5, step_g(r)):
                return {"weigh": "kept"}       # the user said no to this weight (or undid it): not again until it changes
            why = None if force else "manual" if not auto(r) else "heavier" if before is not None and rest - before >= ask_g(r) else None
            if why:
                new = st.get("pending") is None or st["pending"]["spool"] != sid or st["pending"]["why"] != why
                st["pending"] = {"spool": sid, "g": grams, "rest_g": rest, "pct": max(0, min(100, round(rest * 100 / net))), "before_g": before, "why": why}
                if new and (show or not quiet):
                    broadcast({"type": "weighed", "scale": r["id"], "state": why, "spool": _spool_brief(sp), "rest_g": rest,
                               "pct": st["pending"]["pct"], "before_g": before, "by": r["name"], "at": at, "popup": r.get("popup") is not False})
                return {"weigh": why}
            old = None if quiet and not show else dict(conn.execute(f"SELECT {', '.join(_UNDO_COLS)} FROM spools WHERE id = ?", (sid,)).fetchone())
            last = lambda: [conn.execute(f"SELECT COALESCE(MAX(id), 0) FROM {t}").fetchone()[0] for t in ("usage", "events")]
            was = last() if old else None
            w = brands.weigh(conn, sid, grams, quiet=quiet)
            if old:
                st["undo"] = {"spool": sid, "cols": old, "after": was, "upto": last(), "until": time.time() + UNDO_S, "rest_g": w["rest_g"]}
    except logic.InventoryError as e:       # lighter than its empty spool: that weight is wrong
        if not quiet:
            log.info("Scale %s: weight not taken (%s)", r["name"], e)
        return {"weigh": "too light"}
    st.pop("pending", None)
    sp = w["spool"]
    if not quiet:
        _last[sid] = time.time()
    if show or not quiet:
        broadcast({"type": "weighed", "scale": r["id"], "state": "taken", "spool": _spool_brief(sp), "rest_g": w["rest_g"], "pct": w["pct"],
                   "before_g": before, "by": r["name"], "at": at, "popup": r.get("popup") is not False, "undo": bool(old)})
    broadcast({"type": "changed"})
    return {"rest_g": w["rest_g"], "pct": w["pct"], "place": sp.get("slot_id") or sp.get("ams_slot") or ""}


def _pending(rid: str) -> Optional[dict]:
    p = _state(rid).get("pending")
    return p if p and time.time() < p.get("until", time.time() + 1) else None


def take(rid: str, sid: Optional[int] = None) -> dict:
    """The user takes the weight that waits (auto off, or heavier than in the books). sid: the spool the page showed."""
    with _lock:
        r, st = _scale(rid), _state(rid)
        p = _pending(rid)
        if not p or sid and p["spool"] != sid:
            raise ValueError("There is no weight waiting")
        st.pop("kept", None)
        out = weigh(r, p["spool"], p["g"], quiet=False, force=True)
        st["why"] = out.get("weigh")
    wireless_reader.changed()
    return out


def keep_books(rid: str, sid: Optional[int] = None) -> None:
    """The user keeps what the books say: this weight is not asked again (until the spool hangs differently)."""
    with _lock:
        st = _state(rid)
        if sid and (st.get("pending") or {}).get("spool") not in (None, sid):
            return          # another spool hangs there by now
        p = st.pop("pending", None)
        if p:
            st["kept"] = {"spool": p["spool"], "g": p["g"]}
        if st.get("why") in ("manual", "heavier"):
            st.pop("why")
    wireless_reader.changed()


def undo(rid: str, sid: Optional[int] = None) -> dict:
    """The weight just taken goes back out of the books: the spool is as before, its history entry is gone."""
    with _lock:
        r, st = _scale(rid), _state(rid)
        u = st.get("undo")
        if not u or time.time() > u["until"] or sid and u["spool"] != sid:
            raise ValueError("This weight can no longer be undone")
        with db.session(write=True) as conn:
            sp = logic.get_spool(conn, u["spool"])
            if sp["remain_pct"] is None or abs(brands.net_g(sp) * float(sp["remain_pct"]) / 100 - u["rest_g"]) > 2:
                raise ValueError("The spool has changed since, nothing was undone")
            cols = u["cols"]
            conn.execute(f"UPDATE spools SET {', '.join(k + ' = ?' for k in cols)} WHERE id = ?", (*cols.values(), u["spool"]))
            # its history entries, also "opened" (a trigger writes it when a spool gets its first weight below 98 %)
            for t, extra in (("usage", ""), ("events", " AND action IN ('weighed', 'opened')")):
                i = ("usage", "events").index(t)
                conn.execute(f"DELETE FROM {t} WHERE spool_id = ? AND id > ? AND id <= ?{extra}", (u["spool"], u["after"][i], u["upto"][i]))
        st.pop("undo")
        st["kept"] = {"spool": u["spool"], "g": int(round(u["rest_g"] + brands.tare_g(sp)))}
        _last.pop(u["spool"], None)
        log.info("Scale %s: weight undone", r["name"])
    broadcast({"type": "changed"})
    wireless_reader.changed()
    return {"ok": True}


def set_weighing(rid: str, auto_on=None, popup=None, ask=None) -> None:
    """Per scale: take the weight by itself, show a window when weighed, ask from this much heavier on."""
    if ask is not None and ask not in ASKS:
        raise ValueError("Unknown limit")
    with _lock:
        r = _scale(rid)
        ch = {k: v for k, v in (("auto", auto_on), ("popup", popup), ("ask_g", ask)) if v is not None}
        wireless_reader.keep(r, **ch)
        st = _state(rid)
        if auto_on is True and st.get("pending", {}).get("why") == "manual":
            st.pop("pending")
            if st.get("why") == "manual":
                st.pop("why")
    wireless_reader.changed()


def _too_heavy(sp: dict, grams: float) -> bool:
    net = brands.net_g(sp)
    return grams - brands.tare_g(sp) - net > max(HEAVY_G, net / 5)


def _off_by(sid: int, grams: float, step: int = STEP_G) -> Optional[float]:
    """Grams between the rest in the books and the scale (0: nothing to correct, None: the spool is marked as empty)."""
    with db.session() as conn:
        sp = logic.get_spool(conn, sid)
    if sp["status"] == "empty":
        return None
    net, tare = brands.net_g(sp), brands.tare_g(sp)
    if sp["remain_pct"] is None or _too_heavy(sp, grams) or grams < tare:      # weigh() says what is wrong
        return net
    rest = max(0.0, min(float(net), grams - tare))
    off = abs(rest - net * float(sp["remain_pct"]) / 100)
    return off if off >= max(3, step, net / 400) else 0


# ---------------------------------------------------------------- calls from the scale

def ready(r: dict) -> bool:
    """Set up and its load cell answers, as far as known: only then it sends the weight of a scanned spool."""
    st = wireless_reader.state(r["id"])
    cal = st.get("calibrated")
    return not r.get("zero_off") and st.get("cell") in (None, "ok") and (r.get("cal") if cal is None else cal) is not False


def valid(grams) -> bool:
    return isinstance(grams, (int, float)) and not isinstance(grams, bool) and grams == grams and 0 <= grams <= 20000


def _hang(r: dict, sid: int, grams, quiet: bool = False, show: bool = True) -> dict:
    at, st, news = r.get("at"), _state(r["id"]), False
    if at:
        try:
            with db.session(write=True) as conn:
                news = _seat_spool(conn, at, sid)
            if news:
                on_assigned(_seat(at))
                broadcast({"type": "changed"})
        except logic.InventoryError as e:
            log.info("Scale %s: spool not assigned (%s)", r["name"], e)
    on_hung(sid)
    if at and loaded(at) is True:       # hung on with the filament loaded (or found so): its weight comes once it is unloaded
        st["why"], st["unloaded_at"] = "loaded", None
        return {"weigh": "loaded"}
    out = weigh(r, sid, grams, quiet, at if news else None, show=show and not quiet)
    st["why"] = out.get("weigh")
    return out


def arrived(r: dict, uid: str, tag: dict, grams) -> dict:
    """The spool scanned before hangs on the scale and its weight is steady."""
    if not valid(grams):
        return {"weigh": "invalid"}
    if r.get("zero_off"):
        return {"weigh": "zero"}
    tray = tag.get("tray_uid") or ""
    with _lock:
        sid = _by_tag(tray)
        _state(r["id"]).pop("empty_since", None)
        at, on = r.get("at"), r.get("on") or {}
        if at and sid and on.get("uid") == uid and on.get("spool") == sid and _pulled(at):
            return {"weigh": "loaded"}          # read again while the filament is loaded: its pull is no weight, a print is counted off at its end
        fresh = on.get("uid") != uid or on.get("spool") != sid      # else its tag was only read again while it hangs there
        wireless_reader.keep(r, on={"uid": uid, "tray": tray, "spool": sid, "g": int(round(grams))})
        out = _hang(r, sid, grams, show=fresh) if sid else {"weigh": "no spool"}      # a new one: as soon as it is stored (heard)
    wireless_reader.changed()
    return out


def _by_tag(tray: str, uid: str = "") -> Optional[int]:
    if not (tray or uid):
        return None
    with db.session() as conn:
        row = conn.execute("SELECT id FROM spools WHERE tray_uid = ? OR ? != '' AND (tag_uid = ? OR tray_uid = 'NFC-' || ?)", (tray, uid, uid, uid)).fetchone()
    return row["id"] if row else None


def heard(r: dict, p: dict) -> dict:
    """What a hello of the scale says about the spool on it. Returns what its answer holds besides the usual."""
    with _lock:
        st = _state(r["id"])
        before = _shown(r)
        _order_result(r, st, p)
        if not r.get("zero_off") and settings.load().get("setup_done") and p.get("calibrated") is True and p.get("cell") == "ok":
            try:
                _follow(r, st, p)
            except logic.InventoryError as e:       # the spool was deleted meanwhile
                log.info("Scale %s: %s", r["name"], e)
                wireless_reader.keep(r, on=None)
        out = {}
        order = st.get("order")
        if order and order["state"] == "waiting":
            out["scale"] = {"id": order["id"], "do": order["do"], **({"g": order["g"]} if order["g"] else {})}
        if st.get("watch_until", 0) > time.time():
            out["fast"] = WATCH_S
        news = _shown(r) != before
    if news:
        wireless_reader.changed()
    return out


def _follow(r: dict, st: dict, p: dict) -> None:
    now, at, on = time.time(), r.get("at"), r.get("on")
    if at and printing(at["printer"]):
        st["printed_at"] = now
    pulled, ld = _pulled(at), loaded(at) if at else None
    # unloaded_at: None while the filament is loaded, then when it was unloaded, until the scale has corrected the books.
    # Only where the printer says what is loaded: elsewhere the filament may still be loaded after a print
    if pulled and st.pop("pending", None):      # a weight from before the print is no longer what is left: asked anew once unloaded
        if st.get("why") in ("manual", "heavier"):
            st.pop("why")
    if ld is True:
        st["unloaded_at"] = None
        if on and on.get("spool") and st.get("why") in (None, "loaded"):
            st["why"] = "loaded"
    elif ld is False and st.get("unloaded_at", 0) is None:
        st["unloaded_at"] = now
        if st.get("why") == "loaded":
            st.pop("why")
    if p.get("on") is not True:
        # the printer pulling the filament lifts the spool for moments: empty only counts with a steady, light weight
        g = p.get("grams")
        if on and (p.get("steady") is not True or not isinstance(g, (int, float)) or g >= GONE_G):
            st.pop("empty_since", None)
            return
        st.setdefault("empty_since", now)
        if on and now - st["empty_since"] >= OFF_S:
            _taken_off(r)
        return
    st.pop("empty_since", None)
    g = p.get("grams")
    if p.get("steady") is not True or not valid(g):
        return
    idle, uid = now - st.get("printed_at", 0) >= SETTLE_S, str(p.get("uid") or "").upper()
    if uid and (not on or on.get("uid") != uid):        # its weight is on the way (arrived); paired anew: it does not come again
        sid = _by_tag("", uid)
        if sid:
            wireless_reader.keep(r, on={"uid": uid, "tray": "", "spool": sid, "g": int(round(g))})
            _hang(r, sid, g)
        return
    other = OTHER_PULL_G if "unloaded_at" in st else OTHER_G
    if on and not uid and not pulled and (g - on["g"] >= other or on["g"] - g >= other and idle):
        # loading and unloading change the weight by up to 25 g at once: that is no other spool
        _taken_off(r)       # swapped without its tag being read: which one hangs there now is not known
        on = r.get("on")
    if on and on["spool"] is None and on["tray"]:      # a new spool: stored meanwhile
        sid = _by_tag(on["tray"])
        if sid:
            on = {**on, "spool": sid}
            _hang(r, sid, g)
    elif not on and at:                                 # no tag: the spool assigned by hand to this holder
        with db.session() as conn:
            sid = _seated(conn, at)
        if sid:
            on = {"uid": "", "tray": "", "spool": sid, "g": g}
            _hang(r, sid, g)
    # at the holder of a printer only the weight it was hung on with counts: once the printer loads the filament it pulls
    # on the spool, the scale shows that pull and not what is left. From then on the prints are counted off,
    # until the filament is unloaded again: a minute later the scale corrects the books once
    elif on and on["spool"] and idle and not pulled and (not at or (unl := st.get("unloaded_at")) and now - unl >= SETTLE_S) \
            and (off := _off_by(on["spool"], g, step_g(r))) is not None:
        if at:
            st.pop("unloaded_at", None)
        if not off:
            st.pop("why", None)
            st.pop("pending", None)
        elif at and _not_here(at, on["spool"]):           # assigned elsewhere or put away by hand: that counts
            on = None
        else:
            st["why"] = weigh(r, on["spool"], g, quiet=True).get("weigh")
            if at:
                log.info("Scale %s: weight taken after the filament was unloaded", r["name"])
    if on != r.get("on") or on and abs(on["g"] - g) >= 3:
        wireless_reader.keep(r, on={**on, "g": int(round(g))} if on else None)


def _not_here(at: dict, sid: int) -> bool:
    with db.session() as conn:
        return _seated(conn, at) != sid


def _taken_off(r: dict) -> None:
    on, at = r.get("on"), r.get("at")
    if at and on and on["spool"]:
        with db.session(write=True) as conn:
            if _seated(conn, at) == on["spool"]:
                amsmatch.taken_out(conn, on["spool"])
        broadcast({"type": "changed"})
    for k in ("why", "unloaded_at", "kept"):
        _state(r["id"]).pop(k, None)
    if p := _pending(r["id"]):      # weighed and put away: the question is still open for a while
        p.setdefault("until", time.time() + PENDING_S)
    wireless_reader.keep(r, on=None)


# ---------------------------------------------------------------- setting it up

def order(rid: str, do: str, g=None, empty: bool = False) -> dict:
    """Zero the empty scale, or calibrate it with a known weight on it. It carries it out with its next hello.
    empty: the user looked, nothing hangs on it although it shows a weight (a new ring, the zero point moved)."""
    if do not in ("zero", "calibrate"):
        raise ValueError("Unknown order")
    if do == "calibrate" and not (valid(g) and 100 <= g <= 5000):
        raise ValueError("Enter a weight between 100 and 5000 g")
    with _lock:
        r = _scale(rid)
        st = _state(rid)
        if not wireless_reader.online(rid):
            raise ValueError("The scale is not reachable right now")
        # a scale that was set up before still shows a weight: something hangs on it. With a wrong zero point it shows
        # about 0 while that still hangs there, and far less once it is gone
        g0, off = wireless_reader.state(rid).get("grams"), bool(r.get("zero_off"))
        known = off or (r.get("cal") and g0 is not None)
        loaded = bool(known) and not empty and (g0 is None or g0 > (-LOAD_G if off else LOAD_G))
        st["order"] = {"loaded": loaded, "id": max(int(time.time()), (st.get("order") or {}).get("id", 0) + 1), "do": do, "g": int(round(g)) if do == "calibrate" else 0,
                       "at": time.time(), "state": "waiting"}
    return live(r["id"])


def _order_result(r: dict, st: dict, p: dict) -> None:
    o = st.get("order")
    if not o or o["state"] != "waiting":
        return
    if p.get("ack") == o["id"]:
        o["state"] = "ok" if p.get("ack_ok") is True else "failed"
        wrong = True if o["do"] == "zero" and o["loaded"] else None
        if o["state"] == "ok" and r.get("zero_off") != wrong:      # not ready until it is zeroed empty or calibrated
            wireless_reader.keep(r, zero_off=wrong)
    elif time.time() - o["at"] > ORDER_S:
        o["state"] = "failed"


def _scale(rid: str) -> dict:
    r = wireless_reader.entry(rid)
    if r is None or r.get("kind") != "scale":
        raise KeyError(rid)
    return r


def step_g(r: dict) -> int:
    return r["step"] if r.get("step") in STEPS else STEP_G


def set_step(rid: str, step: int) -> None:
    """How finely this scale shows and enters what is left (STEPS); how it measures stays the same."""
    if step not in STEPS:
        raise ValueError("Unknown accuracy")
    with _lock:
        wireless_reader.keep(_scale(rid), step=step)
    wireless_reader.changed()


def live(rid: str) -> dict:
    """The weight right now, for a window that shows it; from now on the scale reports every second."""
    with _lock:
        r = _scale(rid)
        st = _state(rid)
        st["watch_until"] = time.time() + WATCH_S
        o = st.get("order")
        if o and o["state"] == "waiting" and time.time() - o["at"] > ORDER_S:
            o["state"] = "failed"
    out = next(x for x in wireless_reader.listing()["readers"] if x["id"] == r["id"])
    out["order"] = {"do": o["do"], "state": o["state"]} if o else None
    return out


def place(rid: str, at: Optional[dict]) -> None:
    """Where the scale stands: {"printer", "slot"} (its external spool holder) or None (on its own)."""
    with _lock:
        r = _scale(rid)
        old, on = r.get("at"), r.get("on")
        if at == old:
            return
        if old and on and on["spool"]:
            with db.session(write=True) as conn:        # it did not move in the books of the printer, the scale did
                if _seated(conn, old) == on["spool"]:
                    amsmatch.unbind_back(conn, on["spool"])
        for other in wireless_reader.entries():
            if at and other["id"] != rid and other.get("at") == at:        # one scale per holder
                wireless_reader.keep(other, at=None)
        wireless_reader.keep(r, at=at)
        _state(rid).pop("printed_at", None)
        if at and on and on["spool"] and valid(on.get("g")):
            _hang(r, on["spool"], on["g"], quiet=True)
    wireless_reader.changed()
    broadcast({"type": "changed"})


def _shown(r: dict) -> tuple:
    return (str(r.get("on")), _state(r["id"]).get("why"), r.get("zero_off"), str(_state(r["id"]).get("pending")))


# ---------------------------------------------------------------- for the pages

def about(r: dict) -> dict:
    """What the list of readers shows about a scale: where it stands, what hangs on it."""
    on = r.get("on") or {}
    st = _state(r["id"])
    pend = st.get("pending") if st.get("pending") and st["pending"]["spool"] == on.get("spool") else None
    out = {"at": r.get("at"), "spool": on.get("spool"), "spool_new": bool(on and not on.get("spool")), "why": st.get("why"),
           "auto": auto(r), "popup": r.get("popup") is not False, "ask_g": ask_g(r), "asks": list(ASKS),
           "pending": {k: pend[k] for k in ("rest_g", "pct", "before_g", "why")} if pend else None,
           "step": step_g(r), "rest_g": None, "spool_name": "", "hex": None, **({"zero_off": True, "calibrated": False} if r.get("zero_off") else {})}
    if on.get("spool"):
        with db.session() as conn:
            try:
                sp = logic.get_spool(conn, on["spool"])
            except logic.InventoryError:
                return {**out, "spool": None}
        out.update(tare_g=brands.tare_g(sp), net_g=brands.net_g(sp), spool_name=sp["line"], hex=sp["hex"],
                   color={k: sp.get(k) for k in ("color_name", "name_en", "name_de", "brand", "colors")})
    return out


wireless_reader.scale_about = about
