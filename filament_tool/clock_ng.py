"""A pixel clock with AWTRIX NG as the display of PixxelSpool, next to everything it shows anyway.

AWTRIX NG is a firmware of its own (https://github.com/Blueforcer/awtrix-ng). Nothing of it is used here: PixxelSpool only
talks to its HTTP API (/api/v1), as Home Assistant or a script would. To clocks.py such a clock is a pixel clock like any
other ("via": "ng" in its entry), so it gets the same messages at the same times. Here they are turned into what NG shows:

- a message: a notification named "pixxelspool" (with an icon drawn here), removed again when its time is over.
  One that stays until a button is pressed gets a name of its own and is left to the clock: its select button dismisses it
- a print: a pushed app "pixxelspool" in the rotation of the clock, with the progress as its bar
- its sensor: read from /api/v1/device for the climate of the room (NG has added its own offset already)

The time, the date and the climate are apps of NG itself, so the idle views of PixxelSpool are not sent. Brightness and
the buttons stay with NG as well.
"""
from __future__ import annotations

import base64
import http.client
import ipaddress
import json
import logging
import math
import re
import socket
import struct
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from typing import Optional

from . import clock_wide, clocks, settings, wireless_reader

log = logging.getLogger("clock")
NAME = "pixxelspool"        # of the notification and of the app of the print
ROOM_APP = NAME + "-room"   # the climate of the room as an app of its own: Home Assistant first, value by value
DEVICE_S = 20               # its sensor and whether it answers: asked this often
PRINT_S = 60                # the app of the print is sent again this often (it removes itself without PixxelSpool)
TIMEOUT = 3
ANSWER_S = 10               # a whole answer at most, however slowly it comes
ANSWER_MAX = 200_000        # bytes
# tones for its piezo: low and short (high ones shrill), one kind per message
TONES = {"ok": "ok:d=16,o=5,b=180:g",                      # a spool scanned, on the scale
         "back": "back:d=16,o=5,b=180:c,g",                 # put it back: a friendly "please", going up
         "new": "new:d=16,o=5,b=180:g,c6",                  # a new spool
         "empty": "empty:d=8,o=4,b=110:e,c",                # empty: two low, slow notes down
         "done": "done:d=16,o=5,b=150:c,e,g,8c6",           # a print finished: quickly up, the last one held
         "attn": "attn:d=16,o=5,b=160:e,p,e",               # look here: unknown, humid, running out
         "err": "err:d=8,o=4,b=140:a,p,f"}                  # an error of the printer only


def tone(k: str) -> dict:
    """The tone of a view of clocks.py."""
    kind = ("ok" if k in ("spool", "weight") else "done" if k in ("done", "dried") else "err" if k == "error"
            else k if k in ("back", "new", "empty") else "attn")
    return {"rtttl": TONES[kind]}
QUIET_VIEWS = ("weight", "print", "climate", "clock")      # they come by themselves, no sound

WHITE, QUIET, AMBER, RED, GREEN, BLUE = (235, 235, 225), (95, 95, 90), (255, 140, 0), (255, 25, 15), (30, 210, 70), (40, 130, 255)
PINK = (255, 20, 110)       # the bar of the print, as in the preview of its window
TRACK = (26, 26, 26)


class NgError(ValueError):
    pass


class NgGoneError(NgError):
    """Nobody there (off, gone from the network)."""


# ---------------------------------------------------------------- icons: 8 x 8 GIFs, drawn like in the preview of its window

SPOOL = ("..###..", ".#####.", "##...##", "##...##", "##...##", ".#####.", "..###..")
EMPTY = ("..###..", ".#...#.", "#..#..#", "#.###.#", "#..#..#", ".#...#.", "..###..")
ASK = (".###.", "#...#", "....#", "..##.", "..#..", ".....", "..#..")
TICK = (".......", "......#", ".....##", "#...##.", "##.##..", ".###...", "..#....")
CROSS = ("##...##", ".##.##.", "..###..", "...#...", "..###..", ".##.##.", "##...##")
ALERT = ("...#...", "...#...", "..###..", "..#.#..", ".##.##.", ".#####.", "###.###")
THERMO = ("..#..", ".#.#.", ".#.#.", ".###.", ".###.", "#####", "#####", ".###.")
DROP = ("...#...", "..###..", "..###..", ".#####.", "#######", "#######", ".#####.")
PRINTER = ("#######", "#.....#", "#..#..#", "#.###.#", "#.....#", "#######", ".......")


