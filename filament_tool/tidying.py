"""Tidying up: how spools look and in which order they belong, the plan and its steps."""
from __future__ import annotations

import re
import sqlite3
from typing import Optional

from . import db, logic, reserves, shelves
from .logic import InventoryError, SPOOL_SELECT

# colors that stand for a metal: together in a line, whatever their hue (gold, silver, bronze, copper ...)
_METAL = re.compile(r"\b(gold|golden|silver|bronze|copper|brass|titan|titanium|chrome|aluminium|aluminum|steel)\b", re.I)


# pale tones that belong with white, whatever their hue (beige, ivory, bone white, cream)
_PALE = re.compile(r"\b(beige|ivory|bone|cream|elfenbein|knochen)", re.I)


_PINK = re.compile(r"(pink|rosa|rose|magenta|fuchsia|plum|pflaume)", re.I)
_METALS = ["gold", "silver", "bronze", "copper"]       # this order, then the other metals (titan, iron grey ...)


def _hue_key(hex_: str, name: str = "") -> tuple:
    """Colors in a line as on a color strip: first the neutral tones (white and the pale tones such as beige,
    then black and anthracite, then grey from dark to light, greyish blue included), then the colors as in a
    rainbow: red, orange, yellow, green, cyan, blue, purple, magenta and pink; then the browns and the metals
    (by name: gold, silver, bronze, copper, then the others). No color known: at the end."""
    h = str(hex_ or "").lstrip("#")[:6]
    try:
        r, g, b = (int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)) if len(h) == 6 else (None,) * 3
    except ValueError:
        r = None
    if r is None:
        return (7, 0, 0)
    import colorsys
    hue, sat, val = colorsys.rgb_to_hsv(r, g, b)
    deg, light = hue * 360, colorsys.rgb_to_hls(r, g, b)[1]
    m = name and _METAL.search(name)
    if m:
        w = next((i for i, x in enumerate(_METALS) if m.group(1).lower().startswith(x[:4])), len(_METALS))
        return (6, w, -light)
    if name and _PALE.search(name):
        return (0, 0, -light)
    if sat < 0.15 or (sat < 0.3 and val < 0.7 and not 10 <= deg <= 60):
        # white, black, grey; a slightly warm pale tone counts as white, a greyish blue as grey
        warm = sat >= 0.04 and 15 <= deg <= 70
        if sat < 0.15 and (val > 0.93 or (warm and val > 0.75)):
            return (0, 0, -light)
        return (1, 0, light) if light < 0.3 else (2, 0, light)     # black and anthracite, then grey from dark to light
    if 10 <= deg <= 50 and (val < 0.72 or (sat < 0.35 and val < 0.9)):
        return (5, 0, -light)      # brown from light to dark: latte, caramel, cocoa, chocolate ...
    # the rainbow from red: a hue just below red (crimson, maroon) counts as red, pinks go to the end
    pos = deg - 360 if deg >= 335 else deg
    if name and _PINK.search(name) or (deg >= 285 and pos > 0):
        pos = 360 + (deg if deg < 335 else deg - 335 + 300) / 10
    return (3, round(pos / 10), -light)


def _spool_key(line: str, bambu_no, product_id, hex_=None, by_hue=None, name: str = "") -> tuple:
    """Order on the levels: line (LINE_ORDER), then color (by hue or Bambu number, see the option), spools of one
    color together."""
    if by_hue is None:
        from . import settings
        by_hue = settings.load().get("color_order", "hue") != "number"
    k = db.sort_key(line or "", bambu_no)
    if not by_hue and not bambu_no:      # other brands have no Bambu number: their colors still in color order
        return k + (_hue_key(hex_, name), product_id or 0)
    return k[:2] + ((_hue_key(hex_, name),) if by_hue else ()) + k[2:] + (product_id or 0,)


# looks that can stand as a block of their own when ordering by color (TIDY_GROUPS: the order of the blocks)
TIDY_GROUPS = ["clear", "silk", "sparkle", "metal", "multi", "glow", "wood"]


def _look(s: dict) -> str:
    """The look of a spool for the color order: clear (translucent), silk, sparkle (glitter, galaxy), metal, multi
    (several colors, gradient), glow, wood; "" for a plain color."""
    several = (s.get("kind") or "single") != "single"
    own = s.get("look_p") or (None if several else s.get("look_l"))      # other brands: set for the color or its line
    if own in TIDY_GROUPS or own == "plain":
        return "" if own == "plain" else own
    line, name = (s.get("line") or ""), (s.get("name_en") or s.get("color_name") or "")
    low = (line + " " + name).lower()
    if "translucent" in low or "transparent" in low or re.search(r"\bclear\b", low):
        return "clear"
    if several or "multi-color" in low or "gradient" in low or "dynamic" in low:
        return "multi"
    if "silk" in low:
        return "silk"
    if "sparkle" in low or "galaxy" in low or "glitter" in low:
        return "sparkle"
    if "metal" in line.lower():         # a plain gold or silver (PLA Basic Gold) is no metal look
        return "metal"
    if "glow" in low:
        return "glow"
    if "wood" in low or "marble" in low:
        return "wood"
    return ""


def _tidy_key(s: dict, how: dict) -> tuple:
    """Order key of a spool for tidying up. how["by"]: "line" (lines one after another, in a line the colors),
    "color" (per material all colors across the lines, the chosen looks as blocks of their own after the plain ones) or
    "mix" (like "color", but the materials mixed: only the color counts)."""
    by_hue = how.get("hue")
    if how.get("by") not in ("color", "mix"):
        return _spool_key(s["line"], s["bambu_no"], s["product_id"], s["hex"], by_hue, name=s.get("name_en") or "")
    mat = db.material(s["line"]) or s["line"]
    mats = list(dict.fromkeys(db.material(x) for x in db.LINE_ORDER))
    look = _look(s) if _look(s) in how.get("groups", ()) else ""
    col = _hue_key(s["hex"], s.get("name_en") or "") if by_hue is not False \
        else (0, str(s["bambu_no"])[2:], str(s["bambu_no"])) if s["bambu_no"] else (1, _hue_key(s["hex"], s.get("name_en") or ""))
    # by Bambu number across the lines: without the first two digits (the line) the number is the color family
    # (1 white/grey/black, 2 red/pink ... 8 brown) and the color in it, so 10100, 11100 and 17100 (white) stand
    # together; other brands after the numbers
    return ((0, "") if how.get("by") == "mix" else (mats.index(mat) if mat in mats else len(mats), mat), (TIDY_GROUPS.index(look) + 1) if look else 0, col,
            db.sort_key(s["line"], s["bambu_no"]), s["product_id"] or 0)


