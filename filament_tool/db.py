"""SQLite database: schema, migrations, connections, slot layout and the initial stock import."""
from __future__ import annotations

import errno
import json
import logging
import os
import re
import shutil
import sqlite3
import threading
from contextlib import contextmanager
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Iterator, Optional

from . import host, jsonfile

DATA_DIR = host.data_dir()          # repo/data on the Pi, %APPDATA%/PixxelSpool in the Windows app, ~/Library/Application Support/PixxelSpool on the Mac
DB_NAME = "inventory.db"
DB_PATH = DATA_DIR / DB_NAME

# "Reset to factory settings" (Options › System): the request only leaves this marker and restarts. On the next start,
# before anything opens the files, everything PixxelSpool wrote is deleted (the user confirmed it and was advised to
# download a backup first): data, automatic backups, logs, print archive, pictures, caches, sign-ins. PixxelSpool then
# starts like a new installation with the setup assistant. What belongs to the installation stays: setup.json
# (install.sh), options.json (Home Assistant), the update guard, the app's lock and window profile, a catalog put here.
RESET_MARKER = DATA_DIR / "factory-reset.pending"
RESET_FILES = ("inventory.db", "inventory.db-wal", "inventory.db-shm", "settings.json", "bambu.json",
               "homeassistant.json", "auth.json", "auth.bak", "push.json", "offsite.json", "wireless_readers.json", "job_names.json", "job_done.json", "layer_notes.json", "printer_seen.json", "printer_ids.json", "printer_certs.json",
               "settings.damaged.json", "inventory.damaged.db", "inventory.damaged.db-journal", "homeassistant.json.bak", "sent-files.json", "firmware_files.json",
               "ha_links.json", "habuttons.json", "taps.json",      # pairing keys of Home Assistant
               # COD-1/OPT-1: a running stock check, the bulk inventory and its undo list
               "audit.json", "batch.json", "batch-undo.json")
# COD-1: the print archive (print files) and the plate pictures of prints (a new database gives out ids 1, 2, … again);
# the owner's decision: the automatic backups and the printer pictures go too
# and the shop invoices (name, address), the virtual printer (access code, key) and files uploaded for the check
RESET_DIRS = ("archive", "archive-backup", "thumbs", "backups", "printer-images", "invoices", "vprinter", "3mf-check", "timelapse")
RESET_GLOBS = ("hms-*.json", "restore-*.upload", "firmware-*.upload")       # caches: error texts of the printers; uploads that were cut off


def next_product(conn: sqlite3.Connection) -> int:
    """The id for a new color: never one a deleted color had that an order, the shopping list, a minimum, a print or the
    print queue still names (SQLite gives the highest id out again)."""
    from . import printqueue, settings
    st = settings.load()
    used = [i.get("id") for o in st.get("orders") or [] if isinstance(o, dict) for i in o.get("items") or [] if isinstance(i, dict)]
    used += [e.get("id") for e in st.get("shop_list") or [] if isinstance(e, dict)] + list(st.get("min_stock") or {}) + list(st.get("used_up_hidden") or {})
    used += [p for e in printqueue.rows(conn) for p in e["prefer"].values()]
    for q in ("SELECT data FROM spools_trash", "SELECT detail FROM prints WHERE detail LIKE '%product_id%'", "SELECT row FROM prints_trash WHERE row LIKE '%product_id%'"):
        used += [x for r in conn.execute(q) for x in re.findall(r'product_id\\*": ?(\d+)', r[0])]      # (in the trash the quotes are escaped)
    return 1 + max([conn.execute("SELECT COALESCE(MAX(id), 0) FROM products").fetchone()[0]] + [int(x) for x in used if re.fullmatch(r"[0-9]{1,9}", str(x))])


def _factory_reset() -> None:
    if not RESET_MARKER.exists():
        return
    try:
        for name in RESET_FILES:
            # with what an interrupted write left (jsonfile.py; before 1.5 without the .json)
            for f in (DATA_DIR / name, DATA_DIR / (name + ".tmp"), (DATA_DIR / name).with_suffix(".tmp")):
                f.unlink(missing_ok=True)
        for name in RESET_DIRS:
            if (DATA_DIR / name).is_dir():
                shutil.rmtree(DATA_DIR / name)
        for pat in RESET_GLOBS:
            for f in DATA_DIR.glob(pat):
                f.unlink()
        # logs last and without failing: a log file another process still holds (Windows) must not keep the reset open
        shutil.rmtree(DATA_DIR / "logs", ignore_errors=True)
        RESET_MARKER.unlink()
        logging.getLogger("db").info("PixxelSpool reset: data files deleted")
    except OSError as e:
        logging.getLogger("db").warning("Reset not finished, will try again on the next start: %s", e)


_factory_reset()
# a catalog in data/ wins over the bundled one
CATALOG_JSON = DATA_DIR / "bambu_katalog.json"
if not CATALOG_JSON.exists():
    CATALOG_JSON = Path(__file__).resolve().parent / "bambu_katalog.json"

# The cabinet layout lives in data/settings.json ("cabinets"). These values are only the initial state:
# one small storage "1" (3 levels of 6 spools plus a shelf), that the setup wizard invites to adjust.
DEFAULT_CABINETS = [
    {"key": "L", "code": "S", "name": "1", "label": "", "unit": "level", "rows": 3, "per_row": 6,
     "numbering": "num", "shelves": 1, "dry": False, "mats": [], "lower_from": 0, "lower_beside": False, "multi": False,
     "levels": [], "slot_opts": {}},
]
# Order of lines on the rods: common lines first, special ones last
LINE_ORDER = [
    "PLA Basic", "PLA Basic Gradient", "PLA Matte", "PLA Pure", "PLA Lite", "PLA Silk", "PLA Silk Multi-Color", "PLA Silk+", "PLA Translucent",
    "PLA Sparkle", "PLA Metal", "PLA Galaxy", "PLA Marble", "PLA Glow", "PLA Wood", "PLA Palette",
    "PLA Dynamic", "PLA Aero", "PLA Tough", "PLA Tough+", "PLA-CF",
    "PETG Basic", "PETG Matte", "PETG HF", "PETG Translucent", "PETG-CF",
    "ABS", "ABS-GF", "ASA", "ASA Aero", "ASA-CF",
    "TPU for AMS", "TPU 95A HF", "TPU 95A", "TPU 90A", "TPU 85A", "TPU 75A (2.85mm)",
]


def cabinets() -> list:
    from . import settings
    return settings.one("cabinets")


def reserves() -> list:
    """#174/beta.18: the reserves (their reserve areas are overflow slots with the reserve's key); "cab" = the storage
    a reserve belongs to, "" = a place of its own."""
    from . import settings
    return settings.one("reserves") or []


def cab_code(key: str) -> str:
    return next((c["code"] for c in cabinets() + reserves() if c["key"] == key), key)


def cab_prefix(key: str) -> str:
    """Prefix of a cabinet's slot codes, e.g. 'L-'."""
    return cab_code(key) + "-"


def letters() -> dict:
    """Letters of the slot codes: reserve prefix ("Ü"), back row ("H"), front row ("V"), see settings.SLOT_LETTERS."""
    from . import settings
    return settings.slot_letters()


def res_prefix() -> str:
    """Start of every reserve slot code, e.g. 'Ü-'."""
    return letters()["res"] + "-"


def overflow_id(key: str, n: int = 1) -> str:
    return f"{res_prefix()}{cab_code(key)}{n}"


def sort_key(line: str, bambu_no) -> tuple:
    """Sort key: line by LINE_ORDER (unknown lines alphabetically after), then Bambu number = color group."""
    rank = LINE_ORDER.index(line) if line in LINE_ORDER else len(LINE_ORDER)
    return (rank, line.casefold() if rank == len(LINE_ORDER) else "", str(bambu_no or "~"))    # other brands: by name, "eSun" with "Elegoo"


_MAT = re.compile(r"^(PLA|PETG|PET|TPU|TPE|ABS|ASA|HIPS|PAHT|PA\d*|PC|PPA|PPS|PVA|BVOH|SUPPORT|OTHER|SONSTIGES)(?![A-Z])")


def material(line: str) -> str:
    """Material of a line, also for other brands ("Sunlu PETG" -> PETG): the first word that is a material."""
    for word in (line or "").split():
        m = _MAT.match(word.upper())
        if m:
            return m.group(1)
    return ""


def is_dry(line: str) -> bool:
    """Does this line belong in the dry zone?"""
    mat = material(line)
    return bool(mat) and mat not in ("PLA",)


# material groups for "What goes in here?" per storage and reserve (empty list = everything)
MAT_GROUPS = ("PLA", "PETG", "TPU", "ABS", "PA", "SUP", "OTHER")
SENSITIVE = [g for g in MAT_GROUPS if g != "PLA"]      # "moisture-sensitive": the old dry zone


def mat_group(line: str) -> str:
    m = material(line)
    if m == "PLA":
        return "PLA"
    if m in ("PETG", "PET"):
        return "PETG"
    if m in ("TPU", "TPE"):
        return "TPU"
    if m in ("ABS", "ASA", "HIPS"):
        return "ABS"
    if m.startswith("PA") or m in ("PC", "PPA", "PPS"):
        return "PA"
    if m in ("PVA", "BVOH", "SUPPORT"):
        return "SUP"
    return "OTHER"


