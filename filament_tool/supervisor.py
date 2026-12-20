"""Talking to Home Assistant's Supervisor while PixxelSpool runs as a Home Assistant app (host.HAAPP).

Newer Supervisors (2026.11.1 and later) give every app its own socket (SUPERVISOR_SOCKET), where the app is known
without a token. Older ones only offer http://supervisor with the token in SUPERVISOR_TOKEN. The socket is tried
first, the token is the way back. The token changes at every start and is never written anywhere.

Home Assistant itself answers through the Supervisor under /core/api/ (needs homeassistant_api: true in the app's
config.yaml): no address and no long-lived token to enter. Only the Python standard library is used here.
"""
from __future__ import annotations

import http.client
import json
import logging
import os
import re
import socket
from typing import Optional

log = logging.getLogger("supervisor")

SOCKET = os.environ.get("SUPERVISOR_SOCKET", "")
TOKEN = os.environ.get("SUPERVISOR_TOKEN") or os.environ.get("HASSIO_TOKEN") or ""
HOST, PORT = "supervisor", 80     # resolves to the Supervisor on the app's network, with host_network too


class _SocketConnection(http.client.HTTPConnection):
    """HTTP over the app's own Supervisor socket (requests go to http://localhost/...)."""

    def __init__(self, path: str, timeout: float):
        super().__init__("localhost", timeout=timeout)
        self._path = path

    def connect(self) -> None:
        s = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        s.settimeout(self.timeout)
        try:
            s.connect(self._path)
        except OSError:
            s.close()
            raise
        self.sock = s


def _send(conn: http.client.HTTPConnection, method: str, path: str, data: Optional[bytes], headers: dict) -> tuple:
    try:
        conn.request(method, path, body=data, headers=headers)
        r = conn.getresponse()
        return r.status, r.read()
    finally:
        conn.close()


def request(method: str, path: str, body: Optional[dict] = None, timeout: float = 10, raw: Optional[bytes] = None,
            ctype: str = "") -> tuple:
    """Call the Supervisor API (path like /addons/self/info or /core/api/states). Returns (status, body bytes).
    raw: a body other than JSON, of the type ctype. Raises OSError when the Supervisor cannot be reached at all."""
    data = raw if raw is not None else json.dumps(body).encode() if body is not None else None
    headers = {"Content-Type": ctype or "application/json"} if data is not None else {}
    if SOCKET and os.path.exists(SOCKET):
        try:
            return _send(_SocketConnection(SOCKET, timeout), method, path, data, headers)
        except OSError:
            if not TOKEN:
                raise
    if not TOKEN:
        raise OSError("no connection to the Home Assistant Supervisor")
    return _send(http.client.HTTPConnection(HOST, PORT, timeout=timeout), method, path, data,
                 dict(headers, Authorization="Bearer " + TOKEN))


def core_get(path: str, timeout: float = 10):
    """GET from Home Assistant's REST API through the Supervisor, e.g. core_get("/api/states")."""
    try:
        status, data = request("GET", "/core" + path, timeout=timeout)
    except OSError as e:
        raise ValueError(f"Home Assistant not reachable ({e})")
    if status in (401, 403):
        raise ValueError("Home Assistant refuses access: the app needs homeassistant_api")
    if status != 200:
        raise ValueError(f"Home Assistant responds with {status}")
    try:
        return json.loads(data)
    except ValueError:
        raise ValueError("Home Assistant sent an unreadable answer")


def notify(nid: str, title: str = "", text: str = "") -> bool:
    """Show a notification in Home Assistant (in its own list, not on the phone); without a text it is taken back."""
    body = {"notification_id": nid, "title": title, "message": text} if text else {"notification_id": nid}
    try:
        return request("POST", "/core/api/services/persistent_notification/" + ("create" if text else "dismiss"), body)[0] == 200
    except Exception as e:  # noqa: BLE001  unreachable, cut off, odd answer
        log.warning("Supervisor: %s", e)
        return False