def _tidy_block(s: dict, how: dict):
    """What stands together as a block (a line, or a material with a look): a new block may start on a new level
    or after a free slot."""
    if how.get("by") not in ("color", "mix"):
        return s["line"]
    look = _look(s)
    return ("" if how.get("by") == "mix" else db.material(s["line"]) or s["line"], look if look in how.get("groups", ()) else "")


def _levels(conn: sqlite3.Connection, cab: str) -> dict:
    """Slot id -> its level in a storage (front and back row of a level count as levels of their own)."""
    return {r["id"]: (r["pos"] > 100, r["row"]) for r in conn.execute(
        "SELECT id, row, pos FROM slots WHERE kind = 'cabinet' AND cabinet = ?", (cab,))}


def _front_first(conn: sqlite3.Connection, free: list) -> list:
    """Of these free slots the ones in a front row while there are any: back rows only when the front is full."""
    back = {r[0] for r in conn.execute("SELECT id FROM slots WHERE kind = 'cabinet' AND pos > ?", (db.BACK,))}
    return [x for x in free if x not in back] or free


def in_order(conn: sqlite3.Connection, product_id: int, free: list) -> str:
    """Of these free slots of one storage, the one where a spool of this product keeps line and color order best:
    fewest spools on the wrong side of it, then closest to its own line. Slots that name the material come first."""
    p = conn.execute("SELECT p.bambu_no, p.hex, p.name_en, l.name AS line FROM products p JOIN lines l ON l.id = p.line_id WHERE p.id = ?",
                     (product_id,)).fetchone()
    if not p or len(free) == 1:
        return free[0]
    opts = db.slot_opts_by_id()
    best = max(db.slot_takes(opts.get(x), p["line"]) for x in free)
    cand = _front_first(conn, [x for x in free if db.slot_takes(opts.get(x), p["line"]) == best])
    cab = conn.execute("SELECT cabinet FROM slots WHERE id = ?", (free[0],)).fetchone()["cabinet"]
    order = [r["id"] for r in conn.execute("SELECT id FROM slots WHERE kind = 'cabinet' AND cabinet = ? ORDER BY "
                                           + db.SLOT_ORDER, (cab,))]
    pos = {x: i for i, x in enumerate(order)}
    key = _spool_key(p["line"], p["bambu_no"], product_id, p["hex"], name=p["name_en"] or "")
    rows = [r for r in conn.execute(SPOOL_SELECT + " WHERE s.in_cabinet = 1 AND sl.cabinet = ?", (cab,)) if r["slot_id"] in pos]
    occ = [(pos[r["slot_id"]], _spool_key(r["line"], r["bambu_no"], r["product_id"], r["hex"], name=r["name_en"] or ""), r["line"]) for r in rows]
    # option "each line on a level of its own": a level with another line counts as a mix
    lv = _levels(conn, cab) if next((c for c in db.cabinets() if c["key"] == cab), {}).get("line_rows") else {}
    lines_on = {}
    for r in rows:
        lines_on.setdefault(lv.get(r["slot_id"]), set()).add(r["line"])

    def cost(x):
        i = pos.get(x, 1 << 20)
        mix = bool(lv) and bool(lines_on.get(lv.get(x), set()) - {p["line"]})
        wrong = sum(1 for j, k, _ in occ if (j < i and k > key) or (j > i and k < key))
        near = min((abs(i - j) for j, _, ln in occ if ln == p["line"]), default=0)
        return (mix, wrong, near, i)
    return min(cand, key=cost)


def _waiting(conn: sqlite3.Connection, keep_manual: bool = False, only: Optional[set] = None) -> list:
    """Spools in the reserve whose color has no place in the storage yet (a delivery scanned into the reserve, say): one
    per color, an opened one first. Not colors in the AMS: their spool comes back to the storage.
    After them the further spools of a color where a storage with several spools per color takes their material
    ("_extra": only into such a storage). only: just these spool ids."""
    has = {r[0] for r in conn.execute("SELECT product_id FROM spools WHERE in_cabinet = 1 OR status = 'in_use' OR ams_slot IS NOT NULL")}
    multi = [c for c in db.cabinets() if c.get("multi")]
    out: dict = {}
    more = []
    for r in conn.execute(SPOOL_SELECT + " WHERE s.in_cabinet = 0 AND s.status = 'stored' AND s.slot_id IS NOT NULL ORDER BY s.opened_at IS NULL, s.id"):
        if (keep_manual and r["manual_place"]) or (only is not None and r["id"] not in only):
            continue
        if r["product_id"] not in has and r["product_id"] not in out:
            out[r["product_id"]] = dict(r)
        elif any(db.takes(c, r["line"]) for c in multi):
            more.append({**dict(r), "_extra": True})
    return list(out.values()) + more


def _on_order(conn: sqlite3.Connection) -> list:
    """Colors on the way (shopping list: ordered) that have no place in the storage and are not waiting in the
    reserve: one stand-in each (id = -product id), so tidying up keeps a slot free for it."""
    from . import settings
    pids = [int(e["id"]) for e in settings.load().get("shop_list") or [] if e.get("state") == "ordered" and str(e.get("id", "")).isdigit()]
    if not pids:
        return []
    has = {r[0] for r in conn.execute("SELECT product_id FROM spools WHERE in_cabinet = 1 OR status = 'in_use' OR slot_id IS NOT NULL")}
    out = []
    for pid in dict.fromkeys(pids):
        if pid in has:
            continue
        p = conn.execute("SELECT p.id AS product_id, p.bambu_no, p.hex, p.name_en, p.name_de, p.color_name, p.kind, p.colors, "
                         "p.look AS look_p, l.look AS look_l, l.name AS line FROM products p JOIN lines l ON l.id = p.line_id WHERE p.id = ?", (pid,)).fetchone()
        if p:
            out.append({**dict(p), "id": -pid, "slot_id": None, "status": "ordered", "in_cabinet": 0, "manual_place": 0})
    return out


