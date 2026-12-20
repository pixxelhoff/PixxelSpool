"""The picture on the printer's screen in the colors really printed.

When a print is started with other spools than the slicer chose, the printer gets a copy of the print file whose plate
pictures are dyed the way the web interface does it (static/js/viewer3d.js: dye). Only the pictures change, the G-code stays byte for
byte. The copy names the archived file it was made from (MARK), so reading it back from the printer does not count as
another print file (archive.keep) and its pictures are not dyed twice (bambu.plate_pngs).
"""
from __future__ import annotations

import json
import os
import re
import shutil
import struct
import tempfile
import zipfile
import zlib
from typing import Optional

from . import db, zips

MARK = "Metadata/pixxelspool.json"
MAX_PIXELS = 1024 * 1024        # the slicer's pictures are 512 x 512 at most; anything far bigger is left alone
SENT = db.DATA_DIR / "sent-files.json"
_SHA = re.compile(r"^[0-9a-f]{64}$")


class NoPicture(ValueError):
    """Not a picture that can be dyed: it stays as it is (never shown to the user)."""


def _rgb(c: str) -> tuple:
    return tuple(int(c[i:i + 2], 16) for i in (1, 3, 5))


def _decode(b: bytes) -> tuple:
    """(width, height, bytes per pixel, pixels) of an 8-bit RGB or RGBA picture. ValueError for anything else."""
    if b[:8] != b"\x89PNG\r\n\x1a\n":
        raise NoPicture("not a PNG")
    i, data, head = 8, b"", None
    while i + 8 <= len(b):
        n, kind = struct.unpack(">I4s", b[i:i + 8])
        if kind == b"IHDR":
            head = struct.unpack(">IIBBBBB", b[i + 8:i + 21])
        elif kind == b"IDAT":
            data += b[i + 8:i + 8 + n]
        elif kind == b"IEND":
            break
        i += n + 12
    if not head or head[2] != 8 or head[3] not in (2, 6) or head[6] or not 0 < head[0] * head[1] <= MAX_PIXELS:
        raise NoPicture("another kind of picture")
    w, h, bpp = head[0], head[1], 4 if head[3] == 6 else 3
    row = w * bpp
    d = zlib.decompressobj()
    raw = d.decompress(data, (row + 1) * h)
    if len(raw) != (row + 1) * h:
        raise NoPicture("picture cut off")
    out, prev = bytearray(), bytearray(row)
    for y in range(h):
        f, line = raw[y * (row + 1)], bytearray(raw[y * (row + 1) + 1:(y + 1) * (row + 1)])
        if f == 1:
            for x in range(bpp, row):
                line[x] = (line[x] + line[x - bpp]) & 255
        elif f == 2:
            line = bytearray((a + p) & 255 for a, p in zip(line, prev))
        elif f == 3:
            for x in range(row):
                line[x] = (line[x] + (((line[x - bpp] if x >= bpp else 0) + prev[x]) >> 1)) & 255
        elif f == 4:
            for x in range(row):
                a, c = (line[x - bpp], prev[x - bpp]) if x >= bpp else (0, 0)
                p = prev[x]
                da, dp, dc = abs(p - c), abs(a - c), abs(a + p - 2 * c)
                line[x] = (line[x] + (a if da <= dp and da <= dc else p if dp <= dc else c)) & 255
        elif f:
            raise NoPicture("unknown filter")
        out += line
        prev = line
    return w, h, bpp, out


def _encode(w: int, h: int, bpp: int, px) -> bytes:
    row = w * bpp
    raw = b"".join(b"\0" + bytes(px[y * row:(y + 1) * row]) for y in range(h))

    def part(kind: bytes, d: bytes) -> bytes:
        return struct.pack(">I", len(d)) + kind + d + struct.pack(">I", zlib.crc32(kind + d))
    return (b"\x89PNG\r\n\x1a\n" + part(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 6 if bpp == 4 else 2, 0, 0, 0))
            + part(b"IDAT", zlib.compress(raw, 9)) + part(b"IEND", b""))