def takes(c: dict, line: str) -> int:
    """2 = the storage (or reserve) names this material, 1 = it takes everything, 0 = not this material."""
    mats = c.get("mats") or []
    return 1 if not mats else 2 if mat_group(line) in mats else 0


def home_cabinet(line: str) -> str:
    """Cabinet key a line belongs to: first a storage that names its material, then one that takes everything."""
    cabs = cabinets()
    for want in (2, 1):
        for c in cabs:
            if takes(c, line) == want:
                return c["key"]
    return cabs[0]["key"] if cabs else "L"

# Zones: which rows a line prefers (row 1 = top)
ZONES = {
    "PLA Basic": "A-1",
    "PLA Matte": "A-2",
    "PLA Pure": "A-2",
    "PETG Basic": "A-3,A-4",
    "PETG Matte": "A-4",
    "PLA Metal": "B-1",
    "PLA Galaxy": "B-2",
}
DEFAULT_ZONE = "B-3,B-4"

SCHEMA = """
CREATE TABLE IF NOT EXISTS lines (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL UNIQUE,
    complete INTEGER NOT NULL DEFAULT 0,
    zone TEXT
);
CREATE TABLE IF NOT EXISTS products (
    id INTEGER PRIMARY KEY,
    line_id INTEGER NOT NULL REFERENCES lines(id),
    color_name TEXT NOT NULL,
    bambu_no TEXT UNIQUE,
    hex TEXT,
    swatch INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS tag_map (
    variant_id TEXT PRIMARY KEY,
    product_id INTEGER NOT NULL REFERENCES products(id)
);
CREATE TABLE IF NOT EXISTS slots (
    id TEXT PRIMARY KEY,
    kind TEXT NOT NULL CHECK (kind IN ('cabinet', 'overflow')),
    cabinet TEXT NOT NULL,
    row INTEGER NOT NULL,
    pos INTEGER NOT NULL
);
-- slots kept for a color (product_id) or a line (line_id); by position, so new slot codes don't matter. auto = 1: from the
-- option of a whole storage ("lock" in its settings, its key is in lock_cabs)
CREATE TABLE IF NOT EXISTS slot_locks (
    cabinet TEXT NOT NULL,
    row INTEGER NOT NULL,
    pos INTEGER NOT NULL,
    product_id INTEGER REFERENCES products(id) ON DELETE CASCADE,
    line_id INTEGER REFERENCES lines(id) ON DELETE CASCADE,
    auto INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (cabinet, row, pos)
);
CREATE TABLE IF NOT EXISTS lock_cabs (cabinet TEXT PRIMARY KEY);
-- slots kept free for a color on the way (tidying up with "colors on order"); by position like slot_locks. Unlike a lock
-- this one is soft: tidying up and moving by hand ignore it, and it goes as soon as a spool takes the slot or the color
-- is no longer on order (logic.clean_keeps)
CREATE TABLE IF NOT EXISTS slot_keep (
    cabinet TEXT NOT NULL,
    row INTEGER NOT NULL,
    pos INTEGER NOT NULL,
    product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    PRIMARY KEY (cabinet, row, pos)
);
-- ... and the newest spool when they were kept (one row): only one that came after it is the one on the way (shelves.waits_for_slot)
CREATE TABLE IF NOT EXISTS slot_keep_from (spool_id INTEGER NOT NULL);
-- the order of the spools within a reserve as put by hand (Move the spools); others follow by line and number
CREATE TABLE IF NOT EXISTS reserve_order (
    spool_id INTEGER PRIMARY KEY REFERENCES spools(id) ON DELETE CASCADE,
    cabinet TEXT NOT NULL,
    row INTEGER NOT NULL,
    pos INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS spools (
    id INTEGER PRIMARY KEY,
    product_id INTEGER NOT NULL REFERENCES products(id),
    tray_uid TEXT UNIQUE,
    tag_uid TEXT,
    is_refill INTEGER NOT NULL DEFAULT 0,
    weight_g INTEGER,
    production TEXT,
    status TEXT NOT NULL DEFAULT 'stored'
        CHECK (status IN ('stored', 'in_use', 'empty')),
    slot_id TEXT REFERENCES slots(id),
    in_cabinet INTEGER NOT NULL DEFAULT 0,
    note TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);
-- Core rule: at most one spool per filament in the cabinet, one spool per cabinet slot
CREATE UNIQUE INDEX IF NOT EXISTS one_per_slot ON spools(slot_id) WHERE in_cabinet = 1;
CREATE TABLE IF NOT EXISTS usage (
    id INTEGER PRIMARY KEY,
    ts TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    spool_id INTEGER NOT NULL REFERENCES spools(id),
    remain_pct INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS climate (
    id INTEGER PRIMARY KEY,
    ts TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    cabinet TEXT NOT NULL,
    temp REAL,
    hum REAL
);
CREATE INDEX IF NOT EXISTS climate_cab_ts ON climate (cabinet, ts);

CREATE TABLE IF NOT EXISTS notices (
    id INTEGER PRIMARY KEY,
    ts TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    kind TEXT NOT NULL,
    key TEXT NOT NULL UNIQUE,
    level TEXT NOT NULL DEFAULT 'info',
    title TEXT NOT NULL,
    args TEXT NOT NULL DEFAULT '[]',
    link TEXT NOT NULL DEFAULT '',
    read INTEGER NOT NULL DEFAULT 0,
    hidden INTEGER NOT NULL DEFAULT 0
);
-- the messages the printers showed (one row per code), so the user can switch single ones off (Options > Alerts)
CREATE TABLE IF NOT EXISTS printer_msgs (
    ecode TEXT PRIMARY KEY,
    dev TEXT NOT NULL DEFAULT '',
    printer TEXT NOT NULL DEFAULT '',
    level TEXT NOT NULL DEFAULT 'bad',
    text TEXT NOT NULL DEFAULT '',
    last TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    n INTEGER NOT NULL DEFAULT 1,
    off INTEGER NOT NULL DEFAULT 0,
    days TEXT NOT NULL DEFAULT ''
);
-- messages hidden on the printer's card for as long as the printer shows them (one that hangs although it is settled)
CREATE TABLE IF NOT EXISTS printer_msgs_hidden (
    printer TEXT NOT NULL,
    ecode TEXT NOT NULL,
    PRIMARY KEY (printer, ecode)
);
-- the running print's electricity (energy.py): the meter's last reading and what it grew by since the start
CREATE TABLE IF NOT EXISTS energy (
    printer TEXT PRIMARY KEY,
    task TEXT NOT NULL,
    entity TEXT NOT NULL,
    last REAL NOT NULL,
    used REAL NOT NULL DEFAULT 0,
    at REAL NOT NULL,
    -- with a price that changes (energy.weigh): cost of "priced" kWh; the price now, since when, and price x seconds since the last step
    cost REAL NOT NULL DEFAULT 0,
    priced REAL NOT NULL DEFAULT 0,
    rate REAL,
    rated REAL NOT NULL DEFAULT 0,
    rate_sum REAL NOT NULL DEFAULT 0,
    rate_s REAL NOT NULL DEFAULT 0
);
-- how long the bed takes to cool down after a print (bedcool.py): without "secs" it is still warm
CREATE TABLE IF NOT EXISTS cooldowns (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    pid TEXT NOT NULL,
    printer TEXT NOT NULL DEFAULT '',
    name TEXT NOT NULL DEFAULT '',
    task TEXT NOT NULL DEFAULT '',
    at REAL NOT NULL,
    start REAL,
    secs REAL
);
-- dryings in an AMS (amsdry.py), the running ones without "ended": used, last, at as in "energy"; est: partly estimated,
-- late: its start was not seen; clean_*: the part without a print, for what this AMS usually takes
CREATE TABLE IF NOT EXISTS dryings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ts TEXT NOT NULL,
    ended TEXT,
    start REAL NOT NULL,
    seen REAL NOT NULL,
    pid TEXT NOT NULL,
    printer TEXT,
    unit INTEGER NOT NULL,
    ams TEXT NOT NULL,
    temp REAL,
    filament TEXT,
    left_min REAL NOT NULL DEFAULT 0,
    minutes INTEGER,
    entity TEXT NOT NULL DEFAULT '',
    last REAL,
    used REAL NOT NULL DEFAULT 0,
    at REAL NOT NULL,
    printing INTEGER NOT NULL DEFAULT 0,
    est INTEGER NOT NULL DEFAULT 0,
    late INTEGER NOT NULL DEFAULT 0,
    clean_kwh REAL NOT NULL DEFAULT 0,
    clean_h REAL NOT NULL DEFAULT 0,
    kwh REAL,
    power_cost REAL,
    spools TEXT NOT NULL DEFAULT '[]',
    cost REAL NOT NULL DEFAULT 0,
    priced REAL NOT NULL DEFAULT 0,
    rate REAL,
    rated REAL NOT NULL DEFAULT 0,
    rate_sum REAL NOT NULL DEFAULT 0,
    rate_s REAL NOT NULL DEFAULT 0
);
-- what a printer uses while it does nothing (amsdry.py), learned from its meter
CREATE TABLE IF NOT EXISTS energy_idle (
    printer TEXT PRIMARY KEY,
    entity TEXT NOT NULL,
    kwh REAL NOT NULL,
    hours REAL NOT NULL,
    last REAL NOT NULL,
    at REAL NOT NULL
);
-- which spools sat in the AMS slots during the running print (watcher._seat), to go on after a restart
CREATE TABLE IF NOT EXISTS seats (
    printer TEXT PRIMARY KEY,
    task TEXT NOT NULL,
    data TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS prints (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ts TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    task TEXT NOT NULL UNIQUE,
    name TEXT,
    state TEXT,
    grams REAL,
    cost REAL,
    detail TEXT NOT NULL DEFAULT '[]'
);
-- removed prints, kept a while for "Undo" (row: the print as JSON, id: its id)
CREATE TABLE IF NOT EXISTS prints_trash (
    id INTEGER PRIMARY KEY,
    ts TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    row TEXT NOT NULL
);
-- what a print of this file costs others, said before printing (prices.py)
-- deleted spools of the last 30 days with all that belongs to them (spooltrash.py)
CREATE TABLE IF NOT EXISTS spools_trash (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ts TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    spool_id INTEGER NOT NULL,
    data TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS file_prices (
    sha TEXT NOT NULL,
    plate INTEGER NOT NULL,
    price REAL NOT NULL,
    PRIMARY KEY (sha, plate)
);
-- medals (milestones.py): at "" when nobody knows when, v: what its text names (JSON); the row "-": the prints from before were counted
CREATE TABLE IF NOT EXISTS milestones (
    id TEXT PRIMARY KEY,
    at TEXT NOT NULL DEFAULT '',
    v TEXT NOT NULL DEFAULT '{}'
);
-- star and tags of prints (marks.py). key: the print file (prints.archive), or "print:<id>" for a print without one
CREATE TABLE IF NOT EXISTS print_tags (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE COLLATE NOCASE
);
CREATE TABLE IF NOT EXISTS print_marks (
    key TEXT PRIMARY KEY,
    star INTEGER NOT NULL DEFAULT 0,
    tags TEXT NOT NULL DEFAULT '[]'
);
-- what a spool weighed with its empty spool, to the gram, and what was learned from it (learning.py): [[factor, grams]]
CREATE TABLE IF NOT EXISTS weighings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ts TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    spool_id INTEGER NOT NULL,
    g REAL NOT NULL,
    src TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS weighings_spool ON weighings (spool_id, id);
CREATE TABLE IF NOT EXISTS yields (
    spool_id INTEGER PRIMARY KEY,
    data TEXT NOT NULL
);
-- NFC stickers (stickers.py): product_id = the color it is the sample of, spool_id = the spool with a Bambu tag it is stuck
-- on for phones (the sticker of a spool without a tag has neither: it is found by spools.tray_uid), url = the link for phones that is written on it
CREATE TABLE IF NOT EXISTS stickers (
    uid TEXT PRIMARY KEY,
    product_id INTEGER,
    url TEXT NOT NULL DEFAULT '',
    spool_id INTEGER
);
-- print queue (printqueue.py): archived print files waiting for a printer, worked through by pos
CREATE TABLE IF NOT EXISTS queue (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    pos REAL NOT NULL,
    sha TEXT NOT NULL,
    plate INTEGER NOT NULL DEFAULT 1,
    printer TEXT,
    copies INTEGER NOT NULL DEFAULT 1,
    done INTEGER NOT NULL DEFAULT 0,
    prefer TEXT NOT NULL DEFAULT '{}',
    added TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    start_at REAL,
    clear TEXT,
    dry_h INTEGER,
    dry_st TEXT,
    seen REAL
);
CREATE TABLE IF NOT EXISTS events (
    id INTEGER PRIMARY KEY,
    ts TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    spool_id INTEGER REFERENCES spools(id),
    action TEXT NOT NULL,
    detail TEXT
);
"""