def tidy_layout(conn: sqlite3.Connection, cab: str = "", tight: Optional[list] = None, keep_manual: bool = False,
                reserve: bool = False, left: Optional[list] = None, how: Optional[dict] = None,
                waiting_home: Optional[dict] = None) -> dict:
    """Storage in order: in every storage (or only this one) the lines one after another, in a line the colors,
    close together from the first slot, the free slots at the end (see _pack).
    Spools in use (AMS) stay, and so do dry boxes, locked slots and slots kept for certain materials with what lies in them.
    reserve: spools waiting in the reserve get their place in the same go, as many as fit (left: those that don't; see
    _wait_places; waiting_home: {spool id: storage} where each would go).
    how: the way of ordering (see _tidy_key; None: the storage's settings), "gap": free slots after every block (a number),
    "rows": each block from a new level (None: the storage's setting), "pin": {spool id: slot} put there by hand
    in the preview, "hold": spool ids that stay where they are, "prefer": spool ids whose colors come in first (scanned now),
    "asis": each storage in the way it is ordered now (by, groups and hue; the ones given first when equal), the spools
    moved as little as possible (gaps and levels as they are)."""
    how = dict(how or {})
    if how.get("hue") is None:
        from . import settings
        how["hue"] = settings.load().get("color_order", "hue") != "number"
    pin = {int(k): v for k, v in (how.get("pin") or {}).items()}
    hold = {int(x) for x in how.get("hold") or ()}
    # a slot put by hand only counts on a storage slot that may change (not a dry box, a locked slot or one kept for
    # materials, not where a spool in use or one kept stays), and only once per slot
    _o, _l = db.slot_opts_by_id(), db.slot_locks(conn)
    # ... in a storage that is being tidied up and takes the spool's material
    _cab = {r["id"]: r["cabinet"] for r in conn.execute("SELECT id, cabinet FROM slots WHERE kind = 'cabinet'")}
    _cabs = {c["key"]: c for c in db.cabinets()}
    _all = {r["id"]: dict(r) for r in conn.execute(SPOOL_SELECT + " WHERE s.in_cabinet = 1 OR s.slot_id IS NOT NULL")}
    _stay = {r["slot_id"] for r in _all.values() if r["in_cabinet"] and (r["id"] in hold or (keep_manual and r["manual_place"]))}
    ok_pin: dict = {}
    for sid, x in pin.items():
        sp = _all.get(sid)
        here = sp and sp["in_cabinet"] and sp["slot_id"]     # a spool in a dry box, a locked or a material slot stays there
        if here and (here in _l or (_o.get(here) or {}).get("dry") or (_o.get(here) or {}).get("mats")):
            continue
        if sp and x in _cab and (not cab or _cab[x] == cab) and db.takes(_cabs.get(_cab[x]) or {}, sp["line"]) \
                and x not in _stay and x not in _l and not (_o.get(x) or {}).get("dry") and not (_o.get(x) or {}).get("mats") \
                and x not in ok_pin.values() and sid not in hold:
            ok_pin[sid] = x
    pin = ok_pin
    pool = [s for s in _waiting(conn, keep_manual) if s["id"] not in pin and s["id"] not in hold]   # held: stays in the reserve
    prefer = {_all[i]["product_id"] for i in (int(x) for x in how.get("prefer") or ()) if i in _all}
    pool.sort(key=lambda s: s["product_id"] not in prefer)     # the spools scanned now before those that waited already
    orders = _on_order(conn) if how.get("orders") else []
    opts, locks = db.slot_opts_by_id(), db.slot_locks(conn)
    target: dict = {}
    seen: set = set()       # the colors that have their slot, over all storages with one spool per color (color_blocks)
    per: dict = {}          # every storage: its slots, the ones to fill in order, what moves, the free kept slots, the room
    for c in db.cabinets():
        slots = [r["id"] for r in conn.execute("SELECT id FROM slots WHERE kind = 'cabinet' AND cabinet = ? ORDER BY "
                                               + db.SLOT_ORDER, (c["key"],))]
        here = [dict(r) for r in conn.execute(SPOOL_SELECT + " WHERE s.in_cabinet = 1 AND sl.cabinet = ?", (c["key"],))]
        special = {x for x in slots if (opts.get(x) or {}).get("dry") or (opts.get(x) or {}).get("mats") or x in locks}
        fixed = {s["slot_id"] for s in here if s["id"] not in pin and (s["slot_id"] in special
                 or (keep_manual and s.get("manual_place")) or s["id"] in hold)}     # spools put there by hand stay, if wanted
        pinned = {sid: x for sid, x in pin.items() if x in slots and x not in fixed and x not in special}
        taken = {s["slot_id"] for s in here}
        out: dict = {}      # one spool per color (option switched off later): the further ones go to the reserve
        if not c.get("multi"):
            for s in sorted(here, key=lambda s: (s["slot_id"] not in fixed and s["id"] not in pin, slots.index(s["slot_id"]) if s["slot_id"] in slots else 0)):
                if s["product_id"] in seen and s["id"] not in pin and s["slot_id"] not in fixed:
                    try:
                        out[s["id"]] = reserves.reserve_for(conn, s["line"])
                    except InventoryError:      # no reserve: it stays where it is
                        fixed.add(s["slot_id"])
                seen.add(s["product_id"])
        here = [s for s in here if s["id"] not in pin and s["id"] not in out]
        seq = [x for x in slots if x not in special and x not in fixed and x not in pinned.values()]
        stay = [s for s in here if s["slot_id"] not in fixed]
        per[c["key"]] = {"c": c, "slots": slots, "seq": seq, "stay": stay, "pinned": pinned, "out": out, "room": max(0, len(seq) - len(stay)),
                         "free": [x for x in slots if x in special and x not in taken]}
    homes, kept, could = _wait_places(conn, pool + orders, per)
    if waiting_home is not None:        # where each waiting spool would go (or the storage it belongs to when full)
        waiting_home.update({w["id"]: homes.get(w["id"]) or (could.get(w["id"]) or [None])[0] for w in pool})
    wait = pool + orders if reserve else orders
    if not reserve:
        homes, kept, could = _wait_places(conn, orders, per)
    if left is not None:
        left.extend(s for s in wait if s["id"] not in homes and (not cab or cab in could.get(s["id"], ())))
    for key, p in per.items():
        if cab and key != cab:
            continue
        c, slots, seq, stay, pinned = p["c"], p["slots"], p["seq"], p["stay"], p["pinned"]
        target.update(p["out"])
        idx = {x: i for i, x in enumerate(slots)}
        target.update({s["id"]: kept[s["id"]] for s in wait if kept.get(s["id"]) in slots})     # onto the slot kept for it
        new = [s for s in wait if homes.get(s["id"]) == key and s["id"] not in kept]
        # "asis": each storage in the way it is ordered now (own first when equal), see below
        hw = {**how, **_gap_way(key, _cab_rows(conn, key)[1], how, {})} if how.get("asis") else how
        mov = sorted(stay + new, key=lambda s: (_tidy_key(s, hw), idx.get(s["slot_id"], 0)))
        for s in mov:
            s["_blk"] = _tidy_block(s, hw)
        if len(mov) > len(seq):
            if pinned:              # spools put here by hand from elsewhere leave too little room: without them
                for lst in (tight, left):
                    if lst is not None:
                        lst.clear()
                return tidy_layout(conn, cab, tight, keep_manual, reserve, left, {**how, "pin": {k: v for k, v in pin.items() if k not in pinned}},
                                   waiting_home)
            continue                # does not fit (should not happen): this storage stays as it is
        target.update(pinned)
        if not mov:
            continue
        lv = _levels(conn, c["key"])
        rows = c.get("line_rows") if hw.get("rows") is None else hw["rows"]
        gap = int(hw.get("gap") or 0)
        # "asis": the order kept so that most spools stay, free slots between the blocks and blocks on levels of
        # their own stay where they are
        place = _arrange(mov, seq, None) if hw.get("asis") else None
        place = place or _pack(mov, seq, lv if rows else None, gap)
        if place is None:
            if rows and tight is not None:
                tight.append(c["name"])  # not enough levels for one block each: blocks share levels here
            place = _pack(mov, seq, lv if rows else None, gap, fill=True)   # as many as fit
        target.update(place or {})
    return target


