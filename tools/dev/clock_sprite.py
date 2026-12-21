#!/usr/bin/env python3
"""The moving pictures of the pixel clock in its settings window (static/clock.png), drawn by clock_face.h.

    python3 tools/dev/clock_sprite.py        (needs clang++ or g++)

One view per row, 8 pixels high; its pictures side by side, 32 pixels wide, 100 ms each. The order of the rows is printed:
readers.js has it as CLOCK_ROWS.
"""
import json
import os
import struct
import subprocess
import tempfile
import zlib
from pathlib import Path

root = Path(__file__).resolve().parents[2]
with tempfile.TemporaryDirectory() as tmp:
    exe = os.path.join(tmp, "clock_preview")
    subprocess.run([os.environ.get("CXX", "clang++"), "-std=c++17", "-o", exe, str(root / "tools/dev/clock_preview.cpp")], check=True)
    films = json.loads(subprocess.run([exe, "pictures"], check=True, capture_output=True).stdout)
shots = {k: v["frames"][::2] for k, v in films.items()}
wide = max(len(f) for f in shots.values())
rows = []
for frames in shots.values():
    frames = [bytes.fromhex(frames[i % len(frames)]) for i in range(wide)]       # shorter ones again from the start
    rows += [b"".join(f[y * 96:(y + 1) * 96] for f in frames) for y in range(8)]
# few colors: a palette keeps the file small
seen: dict = {}
px = [bytes(seen.setdefault(tuple(c & 0xF0 | c >> 4 for c in r[i:i + 3]), len(seen)) for i in range(0, len(r), 3)) for r in rows if len(seen) <= 256]
assert len(seen) <= 256, "too many colors for a palette"
chunk = lambda t, d: struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d))
png = (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">2I5B", wide * 32, len(rows), 8, 3, 0, 0, 0)) + chunk(b"PLTE", b"".join(bytes(c) for c in seen))
       + chunk(b"IDAT", zlib.compress(b"".join(b"\0" + r for r in px), 9)) + chunk(b"IEND", b""))
(root / "filament_tool/static/clock.png").write_bytes(png)
print(f"{len(png)} bytes, {wide} pictures, {len(seen)} colors")
print(json.dumps(list(shots)))
