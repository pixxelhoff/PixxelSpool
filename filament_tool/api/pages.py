"""The pages themselves: the app, the label sheet, the service worker, live events."""
from __future__ import annotations

import asyncio
import json
import re
from html import escape
from pathlib import Path
from urllib.parse import quote

from starlette.requests import Request
from starlette.responses import HTMLResponse, JSONResponse, Response, StreamingResponse

from .. import auth, db, host, live, logic, push, remote, settings, updater
from ..web import Router
from . import access

router = Router()

STATIC = Path(__file__).parent.parent / "static"
LOCALES = Path(__file__).parent.parent / "locales"

# donation pages for the app (Options › About and the one-time note). Empty = no button.
DONATE_LINKS = {
    "github": "pixxelhoff",   # GitHub Sponsors user name -> https://github.com/sponsors/<name>
    "kofi": "pixxelhoff",   # Ko-fi page name -> https://ko-fi.com/<name>
}


@router.get("/")
def index(request: Request):
    html = (STATIC / "index.html").read_text(encoding="utf-8")
    ver = str(int(max(f.stat().st_mtime for f in STATIC.iterdir())))
    from .. import __version__
    html = html.replace("__PM_RELEASE__", __version__).replace("__PM_REPO__", updater.REPO)
    # language: inline the dictionary so the UI starts already translated
    lang = settings.lang(request.headers.get("accept-language", ""))
    words = {}
    if lang != "en":
        try:
            words = json.loads((LOCALES / f"{lang}.json").read_text(encoding="utf-8"))
        except (OSError, ValueError):
            lang, words = "en", {}
    donate = {k: v for k, v in DONATE_LINKS.items() if v}
    boot = "<script>window.PS_LANG=%s;window.PS_DICT=%s;window.PS_DONATE=%s;</script>" % (
        json.dumps(lang), json.dumps(words, ensure_ascii=False).replace("<", "\\u003c"), json.dumps(donate))
    html = html.replace('<html lang="en">', f'<html lang="{lang}">').replace("<script src=\"static/app.js", boot + "<script src=\"static/app.js", 1)
    return HTMLResponse(html.replace("VERSION", ver), headers={"Cache-Control": "no-cache"})


LABEL_TEXTS = ["Labels", "Labels for your storage slots. The QR code opens the slot in PixxelSpool.", "Storage", "all",
               "Reserve areas too", "Size", "Custom", "Content", "Storage name", "Purpose / label", "Position (level and slot)",
               "QR code", "Logo in the QR code", "Look", "Colored strip", "Color", "Rounded corners", "Cut lines", "Sheet",
               "Gap between labels", "Page margin", "Skip fields at the start",
               "For a sheet that is already partly used: the first fields stay empty.", "Print",
               "In the print dialog choose: paper A4, scale 100 % (not “fit to page”), margins “none” and no headers and footers.",
               "Reset settings", "1 label", "{0} labels", "{0} per page", "1 page", "{0} pages", "QR opens {0}",
               "Safari: switch off “Print headers and footers” in the print dialog, otherwise the labels do not fit on the page.",
               "QR code opens", "The .local name keeps working when the router gives PixxelSpool a new IP address.",
               "Direct access is switched off in Home Assistant: a phone can't open these QR codes. Switch on “Direct access” in the app's configuration in Home Assistant.",
               "Printing does not work in the Home Screen app. Copy the link and open it in Safari to print.",
               "Copy link", "Link copied", "Storage slots", "Spools",
               "Labels to stick on your spools. The QR code opens the spool in PixxelSpool.", "Print on", "Label printer",
               "A4 sheet", "Continuous tape: the first number is the tape width, the second the length of one label.",
               "Material", "Brand", "Color name", "Color dot", "Article number", "Hex code", "Storage slot", "Filament left",
               "Received", "Price", "Drying", "Black only (thermal printers)",
               "In the print dialog choose your label printer, the paper size of your labels (continuous tape: its width), "
               "scale 100 % and margins “none”.",
               "not in storage", "1 spool selected", "{0} spools selected", "Search", "Select none", "Select all",
               "Nothing found.", "There are no spools in storage yet.", "Tick the spools you want labels for.",
               "Colors", "One label per color, for example for samples or a box. Tick the colors below.", "QR code leads to",
               "The spool", "The color", "Shop page", "Opens the color in PixxelSpool: stock, your spools, shopping list.",
               "QR opens the shop page", "1 color selected", "{0} colors selected", "Only colors you have",
               "Tick the colors you want labels for.", "Landscape", "Portrait", "Open as PDF", "Download PDF",
               "For label printers with their own app (e.g. Niimbot): open the PDF and share it to the app. One page per label, in exactly the label size.",
               "Generate labels ({0})", "Preview of the first label", "Example", "Back to the preview", "1 slot selected",
               "{0} slots selected", "Tick the slots you want labels for.", "Reserve",
               "A PDF with the A4 pages, to print or keep.", "Spool number", "Box {0} · {1} spools"]