def _wait_places(conn: sqlite3.Connection, wait: list, per: dict) -> tuple:
    """Where spools waiting in the reserve go when tidying up (per: storage key -> its free kept slots "free" and its
    "room"), in turn: a free slot kept for one (locked for its color or line, or naming its material), else a storage
    with room left: one that names its material, then one that takes everything, the home storage first (a further
    spool of a color: only a storage with several per color, the one holding the color first).
    ({spool id: storage key}, {spool id: kept slot}, {spool id: [the storages that take it]})"""
    opts, locks, cabs = db.slot_opts_by_id(), db.slot_locks(conn), db.cabinets()
    multi = {c["key"] for c in cabs if c.get("multi")}
    free = [x for p in per.values() for x in p["free"]]
    cab_of = {x: k for k, p in per.items() for x in p["slots"]}
    room = {k: p["room"] for k, p in per.items()}
    has: dict = {}
    for r in conn.execute("SELECT s.product_id, sl.cabinet FROM spools s JOIN slots sl ON sl.id = s.slot_id WHERE s.in_cabinet = 1"):
        has.setdefault(r[0], set()).add(r[1])
    homes, kept, could = {}, {}, {}
    for w in wait:
        pid, line = w["product_id"], w["line"]
        mine = [] if w.get("_extra") else shelves.kept_slots(conn, pid, free) or \
            [x for x in free if db.slot_takes(opts.get(x), line) == 2 and shelves.lock_fit(locks.get(x), pid, shelves.line_id(conn, pid))]
        if mine:
            kept[w["id"]] = mine[0]
            free.remove(mine[0])
            homes[w["id"]] = cab_of[mine[0]]
            could[w["id"]] = [cab_of[mine[0]]]
            has.setdefault(pid, set()).add(cab_of[mine[0]])
            continue
        home = db.home_cabinet(line)
        ok = sorted((c["key"] for c in cabs if db.takes(c, line) and (not w.get("_extra") or c["key"] in multi)),
                    key=lambda k: (bool(w.get("_extra")) and k not in has.get(pid, ()), -db.takes(next(c for c in cabs if c["key"] == k), line), k != home))
        could[w["id"]] = ok
        for k in ok:
            if room.get(k, 0) > 0:
                room[k] -= 1
                homes[w["id"]] = k
                has.setdefault(pid, set()).add(k)
                break
    return homes, kept, could


def _pack(mov: list, seq: list, lv: Optional[dict], gap: int = 0, fill: bool = False) -> Optional[dict]:
    """Spools (in order) on slots (in order), close together from the first slot: a block (s["_blk"]: a line, or a
    material with its look) right after the one before, gap: that many free slots between two blocks, lv (slot -> level):
    every block from the start of the next level. The free slots that are left stay together at the end.
    None if it does not fit. fill: when not every block gets that, as many as fit, from the first block on: a block
    starts on a new level only when the spools after it still fit (with gap: and the free slots before every later
    block), else after the free slots (gap) while there is room."""
    out, j, m, n = {}, 0, len(seq), len(mov)
    starts = [k for k in range(m) if k == 0 or (lv is not None and lv.get(seq[k - 1]) != lv.get(seq[k]))]
    blk = [s.get("_blk", s["line"]) for s in mov]
    bounds = [i for i in range(1, n) if blk[i] != blk[i - 1]]
    later = {b: len(bounds) - x - 1 for x, b in enumerate(bounds)}      # block starts after this one
    for i, s in enumerate(mov):
        if i in later:
            k = next((k for k in starts if k >= j), m) if lv is not None else j
            slack = m - j - (n - i)         # free slots left if the rest stands close together
            if lv is not None and (not fill or slack - (k - j) >= later[i] * gap):
                j = k
            elif gap and (lv is None or fill) and (not fill or slack >= 1):
                j += min(gap, slack) if fill else gap
        if j >= m:
            return None
        out[s["id"]] = seq[j]
        j += 1
    return out


