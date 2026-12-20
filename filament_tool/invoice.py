"""Shop invoices (PDF): read the lines of a Bambu Lab store invoice, so an order gets the prices really paid.

Only the order data is taken: numbers, dates, lines and totals. Name, address, phone and e-mail on the invoice are
never read into PixxelSpool's data; the PDF itself is kept beside the order (data/invoices) when the user applies it.
"""
import hashlib
import io
import logging
import os
import re
import threading
import time
from datetime import date, datetime
from pathlib import Path
from typing import Optional

from pypdf import PdfReader, apply_configuration

from . import db, settings

log = logging.getLogger("invoice")
FOLDER = db.DATA_DIR / "invoices"
MAX_BYTES = 20 * 1024 * 1024        # a shop invoice is a few hundred KB
MAX_PAGES = 40
PAGE_MAX, READ_MAX_S = 3_000_000, 5    # the drawing commands of one page, unpacked; time for the whole file
FORMS_MAX = 100                     # parts a page draws again and again (form XObjects): an invoice has a few at most
_TOKEN = re.compile(r"^[0-9a-f]{64}$")
_OID = re.compile(r"^[0-9A-Za-z_-]{1,40}$")
IN_ZIP = re.compile(r"^invoices/[0-9A-Za-z_-]{1,40}\.pdf$")     # their place in a backup ZIP
_MONEY = re.compile(r"(-?)([€$£]|CHF\s?)(\d[\d,]*(?:\.\d+)?)")
# a filament line: A00-K0-1.75-1000-SPL (material-color-diameter-grams-spool); SPLFREE = refill without a spool
_FILAMENT = re.compile(r"^([A-Z]\d{2}-[A-Z0-9]{2,4})-1\.75-(\d{3,4})-?([A-Z]*)$")
_HEAD = re.compile(r"^Items\s+Qty\s+Price", re.I)
_STOP = re.compile(r"^(INVOICE|Thank you|Items Subtotal|Bambulab GmbH|Registered Office|Managing Director)", re.I)


class InvoiceError(ValueError):
    pass


def _num(s: str) -> float:
    return float(s.replace(",", ""))


def _field(text: str, label: str) -> str:
    m = re.search(rf"{label}\s*:\s*([^\n]+)", text, re.I)
    return m.group(1).strip() if m else ""


def _day(s: str) -> str:
    m = re.search(r"\d{4}-\d{2}-\d{2}", s or "")
    return m.group(0) if m else ""


# A Bambu Lab store order number (EN800000000000000000) holds the moment the order was placed: the number without its
# two letters, shifted by 22 bits, is milliseconds since this point (found on real orders: it is a few minutes before
# the time the store shows). The invoice has only the payment day, often the next day for an order late in the evening.
_ID_EPOCH_MS = 1604374254000
ORDER_DAYS = 7                      # the order day found this way is trusted when it is at most this long before payment


def _ordered(order_no: str, paid: str) -> str:
    """The day an order was placed (YYYY-MM-DD, local time), from its order number; empty when not known."""
    m = re.fullmatch(r"[A-Z]{2}(\d{15,20})", order_no or "")
    if not m or not paid:
        return ""
    try:
        d = datetime.fromtimestamp(((int(m.group(1)) >> 22) + _ID_EPOCH_MS) / 1000).date()
        return d.isoformat() if 0 <= (date.fromisoformat(paid) - d).days <= ORDER_DAYS else ""
    except (OverflowError, OSError, ValueError):
        return ""


def _total(text: str, label: str) -> Optional[float]:
    m = re.search(rf"^{label}\s+(-?)(?:[€$£]|CHF\s?)(\d[\d,]*(?:\.\d+)?)", text, re.I | re.M)
    return (-1 if m.group(1) else 1) * _num(m.group(2)) if m else None


_one = threading.Lock()         # one PDF at a time


def text_of(data: bytes) -> str:
    with _one:
        return _text_of(data)


