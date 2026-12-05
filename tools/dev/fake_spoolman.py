#!/usr/bin/env python3
"""A tiny stand-in for Spoolman to try "Import from Spoolman" without a real Spoolman.

    python3 tools/dev/fake_spoolman.py [port]      # default 7912, like Spoolman

Serves GET /api/v1/spool, /api/v1/info and /api/v1/export/spools?fmt=json|csv with a few sample spools
(Bambu Lab catalog colours, other brands, an archived spool, tags, extra fields). Read only, like the real API.
"""
import csv
import io
import json
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlsplit

BAMBU = {"id": 1, "name": "Bambu Lab", "empty_spool_weight": 250, "extra": {}}
SUNLU = {"id": 2, "name": "Sunlu", "empty_spool_weight": 160, "extra": {}}
ESUN = {"id": 3, "name": "eSun", "empty_spool_weight": None, "extra": {}}


def fil(fid, vendor, name, material, hexc, weight=1000, price=None, article=None, external_id=None, multi=None):
    return {"id": fid, "registered": "2025-03-01T10:00:00Z", "name": name, "vendor": vendor, "material": material,
            "price": price, "density": 1.24, "diameter": 1.75, "weight": weight, "spool_weight": None,
            "article_number": article, "comment": None, "color_hex": hexc, "multi_color_hexes": multi,
            "external_id": external_id, "extra": {}, "tags": []}


F = [
    fil(1, BAMBU, "PLA Basic Jade White", "PLA", "FFFFFF", price=19.99),
    fil(2, BAMBU, "Matte Charcoal", "PLA", "000000", external_id="bambulab_pla_matte_charcoal_1000_175_n"),
    fil(3, BAMBU, "Basic", "PLA", "FF6A13", article="10300"),
    fil(4, BAMBU, "Mystery Green", "PETG", "00AE42"),
    fil(5, SUNLU, "Black", "PETG", "111111", price=17.5),
    fil(6, ESUN, "Silk Gold", "PLA+", "D4AF37", weight=1000),
    fil(7, ESUN, "Rainbow", "PLA Silk", None, multi="FF0000,00FF00,0000FF"),
]


def spool(sid, f, initial, used, location=None, archived=False, price=None, comment=None, lot=None, extra=None, tags=()):
    return {"id": sid, "registered": "2025-04-0%dT09:00:00Z" % (sid % 9 + 1), "first_used": "2025-05-02T18:00:00Z" if used else None,
            "last_used": None, "filament": F[f - 1], "price": price, "remaining_weight": max(0, initial - used),
            "initial_weight": initial, "spool_weight": None, "used_weight": used, "remaining_length": None, "used_length": 0,
            "location": location, "lot_nr": lot, "comment": comment, "archived": archived,
            "extra": extra or {}, "tags": [{"uid": t, "format": "ntag", "added": "2025-04-01T09:00:00Z"} for t in tags]}


SPOOLS = [
    spool(1, 1, 1000, 250, location="Shelf A"),
    spool(2, 1, 1000, 0, location="Shelf A", price=18.99),
    spool(3, 2, 1000, 600, comment="for the lamp project"),
    spool(4, 3, 1000, 1000, archived=True),
    spool(5, 4, 1000, 100, extra={"tag": json.dumps("A1B2C3D4E5F60718293A4B5C6D7E8F90")}),
    spool(6, 5, 1000, 300, location="Drybox", lot="LOT-2291", tags=["04A2B3C4D5E6F7"]),
    spool(7, 6, 1000, 50),
    spool(8, 7, 500, 120, extra={"drying": json.dumps("55 °C")}),
]


def flat(obj, prefix=""):
    out = {}
    for k, v in obj.items():
        if k == "extra":
            for ek, ev in v.items():
                out[f"{prefix}extra.{ek}"] = ev
        elif k == "tags":
            out[f"{prefix}tags"] = ",".join(t["uid"] for t in v)
        elif isinstance(v, dict):
            out.update(flat(v, f"{prefix}{k}."))
        elif k != "remaining_weight":          # computed in the API, not stored in the export
            out[f"{prefix}{k}"] = v
    return out


class H(BaseHTTPRequestHandler):
    def do_GET(self):
        u = urlsplit(self.path)
        q = parse_qs(u.query)
        if u.path == "/api/v1/info":
            return self.send(json.dumps({"version": "0.22.1-fake"}))
        if u.path == "/api/v1/spool":
            return self.send(json.dumps(SPOOLS))
        if u.path == "/api/v1/export/spools":
            rows = [flat(s) for s in SPOOLS]
            if q.get("fmt") == ["csv"]:
                buf = io.StringIO()
                keys = sorted({k for r in rows for k in r})
                w = csv.DictWriter(buf, fieldnames=keys)
                w.writeheader()
                w.writerows(rows)
                return self.send(buf.getvalue(), "text/csv")
            return self.send(json.dumps(rows))
        self.send_error(404)

    def send(self, body, ctype="application/json"):
        b = body.encode()
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(b)))
        self.end_headers()
        self.wfile.write(b)


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 7912
    print(f"Fake Spoolman on http://localhost:{port}")
    ThreadingHTTPServer(("", port), H).serve_forever()