def _arrange(mov: list, seq: list, lv: Optional[dict], gap: int = 0) -> Optional[dict]:
    """Spools (in order) on slots (in order), keeping the order, so that most spools stay where they are. A line
    stands together without gaps; free slots stay between the lines (room for the next spool of a line).
    lv (slot -> level): every line starts on a level after the one the line before ended on. None if impossible.
    gap: at least that many free slots between two blocks (if the next block does not start on a new level anyway).
    A block is s["_blk"] (the line, or what _tidy_block says). best[i][j]: most staying with spool i on slot j (-1: impossible)."""
    blk = [s.get("_blk", s["line"]) for s in mov]
    n, m = len(mov), len(seq)
    NEG = -1
    best = [[NEG] * m for _ in range(n)]
    back = [[-1] * m for _ in range(n)]
    for i in range(n):
        first = lv is not None and i > 0 and blk[i] != blk[i - 1]
        run, arg = NEG, -1      # best of the spool before on a slot before j (and on an earlier level if first)
        k = 0
        for j in range(m):
            stay = int(mov[i]["slot_id"] == seq[j])
            if i == 0:          # the first line starts at the first slot, no gap in front
                best[i][j] = stay if j == 0 else NEG; continue
            if first and j > 0 and lv.get(seq[j - 1]) == lv.get(seq[j]):   # a line starts at the start of a level
                # (still collect what lies before for the slots further on)
                while k < j and lv.get(seq[k]) != lv.get(seq[j]):
                    if best[i - 1][k] > run:
                        run, arg = best[i - 1][k], k
                    k += 1
                continue
            if first:
                while k < j and lv.get(seq[k]) != lv.get(seq[j]):
                    if best[i - 1][k] > run:
                        run, arg = best[i - 1][k], k
                    k += 1
            elif not first and i > 0 and blk[i] != blk[i - 1]:   # a new line: free slots may lie between
                d = 1 + int(gap)
                if j >= d and best[i - 1][j - d] > run:
                    run, arg = best[i - 1][j - d], j - d
            else:                                    # within a line: right after the spool before, no gap
                run, arg = (best[i - 1][j - 1], j - 1) if j > 0 else (NEG, -1)
            if run >= 0:
                best[i][j], back[i][j] = run + stay, arg
    j = max(range(m), key=lambda x: (best[n - 1][x], -x))
    if best[n - 1][j] < 0:
        return None
    out = {}
    for i in range(n - 1, -1, -1):
        out[mov[i]["id"]] = seq[j]; j = back[i][j]
    return out


def tidy_plan(conn: sqlite3.Connection, cab: str = "", keep_manual: bool = False, reserve: bool = False,
              how: Optional[dict] = None) -> dict:
    """The moves that put the storage in order (see tidy_layout), to carry out one after another."""
    tight: list = []
    left: list = []
    wh: dict = {}
    target = tidy_layout(conn, cab, tight, keep_manual, reserve, left, how, wh)
    ordered = {slot: dict(conn.execute("SELECT p.id, p.hex, p.bambu_no, p.name_en, p.name_de, p.color_name, l.name AS line FROM products p "
                                       "JOIN lines l ON l.id = p.line_id WHERE p.id = ?", (-sid,)).fetchone())
               for sid, slot in target.items() if sid < 0}       # slots kept free for colors on the way
    target = {sid: slot for sid, slot in target.items() if sid > 0}
    steps, spools = tidy_steps(conn, target)
    # spools put on their slot by hand that would move: the page asks whether they move along
    manual = sum(1 for sid, t in target.items() if spools.get(sid, {}).get("manual_place") and spools[sid]["slot_id"] != t)
    return {"steps": steps, "target": {str(k): v for k, v in target.items()}, "tight": tight, "manual": manual,
            "ordered": ordered, "on_order": len(_on_order(conn)),
            "reserve": sum(1 for sid in target if not spools[sid]["in_cabinet"]),
            # spools in the reserve without a slot; colors on order (id < 0) that find no free slot are counted apart
            "left": sum(1 for s in left if s["id"] > 0), "left_orders": sum(1 for s in left if s["id"] < 0),
            "waiting": len(_waiting(conn)),
            "waiting_home": {str(w["id"]): wh.get(w["id"], db.home_cabinet(w["line"])) for w in _waiting(conn)},
            "line_order": db.LINE_ORDER}


def has_reserve(conn: sqlite3.Connection) -> bool:
    return conn.execute("SELECT 1 FROM slots WHERE kind = 'overflow' LIMIT 1").fetchone() is not None