def connect(path: Path | None = None) -> sqlite3.Connection:
    conn = sqlite3.connect(str(path or DB_PATH), timeout=10)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


FULL = "There is no disk space left. Please free some space on the device PixxelSpool runs on."
LOCKED = "PixxelSpool is not allowed to write into its data folder. Please check the permissions of the folder."


def latest_day() -> date:
    """The last day that counts as today. A server without a time zone (Docker, VPS) runs in UTC: at the user's home it can be
    tomorrow already."""
    now = datetime.now().astimezone()
    return (now + timedelta(hours=14)).date() if now.utcoffset() == timedelta(0) else now.date()


def disk_full(e: BaseException) -> bool:
    """Did this go wrong because the disk is full? SQLite does not always say so."""
    if isinstance(e, sqlite3.OperationalError):
        if "disk is full" in str(e):
            return True
        try:
            return any(w in str(e) for w in ("unable to open", "disk I/O")) and shutil.disk_usage(DATA_DIR).free < 1024 ** 2
        except OSError:
            return False
    return isinstance(e, OSError) and e.errno in (errno.ENOSPC, getattr(errno, "EDQUOT", errno.ENOSPC))


def cannot_write(e: BaseException) -> str:
    """What to say when the folder with the data takes nothing: it is full, or it can only be read (""= something else)."""
    if disk_full(e):
        return FULL
    if isinstance(e, sqlite3.OperationalError):
        shut = "unable to open" in str(e) and any(p.exists() and not os.access(p, os.W_OK) for p in (DATA_DIR, DATA_DIR / "backups"))
        return LOCKED if shut or "readonly database" in str(e) else ""
    return LOCKED if isinstance(e, OSError) and e.errno in (errno.EROFS, errno.EACCES, errno.EPERM) and str(e.filename or "").startswith(str(DATA_DIR)) else ""


_after: dict = {}      # id(connection of an open session) -> what to do once it is committed (after_commit)


def after_commit(conn: sqlite3.Connection, fn) -> None:
    """Run fn once the session of conn is committed; dropped when it is rolled back. Outside a session: right away."""
    todo = _after.get(id(conn))
    if todo is None:
        fn()
    else:
        todo.append(fn)


@contextmanager
def session(path: Path | None = None, write: bool = False) -> Iterator[sqlite3.Connection]:
    """write: take the write lock right away (BEGIN IMMEDIATE), so what is checked first still holds when it is written;
    two requests at the same time then run one after the other instead of both passing the check."""
    conn = connect(path)
    _after[id(conn)] = todo = []
    try:
        if write:
            conn.execute("BEGIN IMMEDIATE")
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        _after.pop(id(conn), None)
        conn.close()
    for fn in todo:
        try:
            fn()
        except Exception:
            logging.getLogger("db").exception("After commit")


# Backups before small, frequent actions (deleting a spool, finishing a stock check): one copy per series is enough.
# Within this many minutes after such a backup no new one is made, so it keeps the state before the first action.
_copying = threading.Lock()        # two copies at once would take the same name
SERIES_MIN = {"before-delete": 30, "before-audit": 30, "before-batch": 30}
KEEP_EVENT_MIN = 10        # always keep at least this many backups before actions, even when they are old


def _event_backups(folder: Path) -> list:
    """(time, path) of the backups before actions (current naming), newest first."""
    from datetime import datetime
    out = []
    for p in folder.glob("inventory-????-??-??-??????-*.db"):
        try:
            out.append((datetime.strptime(p.name[10:27], "%Y-%m-%d-%H%M%S"), p))
        except ValueError:
            continue
    return sorted(out, reverse=True)


def prune_backups(keep_days: int) -> int:
    """Delete backups before actions that are older than keep_days (with their saved settings), always keeping the
    newest KEEP_EVENT_MIN. Nightly and update backups are handled elsewhere. Returns the number deleted."""
    from datetime import datetime, timedelta
    folder = DATA_DIR / "backups"
    if not folder.is_dir():
        return 0
    limit, n = datetime.now() - timedelta(days=max(1, keep_days)), 0
    for ts, p in _event_backups(folder)[KEEP_EVENT_MIN:]:
        if ts < limit:
            for f in (p, p.with_name(p.stem + "-settings.json"), p.with_name(p.stem + "-files.zip")):
                try:
                    f.unlink()
                    n += f.suffix == ".db"
                except OSError:
                    pass
    return n


def backup(reason: str, series: bool = True) -> Path:
    """Write a consistent copy of the database to data/backups/ (name starts with date and time, then the reason).
    For frequent small actions (SERIES_MIN) a recent backup with the same reason is reused instead."""
    from datetime import datetime, timedelta
    folder = DATA_DIR / "backups"
    folder.mkdir(parents=True, exist_ok=True)
    if series and reason in SERIES_MIN:
        since = datetime.now() - timedelta(minutes=SERIES_MIN[reason])
        recent = next((p for ts, p in _event_backups(folder) if ts >= since and p.name.endswith(f"-{reason}.db")), None)
        if recent is not None:
            return recent
    try:
        from . import settings
        prune_backups(int(settings.load().get("backup_keep_days", 30)))
    except Exception as e:      # pruning must never stop a backup
        logging.getLogger("db").warning("Old backups not pruned: %s", e)
    with _copying:
        at = datetime.now()
        while (target := folder / f"inventory-{at:%Y-%m-%d-%H%M%S}-{reason}.db").exists():      # two in one second: both stay
            at += timedelta(seconds=1)
        copy_to(target)
    return target


