"""Notifications (the bell): collect events with history and read/unread state.

Texts are stored as an English template plus arguments ({0}, {1} …) and translated in the browser.
Every notification has a key; the same key is never reported twice. New notifications are also sent as push.
"""
from __future__ import annotations

import json
import logging
import re
import threading
import time
from datetime import date, datetime
from typing import Callable, Optional

from . import bambu, db, drying, insights, logic, push, settings, shoplist, spareparts

log = logging.getLogger(__name__)

KEEP_DAYS = 90
CHECK_EVERY = 30        # seconds
BACK_S = 60      # a hidden printer message gone this long shows up again when it comes back (right after the start it is missing for a moment)
HAND_S = 15 * 60         # steps of loading a spool by hand this close belong together: one note
HAND_GONE_S = 60         # ... and it goes when the printer has not asked for this long
AWAY_S = 12 * 3600      # a printer message gone this long may be told again
TOGETHER = 90           # seconds: an error message and a pause this close belong together
LATE_WAITS = (30, 120, 600)     # seconds before each attempt to read a print file after the print
MORNING = 8             # what went wrong at night is reported from this hour on
EVENING = 22            # no shopping hints after this hour
MIN_EVERY = 600         # seconds between two looks at the minimum stock
ROOM_MINUTES = 10       # the room air has to be bad for this long
INVOICE_AFTER = 7       # days after an order without its shop invoice: remind to add it
INVOICE_UNTIL = 45      # older orders are not reminded of any more (also those from before this notice existed)
BUSY, ENDS = ("prepare", "slicing", "running", "pause"), ("finish", "failed")


def add(kind: str, key: str, title: str, args: Optional[list] = None, level: str = "info", link: str = "",
        push_too: bool = True, printer: str = "") -> bool:
    """Store a new notification. Returns False if the key already exists. push_too=False: only in the bell.
    printer: the push through Home Assistant shows what its camera sees now."""
    with db.session() as conn:
        cur = conn.execute("INSERT OR IGNORE INTO notices (kind, key, level, title, args, link) VALUES (?, ?, ?, ?, ?, ?)",
                           (kind, key, level, title, json.dumps(args or [], ensure_ascii=False), link))
        new = cur.rowcount > 0
    if new and push_too:
        push.notify(kind, title, args, level, link, key, printer)
    if new:
        try:
            from . import clocks
            clocks.noticed(kind, key, title, args or [], level, link)
        except Exception:
            log.exception("clock notice")
    return new


def _unnamed() -> str:
    """What a print without a name is called."""
    return {"de": "Druck", "es": "Impresión", "fr": "Impression"}.get(settings.lang(), "Print")


def known(like: str) -> bool:
    """Is there a notice whose key looks like this (SQL LIKE)?"""
    with db.session() as conn:
        return conn.execute("SELECT 1 FROM notices WHERE key LIKE ? LIMIT 1", (like,)).fetchone() is not None


def remember(kind: str, key: str, title: str, args: Optional[list] = None) -> bool:
    """DRU-9: note an event only to know it later (also after a restart), not shown in the bell. False if it was
    noted before."""
    with db.session() as conn:
        cur = conn.execute("INSERT OR IGNORE INTO notices (kind, key, title, args, read, hidden) VALUES (?, ?, ?, ?, 1, 1)",
                           (kind, key, title, json.dumps(args or [], ensure_ascii=False)))
        return cur.rowcount > 0


def listing(limit: int = 60) -> dict:
    with db.session() as conn:
        rows = [dict(r) for r in conn.execute("SELECT * FROM notices WHERE hidden = 0 ORDER BY id DESC LIMIT ?", (limit,))]
        unread = conn.execute("SELECT COUNT(*) FROM notices WHERE read = 0 AND hidden = 0").fetchone()[0]
    for r in rows:
        try:
            r["args"] = json.loads(r["args"] or "[]")
        except ValueError:
            r["args"] = []
    return {"unread": unread, "items": rows}


# ---------------------------------------------------------------- messages of the printers, switched off one by one
MSG_SHOWN = 10
MSG_DAYS = 7         # ... and how often each one came in this many days


def muted() -> set:
    with db.session() as conn:
        return {r["ecode"] for r in conn.execute("SELECT ecode FROM printer_msgs WHERE off = 1")}


def hidden(pid: str) -> set:
    """Messages of this printer that are hidden until the printer takes them back."""
    with db.session() as conn:
        return {r["ecode"] for r in conn.execute("SELECT ecode FROM printer_msgs_hidden WHERE printer = ?", (pid,))}


def set_hidden(pid: str, ecode: str, on: bool) -> None:
    with db.session() as conn:
        if on:
            conn.execute("INSERT OR IGNORE INTO printer_msgs_hidden (printer, ecode) VALUES (?, ?)", (pid, ecode))
        else:
            conn.execute("DELETE FROM printer_msgs_hidden WHERE printer = ? AND ecode = ?", (pid, ecode))


def saw_message(m: dict, dev: str, pid: str, first: bool = False) -> None:
    """A printer shows this message (hms.decode): remembered with its time, so it can be switched off later.
    first: PixxelSpool just started, the message may be the one it already noted before."""
    with db.session() as conn:
        _seed_messages(conn)
        if first and conn.execute("SELECT 1 FROM printer_msgs WHERE ecode = ?", (m["ecode"],)).fetchone():
            return
        old = conn.execute("SELECT * FROM printer_msgs WHERE ecode = ?", (m["ecode"],)).fetchone()
        days, today = _msg_days(conn, old) if old else {}, time.strftime("%Y-%m-%d")
        days[today] = days.get(today, 0) + 1
        conn.execute("INSERT INTO printer_msgs (ecode, dev, printer, level, text, days) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(ecode) DO UPDATE SET "
                     "days = excluded.days, dev = excluded.dev, printer = excluded.printer, level = excluded.level, n = n + 1, last = datetime('now', 'localtime'), "
                     "text = CASE WHEN excluded.text != '' THEN excluded.text ELSE text END", (m["ecode"], dev, pid, m["level"], m["text"], json.dumps(days)))


def _msg_days(conn, r) -> dict:
    """How often this message came on each of the last MSG_DAYS days: {"2026-12-18": 3}. Noted before it was counted per
    day: taken from the bell."""
    since = time.strftime("%Y-%m-%d", time.localtime(time.time() - (MSG_DAYS - 1) * 86400))
    try:
        days = json.loads(r["days"] or "null")
    except ValueError:
        days = None
    if not isinstance(days, dict):
        days = {x["d"]: x["n"] for x in conn.execute("SELECT substr(ts, 1, 10) AS d, COUNT(*) AS n FROM notices WHERE key LIKE 'hms:%' "
                                                     "AND key LIKE ? GROUP BY d", ("%:" + r["ecode"],))} or {r["last"][:10]: 1}
    return {d: n for d, n in days.items() if d >= since}


def _seed_messages(conn) -> None:
    """The first time: the messages the bell still knows from before this list existed."""
    if conn.execute("SELECT 1 FROM printer_msgs LIMIT 1").fetchone():
        return
    for r in conn.execute("SELECT key, ts, level, args, link FROM notices WHERE key LIKE 'hms:%' ORDER BY id").fetchall():
        ecode, dev = r["key"].rsplit(":", 1)[-1], (re.findall(r"[?&]d=(\w+)", r["link"]) or [""])[0]
        try:
            a = json.loads(r["args"] or "[]")
        except ValueError:
            a = []
        text = a[1] if len(a) > 1 and " " in str(a[1]) else ""      # a code without a text has the printer's name there
        conn.execute("INSERT INTO printer_msgs (ecode, dev, level, text, last) VALUES (?, ?, ?, ?, ?) ON CONFLICT(ecode) DO UPDATE SET "
                     "n = n + 1, last = excluded.last", (ecode, dev, r["level"], text, r["ts"]))


