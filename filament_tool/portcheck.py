"""Is the port free? Without this check PixxelSpool only ended with "address already in use" when another service had
the port. Now the log says what is wrong and what to do; in the Home Assistant app a notice appears there too.
Only the Python standard library is used: run.py calls this before anything else is loaded."""
from __future__ import annotations

import errno
import json
import re
import socket
import sys
import time
import urllib.request
from pathlib import Path

TRIES = 5        # a PixxelSpool that is just being restarted needs a moment to release the port
NOTICE_ID = "pixxelspool_port"
TITLE = "PixxelSpool can't start"
TEXT = "Another service already uses port {0}. Stop that service or give it another port, then start PixxelSpool again."
TEXT_OWN = "Another PixxelSpool already uses port {0}. Only one can run at a time: stop the other one, then start PixxelSpool again."


def taken(host: str, port: int) -> bool:
    """Would the web server fail to open this port because something else has it?"""
    s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    try:
        if sys.platform != "win32":      # like the web server; on Windows it would allow two programs on one port
            s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        s.bind((host, port))
        return False
    except OSError as e:
        return e.errno == errno.EADDRINUSE      # anything else is left to the web server's own message
    finally:
        s.close()


def is_pixxelspool(port: int) -> bool:
    """Is it another PixxelSpool that has the port?"""
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{port}/", timeout=3) as r:
            page = r.read(20000).decode("utf-8", "replace")
    except (OSError, ValueError):
        return False
    title = re.search(r"<title[^>]*>(.*?)</title>", page, re.S | re.I)
    return bool(title) and "pixxelspool" in title[1].lower()


def in_language(here):
    """Translator for the notice: PixxelSpool's language, on the very first start the one of Home Assistant."""
    from . import supervisor
    try:
        lang = json.loads((here.data_dir() / "settings.json").read_text(encoding="utf-8")).get("lang")
    except (OSError, ValueError, AttributeError):
        lang = None
    try:
        lang = lang or str(supervisor.core_get("/api/config").get("language") or "")[:2]
        texts = json.loads((Path(__file__).parent / "locales" / f"{lang}.json").read_text(encoding="utf-8"))
    except (OSError, ValueError, AttributeError):
        texts = {}
    return lambda t: texts.get(t) or t


def message(port: int) -> str:
    return TEXT_OWN if is_pixxelspool(port) else TEXT


def check(host: str, port: int) -> None:
    """End with a clear message when the port is in use; otherwise take back an earlier notice."""
    from . import host as here
    marker = here.data_dir() / "ha-port.notice"
    for n in range(TRIES):
        if not taken(host, port):
            if here.HAAPP and marker.exists():
                from . import supervisor
                if supervisor.notify(NOTICE_ID):
                    marker.unlink(missing_ok=True)
            return
        if n < TRIES - 1:
            time.sleep(1)
    text = message(port)
    line = "=" * 78
    print(f"{line}\n{TITLE}: {text.format(port)}\n{line}", file=sys.stderr, flush=True)
    if here.HAAPP:
        from . import supervisor
        tr = in_language(here)
        if supervisor.notify(NOTICE_ID, tr(TITLE), tr(text).format(port)):
            try:
                marker.write_text("shown in Home Assistant\n", encoding="utf-8")
            except OSError:
                pass
    sys.exit(1)