def copy_to(target: Path, sound: bool = False) -> None:
    """A consistent copy of the database, the settings next to it. Under its name only when complete: a full disk
    leaves no empty file that looks like a backup. sound: nor when the database is damaged."""
    tmp = target.with_name(target.name + ".tmp")
    try:
        src, dst = connect(), sqlite3.connect(str(tmp))
        try:
            src.backup(dst)
        finally:
            dst.close(); src.close()
        if sound and (why := damaged(tmp)):
            raise ValueError(why)
        tmp.replace(target)
    finally:
        tmp.unlink(missing_ok=True)
    _keep_settings(target)


DAMAGED = "The database in the backup is incomplete or damaged"


def damaged(copy: Path) -> str:
    """Why this copy of the database could not be restored, "" when it can: a damaged database is copied without an error."""
    conn = sqlite3.connect(str(copy))
    try:
        return "" if conn.execute("PRAGMA integrity_check").fetchone()[0] == "ok" else DAMAGED
    except sqlite3.DatabaseError:
        return DAMAGED
    finally:
        conn.close()


def put_aside(back: bool = False) -> None:
    """A database too damaged to be copied or written over: the file is kept as inventory.damaged.db, so that init() begins a
    new one. back: it returns to its place."""
    aside = DB_PATH.with_name("inventory.damaged.db")
    src, dst = (aside, DB_PATH) if back else (DB_PATH, aside)
    for end in ("-journal", ""):        # what SQLite left beside it belongs to it, not to the new one
        a, b = src.with_name(src.name + end), dst.with_name(dst.name + end)
        if a.exists():
            os.replace(a, b)
        elif end:
            b.unlink(missing_ok=True)


def _keep_settings(target: Path) -> None:
    """The settings (storages, orders, credits) next to a copy of the database: restoring it brings both back."""
    try:
        f = DATA_DIR / "settings.json"
        if f.exists():
            jsonfile.write(target.with_name(target.stem + "-settings.json"), f.read_bytes())
    except OSError as e:
        logging.getLogger("db").warning("Settings not saved with the backup: %s", e)


def before_version(version: str) -> str:
    """The first start of another version on this data: keep a copy of database and settings as the old version left them.
    The updater on the Raspberry Pi makes its own copy of the database just before; Docker, Windows, Mac and Home Assistant
    have none. Never stops the start. Returns why there is no copy, "" when all is well."""
    from datetime import datetime, timedelta
    from . import settings
    if not DB_PATH.exists() or settings.load().get("app_version") == version:
        return ""
    try:
        reason = f"before-update-{version}"
        fresh = next((p for ts, p in _event_backups(DATA_DIR / "backups")
                      if p.name.endswith(f"-{reason}.db") and ts >= datetime.now() - timedelta(hours=1)), None)
        if fresh is None:
            backup(reason, series=False)
        elif not fresh.with_name(fresh.stem + "-settings.json").exists():
            _keep_settings(fresh)
    except Exception as e:
        logging.getLogger("db").warning("No backup before the update: %s", e)
        return cannot_write(e) or str(e)[:200]
    return ""


def for_older_version(version: tuple) -> None:
    """Going back to a version before 1.2: it allows only one spool per color in the storages (a unique index) and would
    not start any more. The further ones go to the reserve (without one: no slot); boxes become levels."""
    if tuple(version[:2]) >= (1, 2):
        return
    from . import logic, reserves, settings
    with session() as conn:
        for r in conn.execute("SELECT s.id, l.name FROM spools s JOIN products p ON p.id = s.product_id JOIN lines l ON l.id = p.line_id "
                              "WHERE s.in_cabinet = 1 AND EXISTS (SELECT 1 FROM spools o WHERE o.in_cabinet = 1 AND o.product_id = s.product_id "
                              "AND o.id < s.id)").fetchall():
            try:
                slot = reserves.reserve_for(conn, r["name"])
            except logic.InventoryError:
                slot = None
            conn.execute("UPDATE spools SET in_cabinet = 0, slot_id = ? WHERE id = ?", (slot, r["id"]))
    cabs = cabinets()
    if any(c.get("unit") == "box" for c in cabs):
        settings.store_cabinets([{**c, "unit": "level"} if c.get("unit") == "box" else c for c in cabs])


_BK_PATTERNS = (
    # (regex on the file name, how to read the time from it)
    (re.compile(r"^inventory-(\d{4}-\d{2}-\d{2})\.db$"), "%Y-%m-%d"),                                  # nightly
    (re.compile(r"^inventory-(\d{4}-\d{2}-\d{2}-\d{6})-(.+)\.db$"), "%Y-%m-%d-%H%M%S"),                  # current naming (date, time, reason)
)


def list_backups() -> list:
    """All automatic backups (nightly, before updates, before risky actions), newest first.
    Each: {"name": path relative to data/, "kind", "detail", "time": ISO, "size"}."""
    from datetime import datetime
    out = []
    for path in (DATA_DIR / "backups").glob("*.db"):
        name = path.name
        if not path.stat().st_size:         # left by a full disk
            continue
        for rx, fmt in _BK_PATTERNS:
            m = rx.match(name)
            if not m:
                continue
            mtime = datetime.fromtimestamp(path.stat().st_mtime)
            if fmt == "%Y-%m-%d":            # nightly: the file's own time is more exact than the date in the name
                named = datetime.strptime(m.group(1), fmt)
                ts, reason = (mtime if mtime.date() == named.date() else named), "nightly"
            else:
                try:
                    ts = datetime.strptime(m.group(1), fmt)
                except ValueError:
                    ts = mtime
                reason = m.group(2)
            kind, detail = reason, ""
            if reason.startswith("before-update-"):
                kind, detail = "before-update", reason[len("before-update-"):]
            out.append({"name": str(path.relative_to(DATA_DIR)), "kind": kind, "detail": detail,
                        "time": ts.isoformat(timespec="seconds"), "size": path.stat().st_size})
            break
    out.sort(key=lambda b: b["time"], reverse=True)
    return out


def row_label(cab: dict, row: int) -> str:
    if cab.get("numbering") == "alpha":
        return "".join(chr(65 + d) for d in _alpha(row))
    return str(row)


def _alpha(n: int) -> list:
    out = []
    while n > 0:
        n, r = divmod(n - 1, 26)
        out.insert(0, r)
    return out


# #177: slots of the back row (storage with two rows per level) are stored with pos BACK + position
BACK = 100
# free slots in this order: the front rows of a storage first, its back rows only when the front is full
SLOT_ORDER = "cabinet, pos > 100, row, pos"


def level_slots(cab: dict, row: int) -> int:
    """How many slots a level (rod, box) has: its own number, else per_row."""
    lv = cab.get("levels") or []
    return lv[row - 1] if len(lv) >= row else cab["per_row"]


def slot_opt(cab: dict, row: int, pos: int) -> dict:
    """Options of one slot (off, gap, dry, mats). A back slot has its own ones when they are stored ("row-10x", also
    empty = none), else those of the front slot before it."""
    o = cab.get("slot_opts") or {}
    if pos > BACK and f"{row}-{pos}" in o:
        return o[f"{row}-{pos}"] or {}
    return o.get(f"{row}-{pos - BACK if pos > BACK else pos}") or {}


def special_slots(cab: dict) -> list:
    """(row, pos, options) of every slot of a storage that has options and is not removed."""
    out = []
    for r, p in sorted({(int(k.split("-")[0]), int(k.split("-")[1]) % BACK) for k in cab.get("slot_opts") or {}}):
        for pos in (p, BACK + p) if cab.get("depth") == 2 else (p,):
            o = slot_opt(cab, r, pos)
            if o and not o.get("off"):
                out.append((r, pos, o))
    return out


def slot_opts_by_id() -> dict:
    """Slot id -> its options, for every storage slot that has some (removed slots have no id)."""
    return {slot_label(c, r, pos): o for c in cabinets() for r, pos, o in special_slots(c)}


def slot_number(cab: dict, row: int, pos: int) -> int:
    """The number of a slot on its level. A place taken up by something else ("gap") is not counted: 1 2 3 [crate] 4 5 6.
    Slots removed without "gap" (before 1.2, or "keep the numbers") leave a hole in the numbers: 1 2 3 7 8 9."""
    p = pos - BACK if pos > BACK else pos
    if not cab.get("slot_opts"):
        return p
    rows = (0, BACK) if cab.get("depth") == 2 else (0,)
    return p - sum(1 for q in range(1, p) if all(slot_opt(cab, row, d + q).get("gap") for d in rows))


def usable_slots(cab: dict, row: int) -> int:
    """How many spools a level (rod, box) holds: without the removed slots."""
    rows = (0, BACK) if cab.get("depth") == 2 else (0,)
    return sum(1 for q in range(1, level_slots(cab, row) + 1) for d in rows if not slot_opt(cab, row, d + q).get("off"))


def slot_takes(opts: dict, line: str) -> int:
    """Like takes() for one slot: 2 = it names this material, 1 = no limit of its own, 0 = not this material."""
    return takes(opts or {}, line)