def gaps_plan(conn: sqlite3.Connection, how: Optional[dict] = None) -> dict:
    """Bulk inventory, "only into gaps": the spools waiting in the reserve go to free slots (where a new spool of their
    color would go, see propose_slot), everything else stays where it is. Same answer as tidy_plan.
    how: "pin" {spool id: slot} put on a free slot by hand in the preview, "hold" spool ids left in the reserve,
    "only" spool ids: just these (the spools scanned now)."""
    how = how or {}
    pin = {int(k): str(v) for k, v in (how.get("pin") or {}).items()}
    hold = {int(x) for x in how.get("hold") or ()}
    only = {int(x) for x in how.get("only") or ()}
    # only: just the spools scanned now, not what waited in the reserve before
    waiting = _waiting(conn, only=only or None)
    waiting.sort(key=lambda r: _tidy_key(r, {"by": "mix"}))
    ids = {w["id"] for w in waiting}
    target: dict = {}
    left = 0
    ways: dict = {}
    began = not conn.in_transaction
    if began:       # the write lock right away: waits for another change instead of failing as "locked"
        conn.execute("BEGIN IMMEDIATE")
    conn.execute("SAVEPOINT gaps")      # each spool takes its slot, so the next one sees it taken; undone at the end
    try:
        free = set(shelves.free_cabinet_slots(conn))
        for sid, slot in pin.items():
            if sid in ids and sid not in hold and slot in free:
                conn.execute("UPDATE spools SET slot_id = ?, in_cabinet = 1 WHERE id = ?", (slot, sid))
                free.discard(slot)
                target[sid] = slot
        for w in waiting:
            if w["id"] in target or w["id"] in hold:
                continue
            if shelves.cabinet_spool(conn, w["product_id"]) is None:
                choice = shelves.slot_choices(conn, w["product_id"], w["line"])
            else:       # a further spool of a color: beside it in a storage with several per color
                choice = [x for x in [reserves.multi_slot(conn, w["product_id"], w["line"])] if x]
            if not choice:
                left += 1
                continue
            slot = choice[0] if len(choice) == 1 else _gap_slot(conn, w, choice, how, ways)
            conn.execute("UPDATE spools SET slot_id = ?, in_cabinet = 1 WHERE id = ?", (slot, w["id"]))
            target[w["id"]] = slot
    finally:
        conn.execute("ROLLBACK TO gaps")
        conn.execute("RELEASE gaps")
        if began:
            conn.rollback()
    _gaps_in_turn(conn, target, {w["id"]: w for w in waiting}, how, ways, {k for k, v in pin.items() if target.get(k) == v})
    steps, _spools = tidy_steps(conn, target)
    return {"steps": steps, "target": {str(k): v for k, v in target.items()}, "tight": [], "manual": 0, "ordered": {},
            "on_order": 0, "reserve": len(target), "left": left, "waiting": len(waiting), "waiting_home": {},
            "line_order": db.LINE_ORDER}


def _gaps_in_turn(conn: sqlite3.Connection, target: dict, spools: dict, how: dict, ways: dict, keep: set) -> None:
    """Spools put into one gap one after the other can stand the wrong way round among themselves (the first one took
    the slot beside a spool): in every gap (free slots side by side on one level) they are put in the storage's order,
    where each of them fits the others' slots just as well. keep: spools placed by hand. Changes target."""
    opts, locks = db.slot_opts_by_id(), db.slot_locks(conn)
    taken = {r[0] for r in conn.execute("SELECT slot_id FROM spools WHERE in_cabinet = 1")} | {target[k] for k in keep if k in target}
    at = {slot: sid for sid, slot in target.items() if sid not in keep and sid in spools}
    fit = lambda s, x: (db.slot_takes(opts.get(x), s["line"]), shelves.lock_fit(locks.get(x), s["product_id"], s["line_id"]))
    for c in db.cabinets():
        order = [r["id"] for r in conn.execute("SELECT id FROM slots WHERE kind = 'cabinet' AND cabinet = ? ORDER BY "
                                               + db.SLOT_ORDER, (c["key"],))]
        if sum(1 for x in order if x in at) < 2:
            continue
        lv, runs, way = _levels(conn, c["key"]), [[]], None
        for x in order:
            if x in taken or (runs[-1] and lv.get(x) != lv.get(runs[-1][-1])):
                runs.append([])
            if x not in taken:
                runs[-1].append(x)
        for run in runs:
            slots = [x for x in run if x in at]
            group = [spools[at[x]] for x in slots]
            if len(slots) < 2 or any(fit(s, x) != fit(s, target[s["id"]]) for s in group for x in slots):
                continue
            way = way or _gap_way(c["key"], _cab_rows(conn, c["key"])[1], how, ways)
            for x, s in zip(slots, sorted(group, key=lambda s: _tidy_key(s, way))):
                target[s["id"]] = x


# the ways a storage may be ordered: the one its spools follow best is the order it has now
_WAYS = [{"by": b, "hue": h} for b in ("mix", "color", "line") for h in (True, False)]     # hue: by hue, or by number


def _cab_rows(conn: sqlite3.Connection, cab: str) -> tuple:
    """(slot position by id, the spools of this storage in slot order)"""
    order = [r["id"] for r in conn.execute("SELECT id FROM slots WHERE kind = 'cabinet' AND cabinet = ? ORDER BY "
                                           + db.SLOT_ORDER, (cab,))]
    pos = {x: i for i, x in enumerate(order)}
    rows = sorted((dict(r) for r in conn.execute(SPOOL_SELECT + " WHERE s.in_cabinet = 1 AND sl.cabinet = ?", (cab,))
                   if r["slot_id"] in pos), key=lambda r: pos[r["slot_id"]])
    return pos, rows


def _out_of_turn(rows: list, way: dict) -> int:
    """How many pairs of spools stand the wrong way round for this order."""
    ks = [_tidy_key(r, way) for r in rows]
    return sum(1 for i in range(len(ks)) for j in range(i + 1, len(ks)) if ks[i] > ks[j])


def _ways(own: Optional[dict]) -> list:
    own = {k: own[k] for k in ("by", "groups", "hue") if own and own.get(k) is not None}
    return ([own] if own.get("by") else []) + _WAYS


def storage_way(conn: sqlite3.Connection, own: Optional[dict] = None) -> dict:
    """The order the storage has now, over all its storages: by color across the lines ("mix"), by color per material,
    by line; by hue or by number. The way with the fewest spools out of turn; own (the way set for tidying up) first
    when equal."""
    rows = [_cab_rows(conn, c["key"])[1] for c in db.cabinets()]
    return _with_looks(rows, min(_ways(own), key=lambda w: sum(_out_of_turn(r, w) for r in rows)))


