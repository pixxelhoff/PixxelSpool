"""Colors and brands, shop prices, search, taking over spools from Spoolman."""
from __future__ import annotations


from starlette.requests import Request

from .. import brands, db, logic, queries, scanning
from ..live import broadcast
from ..web import Body, Router

router = Router()

# ------------------------------------------------------------------ brands, prices, weighing, statistics

@router.get("/api/brands")
def brands_list():
    with db.session() as conn:
        return {"lines": brands.custom_lines(conn), "materials": brands.MATERIALS}


@router.post("/api/brands/line")
def brands_line(payload: dict = Body()):
    with db.session() as conn:
        ln = brands.save_line(conn, payload)
    broadcast({"type": "changed"})
    return ln


@router.delete("/api/brands/line/{line_id}")
def brands_line_delete(line_id: int):
    with db.session() as conn:
        brands.delete_line(conn, line_id)
    broadcast({"type": "changed"})
    return {"ok": True}


@router.post("/api/brands/color")
def brands_color(payload: dict = Body()):
    with db.session() as conn:
        p = brands.save_color(conn, payload)
    broadcast({"type": "changed"})
    return p


@router.delete("/api/brands/color/{product_id}")
def brands_color_delete(product_id: int):
    with db.session() as conn:
        brands.delete_color(conn, product_id)
    broadcast({"type": "changed"})
    return {"ok": True}


# ------------------------------------------------------------------ import from Spoolman (read only there)

@router.post("/api/spoolman/fetch")
def spoolman_fetch(payload: dict = Body()):
    from .. import spoolman
    data, base, version = spoolman.fetch(str(payload.get("url") or ""))
    token = spoolman.load(data, base + (f" · Spoolman {version}" if version else ""))
    with db.session() as conn:
        return spoolman.preview(conn, token)


@router.post("/api/spoolman/file")
async def spoolman_file(request: Request):
    from .. import spoolman
    data = spoolman.parse_file(await request.body())
    token = spoolman.load(data, "file")
    with db.session() as conn:
        return spoolman.preview(conn, token)


@router.post("/api/spoolman/commit")
def spoolman_commit(payload: dict = Body()):
    from .. import spoolman
    choices = payload.get("choices") if isinstance(payload.get("choices"), dict) else {}
    labels = payload.get("labels") if isinstance(payload.get("labels"), dict) else {}
    if not any(str(v) != "skip" for v in choices.values()):
        raise logic.InventoryError("Nothing selected")
    db.backup("before-import", series=False)
    with db.session() as conn:
        res = spoolman.commit(conn, str(payload.get("token") or ""), choices,
                              "reserve" if payload.get("where") == "reserve" else "auto",
                              {k: str(v)[:30] for k, v in labels.items() if k in ("location", "lot")})
    broadcast({"type": "changed"})
    return res


@router.get("/api/propose/{product_id}")
def propose_get(product_id: int):
    """BES-2: where a new spool of this color would go now (the proposal of a scan, asked again)."""
    with db.session() as conn:
        r = conn.execute("SELECT l.name FROM products p JOIN lines l ON l.id = p.line_id WHERE p.id = ?", (product_id,)).fetchone()
        if not r:
            raise logic.InventoryError("Color not found")
        return scanning.proposal(conn, product_id, r["name"] or "")


@router.get("/api/prices")
def prices_get():
    with db.session() as conn:
        return brands.price_list(conn)


@router.put("/api/prices")
def prices_put(payload: dict = Body()):
    with db.session() as conn:
        brands.set_prices(conn, payload.get("items") or [])
        return brands.price_list(conn)


@router.get("/api/prices/last/{product_id}")
def price_last(product_id: int, standard: bool = False):
    """Last price paid for the line, or with standard=1 the line's standard price."""
    with db.session() as conn:
        return {"price": (brands.line_price if standard else brands.last_price)(conn, product_id)}


@router.get("/api/search")
def search(q: str = ""):
    with db.session() as conn:
        return queries.search(conn, q) if q.strip() else {"spools": [], "missing": []}


@router.get("/api/catalog")
def catalog():
    with db.session() as conn:
        return queries.catalog(conn)


@router.get("/api/products")
def products():
    with db.session() as conn:
        return [dict(r) for r in conn.execute(
            "SELECT p.*, l.name AS line, l.brand, l.shop_url, l.net_g, l.price AS line_price FROM products p JOIN lines l ON l.id = p.line_id "
            "ORDER BY l.name, p.bambu_no")]


@router.get("/api/usedup")
def used_up():
    """Spools marked as empty, newest first (Options › Used-up spools)."""
    with db.session() as conn:
        return queries.used_up(conn)
