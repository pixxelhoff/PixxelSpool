"""Export of orders (ZIP) and tables (CSV)."""
from __future__ import annotations

import csv
import hashlib
import io
import re
import time
import zipfile

from starlette.responses import JSONResponse, Response

from .. import creditbook, db, logic, orderbook, settings
from ..web import Router

router = Router()


@router.get("/api/orders/export/{year}.zip")
def orders_export(year: str):
    """The receipts of a year for your records: every invoice or receipt PDF (named by day, shop and number) and a
    table of all orders and purchases of that year, as one ZIP."""
    from .. import invoice
    if not re.fullmatch(r"\d{4}", year or ""):
        return JSONResponse({"error": "Not found"}, status_code=404)
    de = settings.decimal_sep() == ","
    num = (lambda v: "" if v is None else (f"{float(v):.2f}".replace(".", ",") if de else f"{float(v):.2f}"))

    def txt(v) -> str:
        v = "" if v is None else str(v)
        return "'" + v if v[:1] in ("=", "+", "-", "@", "\t", "\r") else v

    def safe(v: str) -> str:
        return re.sub(r"\s+", " ", re.sub(r'[\\/:*?"<>|\x00-\x1f]', "", str(v or ""))).strip()[:60]
    # credits on their own (rewards, vouchers) cost nothing and have no receipt: not in the list
    orders = sorted((o for o in settings.load().get("orders") or [] if isinstance(o, dict) and str(o.get("date") or "")[:4] == year
                     and not (o.get("kind") == "other" and not float(o.get("subtotal") or 0) and not float(o.get("total") or 0) and not o.get("invoice"))),
                    key=lambda o: (str(o.get("date") or ""), str(o.get("id"))))
    out, buf, files = io.StringIO(), io.BytesIO(), {}
    w = csv.writer(out, delimiter=";" if de or settings.load().get("country") in ("CH", "LI") else ",")
    w.writerow(["date", "shop", "kind", "order_no", "invoice_no", "items", "spools", "subtotal", "shipping", "credits_used",
                "credits_value", "store_credit", "total", "credits_earned", "receipt"])

    def key(o):         # one invoice can belong to two orders; two shops can use the same number
        pdf = invoice.path(o.get("id")) if o.get("invoice") else None
        return hashlib.sha256(pdf.read_bytes()).hexdigest() if pdf else o.get("id")
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        for o in orders:
            pdf = invoice.path(o.get("id")) if o.get("invoice") else None
            if pdf and key(o) not in files:
                base = safe(f"{str(o.get('date'))[:10]} {o.get('shop') or 'Bambu Lab'} {(o.get('invoice') or {}).get('no') or o.get('shop_no') or ''}")
                name, n = f"{base}.pdf", 2
                while name in files.values():
                    name, n = f"{base} ({n}).pdf", n + 1
                files[key(o)] = name
                z.write(pdf, name)
        for o in orders:
            inv = o.get("invoice") or {}
            shop = o.get("shop") or "Bambu Lab"
            name = files.get(key(o), "") if inv else ""
            items = [f"{i.get('qty')}× {i.get('name')}" if int(i.get("qty") or 1) > 1 else str(i.get("name")) for i in o.get("items") or []]
            if o.get("name") and (o.get("kind") in ("other", "shop")):
                items += [f"{g.get('qty')}× {g.get('name')}" if int(g.get("qty") or 1) > 1 else str(g.get("name")) for g in orderbook.goods_of(o)] \
                    if isinstance(o.get("goods_lines"), list) and o["goods_lines"] else [o["name"]]
            kind = {"other": "other", "shop": "other shop"}.get(o.get("kind") or "", "filament")
            used = int(o.get("credits_used") or 0)
            w.writerow([str(o.get("date") or "")[:10], txt(shop), kind, txt(o.get("shop_no") or ""), txt(inv.get("no") or ""),
                        txt(", ".join(items)), sum(int(i.get("qty") or 0) for i in o.get("items") or []),
                        num(o.get("subtotal")), num(o.get("shipping") or 0), used, num(used / creditbook.CREDITS_PER_UNIT),
                        num(o.get("gift") or 0), num(o.get("total")), int(o.get("credits_earned") or 0), txt(name)])
        z.writestr(f"orders-{year}.csv", "\ufeff" + out.getvalue())
    return Response(buf.getvalue(), media_type="application/zip",
                    headers={"Content-Disposition": f'attachment; filename="pixxelspool-receipts-{year}.zip"'})


@router.get("/api/export/{what}.csv")
def api_export(what: str):
    """Spools or prints as a CSV file for Excel / Numbers (semicolon, decimal comma for German, UTF-8 with BOM)."""
    de = settings.decimal_sep() == ","     # OPT-9: the decimal separator from the options (then ";" between cells)
    num = (lambda v, n=2: "" if v is None else (f"{v:.{n}f}".replace(".", ",") if de else f"{v:.{n}f}"))

    def txt(v) -> str:      # SIC-3/OPT-10: a text cell starting like a formula is shown as text in Excel/Numbers
        v = "" if v is None else str(v)
        return "'" + v if v[:1] in ("=", "+", "-", "@", "\t", "\r") else v
    out = io.StringIO()
    w = csv.writer(out, delimiter=";" if de or settings.load().get("country") in ("CH", "LI") else ",")
    lang = settings.lang()
    with db.session() as conn:
        if what == "spools":
            # price = the price paid (entered); list_price = the line's list price (OPT-9), note at the end (OPT-3)
            w.writerow(["id", "brand", "line", "color", "bambu_no", "status", "slot", "ams", "remaining_pct", "price", "received", "opened",
                        "refill", "list_price", "note"])
            for r in conn.execute(logic.SPOOL_SELECT + " ORDER BY l.name, p.bambu_no, s.id"):
                name = (r["name_de"] if lang == "de" else r["name_en"]) or r["color_name"]
                w.writerow([r["id"], txt(r["brand"] or "Bambu Lab"), txt(r["line"]), txt(name), txt(r["bambu_no"]), r["status"],
                            txt(r["slot_id"]), txt(r["ams_slot"]), num(r["remain_pct"], 1),
                            num(r["price"]), r["received_at"] or "", r["opened_at"] or "",
                            1 if r["is_refill"] else 0, num(r["line_price"]), txt(r["note"])])
        elif what == "prints":
            w.writerow(["id", "date", "name", "state", "printer", "project", "grams", "cost", "kwh", "power_cost"])
            for r in conn.execute("SELECT * FROM prints ORDER BY ts"):
                w.writerow([r["id"], r["ts"], txt(r["name"]), txt(r["state"]), txt(r["printer"]), txt(r["project"]),
                            num(r["grams"]), num(r["cost"]), num(r["kwh"], 3), num(r["power_cost"])])
        else:
            return JSONResponse({"error": "Not found"}, status_code=404)
    name = f"pixxelspool-{what}-{time.strftime('%Y%m%d')}.csv"
    return Response("\ufeff" + out.getvalue(), media_type="text/csv; charset=utf-8",
                    headers={"Content-Disposition": f'attachment; filename="{name}"'})