def slot_label(cab: dict, row: int, pos: int) -> str:
    back = pos > BACK
    pos = slot_number(cab, row, pos)
    p = f"{pos:02d}" if cab["per_row"] >= 10 else str(pos)
    return f"{cab['code']}-{row_label(cab, row)}-{p}" + (letters()["back"] if back else "")


def desired_slots(cabs: list, res: Optional[list] = None) -> dict:
    """(kind, key, row, position) -> slot id according to the configuration (res: the reserves, None = the saved ones).
    "shelves" of a storage is from before beta.18 (migrate_reserves turns it into a reserve)."""
    want, pre = {}, res_prefix()
    for r in reserves() if res is None else res:
        for b in range(1, r["areas"] + 1):
            want[("overflow", r["key"], b, 0)] = f"{pre}{r['code']}{b}"
    for c in cabs:
        for r in range(1, c["rows"] + 1):
            for p in range(1, level_slots(c, r) + 1):
                if not slot_opt(c, r, p).get("off"):
                    want[("cabinet", c["key"], r, p)] = slot_label(c, r, p)
                if c.get("depth") == 2 and not slot_opt(c, r, BACK + p).get("off"):
                    want[("cabinet", c["key"], r, BACK + p)] = slot_label(c, r, BACK + p)
        for b in range(1, (c.get("shelves") or 0) + 1):
            want[("overflow", c["key"], b, 0)] = f"{pre}{c['code']}{b}"
    return want


def apply_layout(conn: sqlite3.Connection, cabs: list, res: Optional[list] = None) -> dict:
    """Adapt the slots to the configuration: rename, add, remove.

    Slots holding spools are never removed – in that case a list of errors is returned and nothing changes.
    """
    want = desired_slots(cabs, res)
    existing = [dict(r) for r in conn.execute("SELECT * FROM slots")]
    have = {(r["kind"], r["cabinet"], r["row"], r["pos"]): r["id"] for r in existing}
    gone = [sid for t, sid in have.items() if t not in want]
    blockers = []
    if gone:
        q = ",".join("?" * len(gone))
        for r in conn.execute("SELECT s.id, s.slot_id, l.name AS line, p.color_name FROM spools s "
                              "JOIN products p ON p.id = s.product_id JOIN lines l ON l.id = p.line_id "
                              f"WHERE s.status != 'empty' AND s.slot_id IN ({q})", gone):
            blockers.append({"spool_id": r["id"], "slot": r["slot_id"], "what": f"{r['line']} {r['color_name']}"})
    if blockers:
        return {"ok": False, "blockers": blockers}
    prev_slot = "instr(ams_prev, '@') > 0 AND substr(ams_prev, instr(ams_prev, '@') + 1) = ?"      # "stored@S-1-2", see amsmatch.unbind_back
    # removed slots go first: with a gap the slots behind it take over their codes
    for sid in gone:
        conn.execute("UPDATE spools SET slot_id = NULL WHERE slot_id = ?", (sid,))
        conn.execute("UPDATE spools SET ams_from = NULL WHERE ams_from = ?", (sid,))     # its slot is gone
        conn.execute(f"UPDATE spools SET ams_prev = substr(ams_prev, 1, instr(ams_prev, '@') - 1) WHERE {prev_slot}", (sid,))
        conn.execute("DELETE FROM slots WHERE id = ?", (sid,))
    rename = {have[t]: nid for t, nid in want.items() if t in have and have[t] != nid}
    locked = {tuple(r) for r in conn.execute("SELECT cabinet, row, pos FROM slot_locks")}
    # rename in two steps so swapping codes (e.g. L <-> R) does not collide
    for step in ({o: f"~tmp~{o}" for o in rename}, {f"~tmp~{o}": n for o, n in rename.items()}):
        for old, new in step.items():
            row = conn.execute("SELECT kind, cabinet, row, pos FROM slots WHERE id = ?", (old,)).fetchone()
            conn.execute("INSERT INTO slots VALUES (?, ?, ?, ?, ?)", (new, row[0], row[1], row[2], row[3]))
            conn.execute("UPDATE spools SET slot_id = ? WHERE slot_id = ?", (new, old))
            conn.execute("UPDATE spools SET ams_from = ? WHERE ams_from = ?", (new, old))   # the slot a spool in the AMS left
            conn.execute(f"UPDATE spools SET ams_prev = substr(ams_prev, 1, instr(ams_prev, '@')) || ? WHERE {prev_slot}", (new, old))
            conn.execute("DELETE FROM slots WHERE id = ?", (old,))
    # a new code is no move: a slot unlocked by hand stays unlocked (the trigger lock_move fires on the new slot_id)
    for r in conn.execute("SELECT cabinet, row, pos FROM slot_locks").fetchall():
        if tuple(r) not in locked:
            conn.execute("DELETE FROM slot_locks WHERE cabinet = ? AND row = ? AND pos = ?", tuple(r))
    if rename:
        pat = re.compile(r"(?<![\w-])(" + "|".join(re.escape(o) for o in sorted(rename, key=len, reverse=True)) + r")(?![\w-])")
        for ev in conn.execute("SELECT id, detail FROM events WHERE detail IS NOT NULL").fetchall():
            d = pat.sub(lambda m: rename[m.group(1)], ev["detail"])
            if d != ev["detail"]:
                conn.execute("UPDATE events SET detail = ? WHERE id = ?", (d, ev["id"]))
    added = 0
    for t, nid in want.items():
        if t not in have:
            conn.execute("INSERT OR IGNORE INTO slots VALUES (?, ?, ?, ?, ?)", (nid, t[0], t[1], t[2], t[3]))
            added += 1
    sync_locks(conn, cabs)
    return {"ok": True, "renamed": len(rename), "added": added, "removed": len(gone), "map": rename}


def sync_locks(conn: sqlite3.Connection, cabs: list) -> None:
    """Slot locks after a change of the storages: those of removed slots go; a storage with the option "lock" locks every
    slot that holds a spool for its color, without it the locks that came from the option go (set by hand ones stay)."""
    conn.execute("DELETE FROM slot_locks WHERE NOT EXISTS (SELECT 1 FROM slots s WHERE s.kind = 'cabinet' "
                 "AND s.cabinet = slot_locks.cabinet AND s.row = slot_locks.row AND s.pos = slot_locks.pos)")
    conn.execute("DELETE FROM slot_keep WHERE NOT EXISTS (SELECT 1 FROM slots s WHERE s.kind = 'cabinet' "
                 "AND s.cabinet = slot_keep.cabinet AND s.row = slot_keep.row AND s.pos = slot_keep.pos)")
    had = {r["cabinet"] for r in conn.execute("SELECT cabinet FROM lock_cabs")}
    want = {c["key"] for c in cabs if c.get("lock")}
    for key in had - want:
        conn.execute("DELETE FROM lock_cabs WHERE cabinet = ?", (key,))
        conn.execute("DELETE FROM slot_locks WHERE cabinet = ? AND auto = 1", (key,))
    for key in want - had:
        conn.execute("INSERT INTO lock_cabs VALUES (?)", (key,))
        conn.execute("INSERT OR IGNORE INTO slot_locks (cabinet, row, pos, product_id, auto) SELECT sl.cabinet, sl.row, sl.pos, s.product_id, 1 "
                     "FROM spools s JOIN slots sl ON sl.id = s.slot_id WHERE s.in_cabinet = 1 AND sl.kind = 'cabinet' AND sl.cabinet = ?", (key,))


def slot_keeps(conn: sqlite3.Connection) -> dict:
    """Slot id -> product id of every slot kept free for a color on the way."""
    return {r["id"]: r["product_id"] for r in conn.execute(
        "SELECT s.id, k.product_id FROM slot_keep k JOIN slots s ON s.kind = 'cabinet' "
        "AND s.cabinet = k.cabinet AND s.row = k.row AND s.pos = k.pos")}


def slot_locks(conn: sqlite3.Connection) -> dict:
    """Slot id -> {"product_id", "line_id", "auto"} of every locked slot."""
    return {r["id"]: {"product_id": r["product_id"], "line_id": r["line_id"], "auto": r["auto"]} for r in conn.execute(
        "SELECT s.id, k.product_id, k.line_id, k.auto FROM slot_locks k JOIN slots s ON s.kind = 'cabinet' "
        "AND s.cabinet = k.cabinet AND s.row = k.row AND s.pos = k.pos")}


def init(path: Path | None = None) -> None:
    """Create the schema and the slots, update the color catalog."""
    (path or DB_PATH).parent.mkdir(parents=True, exist_ok=True)
    if (path or DB_PATH).exists() and any(c.get("shelves") for c in cabinets()):
        backup("before-layout-change", series=False)      # the reserves are about to change (migrate_reserves)
    with session(path) as conn:
        conn.executescript(SCHEMA)
        before = {r["name"] for r in conn.execute("PRAGMA table_info(spools)")}
        _migrate(conn)          # first: renaming slots below writes columns an old database does not have yet
        from . import printqueue
        printqueue.ensure(conn)
        migrate_reserves(conn)
        _ensure_slots(conn)
        if "ams_from" not in before:       # alpha.3: until now "ams_frees" missed the spools that were in the AMS when it was switched on
            from . import settings, shelves
            if settings.load().get("ams_frees"):
                shelves.ams_frees_switched(conn, True)
        if CATALOG_JSON.exists():
            sync_catalog(conn, CATALOG_JSON)