def _rgb(h: str) -> tuple:
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


def _light(c: tuple) -> float:
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]


def _hex(c: tuple) -> str:
    return "#%02X%02X%02X" % c


def _shape(rows, color: tuple, x: int = 0) -> list:
    px = [[(0, 0, 0)] * 8 for _ in range(8)]
    for i, row in enumerate(rows):
        for j, ch in enumerate(row):
            if ch == "#":
                px[i][x + j] = color
    return px


def _spool(colors: list, turn: float = 0.0) -> list:
    """The spool from the front, turned by this angle; several colors go round it, one color gets a glint that runs
    around (as in the preview of its window), black filament a grey edge."""
    cols = [_rgb(c) for c in colors] or [QUIET]
    px = [[(0, 0, 0)] * 8 for _ in range(8)]
    for i, row in enumerate(SPOOL):
        for j, ch in enumerate(row):
            if ch != "#":
                continue
            a = math.atan2(i - 3, j - 3) - turn
            u = a / (2 * math.pi) - math.floor(a / (2 * math.pi))
            c = cols[min(int(u * len(cols)), len(cols) - 1)]
            edge = i in (0, 6) or j in (0, 6) or (i % 4 == 1 and j % 4 == 1)
            if _light(c) < 30:
                c = (88, 88, 92) if edge else (30, 30, 34)
            elif len(cols) == 1 and u > 0.86:
                c = tuple(int(v + (255 - v) * 0.7) for v in c)
            px[i][j] = c
    return px


TURN = 12               # pictures of a turning spool, 100 ms each


def _turning(colors: list, pulse: bool = False) -> str:
    """The spool as an icon that turns; pulse: it also grows dim and bright again (put it back)."""
    frames = [_spool(colors, k * 2 * math.pi / TURN) for k in range(TURN)]
    if pulse:
        dim = lambda k: 0.3 + 0.7 * (0.5 + 0.5 * math.cos(2 * math.pi * k / TURN))
        frames = [[[tuple(int(v * dim(k)) for v in p) for p in row] for row in f] for k, f in enumerate(frames)]
    return gif(frames[0], frames[1:], 100)


def _lzw(px: list, index: dict, bits: int) -> bytes:
    """One picture as GIF data. Not compressed: a clear code before the table grows."""
    clear, stop, size = 1 << bits, (1 << bits) + 1, bits + 1
    codes, n = [clear], 0
    for row in px:
        for c in row:
            if n == (1 << bits) - 2:
                codes.append(clear)
                n = 0
            codes.append(index[c])
            n += 1
    codes.append(stop)
    acc = nbits = 0
    data = bytearray()
    for code in codes:
        acc |= code << nbits
        nbits += size
        while nbits >= 8:
            data.append(acc & 0xFF)
            acc >>= 8
            nbits -= 8
    if nbits:
        data.append(acc & 0xFF)
    out = bytearray([bits])
    for i in range(0, len(data), 255):
        part = data[i:i + 255]
        out += bytes([len(part)]) + part
    return bytes(out + b"\x00")


