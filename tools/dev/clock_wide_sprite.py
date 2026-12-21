#!/usr/bin/env python3
"""The moving pictures of a wide pixel clock (TC002, 52 x 16) in its settings window (static/clock_wide.png),
drawn by filament_tool/clock_wide.py as the clock gets them.

    .devenv/bin/python tools/dev/clock_wide_sprite.py

The same rows as static/clock.png (CLOCK_ROWS in clock.js), 16 pixels high; 80 pictures side by side, 52 pixels wide,
100 ms each.
"""
import struct
import sys
import zlib
from pathlib import Path

root = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(root))
from filament_tool import clock_wide as cw          # noqa: E402
from filament_tool.clocks import WORDS              # noqa: E402

N = 80
BLUE, GRN, ORANGE, PINK = "2882FF", "1ED246", "FF8C00", "FF1470"


def film(pictures, ms) -> list:
    """N pictures of 100 ms: each picture as long as it stays, again from the start."""
    out, i = [], 0
    while len(out) < N:
        out += [pictures[i % len(pictures)]] * max(1, round(ms[i % len(ms)] / cw.MS))
        i += 1
    return out[:N]


def view(v: dict) -> list:
    return film(*cw.pages(v))


def clock() -> list:
    s = cw.Screen()
    s.text(cw.BIG, (cw.W - cw.width(cw.BIG, "13:42")) // 2, 4, "13:42", cw.WHITE)
    return [s.px] * N


films = {"scan": view({"k": "spool", "c": [BLUE], "t": "A-2-3", "n": "PLA BASIC"}),
         "back": view({"k": "back", "c": [GRN], "t": "A-1-4", "n": "PLA MATTE"}),
         "weight": view({"k": "weight", "c": [ORANGE], "g": 742, "t": "g", "p": 74, "n": "PLA BASIC"}),
         "clock": clock(), "line": clock(),
         "print": film(cw.frames({"k": "print", "p": 47, "t": "01:23"}), [cw.MS]),
         "climate": film(cw.climate("21,5°", "47%"), [cw.MS]),
         "air": view({"k": "drop", "t": "AMS 1 62%", "bare": "62%"}),
         "stock": view({"k": "spool", "c": [ORANGE], "t": "8%", "p": 8, "n": "PLA BASIC"})}
for lang in ("de", "en", "es", "fr", "nl"):
    w = {k: v[lang] for k, v in WORDS.items()}
    films[f"empty-{lang}"] = view({"k": "empty", "t": w["empty"], "n": "PETG HF"})
    films[f"done-{lang}"] = view({"k": "done", "t": "", "more": [{"k": "time", "t": "02:14"}, {"k": "spool", "c": [PINK], "g": 34, "t": "g"}]})
    films[f"attention-{lang}"] = view({"k": "error", "t": w["clogged"]})
rows = [b"".join(bytes(c) for f in pics for c in f[y]) for pics in films.values() for y in range(cw.H)]
chunk = lambda t, d: struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d))     # noqa: E731
png = (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">2I5B", N * cw.W, len(rows), 8, 2, 0, 0, 0))
       + chunk(b"IDAT", zlib.compress(b"".join(b"\0" + r for r in rows), 9)) + chunk(b"IEND", b""))
(root / "filament_tool/static/clock_wide.png").write_bytes(png)
print(f"{len(png)} bytes, {len(films)} rows")
print(list(films))