def migrate_reserves(conn: sqlite3.Connection) -> bool:
    """beta.18: the reserve areas of a storage ("shelves") become a reserve of their own that belongs to that storage.
    Its code is the storage's code, so the slot codes (Ü-<code><n>) and the spools in them stay as they are."""
    from . import settings
    st = settings.load()
    cabs = st.get("cabinets") or []
    old = [c for c in cabs if (c.get("shelves") or 0) > 0]
    if not old:
        return False
    res = [dict(r) for r in st.get("reserves") or []]
    for r in res:
        r.setdefault("cab", "")
    n = max([int(r["key"][1:]) for r in res if re.fullmatch(r"U\d+", r.get("key", ""))] + [0])
    names = {c["name"].lower() for c in cabs} | {r["name"].lower() for r in res}
    for c in old:
        n += 1
        name, k = f"Reserve {c['name']}"[:24], 2
        while name.lower() in names:
            name, k = f"Reserve {c['name']} {k}"[:24], k + 1
        names.add(name.lower())
        res.append({"key": f"U{n}", "code": c["code"], "name": name, "areas": min(9, int(c["shelves"])),
                    "dry": bool(c.get("dry")), "cab": c["key"]})
        conn.execute("UPDATE slots SET cabinet = ? WHERE kind = 'overflow' AND cabinet = ?", (f"U{n}", c["key"]))
        c["shelves"] = 0
    conn.commit()           # the slots first: a crash before the settings are written leaves the old state
    settings.store_cabinets(cabs, res)
    logging.getLogger("db").info("reserves: %d reserve(s) of storages are entries of their own now", len(old))
    return True


def _ensure_slots(conn: sqlite3.Connection) -> None:
    """Create slots from the configuration; missing rows are added, nothing is deleted."""
    res = apply_layout(conn, cabinets())
    if not res["ok"]:   # configuration conflicts with occupied slots: only add what is missing
        for t, nid in desired_slots(cabinets()).items():
            if not conn.execute("SELECT 1 FROM slots WHERE kind = ? AND cabinet = ? AND row = ? AND pos = ?", t).fetchone():
                conn.execute("INSERT OR IGNORE INTO slots VALUES (?, ?, ?, ?, ?)", (nid, *t))


# notices keep their English text and are translated in the page: texts that were put differently up to 1.4.1. An old
# entry in the bell would show in English otherwise
NOTICE_TEXTS = {
    "Filament running low: {0} ({1}) – spare is at {2}": "Filament running low: {0} ({1}). Spare is at {2}.",
    "Not enough filament: {0} ({1}) – spare is at {2}": "Not enough filament: {0} ({1}). Spare is at {2}.",
    "Next in the queue: {0} – clear the build plate, then start it": "Next in the queue: {0}. Clear the build plate, then start it.",
    "Next in the queue on {1}: {0} – clear the build plate, then start it": "Next in the queue on {1}: {0}. Clear the build plate, then start it.",
    "Printer error {0} – please check the printer": "Printer error {0}. Please check the printer.",
    "Printer error {0} ({1}) – please check the printer": "Printer error {0} ({1}). Please check the printer.",
    "Printer reports {0} error(s) – please check the printer": "Printer reports {0} error(s). Please check the printer.",
    "Received from the slicer: {0} – it is in the print queue": "Received from the slicer: {0}. It is in the print queue.",
    "{3}: humidity {0} % (limit {1} %) – check the desiccant": "{3}: humidity {0} % (limit {1} %). Check the desiccant.",
    "{2}, {3}: humidity {0} % (limit {1} %) – check the desiccant": "{2}, {3}: humidity {0} % (limit {1} %). Check the desiccant.",
}


