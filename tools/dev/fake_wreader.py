#!/usr/bin/env python3
"""Play a wireless NFC reader against a running PixxelSpool (e.g. tools/dev/mock.sh): pair, say hello, send scans.

    python3 tools/dev/fake_wreader.py [http://localhost:8135]

Gets a pairing code from the server itself (works while no app password is set), so no ESP32 is needed.
"""
import json
import sys
import urllib.request

URL = (sys.argv[1] if len(sys.argv) > 1 else "http://localhost:8135").rstrip("/")


def call(path, body=None, token=None, method=None):
    req = urllib.request.Request(URL + path, data=None if body is None else json.dumps(body).encode(),
                                 method=method or ("POST" if body is not None else "GET"))
    req.add_header("Content-Type", "application/json")
    if token:
        req.add_header("Authorization", "Bearer " + token)
    try:
        with urllib.request.urlopen(req, timeout=10) as r:
            return r.status, json.loads(r.read() or b"{}")
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read() or b"{}")


def bambu_blocks(variant="A00-K0", material="PLA", detail="PLA Basic", color="000000FF"):
    """Blocks of a made-up Bambu tag: enough for the decoder (variant id, material, color, weight)."""
    def text(s):
        return s.encode().ljust(16, b"\0").hex()
    b = {k: "00" * 16 for k in (0, 1, 2, 4, 5, 6, 8, 9, 10, 12, 13, 14, 16, 17, 18)}
    b[1] = (variant.encode().ljust(8, b"\0") + b"GFA00\0\0\0").hex()
    b[2] = text(material)
    b[4] = text(detail)
    b[5] = bytes.fromhex(color).hex() + (1000).to_bytes(2, "little").hex() + "00" * 2 + "00" * 8
    return {str(k): v for k, v in b.items()}


fails = []
st, code = call("/api/wreader/code", {})
print("code", st, code)
st, bad = call("/api/wreader/pair", {"code": "000000" if code["code"] != "000000" else "111111"})
print("wrong code ->", st, bad)
fails += [] if st == 403 else ["wrong code accepted"]
st, p = call("/api/wreader/pair", {"code": code["code"], "name": "Test reader", "fw": "0.1.0", "hw": "esp32dev"})
print("pair", st, p)
tok = p["token"]
st, again = call("/api/wreader/pair", {"code": code["code"]})
fails += [] if st == 403 else ["code worked twice"]
st, h = call("/api/wreader/hello", {"battery": 87, "mv": 4010, "rssi": -61, "charging": True, "fw": "0.1.0"}, tok)
print("hello", st, h)
st, h = call("/api/wreader/hello", {}, "wrong-token")
fails += [] if st == 401 else ["wrong token accepted"]
st, s = call("/api/wreader/scan", {"uid": "04A1B2C3D4E5F6"}, tok)
print("plain NFC sticker", st, s)
st, s = call("/api/wreader/scan", {"uid": "A1B2C3D4", "blocks": bambu_blocks()}, tok)
print("bambu tag", st, s)
fails += [] if s.get("ok") else ["Bambu tag not accepted"]
st, s = call("/api/wreader/scan", {"uid": "A1B2C3D4", "blocks": {"1": "zz"}}, tok)
print("broken data", st, s)
fails += [] if s.get("result") == "error" else ["broken data not rejected"]
st, lst = call("/api/wreader")
print("list", st, json.dumps(lst))
fails += [] if lst["readers"] and lst["readers"][-1]["battery"] == 87 else ["battery missing in list"]
fails += [] if lst["readers"] and lst["readers"][-1].get("charging") is True else ["charging missing in list"]
rid = p["id"]
call(f"/api/wreader/{rid}", {"name": "Handleser"}, method="PATCH")
st, lst = call(f"/api/wreader/{rid}", method="DELETE")
st, h = call("/api/wreader/hello", {}, tok)
fails += [] if st == 401 else ["removed reader still accepted"]
print("\n".join(fails) or "OK")
sys.exit(1 if fails else 0)