def _text_of(data: bytes) -> str:
    if len(data) > MAX_BYTES:
        raise InvoiceError("The file is too large for an invoice")
    if not data.startswith(b"%PDF"):
        raise InvoiceError("This is not a PDF file")
    try:
        r = PdfReader(io.BytesIO(data))
        if r.is_encrypted:
            raise InvoiceError("The PDF is protected with a password")
        if len(r.pages) > MAX_PAGES:
            raise InvoiceError("The file is too large for an invoice")
        # a crafted PDF must not keep the app busy: page by page, with limits for size and time, no empty or endless lines
        out, size, end = [], 0, time.monotonic() + READ_MAX_S

        def in_time(*_):                # asked before every drawing command, also those of the parts a page draws
            if time.monotonic() > end:
                raise InvoiceError("The file is too large for an invoice")
        for p in r.pages:
            body = p.get_contents()
            if body is not None and len(body.get_data()) > PAGE_MAX:
                raise InvoiceError("The file is too large for an invoice")
            in_time()
            with apply_configuration(xform_maximum_invocations_per_extraction=FORMS_MAX):
                text = p.extract_text(visitor_operand_before=in_time) or ""
            for ln in text.splitlines():
                ln = ln[:1000]          # the space at its end stays: it marks a name that goes on in the next row
                if ln.strip() and size < 300000:
                    out.append(ln)
                    size += len(ln) + 1
            if size >= 300000:
                break
        return "\n".join(out)
    except InvoiceError:
        raise
    except Exception as e:          # a broken or crafted PDF
        log.info("Invoice not readable: %s", e)
        raise InvoiceError("PixxelSpool cannot read this PDF")


# who issued it: the store's address (eu.store.bambulab.com …) or Bambu Lab's company as the seller. A shop that
# sells Bambu Lab filament names "Bambu Lab" too, but never with these.
_STORE = re.compile(r"\b(?:[a-z]{2,3}\.)?store\.bambulab\.com\b", re.I)
_SELLER = re.compile(r"^\s*(?:Bambulab GmbH|Bambu Lab (?:EU|Inc\.?|Limited|Ltd\.?|Pte\.? Ltd\.?|Co\.,? Ltd\.?))\s*$", re.I | re.M)


def from_bambu(text: str) -> bool:
    """True for an invoice of the Bambu Lab store, False for one of another shop (or no invoice at all)."""
    return bool(_STORE.search(text or "") or _SELLER.search(text or ""))