def _migrate(conn: sqlite3.Connection) -> None:
    """Add columns introduced in later versions (existing data is kept)."""
    conn.executemany("UPDATE notices SET title = ? WHERE title = ?", [(new, old) for old, new in NOTICE_TEXTS.items()])
    for t in ("seats", "energy"):       # the print that runs during the update: its id goes without the file's ending (bambu._bare)
        for end in (".gcode.3mf", ".3mf"):
            conn.execute(f"UPDATE {t} SET task = substr(task, 1, length(task) - ?) WHERE task LIKE 'local:%:_%' || ?", (len(end), end))
    cols = {r["name"] for r in conn.execute("PRAGMA table_info(products)")}
    for name, typ in [("name_en", "TEXT"), ("name_de", "TEXT"), ("variant_id", "TEXT"),
                      ("material_id", "TEXT"), ("colors", "TEXT"), ("kind", "TEXT"),
                      ("in_catalog", "INTEGER NOT NULL DEFAULT 0"),
                      ("discontinued", "INTEGER NOT NULL DEFAULT 0"),      # no longer sold by Bambu Lab
                      ("sold_as", "TEXT"),      # beta.15: "refill" / "spool" = Bambu Lab sells it only that way
                      ("look", "TEXT")]:        # other brands: the look of this color when it differs from its line
        if name not in cols:
            conn.execute(f"ALTER TABLE products ADD COLUMN {name} {typ}")
    if "sku" not in cols:
        conn.execute("ALTER TABLE products ADD COLUMN sku TEXT")
    conn.execute("CREATE UNIQUE INDEX IF NOT EXISTS product_variant ON products(variant_id)")
    # storages with several spools of one color: "one slot per color" is a rule of the storage now (shelves.color_blocks)
    conn.execute("DROP INDEX IF EXISTS one_per_product")
    # lines: other brands (brand set), weights, price, drying, shop link
    lcols = {r["name"] for r in conn.execute("PRAGMA table_info(lines)")}
    for name, typ in [("brand", "TEXT"), ("spool_g", "INTEGER"), ("net_g", "INTEGER"), ("price", "REAL"),
                      ("dry_temp", "INTEGER"), ("dry_hours", "REAL"), ("shop_url", "TEXT"),
                      ("look", "TEXT"),          # other brands: silk, clear, ... ("plain" = none; NULL = from the name)
                      ("count_empty", "INTEGER NOT NULL DEFAULT 0")]:   # other brands: its empty spools take refills
        if name not in lcols:
            conn.execute(f"ALTER TABLE lines ADD COLUMN {name} {typ}")
    scols = {r["name"] for r in conn.execute("PRAGMA table_info(spools)")}
    for name, typ in [("received_at", "TEXT"), ("opened_at", "TEXT"), ("ams_slot", "TEXT"),
                      ("remain_pct", "INTEGER"), ("needs_return", "INTEGER NOT NULL DEFAULT 0"),
                      ("dried_at", "TEXT"), ("tag_json", "TEXT"), ("price", "REAL"),
                      ("measured_g", "INTEGER"), ("measured_at", "TEXT"), ("printer_id", "TEXT"),
                      ("manual_place", "INTEGER NOT NULL DEFAULT 0"),   # slot chosen by hand: "Reorganize" leaves it alone
                      ("refill_ask", "INTEGER NOT NULL DEFAULT 0"),     # refill went into the AMS: ask about the empty spool (2: it was in use before)
                      ("ams_bound", "INTEGER NOT NULL DEFAULT 0"),      # assigned by hand to an AMS slot (no Bambu tag)
                      ("ams_prev", "TEXT"),                             # status before that assignment (for "undo")
                      ("ams_auto", "INTEGER NOT NULL DEFAULT 0")]:      # that assignment PixxelSpool made itself (scanned just before)
        if name not in scols:
            conn.execute(f"ALTER TABLE spools ADD COLUMN {name} {typ}")
    if "import_ref" not in scols:        # 1.1: where an imported spool came from ("spoolman:<id>"), so a second import skips it
        conn.execute("ALTER TABLE spools ADD COLUMN import_ref TEXT")
    for name, typ in (("container", "TEXT"),          # beta: the can, box or vacuum bag it lies in (id from settings "containers")
                      ("exposure", "REAL"),           # days the drying clock has counted (slower in dry places, stops in a can)
                      ("exposure_day", "TEXT"), ("exposure_since", "TEXT"),
                      ("dryer_until", "TEXT")):       # in the filament dryer until then ("YYYY-MM-DD HH:MM:SS")
        if name not in scols:
            conn.execute(f"ALTER TABLE spools ADD COLUMN {name} {typ}")
    for name, typ in (("order_id", "TEXT"),           # the recorded order this spool came with (two orders of one color)
                      ("empty_ams", "TEXT"),          # marked empty while still in this AMS slot: the AMS keeps reporting it
                      ("empty_counted", "INTEGER"),   # marked empty: whether an empty spool was added to the counter
                      ("ams_from", "TEXT"),          # the slot it gave free in the AMS (option "ams_frees"), for switching the option off
                      ("counted_since", "TEXT"),      # in an AMS that can't measure (AMS lite) since then: prints are counted off here
                      ("weighed", "INTEGER NOT NULL DEFAULT 0"),  # its weight counts, not the AMS: prints are counted off it
                      ("ran_out", "TEXT"),            # the printer reported that it ran out during a print (watcher._ran_out)
                      ("ran_g", "REAL"),              # printed from it until then, by the print files (stats.learn)
                      ("weighed_off", "REAL")):       # how far the AMS was off then (points), to notice prints nobody counted
        if name not in scols:
            conn.execute(f"ALTER TABLE spools ADD COLUMN {name} {typ}")
    if "not_ordered" not in scols:       # #180: a spool scanned for the first time that did not come from an open order
        conn.execute("ALTER TABLE spools ADD COLUMN not_ordered INTEGER NOT NULL DEFAULT 0")
    if "price_own" not in scols:         # the price was typed in by hand (not the one from the order)
        conn.execute("ALTER TABLE spools ADD COLUMN price_own INTEGER NOT NULL DEFAULT 0")
    if "k_profile" not in scols:         # 1.4.1: its flow dynamics profile on the printer, JSON (kvalues.py)
        conn.execute("ALTER TABLE spools ADD COLUMN k_profile TEXT")
    if "bought_refill" not in scols:     # beta.2: bought as a refill (stays when the refill later sits on a spool), for prices
        conn.execute("ALTER TABLE spools ADD COLUMN bought_refill INTEGER NOT NULL DEFAULT 0")
        conn.execute("UPDATE spools SET bought_refill = is_refill")
    pcols = {r["name"] for r in conn.execute("PRAGMA table_info(prints)")}
    if "printer" not in pcols:
        conn.execute("ALTER TABLE prints ADD COLUMN printer TEXT")
    if "project" not in pcols:          # beta.2: prints grouped into projects ("Gift for Sam") with total cost
        conn.execute("ALTER TABLE prints ADD COLUMN project TEXT")
    if "note" not in pcols:             # beta.2: "file" = the print file could not be read (amounts can be added by hand)
        conn.execute("ALTER TABLE prints ADD COLUMN note TEXT")
    if "file" not in pcols:             # #192: the file name as the printer reports it (the name may be the user's own)
        conn.execute("ALTER TABLE prints ADD COLUMN file TEXT")
    if "minutes" not in pcols:          # how long the printer said the whole print takes: tells two files of one name apart
        conn.execute("ALTER TABLE prints ADD COLUMN minutes REAL")
    if "archive" not in pcols:          # its print file in the print archive (archive.py: SHA-256) and the plate printed
        conn.execute("ALTER TABLE prints ADD COLUMN archive TEXT")
        conn.execute("ALTER TABLE prints ADD COLUMN plate INTEGER")
    if "skipped" not in pcols:          # objects skipped on the printer during the print (its amounts are too high then)
        conn.execute("ALTER TABLE prints ADD COLUMN skipped INTEGER")
    if "cut" not in pcols:              # which ones (watcher.cut): {number in the print file: the layer it was at}
        conn.execute("ALTER TABLE prints ADD COLUMN cut TEXT")
    if "reason" not in pcols:           # what went wrong (misprints.py), the printer's message it follows from, and how far it got in percent
        conn.execute("ALTER TABLE prints ADD COLUMN reason TEXT")
        conn.execute("ALTER TABLE prints ADD COLUMN reason_code TEXT")
        conn.execute("ALTER TABLE prints ADD COLUMN reached REAL")
    if "price" not in pcols:            # what it costs others, when the user chose the amount (prices.py)
        conn.execute("ALTER TABLE prints ADD COLUMN price REAL")
    if "kwh" not in pcols:              # electricity from the printer's plug (energy.py), with the price of that day
        conn.execute("ALTER TABLE prints ADD COLUMN kwh REAL")
        conn.execute("ALTER TABLE prints ADD COLUMN power_cost REAL")
    for t in ("energy", "dryings"):     # a price per kWh that changes (energy.weigh)
        have = {r["name"] for r in conn.execute(f"PRAGMA table_info({t})")}
        for c in ("cost", "priced", "rated", "rate_sum", "rate_s"):
            if c not in have:
                conn.execute(f"ALTER TABLE {t} ADD COLUMN {c} REAL NOT NULL DEFAULT 0")
        if "rate" not in have:
            conn.execute(f"ALTER TABLE {t} ADD COLUMN rate REAL")
    if "log" not in {r["name"] for r in conn.execute("PRAGMA table_info(seats)")}:      # when the running print reached which progress (watcher.look)
        conn.execute("ALTER TABLE seats ADD COLUMN log TEXT")
    if "name" not in {r["name"] for r in conn.execute("PRAGMA table_info(seats)")}:     # of the print, for a notice when its end was not seen (watcher._lost)
        conn.execute("ALTER TABLE seats ADD COLUMN name TEXT")
    if "cut" not in {r["name"] for r in conn.execute("PRAGMA table_info(seats)")}:      # its skipped objects and from which layer on (watcher.cut)
        conn.execute("ALTER TABLE seats ADD COLUMN cut TEXT")
    if "slots" not in {r["name"] for r in conn.execute("PRAGMA table_info(seats)")}:    # which slots it prints from: some printers say it only at the start (bambu.kept_print)
        conn.execute("ALTER TABLE seats ADD COLUMN slots TEXT")
    if "plate" not in {r["name"] for r in conn.execute("PRAGMA table_info(seats)")}:    # which plate of its file: the A1 does not say it (bambu.kept_print)
        conn.execute("ALTER TABLE seats ADD COLUMN plate INTEGER")
    if "file" not in {r["name"] for r in conn.execute("PRAGMA table_info(seats)")}:     # where the file PixxelSpool sent for it lies on the printer (bambu.kept_print)
        conn.execute("ALTER TABLE seats ADD COLUMN file TEXT")
    if "days" not in {r["name"] for r in conn.execute("PRAGMA table_info(printer_msgs)")}:
        conn.execute("ALTER TABLE printer_msgs ADD COLUMN days TEXT NOT NULL DEFAULT ''")
    if "spool_id" not in {r["name"] for r in conn.execute("PRAGMA table_info(stickers)")}:
        conn.execute("ALTER TABLE stickers ADD COLUMN spool_id INTEGER")
    _prints_autoincrement(conn)
    # spools scanned before: received = day of the first scan
    conn.execute("UPDATE spools SET received_at = date(updated_at) "
                 "WHERE tray_uid IS NOT NULL AND received_at IS NULL")
    conn.execute("UPDATE products SET name_de = color_name WHERE name_de IS NULL")
    conn.execute("UPDATE products SET name_en = color_name WHERE name_en IS NULL")
    # ran out, but put back into storage or into the AMS again: there was something left after all
    conn.execute("CREATE TRIGGER IF NOT EXISTS spool_not_out AFTER UPDATE OF status, ams_slot ON spools WHEN NEW.ran_out IS NOT NULL "
                 "AND (NEW.status = 'stored' OR NEW.ams_slot IS NOT NULL AND NEW.ams_slot IS NOT OLD.ams_slot) "
                 "BEGIN UPDATE spools SET ran_out = NULL, ran_g = NULL WHERE id = NEW.id; END")
    # opening a spool shows up in the history, whichever way it happens (taken out, into the AMS, weighed, by hand)
    conn.execute("CREATE TRIGGER IF NOT EXISTS spool_opened AFTER UPDATE OF opened_at ON spools "
                 "WHEN OLD.opened_at IS NULL AND NEW.opened_at IS NOT NULL "
                 "BEGIN INSERT INTO events (spool_id, action, detail) VALUES (NEW.id, 'opened', ''); END")
    # storages with the option "lock": whatever gets a slot there keeps it for its color
    for name, ev in (("lock_new", "AFTER INSERT"), ("lock_move", "AFTER UPDATE OF slot_id, in_cabinet")):
        conn.execute(f"CREATE TRIGGER IF NOT EXISTS {name} {ev} ON spools WHEN NEW.in_cabinet = 1 AND NEW.slot_id IS NOT NULL "
                     "BEGIN INSERT OR IGNORE INTO slot_locks (cabinet, row, pos, product_id, auto) SELECT cabinet, row, pos, NEW.product_id, 1 "
                     "FROM slots WHERE id = NEW.slot_id AND kind = 'cabinet' AND cabinet IN (SELECT cabinet FROM lock_cabs); END")
    # a slot kept free for a color on the way: no longer once a spool (that one or any other) takes it
    for name, ev in (("keep_new", "AFTER INSERT"), ("keep_move", "AFTER UPDATE OF slot_id, in_cabinet")):
        conn.execute(f"CREATE TRIGGER IF NOT EXISTS {name} {ev} ON spools WHEN NEW.in_cabinet = 1 AND NEW.slot_id IS NOT NULL "
                     "BEGIN DELETE FROM slot_keep WHERE EXISTS (SELECT 1 FROM slots s WHERE s.id = NEW.slot_id AND s.kind = 'cabinet' "
                     "AND s.cabinet = slot_keep.cabinet AND s.row = slot_keep.row AND s.pos = slot_keep.pos); END")
    # the number of a deleted spool goes to the next one: that one is newer than the kept slots all the same (shelves.waits_for_slot)
    conn.execute("CREATE TRIGGER IF NOT EXISTS keep_from AFTER DELETE ON spools WHEN OLD.id <= (SELECT MAX(spool_id) FROM slot_keep_from) "
                 "BEGIN UPDATE slot_keep_from SET spool_id = MIN(spool_id, (SELECT COALESCE(MAX(id), 0) FROM spools)); END")
    # slots kept free before 1.5.1, which did not note when: only spools from now on count as the ones they wait for
    conn.execute("INSERT INTO slot_keep_from SELECT COALESCE((SELECT MAX(id) FROM spools), 0) "
                 "WHERE EXISTS (SELECT 1 FROM slot_keep) AND NOT EXISTS (SELECT 1 FROM slot_keep_from)")
    # a deleted spool takes its messages along: its number goes to a new spool, which would never be told to run low,
    # and the bell would open that one
    conn.execute("CREATE TRIGGER IF NOT EXISTS spool_gone AFTER DELETE ON spools "
                 "BEGIN DELETE FROM notices WHERE key = 'low:' || OLD.id OR key LIKE 'dry:' || OLD.id || ':%'; "
                 "UPDATE notices SET link = '' WHERE link = 'spool:' || OLD.id; END")
    # and what is kept about it: the version before 1.5 (somebody went back for a while) does not know these tables
    conn.execute("CREATE TRIGGER IF NOT EXISTS spool_forgotten AFTER DELETE ON spools BEGIN DELETE FROM weighings WHERE spool_id = OLD.id; "
                 "DELETE FROM yields WHERE spool_id = OLD.id; DELETE FROM stickers WHERE spool_id = OLD.id; END")
    conn.execute("DELETE FROM notices WHERE key LIKE 'low:%' AND CAST(substr(key, 5) AS INTEGER) NOT IN (SELECT id FROM spools)")
    conn.execute("CREATE INDEX IF NOT EXISTS usage_spool ON usage(spool_id, id)")
    conn.execute("CREATE INDEX IF NOT EXISTS spools_product ON spools(product_id)")
    conn.execute("CREATE INDEX IF NOT EXISTS usage_spool_ts ON usage(spool_id, ts)")
    conn.execute("CREATE INDEX IF NOT EXISTS prints_ts ON prints(ts)")
    conn.execute("CREATE INDEX IF NOT EXISTS events_spool ON events(spool_id, id)")
    # alpha.92: a spool assigned by hand to an AMS slot loses that assignment whenever it leaves the AMS, however it happens
    conn.execute("CREATE TRIGGER IF NOT EXISTS ams_unbound AFTER UPDATE OF ams_slot ON spools "
                 "WHEN NEW.ams_slot IS NULL AND NEW.ams_bound = 1 "
                 "BEGIN UPDATE spools SET ams_bound = 0, ams_prev = NULL WHERE id = NEW.id; END")


