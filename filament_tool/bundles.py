"""The interface is written in many small files (static/js, static/film, static/css) and sent as app.js, film.js
and style.css.

static/bundles.json lists the files in their order. They are only put one after the other: all of them share one scope, and
in the styles a later rule wins over an earlier one.
"""
from __future__ import annotations

import json
import threading
from email.utils import formatdate
from hashlib import sha1
from pathlib import Path

from starlette.datastructures import Headers
from starlette.responses import Response
from starlette.staticfiles import NotModifiedResponse, StaticFiles

STATIC = Path(__file__).parent / "static"
_lock = threading.Lock()
_ready: dict = {}        # name -> (date of the newest file, bytes)


def files(name: str) -> list:
    return [STATIC / f for f in json.loads((STATIC / "bundles.json").read_text(encoding="utf-8")).get(name, [])]


def changed() -> float:
    """Date of the newest file of the interface (its number in the address makes browsers load it again)."""
    return max(f.stat().st_mtime for f in STATIC.rglob("*") if f.is_file())


def load(name: str) -> tuple:
    """(date, bytes) of a bundle; read again when one of its files has changed."""
    parts = files(name)
    date = max(f.stat().st_mtime for f in parts)
    with _lock:
        if _ready.get(name, (0,))[0] != date:
            _ready[name] = (date, b"".join(f.read_bytes() for f in parts))
        return _ready[name]


class Static(StaticFiles):
    """The folder static/, with the bundles in it as if they were files."""

    KINDS = {"app.js": "text/javascript", "film.js": "text/javascript", "style.css": "text/css"}

    def lookup_path(self, path: str):
        return super().lookup_path("bundles.json" if path in self.KINDS else path)

    def file_response(self, full_path, stat_result, scope, status_code=200):
        name = self.get_path(scope)
        if name not in self.KINDS:
            return super().file_response(full_path, stat_result, scope, status_code)
        date, data = load(name)
        res = Response(data, status_code, {"last-modified": formatdate(date, usegmt=True), "etag": f'"{sha1(data).hexdigest()}"'}, self.KINDS[name])
        return NotModifiedResponse(res.headers) if self.is_not_modified(res.headers, Headers(scope=scope)) else res