def messages() -> list:
    """The last MSG_SHOWN messages of the printers, newest first, then every one that is switched off, however old."""
    from . import hms
    with db.session() as conn:
        _seed_messages(conn)
        rows = [{**dict(r), "week": sum(_msg_days(conn, r).values())}
                for r in conn.execute("SELECT * FROM printer_msgs ORDER BY last DESC, rowid DESC").fetchall()]
    rows = [r for r in rows if not (r["dev"] and hms.for_tool(r["ecode"], r["dev"]))]
    rows = [r for r in rows if not r["off"]][:MSG_SHOWN] + [r for r in rows if r["off"]]
    lang = settings.lang()
    return [{"ecode": r["ecode"], "code": "_".join(r["ecode"][i:i + 4] for i in range(0, len(r["ecode"]), 4)), "last": r["last"],
             "n": r["n"], "week": r["week"], "level": r["level"], "printer": r["printer"], "off": bool(r["off"]), "area": hms.AREA.get(r["ecode"][:2], ""),
             "text": (hms.text_of(r["ecode"], r["dev"], lang) if r["dev"] else "") or r["text"]}
            for r in rows]


def set_muted(ecode: str, off: bool) -> bool:
    with db.session() as conn:
        return conn.execute("UPDATE printer_msgs SET off = ? WHERE ecode = ?", (int(off), ecode)).rowcount > 0


def unread() -> dict:
    with db.session() as conn:
        n = conn.execute("SELECT COUNT(*) FROM notices WHERE read = 0 AND hidden = 0").fetchone()[0]
        last = conn.execute("SELECT MAX(id) FROM notices WHERE hidden = 0").fetchone()[0] or 0
    return {"unread": n, "last": last}


def mark_read(ids: Optional[list] = None) -> None:
    with db.session() as conn:
        if ids:
            q = ",".join("?" * len(ids))
            conn.execute(f"UPDATE notices SET read = 1 WHERE id IN ({q})", [int(i) for i in ids])
        else:
            conn.execute("UPDATE notices SET read = 1 WHERE read = 0")


def hide(notice_id: int) -> None:
    """Hide one notification. Its key stays, so the same event does not come back."""
    with db.session() as conn:
        conn.execute("UPDATE notices SET read = 1, hidden = 1 WHERE id = ?", (notice_id,))


def hide_key(key: str) -> None:
    """Hide the notification with this key (it is done), if there is one."""
    with db.session() as conn:
        conn.execute("UPDATE notices SET read = 1, hidden = 1 WHERE key = ?", (key,))


def clear() -> None:
    """Hide everything. Keys are remembered so nothing pops up again right away."""
    with db.session() as conn:
        conn.execute("UPDATE notices SET read = 1, hidden = 1")


def _stamp() -> str:
    return datetime.now().isoformat(timespec="seconds")


def ams_hum_limit(trays: list) -> int:
    """Highest good humidity for what is loaded in one AMS (the page has the same rule: amsHumLimit)."""
    lim = 50
    for t in trays:
        m = f"{t.get('type') or ''} {t.get('sub') or ''}".upper()
        lim = min(lim, 20 if re.search(r"\b(PA|PC|TPU|PVA|PPA)", m) else 30 if re.search(r"\b(PET|ABS|ASA|HIPS)", m) else 50)
    return lim


def _spool_name(sp: dict) -> str:
    return " ".join(x for x in (sp.get("line"), sp.get("name_de") or sp.get("color_name") or sp.get("name_en")) if x)