def gif(px: list, more: Optional[list] = None, ms=100) -> str:
    """A data URL of a GIF with these pixels (rows of (r, g, b)); more: further pictures, ms each (or a list, one per
    picture), again and again."""
    frames = [px] + (more or [])
    colors = sorted({c for f in frames for row in f for c in row})
    bits = max(2, (len(colors) - 1).bit_length())
    table = colors + [(0, 0, 0)] * ((1 << bits) - len(colors))
    index = {c: i for i, c in enumerate(colors)}
    h, w = len(px), len(px[0])
    out = bytearray(b"GIF89a" + struct.pack("<HHBBB", w, h, 0x80 | (bits - 1), 0, 0))
    out += b"".join(bytes(c) for c in table)
    if more:
        out += b"\x21\xff\x0bNETSCAPE2.0\x03\x01\x00\x00\x00"         # over and over
    for i, f in enumerate(frames):
        if more:
            each = ms[i] if isinstance(ms, (list, tuple)) else ms
            out += b"\x21\xf9\x04\x04" + struct.pack("<H", max(2, int(each) // 10)) + b"\x00\x00"
        out += b"\x2c" + struct.pack("<HHHHB", 0, 0, w, h, 0) + _lzw(f, index, bits)
    out += b"\x3b"
    return "data:image/gif;base64," + base64.b64encode(bytes(out)).decode()


def _nozzle(c: tuple) -> list:
    """The print like in the preview of its window: a nozzle lays one line after the other, 12 pictures."""
    out = []
    for step in range(12):
        nx = step if step < 6 else 11 - step
        px = [[(0, 0, 0)] * 8 for _ in range(8)]
        for i, row in enumerate(("###", "###", ".#.")):
            for j, ch in enumerate(row):
                if ch == "#":
                    px[i][nx + j] = QUIET
        px[3][nx + 1] = c
        for x in range(8):
            px[5][x] = tuple(int(v * 0.55) for v in c)
            if (x <= nx + 1) if step < 6 else (x >= nx + 1):
                px[4][x] = c
        out.append(px)
    return out


# ---------------------------------------------------------------- what a message looks like on it

def _main(colors: list) -> tuple:
    c = _rgb(colors[0]) if colors else WHITE
    return WHITE if _light(c) < 30 else c


SLOW = {"speed": 60}    # running text at 60 % of its usual speed: easier to read


def payload(view: dict, wide: bool = False) -> Optional[dict]:
    """A view of clocks.py as an NG notification; None: nothing to show (NG has an app of its own for it).
    wide: a clock of 52 x 16 (TC002) gets the whole display as one GIF, drawn by clock_wide.py."""
    if wide:
        body = _wide(view)
        if body:
            return body
    body = _payload(view)
    return {**body, "scroll": SLOW} if body else body


def _climate_texts(room: dict) -> tuple:
    """Temperature and humidity as the clock shows them: "21,5°" (or "71°" in Fahrenheit), "45%"."""
    s = settings.load()
    temp = ""
    if room.get("temp") is not None:
        t = room["temp"] * 1.8 + 32 if s.get("temp_unit") == "f" else room["temp"]
        temp = f"{t:.0f}°" if s.get("temp_unit") == "f" else f"{t:.1f}°".replace(".", settings.decimal_sep())
    return temp, f"{room['hum']:.0f}%" if room.get("hum") is not None else ""


def _wide(view: dict) -> Optional[dict]:
    """The view as one picture of 52 x 16: a GIF that size fills the display of AWTRIX NG and keeps its size."""
    if view.get("k") == "climate":
        temp, hum = _climate_texts(view.get("room") or {})
        frames, ms = (clock_wide.climate(temp, hum), [clock_wide.MS]) if temp or hum else ([], [])
    else:
        frames, ms = clock_wide.pages(view)
    if not frames:
        return None
    return {"icon": gif(frames[0], frames[1:], ms if len(frames) > 1 else clock_wide.MS)}


def _payload(view: dict) -> Optional[dict]:
    k, c, t = view.get("k"), view.get("c") or [], str(view.get("t") or "")
    if k == "spool":        # with "p": what is left of it, as a bar (a running-out spool)
        p = view.get("p")
        return {"icon": _turning(c), "text": t, "textColor": _hex(WHITE),
                **({"progress": int(round(p)), "progressColor": _hex(RED if p <= 10 else _main(c)), "progressTrackColor": _hex(TRACK)} if isinstance(p, (int, float)) else {})}
    if k == "back":         # like in the preview of its window: an arrow points to the slot
        return {"icon": _turning(c, pulse=True), "text": ">" + t, "textColor": _hex(AMBER)}
    if k == "new":
        return {"icon": _turning(c), "text": [{"text": t, "color": _hex(GREEN)}] + ([{"text": " " + str(view["t2"]), "color": _hex(WHITE)}] if view.get("t2") else [])}
    if k == "unknown":
        return {"icon": gif(_shape(ASK, AMBER, 1)), "text": t, "textColor": _hex(AMBER)}
    if k == "weight":
        p = view.get("p")
        unit = "" if str(view.get("t") or "g") == "g" else str(view["t"])        # grams: the number alone, like in the preview of its window
        return {"icon": _turning(c), "text": [{"text": str(view.get("g", "")), "color": _hex(WHITE if view.get("st") else QUIET)}]
                + ([{"text": unit, "color": _hex(QUIET)}] if unit else []),
                **({"progress": int(round(p)), "progressColor": _hex(RED if p <= 10 else _main(c)), "progressTrackColor": _hex(TRACK)} if p is not None else {})}
    if k == "dried":            # the spool in its color
        return {"icon": _turning(c), "text": t, "textColor": _hex(GREEN)}
    if k == "done" and view.get("more"):        # a finished print: what it tells runs through after "done"
        parts = [{"text": t, "color": _hex(GREEN)}] if t else []        # the tick says "done"
        for m in view["more"]:
            txt = f"{m.get('g', m.get('t'))} g" if m.get("k") == "spool" and "g" in m and not str(m.get("t", "")).endswith("oz") else str(m.get("t") or "")
            parts += ([{"text": "  ", "color": _hex(QUIET)}] if parts else []) + [{"text": txt, "color": _hex(WHITE)}]
        return {"icon": gif(_shape(TICK, GREEN)), "text": parts}
    if k in ("done", "error", "warn", "empty", "drop"):
        shape, col = {"done": (TICK, GREEN), "error": (CROSS, RED), "warn": (ALERT, AMBER), "empty": (EMPTY, RED), "drop": (DROP, BLUE)}[k]
        return {"icon": gif(_shape(shape, col)), "text": t or " ", "textColor": _hex(WHITE if k == "empty" else col)}
    if k == "print":
        return _print_app({"pct": view.get("p", 0), "left": t, "at": view.get("t2") == "at", "c": c}, left=bool(t))       # the test: the time
    if k == "climate":          # as in the preview of its window: thermometer and temperature, or ("part": "hum") drop and humidity
        room = view.get("room") or {}
        if view.get("part") == "hum" or room.get("temp") is None:
            if room.get("hum") is None:
                return None
            return {"icon": gif(_shape(DROP, BLUE)), "text": f"{room['hum']:.0f}%", "textColor": _hex(WHITE)}
        txt = _climate_texts(room)[0]
        icon = _shape(THERMO, AMBER, 1)
        icon[1][3] = icon[2][3] = TRACK
        return {"icon": gif(icon), "text": txt, "textColor": _hex(WHITE)}
    return None


def _print_app(run: dict, left: bool = False, wide: bool = False) -> dict:
    """Like in the preview of its window: the nozzle at work, the percent and every 4 s the time left (left: that one now).
    wide: both at once on 52 x 16."""
    if wide:
        f = clock_wide.frames({"k": "print", "p": run["pct"], "t": run.get("left") or ""})
        return {"icon": gif(f[0], f[1:], clock_wide.MS)}
    c = _main(run.get("c") or [])
    frames = _nozzle(c)
    text = run["left"] if left and run.get("left") else f"{int(run['pct'])}%"       # time left or, with "at", when it is done
    return {"icon": gif(frames[0], frames[1:], 90), "text": text, "textColor": _hex(WHITE),
            "progress": int(run["pct"]), "progressColor": _hex(PINK), "progressTrackColor": _hex(TRACK)}


# ---------------------------------------------------------------- talking to it

class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


_opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), _NoRedirect)


