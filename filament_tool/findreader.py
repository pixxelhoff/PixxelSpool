"""Finds wireless readers, PixxelScales and pixel clocks with AWTRIX NG in the home network and pairs them without typing
anything.

Every device announces itself as an ESPHome device (mDNS, "_esphomelib._tcp.local") with the name of its firmware. One
question to the network is enough, their answers come back directly. To pair one, PixxelSpool puts its own address and the
pairing code into the two fields of the device's page (the same a user would type there); the device then pairs itself the
usual way (wireless_reader.pair). A clock announces itself as "_awtrixng._tcp.local"; it is added with its address
(clock_ng.add). Only devices found here a moment ago are ever talked to.
"""
from __future__ import annotations

import http.client
import ipaddress
import json
import logging
import re
import socket
import struct
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor

from . import clock_ng, host, wireless_reader

PROJECT = "pixxelhoff.pixxelspool-reader"
SERVICE = "_esphomelib._tcp.local"
CLOCKS = "_awtrixng._tcp.local"
GROUP = ("224.0.0.251", 5353)
FOUND_SECONDS = 900      # how long a found device can be paired without searching again
MAX_FOUND = 20

log = logging.getLogger("findreader")
_lock = threading.Lock()
_found: dict = {}        # name in the network -> {"ip", "at", "kind", ...}


class FindError(Exception):
    pass


class _Broken(ValueError):
    """Not a proper packet."""


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


_opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), _NoRedirect)


# ---------------------------------------------------------------- the question and the answers (DNS packets)

def _question(service: str = SERVICE) -> bytes:
    name = b"".join(bytes([len(p)]) + p.encode() for p in service.split(".")) + b"\0"
    return struct.pack(">6H", 0, 0, 1, 0, 0, 0) + name + struct.pack(">2H", 12, 0x8001)      # PTR, "answer me directly"


def _name(data: bytes, pos: int) -> tuple:
    """A (compressed) name and where it ends. _Broken for a broken packet."""
    parts, end, jumps = [], None, 0
    while True:
        if pos >= len(data):
            raise _Broken
        n = data[pos]
        if n == 0:
            return ".".join(parts), end if end is not None else pos + 1
        if n & 0xC0 == 0xC0:
            jumps += 1
            if jumps > 20 or pos + 1 >= len(data):
                raise _Broken
            end = end if end is not None else pos + 2
            pos = (n & 0x3F) << 8 | data[pos + 1]
            continue
        if n & 0xC0 or pos + 1 + n > len(data) or len(parts) > 60:
            raise _Broken
        parts.append(data[pos + 1:pos + 1 + n].decode("utf-8", "replace"))
        pos += 1 + n


def parse(data: bytes, sender: str) -> list:
    """The PixxelSpool devices and clocks named in an answer: [{"name", "ip", "title", "fw", "clock"}]."""
    try:
        _, flags, qd, an, ns, ar = struct.unpack(">6H", data[:12])
        if not flags & 0x8000:
            return []
        pos, txt, addr = 12, {}, {}
        for _ in range(qd):
            pos = _name(data, pos)[1] + 4
        for _ in range(min(an + ns + ar, 200)):
            name, pos = _name(data, pos)
            kind, _, _, size = struct.unpack(">HHIH", data[pos:pos + 10])
            body, pos = data[pos + 10:pos + 10 + size], pos + 10 + size
            service = next((s for s in (SERVICE, CLOCKS) if name.lower().endswith("." + s)), "")
            if kind == 16 and service:
                values, i = {}, 0
                while i < len(body):
                    item = body[i + 1:i + 1 + body[i]].decode("utf-8", "replace")
                    values[item.partition("=")[0]] = item.partition("=")[2]
                    i += 1 + body[i]
                txt[(name[:-len(service) - 1], service)] = values
            elif kind == 1 and size == 4:
                addr[name.lower()] = ".".join(map(str, body))
    except (ValueError, struct.error, IndexError):
        return []
    out = []
    for (name, service), v in txt.items():
        ip = addr.get(f"{name.lower()}.local", sender)
        if not name or not _home(ip):
            continue
        if service == CLOCKS:       # its id stays when it gets another name or address
            cid = v.get("id", "") if re.fullmatch(r"[0-9A-Za-z]{4,32}", v.get("id", "")) else name[:40]
            out.append({"name": f"awtrixng-{cid}", "ip": ip, "title": (v.get("name") or name)[:60], "fw": "", "clock": True})
        elif v.get("project_name") == PROJECT:
            out.append({"name": name[:63], "ip": ip, "title": (v.get("friendly_name") or name)[:60], "fw": v.get("project_version", "")[:20], "clock": False})
    return out