def parse(text: str) -> dict:
    """The order on a Bambu Lab store invoice: {shop, order_no, invoice_no, date (of the order), paid, invoice_date,
    currency, lines, subtotal, discount, credit, shipping, total}. lines: [{name, sku, variant, color, code, refill, gift,
    grams, qty, list, total}]; variant (A00-K0) is set for filament only, gift: given away by the store. Raises InvoiceError when it is no invoice PixxelSpool can read."""
    if not from_bambu(text):
        raise InvoiceError("This invoice is not from the Bambu Lab store. PixxelSpool can only read invoices of the Bambu Lab store so far.")
    order_no = _field(text, "Order Number")
    if not order_no or "SKU:" not in text:
        raise InvoiceError("PixxelSpool cannot read this invoice of the Bambu Lab store")
    lines, name, cur = [], [], None
    whole = False       # since the last line nothing but its successor's name: no page break with the rest of a variant
    raw = [x.lstrip() for x in text.splitlines()]   # a name the PDF wraps keeps a space at the end of its first row
    rows = [x.strip() for x in raw]
    i = 0
    while i < len(rows):
        row = rows[i]
        if _HEAD.match(row) or _STOP.match(row) or not row:
            name, cur, whole = [], None, whole and not row
            i += 1
            continue
        if row.startswith("SKU:"):
            sku = row[4:].strip()
            while sku.endswith("-") and i + 1 < len(rows) and rows[i + 1] and not rows[i + 1].startswith("Variant"):
                i += 1
                sku += rows[i].strip()
            # the name is the line above the SKU (two when the first ends with "-"); before it there may be the end
            # of the previous line's variant ("Nachfüllung / 1 kg") or a "Gift" mark
            title = name[-1].strip() if name else ""
            k = len(name) - 2               # rows before it that end in "-" or a space are the start of the same name
            while k >= 0 and name[k].strip().lower() != "gift" and (whole or name[k].endswith(" ") or name[k].rstrip().endswith("-")):
                title = name[k].strip() + " " + title
                k -= 1
            # a spool the store gave away is marked "Gift" above its name
            gift = any(x.strip().lower() == "gift" for x in name[:-1])
            cur = {"name": title.strip(" -"), "sku": sku, "variant_text": "", "gift": gift}
            name = []
            i += 1
            continue
        if cur is not None:
            m = re.match(r"^(\d{1,3})\s+(.*)$", row)
            money = _MONEY.findall(m.group(2)) if m else []
            if m and money:
                vals = [(-1 if s else 1) * _num(v) for s, _, v in money]
                cur.update(qty=int(m.group(1)), list=vals[0], total=vals[-1], currency=money[0][1].strip())
                lines.append(cur)
                cur, whole = None, True
            else:
                cur["variant_text"] += (" " if cur["variant_text"] else "") + row
            i += 1
            continue
        name.append(raw[i])
        if len(name) > 3:                   # not a line name: something else on the page
            name = name[-3:]
        i += 1
    out = []
    for ln in lines:
        v = ln.pop("variant_text").replace("Variant:", "").strip()
        m = _FILAMENT.match(ln["sku"])
        code = re.search(r"\((\d{5})\)", v)
        refill = bool(m and m.group(3).upper().endswith("FREE")) or bool(re.search(r"refill|nachfüll|ohne spule|without spool", v, re.I))
        out.append({**ln, "variant": m.group(1) if m else "", "grams": int(m.group(2)) if m else None,
                    "color": re.split(r"\s*\(", v)[0].strip(" /") if m else v[:60],
                    "code": code.group(1) if code else "", "refill": refill})
    if not out:
        raise InvoiceError("No lines found on this invoice")
    paid = _day(_field(text, "Payment Date")) or _day(_field(text, "Invoice Date"))
    # date: the day of the order (from its number, else the payment day); the invoice has a later day of its own.
    # "Delivery Date" on it is the day the invoice was made, not the day the parcel came: not taken.
    return {"shop": "bambulab", "order_no": order_no[:40], "invoice_no": _field(text, "Invoice Number")[:40],
            "date": _ordered(order_no, paid) or paid, "paid": paid, "invoice_date": _day(_field(text, "Invoice Date")) or paid,
            "currency": out[0].get("currency") or "",
            "lines": out, "subtotal": _total(text, "Items Subtotal"), "discount": _total(text, "Order Discount") or 0.0,
            "credit": _total(text, "Use credit") or 0.0, "shipping": _total(text, "Shipping") or 0.0,
            "total": _total(text, "Grand total")}


# a receipt of another shop: no fixed layout, so only good guesses to fill in the form, which the user checks
_AMOUNT = r"(?<![\d.,])(\d{1,3}(?:[.\u202f ]\d{3})*,\d{2}|\d{1,3}(?:,\d{3})*\.\d{2}|\d+[.,]\d{2})(?!\d|[.,]\d)"
_DATE = r"(\d{1,2})[./](\d{1,2})[./](\d{4})|(\d{4})-(\d{2})-(\d{2})"


def _amount(s: str) -> float:
    s = s.replace("\u202f", "").replace(" ", "")
    if re.fullmatch(r"\d{1,3}(?:\.\d{3})*,\d{2}|\d+,\d{2}", s):
        s = s.replace(".", "").replace(",", ".")
    return round(float(s.replace(",", "")), 2)


def _date_of(m: re.Match) -> str:
    """A day on a receipt. 12/05/2026 is December 5 when the month can't be the second number, or when dates are written
    that way here (options)."""
    try:
        us = bool(m.group(3)) and "/" in m.group(0)[-8:] and (int(m.group(2)) > 12 or (int(m.group(1)) <= 12 and settings.load().get("date_fmt") == "mdy/"))
        d = date(int(m.group(3)), int(m.group(1 if us else 2)), int(m.group(2 if us else 1))) if m.group(3) else date(int(m.group(4)), int(m.group(5)), int(m.group(6)))
        return d.isoformat() if d <= date.today() else ""
    except ValueError:
        return ""