def clean_host(value: str) -> str:
    """"192.168.1.20", "awtrixng-a1b2c3.local" or such with a port; what was typed with http:// and a path is cut down."""
    v = re.sub(r"^\s*https?://", "", str(value or "").strip(), flags=re.I).split("/")[0].strip()
    if not re.fullmatch(r"[A-Za-z0-9.-]{1,253}(:\d{1,5})?", v):
        raise NgError("Enter the address of the clock, such as 192.168.1.20 or awtrixng-a1b2c3.local")
    return v.lower()


_HOME = [ipaddress.ip_network(n) for n in ("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16")]
_HA_INSIDE = ipaddress.ip_network("172.30.32.0/23")     # Home Assistant's own services behind its app network


def _home(addr: str) -> str:
    """Its IP address; only one in the home network is ever talked to."""
    name = addr.rsplit(":", 1)[0] if re.search(r":\d+$", addr) else addr
    try:
        ip = socket.getaddrinfo(name, None, socket.AF_INET)[0][4][0]
    except (OSError, IndexError):
        raise NgGoneError("This address is not found in the network")
    a = ipaddress.IPv4Address(ip)
    if a in _HA_INSIDE or not any(a in n for n in _HOME):
        raise NgError("Only a clock in the home network can be used")
    return ip + (addr[len(name):] if addr != name else "")