def label_bases(request: Request, addr_choice: str):
    """Addresses a label's QR code can open: the one the page was opened with (on the PC itself: its LAN address)
    and the device's .local name. Returns (bases, chosen base, local)."""
    addr = request.headers.get("host") or "pixxelspool.local:8000"
    scheme = request.headers.get("x-forwarded-proto") or request.url.scheme
    name, _, port = addr.partition(":") if addr.count(":") <= 1 else (addr, "", "")
    if name in ("localhost", "127.0.0.1"):   # opened on the PC or Mac itself: a phone can't reach that address
        addr = host.lan_ip() + (f":{port}" if port else "")
    elif access.ingress_prefix(request):   # opened in Home Assistant's sidebar: the host header is the internal proxy address
        own = (request.scope.get("server") or (None, None))[1]
        addr, scheme = host.lan_ip() + (f":{own}" if own and str(own) != "80" else ""), "http"
        name = addr.partition(":")[0]
    here = f"{scheme}://{addr}/"
    # the QR code may also open the device's .local name: it stays valid when the router hands out a new IP address
    mdns = host.mdns_name()
    # PixxelSpool itself answers plain http on its own port: behind Tailscale HTTPS the browser's scheme and port
    # (https, 443) belong to the proxy and would not work on the .local name
    own_port = (request.scope.get("server") or (None, None))[1] or port
    local = f"http://{mdns}" + (f":{own_port}" if own_port and str(own_port) != "80" else "") + "/" if mdns and name != mdns else ""
    bases = [{"key": "", "url": here}] + ([{"key": "local", "url": local}] if local else [])
    base = local if addr_choice == "local" and local else here
    return bases, base, local


def _shop_url(brand: str, shop_url: str, line: str, name_en: str, color_name: str) -> str:
    """Shop page of a color, as in the app: Bambu Lab store search, other brands their shop link (else a web search)."""
    if brand:
        return shop_url or "https://www.google.com/search?q=" + quote(f"{line} {color_name or ''} filament")
    return settings.store_url(f"{line} {name_en or color_name or ''}")


def _color_targets(conn, ids: list) -> dict:
    """product id -> shop page, for the QR codes of color labels."""
    if not ids:
        return {}
    q = ("SELECT p.id, p.name_en, p.color_name, l.name AS line, l.brand, l.shop_url FROM products p JOIN lines l ON l.id = p.line_id "
         f"WHERE p.id IN ({','.join('?' * len(ids))})")
    return {r["id"]: _shop_url(r["brand"] or "", r["shop_url"] or "", r["line"], r["name_en"] or "", r["color_name"] or "")
            for r in conn.execute(q, ids)}


@router.get("/labels/qr")
def label_qrs(request: Request, target: str = "color", ids: str = "", logo: int = 1, addr: str = ""):
    """QR codes for the labels page, fetched only for the labels that are made (#143: making every code with the page
    was too much work for a Pi): target "slot" opens a storage slot, "spool" a spool, "color" a color in PixxelSpool
    (#130), "shop" a color's shop page."""
    _, base, _ = label_bases(request, addr)
    raw = [x.strip() for x in ids.split(",") if x.strip()][:500]
    if target == "slot":
        keys = [x for x in raw if re.fullmatch(r"[\w.\-]{1,40}", x)]
    else:
        keys = [int(x) for x in raw if x.isdigit()]
    with db.session() as conn:
        shop = _color_targets(conn, keys) if target == "shop" else {}
    out = {}
    for k in keys:
        url = (shop.get(k) if target == "shop" else base + "#slot=" + k if target == "slot"
               else base + f"#spool={k}" if target == "spool" else base + f"#color={k}")
        if url:
            out[k] = remote.qr_label_svg(url, logo=bool(logo) and target != "shop", accent="currentColor")
    return JSONResponse(out, headers={"Cache-Control": "no-store"})