def guess(text: str) -> dict:
    """What a receipt of another shop likely says: {shop, date, total, shipping, items}; empty where not found."""
    out = {"shop": "", "date": "", "total": None, "shipping": None, "items": []}
    text = "\n".join(ln[:400] for ln in text.splitlines()[:4000])       # a receipt has short lines; endless ones would take minutes
    # the day of the invoice by its name, then a plain "Date" (not one of delivery or payment), then the first day at all
    for label in (r"(?:Rechnungsdatum|Belegdatum|Kaufdatum|Bestelldatum|Invoice date|Order date|Date de facture|Fecha de factura|Factuurdatum)\s*:?\s*",
                  r"(?<!delivery )(?<!shipping )(?<!payment )(?<!due )\b(?:Datum|Date|Fecha)\s*:?\s*", ""):
        out["date"] = next(filter(None, map(_date_of, re.finditer(f"{label}(?:{_DATE})", text, re.I))), "")
        if out["date"]:
            break
    tot = [_amount(x) for x in re.findall(rf"^\s*(?!\w*(?:gewicht|menge|rabatt|weight|quantity))(?:Gesamt\w*|Rechnungsbetrag|Endbetrag|Summe|Total\w*|Grand total|Montant total|Importe total|Totaal)(?![^\n\d]*(?:gewicht|menge|rabatt|weight|quantity|discount|anzahl))[^\n\d]*?{_AMOUNT}(?!\s*(?:kg|g|Stk|pcs|%)\b)", text, re.I | re.M)]
    out["total"] = max(tot) if tot else None
    for ln in text.splitlines():
        m = re.search(rf"(?:Versand|Shipping|Porto|Livraison|Env[ií]o|Verzend)([^\n\d]*){_AMOUNT}", ln, re.I)
        if m and not re.search(r"\b(?:ab|über|from|over|dès|desde|vanaf)\W*$", m.group(1), re.I):      # not "free shipping from 50,00 €"
            out["shipping"] = _amount(m.group(2))
            break
    m = re.search(r"^\s*([^|\n]{2,40}?)\s+\|\s+\S", text, re.M)          # the sender line above the address
    if m:
        out["shop"] = m.group(1).strip()
    else:
        m = re.search(r"\bwww\.([a-z0-9-]+)\.((?:co\.)?[a-z]{2,})\b", text, re.I)
        # the shop's name from its web address: "amazon.de" is Amazon (the shop of every country, as a supplier)
        out["shop"] = (m.group(1)[:1].upper() + m.group(1)[1:]) if m else ""
    for ln in text.splitlines():                                   # positions: "1 ARTNO Name of the item"
        m = re.match(r"^\s*\d{1,3}\s+\S*\d\S*\s+(.{3,80})$", ln)
        if m and len(re.findall(r"[^\W\d_]", m.group(1))) >= 4 and not re.search(r"Versand|Shipping|Porto|€|\$|£", m.group(1), re.I):
            out["items"].append(" ".join(m.group(1).split()))
    out["items"] = [{"name": x} for x in out["items"][:100]]
    return _amazon(text, _positions(text, out))