def _home(ip: str) -> bool:
    try:
        a = ipaddress.IPv4Address(ip)
    except ValueError:
        return False
    return a.is_private and not (a.is_loopback or a.is_multicast or a.is_unspecified or a.is_link_local)


def _ask(seconds: float) -> dict:
    out: dict = {}
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
        s.setsockopt(socket.IPPROTO_IP, socket.IP_MULTICAST_TTL, 255)
        ip = host.lan_ip()
        if _home(ip):
            s.setsockopt(socket.IPPROTO_IP, socket.IP_MULTICAST_IF, socket.inet_aton(ip))
            s.bind((ip, 0))
        end, again = time.monotonic() + seconds, 0.0
        while (now := time.monotonic()) < end and len(out) < MAX_FOUND:
            if now >= again:                      # Wi-Fi loses multicast easily: ask more than once
                for q in (SERVICE, CLOCKS):
                    s.sendto(_question(q), GROUP)
                again = now + 0.7
            s.settimeout(max(0.05, min(end, again) - now))
            try:
                data, sender = s.recvfrom(9000)
            except (TimeoutError, socket.timeout):
                continue
            for d in parse(data, sender[0]):
                out[d["name"]] = d
    return out


# ---------------------------------------------------------------- talking to a device

def _call(ip: str, path: str, post: bool = False, timeout: float = 4) -> str:
    req = urllib.request.Request(f"http://{ip}{path}", method="POST" if post else "GET", data=b"" if post else None)
    end, out = time.monotonic() + timeout + 1, b""
    with _opener.open(req, timeout=timeout) as resp:
        while len(out) < 4000 and time.monotonic() < end and (part := resp.read1(1000)):    # also when it answers drop by drop
            out += part
    return out.decode("utf-8", "replace")


def _status(ip: str) -> str:
    """The "Status" line of its page, "" when it does not answer."""
    for name in ("Status", "status"):             # firmware built with an older ESPHome: by its id
        try:
            return str(json.loads(_call(ip, f"/text_sensor/{name}")).get("state") or "")
        except urllib.error.HTTPError:
            continue
        except (OSError, ValueError, AttributeError, http.client.HTTPException):
            return ""
    return ""


def _address(ip: str) -> str:
    """The PixxelSpool it talks to now, "" when unknown."""
    for name in ("PixxelSpool%20address", "pixxelspool_address"):
        try:
            d = json.loads(_call(ip, f"/text/{name}"))
            return str(d.get("value") or d.get("state") or "")
        except urllib.error.HTTPError:
            continue
        except (OSError, ValueError, AttributeError, http.client.HTTPException):
            return ""
    return ""


def _set(ip: str, name: str, value: str) -> None:
    v = urllib.parse.quote(value, safe="")
    try:
        _call(ip, f"/text/{urllib.parse.quote(name)}/set?value={v}", post=True)
    except urllib.error.HTTPError as e:
        if e.code != 404:
            raise
        _call(ip, f"/text/{name.lower().replace(' ', '_')}/set?value={v}", post=True)