@router.get("/labels")
def labels(request: Request, cab: str = "", logo: int = 1, addr: str = "", fmt: str = "", mode: str = "", spool: int = 0):
    """Printable labels (static/labels.html): slot labels on an A4 sheet, spool labels (mode=spools) or color labels
    (mode=colors, #130: one per color, e.g. for samples) for a label printer or an A4 sheet. The QR codes come from here."""
    bases, base, local = label_bases(request, addr)
    cabs = {c["key"]: c for c in settings.load()["cabinets"]}
    mode = mode if mode in ("spools", "colors") else "slots"
    _t = push._tr

    def where_of(c: dict, kind: str, row: int, pos: int) -> str:
        if kind != "cabinet":
            return _t("Reserve")
        unit = _t("Rod") if c.get("unit") == "rod" else _t("Box") if c.get("unit") == "box" else _t("Level")
        n = db.slot_number(c, row, pos)
        if pos > db.BACK:      # #177: back row
            return _t("{0} {1} · slot {2} · back").format(unit, db.row_label(c, row) if c else row, n)
        return _t("{0} {1} · slot {2}").format(unit, db.row_label(c, row) if c else row, n)

    items = []
    with db.session() as conn:
        if mode == "slots":
            boxes_seen = set()
            for r in conn.execute("SELECT * FROM slots ORDER BY cabinet, kind, row, pos"):
                c = cabs.get(r["cabinet"], {})
                if c.get("unit") == "box" and r["kind"] == "cabinet":
                    # a box is the place: one label per box ("B-3", Box 3 · 4 spools); its QR code opens the first slot
                    if (r["cabinet"], r["row"]) not in boxes_seen:
                        boxes_seen.add((r["cabinet"], r["row"]))
                        items.append({"id": r["id"], "show": f"{c.get('code')}-{db.row_label(c, r['row'])}", "cab": r["cabinet"],
                                      "cabName": str(c.get("name") or r["cabinet"]), "purpose": str(c.get("label") or ""),
                                      "where": _t("Box {0} · {1} spools").format(db.row_label(c, r["row"]), db.usable_slots(c, r["row"]) if c.get("per_row") else 1), "res": False})
                    continue
                items.append({"id": r["id"], "cab": r["cabinet"], "cabName": str(c.get("name") or r["cabinet"]),
                              "purpose": str(c.get("label") or ""), "where": where_of(c, r["kind"], r["row"], r["pos"]),
                              "res": r["kind"] != "cabinet"})
        elif mode == "colors":
            lang = settings.lang()
            for r in conn.execute(
                    "SELECT p.id, p.bambu_no, p.sku, p.name_en, p.name_de, p.color_name, p.hex, p.colors, p.discontinued, "
                    "l.name AS line, l.brand, (SELECT COUNT(*) FROM spools s WHERE s.product_id = p.id AND s.status != 'empty') AS owned "
                    "FROM products p JOIN lines l ON l.id = p.line_id ORDER BY l.brand IS NOT NULL AND l.brand != '', l.brand, l.name, p.bambu_no"):
                items.append({"id": r["id"], "line": r["line"] or "", "brand": r["brand"] or "Bambu Lab",
                              "color": (r["name_de"] if lang == "de" else r["name_en"]) or r["color_name"] or "",
                              "no": r["sku"] or (str(r["bambu_no"]) if r["bambu_no"] else ""),
                              "hex": "#" + str(r["hex"] or "888888").lstrip("#")[:6], "colors": r["colors"] or "",
                              "owned": r["owned"], "disc": bool(r["discontinued"])})
        else:
            lang = settings.lang()
            rows = conn.execute(logic.SPOOL_SELECT.replace("sl.cabinet AS slot_cab", "sl.cabinet AS slot_cab, "
                                                           "sl.row AS slot_row, sl.pos AS slot_pos")
                                + " WHERE s.status != 'empty' ORDER BY sl.cabinet IS NULL, sl.cabinet, sl.kind, sl.row, sl.pos, s.id")
            for r in rows:
                r = dict(r)
                c = cabs.get(r["slot_cab"] or "", {})
                cname = (r["name_de"] if lang == "de" else r["name_en"]) or r["color_name"] or ""
                net = r["net_g"] or 1000
                pct = r["remain_pct"]
                left = round(net * pct / 100) if pct is not None else (None if r["status"] == "in_use" else net)
                items.append({
                    "id": r["id"], "cab": r["slot_cab"] or "", "cabName": str(c.get("name") or r["slot_cab"] or ""),
                    "slot": r["slot_id"] or "", "where": where_of(c, r["slot_kind"], r["slot_row"], r["slot_pos"]) if r["slot_id"] else "",
                    "res": bool(r["slot_id"]) and r["slot_kind"] != "cabinet", "ams": r["ams_slot"] or "",
                    "line": r["line"] or "", "color": cname, "brand": r["brand"] or "Bambu Lab",
                    "no": r["sku"] or (str(r["bambu_no"]) if r["bambu_no"] else ""),
                    "hex": "#" + str(r["hex"] or "888888").lstrip("#")[:6], "colors": r["colors"] or "",
                    "left": left, "net": net, "received": (r["received_at"] or "")[:10],
                    "price": r["price"] if r["price"] is not None else r["line_price"],
                    "dry": settings.unit_text(f"{r['dry_temp']} °C · {r['dry_hours']:g} h") if r["dry_temp"] and r["dry_hours"] else "",
                    "refill": bool(r["is_refill"]), "pid": r["product_id"]})
    data = {"mode": mode, "spool": spool, "base": base, "bases": bases, "addr": "local" if base == local and local else "",
            "qr_blocked": host.HAAPP and not access.DIRECT,    # #196: the QR codes lead to the port that is switched off
            "logo": bool(logo), "cab": cab if cab in cabs else "", "items": items, "currency": settings.load().get("currency") or "€",
            # how the page shows dates, numbers, weights and temperatures, and the paper of the sheets
            "fmt": {k: settings.load().get(k) for k in ("date_fmt", "weight_unit", "temp_unit", "paper")} | {"dec": settings.decimal_sep()},
            "cabs": [{"key": k, "name": str(c.get("name") or k)} for k, c in cabs.items()],
            "T": {k: _t(k) for k in LABEL_TEXTS}}
    if fmt == "json":   # the page switches the QR address, logo or mode without reloading itself
        return JSONResponse(data, headers={"Cache-Control": "no-store"})
    page = (STATIC / "labels.html").read_text(encoding="utf-8")
    page = (page.replace("__LANG__", settings.lang()).replace("__TITLE__", escape("PixxelSpool " + _t("Labels")))
            .replace("__DATA__", json.dumps(data, ensure_ascii=False).replace("<", "\\u003c")))
    return HTMLResponse(page, headers={"Cache-Control": "no-store"})


