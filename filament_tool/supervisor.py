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


def request(method: str, path: str, body: Optional[dict] = None, timeout: float = 10) -> tuple:
    """Call the Supervisor API (path like /addons/self/info or /core/api/states). Returns (status, body bytes).
    Raises OSError when the Supervisor cannot be reached at all."""
    data = json.dumps(body).encode() if body is not None else None
    headers = {"Content-Type": "application/json"} if data is not None else {}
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


def on_start() -> None:
    """Start-up work as a Home Assistant app: the option "Reset password" (only Home Assistant administrators can set
    app options) and, on the very first start, the entry in Home Assistant's sidebar. Talks to the Supervisor in the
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

    if reset or not sidebar.exists():
        threading.Thread(target=talk, daemon=True, name="ha-start").start()