def call(r: dict, method: str, path: str, body=None) -> dict:
    """One call of its API; NgError when it does not answer or refuses."""
    target = _home(r["host"])
    req = urllib.request.Request(f"http://{target}{path}", method=method,
                                 data=None if body is None else json.dumps(body, separators=(",", ":")).encode())
    if body is not None:
        req.add_header("Content-Type", "application/json")
    if r.get("ng_user"):
        req.add_header("Authorization", "Basic " + base64.b64encode(f"{r['ng_user']}:{r.get('ng_pass', '')}".encode()).decode())
    try:
        with _opener.open(req, timeout=TIMEOUT) as resp:
            raw = _read(resp)
    except urllib.error.HTTPError as e:
        if e.code == 401:
            if r.get("ng_user"):
                raise NgError("The clock does not take this user name and password")
            raise NgError("The clock asks for a user name and password")
        if e.code == 404 and method == "DELETE":
            return {}
        raise NgError(f"The clock refused this ({e.code})")
    except (OSError, http.client.HTTPException):
        raise NgGoneError("The clock does not answer")
    try:
        d = json.loads(raw or b"{}")
    except (ValueError, RecursionError):
        return {}
    return d if isinstance(d, dict) else {}


def _read(resp) -> bytes:
    raw, end = b"", time.monotonic() + ANSWER_S
    while len(raw) < ANSWER_MAX and (part := resp.read1(65536)):
        raw += part
        if time.monotonic() > end:
            raise NgGoneError("The clock does not answer")
    return raw


def probe(addr: str, user: str = "", password: str = "") -> dict:
    """Is there an AWTRIX NG at this address? Returns what it says about itself."""
    r = {"host": clean_host(addr), "ng_user": user, "ng_pass": password}
    d = call(r, "GET", "/api/v1/device")
    if "version" not in d:
        raise NgError("There is no AWTRIX NG at this address")
    return d


def add(addr: str, name: str = "", user: str = "", password: str = "", rid: str = "") -> dict:
    """A clock with AWTRIX NG as a pixel clock of PixxelSpool; rid: this one gets the new address or sign-in."""
    host = clean_host(addr)
    old = wireless_reader.entry(rid) if rid else None
    if rid and not (old and old.get("via") == "ng"):
        raise NgError("Reader not found")
    if user and not password and old and old.get("ng_user") == user and old.get("ng_pass"):        # the password field left empty: as before
        if host != old.get("host"):         # the stored password only goes to the address it was entered for
            raise NgError("Please enter the password again for the new address")
        password = old["ng_pass"]
    if old and old.get("ng_user") and not user and host != old.get("host"):        # found at another address: its sign-in is needed there too
        raise NgError("Please enter the password again for the new address")
    d = probe(host, user, password)
    r = wireless_reader.add_display(name or str(d.get("hostname") or ""), rid=rid, host=host, via="ng", fw=str(d.get("version") or "")[:20],
                                    hw="AWTRIX NG", ng_user=str(user or "")[:64] or None, ng_pass=str(password or "")[:128] or None,
                                    clock={"temp_off": 0.0, "climate": 0})
    _st.pop(r["id"], None)          # another clock maybe: everything anew, its size too
    _learn(r, d)
    return r