def find(seconds: float = 2.2) -> list:
    """Devices in the network that this PixxelSpool does not know yet, or that lost their way to it."""
    try:
        devices = list(_ask(seconds).values())
    except OSError as e:                          # no network, or multicast is not possible here (some containers)
        log.info("Search for wireless readers not possible: %s", e)
        return []
    clocks = _clocks([d for d in devices if d.pop("clock")])
    devices = [d for d in devices if not d["name"].startswith("awtrixng-")]
    known = wireless_reader.entries()
    here = [r for r in known if wireless_reader.online(r["id"])]        # talking to this PixxelSpool right now
    names, ips = {r.get("dev") for r in here} - {None}, {r.get("ip") for r in here} - {None, ""}
    if devices:
        with ThreadPoolExecutor(max_workers=8) as pool:
            for d, s in zip(devices, pool.map(_status, [d["ip"] for d in devices])):
                d["status"] = s
    out = []
    for d in devices:
        status = d.pop("status")
        if (status.startswith("Paired") or not status) and (d["name"] in names or d["ip"] in ips):
            continue
        # one of ours that lost its way (another address of this computer) is just paired again
        paired = status.startswith("Paired") and not ("not answer" in status and d["name"] in {r.get("dev") for r in known})
        out.append({**d, "kind": "scale" if d["name"].lower().startswith("pixxelscale") else "reader", "paired": paired})
    out += clocks
    out.sort(key=lambda d: (d["paired"], d["name"]))
    with _lock:
        now = time.time()
        for k in [k for k, v in _found.items() if now - v["at"] > FOUND_SECONDS]:
            del _found[k]
        _found.update({d["name"]: {**d, "at": now} for d in out})
    return out


def _clocks(found: list) -> list:
    """The clocks to offer: new ones, and one of ours that has another address now ("known": its id here)."""
    out = []
    for d in found:
        r = next((r for r in wireless_reader.entries() if r.get("via") == "ng" and (r.get("dev") == d["name"] or _at(r, d["ip"]))), None)
        if r and not r.get("dev"):                      # added by its address: recognized from now on, also at another one
            wireless_reader.keep(r, dev=d["name"])
        if r and (wireless_reader.online(r["id"]) or _at(r, d["ip"])):
            continue
        out.append({**d, "kind": "clock", "paired": False, **({"known": r["id"]} if r else {})})
    return out


def _at(r: dict, ip: str) -> bool:
    """Is this clock talked to at this address (also by its name in the network)?"""
    addr = str(r.get("host") or "")
    if re.fullmatch(r"[\d.]+(:\d+)?", addr):
        return addr.split(":")[0] == ip
    try:
        return clock_ng._home(addr).split(":")[0] == ip
    except clock_ng.NgError:
        return False


def pair(name: str, port: str = "") -> dict:
    """Pairs a device found before: {"id", "name"} of the new reader."""
    with _lock:
        d = _found.get(name)
    if not d or time.time() - d["at"] > FOUND_SECONDS:
        raise FindError("Search again, this device was not found any more.")
    if d["kind"] == "clock":
        try:
            r = clock_ng.add(d["ip"], d["title"], rid=d.get("known") or "")
        except (clock_ng.NgError, wireless_reader.PairError) as e:
            raise FindError(str(e))
        wireless_reader.keep(r, dev=name)
        with _lock:
            _found.pop(name, None)
        return {"id": r["id"], "name": r["name"], "kind": "clock"}
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:      # the address of this computer as the device sees it
        s.connect((d["ip"], 9))
        me = s.getsockname()[0]
    before = {r.get("token") for r in wireless_reader.entries()}
    old, said = _address(d["ip"]), _status(d["ip"])
    try:
        _set(d["ip"], "PixxelSpool address", f"http://{me}{port}")
        _set(d["ip"], "Pairing code", wireless_reader.current_code())
    except (OSError, ValueError, http.client.HTTPException) as e:
        log.info("Pairing %s: it does not answer (%s)", name, e)
        raise FindError("The device does not answer. Is it switched on?")
    start = time.monotonic()
    while time.monotonic() < start + 10:
        new = [r for r in wireless_reader.entries() if r.get("token") not in before]      # a pixel clock has none
        if new:
            with _lock:
                _found.pop(name, None)
            return {"id": new[-1]["id"], "name": new[-1]["name"], "kind": new[-1].get("kind") or "reader"}
        time.sleep(0.3)
        # it says itself that it did not work (the same words as before: maybe still from the last try, its limit is 5 s)
        now = _status(d["ip"])
        if any(x in now for x in ("wrong code", "no answer")) and (now != said or time.monotonic() > start + 7):
            break
    else:
        raise FindError("The device got the code but did not report back. Can it reach this PixxelSpool?")
    if old and old != f"http://{me}{port}":         # it goes on with the PixxelSpool it had before
        try:
            _set(d["ip"], "PixxelSpool address", old)
        except (OSError, ValueError, http.client.HTTPException):
            pass
    raise FindError("The device got the code but did not report back. Can it reach this PixxelSpool?")