class Watcher(threading.Thread):
    """Background thread: checks printer, stock and cabinet climate periodically and creates notifications."""

    def __init__(self, get_printers: Callable, get_pname: Callable, get_ha: Callable, get_job: Callable,
                 on_new: Callable[[], None], on_stock: Callable[[], None] = lambda: None):
        """get_printers() -> {id: BambuThread}; get_pname(id) -> printer name or "" with a single printer;
        get_job(id) -> filament check of that printer's job."""
        super().__init__(daemon=True, name="notices")
        self.get_printers, self.get_pname, self.get_ha, self.get_job, self.on_new = get_printers, get_pname, get_ha, get_job, on_new
        self.on_stock = on_stock        # something about a spool changed: the pages load the stock again
        self._msgs: dict = {}        # printer -> codes of the messages it shows right now
        self._gone_h: dict = {}      # printer -> code of a hidden message that went -> since when
        self._away: dict = {}        # printer -> code of a message that went -> since when
        self._stood: dict = {}       # printer -> codes it showed at the first look after a start, as long as they stay
        self._bad_at: dict = {}      # printer -> (when, code) of the error message that last came into the bell
        self._paused: dict = {}      # printer -> (when, key) of the last "Print paused"
        self._hand: dict = {}        # printer -> [key of the notice, its text, when it last asked, still in the bell, pushed], see _by_hand()
        self._job_state: dict = {}
        self._job_start: dict = {}
        self._used_kwh: dict = {}    # printer -> electricity of the print that just ended, see _meter()
        self._skipped: dict = {}     # printer -> objects skipped in the running print (the most it reported)
        self._lock = threading.RLock()
        self._runs: dict = {}        # printer -> the print it reports: {"task", "at": [[when, progress]], "over"}, see look()
        self._run: dict = {}         # printer -> the one of _runs this thread follows
        self._last: dict = {}        # printer -> what the running print needs, as last seen (see _missed)
        self._seen: dict = {}        # printer -> when it last reported anything
        self._since = time.strftime("%Y-%m-%d %H:%M:%S")
        self._seats: dict = {}       # printer -> AMS slot -> the spools in it during the running print, see _seat()
        self._task: dict = {}        # printer -> the job _seats belongs to
        self._saved: dict = {}       # printer -> (job, _seats, progress) as last stored, see _save_seats()
        self._outs: dict = {}        # printer -> codes "spool ran out" it shows right now, see _ran_out()
        self._gone: dict = {}        # code -> the spool that ran out last with it
        self._wake = threading.Event()
        self._last_daily = None
        self._fine: set = set()      # see _lasting()
        self._room_since: Optional[float] = None
        self._min_at = 0.0

    def wake(self) -> None:
        self._wake.set()

    def forget(self, pid: str) -> None:
        """A printer was removed: a new one may get the same id and must not take over its print or its messages."""
        with self._lock:
            for d in (self._msgs, self._away, self._gone_h, self._stood, self._bad_at, self._paused, self._hand, self._job_state, self._job_start, self._used_kwh, self._skipped, self._runs, self._run,
                      self._last, self._seen, self._seats, self._task, self._saved, self._outs):
                d.pop(pid, None)
        with db.session() as conn:
            conn.execute("DELETE FROM seats WHERE printer = ?", (pid,))
            conn.execute("DELETE FROM energy WHERE printer = ?", (pid,))
            conn.execute("UPDATE printer_msgs SET printer = '' WHERE printer = ?", (pid,))
            conn.execute("DELETE FROM printer_msgs_hidden WHERE printer = ?", (pid,))

    def look(self, pid: str, b) -> bool:
        """Every report of the printer: note when the print reached which progress. A weight holds all that was printed
        before it, so a print only takes off what came after (_due). Returns True when a print began or ended."""
        if not b or b.state.get("status") != "connected" or not getattr(b, "fresh", True):
            return False
        j = bambu.job(b.snapshot())
        st, task, now = j["state"], j["task"] or j["name"], time.strftime("%Y-%m-%d %H:%M:%S")
        if not st or not task:
            return False
        p = 100 if st == "finish" else 0 if st in ("prepare", "slicing") else j["progress"] or 0
        with self._lock:
            seen, self._seen[pid] = self._seen.get(pid, self._since), now
            run = self._runs.get(pid)
            begun = st in BUSY and (run is None or bool(run["over"])) or run is not None and run["task"] != task and st in BUSY + ENDS
            if begun:
                at = self._load_seats(pid, task, p)[1] if run is None else []
                # already under way: it began after the last report, a weight from between the two holds what was printed
                run = self._runs[pid] = {"task": task, "at": at or ([[seen, p]] if p else []), "over": ""}
            if run is None or run["over"] or st not in BUSY + ENDS:
                return begun
            at = list(run["at"])
            if st == "failed" and at:
                p = max(p, at[-1][1])
            while at and at[-1][1] > p:
                at.pop()
            if len(at) > 1 and at[-1][1] == at[-2][1] == p:     # still there (a pause): from when to when
                at.pop()
            at.append([now, p])
            run["at"] = at
            if st in ENDS:
                run["over"] = st
            return begun or st in ENDS

    @staticmethod
    def _due(conn, spool_id: int, at: list, start: float, stop: float) -> float:
        """The share of this stretch of the print that still has to come off the spool: not what was printed before it was
        weighed. at: see look()."""
        r = conn.execute("SELECT measured_at FROM spools WHERE id = ?", (spool_id,)).fetchone()
        when = r["measured_at"] if r else None
        n = sum(1 for x in at if when and x[0] <= when)
        if not n:
            return 1.0
        done = at[n - 1][1]
        if n < len(at):         # between two reports: in proportion
            a, b, t = (datetime.fromisoformat(x) for x in (at[n - 1][0], at[n][0], when))
            done += (at[n][1] - done) * ((t - a) / (b - a))
        return 1.0 if done <= start else 0.0 if done >= stop else (stop - done) / (stop - start)

    def taken(self, pid: str, task: str, rows: list, progress: float) -> dict:
        """What the running print has taken from each spool and is not in its rest yet: {spool id: grams}.
        rows: [{slot, spool_id, grams}] with the amounts of the whole print."""
        run, saved = self._runs.get(pid), self._saved.get(pid)
        seats = json.loads(saved[1]) if saved and saved[0] == task else {}
        out: dict = {}
        for r in self._shares([{**r, "grams": r["grams"] * progress / 100} for r in rows], progress, seats, run["at"] if run and run["task"] == task else []):
            if r["spool_id"]:
                out[r["spool_id"]] = out.get(r["spool_id"], 0) + r["grams"] * r.get("due", 1)
        return out

    def run(self) -> None:
        while True:
            self._wake.clear()
            try:
                if self.check():
                    self.on_new()
            except Exception as e:  # never let the thread die
                log.warning("Notifications: %s", e)
            self._wake.wait(CHECK_EVERY)

    def check(self) -> bool:
        """Run all checks once. Returns True if any new notification was created."""
        new = False
        for pid, b in self.get_printers().items():
            new |= self._printer(pid, b)
            new |= self._job(pid)
        new |= self._climate()
        new |= self._returns()
        new |= self._ams_humidity()
        new |= self._reader_battery()
        new |= self._room()
        new |= self._min_stock()
        new |= self._invoice()
        new |= self._budget()
        new |= self._parts()
        new |= self._dryer()
        new |= self._rollback()
        new |= self._offsite()
        new |= self._setup()
        today = date.today().isoformat()
        if self._last_daily != today or new:
            new |= self._stock()
            new |= self._update()
            self._last_daily = today
            with db.session() as conn:
                conn.execute("DELETE FROM notices WHERE ts < datetime('now', 'localtime', ?)", (f"-{KEEP_DAYS} days",))
        return new

    # --- printer: print finished / failed, error messages
    def _printer(self, pid: str, b) -> bool:
        if not b or b.state.get("status") != "connected":
            return False
        j = bambu.job(b.snapshot())
        j["two_d"] = j["two_d"] or j["calibration"]        # a calibration is no print either
        if not j["state"]:      # connected, its first report is still to come
            return False
        self.look(pid, b)
        from . import jobnames
        st, task, raw = j["state"], j["task"] or j["name"], j["name"]
        name = jobnames.shown(raw) or _unnamed()     # #192: readable, or the name the user gave it
        pn = self.get_pname(pid)
        # with several printers the texts name the printer: "Print finished on {1}: {0}"
        on = (lambda tpl: tpl.replace(": {0}", " on {1}: {0}")) if pn else (lambda tpl: tpl)
        args = [name, pn] if pn else [name]
        new = False
        prev, self._job_state[pid] = self._job_state.get(pid), st
        from . import hms
        snap, sn = b.snapshot().get("print") or {}, getattr(b, "_serial", "")
        msgs = hms.decode(snap.get("hms"), snap.get("print_error"), sn, settings.lang())
        for m in msgs:
            if m["ecode"] not in self._msgs.get(pid, ()):
                saw_message(m, hms._dev(sn), pid, first=pid not in self._msgs)
        fresh = {m["ecode"] for m in msgs} - self._msgs[pid] if pid in self._msgs else set()
        now, first = {m["ecode"] for m in msgs}, pid not in self._msgs
        if not first:
            gone = self._msgs[pid]
        else:                   # after a restart: what was told before and may have gone meanwhile
            start = f"hms:{pid}::"
            with db.session() as conn:
                gone = {r[0][len(start):] for r in conn.execute("SELECT key FROM notices WHERE substr(key, 1, ?) = ? AND key NOT LIKE '%#%'",
                                                                (len(start), start)).fetchall()}
        # a message without a print is told once while it stands; gone for AWAY_S it may come again (not one that is only
        # missing for a moment, e.g. right after the printer was switched on)
        away = self._away.setdefault(pid, {})
        for c in gone - now:
            away.setdefault(c, time.time())
        if over := [c for c, since in away.items() if time.time() - since > AWAY_S]:
            with db.session() as conn:
                conn.executemany("UPDATE notices SET key = key || '#' || id WHERE key = ?", [(f"hms:{pid}::{c}",) for c in over])
        for c in {*over, *now}:
            away.pop(c, None)
        self._msgs[pid] = now
        self._stood[pid] = now if first else self._stood.get(pid, set()) & now
        hid = hidden(pid)       # hidden until the printer takes it back: gone for a minute, it counts as a new one again
        gone_h = self._gone_h.setdefault(pid, {})
        for c in hid - now:
            if time.time() - gone_h.setdefault(c, time.time()) > BACK_S:
                set_hidden(pid, c, False)
                gone_h.pop(c, None)
        for c in now & gone_h.keys():
            del gone_h[c]
        off = muted() | hid if msgs else set()
        loud = [m for m in msgs if m["ecode"] not in off]
        at = time.monotonic()
        # an error that stopped the print: one notification says both, not "paused" and the error on its own
        stopped = next((m for m in loud if m["ecode"] in fresh and m["level"] == "bad" and m["text"]), None) if st == "pause" and (
            prev == "running" or at - self._paused.get(pid, (-TOGETHER, ""))[0] < TOGETHER) else None
        when, code = self._bad_at.get(pid, (-TOGETHER, ""))
        told = at - when < TOGETHER and any(m["ecode"] == code for m in loud)      # the error came a moment before the pause and still stands
        run, was = self._runs.get(pid), self._run.get(pid)
        other = prev in BUSY and st in BUSY + ENDS and was is not None and run is not was
        if other:               # the print before ended between two looks
            new |= self._missed(pid, was, pn)
            prev = "idle" if st in BUSY else "prepare"
        if st in BUSY and prev not in BUSY or other:
            # from the stored log of the print: the same time after a restart, so its messages are not told twice
            self._job_start[pid] = next((x[0] for x in (run or {}).get("at") or []), "") or time.strftime("%Y-%m-%d %H:%M:%S")
            if prev is not None:        # not after a restart in the middle of a print
                from . import stats
                with db.session() as conn:
                    stats.missed_prints(conn, b.state.get("trays"))
            self._seats[pid] = self._load_seats(pid, task, j.get("progress") or 0)[0] if prev is None else {}
            self._task[pid], self._run[pid] = task, run
            self._skipped.pop(pid, None)
        if st in BUSY + ENDS and j.get("skipped"):
            self._skipped[pid] = max(self._skipped.get(pid, 0), j["skipped"])
        if st in BUSY:
            v = self.get_job(pid) or {}
            self._last[pid] = {"raw": raw, "at": time.monotonic(), "pct": j.get("progress") or 0, "two_d": j.get("two_d"), "min": getattr(b, "total_min", None),
                               "jv": {**v, "rows": [{**r, "need_g": (r.get("need_g") or 0) + (r.get("used_g") or 0)} for r in v.get("rows") or []]}}
        if st in BUSY or st in ENDS and prev in BUSY:
            self._seat(pid, 100 if st == "finish" else j.get("progress") or 0)
            if st != "finish":
                self._ran_out(pid, hms.ran_out(snap.get("hms")), j.get("progress") or 0, b.state.get("trays") or [], pn)
            self._save_seats(pid, st in BUSY)
        self._meter(pid, task, st, prev, j)
        if task.startswith("local:"):
            # #189: a print started on the printer has no id of its own: its start tells two prints of one file apart
            # (statistics, and the notices "finished", "failed", "file not readable" of each print)
            task += "@" + self._job_start.get(pid, "")
        if prev is not None and prev != st and not j.get("two_d"):    # laser and cutting jobs are not prints
            # only a print PixxelSpool saw running is booked: after a restart (e.g. an update) the printer still
            # reports the last finished job, which must not be booked a second time
            if st in ENDS:
                new |= self._closed(pid, task, name, st, j.get("progress") or 0, raw, pn, prev in BUSY)
            elif st == "pause" and prev == "running" and (loud or not msgs) and not stopped and not told:      # not when only a message switched off stopped it (door open)
                self._paused[pid] = (at, f"pause:{task}:{int(j['progress'] or 0)}")
                h = self._hand.get(pid)
                asked = h and h[4] and at - h[2] < HAND_S       # the push said already what the print waits for
                new |= add("print", self._paused[pid][1], on("Print paused: {0}"), args, "warn", push_too=not asked, printer=pid)
            elif st not in BUSY and prev in BUSY:       # cancelled, and the printer only says "idle"
                self._tried(pid, (self._last.get(pid) or {}).get("pct", 0) >= 1)
            # a separate check: it must not swallow the "failed" notice above
            if st in ENDS and prev in BUSY:
                new |= self._queue_note(pid, task, pn)
        # a spool ran out: a tap opens it, to check it out
        link = lambda m: f"spool:{self._gone[m['ecode']]}" if m["ecode"] in self._gone and m["ecode"] in self._outs.get(pid, ()) else "url:" + m["url"]
        if stopped:     # can happen more than once in a print (a second spool runs out): the progress is in the key
            m, key = stopped, f"hms:{task}:{stopped['ecode']}"
            hide_key(self._paused.pop(pid, (0, ""))[1])
            new |= add("printer" if "printer" in push.kinds() else "print", f"hms:{task}@{int(j['progress'] or 0)}:{m['ecode']}",
                       "Print paused on {2}: {3}. {1} ({0})" if pn else "Print paused: {2}. {1} ({0})",
                       [m["code"], m["text"], pn, name] if pn else [m["code"], m["text"], name], "bad", link(m))
            remember("printer", key, "")
        # restarted after the end of a print without an id: its start is not known any more; the messages that stood there
        # all along were told
        lost = task.endswith("@")
        new |= self._by_hand(pid, next((m for m in loud if hms.by_hand(m["ecode"])), None), st, pn, first)
        for m in loud:   # every message once per print
            if hms.by_hand(m["ecode"]):
                continue
            if hms.passing(m["ecode"]) or lost and m["ecode"] in self._stood[pid] and known(f"hms:{task}%:{m['ecode']}"):
                continue
            if m["text"]:
                tpl, a = ("Printer error {0} ({2}): {1}", [m["code"], m["text"], pn]) if pn else ("Printer error {0}: {1}", [m["code"], m["text"]])
                if m["level"] != "bad":
                    tpl, a = ("Printer message {0} ({2}): {1}", [*a]) if pn else ("Printer message {0}: {1}", [*a])
            else:
                tpl, a = ("Printer error {0} ({1}) – please check the printer", [m["code"], pn]) if pn \
                    else ("Printer error {0} – please check the printer", [m["code"]])
            if add("printer", f"hms:{task or pid + ':'}:{m['ecode']}", tpl, a, m["level"], link(m), printer=pid):
                new = True
                if m["level"] == "bad":
                    self._bad_at[pid] = (at, m["ecode"])
        return new

    def _by_hand(self, pid: str, m: Optional[dict], st: str, pn: str, first: bool) -> bool:
        """The external spool is loaded by hand and the printer asks for each step: one note in the bell with the step it
        waits for now, gone when it is done. A push only while a print waits for it, and not on top of "Print paused"."""
        now, h = time.monotonic(), self._hand.get(pid)
        if first:       # after a restart: the note from before
            with db.session() as conn:
                r = conn.execute("SELECT key FROM notices WHERE key LIKE ? AND hidden = 0 ORDER BY id DESC LIMIT 1", (f"hand:{pid}:%",)).fetchone()
            h = self._hand[pid] = [r["key"], "", now, True, False] if r else None
        if not m:
            if h and h[3] and now - h[2] > HAND_GONE_S:
                hide_key(h[0])
                h[3] = False
                return True
            return False
        tpl, a = ("Filament by hand ({1}): {0}", [m["text"] or m["code"], pn]) if pn else ("Filament by hand: {0}", [m["text"] or m["code"]])
        if not h or now - h[2] > HAND_S:
            push_it = st in BUSY and now - self._paused.get(pid, (now - HAND_S, ""))[0] >= HAND_S
            h = self._hand[pid] = [f"hand:{pid}:{time.time():.0f}", a[0], now, True, push_it]
            return add("printer", h[0], tpl, a, "info", "url:" + m["url"], push_too=push_it, printer=pid)
        h[2] = now
        if h[1] == a[0]:
            return False
        h[1] = a[0]
        with db.session() as conn:
            conn.execute("UPDATE notices SET title = ?, args = ?, link = ? WHERE key = ? AND hidden = 0", (tpl, json.dumps(a, ensure_ascii=False), "url:" + m["url"], h[0]))
        return True

    def _tried(self, pid: str, printed: bool) -> None:
        """The print started last is over: one from the queue that never began waits there again."""
        try:
            from .api import control
            control.queue_tried(pid, printed)
        except Exception:
            log.exception("Print queue: copy not given back")

    def _closed(self, pid: str, task: str, name: str, st: str, progress: float, raw: str, pn: str, seen: bool, last: Optional[dict] = None) -> bool:
        """A print is over: book it, if it was seen running, and say so. last: see _missed."""
        rec, skipped = None, self._skipped.pop(pid, 0)
        self._tried(pid, st == "finish" or progress >= 1)
        if seen:
            rec = self._record(pid, task, name, st, progress, raw, last)
            used = self._used_kwh.pop(pid, None)
            if rec and used:
                from . import energy
                with db.session() as conn:
                    energy.book(conn, rec["id"], used)
            if rec and skipped:
                with db.session() as conn:
                    conn.execute("UPDATE prints SET skipped = ? WHERE id = ?", (skipped, rec["id"]))
        link = f"print:{rec['id']}:{rec['month']}" if rec else ""
        cam = "" if last else pid       # the camera picture in the push: not when the next print runs already
        if st == "finish" and rec and skipped:
            # objects were skipped: the amounts of the file are too high, the print can be weighed or corrected
            tpl = ("Print on {1} finished, {2} object skipped: {0}. Check the amounts?" if skipped == 1 else "Print on {1} finished, {2} objects skipped: {0}. Check the amounts?") if pn \
                else ("Print finished, {2} object skipped: {0}. Check the amounts?" if skipped == 1 else "Print finished, {2} objects skipped: {0}. Check the amounts?")
            return add("print", f"skip:{task}", tpl, [name, pn or "", skipped], "warn", link, printer=cam)
        if st == "finish":
            return add("print", f"finish:{task}", "Print finished on {1}: {0}" if pn else "Print finished: {0}", [name, pn] if pn else [name], "ok", printer=cam)
        if rec and progress >= 1:
            # something was printed: the leftovers can be weighed and entered (a tap opens the print's amounts)
            g = round(rec["grams"] or 0)
            tpl = ("Print on {1} not finished: {0}. Weigh the leftovers and enter them?" if pn else "Print not finished: {0}. Weigh the leftovers and enter them?") \
                + (" Estimated: {2} g" if g else "")
            return add("print", f"failed:{task}", tpl, [name, pn or "", g], "bad", link, printer=cam)
        return add("print", f"failed:{task}", "Print failed on {1}: {0}" if pn else "Print failed: {0}", [name, pn] if pn else [name], "bad", printer=cam)

    def _missed(self, pid: str, run: dict, pn: str) -> bool:
        """The next print runs already, the end of the one before (run) fell between two looks: book it with what was last
        seen of it. Nothing after a longer gap without the printer: how it ended is not known then."""
        last, end = self._last.get(pid), run["at"][-1][1] if run["at"] else 0
        if not last or last["two_d"] or end < 1:
            return False
        if not run["over"] and (time.monotonic() - last["at"] > TOGETHER or (self._runs[pid]["at"] or [[0, 0]])[-1][1] >= end):
            return False
        from . import energy, jobnames
        with db.session() as conn:
            self._used_kwh[pid] = energy.finish(conn, pid, run["task"])
        task = run["task"] + ("@" + self._job_start.get(pid, "") if run["task"].startswith("local:") else "")
        return self._closed(pid, task, jobnames.shown(last["raw"]) or _unnamed(), run["over"] or "failed", end, last["raw"], pn, True, {**last, "run": run})

    def _meter(self, pid: str, task: str, st: str, prev: Optional[str], j: dict) -> None:
        """The electricity of the print: the meter of the printer's plug is read at the start, while it runs and at the end."""
        busy = ("prepare", "slicing", "running", "pause")
        if st not in busy and not (st in ("finish", "failed") and prev in busy):
            return
        from . import energy, homeassistant
        ent = (settings.load().get("meters") or {}).get(pid)
        if not ent or not task or j.get("two_d"):
            return
        edge = st not in busy or prev is not None and prev not in busy
        v = homeassistant.read_energy(ent) if edge else None
        if v is None:
            ha = self.get_ha()
            v = ((ha.state.get("energy") if ha else None) or {}).get(pid)
        with db.session() as conn:
            if prev is not None and prev not in busy and st in busy:      # a new print, also of the same file
                conn.execute("DELETE FROM energy WHERE printer = ?", (pid,))
            energy.count(conn, pid, task, ent, v, st in busy and (j.get("progress") or 0) <= energy.START_PCT)
            self._used_kwh.pop(pid, None)
            if st not in busy:
                self._used_kwh[pid] = energy.finish(conn, pid, task)

    def _queue_note(self, pid: str, task: str, pn: str) -> bool:
        """The printer is free and the print queue has something for it: say what, to start it once the plate is
        cleared (never started by itself: something is still on the build plate)."""
        try:
            from .api import queue
            nxt = queue.queue_next(pid)
        except Exception:
            return False
        if not nxt:
            return False
        from . import jobnames
        name = jobnames.shown(nxt.rsplit(".gcode.3mf", 1)[0].rsplit(".3mf", 1)[0]) or nxt
        if pn:
            return add("print", f"queue:{task}", "Next in the queue on {1}: {0} – clear the build plate, then start it", [name, pn], "info", "queue:")
        return add("print", f"queue:{task}", "Next in the queue: {0} – clear the build plate, then start it", [name], "info", "queue:")

    def _seat(self, pid: str, progress: float) -> None:
        """Remember which spool sits in which AMS slot while printing: a spool changed during the print only used its share."""
        now = time.strftime("%Y-%m-%d %H:%M:%S")
        with db.session() as conn:
            here = {r["ams_slot"]: r for r in conn.execute("SELECT id, ams_slot, ams_bound FROM spools WHERE ams_slot IS NOT NULL "
                                                           "AND (printer_id = ? OR printer_id IS NULL)", (pid,))}
        seats = self._seats.setdefault(pid, {})
        for slot, segs in seats.items():
            if (slot not in here or here[slot]["id"] != segs[-1]["spool_id"]) and not segs[-1].get("until"):
                segs[-1]["until"] = now
        for slot, r in here.items():
            segs = seats.setdefault(slot, [])
            if not segs or segs[-1]["spool_id"] != r["id"]:
                segs.append({"spool_id": r["id"], "from": progress if segs else 0, "at": now})
            if segs[-1].pop("until", None):
                segs[-1]["at"] = now          # the same spool is back (also one that "ran out": the filament had only broken)
                segs[-1].pop("out", None); segs[-1].pop("to", None)
            if r["ams_bound"]:
                segs[-1]["bound"] = True

    def _load_seats(self, pid: str, task: str, progress: float) -> tuple:
        """After a restart in the middle of a print: (its seats, its "at" of look()) as last stored."""
        try:
            with db.session() as conn:
                r = conn.execute("SELECT data, log FROM seats WHERE printer = ? AND task = ?", (pid, task)).fetchone()
            data, at = (json.loads(r["data"]), json.loads(r["log"] or "[]")) if r else ({}, [])
        except ValueError:
            return {}, []
        if not isinstance(data, dict) or at and at[-1][1] > progress + 1:      # further than now: an earlier print of the same file
            return {}, []
        return data, at

    def _save_seats(self, pid: str, busy: bool) -> None:
        if not busy:            # over: another print of the same file must not find them
            self._saved.pop(pid, None)
            with db.session() as conn:
                conn.execute("DELETE FROM seats WHERE printer = ?", (pid,))
            return
        at = (self._run.get(pid) or {}).get("at") or []
        if len(at) > 1 and at[-1][1] == at[-2][1]:      # nothing new since the last time: not stored again and again
            at = at[:-1]
        now = (self._task.get(pid) or "", json.dumps(self._seats.get(pid) or {}), json.dumps(at))
        if self._saved.get(pid) != now:
            self._saved[pid] = now
            with db.session() as conn:
                conn.execute("INSERT OR REPLACE INTO seats (printer, task, data, log) VALUES (?, ?, ?, ?)", (pid, *now))

    def _ran_out(self, pid: str, outs: dict, progress: float, trays: list, pn: str) -> None:
        """The printer says that a spool ran out: it is empty for sure. Remembered at the spool (it is offered for checking
        out, and what was printed from it counts for stats.learn) and for this print: the rest comes from the next spool
        in the slot or, with the filament backup of the AMS, from the slot it switched to."""
        from . import bambu
        from .logic import log as event
        old, self._outs[pid] = self._outs.get(pid), set(outs)
        seats = self._seats.get(pid) or {}
        look = {t.get("name"): f"{t.get('type')}|{t.get('color')}" for t in trays if t.get("type") not in (None, "", "Empty")}
        for n, segs in seats.items():
            if n in look and not {"out", "until"} & set(segs[-1]):
                segs[-1]["look"] = look[n]
        for code, (unit, slot, switched) in outs.items():
            if unit is None:        # external: only when there is no doubt which holder is meant
                names = [n for n, segs in seats.items() if n.startswith("External spool")]
                if len(names) != 1:
                    continue
                name = names[0]
            else:
                name = bambu._slot_name(unit, slot)
            seg = (seats.get(name) or [None])[-1]
            if not seg:
                continue
            if code not in (old or ()):
                self._gone[code] = seg["spool_id"]
            # the AMS only switches to the same type and colour
            to = next((t["name"] for t in trays if t.get("active") and t.get("name") != name and look.get(t.get("name")) == seg.get("look")), None) if switched else None
            if "out" in seg:        # reported in steps: "please wait", then what came of it, then the other slot is loaded
                if to and not seg.get("to"):
                    seg["to"] = to
                continue
            if old is None or code in old:      # still the old message, the new spool may be in already (also after a restart)
                continue
            seg["out"] = progress
            if to:
                seg["to"] = to
            with db.session() as conn:
                conn.execute("UPDATE spools SET ran_out = datetime('now','localtime'), ran_g = NULL WHERE id = ? AND status != 'empty'", (seg["spool_id"],))
                event(conn, seg["spool_id"], "ran_out", f"{pn} · {name}" if pn else name)
            self.on_stock()

    @staticmethod
    def _walk(slot: str, seats: dict, end: float) -> list:
        """The spools a filament was printed from, one after the other: [{..., from, stop}]. One that ran out is followed
        by the next in its slot or by the one in the slot the AMS switched to; spool_id None: not known to PixxelSpool."""
        out, i, at = [], 0, 0.0
        for _ in range(50):
            segs = seats.get(slot) or []
            if i >= len(segs):
                if at < end:
                    out.append({"spool_id": None, "from": at, "stop": end})
                break
            s = segs[i]
            nxt = segs[i + 1]["from"] if i + 1 < len(segs) else end
            stop = min(end, max(at, s["out"] if "out" in s else nxt))
            out.append({**s, "from": at, "stop": stop})
            if "out" not in s and i + 1 >= len(segs) or stop >= end:
                break
            at, i = stop, i + 1
            if s.get("to"):         # the spool that sat there at that moment
                slot, there = s["to"], seats.get(s["to"]) or []
                i = next((n for n in range(len(there) - 1, -1, -1) if there[n]["from"] <= at), len(there))
                if i < len(there) and there[i].get("out", end + 1) <= at:       # that one ran out as well: the next one there
                    i += 1
        if out and out[-1]["stop"] < end:
            out.append({"spool_id": None, "from": out[-1]["stop"], "stop": end})
        return out

    @staticmethod
    def _shares(rows: list, end: float, seats: dict, at: list = ()) -> list:
        """The amounts per slot, split over the spools that were in it one after the other. end: progress at the end;
        at: see look(). "due": the share of an amount that still has to come off the spool (_due)."""
        out = []
        used = {r.get("slot") for r in rows}
        with db.session() as conn:
            clean = {}
            for slot, all_segs in seats.items():
                segs = []
                for s in all_segs:
                    # a wrong guess, corrected since: it never was in there, the spool after it was
                    wrong = conn.execute(
                        "SELECT 1 FROM events WHERE spool_id = ? AND action = 'from_ams' AND ts >= ? "
                        "AND (detail LIKE 'corrected%' OR detail = 'assignment undone')", (s["spool_id"], s["at"])).fetchone()
                    if segs and segs[-1].get("wrong"):
                        s = {**s, "from": segs.pop()["from"]}
                    segs.append({**s, "wrong": True} if wrong else s)
                clean[slot] = [s for s in segs if not s.get("wrong")]
            for r in rows:
                slot = r.get("slot")
                if not clean.get(slot):
                    out.append({**r, "due": Watcher._due(conn, r["spool_id"], at, 0, end)} if r.get("spool_id") else r)
                    continue
                # switched to this slot during the print, and the printer now names this one: it began in the other
                for _ in range(len(clean)):
                    was = None if any("out" in s for s in clean.get(slot) or []) and slot == r.get("slot") else next(
                        (n for n, segs in clean.items() if n not in used and n != slot and any(s.get("to") == slot for s in segs)), None)
                    if not was:
                        break
                    slot = was
                segs = Watcher._walk(slot, clean, end)
                for s in segs:
                    part = (s["stop"] - s["from"]) / end if end > 0 else float(s is segs[-1])
                    if part > 0 or len(segs) == 1:
                        out.append({**r, "spool_id": s["spool_id"], "grams": (r.get("grams") or 0) * (part if len(segs) > 1 else 1),
                                    "bound": s.get("bound"), "until": s.get("until"),
                                    "due": Watcher._due(conn, s["spool_id"], at, s["from"], s["stop"]) if s["spool_id"] else 1})
        return out

    def _record(self, pid: str, task: str, name: str, state: str, progress: float, raw: str = "", last: Optional[dict] = None) -> Optional[dict]:
        """Record the print with usage and cost for the statistics (amount per AMS slot from the print file; last: of a
        print the printer no longer knows, see _missed).
        raw: the file name as the printer reports it; a project given to the running print (#192) is taken over."""
        from . import bambu, jobnames, stats
        try:
            jv = last["jv"] if last else self.get_job(pid) or {}
            rows = [{"slot": r.get("slot"), "spool_id": (r.get("spool") or {}).get("id"), "grams": r.get("need_g"), "fils": r.get("fils")}
                    for r in jv.get("rows") or []]
            end = 100 if state == "finish" else progress or 0
            seats = self._seats.get(pid) or {}
            at = ((last["run"] if last else self._run.get(pid)) or {}).get("at") or []
            rows = self._shares(rows, end, seats, at)
            key = f"{task}|{date.today().isoformat()}"
            # "copy": the print file was not readable, the amounts come from an earlier print of the same file
            # print time: the planned one, of a cancelled or failed print only the part it got to
            plan = last["min"] if last else getattr(self.get_printers().get(pid), "total_min", None)
            printed = plan if state == "finish" or not isinstance(plan, (int, float)) else round(plan * min(100, max(0, end)) / 100, 1)
            note = ("copy" if jv.get("from") else "") if rows else "file"
            with db.session() as conn:
                new = stats.record_print(conn, key, name, state, rows, progress, bambu.name_of(pid), note,
                                         raw, jobnames.get(raw).get("project", ""),
                                         printed)
            if new:
                self._link_archive(self.get_printers().get(pid), task.split("@", 1)[0] if task.startswith("local:") else task, key)
            if new and note in ("file", "copy"):
                # with the spools of this print: one put in or assigned after it has nothing to do with it
                threading.Thread(target=self._late, args=(pid, task, key, name, end, seats, at),
                                 daemon=True, name="late-print-file").start()
            if new:
                with db.session() as conn:
                    r = conn.execute("SELECT id, grams, ts FROM prints WHERE task = ?", (key,)).fetchone()
                return {"id": r["id"], "grams": r["grams"], "month": str(r["ts"])[:7]} if r else None
        except Exception as e:
            log.warning("Print not recorded for statistics: %s", e)
        return None

    @staticmethod
    def _link_archive(thread, task: str, key: str) -> None:
        """The recorded print (key) gets its file in the print archive, if the printer kept that of this job."""
        from . import archive
        arc = getattr(thread, "archived", None) or {}
        if arc.get("sha") and arc.get("task") == task and archive.on() and archive.path(arc["sha"]):
            with db.session() as conn:
                conn.execute("UPDATE prints SET archive = ?, plate = ? WHERE task = ?", (arc["sha"], arc["plate"], key))
            archive.touch(arc["sha"])

    def _late(self, pid: str, task: str, key: str, name: str, end: float, seats: dict, at: list = ()) -> None:
        """A print recorded without amounts (or with those of an earlier print): read its file once more now that the
        printer is idle; tell only if that fails."""
        from . import stats
        raw_task = task.split("@", 1)[0] if task.startswith("local:") else task
        try:
            for wait in LATE_WAITS:
                time.sleep(wait)
                b = self.get_printers().get(pid)
                if not b or not b.read_late(raw_task):
                    continue
                self._link_archive(b, raw_task, key)
                jv = self.get_job(pid) or {}
                rows = self._shares([{"slot": r.get("slot"), "spool_id": None, "grams": r.get("need_g"), "fils": r.get("fils")} for r in jv.get("rows") or []], end, seats, at)
                if rows and (jv.get("task") or raw_task) == raw_task:
                    with db.session() as conn:
                        stats.fill_print(conn, key, rows, max(0.0, min(1.0, end / 100)))
                    return
        except Exception as e:
            log.warning("Print file read after the print: %s", e)
        with db.session() as conn:
            r = conn.execute("SELECT id, ts, note FROM prints WHERE task = ?", (key,)).fetchone()
        if r and r["note"] == "file":      # not filled in by hand or removed meanwhile
            if add("print", f"nofile:{task}", "Print file of {0} could not be read: amounts unknown. "
                   "Add them in Jobs › Prints.", [name], "warn", f"print:{r['id']}:{str(r['ts'])[:7]}"):
                self.on_new()

    # --- filament check for the running print
    def _job(self, pid: str) -> bool:
        jv = self.get_job(pid)
        if not jv or not jv.get("active"):
            return False
        new = False
        task = str(jv.get("task") or jv.get("name"))
        if task.startswith("local:"):       # no id of its own (see _printer): its start tells it apart, also after a restart
            task += "@" + next((x[0] for x in (self._runs.get(pid) or {}).get("at") or []), "")
        for r in jv.get("rows") or []:
            if r["state"] not in ("tight", "short"):
                continue
            sp = r.get("spool") or {}
            what = _spool_name(sp) or r.get("label") or r["slot"]
            tpl = "Not enough filament: {0} ({1})" if r["state"] == "short" else "Filament running low: {0} ({1})"
            spare = r.get("spare")
            if spare:
                tpl += " – spare is at {2}"
            where = f"{jv['printer_name']} · {r['slot']}" if jv.get("printer_name") else r["slot"]
            new |= add("job", f"job:{pid}:{task}:{r['slot']}:{r['state']}", tpl,
                       [what, where, (spare or {}).get("slot_id", "")], "bad" if r["state"] == "short" else "warn",
                       f"spool:{sp['id']}" if sp.get("id") else "")
        return new

    # --- cabinet climate (Home Assistant)
    def _climate(self) -> bool:
        ha = self.get_ha()
        cl = (ha.state.get("climate") if ha else None) or {}
        if not cl:
            return False
        cabs = {c["key"]: c["name"] for c in settings.load().get("cabinets") or []}
        today = date.today().isoformat()
        new = False
        for key, v in cl.items():
            if v.get("hum") is not None and v["hum"] >= v.get("max_hum", 50):
                new |= add("climate", f"hum:{key}:{today}", "Cabinet {0}: humidity {1} % (limit {2} %)",
                           [cabs.get(key, key), round(v["hum"]), v.get("max_hum", 50)], "warn", "view:storage")
        return new

    # --- spool taken out of the AMS and not put back after a while (settings.return_min, off by default)
    def _returns(self) -> bool:
        mins = int(settings.load().get("return_min") or 0)
        if not mins:
            return False
        new = False
        with db.session() as conn:
            rows = [dict(r) for r in conn.execute(
                "SELECT s.id, MAX(e.ts) AS since FROM spools s JOIN events e ON e.spool_id = s.id AND e.action = 'from_ams' "
                "WHERE s.needs_return = 1 AND s.ams_slot IS NULL GROUP BY s.id "
                "HAVING MAX(e.ts) < datetime('now', 'localtime', ?)", (f"-{mins} minutes",))]
            sps = {r["id"]: dict(conn.execute(logic.SPOOL_SELECT + " WHERE s.id = ?", (r["id"],)).fetchone()) for r in rows}
        for r in rows:
            sp = sps[r["id"]]
            new |= add("removed", f"ret:{sp['id']}:{r['since']}", "Not put back yet: {0} belongs on slot {1}",
                       [_spool_name(sp), sp.get("slot_id") or "–"], "info", f"spool:{sp['id']}")
        return new

    # something that lasts (too humid, battery low …): reported when it starts, again only after `days`, and at once when
    # it was fine in between. `ok` tells the two apart, so a value that hovers around the limit does not report each time.
    def _lasting(self, prefix: str, bad: bool, ok: bool, days: float) -> bool:
        if ok:
            self._fine.add(prefix)
        if not bad:
            return False
        if prefix not in self._fine:
            with db.session() as conn:
                if conn.execute("SELECT 1 FROM notices WHERE substr(key, 1, ?) = ? AND ts > datetime('now', 'localtime', ?)",
                                (len(prefix) + 1, prefix + ":", f"-{int(days * 1440)} minutes")).fetchone():
                    return False
        self._fine.discard(prefix)
        return True

    # --- AMS humidity above the limit: from the options, or by the loaded material (settings.ams_hum_max = 0)
    def _ams_humidity(self) -> bool:
        st = settings.load()
        if not st.get("ams_hum_on", True):
            return False
        new, fixed = False, int(st.get("ams_hum_max") or 0)
        printers = self.get_printers()
        for pid, b in printers.items():
            if not b or b.state.get("status") != "connected":
                continue
            units: dict = {}
            for t in b.state.get("trays") or []:
                if t.get("ams"):
                    units.setdefault(str(t.get("name") or "").split(" · ")[0], []).append(t)
            for unit, ts in units.items():
                hum = next((t["humidity"] for t in ts if isinstance(t.get("humidity"), (int, float))), None)
                if hum is None:
                    continue
                lim = fixed or ams_hum_limit(ts)
                if self._lasting(f"amshum:{pid}:{unit}", hum > lim, hum < lim - 2, 7):
                    many = len(printers) > 1     # two printers: say which one
                    new |= add("climate", f"amshum:{pid}:{unit}:{_stamp()}", "{2}, {3}: humidity {0} % (limit {1} %) – check the desiccant"
                               if many else "{3}: humidity {0} % (limit {1} %) – check the desiccant",
                               [round(hum), lim, bambu.name_of(pid), unit], "warn", "view:printerview")
        return new

    # --- wireless reader: battery at or below the limit from the options
    def _reader_battery(self) -> bool:
        lim = int(settings.load().get("reader_low_pct") or 0)
        if not lim:
            return False
        from . import wireless_reader
        new = False
        for r in wireless_reader.listing()["readers"]:
            bat = r["battery"]
            if bat is not None and self._lasting(f"wrbat:{r['id']}", bat <= lim and not r["charging"], bat > lim + 10 or r["charging"], 14):
                new |= add("reader", f"wrbat:{r['id']}:{_stamp()}", "Reader battery low: {0} ({1} %)", [r["name"], bat], "warn", "opt:readertool")
        return new

    # --- #175: CO₂ or fine dust in the room above the limit for ROOM_MINUTES (a short peak says nothing)
    def _room(self) -> bool:
        ha = self.get_ha()
        r = (ha.state.get("room") if ha else None) or {}
        if not settings.load().get("room_notice", True) or not r:
            self._room_since = None
            return False
        co2, pm, co2_max, pm_max = r.get("co2"), r.get("pm25"), r.get("co2_max", 1000), r.get("pm25_max", 25)
        over = [x for x in (f"CO₂ {round(co2)} ppm" if co2 is not None and co2 > co2_max else "",
                            f"PM2.5 {round(pm)} µg/m³" if pm is not None and pm > pm_max else "") if x]
        if not over:
            self._room_since = None
        elif self._room_since is None:
            self._room_since = time.time()
        long_enough = bool(over) and time.time() - self._room_since >= ROOM_MINUTES * 60
        fine = (co2 is None or co2 < co2_max * .9) and (pm is None or pm < pm_max * .9)
        if not self._lasting("room", long_enough, fine, .25):
            return False
        return add("room", f"room:{_stamp()}", "Air the room: {0}", [" · ".join(over)], "warn", "view:storage")

    # --- colors below their minimum stock that are not on the shopping list yet: once until there is a new spool of the color
    def _min_stock(self) -> bool:
        if not settings.load().get("min_notice", True) or not MORNING <= datetime.now().hour < EVENING \
                or time.time() - self._min_at < MIN_EVERY:
            return False
        self._min_at = time.time()
        fresh = []
        with db.session() as conn:
            for p in insights.all_insights(conn)["shopping"]["below_min"]:
                last = conn.execute("SELECT MAX(id) FROM spools WHERE product_id = ?", (p["id"],)).fetchone()[0] or 0
                key = f"min:{p['id']}:{last}:{p['want']}"
                if conn.execute("INSERT OR IGNORE INTO notices (kind, key, level, title, args, read, hidden) "
                                "VALUES ('minstock', ?, 'info', '', '[]', 1, 1)", (key,)).rowcount:     # remembered without an entry of its own
                    fresh.append(p)
        if not fresh:
            return False
        names = ", ".join(_spool_name(p) for p in fresh[:3]) + (" …" if len(fresh) > 3 else "")
        return add("minstock", f"mingrp:{_stamp()}", "Below the minimum stock: {0}" if len(fresh) == 1 else "{1} colors below the minimum stock: {0}",
                   [names, len(fresh)], "warn", "shop:")

    # an order recorded by hand: a week later, remind to add the shop invoice (settings of the page Shopping, can be
    # switched off). The reminder goes away by itself once the invoice is added or the order is deleted.
    def _invoice(self) -> bool:
        st = settings.load()
        want, today = [], date.today()
        if st.get("invoice_remind", True):
            for o in st.get("orders") or []:
                if not isinstance(o, dict) or o.get("kind") in ("other", "shop") or o.get("imported") or o.get("invoice"):
                    continue
                try:
                    days = (today - date.fromisoformat(str(o.get("date") or "")[:10])).days
                except ValueError:
                    continue
                if INVOICE_AFTER <= days <= INVOICE_UNTIL:
                    want.append(o)
        days: dict = {}                      # several orders on one day (one shop order split up): one reminder
        for o in want:
            days.setdefault(str(o["date"])[:10], []).append(o)
        keys = [f"invoice:{d}" for d in days]
        with db.session() as conn:
            marks = ",".join("?" * len(keys)) or "''"
            gone = conn.execute(f"DELETE FROM notices WHERE kind = 'invoice' AND hidden = 0 AND key NOT IN ({marks})",
                                keys).rowcount
            # one of several orders of a day got its invoice (or was deleted): the reminder names those left
            for d, os_ in days.items():
                one = len(os_) == 1
                gone += conn.execute("UPDATE notices SET title = ?, args = ?, link = ? WHERE key = ? AND hidden = 0 AND (args != ? OR link != ?)",
                                     ("Add the invoice for your order of {0}" if one else "Add the invoices for your {1} orders of {0}",
                                      json.dumps([d] if one else [d, len(os_)]), f"order:{os_[0]['id']}", f"invoice:{d}",
                                      json.dumps([d] if one else [d, len(os_)]), f"order:{os_[0]['id']}")).rowcount
        new = gone > 0
        if MORNING <= datetime.now().hour < EVENING:
            for d, os_ in days.items():
                if len(os_) == 1:
                    new |= add("invoice", f"invoice:{d}", "Add the invoice for your order of {0}", [d], "info", f"order:{os_[0]['id']}")
                else:
                    new |= add("invoice", f"invoice:{d}", "Add the invoices for your {1} orders of {0}", [d, len(os_)], "info", f"order:{os_[0]['id']}")
        return new

    # spare parts: below their minimum, or one mounted longer (in print hours) than it should last
    def _parts(self) -> bool:
        if not MORNING <= datetime.now().hour < EVENING:
            return False
        new = False
        with db.session() as conn:
            parts = spareparts.parts_view(conn)
            for p in parts:         # in stock again: the next time it runs low is news again
                if not p["low"]:
                    conn.execute("DELETE FROM notices WHERE kind = 'parts' AND key LIKE ?", (f"parts:{p['id']}:%",))
        for p in parts:
            if p["low"]:
                new |= add("parts", "parts:" + p["id"] + ":" + str(p.get("qty")), "Spare part running low: {0} ({1} left)",
                           [p["name"], p.get("qty") or 0], "info", "opt:parttool")
            for m in p["mounted"] if p["worn"] else []:
                if m["hours"] >= float(p.get("life") or 0):
                    new |= add("parts", "wear:" + m["id"], "Time to replace {0} on {1}: {2} print hours", [p["name"], m["printer"], int(m["hours"])],
                               "info", "opt:parttool")
        return new

    # the monthly budget for orders: a notice at 90 % and once it is used up (each once a month)
    def _budget(self) -> bool:
        st = settings.load()
        b = insights.budget_month(st)
        if b["budget"] <= 0 or b["spent"] < b["budget"] * 0.9:
            return False
        full = b["spent"] >= b["budget"]
        args = [insights.money_txt(b["spent"], st), insights.money_txt(b["budget"], st)]
        key = f"budget:{b['month']}:{b['budget']:g}"        # a changed budget counts anew
        if full:
            return add("budget", key + ":full", "Monthly budget used up: {0} of {1}", args, "warn", "opt:ordertool")
        return add("budget", key + ":near", "90 % of your monthly budget used: {0} of {1}", args, "info", "opt:ordertool")

    # F: the time in the dryer is over
    def _dryer(self) -> bool:
        with db.session() as conn:
            done = drying.dryer_done(conn)
        new = False
        for sp in done:
            new |= add("dry", f"dryerdone:{sp['id']}:{sp['dryer_until']}", "Drying finished: {0}", [_spool_name(sp)], "ok", f"spool:{sp['id']}",
                       push_too=False)   # no immediate action needed, so only in the bell
        return new

    # --- stock: spools almost empty, drying recommended (once per spool)
    def _stock(self) -> bool:
        st = settings.load()
        with db.session() as conn:
            low = shoplist.shopping(conn, st)["low"]
            dry = drying.drying(conn, st)
        new = False
        # E: check the desiccant of cans and boxes every x weeks (only in the bell and under Today, never as push)
        for c in st.get("containers") or []:
            if c.get("check_weeks"):
                last = c.get("checked_at") or ""
                due = not last or (date.today() - date.fromisoformat(last)).days >= c["check_weeks"] * 7
                if due:
                    new |= add("care", f"desiccant:{c['id']}:{last}", "Check the desiccant: {0}", [c.get("name") or {"can": "Can", "box": "Dry box"}.get(c["kind"], "Can")], "info", "opt:layouttool")
        for sp in low:
            new |= add("stock", f"low:{sp['id']}", "Spool almost empty: {0} ({1} %), no spare in storage",
                       [_spool_name(sp), round(sp["remain_pct"])], "warn", f"spool:{sp['id']}")
        fresh = [sp for sp in dry if not _exists(f"dry:{sp['id']}:{sp.get('dried_at') or sp.get('opened_at')}")]
        if fresh:
            for sp in fresh:
                with db.session() as conn:   # remember the key without showing a separate entry
                    conn.execute("INSERT OR IGNORE INTO notices (kind, key, level, title, args, read, hidden) "
                                 "VALUES ('dry', ?, 'info', '', '[]', 1, 1)", (f"dry:{sp['id']}:{sp.get('dried_at') or sp.get('opened_at')}",))
            names = ", ".join(_spool_name(sp) for sp in fresh[:3]) + (" …" if len(fresh) > 3 else "")
            new |= add("dry", f"drygrp:{date.today().isoformat()}:{fresh[0]['id']}",
                       "Drying recommended: {0}" if len(fresh) == 1 else "Drying recommended for {1} spools: {0}",
                       # #191: a tap opens the spool; several: the list "Drying recommended" in the storage
                       [names, len(fresh)], "info", f"spool:{fresh[0]['id']}" if len(fresh) == 1 else "dry:")
        return new


    # --- new version on GitHub (once a day, can be switched off); security releases install themselves on the Pi
    def _update(self) -> bool:
        if not settings.load().get("update_check", True):
            return False
        from . import host, updater
        if host.KIND == "haapp":      # Home Assistant shows app updates itself, once the app repository has them
            return False
        info = updater.check()
        if not info.get("available"):
            return False
        sec = info.get("security")
        if sec and host.KIND == "pi":
            try:
                if updater.auto_security(host.restart if host.can_restart() else None):
                    return add("update", f"autoupd:{sec}", "Installing security update {0} automatically …", [sec],
                               "info", "opt:updatetool")
            except ValueError as e:
                log.warning("Automatic security update: %s", e)
        if sec:
            return add("update", f"secupdate:{sec}", "Security update available: PixxelSpool {0}. Please install it soon.",
                       [info["latest"]], "warn", "opt:updatetool")
        return add("update", f"update:{info['latest']}", "Update available: PixxelSpool {0}", [info["latest"]],
                   "info", "opt:updatetool")

    # --- a new version needs a new system step from install.sh (host.SETUP_LEVEL)
    def _setup(self) -> bool:
        from . import host
        if host.KIND != "pi" or host.setup_level() >= host.SETUP_LEVEL:
            return False
        return add("update", f"setup:{host.SETUP_LEVEL}",
                   "Please refresh the setup once: run ./install.sh again in the PixxelSpool folder on the Pi.", [],
                   "warn", "opt:updatetool")

    # --- the nightly network backup failed: once, and again every week while it keeps failing. It runs at night, so
    # the message waits for the morning
    def _offsite(self) -> bool:
        from . import offsite
        f = offsite.failed()
        if not f or datetime.now().hour < MORNING:
            return False
        try:
            days = (datetime.fromisoformat(f["ts"]) - datetime.fromisoformat(f["since"])).days
        except (KeyError, ValueError):
            return False
        return add("backup", f"offsite:{f['since']}:{days // 7}", "Network backup failed: {0}", [f.get("error") or "?"],
                   "warn", "opt:offsitetool")

    # --- the update guard went back to the old version (guard.py)
    def _rollback(self) -> bool:
        from . import guard
        r = guard.rollback_result()
        if not r or r.get("seen"):
            return False
        guard.mark_seen()
        if r.get("ok"):
            return add("update", f"rollback:{r.get('to')}:{int(r.get('ts') or 0)}",
                       "Version {0} did not start. PixxelSpool went back to {1} by itself; your data is unchanged.",
                       [r.get("to"), r.get("from")], "warn", "opt:updatetool")
        return add("update", f"rollbackfail:{r.get('to')}:{int(r.get('ts') or 0)}",
                   "Version {0} had trouble starting and going back to {1} did not work. Please check the log.",
                   [r.get("to"), r.get("from")], "bad", "opt:updatetool")


def _exists(key: str) -> bool:
    with db.session() as conn:
        return conn.execute("SELECT 1 FROM notices WHERE key = ?", (key,)).fetchone() is not None