def _amazon(text: str, out: dict) -> dict:
    """An Amazon invoice: the title of each item over several lines, then "ASIN: …", then "qty net € tax% unit € total €"
    (prices with tax); shipping as "Versandkosten … €" the same way. The title is cut at its first "|" (the rest is
    advertising)."""
    if "ASIN" not in text:
        return out
    rows, name, ship, less, ship_less = [], [], None, 0.0, 0.0
    money = rf"{_AMOUNT}\s*€"
    for ln in [x.strip() for x in text.splitlines()]:
        if re.match(r"^ASIN\b", ln):
            continue
        m = re.match(rf"^(\d{{1,3}})\s+{money}\s+\d{{1,2}}(?:[.,]\d)?\s*%\s+{money}\s+{money}$", ln)
        if m and name:
            title = " ".join(re.split(r"\s+\|\s*|\s*\|\s+", " ".join(name))[0].split())
            if len(title) > 90:             # long titles: up to a whole word
                title = title[:90].rsplit(" ", 1)[0]
            rows.append({"name": title.rstrip(" ,;:-/&"), "qty": int(m.group(1)), "total": _amount(m.group(4))})
            name = []
            continue
        m = re.search(rf"[-−–]\s?{money}$", ln)
        if m and re.match(r"^[^\d]*(?:Rabatt|Gutschein|Aktion|Nachlass|Discount|Promotion|Remise|Descuento|Korting)", ln, re.I):
            if re.match(r"^(?:Versand|Shipping|Livraison|Env[ií]o|Verzend)", ln, re.I):
                ship_less += _amount(m.group(1))
            else:
                less += _amount(m.group(1))
            name = []
            continue
        m = re.match(rf"^(?:Versandkosten|Versand|Shipping|Livraison|Gastos de env[ií]o|Verzendkosten)\b.*?{money}$", ln, re.I)
        if m:
            ship = (ship or 0) + _amount(m.group(1))        # one line per parcel
            name = []
            continue
        if re.search(r"\((?:inkl|incl|ohne|excl)\.\s*(?:USt|VAT|MwSt)\.?\)|\(TTC\)|\(HT\)|^(?:Beschreibung|Description)(?:\s*$|\s+(?:Menge|Qty|Quantity|Stück|Unit|Quantité|Cantidad|Aantal|Pr[ei]))", ln):
            name = []                       # the table head: the titles come after it
            continue
        if ln:
            name = (name + [ln])[-4:]
    goods = sum(r["total"] for r in rows)
    if 0 < less < goods:                    # a discount on the whole order: every item its share
        for r in rows:
            r["total"] = round(r["total"] * (1 - less / goods), 2)
        big = max(rows, key=lambda r: r["total"])
        big["total"] = round(big["total"] + goods - less - sum(r["total"] for r in rows), 2)
    if rows:
        out["items"] = rows[:100]
    if ship is not None:
        out["shipping"] = round(max(0.0, ship - ship_less), 2)
    if re.search(r"\bAmazon\b", text):  # the sender is Amazon (an item title with "|" in it is no sender line)
        out["shop"] = "Amazon"
    return out


def _positions(text: str, out: dict) -> dict:
    """A layout with numbered positions (article no., text, then "qty unit price total" on a later line, net prices
    plus tax): the items with their price as paid, and shipping as its own position."""
    net = re.search(rf"^Netto\w*\s+{_AMOUNT}\s*€", text, re.M)
    if not net or not out["total"]:
        return out
    rows, cur = [], None
    for ln in text.splitlines():
        m = re.match(r"^\s*(\d{1,3})\s+([A-Z][A-Z0-9]{2,}-?)(?:\s+(.+))?$", ln)
        if m:
            cur = {"name": (m.group(3) or "").strip(), "ship": m.group(2).upper().startswith(("VERSAND", "SHIPPING"))}
            continue
        m = re.match(rf"^\s*(\d{{1,3}})\s+{_AMOUNT}\s*€\s+{_AMOUNT}\s*€\s*$", ln)
        if m and cur is not None:
            rows.append({**cur, "qty": int(m.group(1)), "net": _amount(m.group(3))})
            cur = None
        elif cur is not None and not cur["name"] and ln.strip() and not ln.strip().startswith(("EAN", "HS-Code")):
            cur["name"] = ln.strip() if not cur["ship"] else cur["name"]
    goods = sum(r["net"] for r in rows)
    if not rows or abs(goods - _amount(net.group(1))) > 0.05:          # not this layout after all
        return out
    f = out["total"] / goods if goods else 1
    out["items"] = [{"name": r["name"], "qty": r["qty"], "total": round(r["net"] * f, 2)} for r in rows if not r["ship"]][:100]
    out["shipping"] = round(sum(r["net"] for r in rows if r["ship"]) * f, 2)
    return out


def mark(data: bytes) -> str:
    """Which PDF it is: kept with the order, so that a restored backup finds the right one again (bring_back)."""
    return hashlib.sha256(data).hexdigest()[:16]


def read(data: bytes) -> dict:
    return {**parse(text_of(data)), "pdf": mark(data)}


# --- the PDF files: a pending one under its hash until applied, then beside its order -------------------------------

def tidy(keep_days: int = 30) -> None:
    """Delete uploads that were never applied (after a day) and the invoices of deleted orders once the automatic
    backups that could bring the order back are gone too. Called nightly and with every upload."""
    for pat, days in (("pending-*.pdf", 1), ("removed/*.pdf", max(1, keep_days))):
        for old in FOLDER.glob(pat):
            try:
                if old.stat().st_mtime < time.time() - days * 24 * 3600:
                    old.unlink()
            except OSError:
                pass