def _with_looks(rows: list, way: dict) -> dict:
    """The way with the looks that stand as blocks of their own (rows: the spools of each storage, in slot order):
    one look after the other, while that puts fewer spools out of turn."""
    if way.get("by") == "line":
        return way
    looks = sorted({_look(r) for rs in rows for r in rs} - {""} - set(way.get("groups") or ()))
    cost = lambda w: sum(_out_of_turn(rs, w) for rs in rows)
    best = cost(way)
    while looks and best:
        n, lk = min((cost({**way, "groups": [*(way.get("groups") or []), x]}), x) for x in looks)
        if n >= best:
            break
        way, best = {**way, "groups": [*(way.get("groups") or []), lk]}, n
        looks.remove(lk)
    return way


def _gap_way(cab: str, rows: list, how: dict, ways: dict) -> dict:
    """The order a storage has now (rows: its spools), worked out once per plan (ways: by storage)."""
    if cab not in ways:
        ways[cab] = _with_looks([rows], min(_ways(how), key=lambda w: _out_of_turn(rows, w)))
    return ways[cab]


def _gap_slot(conn: sqlite3.Connection, s: dict, free: list, how: dict, ways: dict) -> str:
    """Of these free slots of one storage, the one where the spool s fits the order the storage has now: the storage
    is not ordered anew, so its own order counts (by color across the lines, by line, by number ...: the way its
    spools follow with the fewest out of turn; the way set for tidying up first when equal). Then the fewest spools
    on the wrong side of the slot, then right beside a spool rather than amid free slots, then the first."""
    opts = db.slot_opts_by_id()       # slots that name its material first (as for a single new spool)
    best = max(db.slot_takes(opts.get(x), s["line"]) for x in free)
    free = _front_first(conn, [x for x in free if db.slot_takes(opts.get(x), s["line"]) == best])
    cab = conn.execute("SELECT cabinet FROM slots WHERE id = ?", (free[0],)).fetchone()["cabinet"]
    pos, rows = _cab_rows(conn, cab)
    way = _gap_way(cab, rows, how, ways)
    key = _tidy_key(s, way)
    occ = [(pos[r["slot_id"]], _tidy_key(r, way)) for r in rows]
    # by line, with "each line on a level of its own": a level with another line counts as a mix
    lv = _levels(conn, cab) if way.get("by") == "line" and next((c for c in db.cabinets() if c["key"] == cab), {}).get("line_rows") else {}
    lines_on: dict = {}
    for r in rows:
        lines_on.setdefault(lv.get(r["slot_id"]), set()).add(r["line"])

    def cost(x):
        i = pos.get(x, 1 << 20)
        mix = bool(lv) and bool(lines_on.get(lv.get(x), set()) - {s["line"]})
        wrong = sum(1 for j, k in occ if (j < i and k > key) or (j > i and k < key))
        near = min((abs(i - j) for j, _ in occ), default=0)
        return (mix, wrong, near, i)
    return min(free, key=cost)


def _lock_ok(conn: sqlite3.Connection, product_id: int, slot_id: str) -> bool:
    try:
        shelves.check_lock(conn, product_id, slot_id)
        return True
    except InventoryError:
        return False


def lift(conn: sqlite3.Connection, spool_id: int) -> None:
    """Tidying up without a place to park: the spool is held in the hand, in the data it has no slot until its next
    move (rings of spools that wait for each other's slots)."""
    s = logic.get_spool(conn, spool_id)
    if s["slot_id"] is None:
        return
    conn.execute("UPDATE spools SET slot_id = NULL, in_cabinet = 0, updated_at = datetime('now','localtime') WHERE id = ?", (spool_id,))
    logic.log(conn, spool_id, "moved", f"{s['slot_id']} -> hand")


def tidy_steps(conn: sqlite3.Connection, target: dict) -> tuple:
    """The moves, one after another, that bring spools to the slots in target {spool id: slot}: a spool goes where
    the slot is free; a ring (each spool waits for the next one's slot) is opened by holding one spool in the hand.
    Also takes the spools back when tidying up is stopped (target: where they were). (steps, spools by id)"""
    spools = {r["id"]: dict(r) for r in conn.execute(SPOOL_SELECT + " WHERE s.in_cabinet = 1 OR s.slot_id IS NOT NULL "
                                                     "OR (s.status IN ('stored', 'in_use') AND s.slot_id IS NULL)")}     # held in the hand (lift)
    target = {sid: t for sid, t in target.items() if sid in spools}
    cur = {sid: s["slot_id"] for sid, s in spools.items()}
    order = {x: i for i, x in enumerate(free_slots_ordered(conn))}
    pending = {sid: t for sid, t in target.items() if cur.get(sid) != t}
    occ = {slot: sid for sid, slot in cur.items() if slot in order}
    steps = []
    # spools in the AMS that get another slot: their slot is free in the storage already; in the data they leave it
    # first (into the reserve, like a spool held in the hand) and get their new slot when it is free
    for sid in sorted((x for x in pending if spools[x]["status"] == "in_use" and cur[x] in order), key=lambda x: order[cur[x]]):
        try:
            park = reserves.reserve_for(conn, spools[sid]["line"])
        except InventoryError:
            park = None
        steps.append({"spool": spools[sid], "from": cur[sid], "to": "hand", "hold": True, "park": park, "ams": True})
        occ.pop(cur[sid], None); cur[sid] = "hand"
    while pending:
        moved = False
        for sid, t in sorted(pending.items(), key=lambda x: order.get(x[1], 0)):
            if t in occ:
                continue
            occ.pop(cur[sid], None)
            if t in order:      # a reserve is never full
                occ[t] = sid
            steps.append({"spool": spools[sid], "from": cur[sid], "to": t, "hold": False, "ams": spools[sid]["status"] == "in_use"})
            cur[sid] = t; del pending[sid]; moved = True
        if moved:
            continue
        # only rings are left (each spool waits for the next one's slot): one spool comes out and is held in the hand
        ring = [x for x in pending if cur[x] in order]
        if not ring:        # nothing left that can move (should not happen): the rest are plain moves
            steps += [{"spool": spools[x], "from": cur[x], "to": t, "hold": False} for x, t in pending.items()]
            break
        sid = min(ring, key=lambda x: order[cur[x]])
        try:
            park = reserves.reserve_for(conn, spools[sid]["line"])
        except InventoryError:
            park = next((x for x in order if x not in occ and x not in target.values() and _lock_ok(conn, spools[sid]["product_id"], x)), None)
        steps.append({"spool": spools[sid], "from": cur[sid], "to": "hand", "hold": True, "park": park})
        occ.pop(cur[sid], None); cur[sid] = "hand"
    return steps, spools