def _prints_autoincrement(conn: sqlite3.Connection) -> None:
    """Prints get ids that are never given out again (AUTOINCREMENT): a new print must not take the id of a removed
    one, or it shows that print's picture and "Undo" of the removed one fails or the trash loses it (COD-2/STA-1).
    Older databases: the table is copied once into one with AUTOINCREMENT, the counter starts above every id used."""
    sql = (conn.execute("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'prints'").fetchone() or [""])[0]
    if not sql or "AUTOINCREMENT" in sql.upper():
        return
    new = re.sub(r"\bid\s+INTEGER\s+PRIMARY\s+KEY\b", "id INTEGER PRIMARY KEY AUTOINCREMENT", sql, count=1, flags=re.I)
    new = re.sub(r"^CREATE\s+TABLE\s+(IF\s+NOT\s+EXISTS\s+)?\"?prints\"?", "CREATE TABLE prints_new", new, count=1, flags=re.I)
    if "AUTOINCREMENT" not in new or "prints_new" not in new:
        return
    top = max(conn.execute("SELECT COALESCE(MAX(id), 0) FROM prints").fetchone()[0],
              conn.execute("SELECT COALESCE(MAX(id), 0) FROM prints_trash").fetchone()[0])
    try:        # pictures of removed prints whose trash entry is gone already (thumbs/p-<id>.png)
        top = max([top] + [int(m.group(1)) for f in (DATA_DIR / "thumbs").glob("p-*.png")
                            if (m := re.match(r"p-(\d+)", f.name))])
    except OSError:
        pass
    conn.execute("DROP TABLE IF EXISTS prints_new")
    conn.execute(new)
    conn.execute("INSERT INTO prints_new SELECT * FROM prints")
    conn.execute("DROP TABLE prints")
    conn.execute("ALTER TABLE prints_new RENAME TO prints")
    prints_counter(conn, top)


def prints_counter(conn: sqlite3.Connection, top: int) -> None:
    """The next print gets an id above `top`."""
    conn.execute("UPDATE sqlite_sequence SET seq = MAX(seq, ?) WHERE name = 'prints'", (top,))
    if not conn.execute("SELECT 1 FROM sqlite_sequence WHERE name = 'prints'").fetchone():
        conn.execute("INSERT INTO sqlite_sequence (name, seq) VALUES ('prints', ?)", (top,))


def sync_catalog(conn: sqlite3.Connection, path: Path) -> int:
    """Load the Bambu color catalog: update existing products, add missing ones."""
    with open(path, encoding="utf-8") as f:
        colors = json.load(f)["colors"]
    new_id = None
    for c in colors:
        row = conn.execute("SELECT p.id, p.line_id, l.name FROM products p JOIN lines l ON l.id = p.line_id WHERE p.bambu_no = ?",
                           (c["bambu_no"],)).fetchone()
        if not row and c["variant_id"]:     # its number was corrected in the catalog: the same color, with its spools
            row = conn.execute("SELECT p.id, p.line_id, l.name FROM products p JOIN lines l ON l.id = p.line_id WHERE p.variant_id = ?",
                               (c["variant_id"],)).fetchone()
            if row:
                conn.execute("UPDATE products SET bambu_no = ? WHERE id = ?", (c["bambu_no"], row["id"]))
        if c["variant_id"]:                 # a chip number belongs to one color: never fail the start over two of them
            conn.execute("UPDATE products SET variant_id = NULL WHERE variant_id = ? AND id IS NOT ?", (c["variant_id"], row["id"] if row else None))
        new_line = not conn.execute("SELECT 1 FROM lines WHERE name = ?", (c["line"],)).fetchone()
        conn.execute("INSERT OR IGNORE INTO lines (name, zone) VALUES (?, ?)",
                     (c["line"], ZONES.get(c["line"], DEFAULT_ZONE)))
        line_id = conn.execute("SELECT id FROM lines WHERE name = ?", (c["line"],)).fetchone()[0]
        if row and row["line_id"] != line_id:
            # beta.2: gradient / multi-colour spools became lines of their own (e.g. "PLA Basic Gradient");
            # the new line takes over price, weights and drying of the line the colour came from
            if new_line:
                conn.execute("UPDATE lines SET price = o.price, net_g = o.net_g, spool_g = o.spool_g, dry_temp = o.dry_temp, "
                             "dry_hours = o.dry_hours FROM (SELECT * FROM lines WHERE id = ?) AS o WHERE lines.id = ?",
                             (row["line_id"], line_id))
            conn.execute("UPDATE products SET line_id = ? WHERE id = ?", (line_id, row["id"]))
        first = c["colors"][0] if c["colors"] else None
        # "#000000" also means transparent/natural in the catalog -> leave the color empty (real dark colors keep it)
        dark = "Black" in c["name_en"] or c["name_en"] in ("Charcoal", "Key")
        hex_color = first if first and (first != "#000000" or dark) else None
        args = (c["name_en"], c["name_de"], c["variant_id"], c["material_id"],
                json.dumps(c["colors"]), c["kind"])
        disc = 1 if c.get("discontinued") else 0
        sold = c.get("sold_as")
        if row:
            conn.execute("UPDATE products SET name_en = ?, name_de = ?, color_name = ?, variant_id = ?, "
                         "material_id = ?, colors = ?, kind = ?, in_catalog = 1, discontinued = ?, sold_as = ?, "
                         "hex = COALESCE(hex, ?) WHERE id = ?",
                         (args[0], args[1], args[1], *args[2:], disc, sold, hex_color, row[0]))
        else:
            new_id = next_product(conn) if new_id is None else new_id + 1
            conn.execute("INSERT INTO products (id, line_id, color_name, bambu_no, hex, name_en, name_de, "
                         "variant_id, material_id, colors, kind, in_catalog, discontinued, sold_as) "
                         "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)",
                         (new_id, line_id, c["name_de"], c["bambu_no"], hex_color, *args, disc, sold))
    # lines left without any colour (all moved to a new line) are removed
    conn.execute("DELETE FROM lines WHERE brand IS NULL AND NOT EXISTS (SELECT 1 FROM products p WHERE p.line_id = lines.id)")
    # lines Bambu Lab only sells as a 0.5 kg spool (supports, PVA) or a 0.75 kg spool (PPA-CF, PPS-CF): that much
    # filament per spool instead of the usual 1 kg (the standard price is for that spool), unless a weight was set by
    # hand. A spool with a chip reports its own weight anyway.
    try:
        with open(Path(__file__).resolve().parent / "bambu_linien.json", encoding="utf-8") as f:
            lines_info = json.load(f).get("lines", {})
    except (OSError, ValueError):
        lines_info = {}
    for code, grams in (("05", 500), ("075", 750)):
        small = [n for n, v in lines_info.items() if v.get("weight") == code]
        if small:
            conn.execute(f"UPDATE lines SET net_g = ? WHERE brand IS NULL AND net_g IS NULL AND name IN ({','.join('?' * len(small))})",
                         [grams, *small])
    return len(colors)