def stage(data: bytes) -> str:
    """Keep an uploaded invoice until it is applied (or replaced). Returns its token."""
    tok = hashlib.sha256(data).hexdigest()
    FOLDER.mkdir(parents=True, exist_ok=True)
    tidy(365)
    (FOLDER / f"pending-{tok}.pdf").write_bytes(data)
    return tok


def staged(tok: str) -> Optional[bytes]:
    if not _TOKEN.match(str(tok or "")):
        return None
    f = FOLDER / f"pending-{tok}.pdf"
    return f.read_bytes() if f.is_file() else None


def attach(tok: str, oid: str) -> bool:
    """The staged PDF becomes the invoice of order oid."""
    if not _TOKEN.match(str(tok or "")) or not _OID.match(str(oid or "")):
        return False
    src = FOLDER / f"pending-{tok}.pdf"
    if not src.is_file():
        return False
    src.replace(FOLDER / f"{oid}.pdf")
    return True


def put(oid: str, data: bytes) -> bool:
    """Keep a PDF PixxelSpool cannot read as the invoice of order oid (attached anyway, see billing.invoice_unread)."""
    if not _OID.match(str(oid or "")) or not data.startswith(b"%PDF") or len(data) > MAX_BYTES:
        return False
    FOLDER.mkdir(parents=True, exist_ok=True)
    (FOLDER / f"{oid}.pdf").write_bytes(data)
    return True


def copy(src: str, dst: str) -> bool:
    """The invoice of order src is also the one of order dst (one shop order recorded as two orders)."""
    f = path(src)
    if not f or not _OID.match(str(dst or "")):
        return False
    try:
        (FOLDER / f"{dst}.pdf").write_bytes(f.read_bytes())
        return True
    except OSError:
        return False


def path(oid: str) -> Optional[Path]:
    if not _OID.match(str(oid or "")):
        return None
    f = FOLDER / f"{oid}.pdf"
    return f if f.is_file() else None


def remove(oid: str) -> None:
    """Off the order. Kept aside as long as the automatic backups are: restoring one brings it back with its order."""
    f = path(oid)
    if f:
        try:
            (FOLDER / "removed").mkdir(exist_ok=True)
            f.replace(FOLDER / "removed" / f.name)
            os.utime(FOLDER / "removed" / f.name)
        except OSError:
            pass


def bring_back(orders: dict, other=()) -> None:
    """After restoring a backup: the invoices of these orders ({id: mark of its PDF, empty when not known}) that were
    removed since. other: orders whose invoice was replaced by another one since; that one goes where removed invoices go."""
    for oid, want in orders.items():
        f = FOLDER / "removed" / f"{oid}.pdf"
        if not _OID.match(str(oid or "")) or not f.is_file():
            continue
        now = FOLDER / f.name
        if not now.exists():
            f.replace(now)
        elif mark(now.read_bytes()) != want == mark(f.read_bytes()) if want else oid in other:
            swap = FOLDER / "removed" / f"{oid}.swap"
            now.replace(swap); f.replace(now); swap.replace(f)


def kept() -> list:
    """The invoices kept with orders (for backups); pending ones are not."""
    return sorted(f for f in FOLDER.glob("*.pdf") if not f.name.startswith("pending-") and _OID.match(f.stem)) if FOLDER.is_dir() else []


def holders(data: bytes) -> list:
    """The orders this very PDF is kept with already (their ids)."""
    out = []
    for f in kept():
        try:
            if f.stat().st_size == len(data) and f.read_bytes() == data:
                out.append(f.stem)
        except OSError:
            pass
    return out


def put_back(name: str, data: bytes) -> None:
    """An invoice from a backup ZIP (invoices/<order>.pdf) back into place; another one that is there goes where removed
    invoices go, so restoring the state before brings it back."""
    if IN_ZIP.match(name) and data.startswith(b"%PDF") and len(data) <= MAX_BYTES:
        FOLDER.mkdir(parents=True, exist_ok=True)
        old = path(Path(name).stem)
        if old and old.read_bytes() != data:
            remove(old.stem)
        (FOLDER / name.split("/", 1)[1]).write_bytes(data)