# ---------------------------------------------------------------- keeping it up to date

_st: dict = {}          # clock id -> {"shown", "print", "print_at", "dev_at", "beeped"}


def _learn(r: dict, d: dict) -> None:
    """What /api/v1/device said: it is there, and what its sensor measures."""
    wireless_reader.seen(r)
    live = wireless_reader.state(r["id"])
    live["fw"] = str(d.get("version") or "")[:20]
    wifi = d.get("wifi") if isinstance(d.get("wifi"), dict) else {}
    rssi = next((v for v in (d.get("wifiRssi"), d.get("rssi"), wifi.get("rssi")) if isinstance(v, (int, float))), None)    # wifiRssi since 1.3
    if isinstance(rssi, (int, float)) and math.isfinite(rssi):
        live["rssi"] = int(rssi)
    clocks.heard(r, {"temp": d.get("temperature"), "hum": d.get("humidity")})


def _size(r: dict, st: dict) -> bool:
    """A display of 52 x 16 (TC002)? Asked once (/api/v1/capabilities); a clock without that answer is a narrow one."""
    if "wide" not in st:
        try:
            d = call(r, "GET", "/api/v1/capabilities").get("display") or {}
        except NgError:
            return False            # asked again next time
        try:
            st["wide"] = int(d.get("width") or 0) >= 48 and int(d.get("height") or 0) >= 16
        except (TypeError, ValueError, AttributeError, OverflowError):
            st["wide"] = False
        if bool(r.get("wide")) != st["wide"]:         # kept for its window, also while it is off
            wireless_reader.keep(r, wide=True if st["wide"] else None)
    return st["wide"]


def _sync(r: dict, st: dict) -> None:
    now = time.monotonic()
    wide = _size(r, st)
    if now >= st.get("dev_at", 0):
        st["dev_at"] = now + DEVICE_S
        d = call(r, "GET", "/api/v1/device")
        if "version" not in d:          # something else has this address now
            raise NgError("There is no AWTRIX NG at this address")
        _learn(r, d)
    a = clocks.answer(r)
    show = a["show"]
    if show and show.get("k") == "climate":
        show = {**show, "room": clocks.climate(r)}
    key = json.dumps(show, sort_keys=True)
    if key != st.get("shown"):
        body = payload(show, wide) if show else None
        hold = clocks.held(r["id"], show["id"]) if show else 0
        if body is None:
            call(r, "DELETE", f"/api/v1/notifications/{NAME}")
        else:
            first = show["id"] != st.get("beeped")
            body.update(hold=True, stack=True, durationMs=max(1000, int((hold if hold > 0 else 30) * 1000)))
            if first and clocks.config(r)["sound"] and show.get("k") not in QUIET_VIEWS and not show.get("q"):
                body["sound"] = tone(show.get("k"))
            if hold < 0:        # until its button: the clock keeps it, a name of its own so the next one does not remove it
                body["name"] = f"{NAME}-{show['id']}"
                call(r, "POST", "/api/v1/notifications", body)
                clocks.put_away(r["id"], show["id"])
            else:
                body["name"] = NAME
                call(r, "DELETE", f"/api/v1/notifications/{NAME}")
                call(r, "POST", "/api/v1/notifications", body)
            st["beeped"] = show["id"]
        st["shown"] = key
    sec = clocks.config(r)["print"]
    run = a["print"] if sec else None
    half = bool(run and run.get("left")) and not wide and int(time.time() / 4) % 2 == 1      # percent and time left take turns
    pkey = json.dumps([run, half], sort_keys=True)
    if pkey != st.get("print") or (run and now >= st.get("print_at", 0)):
        if run:
            call(r, "PUT", f"/api/v1/apps/pushed/{NAME}", {**_print_app(run, half, wide), "durationMs": sec * 1000, "lifetimeMs": PRINT_S * 3 * 1000})
        else:
            call(r, "DELETE", f"/api/v1/apps/{NAME}")
        st.update(print=pkey, print_at=now + PRINT_S)
    # the climate of the room: two apps one after the other, temperature and humidity, as in the preview of its window
    sec = clocks.config(r)["climate"]
    have = clocks.climate(r) if sec else {}
    for part, app in (("temp", ROOM_APP), ("hum", ROOM_APP + "-hum")):
        if wide:        # both values on one picture, in the first app
            room = payload({"k": "climate", "room": have}, True) if sec and part == "temp" and have else None
        else:
            room = payload({"k": "climate", "room": have, "part": part}) if sec and have.get(part) is not None else None
        rkey = json.dumps(room, sort_keys=True)
        if rkey != st.get("room:" + part) or (room and now >= st.get("room_at:" + part, 0)):
            if room:
                call(r, "PUT", f"/api/v1/apps/pushed/{app}", {**room, "durationMs": sec * 1000, "lifetimeMs": PRINT_S * 3 * 1000})
            else:
                call(r, "DELETE", f"/api/v1/apps/{app}")
            st["room:" + part], st["room_at:" + part] = rkey, now + PRINT_S
    # notices in turn: an app of its own per topic while one is unread
    for topic in clocks.TOPICS:
        view = a["notes"].get(topic)
        body = payload(view, wide) if view else None
        tkey = json.dumps(body, sort_keys=True)
        if tkey != st.get("t:" + topic) or (body and now >= st.get("t_at:" + topic, 0)):
            if body:
                call(r, "PUT", f"/api/v1/apps/pushed/{NAME}-{topic}",
                     {**body, "durationMs": clocks.config(r)[topic] * 1000, "lifetimeMs": PRINT_S * 3 * 1000})
            else:
                call(r, "DELETE", f"/api/v1/apps/{NAME}-{topic}")
            st["t:" + topic], st["t_at:" + topic] = tkey, now + PRINT_S
    # the three corner lights of AWTRIX NG: printing, needs you (blinks), too humid
    lights = a["lights"]
    if json.dumps(lights) != st.get("lights"):
        for i, (on, col, blink) in enumerate(zip(lights or [False] * 3, (GREEN, RED, BLUE), (0, 700, 0))):
            if on:
                call(r, "PUT", f"/api/v1/indicators/{i + 1}", {"color": _hex(col), "blinkMs": blink})
            else:
                call(r, "DELETE", f"/api/v1/indicators/{i + 1}")
        st["lights"] = json.dumps(lights)