def ideal_layout(conn: sqlite3.Connection) -> dict:
    """Ideal layout: every spool in its home cabinet; a spool keeps its slot where possible. Spools in use keep
    their slot."""
    spools = [dict(r) for r in conn.execute(SPOOL_SELECT + " WHERE s.in_cabinet = 1")]
    fixed = {s["slot_id"] for s in spools if s["status"] == "in_use"}
    target: dict = {}
    homeless = [s for s in spools if s["status"] != "in_use"]
    used = set(fixed)
    for s in homeless:   # keep the current slot if it stays free
        if s["slot_id"] not in used:
            target[s["id"]] = s["slot_id"]; used.add(s["slot_id"])
    for s in homeless:
        if s["id"] in target:
            continue
        home = db.home_cabinet(s["line"])
        taken = {target[o["id"]] for o in spools if o["id"] in target and o["product_id"] == s["product_id"]}
        multi = shelves.multi_cabs()
        one = {r["id"] for r in conn.execute("SELECT id, cabinet FROM slots WHERE kind = 'cabinet'") if r["cabinet"] not in multi}
        may = shelves.open_slots(conn, s["product_id"], s["line"])
        cand = shelves.not_kept(conn, s["product_id"], [x for x in free_slots_ordered(conn) if x not in used and not (taken and x in one) and x in may])
        pick = next((x for x in cand if x.startswith(db.cab_prefix(home))), cand[0] if cand else s["slot_id"])
        target[s["id"]] = pick; used.add(pick)
    return target


def free_slots_ordered(conn: sqlite3.Connection) -> list:
    return [r["id"] for r in conn.execute("SELECT id FROM slots WHERE kind = 'cabinet' ORDER BY " + db.SLOT_ORDER)]


def plan_moves(conn: sqlite3.Connection, target: dict) -> list:
    """Moves that can be carried out one after another. For circular swaps one spool is parked briefly on a
    free slot (or the shelf)."""
    spools = {s["id"]: dict(s) for s in conn.execute(SPOOL_SELECT + " WHERE s.in_cabinet = 1")}
    cur = {sid: s["slot_id"] for sid, s in spools.items()}
    occ = {slot: sid for sid, slot in cur.items()}
    all_slots = [r["id"] for r in conn.execute(
        "SELECT id FROM slots WHERE kind = 'cabinet' ORDER BY " + db.SLOT_ORDER)]
    pending = [sid for sid, t in sorted(target.items(), key=lambda x: all_slots.index(x[1]))
               if cur.get(sid) != t]
    steps = []

    def do(sid, to, temp=False):
        frm = cur[sid]
        occ.pop(frm, None)
        if not to.startswith(db.res_prefix()):
            occ[to] = sid
        cur[sid] = to
        steps.append({"spool": spools[sid], "from": frm, "to": to, "temp": temp})

    guard = 0
    while pending and guard < 10000:
        guard += 1
        movable = [sid for sid in pending if target[sid] not in occ]
        if movable:
            for sid in movable:
                if target[sid] not in occ:
                    do(sid, target[sid]); pending.remove(sid)
            continue
        sid = pending[0]   # break up a circular swap
        spare = next((x for x in all_slots if x not in occ and x not in target.values()), None)
        do(sid, spare or reserves.reserve_for(conn, spools[sid]['line']), temp=True)
    now_free = set(shelves.free_cabinet_slots(conn))
    seen = set()
    for st in steps:   # doable now: target is free and it is this spool's first step
        sid = st["spool"]["id"]
        st["ready"] = sid not in seen and (st["to"].startswith(db.res_prefix()) or st["to"] in now_free)
        seen.add(sid)
    return steps


def sort_plan(conn: sqlite3.Connection) -> list:
    return plan_moves(conn, ideal_layout(conn))


def reorg_plan(conn: sqlite3.Connection) -> list:
    """Required moves: spools that are not in their home cabinet. Reserve spools on the wrong shelf are included."""
    spools = [dict(r) for r in conn.execute(SPOOL_SELECT + " WHERE s.status != 'empty' AND s.slot_id IS NOT NULL")]
    occupied = {s["slot_id"] for s in spools if s["in_cabinet"]}
    target = {}
    opts, locks = db.slot_opts_by_id(), db.slot_locks(conn)
    home = {ln: db.cab_prefix(db.home_cabinet(ln)) for ln in {s["line"] for s in spools}}      # once per line: each call reads the settings
    order = free_slots_ordered(conn)
    for s in spools:
        if not s["in_cabinet"] or s["status"] == "in_use" or s.get("manual_place"):
            continue
        if db.slot_takes(opts.get(s["slot_id"]), s["line"]) == 2:
            continue        # its slot is kept for this material
        if s["slot_id"] in locks:
            continue        # locked: it stays there
        if not s["slot_id"].startswith(home[s["line"]]):
            may = shelves.open_slots(conn, s["product_id"], s["line"])
            bs_free = [x for x in order if x.startswith(home[s["line"]]) and x in may and x not in occupied
                       and x not in target.values()]
            if bs_free:
                target[s["id"]] = bs_free[0]
    steps = plan_moves(conn, {**{s["id"]: s["slot_id"] for s in spools if s["in_cabinet"]}, **target}) if target else []
    for s in spools:
        if s["in_cabinet"] or s.get("manual_place"):
            continue
        try:   # #174: the reserve it belongs to may be one without storage unit
            dest = reserves.reserve_for(conn, s['line'])
        except InventoryError:
            continue
        if not s["slot_id"].startswith(re.sub(r"\d+$", "", dest)):
            steps.append({"spool": s, "from": s["slot_id"], "to": dest, "temp": False, "ready": True})
    return steps