def core_command(command: dict, timeout: float = 10) -> dict:
    """One command over Home Assistant's WebSocket API (some things do not exist as REST), e.g. {"type": "..."}.
    Returns Home Assistant's answer ({"success": true, ...}). Raises OSError or ValueError when that fails."""
    import base64
    if SOCKET and os.path.exists(SOCKET):
        s, host = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM), "localhost"
        s.settimeout(timeout)
        where = SOCKET
    elif TOKEN:
        s, host = socket.socket(socket.AF_INET, socket.SOCK_STREAM), HOST
        s.settimeout(timeout)
        where = (HOST, PORT)
    else:
        raise OSError("no connection to the Home Assistant Supervisor")
    try:
        s.connect(where)
        s.sendall((f"GET /core/websocket HTTP/1.1\r\nHost: {host}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n"
                   f"Sec-WebSocket-Key: {base64.b64encode(os.urandom(16)).decode()}\r\nSec-WebSocket-Version: 13\r\n\r\n").encode())
        f = s.makefile("rb")
        status = f.readline(1000).split()
        while f.readline(8000) not in (b"\r\n", b""):
            pass
        if len(status) < 2 or status[1] != b"101":
            raise ValueError("Home Assistant sent an unreadable answer")

        def frame(op: int, data: bytes) -> None:
            size = bytes([0x80 | len(data)]) if len(data) < 126 else bytes([0x80 | 126]) + len(data).to_bytes(2, "big")
            mask = os.urandom(4)
            s.sendall(bytes([0x80 | op]) + size + mask + bytes(b ^ mask[i % 4] for i, b in enumerate(data)))

        def answer() -> dict:
            text = b""
            while True:
                head = f.read(2)
                if len(head) < 2:
                    raise ConnectionResetError
                n = head[1] & 0x7F
                n = int.from_bytes(f.read(2), "big") if n == 126 else int.from_bytes(f.read(8), "big") if n == 127 else n
                if n > 10_000_000:
                    raise ValueError("Home Assistant sent an unreadable answer")
                data, op = f.read(n), head[0] & 0x0F
                if op == 8:
                    raise ConnectionResetError
                if op == 9:
                    frame(10, data)
                elif op in (0, 1):
                    text += data
                    if head[0] & 0x80:
                        return json.loads(text)

        if answer().get("type") == "auth_required":
            frame(1, json.dumps({"type": "auth", "access_token": TOKEN}).encode())
            if answer().get("type") != "auth_ok":
                raise ValueError("Home Assistant refuses access: the app needs homeassistant_api")
        frame(1, json.dumps({"id": 1, **command}).encode())
        while True:
            a = answer()
            if a.get("id") == 1 and a.get("type") == "result":
                return a
    finally:
        s.close()


ICON = re.compile(r"[a-z0-9-]{1,40}:[a-z0-9-]{1,80}")


def sidebar_icon(opts: dict) -> None:
    """The app option "Sidebar icon": Home Assistant has no setting for the icon of an app's sidebar entry, but a
    command. data/ha-icon.done remembers that an own icon was set, so that an emptied option brings the standard back."""
    from . import host
    done = host.data_dir() / "ha-icon.done"
    icon = str(opts.get("sidebar_icon") or "").strip().lower()
    if icon and not ICON.fullmatch(icon):
        log.warning("Sidebar icon %r is not an icon name like mdi:printer-3d", icon)
        return
    if not icon and not done.exists() or not host.ha_panel():
        return
    a = core_command({"type": "frontend/update_panel", "url_path": host.ha_panel().strip("/"), "icon": icon or None})
    if not a.get("success"):
        raise ValueError((a.get("error") or {}).get("message") or "not possible in this version of Home Assistant")
    if icon:
        done.write_text(icon + "\n", encoding="utf-8")
    else:
        done.unlink(missing_ok=True)


def on_start() -> None:
    """Start-up work as a Home Assistant app: the options "Reset password" (only Home Assistant administrators can set
    app options) and "Sidebar icon" and, on the very first start, the entry in Home Assistant's sidebar. Talks to the Supervisor in the
    background, so the start does not wait for it.

    The reset happens once per request: data/ha-reset.done remembers it until the option is off again. If switching
    the option off fails, later starts (HA reboot, backups) therefore do not remove a newly set password again."""
    import threading
    import time
    from . import auth, host
    opts = host.ha_options()
    reset = opts.get("reset_password") is True
    done = host.data_dir() / "ha-reset.done"
    sidebar = host.data_dir() / "ha-sidebar.done"
    if not reset:
        done.unlink(missing_ok=True)
    elif not done.exists():
        auth.disable()
        done.write_text("password removed through the app option\n", encoding="utf-8")
        log.warning("Password removed (option \"Reset password\" in Home Assistant)")

    def post(body: dict) -> Optional[int]:
        try:
            return request("POST", "/addons/self/options", body)[0]
        except Exception as e:  # noqa: BLE001  unreachable, cut off, odd answer
            log.warning("Supervisor: %s", e)
            return None

    def talk() -> None:
        if reset:
            for wait in (0, 5, 15, 30, 60):
                time.sleep(wait)
                if post({"options": dict(opts, reset_password=False)}) == 200:
                    break
            else:
                from . import notices
                notices.add("system", "ha-reset-option",
                            "The option “Reset password” is still on in Home Assistant. Please switch it off under "
                            "Settings › Apps › PixxelSpool › Configuration.", [], "warn", "opt:authtool")
        if not sidebar.exists():          # once: later the user decides whether the entry stays
            if post({"ingress_panel": True}) == 200:
                sidebar.write_text("sidebar entry switched on at the first start\n", encoding="utf-8")

        for wait in (0, 10, 30, 60):      # Home Assistant may still be starting
            time.sleep(wait)
            try:
                return sidebar_icon(opts)
            except Exception as e:  # noqa: BLE001
                why = e
        log.warning("Sidebar icon not changed: %s", why)

    if reset or not sidebar.exists() or opts.get("sidebar_icon") or (host.data_dir() / "ha-icon.done").exists():
        threading.Thread(target=talk, daemon=True, name="ha-start").start()