@router.get("/api/events")
async def events(request: Request):
    q: asyncio.Queue = asyncio.Queue()
    live.subscribers.add(q)
    # (signed out or the password changed meanwhile: an open page gets nothing more either)
    allowed = lambda: (not auth.enabled() or auth.valid(request.cookies.get(auth.COOKIE, ""))
                       or access.sidebar_signed_in(request) or access.ha_key_ok(request))

    async def stream():
        try:
            yield f"data: {json.dumps({'type': 'reader', **live.reader_state})}\n\n"
            while not await request.is_disconnected() and allowed():
                try:
                    data = await asyncio.wait_for(q.get(), timeout=15)
                    if not allowed():
                        break
                    yield f"data: {data}\n\n"
                except asyncio.TimeoutError:
                    yield ": ping\n\n"
        finally:
            live.subscribers.discard(q)

    return StreamingResponse(stream(), media_type="text/event-stream",
                             headers={"Cache-Control": "no-cache"})


@router.get("/sw.js")
def service_worker(request: Request):
    """Service worker for push notifications; served from the root so its scope covers the whole app. #195: in Home
    Assistant's sidebar the app lives inside HA's page, so a tap on a notification opens that page."""
    js = (STATIC / "sw.js").read_text(encoding="utf-8")
    if access.from_ha_sidebar(request) and host.ha_panel():
        js = js.replace('const PANEL = "";', f"const PANEL = {json.dumps(host.ha_panel())};", 1)
    return Response(js, media_type="application/javascript", headers={"Cache-Control": "no-cache", "Service-Worker-Allowed": "/"})