def picture(b: bytes, colors: list) -> bytes:
    """The plate picture b in other colors. colors: [[filament id, color of the file, color printed]]. Each pixel belongs
    to the file's color it fits best, keeps its light and shade and gets the color of the spool (as dye in static/js/viewer3d.js).
    ValueError: one color of the file was printed in two, nobody can tell which part is which."""
    if len({a.upper() for _, a, _ in colors}) < len({(a.upper(), t.upper()) for _, a, t in colors}):
        raise ValueError
    w, h, bpp, px = _decode(b)
    cs = []
    for _, a, t in colors:
        f, t2 = [max(v, 26) for v in _rgb(a)], [max(v, 30) for v in _rgb(t)]
        cs.append({"f": f, "t": t2, "q": sum(v * v for v in f), "same": a.upper() == t.upper(), "n": 0, "hist": [0] * 256})
    seen, of = {}, []       # a picture has few different colors: each is looked at once
    for i in range(0, len(px), bpp):
        if bpp == 4 and px[i + 3] < 8:
            of.append(None)
            continue
        c = (px[i], px[i + 1], px[i + 2])
        hit = seen.get(c)
        if hit is None:
            low = None
            for k, x in enumerate(cs):
                f = x["f"]
                s = (c[0] * f[0] + c[1] * f[1] + c[2] * f[2]) / x["q"]
                off = sum(abs(c[j] - s * f[j]) for j in range(3)) + 60 * max(0, s - 1.15) + 60 * max(0, 0.35 - s)
                if low is None or off < low:
                    low, hit = off, (k, s)
            seen[c] = hit
        x = cs[hit[0]]
        x["n"] += 1
        x["hist"][min(255, int(hit[1] * 100 + 0.5))] += 1
        of.append(c)
    for x in cs:
        n = k = 0
        while k < 255:
            n += x["hist"][k]
            if n >= x["n"] * 0.9:
                break
            k += 1
        x["ref"] = max(0.3, k / 100)       # full light
    new = {}
    for c, (k, s) in seen.items():
        x = cs[k]
        if x["same"]:
            new[c] = bytes(c)
        else:
            v = s / x["ref"]
            shine = max(0, min(1, v - 1)) * 90
            new[c] = bytes(min(255, int(x["t"][j] * min(v, 1) + shine + 0.5)) for j in range(3))
    for p, c in enumerate(of):
        if c is not None:
            px[p * bpp:p * bpp + 3] = new[c]
    return _encode(w, h, bpp, px)


def colors(filaments: list, slots: dict) -> list:
    """[[filament id, color of the file, color of the slot]] for a plate, [] when nothing visibly differs.
    slots: {filament id: color of the chosen slot}"""
    from . import archive
    out = [[f["id"], str(f.get("color") or "")[:7], str(slots.get(f["id"]) or "")[:7]] for f in filaments or []]
    if not out or any(not re.fullmatch(r"#[0-9A-Fa-f]{6}", c) for x in out for c in x[1:]):
        return []
    return out if any(archive.de00(x[1], x[2]) > 2 for x in out) else []


def copy(src, sha: str, plate: int, cols: list) -> Optional[str]:
    """A copy of the print file src with the pictures of this plate dyed: its path (to be removed by the caller), or
    None when there is nothing to dye or it does not work out; the print then starts with the file as it is."""
    tmp = None
    try:
        with zipfile.ZipFile(src) as z:
            names, done = set(z.namelist()), {}
            for n in ("plate_%d.png", "plate_%d_small.png", "plate_no_light_%d.png", "top_%d.png"):
                n = "Metadata/" + n % plate
                if n in names and z.getinfo(n).file_size <= 3 * 1024 * 1024:
                    try:
                        done[n] = picture(zips.read(z, n), cols)
                    except ValueError:
                        pass
        if not done:
            return None
        fd, tmp = tempfile.mkstemp(suffix=".3mf", prefix="pixxelspool-")
        os.close(fd)
        shutil.copyfile(src, tmp)
        # the new pictures are added at the end and the directory names them instead of the old ones: nothing else is
        # packed again (a G-code of 100 MB takes minutes on a Raspberry Pi)
        with zipfile.ZipFile(tmp, "a", zipfile.ZIP_DEFLATED) as z:
            z.filelist[:] = [i for i in z.filelist if i.filename not in done]
            for n in done:
                z.NameToInfo.pop(n, None)
            for n, b in done.items():
                z.writestr(n, b)
            z.writestr(MARK, json.dumps({"sha": sha}))
        return tmp
    except (OSError, ValueError, KeyError, RuntimeError, EOFError, zipfile.BadZipFile, zlib.error):
        if tmp:
            remove(tmp)
        return None


def remove(path) -> None:
    try:
        os.remove(path)
    except OSError:
        pass


def origin(z: zipfile.ZipFile) -> str:
    """The id of the archived print file this copy was made from, "" for any other file."""
    try:
        if z.getinfo(MARK).file_size > 1000:
            return ""
        sha = json.loads(zips.read(z, MARK)).get("sha")
        return sha if isinstance(sha, str) and _SHA.match(sha) else ""
    except (KeyError, OSError, ValueError, AttributeError, RuntimeError, EOFError, zipfile.BadZipFile, zlib.error):
        return ""


# which files PixxelSpool put onto a printer: {"printer/file id": [sizes]}. One of them there under the same name may be
# written over, a file of the user's never
def sent(pid: str, sha: str, size: Optional[int] = None) -> list:
    try:
        d = json.loads(SENT.read_text(encoding="utf-8"))
        d = d if isinstance(d, dict) else {}
    except (OSError, ValueError):
        d = {}
    key = f"{pid}/{sha}"
    sizes = [x for x in d.get(key) or [] if isinstance(x, int)]
    if size and size not in sizes:
        d.pop(key, None)
        d[key] = sizes = (sizes + [size])[-8:]
        try:
            tmp = SENT.with_suffix(".tmp")
            tmp.write_text(json.dumps(dict(list(d.items())[-500:])), encoding="utf-8")
            os.replace(tmp, SENT)
        except OSError:
            pass
    return sizes