def _run() -> None:
    while True:
        time.sleep(1)
        try:
            mine = [r for r in clocks._clocks() if r.get("via") == "ng"]
            for r in mine:
                st = _st.setdefault(r["id"], {})
                if time.monotonic() < st.get("wait", 0):
                    continue
                try:
                    _sync(r, st)
                except Exception as e:      # gone for a while: everything is sent again when it is back; the other clocks go on
                    if not st.get("failed"):
                        log.info("AWTRIX NG clock %s: %s", r["name"], e, exc_info=not isinstance(e, NgError))
                    st.clear()
                    st.update(failed=True, wait=time.monotonic() + 10)
                else:
                    st.pop("failed", None)
            for rid in [k for k in _st if k not in {r["id"] for r in mine}]:
                _st.pop(rid)
        except Exception:
            log.exception("AWTRIX NG")
            time.sleep(10)


def forget(r: dict) -> None:
    """Removed in PixxelSpool: take away what it still shows from here."""
    if r.get("via") != "ng":
        return
    for method, path in (("DELETE", f"/api/v1/notifications/{NAME}"), ("DELETE", f"/api/v1/apps/{NAME}"), ("DELETE", f"/api/v1/apps/{ROOM_APP}"), ("DELETE", f"/api/v1/apps/{ROOM_APP}-hum"),
                         *(("DELETE", f"/api/v1/apps/{NAME}-{t}") for t in clocks.TOPICS), *(("DELETE", f"/api/v1/indicators/{i}") for i in (1, 2, 3))):
        try:
            call(r, method, path)
        except NgGoneError:        # it is off: what it shows goes by itself, nobody has to wait for that
            return
        except NgError:
            pass


def start() -> None:
    threading.Thread(target=_run, daemon=True, name="clock-ng").start()
