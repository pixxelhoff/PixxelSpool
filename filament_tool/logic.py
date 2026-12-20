"""What everything about spools shares: the query for a spool, its history, the error the interface shows."""
from __future__ import annotations

import sqlite3
from typing import Optional

from . import db

SPOOL_SELECT = """
SELECT s.*, p.color_name, p.name_en, p.name_de, p.colors, p.kind, p.bambu_no, p.hex, p.swatch, p.look AS look_p, l.look AS look_l, l.count_empty,
       p.line_id, l.name AS line, l.brand, l.spool_g, l.net_g, l.price AS line_price, l.shop_url,
       l.dry_temp, l.dry_hours, p.sku,
       sl.kind AS slot_kind, sl.cabinet AS slot_cab
FROM spools s
JOIN products p ON p.id = s.product_id
JOIN lines l ON l.id = p.line_id
LEFT JOIN slots sl ON sl.id = s.slot_id
"""


class InventoryError(Exception):
    """Domain error shown to the user (English text, translated in the browser). Mapped to HTTP 409."""


def row(r: Optional[sqlite3.Row]) -> Optional[dict]:
    return dict(r) if r is not None else None


def log(conn: sqlite3.Connection, spool_id: Optional[int], action: str, detail: str = "") -> None:
    conn.execute("INSERT INTO events (spool_id, action, detail) VALUES (?, ?, ?)",
                 (spool_id, action, detail))


def get_spool(conn: sqlite3.Connection, spool_id: int) -> dict:
    r = conn.execute(SPOOL_SELECT + " WHERE s.id = ?", (spool_id,)).fetchone()
    if r is None:
        raise InventoryError("Spool not found")
    sp = {**dict(r), "last_used": last_used(conn, spool_id).get(spool_id)}
    if sp.get("opened_at") and sp.get("status") != "empty":
        from . import drying, settings
        st = settings.load()
        rate, why = drying.dry_rate(sp, st, drying.humidity_now(conn), drying.storage_places(st))
        weeks = st["dry_weeks_dry"] if db.is_dry(sp["line"]) else st["dry_weeks_other"]
        sp["dry_clock"] = {"rate": rate, "why": why, "days": sp.get("exposure"), "limit": weeks * 7}
    return sp


def last_used(conn: sqlite3.Connection, spool_id: Optional[int] = None) -> dict:
    """When a spool was last used: the last time its remaining filament went down (reported by the AMS
    or found by weighing). {spool_id: "YYYY-MM-DD HH:MM:SS"}; spools never used are missing."""
    where = "WHERE spool_id = ?" if spool_id is not None else ""
    rows = conn.execute(
        "SELECT spool_id, MAX(ts) FROM (SELECT spool_id, ts, remain_pct, "
        "LAG(remain_pct) OVER (PARTITION BY spool_id ORDER BY id) AS prev FROM usage " + where + ") "
        "WHERE prev IS NOT NULL AND remain_pct < prev GROUP BY spool_id",
        (spool_id,) if spool_id is not None else ()).fetchall()
    return {r[0]: r[1] for r in rows}
